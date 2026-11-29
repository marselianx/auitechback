(function () {
  const C = window.TB_CONFIG, T = window.TB;
  const $ = id => document.getElementById(id);
  const setTx = (id, str) => { const el = $(id); if (el) (el.querySelector(':scope > .tx') || el).textContent = str; };
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); else console.warn('Missing #' + id + ' (stale cached index.html?)'); };

  window.addEventListener('error', e => { const n = $('notice'); if (n) { n.hidden = false; n.textContent = 'Script error: ' + e.message + ' (' + String(e.filename || '').split('/').pop() + ':' + e.lineno + ')'; } });
  window.addEventListener('unhandledrejection', e => { const n = $('notice'); if (n) { n.hidden = false; n.textContent = 'Error: ' + (e.reason && e.reason.message || e.reason); } });
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  const langByCode = c => window.TB_LANGS.find(l => l.code === c) || window.TB_LANGS[0];

  const S = { lang: langByCode(store.get('tb_lang') || 'en'), mode: store.get('tb_mode') === 'und' ? 'und' : 'study', userType: 'student', retry: null, fb: null, und: null, source: null, course: null, idx: 0,
              results: [], busy: false, n: Math.min(C.maxQuestions, Math.max(C.minQuestions, parseInt(store.get('tb_n')) || C.defaultQuestions)), listening: false };
  const t = k => window.TB_t(S.lang.code, k);
  const tf = (k, v) => Object.keys(v || {}).reduce((s, x) => s.split('{' + x + '}').join(v[x]), t(k));


  function applyLanguage() {
    document.documentElement.lang = ({ ary: 'ar-MA', ber: 'zgh-Latn', zgh: 'zgh-Tfng' })[S.lang.code] || S.lang.code;
    document.documentElement.dir = S.lang.dir;
    const set = (id, k) => { const el = $(id); if (el) (el.querySelector(':scope > .tx') || el).textContent = t(k); };
    set('brandA', 'brandA'); set('brandB', 'brandB'); set('tagline', 'tagline');
    document.title = t('brandA') + ' ' + t('brandB') + ' – ' + t('tagline'); set('lblLang', 'language'); set('lblDys', 'dyslexic'); set('lblEasy', 'easyRead'); set('lblBridge', 'bridge'); set('termsTitle', 'termsTitle'); set('fbEnglishLbl', 'englishLbl'); set('fbModelLbl', 'modelLbl'); set('btnEnglish', 'sayEnglish'); set('btnListenE', 'listen'); set('fbGapLbl', 'gapLbl'); set('fbSimpleLbl', 'simplerLbl'); set('btnMoreSimple', 'moreSimple'); set('btnListenS', 'listen'); set('btnTutor', 'tutorBtn'); set('lblAcctBtn', 'acctBtn'); set('acctTitle', 'acctTitle'); set('acctHint', 'acctHint'); set('lblAcctEmail', 'acctEmail'); set('lblAcctPass', 'acctPassword'); set('acctIn', 'acctSignIn'); set('acctUp', 'acctCreate'); set('acctForgot', 'acctForgot'); set('acctOutBtn', 'acctSignOut'); set('acctHistTitle', 'acctHistory'); set('acctClose', 'acctClose'); set('tutorTitle', 'tutorTitle'); set('btnTCopy', 'tutorCopy'); set('btnTCle', 'tutorCle'); set('btnTDownload', 'tutorDownload'); set('btnTPrint', 'tutorPrint'); set('btnTShare', 'tutorShare'); set('btnTAI', 'tutorAI'); set('btnTBack', 'tutorBack'); setTx('tutorHint', t('tutorHint') + ' ' + t('tutorLangNote')); set('btnRetry', 'tryFollow'); setTx('retryTag', t('followTag')); set('lblBlind', 'blindMode'); refreshKeysHelp(); set('lblSafe', 'safeMode');
    set('lblSettingsBtn', 'settings'); set('stp1', 'stepCapture'); set('stp2', 'question'); set('stp3', 'results'); set('lblAuto', 'autoRead'); set('lblFs', 'textSize'); set('btnPrint', 'print'); set('hCapture', 'stepCapture'); set('photoHint', 'photoHint');
    set('lblPhoto', 'choosePhoto'); set('lblDoc', 'uploadDoc'); set('lblTts', 'ttsEngine'); set('optBrowser', 'ttsBrowser'); set('optExternal', 'ttsExternal'); set('btnDemo', 'useDemo'); setTx('btnStart', t('start').replace('{n}', S.n)); set('lblQn', 'numQuestions');
    set('lblAnswer', 'answerLabel'); set('btnListenQ', 'listen'); set('btnSubmit', 'submit');
    set('fbScoreLbl', 'score'); set('btnListenF', 'listen'); set('hResults', 'results');
    set('btnRestart', 'restart'); set('lblModes', 'modes'); set('modeStudy', 'modeStudy'); set('modeUnderstand', 'modeUnderstand'); set('uTitle', 'uTitle'); set('uPrivacy', 'uPrivacy');
    set('btnExplain', 'uGo'); set('btnSample', 'uSample'); set('btnListenU', 'listen'); set('btnUAgain', 'uAgain'); set('btnUPrint', 'print'); set('btnListenL', 'listen'); set('btnStartQuiz', 'startQuiz'); set('lessonLead', 'lessonLead'); set('lessonPointsTitle', 'keyIdeas'); applyMode();
    if (S.course && !$('lesson').hidden) renderLesson();
    if (S.und && !$('understand').hidden) window.TBUnderstand.render($('uBody'), S.und, t, S.und.sample ? 'ltr' : S.lang.dir);
    set('dlgTitle', 'settings'); set('lblKey', 'apiKey'); set('lblProv', 'provider'); set('lblModel', 'model'); set('lblHf', 'hfToken');
    set('dlgSave', 'save'); set('dlgClose', 'close');
    $('answer').placeholder = t('answerPh');
    setTx('btnMic', S.listening ? t('stopDictate') : t('dictate'));
    const last = S.idx >= (S.course ? S.course.questions.length - 1 : 9);
    setTx('btnNext', last ? t('finish') : t('next'));
    if (S.course && !$('quiz').hidden) { renderQuestionText(); updateMic(); }
    if (!$('results').hidden) renderResults();
  }

  const blindOn = () => !!($('blind') && $('blind').checked);
  const annLang = () => { const l = voiceLang(); return l.code === 'ber' || l.code === 'zgh' ? langByCode('en') : l; };
  function bt(key, vars) {
    const d = window.TB_I18N, c = annLang().code;
    let s = (d[c] && d[c][key]) || (c === 'ary' && d.ar[key]) || d.en[key] || key;
    Object.keys(vars || {}).forEach(k => { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  let pendingNote = '', noteTimer = 0;
  function takeNote() { const n = pendingNote; pendingNote = ''; clearTimeout(noteTimer); return n ? n + ' ' : ''; }
  function voiceWarn(r) {
    if (!r || !r.fallbackReason) return;
    const n = $('notice'); n.hidden = false;
    n.textContent = 'External voice failed (' + r.fallbackReason + '), so the browser voice was used. Check Settings → Voice engine.';
  }
  async function say(text) {
    if (!blindOn() || !text) return { ok: false };
    sayTok++;
    const sr = $('sr'); sr.textContent = '';
    const r = await window.TBVoice.speak(text, annLang(), null);
    voiceWarn(r);
    if (!r.ok) setTimeout(() => { sr.textContent = text; }, 30);
    return r;
  }
  function refreshKeysHelp() {
    const el = $('keysHelp'); if (!el) return;
    el.hidden = !blindOn(); el.textContent = blindOn() ? helpText() : '';
  }
  function notice(msg) {
    const n = $('notice'); n.textContent = msg || ''; n.hidden = !msg;
    pendingNote = msg || ''; clearTimeout(noteTimer);
    if (msg && blindOn()) noteTimer = setTimeout(() => { const m = takeNote(); if (m) say(m); }, 120);
  }
  function show(id) {
    ['capture', 'lesson', 'quiz', 'results', 'understand', 'tutor'].forEach(s => { $(s).hidden = s !== id; });
    document.body.classList.toggle('tutorOn', id === 'tutor');
    window.TBUI.step(id === 'capture' ? 1 : id === 'quiz' || id === 'lesson' ? 2 : id === 'results' || id === 'tutor' ? 3 : 1); window.TBUI.replay($(id), 'enter');
    window.scrollTo({ top: 0, behavior: window.TBUI.reduce() ? 'auto' : 'smooth' });
  }
  function setBusy(b, label) {
    S.busy = b; document.body.classList.toggle('busy', !!b);
    ['btnDemo', 'btnSubmit', 'btnNext'].forEach(id => { $(id).disabled = b; });
    $('btnStart').disabled = b || !S.source; $('btnExplain').disabled = b || !S.source; $('btnSample').disabled = b;
    $('spin').hidden = !b;
    if (label) notice(label);
  }

  function showSource() {
    const src = S.source;
    $('preview').hidden = !(src && src.kind === 'image');
    if (src && src.kind === 'image') { $('preview').src = src.dataUrl; $('preview').alt = src.name || 'course photo'; }
    $('docChip').hidden = !(src && src.kind !== 'image');
    $('docChip').textContent = src && src.kind !== 'image' ? t('docLabel') + ': ' + src.name : '';
    $('btnStart').disabled = !src; $('btnExplain').disabled = !src;
  }

  async function onPhoto(ev) {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    say(bt('blindFileReading', { name: f.name }));
    let ok = true;
    try { S.source = { kind: 'image', name: f.name, dataUrl: await window.TBCapture.prepare(f) }; notice(''); }
    catch (e) { ok = false; S.source = null; notice(t('unreadable')); }
    $('docFile').value = ''; ev.target.value = ''; showSource();
    if (ok) say(bt('blindFileOk', { name: f.name })); else say(bt('blindFileFail', { name: f.name }));
  }

  async function onDoc(ev) {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    S.source = null; showSource();
    $('docChip').hidden = false; $('docChip').textContent = '… ' + f.name;
    say(bt('blindFileReading', { name: f.name }));
    let ok = true;
    try { S.source = await window.TBCapture.prepareDocument(f); notice(''); }
    catch (e) { ok = false; S.source = null; notice(t('docFail') + (e.message && !/^[A-Z_]+$/.test(e.message) ? ' [' + e.message + ']' : '')); }
    $('photo').value = ''; ev.target.value = ''; showSource();
    if (ok) say(bt('blindFileOk', { name: f.name })); else say(bt('blindFileFail', { name: f.name }));
  }

  async function startCourse(forceDemo) {
    if (S.busy) return;
    const safe = $('safe').checked;
    let course = null, msg = '';
    if (!forceDemo && !safe && S.source && window.TBGemini.hasKey()) {
      setBusy(true, t('analyzing'));
      try { await window.TBCapture.ensurePdfText(S.source); course = await window.TBGemini.analyzeCourse(S.source, S.lang, S.n, { bridge: $('bridge').checked }); }
      catch (e) { console.error('AI analyze failed:', e); msg = (e.message === 'unreadable' ? t('unreadable') : t('offlineNotice')) + ' [' + reason(e) + ']'; }
    } else if (!forceDemo) {
      msg = t('offlineNotice') + ' [' + (safe ? 'Safe mode is ON' : !S.source ? 'no photo or document selected' : 'no API key saved in Settings') + ']';
    }
    if (!course) {
      course = window.TB_buildCachedCourse(S.lang.code, { bridge: $('bridge').checked });
      if (S.n > course.questions.length) msg = (msg ? msg + ' ' : '') + t('demoMax').replace('{n}', course.questions.length);
      course.questions = course.questions.slice(0, S.n);
      if (course.langFallback) msg = (msg ? msg + ' ' : '') + t('langFallback');
    }
    S.course = course; S.idx = 0; S.results = []; S.tutorAI = null; S.cloudId = null;
    setBusy(false); notice(msg);
    if (course.explanation && !new URLSearchParams(location.search).has('nolesson')) { show('lesson'); renderLesson(true); }
    else { show('quiz'); renderQuestion(); }
  }

  function renderLesson(fresh) {
    const c = S.course, d = c.langFallback ? 'ltr' : S.lang.dir;
    $('lessonTitle').textContent = c.title || ''; $('lessonText').textContent = c.explanation || '';
    $('lessonText').dir = d; $('lessonPoints').dir = d; $('lessonTitle').dir = isBridge() ? 'ltr' : d;
    const terms = c.terms || [];
    $('lessonTermsTitle').hidden = !terms.length; $('lessonTerms').hidden = !terms.length; $('lessonTerms').dir = d;
    $('lessonTerms').replaceChildren(...terms.flatMap(x => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = x.term_en; dt.dir = 'ltr'; dd.textContent = x.meaning; return [dt, dd]; }));
    $('lessonPoints').replaceChildren(...(c.points || []).map(x => Object.assign(document.createElement('li'), { textContent: x })));
    $('lessonPointsTitle').hidden = !(c.points && c.points.length);
    if (fresh) {
      window.TBVoice.stop();
      if (blindOn()) say(takeNote() + lessonSpeech() + ' ' + bt('blindLesson'));
      else if ($('auto').checked) speakWithFallback(lessonSpeech(), null, 'btnListenL');
      $('btnStartQuiz').focus({ preventScroll: true });
    }
  }
  const lessonSpeech = () => (S.course ? [isBridge() ? '' : S.course.title, S.course.explanation].filter(Boolean).join('. ') : '');
  function startQuiz() { window.TBVoice.stop(); show('quiz'); renderQuestion(); }

  function reason(e) {
    const m = String(e && e.message || e);
    if (e && e.name === 'AbortError') return 'timeout after ' + (C.aiTimeoutMs / 1000) + 's';
    if (/HTTP 400/.test(m)) return 'HTTP 400: bad request or invalid API key';
    if (/HTTP 403/.test(m)) return 'HTTP 403: key not allowed (check key / region / account)';
    if (/HTTP 404/.test(m)) return 'HTTP 404: model name not found, change Model in Settings';
    if (/HTTP 429/.test(m)) return 'HTTP 429: free quota reached, wait a minute';
    if (/Failed to fetch|NetworkError/.test(m)) return 'network blocked (offline, VPN or extension?)';
    return m;
  }

  const voiceLang = () => (S.course && S.course.langFallback ? langByCode('en') : S.lang);
  const isBridge = () => !!(S.course && S.course.bridge);
  const qLang = () => (isBridge() ? langByCode('en') : voiceLang());
  const dictLang = () => (S.retry && S.retry.mode === 'en' ? langByCode('en') : S.lang);
  const helpText = () => [bt('blindHelp'), bt('blindHelp2'), isBridge() ? bt('blindHelp3') : '', bt('blindHelp4')].filter(Boolean).join(' ');
  let sayTok = 0;
  async function sayParts(parts) {
    if (!blindOn()) return;
    const my = ++sayTok, sr = $('sr'); sr.textContent = '';
    const list = parts.filter(p => p && p.text);
    for (const p of list) {
      const r = await window.TBVoice.speak(p.text, p.lang || annLang(), null);
      if (my !== sayTok || r.stale) return;
      voiceWarn(r);
      if (!r.ok) { setTimeout(() => { if (my === sayTok) sr.textContent = list.map(x => x.text).join(' '); }, 30); return; }
    }
  }
  const cacheKey = i => (S.course && S.course.id && !S.course.langFallback ? S.course.id + '-q' + (i + 1) : null);

  function renderQuestionText() {
    const n = S.course.questions.length, q = S.course.questions[S.idx];
    $('qCount').textContent = t('question') + ' ' + (S.idx + 1) + ' ' + t('of') + ' ' + n;
    $('courseTitle').textContent = (S.course.title && typeof S.course.title === 'string') ? S.course.title : '';
    $('prog').max = n; $('prog').value = S.idx + 1;
    $('qText').textContent = S.retry ? S.retry.text : q.text; window.TBUI.replay($('qText'), 'swap'); $('retryTag').hidden = !S.retry;
    const d = S.course.langFallback ? 'ltr' : S.lang.dir;
    $('qText').dir = isBridge() ? 'ltr' : d; $('answer').dir = S.lang.dir;
  }

  function renderQuestion() {
    window.TBVoice.stop(); stopDictation(); S.retry = null; S.fb = null;
    renderQuestionText();
    $('answer').value = ''; updCount(); $('answer').disabled = false; $('answer').lang = S.lang.code === 'zgh' ? 'zgh-Tfng' : S.lang.code === 'ber' ? 'zgh-Latn' : S.lang.code === 'ary' ? 'ar-MA' : S.lang.code;
    $('feedback').hidden = true; $('fbRing').style.setProperty('--p', 0); $('btnSubmit').hidden = false; $('btnSubmit').disabled = false;
    $('btnMic').disabled = false; updateMic();
    applyLanguage();
    if (blindOn()) sayQuestion();
    else if ($('auto').checked) speakWithFallback(S.course.questions[S.idx].text, isBridge() ? null : cacheKey(S.idx), null, qLang());
  }

  function sayQuestion() {
    const text = S.retry ? S.retry.text : S.course.questions[S.idx].text;
    if (isBridge()) return sayParts([{ text: takeNote() + bt('blindQ', { i: S.idx + 1, n: S.course.questions.length, text: '' }) }, { text, lang: langByCode('en') }]);
    return say(takeNote() + bt('blindQ', { i: S.idx + 1, n: S.course.questions.length, text }));
  }
  function feedbackSpeech() {
    const r = S.results[S.idx]; if (!r) return '';
    const q = S.course.questions[S.idx];
    const gap = !$('fbGap').hidden ? ' ' + $('fbGapLbl').textContent + ' ' + $('fbGapText').textContent : '';
    const simple = !$('fbSimple').hidden ? ' ' + bt('blindSimple', { text: $('fbSimpleText').textContent }) : '';
    const delta = !$('fbDelta').hidden ? ' ' + $('fbDelta').textContent : '';
    return bt('blindFb', { s: r.score, fb: r.feedback }) + delta + gap + simple + (q.expected && r.score < 8 && !isBridge() ? ' ' + bt('blindKey', { k: q.expected }) : '');
  }

  async function speakWithFallback(text, key, btnId, lang) {
    const btn = $(btnId || 'btnListenQ'); window.TBUI.speaking(btn, true);
    const r = await window.TBVoice.speak(text, lang || voiceLang(), key);
    window.TBUI.speaking(btn, false);
    voiceWarn(r);
    if (!r.ok) notice(t('voiceUnavailable') + (r.reason ? ' [' + r.reason + ']' : ''));
    return r;
  }

  const MIC_KEYS = { 'not-allowed': 'micBlocked', 'service-not-allowed': 'micBlocked', network: 'micNet', 'audio-capture': 'micNone', file: 'micFile' };
  const micMsg = r => (MIC_KEYS[r] ? t(MIC_KEYS[r]) : t('micUnavailable') + (r && r !== 'unsupported' ? ' [' + r + ']' : ''));
  let aiRec = null, micTok = 0;

  function resetMicBtn() { S.listening = false; setTx('btnMic', t('dictate')); $('btnMic').classList.remove('live'); }
  function stopDictation() { micTok++; window.TBVoice.stopListening(); window.TBVoice.cancelRecording(); aiRec = null; resetMicBtn(); }
  const MAX_WORDS = 100;
  function updCount() {
    const el = $('answer'), n = window.TB.countWords(el.value);
    $('wordCount').textContent = n + ' / ' + MAX_WORDS + ' ' + t('wordsUnit'); $('wordCount').classList.toggle('full', n >= MAX_WORDS);
  }
  function capAnswer() {
    const el = $('answer'), cut = window.TB.limitWords(el.value, MAX_WORDS);
    if (cut !== el.value) { el.value = cut; notice(t('wordLimit')); }
    updCount();
  }
  function appendAnswer(txt, base) { $('answer').value = (base !== undefined ? base : ($('answer').value ? $('answer').value.trim() + ' ' : '')) + txt; capAnswer(); }

  async function startAiDictation(tok) {
    try { aiRec = await window.TBVoice.startRecording(); }
    catch (e) { resetMicBtn(); return notice(micMsg(e && e.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed')); }
    if (tok !== micTok) { window.TBVoice.cancelRecording(); aiRec = null; return; }
    S.listening = true; setTx('btnMic', t('stopDictate')); $('btnMic').classList.add('live'); notice('');
  }

  async function toggleMic() {
    if (S.listening) {
      if (aiRec) {
        const rec = aiRec; aiRec = null; const tok = micTok; resetMicBtn();
        document.body.classList.add('busy'); notice(t('transcribing'));
        const r = await window.TBVoice.transcribe(await rec.stop(), dictLang());
        document.body.classList.remove('busy'); if (tok !== micTok) return;
        if (r.ok) { appendAnswer(r.text); notice(''); } else notice(micMsg(r.reason));
        return;
      }
      return window.TBVoice.stopListening();
    }
    const mode = window.TBVoice.dictationMode(dictLang()), tok = ++micTok;
    if (!mode) return notice(isTamazight() ? t('micBer') : micMsg('unsupported'));
    if (mode === 'ai') return startAiDictation(tok);
    S.listening = true; setTx('btnMic', t('stopDictate')); $('btnMic').classList.add('live'); notice('');
    const base = $('answer').value ? $('answer').value.trim() + ' ' : '';
    const r = await window.TBVoice.listen(dictLang(), txt => { if (tok === micTok) appendAnswer(txt, base); });
    if (tok !== micTok) return;
    resetMicBtn();
    if (r.text) appendAnswer(r.text, base);
    else if (r.reason) {

      const canAi = !!window.TBGemini.hasKey() && !!navigator.mediaDevices && typeof MediaRecorder !== 'undefined';
      if (canAi && ['network', 'service-not-allowed', 'language-not-supported', 'unsupported', 'start-failed'].includes(r.reason) && (localStorage.getItem('tb_stt') || 'auto') !== 'browser') {
        notice(micMsg(r.reason)); return startAiDictation(++micTok);
      }
      notice(micMsg(r.reason));
    }
  }

  const isTamazight = () => dictLang().code === 'ber' || dictLang().code === 'zgh';
  const KEYS_LATN = ['ɛ', 'ɣ', 'ḥ', 'ṭ', 'ḍ', 'ṛ', 'ṣ', 'ẓ', 'č', 'ǧ'];
  const KEYS_TFNG = ['ⴰ', 'ⴱ', 'ⴳ', 'ⴳⵯ', 'ⴷ', 'ⴹ', 'ⴻ', 'ⴼ', 'ⴽ', 'ⴽⵯ', 'ⵀ', 'ⵃ', 'ⵄ', 'ⵅ', 'ⵇ', 'ⵉ', 'ⵊ', 'ⵍ', 'ⵎ', 'ⵏ', 'ⵓ', 'ⵔ', 'ⵕ', 'ⵖ', 'ⵙ', 'ⵚ', 'ⵛ', 'ⵜ', 'ⵟ', 'ⵡ', 'ⵢ', 'ⵣ', 'ⵥ', 'ⵯ'];
  function insertAtCaret(ch) {
    const a = $('answer'); if (a.disabled) return;
    const st = a.selectionStart == null ? a.value.length : a.selectionStart, en = a.selectionEnd == null ? st : a.selectionEnd;
    if (ch === '\b') { const from = st === en ? Math.max(0, st - 1) : st; a.value = a.value.slice(0, from) + a.value.slice(en); a.selectionStart = a.selectionEnd = from; }
    else { a.value = a.value.slice(0, st) + ch + a.value.slice(en); a.selectionStart = a.selectionEnd = st + ch.length; }
    a.focus(); a.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function updateMic() {
    const mode = window.TBVoice.dictationMode(dictLang()), tam = isTamazight();
    $('btnMic').hidden = !mode;
    $('answer').lang = ({ zgh: 'zgh-Tfng', ber: 'zgh-Latn', ary: 'ar-MA' })[dictLang().code] || dictLang().code;
    $('tkb').hidden = !tam; $('micHint').hidden = !tam; $('micHint').textContent = tam ? t('micBer') : '';
    if (tam) {
      const keys = S.lang.code === 'zgh' ? KEYS_TFNG : KEYS_LATN;
      const frag = keys.concat(['␣', '⌫']).map(k => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'key' + (k.length > 1 || k === '␣' || k === '⌫' ? ' wide' : ''); b.textContent = k;
        b.setAttribute('aria-label', k === '␣' ? 'space' : k === '⌫' ? 'backspace' : k);
        b.addEventListener('click', () => insertAtCaret(k === '␣' ? ' ' : k === '⌫' ? '\b' : k)); return b;
      });
      $('tkKeys').replaceChildren(...frag);
      $('tkConvert').textContent = S.lang.code === 'zgh' ? 'Aa → ⵜⴰ' : 'ⵜⴰ → Aa';
      $('tkConvert').title = S.lang.code === 'zgh' ? 'Convert the Latin letters you typed into Tifinagh' : 'Convert Tifinagh into Latin letters';
    }
  }
  function convertAnswer() {
    const a = $('answer'); if (a.disabled) return;
    a.value = S.lang.code === 'zgh' ? T.latinToTifinagh(a.value) : T.tifinaghToLatin(a.value);
  }

  async function submitAnswer() {
    if (S.busy) return;
    stopDictation();
    capAnswer();
    const answer = $('answer').value.trim();
    if (!answer) return notice(t('emptyAnswer'));
    const q = S.course.questions[S.idx], retry = S.retry;
    if (retry && retry.mode === 'en') return submitEnglish(q, answer);
    const asked = retry ? { text: retry.text, expected: q.expected, groups: q.groups, need: q.need } : q;
    setBusy(true, t('evaluating'));
    let ev = null;
    const useAI = !$('safe').checked && window.TBGemini.hasKey();
    if (useAI) { try { ev = await window.TBGemini.evaluateAnswer(asked, answer, S.lang, { easy: $('easy').checked, retry: !!retry, bridge: isBridge() }); } catch (e) { ev = null; } }
    const offline = !ev;
    if (!ev) ev = localEvaluate(q, answer);
    ev.ai = !offline;
    setBusy(false); notice(offline ? t('offlineNotice') : '');
    if (retry) {
      const final = Math.max(retry.first, ev.score);
      S.results[S.idx] = Object.assign({}, S.results[S.idx], { answer, score: final, feedback: ev.feedback, signal: T.signalForScore(final), first: retry.first, retried: true });
      S.retry = null; $('retryTag').hidden = true; $('qText').textContent = q.text;
      showFeedback(Object.assign({}, ev, { score: final, gap: '', simpler: '', followUp: '' }), q, { retried: true, first: retry.first, second: ev.score });
    } else {
      S.results[S.idx] = { question: q.text, answer, score: ev.score, feedback: ev.feedback, signal: ev.signal, gap: ev.gap || '', expected: q.expected || '' };
      showFeedback(ev, q, {});
    }
  }

  function localEvaluate(q, answer) {
    const spec = q.groups ? q : Object.assign({}, q, T.deriveGroups(q.expected));
    const r = T.fallbackEvaluate(answer, spec);
    const msg = t(r.tier === 'good' ? 'fbGood' : r.tier === 'partial' ? 'fbPartial' : 'fbPoor');
    return { score: r.score, signal: r.signal, feedback: msg };
  }

  function showFeedback(ev, q, opt) {
    opt = opt || {};
    $('fbScore').textContent = ev.score;
    $('fbText').textContent = ev.feedback;
    const keyEl = $('fbKey');
    keyEl.hidden = !(q.expected && ev.score < 8);
    keyEl.textContent = q.expected ? t('keyIdeas') + ': ' + q.expected : '';
    const loop = !opt.retried && ev.score < 8;
    const fu = loop ? (ev.followUp || (ev.ai ? '' : t('retryGeneric') + ' ' + q.text)) : '';
    S.fb = { followUp: fu };
    $('fbGapText').textContent = loop ? ev.gap || '' : ''; $('fbGap').hidden = !(loop && ev.gap);
    $('fbSimpleText').textContent = loop ? ev.simpler || '' : ''; $('fbSimple').hidden = !(loop && ev.simpler);
    $('btnMoreSimple').hidden = !ev.ai; $('btnRetry').hidden = !fu;
    $('btnEnglish').hidden = !(isBridge() && ev.ai && !(S.results[S.idx] && S.results[S.idx].english)); $('fbEnglish').hidden = !(S.results[S.idx] && S.results[S.idx].english);
    if (!$('fbEnglish').hidden) renderEnglish(S.results[S.idx].english);
    $('fbGap').dir = $('fbSimple').dir = S.lang.dir;
    $('fbDelta').hidden = !opt.retried;
    if (opt.retried) $('fbDelta').textContent = opt.second > opt.first ? tf('improved', { a: opt.first, b: opt.second }) : tf('notImproved', { a: opt.first });
    $('feedback').hidden = false; $('btnSubmit').hidden = true; $('answer').disabled = true;
    $('btnNext').disabled = false;
    const last = S.idx >= S.course.questions.length - 1;
    setTx('btnNext', last ? t('finish') : t('next'));
    $('fbText').dir = S.lang.dir; $('fbKey').dir = S.course.langFallback || isBridge() ? 'ltr' : S.lang.dir;
    window.TBUI.ring($('fbRing'), ev.score / 10);
    $('fbEmoji').textContent = ev.score >= 8 ? '🎉' : ev.score >= 5 ? '👍' : '💪'; window.TBUI.replay($('fbEmoji'), 'react');
    if (ev.score >= 8) window.TBUI.confetti('small');
    window.TBUI.replay($('feedback'), 'feedback');
    if (blindOn()) say(takeNote() + feedbackSpeech() + ' ' + bt('blindNextHint') + (S.fb.followUp ? ' ' + bt('blindRetryHint') : '') + (!$('btnEnglish').hidden ? ' ' + bt('blindEnglishHint') : ''));
    else if ($('auto').checked) speakWithFallback(ev.feedback + (loop && ev.simpler ? ' ' + ev.simpler : ''), null, 'btnListenF');
    $('btnNext').focus();
  }

  function renderEnglish(e) {
    $('fbEnglishText').textContent = e.feedback; $('fbEnglishText').dir = S.lang.dir;
    $('fbModelText').textContent = e.model || ''; $('fbModelText').parentElement.hidden = !e.model;
  }

  function startEnglish() {
    if (S.busy || !isBridge()) return;
    const q = S.course.questions[S.idx];
    window.TBVoice.stop(); stopDictation();
    S.retry = { mode: 'en', text: q.text };
    $('qText').textContent = q.text; $('retryTag').hidden = false; setTx('retryTag', t('englishTag')); window.TBUI.replay($('qText'), 'swap');
    $('answer').value = ''; updCount(); $('answer').disabled = false; $('feedback').hidden = true; $('btnSubmit').hidden = false; $('btnSubmit').disabled = false; $('btnMic').disabled = false;
    updateMic(); $('answer').focus();
    if (blindOn()) sayParts([{ text: takeNote() + bt('blindEnglish') }, { text: q.text, lang: langByCode('en') }]);
    else if ($('auto').checked) speakWithFallback(q.text, null, null, langByCode('en'));
  }

  async function submitEnglish(q, answer) {
    if ($('safe').checked || !window.TBGemini.hasKey()) return notice(t('offlineNotice'));
    setBusy(true, t('evaluating'));
    let r = null, why = 'AI error';
    try { r = await window.TBGemini.evaluateEnglish(q, answer, S.lang, S.course.terms); } catch (e) { console.error('English check failed:', e); why = reason(e); }
    setBusy(false);
    if (!r) return notice(t('englishFail') + ' [' + why + ']');
    notice('');
    S.retry = null; $('retryTag').hidden = true; setTx('retryTag', t('followTag')); $('qText').textContent = q.text; $('answer').lang = S.lang.code;
    S.results[S.idx] = Object.assign({}, S.results[S.idx], { english: { answer, feedback: r.feedback, model: r.model } });
    renderEnglish(S.results[S.idx].english);
    $('fbEnglish').hidden = false; $('btnEnglish').hidden = true; window.TBUI.replay($('fbEnglish'), 'feedback');
    $('feedback').hidden = false; $('btnSubmit').hidden = true; $('answer').disabled = true; $('btnNext').focus();
    if (blindOn()) sayParts([{ text: r.feedback }, { text: r.model, lang: langByCode('en') }]);
    else if ($('auto').checked) speakWithFallback(r.feedback, null, 'btnListenE');
    updateMic();
  }

  function startRetry() {
    if (!S.fb || !S.fb.followUp || S.busy) return;
    window.TBVoice.stop(); stopDictation();
    S.retry = { text: S.fb.followUp, first: S.results[S.idx].score };
    $('qText').textContent = S.retry.text; $('retryTag').hidden = false; setTx('retryTag', t('followTag')); window.TBUI.replay($('qText'), 'swap');
    $('answer').value = ''; updCount(); $('answer').disabled = false; $('feedback').hidden = true; $('btnSubmit').hidden = false; $('btnSubmit').disabled = false; $('btnMic').disabled = false;
    updateMic(); $('answer').focus();
    if (blindOn()) { if (isBridge()) sayParts([{ text: takeNote() + bt('blindRetry', { text: '' }) }, { text: S.retry.text, lang: langByCode('en') }]); else say(takeNote() + bt('blindRetry', { text: S.retry.text })); }
    else if ($('auto').checked) speakWithFallback(S.retry.text, null, null, isBridge() ? langByCode('en') : undefined);
  }

  async function moreSimple() {
    if (S.busy || !S.fb) return;
    const q = S.course.questions[S.idx];
    setBusy(true, t('evaluating'));
    let txt = '';
    try { txt = await window.TBGemini.simplify(q, $('fbSimpleText').textContent, S.lang); } catch (e) { txt = ''; }
    setBusy(false); notice(txt ? '' : t('simpleFail'));
    if (!txt) return;
    $('fbSimple').hidden = false; $('fbSimpleText').textContent = txt; window.TBUI.replay($('fbSimple'), 'feedback');
    if (blindOn()) say(bt('blindSimple', { text: txt })); else if ($('auto').checked) speakWithFallback(txt, null, 'btnListenS');
  }

  function next() {
    if (S.busy) return;
    if (S.idx < S.course.questions.length - 1) { S.idx++; renderQuestion(); }
    else { window.TBVoice.stop(); show('results'); renderResults(true); }
  }

  const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const tutorData = () => window.TB.buildTutorSheet({ title: S.course.title, date: today(), count: S.course.questions.length, items: S.results, points: S.course.points, terms: S.course.terms, ai: S.tutorAI });
  const tutorText = () => (S.course ? window.TB.tutorSheetText(tutorData()) : '');

  function renderTutor() {
    const s = tutorData(), box = $('tutorSheet');
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const list = (tag, items, fn) => { const l = el(tag); items.forEach(x => { const li = el('li'); fn(li, x); l.append(li); }); return l; };
    const nodes = [el('h2', null, 'Tutor summary: ' + s.title), el('p', 'tmeta', 'Date ' + s.date + ' · Score ' + s.total + '/' + s.max + ' · ' + s.count + ' questions'),
      el('h3', null, "I'm stuck on"), el('p', 'tstuck', s.stuck),
      el('h3', null, 'Topics studied'), list('ul', s.topics, (li, x) => { li.textContent = x; }),
      el('h3', null, 'Concepts I missed')];
    nodes.push(s.missed.length ? list('ol', s.missed, (li, x) => {
      li.append(document.createTextNode(x.question + ' '), el('span', 'tscore', '(' + (x.first != null ? x.first + ' → ' : '') + x.score + '/10)'));
      if (x.missing) li.append(el('br'), document.createTextNode('Missing: ' + x.missing));
    }) : el('p', null, 'None: all answers scored 8 or more.'));
    nodes.push(el('h3', null, 'My own words'));
    if (!s.words.length) nodes.push(el('p', null, 'Nothing to show.'));
    s.words.forEach(x => { nodes.push(el('p', 'tmeta', 'Q: ' + x.question)); nodes.push(el('blockquote', null, x.answer)); });
    nodes.push(el('h3', null, 'Questions to ask my tutor' + (s.aiWritten ? ' (written with AI)' : '')), list('ol', s.questions, (li, x) => { li.textContent = x; }));
    if (s.understood.length) nodes.push(el('h3', null, 'What I already understand'), list('ul', s.understood, (li, x) => { li.textContent = x; }));
    box.replaceChildren(...nodes);
    $('btnTAI').hidden = $('safe').checked || !window.TBGemini.hasKey() || !s.missed.length;
    $('btnTShare').hidden = !navigator.share;
  }

  function showTutor() {
    if (!S.course || !S.results.length) return;
    window.TBVoice.stop(); show('tutor'); renderTutor(); notice('');
    if (blindOn()) say(takeNote() + t('tutorTitle') + '. ' + tutorText());
  }

  async function copyTutor() {
    const txt = tutorText();
    try { await navigator.clipboard.writeText(txt); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) {} ta.remove(); }
    notice(t('tutorCopied'));
  }
  const CLE_EMAIL = 'cle@aui.ma';
  async function sendToCle() {
    const full = tutorText(); if (!full) return;
    const title = (S.course && S.course.title) || '';
    const subject = 'CLE tutoring – ' + title, intro = t('tutorMailIntro') + '\n\n';
    let body = intro + full, cut = false;
    const build = b => 'https://outlook.office.com/mail/deeplink/compose?to=' + encodeURIComponent(CLE_EMAIL) + '&subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(b);
    while (build(body).length > 1900 && body.length > 200) { body = body.slice(0, Math.floor(body.length * 0.85)); cut = true; }
    if (cut) { body = body.replace(/\s+\S*$/, '') + '\n…'; await copyTutor(); }
    const w = window.open(build(body), '_blank');
    if (w) { try { w.opener = null; } catch (e) {} } else location.href = 'mailto:' + CLE_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    notice(cut ? t('tutorMailCut') : t('tutorMailOpened'));
  }
  function downloadTutor() {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([tutorText()], { type: 'text/plain;charset=utf-8' }));
    a.href = url; a.download = 'tutor-summary.txt'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function tutorAI() {
    if (S.busy) return;
    const items = S.results.filter(r => r && r.score < 8);
    setBusy(true, t('evaluating'));
    try { S.tutorAI = await window.TBGemini.tutorQuestions(S.course.title, items); notice('');
      if (acct().enabled() && acct().user()) acct().saveTutor(S.cloudId, tutorText()).catch(e => console.error('Tutor save failed:', e)); }
    catch (e) { console.error('Tutor questions failed:', e); notice(t('tutorAIFail') + ' [' + reason(e) + ']'); }
    setBusy(false); renderTutor();
  }

  function cedarText() { return t('cedar' + window.TB.cedarStage(cedarFrac())); }
  function cedarFrac() { const total = S.results.reduce((a, r) => a + (r ? r.score : 0), 0), max = (S.course ? S.course.questions.length : 10) * 10; return max ? total / max : 0; }
  function renderCedar() {
    const st = window.TB.cedarStage(cedarFrac()), NS = 'http://www.w3.org/2000/svg', svg = $('cedarSvg');
    const mk = (tag, at, cls) => { const e = document.createElementNS(NS, tag); Object.keys(at).forEach(k => e.setAttribute(k, at[k])); if (cls) e.setAttribute('class', cls); return e; };
    const kids = [mk('ellipse', { cx: 60, cy: 124, rx: 44, ry: 5 }, 'ground')];
    if (st === 0) kids.push(mk('ellipse', { cx: 60, cy: 118, rx: 5, ry: 3.5 }, 'trunk'));
    else {
      const h = [0, 22, 48, 74, 100][st], tiers = [0, 1, 3, 5, 7][st];
      kids.push(mk('rect', { x: 57.5, y: 122 - h, width: 5, height: h }, 'trunk'));
      for (let i = 0; i < tiers; i++) {
        const y = 118 - (st === 1 ? 14 : 12 + i * (h - 4) / Math.max(tiers, 1)), w = st === 1 ? 14 : 14 + (tiers - i) * (36 / tiers) + (i === tiers - 1 ? 0 : 6);
        const e = mk('path', { d: 'M' + (60 - w) + ' ' + (y + 9) + ' Q60 ' + (y - 9) + ' ' + (60 + w) + ' ' + (y + 9) + ' Q60 ' + (y + 3) + ' ' + (60 - w) + ' ' + (y + 9) + 'Z' }, 'tier' + (i % 2 ? ' alt' : ''));
        e.style.animationDelay = (i * 90) + 'ms'; kids.push(e);
      }
    }
    svg.replaceChildren(...kids); $('cedarCap').textContent = t('cedar' + st);
  }

  const acct = () => window.TBCloud;
  function renderAcct() {
    const u = acct().user();
    $('acctOut').hidden = !!u; $('acctIn2').hidden = !u;
    if (u) {
      $('acctAs').textContent = t('acctAs') + u.email;
      acct().history().then(list => {
        const ul = $('acctHist'); ul.replaceChildren(...(list.length ? list : [null]).map(x => { const li = document.createElement('li'); if (!x) { li.textContent = t('acctNone'); return li; }
          const head = x.date + ' · ' + x.title + ' · ' + x.total + '/' + x.max;
          if (!x.tutor) { li.textContent = head; return li; }
          const d = document.createElement('details'), sm = document.createElement('summary'), pre = document.createElement('pre');
          sm.textContent = head; pre.textContent = x.tutor; pre.className = 'tutorpre'; pre.dir = 'ltr'; d.append(sm, pre); li.append(d); return li; }));
      }).catch(() => {});
    }
  }
  async function acctDo(fn, okMsg) {
    const em = $('acctEmail').value.trim(), pw = $('acctPass').value;
    $('acctMsg').textContent = '';
    try { await fn(em, pw); $('acctPass').value = ''; if (okMsg) $('acctMsg').textContent = okMsg; }
    catch (e) { $('acctMsg').textContent = t('acctFail') + (e && (e.code || e.message) || e); }
    renderAcct();
  }
  let gateMode = 'in', gateBusy = false;
  function setGateMode(m) {
    gateMode = m; const up = m === 'up';
    $('gTabIn').setAttribute('aria-selected', String(!up)); $('gTabUp').setAttribute('aria-selected', String(up));
    setTx('gateTitle', t(up ? 'gateTitleUp' : 'gateTitleIn')); setTx('gateSub', t(up ? 'gateSubUp' : 'gateSubIn'));
    $('gateType').hidden = !up;
    setTx('gateGo', t(up ? 'acctCreate' : 'acctSignIn')); $('gateForgot').hidden = up; $('gateErr').textContent = '';
    $('gatePass').autocomplete = up ? 'new-password' : 'current-password';
  }
  function gateText() {
    setTx('gTabIn', t('acctSignIn')); setTx('gTabUp', t('acctCreate')); setTx('lblGEmail', t('acctEmail')); setTx('lblGPass', t('acctPassword'));
    setTx('lblGType', t('typeLbl')); setTx('tStudent', t('typeStudent')); setTx('tStudentH', t('typeStudentHint')); setTx('tOther', t('typeOther')); setTx('tOtherH', t('typeOtherHint'));
    setTx('gateForgot', t('acctForgot')); setTx('gateNote', t('acctHint')); setTx('gateCheck', t('gateChecking')); setTx('lblGateLang', t('language'));
    const shown = $('gatePass').type === 'text'; $('gateEye').textContent = shown ? '🙈' : '👁'; $('gateEye').setAttribute('aria-label', t(shown ? 'gateHide' : 'gateShow'));
    setGateMode(gateMode);
  }
  function gateError(e) {
    const c = (e && e.code) || '';
    const k = /invalid-credential|wrong-password|user-not-found|invalid-login/.test(c) ? 'gateErrCred' : /email-already/.test(c) ? 'gateErrExists' : /invalid-email/.test(c) ? 'gateErrEmail' : /weak-password/.test(c) ? 'gateErrWeak' : /too-many/.test(c) ? 'gateErrMany' : /network|Could not load/.test(c + (e && e.message || '')) ? 'gateErrNet' : 'gateErrGen';
    return t(k);
  }
  function gateBusyState(b) { gateBusy = b; $('gateGo').classList.toggle('loading', b); $('gateGo').disabled = b; }
  async function gateSubmit(ev) {
    ev.preventDefault(); if (gateBusy) return;
    const em = $('gateEmail').value.trim(), pw = $('gatePass').value; $('gateErr').textContent = '';
    if (!em || !pw) return void ($('gateErr').textContent = t('gateNeed'));
    gateBusyState(true);
    pendingType = gateMode === 'up' ? (document.querySelector('input[name=gtype]:checked') || {}).value || 'student' : null;
    try { await (gateMode === 'up' ? acct().signUp(em, pw) : acct().signIn(em, pw)); }
    catch (e) { $('gateErr').textContent = gateError(e); }
    gateBusyState(false);
  }
  async function gateForgot() {
    const em = $('gateEmail').value.trim(); if (!em) return void ($('gateErr').textContent = t('gateNeed'));
    try { await acct().reset(em); $('gateErr').style.color = '#0b5d3b'; $('gateErr').textContent = t('acctReset'); setTimeout(() => { $('gateErr').style.color = ''; }, 4000); }
    catch (e) { $('gateErr').textContent = gateError(e); }
  }
  let pendingType = null;
  async function loadType(u) {
    let type = null;
    try { type = await acct().getType(); } catch (e) { console.error('Could not load account type:', e); }
    const key = 'tb_type_' + u.uid;
    if (!type && pendingType) { type = pendingType; acct().setType(type).catch(e => console.error('Could not save account type:', e)); }
    pendingType = null;
    type = type || store.get(key) || 'student';
    store.set(key, type); S.userType = type === 'other' ? 'other' : 'student';
    applyUserType(); applyLanguage();
  }
  async function gateAuth(u) {
    const b = document.body, g = $('gate');
    if (u) { await loadType(u); $('gatePass').value = ''; g.classList.remove('checking'); b.classList.add('gate-leaving'); setTimeout(() => { b.classList.remove('gated', 'gate-leaving'); b.classList.add('entered'); }, 380); }
    else { b.classList.remove('entered', 'gate-leaving'); b.classList.add('gated'); g.classList.remove('checking'); setGateMode('in'); }
  }
  const INTRO_MS = 3550;
  function playIntro() {
    let seen = false;
    try { seen = sessionStorage.getItem('tb_intro') === '1'; sessionStorage.setItem('tb_intro', '1'); } catch (e) {}
    if (seen || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const el = $('intro'), img = $('introGif');
    let done = false;
    const finish = () => { if (done) return; done = true; el.classList.add('out'); document.body.classList.remove('intro-on'); setTimeout(() => el.remove(), 700); };
    el.hidden = false; document.body.classList.add('intro-on');
    el.addEventListener('click', finish);
    img.onload = () => setTimeout(finish, INTRO_MS);
    img.onerror = finish;
    setTimeout(finish, INTRO_MS + 8000);
    img.src = 'img/intro.gif';
  }
  function initGate() {
    if (!acct().enabled()) { document.body.classList.remove('gated'); return; }
    $('gateLang').innerHTML = $('lang').innerHTML; $('gateLang').value = $('lang').value;
    on('gateLang', 'change', e => { $('lang').value = e.target.value; $('lang').dispatchEvent(new Event('change')); });
    on('lang', 'change', e => { $('gateLang').value = e.target.value; setTimeout(gateText, 0); });
    on('gTabIn', 'click', () => setGateMode('in')); on('gTabUp', 'click', () => setGateMode('up'));
    on('gateForm', 'submit', gateSubmit); on('gateForgot', 'click', gateForgot);
    on('gateEye', 'click', () => { const p = $('gatePass'); p.type = p.type === 'password' ? 'text' : 'password'; $('gateEye').setAttribute('aria-pressed', String(p.type === 'text')); gateText(); });
    playIntro();
    gateText(); acct().onChange(gateAuth);
    acct().open().catch(e => { $('gate').classList.remove('checking'); $('gateErr').textContent = gateError(e); });
  }

  async function openAcct() {
    $('acctMsg').textContent = ''; $('acctDlg').showModal();
    try { await acct().open(); } catch (e) { $('acctMsg').textContent = t('acctFail') + e.message; }
    renderAcct();
  }
  async function saveProgress() {
    if (!acct().enabled() || !acct().user() || !S.course) return;
    const items = S.results.filter(Boolean), total = items.reduce((x, r) => x + r.score, 0);
    try {
      S.cloudId = await acct().save({ title: S.course.title, date: today(), lang: S.lang.code, total, max: S.course.questions.length * 10, missed: items.filter(r => r.score < 8).map(r => r.question), tutor: tutorText() });
      notice(t('acctSaved'));
    } catch (e) { console.error('Save failed:', e); notice(t('acctFail') + (e && (e.code || e.message) || e)); }
  }

  function renderResults(fresh) {
    renderCedar();
    if (fresh) saveProgress();
    const total = S.results.reduce((a, r) => a + (r ? r.score : 0), 0);
    const max = (S.course ? S.course.questions.length : 10) * 10;
    $('totalScore').textContent = t('total') + ': ' + total + ' / ' + max;
    const frac = max ? total / max : 0;
    window.TBUI.ring($('totRing'), frac);
    $('totEmoji').textContent = frac >= .8 ? '🏆' : frac >= .5 ? '🌟' : '📚';
    if (fresh && blindOn()) say(resultsSpeech());
    if (fresh) { window.TBUI.replay($('totEmoji'), 'react'); if (frac >= .7) window.TBUI.confetti('big'); }
    $('resultList').replaceChildren(...S.course.questions.map((q, i) => {
      const r = S.results[i] || { score: 0, answer: '', feedback: '' };
      const li = document.createElement('li');
      const badge = document.createElement('span');
      badge.className = 'badge ' + (r.score >= 8 ? '' : r.score >= 5 ? 'mid' : 'low'); badge.textContent = (r.retried ? r.first + ' → ' : '') + r.score + '/10';
      const qt = document.createElement('strong'); qt.textContent = q.text;
      const an = document.createElement('p'); an.className = 'ans'; an.textContent = t('yourAnswer') + ': ' + r.answer;
      const fb = document.createElement('p'); fb.className = 'fbk'; fb.textContent = r.feedback;
      li.style.animationDelay = (i * 60) + 'ms'; li.append(badge, qt, an, fb);
      if (r.english) { const en = document.createElement('p'); en.className = 'fbk'; en.textContent = 'EN: ' + r.english.answer + ' — ' + r.english.feedback; li.append(en); }
      return li;
    }));
  }

  function applyUserType() {
    const other = S.userType === 'other';
    document.body.classList.toggle('nonstudent', other);
    if ($('bridge').closest('label')) $('bridge').closest('label').hidden = other;
    if (other) { S.mode = 'und'; store.set('tb_mode', 'und'); }
    applyMode();
    setTx('acctTypeNow', t(other ? 'typeNowOther' : 'typeNowStudent'));
  }

  function applyMode() {
    const und = S.mode === 'und';
    document.body.classList.toggle('und', und);
    $('modeStudy').setAttribute('aria-pressed', String(!und)); $('modeUnderstand').setAttribute('aria-pressed', String(und));
    document.querySelectorAll('.studyOnly').forEach(n => { n.hidden = und; });
    document.querySelectorAll('.undOnly').forEach(n => { n.hidden = !und; });
    setTx('hCapture', t(und ? 'uTitle' : 'stepCapture')); setTx('photoHint', t(und ? 'uHint' : 'photoHint'));
  }

  function setMode(m) {
    if (S.mode === m || (S.userType === 'other' && m !== 'und')) return;
    window.TBVoice.stop(); stopDictation();
    S.mode = m; store.set('tb_mode', m); S.course = null; S.und = null; S.idx = 0; S.results = [];
    notice(''); show('capture'); applyLanguage();
  }

  const understandSpeech = () => (S.und ? window.TBUnderstand.speechText(S.und, t) : '');

  async function explainDocument(sample) {
    if (S.busy) return;
    let d = null, msg = '';
    if (sample) d = Object.assign({}, window.TBUnderstand.SAMPLE, { sample: true });
    else if (!S.source) return notice(t('uNeedFile'));
    else if ($('safe').checked || !window.TBGemini.hasKey()) return notice(t('uNeedKey'));
    else {
      setBusy(true, t('uWorking'));
      try { await window.TBCapture.ensurePdfText(S.source); d = await window.TBGemini.explainDocument(S.source, S.lang); }
      catch (e) { console.error('Understand failed:', e); msg = t('uFail') + ' [' + reason(e) + ']'; }
      setBusy(false);
    }
    if (!d) return notice(msg);
    S.und = d; notice(sample ? t('uSampleNote') : '');
    window.TBUnderstand.render($('uBody'), d, t, sample ? 'ltr' : S.lang.dir);
    show('understand');
    if (blindOn()) say(takeNote() + understandSpeech());
    else if ($('auto').checked) speakWithFallback(understandSpeech(), null, 'btnListenU');
  }

  function restart() {
    window.TBVoice.stop(); stopDictation();
    S.course = null; S.source = null; S.und = null; S.tutorAI = null; S.idx = 0; S.results = [];
    $('photo').value = ''; $('docFile').value = ''; showSource();
    notice(''); show('capture'); applyLanguage();
  }

  const TP = () => C.ttsPresets[$('ttsPreset').value] || C.ttsPresets.custom;
  function fillTtsFromPreset() {
    const d = TP();
    $('ttsBase').value = d.base || ''; $('ttsModel').value = d.model || ''; $('ttsVoice').value = d.voice || '';
  }
  function loadTtsFields() {
    $('ttsPreset').replaceChildren(...Object.keys(C.ttsPresets).map(k => Object.assign(document.createElement('option'), { value: k, textContent: C.ttsPresets[k].label })));
    $('ttsEngine').value = store.get('tb_tts_engine') || window.TB_G.defaultTts().engine || 'browser';
    $('ttsPreset').value = store.get('tb_tts_preset') || window.TB_G.defaultTts().preset || 'openrouter';
    const d = TP();
    $('ttsBase').value = store.get('tb_tts_base') || d.base || '';
    $('ttsKey').value = store.get('tb_tts_key') || '';
    $('ttsModel').value = store.get('tb_tts_model') || d.model || '';
    $('ttsVoice').value = store.get('tb_tts_voice') || d.voice || '';
    $('ttsExt').hidden = $('ttsEngine').value !== 'external';
    $('ttsMsg').textContent = '';
    $('sttMode').value = store.get('tb_stt') || 'auto'; $('sttModel').value = store.get('tb_stt_model') || '';
  }
  function persistTts() {
    store.set('tb_tts_engine', $('ttsEngine').value); store.set('tb_tts_preset', $('ttsPreset').value);
    store.set('tb_tts_base', $('ttsBase').value.trim()); store.set('tb_tts_key', $('ttsKey').value.trim());
    store.set('tb_tts_model', $('ttsModel').value.trim()); store.set('tb_tts_voice', $('ttsVoice').value.trim());
    store.set('tb_stt', $('sttMode').value); store.set('tb_stt_model', $('sttModel').value.trim());
  }
  async function loadTtsModels() {
    const url = TP().modelsUrl, msg = $('ttsMsg');
    if (!url) { msg.textContent = 'This service has no model list: type the model and voice manually.'; return; }
    msg.textContent = '…';
    try {
      const res = await fetch(url); const list = (await res.json()).data || [];
      $('ttsModels').replaceChildren(...list.map(m => Object.assign(document.createElement('option'), { value: m.id })));
      const m = list.find(x => x.id === $('ttsModel').value);
      const voices = ((m && (m.supported_voices || (m.speech && m.speech.supported_voices))) || []).map(v => typeof v === 'string' ? v : v.id || v.name).filter(Boolean);
      $('ttsVoices').replaceChildren(...voices.map(v => Object.assign(document.createElement('option'), { value: v })));
      if (!$('ttsVoice').value && voices[0]) $('ttsVoice').value = voices[0];
      msg.textContent = list.length + ' speech models loaded' + (voices.length ? '; ' + voices.length + ' voices for this model' : '; pick a model, then load again for its voices');
    } catch (e) { msg.textContent = 'Could not load the list (' + e.message + '). Type model and voice manually.'; }
  }
  async function testVoice() {
    persistTts(); $('ttsMsg').textContent = '…';
    const r = await window.TBVoice.speak('Hello, this is a test.', langByCode('en'), null);
    $('ttsMsg').textContent = r.ok && !r.fallbackReason ? 'OK' : r.ok ? 'External voice failed (' + r.fallbackReason + '), browser voice used' : 'Failed' + (r.reason ? ': ' + r.reason : '');
  }

  function loadProviderFields() {
    const pv = $('provIn').value;
    $('keyIn').value = store.get('tb_key_' + pv) || (pv === 'gemini' ? store.get('tb_gemini_key') : '') || '';
    $('modelIn').value = store.get('tb_model_' + pv) || (C.providers[pv].models[0] || '');
    $('baseIn').value = store.get('tb_base_' + pv) || C.providers[pv].base || '';
    $('baseIn').disabled = pv === 'gemini';
  }
  function openSettings() {
    $('provIn').replaceChildren(...Object.keys(C.providers).map(k => Object.assign(document.createElement('option'), { value: k, textContent: C.providers[k].label })));
    $('provIn').value = store.get('tb_provider') || C.provider;
    loadProviderFields();
    $('hfIn').value = store.get('tb_hf_token') || '';
    loadTtsFields();
    $('dlg').showModal();
  }
  function saveSettings(ev) {
    if (ev.submitter && ev.submitter.value === 'save') {
      const pv = $('provIn').value;
      store.set('tb_provider', pv);
      store.set('tb_key_' + pv, $('keyIn').value.trim());
      store.set('tb_model_' + pv, $('modelIn').value.trim());
      store.set('tb_base_' + pv, pv === 'gemini' ? '' : $('baseIn').value.trim());
      store.set('tb_hf_token', $('hfIn').value.trim());
      persistTts();
    }
  }

  function resultsSpeech() {
    const total = S.results.reduce((a, r) => a + (r ? r.score : 0), 0), max = S.course.questions.length * 10;
    return bt('blindTotal', { t: total, m: max }) + ' ' + bt('cedar' + window.TB.cedarStage(cedarFrac())) + ' ' + S.course.questions.map((q, i) => bt('blindItem', { i: i + 1, s: (S.results[i] || { score: 0 }).score })).join(' ');
  }
  const screen = () => (!$('tutor').hidden ? 'tutor' : !$('understand').hidden ? 'understand' : !$('lesson').hidden ? 'lesson' : !$('results').hidden ? 'results' : !$('quiz').hidden ? 'quiz' : 'capture');

  function setCount(delta) {
    const qn = $('qn'), v = Math.max(C.minQuestions, Math.min(C.maxQuestions, S.n + delta));
    qn.value = v; qn.dispatchEvent(new Event('input', { bubbles: true }));
    say(bt('blindNQ', { n: v }));
  }

  function where() {
    const sc = screen();
    if (sc === 'quiz') return bt('blindWhereQuiz', { i: S.idx + 1, n: S.course.questions.length });
    if (sc === 'tutor') return t('tutorTitle');
    if (sc === 'lesson') return S.course.title;
    if (sc === 'understand') return S.und ? S.und.document_type : '';
    if (sc === 'results') return bt('blindWhereResults');
    return bt('blindWhereCapture', { f: S.source ? S.source.name : bt('blindNone'), n: S.n });
  }

  async function toggleDictation() {
    if (screen() !== 'quiz' || $('answer').disabled) return say(bt('blindNoQuiz'));
    if (S.listening) {
      toggleMic();
      setTimeout(() => { const a = $('answer').value.trim(); say(a ? bt('blindDictOff', { a }) : bt('blindDictEmpty')); }, 1600);
    } else {
      await say(bt('blindDictOn'));
      toggleMic();
    }
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey) return;
    const combo = e.altKey && e.shiftKey;
    if (combo && e.code === 'KeyB') { e.preventDefault(); $('blind').checked = !$('blind').checked; $('blind').dispatchEvent(new Event('change')); return; }
    if (!blindOn() || ($('dlg') && $('dlg').open)) return;
    const tag = (e.target.tagName || '').toLowerCase(), type = e.target.type;
    const typing = tag === 'textarea' || tag === 'select' || (tag === 'input' && !['checkbox', 'button', 'file', 'range', 'submit'].includes(type));
    if (e.key === 'Escape') { window.TBVoice.stop(); if (typing || type === 'range') e.target.blur(); return; }
    if (typing && !combo) return;
    if (e.altKey && !e.shiftKey) return;
    const sc = screen(), c = e.code;
    const act = () => {
      switch (c) {
        case 'KeyH': return say(helpText());
        case 'KeyB': return $('blind').click();
        case 'KeyU': return sc === 'capture' ? $('docFile').click() : null;
        case 'KeyP': return sc === 'capture' ? $('photo').click() : null;
        case 'KeyD': return sc === 'capture' ? (S.mode === 'und' ? explainDocument(true) : startCourse(true)) : null;
        case 'KeyS': return sc !== 'capture' ? null : (S.source ? (S.mode === 'und' ? explainDocument(false) : startCourse(false)) : say(bt('blindNoFile')));
        case 'ArrowUp': if (type === 'range') return null; return sc === 'capture' ? setCount(e.shiftKey ? 5 : 1) : null;
        case 'ArrowDown': if (type === 'range') return null; return sc === 'capture' ? setCount(e.shiftKey ? -5 : -1) : null;
        case 'KeyO': return sc === 'results' ? showTutor() : say(bt('blindNoResults'));
        case 'KeyR': if (sc === 'tutor') return say(tutorText()); if (sc === 'understand') return say(understandSpeech()); if (sc === 'lesson') return say(lessonSpeech()); return sc === 'quiz' ? (!$('feedback').hidden ? say(feedbackSpeech()) : sayQuestion()) : sc === 'results' ? say(resultsSpeech()) : say(bt('blindNoQuiz'));
        case 'KeyA': if (sc !== 'quiz' || $('answer').disabled) return say(bt('blindNoQuiz')); $('answer').focus(); return say(bt('blindFocusAns'));
        case 'KeyM': return toggleDictation();
        case 'KeyC': return sc === 'quiz' && !$('answer').disabled ? submitAnswer() : say(sc === 'quiz' ? bt('blindNoFb') : bt('blindNoQuiz'));
        case 'KeyG': return sc === 'quiz' && S.fb && S.fb.followUp && !$('feedback').hidden ? startRetry() : say(bt('blindNoFb'));
        case 'KeyY': return sc === 'quiz' && isBridge() && !$('feedback').hidden && !$('btnEnglish').hidden ? startEnglish() : say(bt('blindNoFb'));
        case 'KeyZ': return sc === 'quiz' && !$('feedback').hidden && !$('btnMoreSimple').hidden ? moreSimple() : say(bt('blindNoFb'));
        case 'KeyF': return sc === 'quiz' && !$('feedback').hidden ? say(feedbackSpeech()) : say(bt('blindNoFb'));
        case 'KeyN': if (sc === 'lesson') return startQuiz(); return sc === 'quiz' && !$('feedback').hidden ? next() : say(sc === 'quiz' ? bt('blindCheckFirst') : bt('blindNoQuiz'));
        case 'KeyT': return sc === 'results' ? say(resultsSpeech()) : say(bt('blindNoResults'));
        case 'KeyW': return say(where());
        case 'KeyL': {
          const i = window.TB_LANGS.findIndex(l => l.code === S.lang.code), nl = window.TB_LANGS[(i + 1) % window.TB_LANGS.length];
          $('lang').value = nl.code; $('lang').dispatchEvent(new Event('change')); return say(bt('blindLang', { l: nl.label }));
        }
        case 'KeyE': say(bt('blindRestart')); return restart();
        default: return 'skip';
      }
    };
    const handled = ['KeyH', 'KeyB', 'KeyU', 'KeyP', 'KeyD', 'KeyS', 'ArrowUp', 'ArrowDown', 'KeyR', 'KeyA', 'KeyM', 'KeyC', 'KeyG', 'KeyY', 'KeyZ', 'KeyO', 'KeyF', 'KeyN', 'KeyT', 'KeyW', 'KeyL', 'KeyE'].includes(c);
    if (!handled) return;
    if ((c === 'ArrowUp' || c === 'ArrowDown') && type === 'range') return;
    e.preventDefault(); act();
  }

  function init() {
    $('lang').replaceChildren(...window.TB_LANGS.map(l => Object.assign(document.createElement('option'), { value: l.code, textContent: l.label })));
    $('lang').value = S.lang.code;
    const qn = $('qn'); qn.min = C.minQuestions; qn.max = C.maxQuestions; qn.value = S.n;
    $('qnMin').textContent = C.minQuestions; $('qnMax').textContent = C.maxQuestions;
    const paintQn = (bump) => {
      S.n = parseInt(qn.value); store.set('tb_n', S.n); $('qnOut').textContent = S.n;
      qn.style.setProperty('--pct', ((S.n - C.minQuestions) / (C.maxQuestions - C.minQuestions) * 100) + '%');
      setTx('btnStart', t('start').replace('{n}', S.n)); if (bump) window.TBUI.replay($('qnOut'), 'bump');
    };
    qn.addEventListener('input', () => paintQn(true)); paintQn(false);
    $('dys').checked = store.get('tb_dys') === '1'; $('easy').checked = store.get('tb_easy') === '1'; $('bridge').checked = store.get('tb_bridge') === '1';
    $('safe').checked = store.get('tb_safe') === '1';
    document.body.classList.toggle('dys', $('dys').checked);
    $('auto').checked = store.get('tb_auto') === '1';
    let fs = parseFloat(store.get('tb_fs')) || 1;
    const setFs = v => { fs = Math.min(1.6, Math.max(0.85, v)); document.documentElement.style.setProperty('--fs', fs); store.set('tb_fs', fs); };
    setFs(fs);
    on('fsUp', 'click', () => setFs(fs + 0.15));
    on('fsDown', 'click', () => setFs(fs - 0.15));
    on('auto', 'change', e => store.set('tb_auto', e.target.checked ? '1' : '0'));
    on('btnPrint', 'click', () => window.print());
    initGate();
    if (acct().enabled()) {
      $('btnAcct').hidden = false; on('btnAcct', 'click', openAcct); on('acctClose', 'click', () => $('acctDlg').close());
      on('acctIn', 'click', () => acctDo((e, p) => acct().signIn(e, p)));
      on('acctUp', 'click', () => acctDo((e, p) => acct().signUp(e, p)));
      on('acctForgot', 'click', () => { if (!$('acctEmail').value.trim()) { $('acctMsg').textContent = t('acctEmail'); return; } acctDo(e => acct().reset(e), t('acctReset')); });
      on('acctOutBtn', 'click', () => acctDo(() => acct().signOut()));
      acct().onChange(renderAcct); acct().onChange(u => { if (!u && $('acctDlg').open) $('acctDlg').close(); });
    }
    on('answer', 'input', capAnswer); updCount();
    on('btnTutor', 'click', showTutor);
    on('btnTCopy', 'click', copyTutor);
    on('btnTCle', 'click', sendToCle);
    on('btnTDownload', 'click', downloadTutor);
    on('btnTPrint', 'click', () => window.print());
    on('btnTShare', 'click', () => navigator.share({ title: t('tutorTitle'), text: tutorText() }).catch(() => {}));
    on('btnTAI', 'click', tutorAI);
    on('btnTBack', 'click', () => { show('results'); renderResults(false); });

    on('lang', 'change', e => {
      S.lang = langByCode(e.target.value); store.set('tb_lang', S.lang.code);
      window.TBVoice.stop(); stopDictation(); notice('');

      if (S.course && S.course.cached) {
        S.course = window.TB_buildCachedCourse(S.lang.code, { bridge: !!S.course.bridge });
        if (S.course.langFallback) notice(t('langFallback'));
        if (!$('quiz').hidden && !$('feedback').hidden) { S.idx = Math.min(S.idx, S.course.questions.length - 1); }
      }
      applyLanguage();
    });
    $('blind').checked = store.get('tb_blind') === '1';
    document.body.classList.toggle('blind', $('blind').checked);
    on('blind', 'change', e => {
      document.body.classList.toggle('blind', e.target.checked); store.set('tb_blind', e.target.checked ? '1' : '0');
      refreshKeysHelp();
      if (e.target.checked) say(bt('blindOn')); else { window.TBVoice.speak(bt('blindOff'), annLang(), null); $('sr').textContent = ''; setTimeout(() => { $('sr').textContent = bt('blindOff'); }, 30); }
    });
    document.addEventListener('keydown', onKey);
    on('bridge', 'change', e => store.set('tb_bridge', e.target.checked ? '1' : '0'));
    on('easy', 'change', e => store.set('tb_easy', e.target.checked ? '1' : '0'));
    on('dys', 'change', e => { document.body.classList.toggle('dys', e.target.checked); store.set('tb_dys', e.target.checked ? '1' : '0'); });
    on('safe', 'change', e => store.set('tb_safe', e.target.checked ? '1' : '0'));
    on('photo', 'change', onPhoto);
    on('docFile', 'change', onDoc);
    on('btnStart', 'click', () => startCourse(false));
    on('btnDemo', 'click', () => startCourse(true));
    on('btnListenL', 'click', () => speakWithFallback(lessonSpeech(), null, 'btnListenL'));
    on('btnStartQuiz', 'click', startQuiz);
    on('btnListenQ', 'click', () => speakWithFallback(S.retry ? S.retry.text : S.course.questions[S.idx].text, S.retry || isBridge() ? null : cacheKey(S.idx), null, S.retry && !isBridge() ? voiceLang() : qLang()));
    on('btnRetry', 'click', startRetry);
    on('btnEnglish', 'click', startEnglish);
    on('btnListenE', 'click', () => speakWithFallback($('fbEnglishText').textContent, null, 'btnListenE'));
    on('btnMoreSimple', 'click', moreSimple);
    on('btnListenS', 'click', () => speakWithFallback($('fbSimpleText').textContent, null, 'btnListenS'));
    on('btnListenF', 'click', () => speakWithFallback($('fbText').textContent, null, 'btnListenF'));
    on('btnMic', 'click', toggleMic);
    on('tkConvert', 'click', convertAnswer);
    on('btnSubmit', 'click', submitAnswer);
    on('btnNext', 'click', next);
    on('btnRestart', 'click', restart);
    on('modeStudy', 'click', () => setMode('study'));
    on('modeUnderstand', 'click', () => setMode('und'));
    on('btnExplain', 'click', () => explainDocument(false));
    on('btnSample', 'click', () => explainDocument(true));
    on('btnListenU', 'click', () => speakWithFallback(understandSpeech(), null, 'btnListenU'));
    on('btnUAgain', 'click', restart);
    on('btnUPrint', 'click', () => window.print());
    on('btnSettings', 'click', openSettings);
    on('dlgForm', 'submit', saveSettings);
    on('provIn', 'change', loadProviderFields);
    on('ttsEngine', 'change', () => { $('ttsExt').hidden = $('ttsEngine').value !== 'external'; });
    on('ttsPreset', 'change', fillTtsFromPreset);
    on('ttsLoad', 'click', loadTtsModels);
    on('ttsTest', 'click', testVoice);
    on('answer', 'keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitAnswer(); });

    applyLanguage(); show('capture');

    const qs = new URLSearchParams(location.search);
    if (qs.get('mode') === 'understand') { S.mode = 'und'; applyLanguage(); }
    if (qs.get('demo') === '1') (S.mode === 'und' ? explainDocument(true) : startCourse(true));
  }
  init();
})();
