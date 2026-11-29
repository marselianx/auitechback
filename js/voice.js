(function () {
  const C = window.TB_CONFIG;
  const T = window.TB;
  const synth = window.speechSynthesis;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let audioEl = null;
  const memCache = new Map();
  const ttsCache = new Map();
  const ls = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  let autoVoice = '';

  function loadVoices() {
    return new Promise(res => {
      if (!synth) return res([]);
      const v = synth.getVoices();
      if (v.length) return res(v);
      const done = () => res(synth.getVoices());
      synth.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, 1200);
    });
  }

  async function pickVoice(lang) {
    const voices = await loadVoices();
    const tags = [lang.speech, lang.speechFallback].filter(Boolean).map(s => s.toLowerCase());
    for (const tag of tags) {
      const exact = voices.find(v => v.lang.toLowerCase().replace('_', '-') === tag);
      if (exact) return { voice: exact, tag };
    }
    for (const tag of tags) {
      const prefix = tag.split('-')[0];
      const near = voices.find(v => v.lang.toLowerCase().startsWith(prefix));
      if (near) return { voice: near, tag: near.lang };
    }
    return null;
  }

  let gen = 0, endCurrent = null;
  const STALE = { ok: true, stale: true };

  function stop() {
    gen++;
    try { if (synth) synth.cancel(); } catch (e) {}
    if (audioEl) { try { audioEl.pause(); } catch (e) {} audioEl = null; }
    if (endCurrent) { const f = endCurrent; endCurrent = null; f(); }
  }

  function playUrl(url, tok) {
    if (tok !== gen) return Promise.resolve(STALE);
    return new Promise(resolve => {
      const a = new Audio(url); audioEl = a;
      const done = r => { if (endCurrent === finish) endCurrent = null; resolve(r); };
      const finish = () => done(STALE);
      endCurrent = finish;
      a.onended = () => done({ ok: true });
      a.onerror = () => done({ ok: false });
      a.play().catch(() => done({ ok: false }));
    });
  }

  async function speakBerber(text, cacheKey, tok) {
    if (cacheKey) {
      try {
        const head = await T.fetchWithTimeout(C.audioCacheBase + cacheKey + '.mp3', { method: 'HEAD' }, 2500);
        const ct = head.headers.get('content-type') || '';
        if (head.ok && /audio|octet/.test(ct)) return playUrl(C.audioCacheBase + cacheKey + '.mp3', tok);
      } catch (e) {  }
    }
    if (C.hfTtsUrl) {
      try {
        if (memCache.has(text)) return playUrl(memCache.get(text), tok);
        const token = localStorage.getItem('tb_hf_token') || C.hfToken;
        const res = await T.fetchWithTimeout(C.hfTtsUrl, {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
          body: JSON.stringify({ inputs: text })
        }, C.hfTimeoutMs);
        if (res.ok && /audio|octet/.test(res.headers.get('content-type') || '')) {
          const url = URL.createObjectURL(await res.blob());
          memCache.set(text, url);
          return playUrl(url, tok);
        }
      } catch (e) {  }
    }
    return { ok: false };
  }

  function ttsSettings() {
    const preset = ls('tb_tts_preset') || window.TB_G.defaultTts().preset || 'openrouter', d = C.ttsPresets[preset] || C.ttsPresets.custom;
    const reuse = ls('tb_key_' + preset);
    return { preset, base: (ls('tb_tts_base') || d.base).replace(/\/+$/, ''), key: ls('tb_tts_key') || reuse,
             model: ls('tb_tts_model') || d.model, voice: ls('tb_tts_voice') || d.voice, modelsUrl: d.modelsUrl };
  }
  const externalEnabled = () => (ls('tb_tts_engine') || window.TB_G.defaultTts().engine) === 'external';

  async function fetchVoices(modelsUrl, model) {
    const res = await T.fetchWithTimeout(modelsUrl, {}, 8000);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = (await res.json()).data || [];
    const m = list.find(x => x.id === model);
    const raw = (m && (m.supported_voices || (m.speech && m.speech.supported_voices))) || [];
    return raw.map(v => (typeof v === 'string' ? v : v.id || v.name)).filter(Boolean);
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function geminiChunk(key, model, voice, text, tok) {
    const ck = ['gemini', model, voice, text].join('|');
    if (ttsCache.has(ck)) return { ok: true, url: ttsCache.get(ck) };
    let last = 'unknown error';
    for (let attempt = 0; attempt < 3; attempt++) {
      if (tok !== gen) return STALE;
      if (attempt) await sleep(attempt * 700);
      if (tok !== gen) return STALE;
      const input = attempt === 0 ? text : 'Say: ' + text;
      try {
        const rq = await window.TB_G.request(key);
        const res = await T.fetchWithTimeout(rq.base + '/v1beta/interactions', {
          method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, rq.headers, C.geminiApiRevision ? { 'Api-Revision': C.geminiApiRevision } : {}),
          body: JSON.stringify({ model, input: [{ type: 'user_input', content: [{ type: 'text', text: input }] }],
            response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: voice || 'Kore' }] } })
        }, C.ttsTimeoutMs);
        if (!res.ok) {
          let msg = ''; try { msg = ((await res.text()).match(/"message"\s*:\s*"([^"]{0,110})/) || [])[1] || ''; } catch (e) {}
          last = 'HTTP ' + res.status + (msg ? ' ' + msg : '');
          const retryable = res.status === 429 || res.status >= 500 || (res.status === 400 && /text|audio|modalit/i.test(msg));
          if (!retryable) return { ok: false, reason: last, permanent: true };
          continue;
        }
        const data = await res.json();
        const a = (data.steps || []).filter(x => x.type === 'model_output').flatMap(x => x.content || []).filter(x => x.type === 'audio' && x.data).pop();
        if (!a) { last = 'returned no audio'; continue; }
        const bin = atob(a.data); let u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        if (u8.length <= 44) { last = 'returned empty audio'; continue; }
        if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'RIFF') u8 = T.pcmToWav(u8, +((/rate=(\d+)/.exec(a.mime_type || '') || [])[1]) || 24000);
        const url = URL.createObjectURL(new Blob([u8], { type: 'audio/wav' })); ttsCache.set(ck, url);
        return { ok: true, url };
      } catch (e) { last = e.name === 'AbortError' ? 'timeout' : 'network error'; }
    }
    return { ok: false, reason: last };
  }

  async function geminiPart(key, c, text, tok) {
    const models = [c.model].concat(['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'].filter(m => m !== c.model)).slice(0, 2);
    let r = { ok: false, reason: 'unknown error' };
    for (const m of models) {
      r = await geminiChunk(key, m, c.voice, text, tok);
      if (r.ok || r.stale) return r;
    }
    return r;
  }

  async function geminiTts(c, text, tok) {
    const key = ls('tb_tts_key') || ls('tb_key_gemini') || ls('tb_gemini_key') || window.TB_G.fallbackKey();
    if (!key) return { ok: false, reason: 'Gemini voice: API key missing' };
    const parts = T.splitSpeech(text.slice(0, 4000), 420);
    if (!parts.length) return { ok: false, reason: 'Gemini voice: nothing to read' };
    let pending = geminiPart(key, c, parts[0], tok), spoken = 0;
    for (let i = 0; i < parts.length; i++) {
      const r = await pending;
      if (tok !== gen || r.stale) return STALE;
      if (!r.ok) return spoken ? { ok: true, fallbackReason: 'Gemini voice stopped early: ' + r.reason } : { ok: false, reason: 'Gemini voice ' + r.reason };
      pending = i + 1 < parts.length ? geminiPart(key, c, parts[i + 1], tok) : null;
      const p = await playUrl(r.url, tok);
      if (p.stale || tok !== gen) return STALE;
      if (!p.ok) return spoken ? { ok: true, fallbackReason: 'audio playback stopped' } : { ok: false, reason: 'audio playback blocked by the browser' };
      spoken++;
    }
    return { ok: true };
  }

  async function speakExternal(text, onlyCheck, tok) {
    const c = ttsSettings();
    if ((C.ttsPresets[c.preset] || {}).kind === 'gemini') {
      try { return await geminiTts(c, text, tok); } catch (e) { return { ok: false, reason: 'Gemini voice ' + (e.name === 'AbortError' ? 'timeout' : 'network error') }; }
    }
    if (!c.base || !c.model) return { ok: false, reason: 'external voice: base URL / model missing' };
    if (!c.key) return { ok: false, reason: 'external voice: API key missing' };
    let voice = c.voice || autoVoice;
    if (!voice && c.modelsUrl) { try { voice = autoVoice = (await fetchVoices(c.modelsUrl, c.model))[0] || ''; } catch (e) {} }
    const input = text.slice(0, 2000), key = [c.model, voice, input].join('|');
    try {
      let url = ttsCache.get(key);
      if (!url) {
        const res = await T.fetchWithTimeout(c.base + '/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.key },
          body: JSON.stringify(Object.assign({ model: c.model, input, response_format: 'mp3' }, voice ? { voice } : {}))
        }, C.ttsTimeoutMs);
        if (!res.ok) return { ok: false, reason: 'external voice HTTP ' + res.status };
        const blob = await res.blob();
        if (!/audio|octet/.test(blob.type || res.headers.get('content-type') || '')) return { ok: false, reason: 'external voice returned no audio' };
        url = URL.createObjectURL(blob); ttsCache.set(key, url);
      }
      const r = await playUrl(url, tok);
      return r.ok ? r : { ok: false, reason: 'audio playback blocked by the browser' };
    } catch (e) { return { ok: false, reason: 'external voice ' + (e.name === 'AbortError' ? 'timeout' : 'network error') }; }
  }

  async function speak(text, lang, cacheKey) {
    stop();
    const my = gen;
    if (!text) return { ok: false };
    if (lang.code === 'zgh') text = T.tifinaghToLatin(text);
    if (lang.hfVoice) {
      const r = await speakBerber(text, cacheKey, my);
      if (my !== gen) return STALE;
      if (r.ok || !externalEnabled()) return r;
    }
    let extReason = '';
    if (externalEnabled()) {
      const r = await speakExternal(text, false, my);
      if (my !== gen) return STALE;
      if (r.ok) return r;
      extReason = r.reason;
    }
    if (lang.hfVoice) return { ok: false, reason: extReason };
    if (!synth) return { ok: false, reason: extReason };
    const picked = await pickVoice(lang);
    if (my !== gen) return STALE;
    if (!picked) return { ok: false, reason: extReason };
    const fb = extReason ? { fallbackReason: extReason } : {};
    return new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = picked.voice; u.lang = picked.voice.lang || picked.tag;
      u.onend = () => resolve(Object.assign({ ok: true }, fb));
      u.onerror = () => resolve({ ok: my !== gen });
      endCurrent = () => resolve(STALE);
      synth.speak(u);
    });
  }

  let rec = null, want = false, recorder = null;
  const canBrowserListen = lang => !!SR && !!lang.speech;
  const provider = () => ls('tb_provider') || C.provider;
  const providerKey = () => ls('tb_key_' + provider()) || (provider() === 'gemini' ? ls('tb_gemini_key') || window.TB_G.fallbackKey() : '');
  const providerBase = () => (ls('tb_base_' + provider()) || (C.providers[provider()] || {}).base || '').replace(/\/+$/, '');
  const aiDictationReady = () => !!providerKey() && !!navigator.mediaDevices && typeof MediaRecorder !== 'undefined';

  function dictationMode(lang) {
    if (!lang.speech) return false;
    const pref = ls('tb_stt') || 'auto', ai = aiDictationReady(), br = !!SR;
    if (pref === 'ai') return ai ? 'ai' : (br ? 'browser' : false);
    if (pref === 'browser') return br ? 'browser' : false;
    return br ? 'browser' : (ai ? 'ai' : false);
  }

  function listen(lang, onText) {
    return new Promise(resolve => {
      if (!canBrowserListen(lang)) return resolve({ ok: false, reason: 'unsupported' });
      if (location.protocol === 'file:') return resolve({ ok: false, reason: 'file' });
      stopListening(); want = true;
      let finalText = '', interim = '', tag = lang.speech, fallbackTried = false, fatal = '', done = false;
      const finish = () => {
        if (done) return; done = true; want = false;
        const text = (finalText + ' ' + interim).trim();
        resolve({ ok: !!text, text, reason: text ? '' : fatal });
      };
      const start = () => {
        rec = new SR(); rec.lang = tag; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
        rec.onresult = ev => {
          interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const r = ev.results[i];
            if (r.isFinal) finalText += r[0].transcript + ' '; else interim += r[0].transcript;
          }
          onText && onText((finalText + interim).trim());
        };
        rec.onerror = ev => {
          const e = ev.error;
          if (e === 'no-speech' || e === 'aborted') return;
          if (e === 'language-not-supported' && lang.speechFallback && !fallbackTried) { fallbackTried = true; tag = lang.speechFallback; return; }
          fatal = e; want = false;
        };
        rec.onend = () => {
          if (want && !fatal) { try { start(); } catch (e) { fatal = 'start-failed'; finish(); } }
          else finish();
        };
        try { rec.start(); } catch (e) { fatal = 'start-failed'; finish(); }
      };
      start();
    });
  }
  function stopListening() { want = false; try { rec && rec.stop(); } catch (e) {} rec = null; }

  async function startRecording() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const chunks = []; const mr = new MediaRecorder(stream);
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.start();
    const release = () => stream.getTracks().forEach(t => t.stop());
    const timer = setTimeout(() => { try { mr.state !== 'inactive' && mr.stop(); } catch (e) {} }, 90000);
    recorder = {
      stop: () => new Promise(res => {
        clearTimeout(timer);
        if (mr.state === 'inactive') { release(); return res(new Blob(chunks, { type: mr.mimeType })); }
        mr.onstop = () => { release(); res(new Blob(chunks, { type: mr.mimeType })); };
        mr.stop();
      }),
      cancel: () => { clearTimeout(timer); try { mr.state !== 'inactive' && mr.stop(); } catch (e) {} release(); }
    };
    return recorder;
  }
  function cancelRecording() { if (recorder) { recorder.cancel(); recorder = null; } }

  async function blobToWav16k(blob) {
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
    const audio = await ac.decodeAudioData(await blob.arrayBuffer());
    const len = Math.max(1, Math.ceil(audio.duration * 16000));
    const off = new OfflineAudioContext(1, len, 16000), src = off.createBufferSource();
    src.buffer = audio; src.connect(off.destination); src.start();
    const rendered = await off.startRendering(); try { ac.close(); } catch (e) {}
    return T.encodeWav(rendered.getChannelData(0), 16000);
  }
  const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const isoLang = lang => ({ ary: 'ar' }[lang.code] || lang.code);

  async function transcribe(blob, lang) {
    const key = providerKey(), pv = provider();
    if (!key) return { ok: false, reason: 'no API key' };
    try {
      const wav = await blobToWav16k(blob), model = ls('tb_stt_model') || (C.sttModels || {})[pv] || '';
      let text = '';
      if (pv === 'gemini') {
        const m = ls('tb_model_gemini') || C.providers.gemini.models[0];
        const rq = await window.TB_G.request(key);
        const res = await T.fetchWithTimeout(rq.base + '/v1beta/models/' + encodeURIComponent(m) + ':generateContent', {
          method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, rq.headers),
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Transcribe this audio verbatim in ' + lang.promptName + '. Return ONLY the transcript text, nothing else.' }, { inline_data: { mime_type: 'audio/wav', data: b64(wav) } }] }] })
        }, 30000);
        if (!res.ok) return { ok: false, reason: 'transcription HTTP ' + res.status };
        const d = await res.json(); text = (((d.candidates || [])[0] || {}).content || {}).parts ? d.candidates[0].content.parts.map(p => p.text || '').join('') : '';
      } else if (pv === 'openrouter') {
        const res = await T.fetchWithTimeout('https://openrouter.ai/api/v1/audio/transcriptions', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
          body: JSON.stringify({ model, input_audio: { data: b64(wav), format: 'wav' }, language: isoLang(lang) })
        }, 30000);
        if (!res.ok) return { ok: false, reason: 'transcription HTTP ' + res.status };
        text = (await res.json()).text || '';
      } else {
        const fd = new FormData(); fd.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav'); fd.append('model', model); fd.append('language', isoLang(lang));
        const res = await T.fetchWithTimeout(providerBase() + '/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd }, 30000);
        if (!res.ok) return { ok: false, reason: 'transcription HTTP ' + res.status };
        text = (await res.json()).text || '';
      }
      text = text.trim();
      return text ? { ok: true, text } : { ok: false, reason: 'nothing recognised' };
    } catch (e) { return { ok: false, reason: e.name === 'AbortError' ? 'transcription timeout' : 'transcription failed (' + (e.message || e) + ')' }; }
  }

  window.TBVoice = { speak, stop, listen, stopListening, dictationMode, startRecording, cancelRecording, transcribe, fetchVoices, externalEnabled };
})();
