"""Headless-Chrome end-to-end checks. Run: python3 tests/e2e.py  (needs playwright + google-chrome)
Gemini is mocked via request interception, so no API key or network is needed."""
import json, subprocess, sys, time, base64, os, struct
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=ROOT,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
URL = 'http://127.0.0.1:8765/index.html'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
open('/tmp/page.png', 'wb').write(PNG)

def gemini_mock(route):
    url = route.request.url; body = json.loads(route.request.post_data)
    if url.endswith('/interactions'):
        schema = body['response_format']['schema']
        is_course = 'questions' in schema['properties']
    else:
        schema = body['generationConfig']['responseSchema']; is_course = 'questions' in schema['properties']
    if is_course:
        out = {'readable': True, 'title': 'Mock course', 'summary': 's',
               'questions': [{'text': f'Mock question {i+1}?', 'expected': 'chlorophyll light'} for i in range(10)]}
    else:
        out = {'score': 9, 'feedback': 'Mock feedback from Gemini.', 'signal': 'WELL_DONE'}
    if url.endswith('/interactions'):
        payload = {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(out)}]}]}
    else:
        payload = {'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(payload))

fails = []
def check(name, cond):
    print(('  ok   ' if cond else '  FAIL ') + name)
    if not cond: fails.append(name)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        _new_ctx = b.new_context
        def _ctx(*a, **k):
            c = _new_ctx(*a, **k)
            c.route('**/cloud-config.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body='window.TB_CLOUD_CONFIG = {apiKey: ""};'))
            return c
        b.new_context = _ctx

        ctx = b.new_context(); pg = ctx.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.route('https://generativelanguage.googleapis.com/**', gemini_mock)
        pg.goto(URL)
        pg.evaluate("localStorage.setItem('tb_gemini_key','test-key')"); pg.reload()
        pg.set_input_files('#photo', '/tmp/page.png')
        pg.wait_for_function("!document.getElementById('btnStart').disabled")
        pg.click('#btnStart')
        pg.wait_for_selector('#quiz:not([hidden])')
        check('AI question shown', 'Mock question 1' in pg.inner_text('#qText'))
        pg.fill('#answer', 'chlorophyll captures light'); pg.click('#btnSubmit')
        pg.wait_for_selector('#feedback:not([hidden])')
        check('AI feedback shown', 'Mock feedback from Gemini.' in pg.inner_text('#fbText') and pg.inner_text('#fbScore') == '9')
        for i in range(9):
            pg.click('#btnNext'); pg.fill('#answer', 'something'); pg.click('#btnSubmit')
            pg.wait_for_selector('#feedback:not([hidden])')
        pg.click('#btnNext'); pg.wait_for_selector('#results:not([hidden])')
        check('results total 90/100', '90 / 100' in pg.inner_text('#totalScore'))
        check('results list shows answer + feedback', pg.locator('#resultList li').count() == 10 and 'Mock feedback' in pg.inner_text('#resultList li >> nth=0'))
        pg.click('#fsUp'); check('text size grows', pg.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)") > 18)
        pg.click('#btnPrint') if False else None
        check('no JS errors (happy path)', not errors)

        pg2 = b.new_context().new_page(); errors2 = []
        pg2.on('pageerror', lambda e: errors2.append(str(e)))
        pg2.route('https://generativelanguage.googleapis.com/**', lambda r: r.fulfill(status=429, body='quota'))
        pg2.goto(URL); pg2.evaluate("localStorage.setItem('tb_gemini_key','k')"); pg2.reload()
        pg2.set_input_files('#photo', '/tmp/page.png')
        pg2.wait_for_function("!document.getElementById('btnStart').disabled"); pg2.click('#btnStart')
        pg2.wait_for_selector('#lesson:not([hidden])'); pg2.click('#btnStartQuiz'); pg2.wait_for_selector('#quiz:not([hidden])')
        check('429 -> cached English question', 'What is photosynthesis?' in pg2.inner_text('#qText'))
        check('offline notice visible', pg2.is_visible('#notice'))
        pg2.fill('#answer', 'Plants use sunlight to make sugar'); pg2.click('#btnSubmit')
        pg2.wait_for_selector('#feedback:not([hidden])')
        check('offline grader scores 10', pg2.inner_text('#fbScore') == '10')
        check('no JS errors (fallback)', not errors2)

        pg5 = b.new_context().new_page()
        def flaky(route):
            if 'gemini-3.5-flash-lite' in (route.request.url + route.request.post_data): route.fulfill(status=503, body='overloaded')
            else: gemini_mock(route)
        pg5.route('https://generativelanguage.googleapis.com/**', flaky)
        pg5.goto(URL); pg5.evaluate("localStorage.setItem('tb_gemini_key','k')"); pg5.reload()
        pg5.set_input_files('#photo', '/tmp/page.png'); pg5.wait_for_function("!document.getElementById('btnStart').disabled"); pg5.click('#btnStart')
        pg5.wait_for_selector('#quiz:not([hidden])')
        check('503 on main model -> fallback model gives AI questions', 'Mock question 1' in pg5.inner_text('#qText'))

        pg6 = b.new_context().new_page(); errs6 = []
        pg6.on('pageerror', lambda e: errs6.append(str(e)))
        def groq_mock(route):
            body = json.loads(route.request.post_data)
            txt = body['messages'][0]['content'][0]['text']
            has_img = any(c['type'] == 'image_url' for c in body['messages'][0]['content'])
            if 'EXACTLY 10 questions' in txt and has_img:
                out = {'readable': True, 'title': 'Groq course', 'summary': 's', 'questions': [{'text': f'Groq question {i+1}?', 'expected': 'x y z'} for i in range(10)]}
            else:
                out = {'score': 6, 'feedback': 'Groq feedback.', 'signal': 'GOOD'}
            route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'},
                          body=json.dumps({'choices': [{'message': {'content': '```json\n' + json.dumps(out) + '\n```'}}]}))
        pg6.route('https://api.groq.com/**', groq_mock)
        pg6.goto(URL); pg6.evaluate("localStorage.setItem('tb_provider','groq'); localStorage.setItem('tb_key_groq','gsk_test')"); pg6.reload()
        pg6.set_input_files('#photo', '/tmp/page.png'); pg6.wait_for_function("!document.getElementById('btnStart').disabled"); pg6.click('#btnStart')
        pg6.wait_for_selector('#quiz:not([hidden])')
        check('Groq provider: AI questions', 'Groq question 1' in pg6.inner_text('#qText'))
        pg6.fill('#answer', 'hello'); pg6.click('#btnSubmit'); pg6.wait_for_selector('#feedback:not([hidden])')
        check('Groq provider: AI feedback', pg6.inner_text('#fbScore') == '6')
        pg6.click('#btnSettings')
        check('Settings dialog lists providers', pg6.locator('#provIn option').count() == 4 and pg6.input_value('#provIn') == 'groq')
        check('no JS errors (groq)', not errs6)

        pg7 = b.new_context().new_page(); errs7 = []; seen = []
        pg7.on('pageerror', lambda e: errs7.append(str(e)))
        def or_mock(route):
            body = json.loads(route.request.post_data); content = body['messages'][0]['content']
            seen.append(body)
            out = {'readable': True, 'title': 'Doc course', 'summary': 's', 'questions': [{'text': f'Doc question {i+1}?', 'expected': 'a b c'} for i in range(10)]}
            route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'},
                          body=json.dumps({'choices': [{'message': {'content': json.dumps(out)}}]}))
        pg7.route('https://openrouter.ai/api/v1/chat/completions', or_mock)
        pg7.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        pg7.goto(URL); pg7.evaluate("localStorage.setItem('tb_provider','openrouter'); localStorage.setItem('tb_key_openrouter','sk-or-test')"); pg7.reload()
        open('/tmp/notes.txt','w').write('Mitochondria are the powerhouse of the cell. They make ATP through cellular respiration in the inner membrane.')
        pg7.set_input_files('#docFile', '/tmp/notes.txt'); pg7.wait_for_function("!document.getElementById('btnStart').disabled")
        check('document chip shown', 'notes.txt' in pg7.inner_text('#docChip'))
        pg7.click('#btnStart'); pg7.wait_for_selector('#quiz:not([hidden])')
        txt = json.dumps(seen[-1]['messages'][0]['content'])
        check('TXT: text sent in prompt, no file part, no plugin', 'Mitochondria' in txt and '"type": "file"' not in txt and 'plugins' not in seen[-1])
        check('TXT: AI questions shown', 'Doc question 1' in pg7.inner_text('#qText'))
        pg7.reload()
        pg7.set_input_files('#docFile', os.path.join(ROOT, 'tests/sample.docx')); pg7.wait_for_function("!document.getElementById('btnStart').disabled")
        pg7.click('#btnStart'); pg7.wait_for_selector('#quiz:not([hidden])')
        check('DOCX: extracted text sent (incl. Arabic)', 'chloroplasts' in json.dumps(seen[-1], ensure_ascii=False) and 'الكلوروفيل' in json.dumps(seen[-1], ensure_ascii=False))
        pg7.reload()
        open('/tmp/x.pdf','wb').write(b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')
        pg7.set_input_files('#docFile', '/tmp/x.pdf'); pg7.wait_for_function("!document.getElementById('btnStart').disabled")
        pg7.click('#btnStart'); pg7.wait_for_selector('#quiz:not([hidden])', timeout=30000)
        last = seen[-1]; fp = [c for c in last['messages'][0]['content'] if c['type'] == 'file']
        check('PDF: sent as file part with data URL', len(fp) == 1 and fp[0]['file']['file_data'].startswith('data:application/pdf;base64,'))
        check('PDF: OpenRouter FREE parser engine requested', last.get('plugins') == [{'id': 'file-parser', 'pdf': {'engine': 'cloudflare-ai'}}])
        pg7.reload()
        pg7.set_input_files('#docFile', {'name': 'old.doc', 'mimeType': 'application/msword', 'buffer': b'abc'})
        pg7.wait_for_timeout(300)
        check('unsupported .doc -> clear message', 'supported' in pg7.inner_text('#notice') and pg7.is_disabled('#btnStart'))

        calls = []
        WAV = base64.b64decode('UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=')
        def tts_mock(route):
            body = json.loads(route.request.post_data); calls.append(body)
            if body.get('input', '').startswith('FAIL'): route.fulfill(status=402, body='no credits')
            else: route.fulfill(status=200, content_type='audio/wav', headers={'access-control-allow-origin': '*'}, body=WAV)
        pg7.route('https://openrouter.ai/api/v1/audio/speech', tts_mock)
        pg7.route('https://openrouter.ai/api/v1/models**', lambda r: r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'},
            body=json.dumps({'data': [{'id': 'elevenlabs/eleven-multilingual-v2', 'supported_voices': ['Rachel', 'Adam']}]})))
        pg7.click('#btnSettings'); pg7.select_option('#ttsEngine', 'external')
        check('voice settings reveal', pg7.is_visible('#ttsExt'))
        pg7.click('#ttsLoad'); pg7.wait_for_function("document.getElementById('ttsVoice').value === 'Rachel'")
        pg7.click('#ttsTest'); pg7.wait_for_function("document.getElementById('ttsMsg').textContent.length > 1 && document.getElementById('ttsMsg').textContent !== '…'")
        check('Test voice calls /audio/speech with model+voice+key', calls and calls[-1]['model'] == 'elevenlabs/eleven-multilingual-v2' and calls[-1]['voice'] == 'Rachel')
        pg7.click('#dlgSave')
        pg7.click('#btnDemo'); pg7.wait_for_selector('#lesson:not([hidden])'); pg7.click('#btnStartQuiz'); pg7.wait_for_selector('#quiz:not([hidden])')
        pg7.fill('#answer', 'x'); pg7.click('#btnListenQ'); pg7.wait_for_timeout(1500)
        check('question read via external voice', any('photosynthesis' in c.get('input', '').lower() for c in calls))
        check('no JS errors (documents/tts)', not errs7)

        pg8 = b.new_context().new_page(); seen8 = []
        def old_only(route):
            seen8.append(route.request.url)
            if route.request.url.endswith('/interactions'): route.fulfill(status=404, body='nf')
            else: gemini_mock(route)
        pg8.route('https://generativelanguage.googleapis.com/**', old_only)
        pg8.goto(URL); pg8.evaluate("localStorage.setItem('tb_gemini_key','k')"); pg8.reload()
        pg8.set_input_files('#photo', '/tmp/page.png'); pg8.wait_for_function("!document.getElementById('btnStart').disabled"); pg8.click('#btnStart')
        pg8.wait_for_selector('#quiz:not([hidden])')
        check('Interactions 404 -> generateContent fallback works', 'Mock question 1' in pg8.inner_text('#qText') and any(':generateContent' in u for u in seen8))

        pg9 = b.new_context().new_page(); tts9 = []
        WAV9 = base64.b64encode(b'RIFF' + struct.pack('<I', 36 + 400) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, 8000, 16000, 2, 16) + b'data' + struct.pack('<I', 400) + b'\x00' * 400).decode()
        def g_tts(route):
            tts9.append(json.loads(route.request.post_data))
            route.fulfill(status=200, content_type='application/json', body=json.dumps({'steps': [{'type': 'model_output', 'content': [{'type': 'audio', 'data': WAV9}]}]}))
        pg9.route('https://generativelanguage.googleapis.com/**', g_tts)
        pg9.goto(URL + '?demo=1&nolesson=1'); pg9.evaluate("localStorage.setItem('tb_gemini_key','k'); localStorage.setItem('tb_tts_engine','external'); localStorage.setItem('tb_tts_preset','gemini')")
        pg9.reload(); pg9.wait_for_selector('#quiz:not([hidden])'); pg9.click('#btnListenQ'); pg9.wait_for_timeout(1500)
        check('Gemini TTS request shape', tts9 and tts9[0]['response_format'] == {'type': 'audio'} and tts9[0]['generation_config']['speech_config'][0]['voice'] == 'Kore' and 'photosynthesis' in json.dumps(tts9[0]).lower())

        pg10 = b.new_context().new_page(); prompts = []
        def cap(route):
            body = json.loads(route.request.post_data); prompts.append(json.dumps(body)); gemini_mock(route)
        pg10.route('https://generativelanguage.googleapis.com/**', cap)
        pg10.goto(URL); pg10.evaluate("localStorage.setItem('tb_gemini_key','k')"); pg10.reload()
        pg10.fill('#qn', '5') if False else pg10.evaluate("const q=document.getElementById('qn'); q.value=5; q.dispatchEvent(new Event('input',{bubbles:true}))")
        check('slider updates label + button', pg10.inner_text('#qnOut') == '5' and '5' in pg10.inner_text('#btnStart'))
        pg10.set_input_files('#photo', '/tmp/page.png'); pg10.wait_for_function("!document.getElementById('btnStart').disabled"); pg10.click('#btnStart')
        pg10.wait_for_selector('#quiz:not([hidden])')
        check('prompt asks for EXACTLY 5', 'EXACTLY 5 questions' in prompts[0])
        check('only 5 shown (mock returned 10)', 'Question 1 of 5' in pg10.inner_text('#qCount'))
        pg10.reload(); check('slider value persisted', pg10.input_value('#qn') == '5')
        pg10.evaluate("const q=document.getElementById('qn'); q.value=25; q.dispatchEvent(new Event('input',{bubbles:true}))")
        pg10.click('#btnDemo'); pg10.wait_for_selector('#lesson:not([hidden])'); pg10.click('#btnStartQuiz'); pg10.wait_for_selector('#quiz:not([hidden])')
        check('demo capped at 10 with notice', 'of 10' in pg10.inner_text('#qCount') and 'only 10' in pg10.inner_text('#notice'))
        check('logo image loads', pg10.evaluate("document.getElementById('logo') && document.getElementById('logo').naturalWidth > 100"))

        pg3 = b.new_context().new_page(); pg3.goto(URL + '?demo=1&nolesson=1')
        pg3.wait_for_selector('#quiz:not([hidden])')
        pg3.select_option('#lang', 'fr')
        check('French UI + question', 'Question 1 sur 10' in pg3.inner_text('#qCount') and 'photosynthèse' in pg3.inner_text('#qText'))
        pg3.select_option('#lang', 'ar')
        check('Arabic is RTL', pg3.evaluate("document.documentElement.dir") == 'rtl')
        pg3.select_option('#lang', 'ber')
        check('Tamazight (no cached text) falls back to English + notice',
              'What is photosynthesis?' in pg3.inner_text('#qText') and 'taglizit' in pg3.inner_text('#notice'))
        pg3.select_option('#lang', 'en')
        pg3.check('#dys')
        check('dyslexic class applied', pg3.evaluate("document.body.classList.contains('dys')"))
        check('dyslexic spacing applied', pg3.evaluate("getComputedStyle(document.body).letterSpacing") != 'normal')
        pg3.reload()
        check('dyslexic persisted', pg3.evaluate("document.body.classList.contains('dys')"))
        pg3.click('#btnListenQ')
        pg3.wait_for_timeout(1800)
        check('voice failure -> text-only notice', pg3.is_visible('#notice'))

        pg4 = b.new_context().new_page(); pg4.goto(URL)
        pg4.select_option('#lang', 'ber'); pg4.click('#btnDemo'); pg4.wait_for_selector('#lesson:not([hidden])'); pg4.click('#btnStartQuiz'); pg4.wait_for_selector('#quiz:not([hidden])')
        check('Tamazight demo shows English fallback + langFallback notice',
              'What is photosynthesis?' in pg4.inner_text('#qText') and 'taglizit' in pg4.inner_text('#notice'))

        pg5 = b.new_context().new_page(); pg5.goto(URL + '?demo=1&nolesson=1'); pg5.wait_for_selector('#quiz:not([hidden])')
        pg5.select_option('#lang', 'zgh')
        check('Tifinagh: keyboard visible with Tifinagh keys', pg5.is_visible('#tkb') and 'ⴰ' in pg5.inner_text('#tkKeys'))
        pg5.click('#tkKeys .key >> text=ⴰ'); pg5.click('#tkKeys .key >> text=ⵣ')
        check('Tifinagh keyboard inserts letters', pg5.input_value('#answer') == 'ⴰⵣ')
        pg5.fill('#answer', 'azul'); pg5.click('#tkConvert')
        check('Latin -> Tifinagh convert', pg5.input_value('#answer') == 'ⴰⵣⵓⵍ')
        check('answer lang attr = zgh-Tfng', pg5.evaluate("document.getElementById('answer').lang") == 'zgh-Tfng')
        check('Tifinagh: site name + title change', 'ⵜⴻⴽⴱⴰⴽ' in pg5.inner_text('.top h1') and 'ⵜⴻⴽⴱⴰⴽ' in pg5.title())
        check('Tifinagh: interface translated', 'ⵜⵓⵜⵍⴰⵢⵉⵏ' in pg5.inner_text('#tagline') and pg5.inner_text('#btnSubmit').strip() != 'Check my answer')
        pg5.select_option('#lang', 'ber')
        check('Tamazight Latin: tagline + buttons translated', 'Amsawal' in pg5.inner_text('#tagline') and 'Senqed' in pg5.inner_text('#btnSubmit') and 'Amsawal' in pg5.title())
        check('Latin keyboard shows ɣ', pg5.is_visible('#tkb') and 'ɣ' in pg5.inner_text('#tkKeys'))
        pg5.fill('#answer', 'ⴰⵣⵓⵍ'); pg5.click('#tkConvert')
        check('Tifinagh -> Latin convert', pg5.input_value('#answer') == 'azul')
        pg5.select_option('#lang', 'en')
        check('keyboard hidden for English', not pg5.is_visible('#tkb'))

        pg6 = b.new_context().new_page()
        pg6.add_init_script("""window.SpeechRecognition = window.webkitSpeechRecognition = function(){ this.start=()=>setTimeout(()=>{this.onerror&&this.onerror({error:'not-allowed'});this.onend&&this.onend();},50); this.stop=()=>{}; };""")
        pg6.goto(URL + '?demo=1&nolesson=1'); pg6.wait_for_selector('#quiz:not([hidden])')
        pg6.click('#btnMic'); pg6.wait_for_timeout(500)
        check('dictation blocked mic -> clear instruction', 'microphone' in pg6.inner_text('#notice').lower() and 'lock' in pg6.inner_text('#notice').lower())
        check('mic button resets after failure', pg6.evaluate("!document.getElementById('btnMic').classList.contains('live')"))

        pg7 = b.new_context().new_page()
        pg7.add_init_script("""let n=0; window.SpeechRecognition = window.webkitSpeechRecognition = function(){ this.start=()=>setTimeout(()=>{ if(n++===0){ this.onresult&&this.onresult({resultIndex:0,results:[Object.assign([{transcript:'plants make sugar'}],{isFinal:true})]}); } this.onend&&this.onend(); },50); this.stop=()=>{ this.onend&&this.onend(); }; };""")
        pg7.goto(URL + '?demo=1&nolesson=1'); pg7.wait_for_selector('#quiz:not([hidden])')
        pg7.click('#btnMic'); pg7.wait_for_timeout(400); pg7.click('#btnMic'); pg7.wait_for_timeout(300)
        check('dictation text lands in answer after restart + stop', 'plants make sugar' in pg7.input_value('#answer'))
        pgb = b.new_context().new_page(); pgb.goto(URL)
        pgb.check('#blind')
        srw = lambda txt: pgb.wait_for_function("t => document.getElementById('sr').textContent.includes(t)", arg=txt, timeout=9000)
        check('blind: keys help panel visible', pgb.is_visible('#keysHelp') and 'upload a document' in pgb.inner_text('#keysHelp'))
        srw('Blind mode on')
        check('blind: mode-on announced', 'Blind mode on' in pgb.text_content('#sr'))
        pgb.set_input_files('#docFile', 'tests/sample.docx'); srw('File uploaded')
        check('blind: uploaded file name announced', 'sample.docx' in pgb.text_content('#sr') and 'File uploaded' in pgb.text_content('#sr'))
        pgb.keyboard.press('ArrowUp'); pgb.keyboard.press('ArrowUp'); srw('12 questions')
        check('blind: arrow keys change question count', pgb.input_value('#qn') == '12' and '12 questions' in pgb.text_content('#sr'))
        pgb.keyboard.press('KeyD'); pgb.wait_for_selector('#lesson:not([hidden])'); pgb.keyboard.press('KeyN'); pgb.wait_for_selector('#quiz:not([hidden])'); srw('Question 1 of 10')
        check('blind: question read aloud', 'Question 1 of 10' in pgb.text_content('#sr'))
        pgb.keyboard.press('KeyA'); check('blind: A focuses answer', pgb.evaluate("document.activeElement.id") == 'answer')
        pgb.keyboard.type('N')
        check('blind: plain keys ignored while typing', pgb.input_value('#answer') == 'N')
        pgb.fill('#answer', 'plants use light water and carbon dioxide to make sugar and oxygen in chloroplasts with chlorophyll')
        pgb.keyboard.press('Escape'); pgb.keyboard.press('KeyC'); pgb.wait_for_selector('#feedback:not([hidden])'); srw('out of 10')
        check('blind: score and feedback announced', 'out of 10' in pgb.text_content('#sr'))
        pgb.evaluate("document.getElementById('sr').textContent=''"); pgb.keyboard.press('KeyW'); srw('Question 1 of 10')
        check('blind: W says where', 'Question 1 of 10' in pgb.text_content('#sr'))
        pgb.keyboard.press('KeyN'); srw('Question 2 of 10')
        check('blind: N goes to question 2 and reads it', 'Question 2 of 10' in pgb.text_content('#sr'))
        pgb.keyboard.press('Alt+Shift+KeyB'); pgb.wait_for_timeout(300)
        check('blind: Alt+Shift+B toggles off', not pgb.is_checked('#blind') and not pgb.is_visible('#keysHelp'))
        pgv = b.new_context().new_page()
        import struct
        wav = b'RIFF' + struct.pack('<I', 36 + 200) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, 8000, 16000, 2, 16) + b'data' + struct.pack('<I', 200) + b'\x00' * 200
        calls = []
        def slow(route):
            calls.append(1); n = len(calls)
            if n == 1: pgv.wait_for_timeout(1200)
            route.fulfill(status=200, headers={'content-type': 'audio/wav', 'access-control-allow-origin': '*'}, body=wav)
        pgv.route('**/fakevoice/audio/speech', slow)
        pgv.add_init_script("""localStorage.setItem('tb_tts_engine','external');localStorage.setItem('tb_tts_preset','custom');localStorage.setItem('tb_tts_base','http://localhost:8123/fakevoice');localStorage.setItem('tb_tts_model','m');localStorage.setItem('tb_tts_key','k');localStorage.setItem('tb_tts_voice','v');
          window.__plays=[]; const op=HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play=function(){window.__plays.push(this.src); return Promise.resolve();}; window.Audio=function(u){const a=document.createElement('audio'); a.src=u; setTimeout(()=>a.onended&&a.onended(),50); return a;};""")
        pgv.goto(URL)
        pgv.evaluate("window.TBVoice.speak('first sentence', window.TB_LANGS[0], null); setTimeout(()=>window.TBVoice.speak('second sentence', window.TB_LANGS[0], null), 200)")
        pgv.wait_for_timeout(2500)
        check('overlap: only the newest speech plays (older in-flight request is dropped)', pgv.evaluate("window.__plays.length") == 1)
        pgw = b.new_context().new_page()
        pgw.route('**/fakevoice/audio/speech', lambda r: r.fulfill(status=401, body='no'))
        pgw.add_init_script("""localStorage.setItem('tb_tts_engine','external');localStorage.setItem('tb_tts_preset','custom');localStorage.setItem('tb_tts_base','http://localhost:8123/fakevoice');localStorage.setItem('tb_tts_model','m');localStorage.setItem('tb_tts_key','k');
          window.speechSynthesis.getVoices=()=>[{lang:'en-US',name:'x'}]; window.speechSynthesis.speak=u=>setTimeout(()=>u.onend&&u.onend(),20); window.SpeechSynthesisUtterance=function(t){this.text=t;};""")
        pgw.goto(URL + '?demo=1&nolesson=1'); pgw.wait_for_selector('#quiz:not([hidden])'); pgw.click('#btnListenQ'); pgw.wait_for_timeout(1500)
        check('external voice failure is reported, not silent', 'External voice failed' in pgw.inner_text('#notice') and '401' in pgw.inner_text('#notice'))
        pg3.set_viewport_size({'width': 390, 'height': 800}); pg3.screenshot(path='/tmp/shot_mobile.png', full_page=True)
        pg3.screenshot(path='/tmp/shot_dys.png', full_page=True)

        seen = {'prompts': []}
        DOC = 'Housing notice. Room fee: 9,000 MAD per semester. Payment must be received by September 5. Student number: AB123456.'
        open('/tmp/notice.txt', 'w').write(DOC)
        UOUT = {'document_type': 'Housing fee notice', 'plain_summary': 'You must pay your room fee. Your student number AB123456 is on the letter.',
                'what_to_do': ['Pay the fee.', 'Keep the proof.'],
                'deadlines_and_amounts': [{'item': 'Room fee', 'date_or_amount': '9,000 MAD', 'source_quote': 'Room fee: 9,000 MAD per semester'},
                                          {'item': 'Late fee', 'date_or_amount': '500 MAD', 'source_quote': 'Late fee: 500 MAD'}],
                'key_terms': [{'term_en': 'Room fee', 'meaning': 'Money for your room.'}],
                'unclear_parts': ['I am not sure who signed the letter.'], 'notice': 'This is a simplified explanation, not an official statement; please confirm important details with the relevant office.'}
        def understand_mock(route):
            body = json.loads(route.request.post_data)
            prompt = body['input'][0]['text'] if route.request.url.endswith('/interactions') else body['contents'][0]['parts'][0]['text']
            seen['prompts'].append(prompt)
            if route.request.url.endswith('/interactions'):
                payload = {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(UOUT)}]}]}
            else:
                payload = {'candidates': [{'content': {'parts': [{'text': json.dumps(UOUT)}]}}]}
            route.fulfill(status=200, content_type='application/json', body=json.dumps(payload))
        pu = b.new_context().new_page(); uerr = []; pu.on('pageerror', lambda e: uerr.append(str(e)))
        pu.route('https://generativelanguage.googleapis.com/**', understand_mock)
        pu.goto(URL + '?mode=understand'); pu.evaluate("localStorage.setItem('tb_gemini_key','test-key')"); pu.reload()
        check('understand: mode tab pressed, study controls hidden', pu.get_attribute('#modeUnderstand', 'aria-pressed') == 'true' and not pu.is_visible('#btnStart') and not pu.is_visible('#qn'))
        check('understand: privacy warning visible before upload', pu.is_visible('#uPrivacy') and 'ID numbers' in pu.inner_text('#uPrivacy'))
        check('understand: explain button disabled until a file is chosen', pu.is_disabled('#btnExplain'))
        pu.set_input_files('#docFile', '/tmp/notice.txt'); pu.wait_for_function("!document.getElementById('btnExplain').disabled")
        pu.click('#btnExplain'); pu.wait_for_selector('#understand:not([hidden])')
        txt = pu.inner_text('#uBody')
        check('understand: shows type, summary, steps, dates, terms, unclear, notice', all(x in txt for x in ['Housing fee notice', 'You must pay', 'Pay the fee.', '9,000 MAD', 'Room fee', 'I am not sure who signed']) and 'simplified explanation' in txt)
        check('understand: private numbers hidden', 'AB123456' not in txt and '[hidden]' in txt and pu.is_visible('.uwarn'))
        check('understand: quote not found in the document is flagged', pu.locator('.uunv').count() == 1 and 'Late fee' in pu.locator('.udates li').nth(1).inner_text())
        check('understand: ordered steps', pu.locator('.usteps li').count() == 2)
        p0 = seen['prompts'][0]
        check('understand: prompt has the rules, language and document as data', 'valid JSON in English' in p0 and 'never invent' in p0 and 'DOCUMENT TEXT' in p0 and 'source_quote' in p0)
        check('understand: stepper hidden in this mode', not pu.is_visible('#stepper'))
        pu.click('#btnUAgain'); pu.wait_for_selector('#capture:not([hidden])')
        pu.select_option('#lang', 'fr'); pu.set_input_files('#docFile', '/tmp/notice.txt'); pu.wait_for_function("!document.getElementById('btnExplain').disabled")
        pu.click('#btnExplain'); pu.wait_for_selector('#understand:not([hidden])')
        check('understand: asks the AI for the chosen language', 'valid JSON in French' in seen['prompts'][-1])
        pu.click('#modeStudy'); pu.wait_for_selector('#capture:not([hidden])')
        check('understand: switching back restores study controls', pu.is_visible('#btnStart') and not pu.is_visible('#btnExplain'))
        check('understand: no page errors', not uerr)
        ps = b.new_context().new_page(); ps.goto(URL + '?mode=understand')
        ps.click('#btnSample'); ps.wait_for_selector('#understand:not([hidden])')
        check('understand: sample works with no key and says it is made up', 'Room fee' in ps.inner_text('#uBody') and 'made-up' in ps.inner_text('#notice'))
        pk = b.new_context().new_page(); pk.goto(URL + '?mode=understand'); pk.set_input_files('#docFile', '/tmp/notice.txt')
        pk.wait_for_function("!document.getElementById('btnExplain').disabled"); pk.click('#btnExplain'); pk.wait_for_timeout(300)
        check('understand: without a key it asks for one instead of failing silently', 'AI key' in pk.inner_text('#notice') and pk.is_visible('#capture'))

        pl = b.new_context().new_page(); lerr = []; pl.on('pageerror', lambda e: lerr.append(str(e)))
        pl.goto(URL); pl.click('#btnDemo'); pl.wait_for_selector('#lesson:not([hidden])')
        check('lesson: shown before the quiz with title, explanation and key points', pl.is_hidden('#quiz') and 'Photosynthesis' in pl.inner_text('#lessonTitle') and 'chlorophyll' in pl.inner_text('#lessonText') and pl.locator('#lessonPoints li').count() == 3)
        check('lesson: listen + start buttons present', pl.is_visible('#btnListenL') and pl.is_visible('#btnStartQuiz'))
        pl.select_option('#lang', 'fr'); check('lesson: changes language with the UI', 'chlorophylle' in pl.inner_text('#lessonText') and 'Commencer' in pl.inner_text('#btnStartQuiz'))
        pl.click('#btnStartQuiz'); pl.wait_for_selector('#quiz:not([hidden])')
        check('lesson: Start the quiz opens question 1', 'Question 1' in pl.inner_text('#qCount'))
        lp = []
        def lesson_mock(route):
            body = json.loads(route.request.post_data); u = route.request.url.endswith('/interactions')
            lp.append(body['input'][0]['text'] if u else body['contents'][0]['parts'][0]['text'])
            out = {'readable': True, 'title': 'Mock course', 'summary': 's', 'explanation': 'This is the AI explanation of the course in plain words.', 'key_points': ['Point A', 'Point B'],
                   'questions': [{'text': f'Mock question {i+1}?', 'expected': 'x'} for i in range(10)]}
            payload = {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(out)}]}]} if u else {'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]}
            route.fulfill(status=200, content_type='application/json', body=json.dumps(payload))
        pa = b.new_context().new_page(); pa.route('https://generativelanguage.googleapis.com/**', lesson_mock)
        pa.goto(URL); pa.evaluate("localStorage.setItem('tb_gemini_key','k')"); pa.reload()
        pa.set_input_files('#photo', '/tmp/page.png'); pa.wait_for_function("!document.getElementById('btnStart').disabled"); pa.click('#btnStart')
        pa.wait_for_selector('#lesson:not([hidden])')
        check('lesson: AI explanation and points shown, prompt asks for them', 'AI explanation' in pa.inner_text('#lessonText') and pa.locator('#lessonPoints li').count() == 2 and '"explanation"' in lp[0] and 'key_points' in lp[0])
        pb = b.new_context().new_page(); pb.add_init_script("localStorage.setItem('tb_blind','1')")
        pb.goto(URL); pb.click('#btnDemo'); pb.wait_for_selector('#lesson:not([hidden])')
        pb.wait_for_function("document.getElementById('sr').textContent.includes('Press N')", timeout=12000)
        check('lesson: blind mode announces the explanation and how to continue', 'chlorophyll' in pb.inner_text('#sr'))
        pb.keyboard.press('KeyN'); pb.wait_for_selector('#quiz:not([hidden])', timeout=5000)
        check('lesson: blind key N starts the quiz', pb.is_visible('#quiz'))
        check('lesson: no page errors', not lerr)

        def mk_wav(n=400): return b'RIFF' + struct.pack('<I', 36 + n) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, 8000, 16000, 2, 16) + b'data' + struct.pack('<I', n) + b'\x00' * n
        def tts_page(handler):
            q = b.new_context().new_page(); q.route('https://generativelanguage.googleapis.com/**', handler)
            q.goto(URL); q.evaluate("localStorage.setItem('tb_gemini_key','k'); localStorage.setItem('tb_tts_engine','external'); localStorage.setItem('tb_tts_preset','gemini')"); q.reload()
            return q
        SPEAK = "(t) => TBVoice.speak(t, TB_LANGS.find(l => l.code === 'en'))"
        def audio_body(data, mime=None):
            c = {'type': 'audio', 'data': base64.b64encode(data).decode()}
            if mime: c['mime_type'] = mime
            return json.dumps({'steps': [{'type': 'model_output', 'content': [c]}]})
        calls = []
        def flaky(route):
            calls.append(1)
            if len(calls) == 1: route.fulfill(status=503, body='{"error":{"message":"overloaded"}}')
            else: route.fulfill(status=200, content_type='application/json', body=audio_body(mk_wav()))
        q1 = tts_page(flaky); r = q1.evaluate(SPEAK, 'Hello there. This is a test.')
        check('gemini tts: retries after a 503 and still speaks with the AI voice', r.get('ok') and not r.get('fallbackReason') and len(calls) == 2)
        bodies = []
        def count(route):
            bodies.append(json.loads(route.request.post_data)); route.fulfill(status=200, content_type='application/json', body=audio_body(mk_wav()))
        q2 = tts_page(count); long_text = ' '.join('This is sentence number %d of a long explanation about photosynthesis.' % i for i in range(30))
        r = q2.evaluate(SPEAK, long_text)
        sent = [x['input'][0]['content'][0]['text'] for x in bodies]
        check('gemini tts: long text is split into several short requests', r.get('ok') and len(bodies) >= 4 and max(len(x) for x in sent) <= 430 and sent[0].startswith('This is sentence number 0'))
        def pcm(route): route.fulfill(status=200, content_type='application/json', body=audio_body(b'\x00\x01' * 3000, 'audio/l16;rate=24000'))
        q3 = tts_page(pcm); r = q3.evaluate(SPEAK, 'Raw audio test.')
        check('gemini tts: headerless PCM audio is wrapped and plays', r.get('ok') and not r.get('fallbackReason'))
        denied = []
        def deny(route): denied.append(1); route.fulfill(status=403, body='{"error":{"message":"API key not valid"}}')
        q4 = tts_page(deny); r = q4.evaluate(SPEAK, 'Denied test.')
        check('gemini tts: bad key is not retried and the reason is reported', len(denied) <= 2 and 'HTTP 403' in (r.get('reason') or '') and 'API key' in (r.get('reason') or ''))
        n5 = []
        def noaudio(route):
            n5.append(1); route.fulfill(status=200, content_type='application/json', body=json.dumps({'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': 'sorry'}]}]}))
        q5 = tts_page(noaudio); r = q5.evaluate(SPEAK, 'No audio test.')
        check('gemini tts: no-audio replies are retried then reported', len(n5) >= 3 and 'no audio' in (r.get('reason') or ''))

        loop_prompts = []
        def loop_mock(route):
            body = json.loads(route.request.post_data); u = route.request.url.endswith('/interactions')
            pr = body['input'][0]['text'] if u else body['contents'][0]['parts'][0]['text']
            loop_prompts.append(pr)
            if 'still did not understand' in pr: out = {'simpler_explanation': 'Even simpler text.'}
            elif 'SECOND try' in pr: out = {'score': 8, 'feedback': 'Now you got it.', 'signal': 'WELL_DONE', 'gap': '', 'simpler_explanation': '', 'follow_up_question': ''}
            elif 'strong answer' in pr: out = {'score': 9, 'feedback': 'Great.', 'signal': 'WELL_DONE', 'gap': 'ignored', 'simpler_explanation': 'ignored', 'follow_up_question': 'ignored'}
            else: out = {'score': 4, 'feedback': 'You know the idea but not why.', 'signal': 'TRY_AGAIN', 'gap': 'You know the definition but not the cause.',
                         'simpler_explanation': 'A plant is like a cook. Sun is its stove.', 'follow_up_question': 'What does the plant need from the sun?'}
            payload = {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(out)}]}]} if u else {'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]}
            route.fulfill(status=200, content_type='application/json', body=json.dumps(payload))
        pc = b.new_context().new_page(); cerr = []; pc.on('pageerror', lambda e: cerr.append(str(e)))
        pc.route('https://generativelanguage.googleapis.com/**', loop_mock)
        pc.goto(URL + '?demo=1&nolesson=1'); pc.evaluate("localStorage.setItem('tb_gemini_key','k'); localStorage.setItem('tb_easy','1')"); pc.reload()
        pc.wait_for_selector('#quiz:not([hidden])'); pc.fill('#answer', 'plants make food'); pc.click('#btnSubmit'); pc.wait_for_selector('#feedback:not([hidden])')
        check('loop: score, gap, simpler explanation and follow-up button shown', pc.inner_text('#fbScore') == '4' and 'not the cause' in pc.inner_text('#fbGap') and 'stove' in pc.inner_text('#fbSimple') and pc.is_visible('#btnRetry'))
        check('loop: prompt asks for gap, simpler explanation, follow-up and easy level', all(x in loop_prompts[0] for x in ['gap =', 'simpler_explanation =', 'follow_up_question =', 'Easy reading level']))
        pc.click('#btnMoreSimple'); pc.wait_for_function("document.getElementById('fbSimpleText').textContent.includes('Even simpler')")
        check('loop: explain even more simply replaces the explanation', 'Even simpler text.' in pc.inner_text('#fbSimpleText'))
        pc.click('#btnRetry')
        check('loop: follow-up question replaces the question and the answer box is fresh', 'What does the plant need from the sun?' in pc.inner_text('#qText') and pc.is_visible('#retryTag') and pc.input_value('#answer') == '' and pc.is_hidden('#feedback'))
        pc.fill('#answer', 'light'); pc.click('#btnSubmit'); pc.wait_for_selector('#feedback:not([hidden])')
        check('loop: score improves in the same session and says so', pc.inner_text('#fbScore') == '8' and 'from 4 to 8' in pc.inner_text('#fbDelta') and pc.is_hidden('#btnRetry') and pc.is_hidden('#fbSimple'))
        check('loop: second try is graded as a retry on the follow-up question', 'SECOND try' in loop_prompts[-1] and 'What does the plant need from the sun?' in loop_prompts[-1])
        pc.click('#btnNext'); pc.wait_for_selector('#quiz:not([hidden])')
        check('loop: next question restores normal state', pc.is_hidden('#retryTag') and 'Question 2' in pc.inner_text('#qCount'))
        pc.fill('#answer', 'strong answer'); pc.click('#btnSubmit'); pc.wait_for_selector('#feedback:not([hidden])')
        check('loop: no coaching extras when the score is 8 or more', pc.inner_text('#fbScore') == '9' and pc.is_hidden('#fbGap') and pc.is_hidden('#fbSimple') and pc.is_hidden('#btnRetry'))
        for i in range(8):
            pc.click('#btnNext'); pc.fill('#answer', 'strong answer'); pc.click('#btnSubmit'); pc.wait_for_selector('#feedback:not([hidden])')
        pc.click('#btnNext'); pc.wait_for_selector('#results:not([hidden])')
        check('loop: results show the improvement and count the final score', '4 → 8/10' in pc.inner_text('#resultList li:first-child') and '80 / ' not in pc.inner_text('#totalScore') and '89 / 100' in pc.inner_text('#totalScore'))
        check('loop: no page errors', not cerr)
        po = b.new_context().new_page(); po.goto(URL + '?demo=1&nolesson=1'); po.evaluate("localStorage.setItem('tb_safe','1')"); po.reload()
        po.evaluate("document.getElementById('safe').checked = true; document.getElementById('safe').dispatchEvent(new Event('change',{bubbles:true}))")
        po.wait_for_selector('#quiz:not([hidden])'); po.fill('#answer', 'banana'); po.click('#btnSubmit'); po.wait_for_selector('#feedback:not([hidden])')
        check('loop: works offline too (generic follow-up, no AI-only button)', po.is_visible('#btnRetry') and po.is_hidden('#btnMoreSimple'))
        po.click('#btnRetry'); check('loop: offline retry shows the original question with a hint', 'Try again in one sentence' in po.inner_text('#qText') and 'photosynthesis' in po.inner_text('#qText').lower())
        po.fill('#answer', 'plants use light energy to turn water and CO2 into sugar and oxygen'); po.click('#btnSubmit'); po.wait_for_selector('#feedback:not([hidden])')
        check('loop: offline retry can raise the score', int(po.inner_text('#fbScore')) >= 8 and 'from' in po.inner_text('#fbDelta'))
        pk = b.new_context().new_page(); pk.add_init_script("localStorage.setItem('tb_blind','1'); localStorage.setItem('tb_gemini_key','k')")
        pk.route('https://generativelanguage.googleapis.com/**', loop_mock); pk.goto(URL + '?demo=1&nolesson=1'); pk.wait_for_selector('#quiz:not([hidden])')
        pk.fill('#answer', 'plants make food'); pk.keyboard.press('Control+Enter'); pk.wait_for_selector('#feedback:not([hidden])')
        pk.wait_for_function("document.getElementById('sr').textContent.includes('Press G')", timeout=15000)
        check('loop: blind mode announces the gap and the explanation', 'cook' in pk.inner_text('#sr'))
        pk.keyboard.press('KeyG'); pk.wait_for_function("document.getElementById('qText').textContent.includes('sun')")
        check('loop: blind key G starts the follow-up question', pk.is_visible('#retryTag') and pk.is_enabled('#answer'))

        bp = []
        def bridge_mock(route):
            body = json.loads(route.request.post_data); u = route.request.url.endswith('/interactions')
            pr = body['input'][0]['text'] if u else body['contents'][0]['parts'][0]['text']; bp.append(pr)
            if 'You are a patient study coach' in pr:
                out = {'readable': True, 'title': 'Cells', 'summary': 's', 'explanation': 'Une cellule est la plus petite unité du vivant. Elle a un noyau.', 'key_points': ['Le noyau contient l ADN.'],
                       'key_terms': [{'term_en': 'Nucleus', 'meaning_native': 'Le noyau de la cellule.'}, {'term_en': 'Membrane', 'meaning_native': 'La peau de la cellule.'}],
                       'questions': [{'text': f'What is part {i+1} of a cell?', 'expected': 'nucleus'} for i in range(10)]}
            elif 'Now they answer the same question in English' in pr:
                out = {'english_feedback': 'Le contenu est juste. Vous avez dit cell part, le terme du cours est organelle.', 'model_sentence': 'The nucleus is an organelle that holds the DNA.'}
            else:
                out = {'score': 6, 'feedback': 'Bonne idée.', 'signal': 'GOOD', 'gap': 'Il manque le rôle.', 'simpler_explanation': 'Le noyau est le chef.', 'follow_up_question': 'What does the nucleus do?'}
            payload = {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(out)}]}]} if u else {'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]}
            route.fulfill(status=200, content_type='application/json', body=json.dumps(payload))
        pbr = b.new_context().new_page(); berr = []; pbr.on('pageerror', lambda e: berr.append(str(e)))
        pbr.goto(URL); pbr.evaluate("localStorage.setItem('tb_lang','fr'); localStorage.setItem('tb_bridge','1')"); pbr.reload()
        pbr.click('#btnDemo'); pbr.wait_for_selector('#lesson:not([hidden])')
        check('bridge: demo lesson in French with an English glossary', 'substance verte' in pbr.inner_text('#lessonTerms') or 'lumière' in pbr.inner_text('#lessonText'))
        check('bridge: glossary lists the English terms with native meanings', pbr.locator('#lessonTerms dt').count() == 6 and 'Chlorophyll' in pbr.inner_text('#lessonTerms') and 'substance verte' in pbr.inner_text('#lessonTerms'))
        check('bridge: course title stays English', pbr.inner_text('#lessonTitle').strip() == 'Photosynthesis')
        pbr.click('#btnStartQuiz'); pbr.wait_for_selector('#quiz:not([hidden])')
        check('bridge: questions stay in English (left-to-right)', 'What is photosynthesis?' in pbr.inner_text('#qText') and pbr.get_attribute('#qText', 'dir') == 'ltr')
        pa = b.new_context().new_page(); pa.route('https://generativelanguage.googleapis.com/**', bridge_mock)
        pa.goto(URL); pa.evaluate("localStorage.setItem('tb_gemini_key','k'); localStorage.setItem('tb_lang','fr'); localStorage.setItem('tb_bridge','1')"); pa.reload()
        pa.set_input_files('#photo', '/tmp/page.png'); pa.wait_for_function("!document.getElementById('btnStart').disabled"); pa.click('#btnStart'); pa.wait_for_selector('#lesson:not([hidden])')
        check('bridge: AI prompt asks for English questions, native explanation and key_terms', 'ENGLISH BRIDGE' in bp[0] and 'key_terms' in bp[0] and 'Write the title, questions and expected in English' in bp[0])
        check('bridge: AI glossary shown under the explanation', 'Nucleus' in pa.inner_text('#lessonTerms') and 'noyau' in pa.inner_text('#lessonTerms') and 'noyau' in pa.inner_text('#lessonText'))
        pa.click('#btnStartQuiz'); pa.wait_for_selector('#quiz:not([hidden])')
        check('bridge: AI questions are the English ones', 'What is part 1 of a cell?' in pa.inner_text('#qText'))
        pa.fill('#answer', 'le noyau garde l ADN'); pa.click('#btnSubmit'); pa.wait_for_selector('#feedback:not([hidden])')
        check('bridge: students may answer in their own language; feedback in their language', 'accept answers in any language' in bp[-1] and 'follow_up_question = ONE targeted question in simple English' in bp[-1] and 'Bonne idée' in pa.inner_text('#fbText'))
        check('bridge: Say it in English button offered after feedback', pa.is_visible('#btnEnglish'))
        pa.click('#btnEnglish')
        check('bridge: English step shows the English question, tag and a clean answer box', 'What is part 1 of a cell?' in pa.inner_text('#qText') and pa.is_visible('#retryTag') and pa.input_value('#answer') == '' and pa.is_hidden('#feedback') and pa.get_attribute('#answer', 'lang') == 'en')
        pa.fill('#answer', 'The nucleus keep the DNA safe, it is a cell part.'); pa.click('#btnSubmit'); pa.wait_for_selector('#fbEnglish:not([hidden])')
        check('bridge: English feedback with vocabulary tip and a model sentence', 'organelle' in pa.inner_text('#fbEnglishText') and 'holds the DNA' in pa.inner_text('#fbModelText'))
        check('bridge: English prompt carries the student answer and the course terms, score unchanged', 'Student answer in English' in bp[-1] and 'Nucleus' in bp[-1] and pa.inner_text('#fbScore') == '6' and pa.is_hidden('#btnEnglish'))
        for i in range(9):
            pa.click('#btnNext'); pa.fill('#answer', 'x'); pa.click('#btnSubmit'); pa.wait_for_selector('#feedback:not([hidden])')
        pa.click('#btnNext'); pa.wait_for_selector('#results:not([hidden])')
        check('bridge: English practice is listed in the results', 'EN: The nucleus keep the DNA safe' in pa.inner_text('#resultList li:first-child'))
        pe = b.new_context().new_page(); pe.route('https://generativelanguage.googleapis.com/**', bridge_mock)
        pe.goto(URL); pe.evaluate("localStorage.setItem('tb_gemini_key','k'); localStorage.setItem('tb_bridge','1')"); pe.reload()
        pe.set_input_files('#photo', '/tmp/page.png'); pe.wait_for_function("!document.getElementById('btnStart').disabled"); pe.click('#btnStart'); pe.wait_for_selector('#lesson:not([hidden])')
        check('bridge: no bridge when the interface is already English', 'ENGLISH BRIDGE' not in bp[-1] and pe.is_hidden('#lessonTerms'))
        pk = b.new_context().new_page(); pk.add_init_script("localStorage.setItem('tb_blind','1'); localStorage.setItem('tb_gemini_key','k'); localStorage.setItem('tb_lang','fr'); localStorage.setItem('tb_bridge','1')")
        pk.route('https://generativelanguage.googleapis.com/**', bridge_mock); pk.goto(URL + '?demo=1&nolesson=1'); pk.wait_for_selector('#quiz:not([hidden])')
        pk.fill('#answer', 'le noyau'); pk.keyboard.press('Control+Enter'); pk.wait_for_selector('#feedback:not([hidden])')
        pk.wait_for_function("document.getElementById('sr').textContent.includes('Y')", timeout=15000)
        pk.keyboard.press('KeyY'); pk.wait_for_function("document.getElementById('retryTag').hidden === false")
        check('bridge: blind key Y starts the English step', pk.is_enabled('#answer') and pk.is_hidden('#feedback'))
        check('bridge: no page errors', not berr)

        tp = []
        def tutor_mock(route):
            body = json.loads(route.request.post_data); u = route.request.url.endswith('/interactions')
            pr = body['input'][0]['text'] if u else body['contents'][0]['parts'][0]['text']; tp.append(pr)
            if 'meet a tutor' in pr: out = {'stuck_on': "I'm stuck on why plants need light and where the sugar comes from.", 'tutor_questions': ['Why does the plant need light?', 'Where does the sugar come from?', 'What is the role of chlorophyll?']}
            else: out = {'score': 4, 'feedback': 'Partly right.', 'signal': 'TRY_AGAIN', 'gap': 'Missing the cause.', 'simpler_explanation': '', 'follow_up_question': ''}
            payload = {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': json.dumps(out)}]}]} if u else {'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]}
            route.fulfill(status=200, content_type='application/json', body=json.dumps(payload))
        def finish_quiz(q, answer='banana split'):
            q.wait_for_selector('#quiz:not([hidden])')
            for i in range(10):
                q.fill('#answer', answer); q.click('#btnSubmit'); q.wait_for_selector('#feedback:not([hidden])'); q.click('#btnNext')
            q.wait_for_selector('#results:not([hidden])')
        pt = b.new_context(accept_downloads=True).new_page(); terr = []; pt.on('pageerror', lambda e: terr.append(str(e)))
        pt.route('https://generativelanguage.googleapis.com/**', tutor_mock)
        pt.goto(URL + '?demo=1&nolesson=1'); pt.evaluate("localStorage.setItem('tb_gemini_key','k')"); pt.reload(); finish_quiz(pt)
        check('tutor: button on the results screen', pt.is_visible('#btnTutor'))
        n_before = len(tp); pt.click('#btnTutor'); pt.wait_for_selector('#tutor:not([hidden])')
        sheet = pt.inner_text('#tutorSheet').lower()
        check('tutor: one-page sheet with topics, missed concepts, own words and tutor questions', all(x.lower() in sheet for x in ['Tutor summary', 'Topics studied', 'Concepts I missed', 'Missing the cause.', 'My own words', 'banana split', 'Questions to ask my tutor', "I'm stuck on"]))
        check('tutor: opening the sheet sends nothing to the AI', len(tp) == n_before and pt.is_visible('#btnTAI'))
        check('tutor: sheet is English and the student words are verbatim', pt.get_attribute('#tutorSheet', 'lang') == 'en' and 'banana split' in pt.inner_text('#tutorSheet blockquote'))
        with pt.expect_download() as dl: pt.click('#btnTDownload')
        txt = open(dl.value.path(), encoding='utf-8').read()
        check('tutor: text download has the same content', dl.value.suggested_filename == 'tutor-summary.txt' and 'TUTOR SUMMARY' in txt and 'banana split' in txt and 'QUESTIONS TO ASK MY TUTOR' in txt)
        pt.click('#btnTCopy'); pt.wait_for_function("document.getElementById('notice').textContent.includes('Copied')")
        check('tutor: copy gives feedback', True)
        pt.click('#btnTAI'); pt.wait_for_function("document.getElementById('tutorSheet').textContent.includes('written with AI')")
        check('tutor: AI writes specific questions only when asked', 'Why does the plant need light?' in pt.inner_text('#tutorSheet') and 'stuck on why plants need light' in pt.inner_text('#tutorSheet') and 'meet a tutor' in tp[-1] and 'banana split' in tp[-1])
        pt.click('#btnTBack'); pt.wait_for_selector('#results:not([hidden])')
        check('tutor: back returns to the results', pt.is_visible('#resultList'))
        check('tutor: no page errors', not terr)
        po = b.new_context().new_page(); po.goto(URL + '?demo=1&nolesson=1')
        po.evaluate("document.getElementById('safe').checked = true"); finish_quiz(po, 'banana split'); po.click('#btnTutor'); po.wait_for_selector('#tutor:not([hidden])')
        check('tutor: works offline with standard questions and no AI button', 'Can you explain' in po.inner_text('#tutorSheet') and po.is_hidden('#btnTAI') and 'Key ideas:' in po.inner_text('#tutorSheet'))
        pk = b.new_context().new_page(); pk.add_init_script("localStorage.setItem('tb_blind','1')"); pk.goto(URL + '?demo=1&nolesson=1')
        pk.evaluate("document.getElementById('safe').checked = true"); finish_quiz(pk, 'banana'); pk.keyboard.press('KeyO'); pk.wait_for_selector('#tutor:not([hidden])', timeout=5000)
        check('tutor: blind key O opens the sheet', pk.is_visible('#tutorSheet'))

        pc = b.new_context().new_page(); pc.goto(URL + '?demo=1&nolesson=1'); pc.evaluate("document.getElementById('safe').checked = true")
        pc.wait_for_selector('#quiz:not([hidden])') if pc.is_visible('#quiz') else None
        finish_quiz(pc, 'banana split')
        check('cedar: tree svg and spoken/text description on results', pc.locator('#cedarSvg path.tier, #cedarSvg ellipse.trunk').count() >= 1 and len(pc.inner_text('#cedarCap')) > 10 and pc.get_attribute('#cedarSvg', 'role') == 'img')

        fake = """sessionStorage.setItem("tb_intro", "1"); window.TB_CLOUD_BACKEND = (function(){ let u = null, cb = null; const db = {}; window.__db = db;
          const set = x => { u = x; cb && cb(u); };
          return { onAuth: f => { cb = f; f(u); },
            signIn: async (e, p) => { if (!db[e] || db[e].pw !== p) { const er = new Error('bad'); er.code = 'auth/invalid-credential'; throw er; } set({ uid: e, email: e }); },
            signUp: async (e, p) => { db[e] = { pw: p, s: [], type: null }; set({ uid: e, email: e }); }, getType: async uid => db[uid].type, setType: async (uid, t) => { db[uid].type = t; }, reset: async e => {}, signOut: async () => set(null),
            add: async (uid, d) => { db[uid].s.unshift(d); return 's' + db[uid].s.length; }, setTutor: async (uid, id, t) => { db[uid].s[0].tutor = t; }, list: async uid => db[uid].s }; })();"""
        pa = b.new_context().new_page(); aerr = []; pa.on('pageerror', lambda e: aerr.append(str(e)))
        pn = b.new_context().new_page(); pn.goto(URL)
        check('accounts: hidden and no login wall when not configured', pn.is_hidden('#btnAcct') and pn.is_hidden('#gate') and pn.is_visible('.top'))
        pa.add_init_script(fake); pa.goto(URL + '?demo=1&nolesson=1')
        pa.wait_for_selector('#gateForm', state='visible')
        check('login wall: the first thing visible is the sign-in page, the app is hidden', pa.is_visible('#gate') and pa.is_hidden('.top') and pa.is_hidden('#capture') and pa.is_hidden('#quiz'))
        pa.click('#gateGo')
        check('login wall: empty submit shows a message', len(pa.inner_text('#gateErr')) > 5 and pa.is_visible('#gate'))
        pa.fill('#gateEmail', 'nobody@example.com'); pa.fill('#gatePass', 'wrongpass'); pa.click('#gateGo')
        pa.wait_for_function("document.getElementById('gateErr').textContent.toLowerCase().includes('wrong')")
        check('login wall: wrong credentials are refused with a clear message', pa.is_visible('#gate') and pa.is_hidden('.top'))
        pa.click('#gTabUp'); check('login wall: tabs switch to create-account', 'Create' in pa.inner_text('#gateTitle'))
        pa.fill('#gateEmail', 'sara@example.com'); pa.fill('#gatePass', 'secret12'); pa.click('#gateGo')
        pa.wait_for_selector('#gate', state='hidden'); pa.wait_for_selector('.top', state='visible')
        check('login wall: registering opens the app', pa.is_visible('.top') and pa.is_hidden('#gate'))
        pa.click('#btnAcct'); pa.wait_for_selector('#acctIn2:not([hidden])')
        check('accounts: signed-in view shows the email', 'sara@example.com' in pa.inner_text('#acctAs'))
        pa.click('#acctClose'); pa.evaluate("document.getElementById('safe').checked = true"); finish_quiz(pa, 'banana split')
        saved = pa.evaluate("window.__db['sara@example.com'].s")
        check('accounts: score and missed questions saved, answers never', len(saved) == 1 and saved[0]['max'] == 100 and saved[0]['lang'] == 'en' and len(saved[0]['missed']) >= 1 and 'banana' not in json.dumps({k: v for k, v in saved[0].items() if k != 'tutor'}))
        pa.click('#btnAcct'); pa.wait_for_function("document.querySelectorAll('#acctHist li').length === 1 && document.getElementById('acctHist').textContent.includes('/100')")
        check('accounts: history lists saved session', True)
        check('accounts: tutor summary saved and shown in history', 'TUTOR SUMMARY' in saved[0]['tutor'] and pa.locator('#acctHist details pre').count() == 1 and 'TUTOR SUMMARY' in pa.text_content('#acctHist details pre'))
        pa.click('#acctOutBtn'); pa.wait_for_selector('#gate', state='visible')
        check('login wall: signing out brings the sign-in page back and hides the app', pa.is_hidden('.top') and pa.is_visible('#gateForm'))
        pa.fill('#gateEmail', 'sara@example.com'); pa.fill('#gatePass', 'secret12'); pa.click('#gateGo'); pa.wait_for_selector('#gate', state='hidden')
        check('login wall: signing back in works; no page errors', pa.is_visible('.top') and not aerr)

        pw = b.new_context().new_page(); pw.goto(URL + '?demo=1&nolesson=1&safe=1'); pw.evaluate("document.getElementById('safe').checked = true")
        pw.wait_for_selector('#quiz:not([hidden])')
        pw.fill('#answer', ' '.join('word%d' % i for i in range(150)))
        check('word limit: typing is capped at 100 words with a live counter', pw.evaluate("document.getElementById('answer').value.trim().split(/\\s+/).length") == 100 and '100 / 100' in pw.inner_text('#wordCount'))
        pw.fill('#answer', 'one two three'); check('word limit: counter follows the answer', '3 / 100' in pw.inner_text('#wordCount'))
        b.close()
finally:
    srv.terminate()

print('\nFAILED: ' + ', '.join(fails) if fails else '\nAll e2e checks passed')
sys.exit(1 if fails else 0)
