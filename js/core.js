(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TB = Object.assign(root.TB || {}, factory());
})(typeof self !== 'undefined' ? self : this, function () {
  const SIGNALS = ['WELL_DONE', 'GOOD', 'TRY_AGAIN'];

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFKD').replace(/\p{M}/gu, '')
      .replace(/ـ/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function matchTerm(normAnswer, term) {
    const t = norm(term);
    if (!t) return false;
    if (/^[a-z0-9 ]+$/.test(t)) return new RegExp('(?:^|\\s)' + t).test(normAnswer);
    return normAnswer.includes(t);
  }

  function clamp(n, lo, hi) { n = Math.round(Number(n)); return isNaN(n) ? lo : Math.min(hi, Math.max(lo, n)); }

  function signalForScore(score) { return score >= 8 ? 'WELL_DONE' : score >= 5 ? 'GOOD' : 'TRY_AGAIN'; }

  function fallbackEvaluate(answer, q) {
    const na = norm(answer);
    const groups = q.groups || [];
    if (na.length < 3 || !groups.length) return { score: 0, signal: 'TRY_AGAIN', tier: 'poor' };
    const need = q.need || groups.length;
    const hits = groups.filter(g => g.some(t => matchTerm(na, t))).length;
    const score = clamp(10 * Math.min(hits, need) / need, 0, 10);
    return { score, signal: signalForScore(score), tier: score >= 7 ? 'good' : score >= 4 ? 'partial' : 'poor' };
  }

  function deriveGroups(expected) {
    const words = Array.from(new Set(norm(expected).split(' ').filter(w => w.length > 3)));
    return { groups: words.map(w => [w]), need: Math.max(1, Math.ceil(words.length / 2)) };
  }

  function parseModelJson(text) {
    let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    try { return JSON.parse(t); } catch (e) {
      const m = t.match(/\{[\s\S]*\}/);
      if (m) return JSON.parse(m[0]);
      throw new Error('Model did not return JSON');
    }
  }

  function validateCourse(obj, want) {
    want = Math.max(1, Math.round(Number(want) || 10));
    if (!obj || obj.readable === false) throw new Error('unreadable');
    const qs = Array.isArray(obj.questions) ? obj.questions : [];
    const clean = qs.map(q => ({ text: String(q && q.text || '').trim(), expected: String(q && q.expected || '').trim() }))
      .filter(q => q.text).slice(0, want).map((q, i) => ({ id: 'q' + (i + 1), ...q }));
    const min = Math.max(1, Math.ceil(want * 0.7));
    if (clean.length < min) throw new Error('Expected ' + want + ' questions, got ' + clean.length);
    const summary = String(obj.summary || '').trim();
    let explanation = String(obj.explanation || '').replace(/\s+/g, ' ').trim();
    if (!explanation && summary.length >= 40) explanation = summary;
    const points = (Array.isArray(obj.key_points) ? obj.key_points : []).map(x => String(x || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 6);
    const terms = (Array.isArray(obj.key_terms) ? obj.key_terms : []).map(x => ({ term_en: String(x && x.term_en || '').replace(/\s+/g, ' ').trim().slice(0, 80), meaning: String(x && (x.meaning_native || x.meaning) || '').replace(/\s+/g, ' ').trim().slice(0, 300) }))
      .filter(x => x.term_en && x.meaning).slice(0, 8);
    return { title: String(obj.title || '').trim() || 'Course', summary, explanation: explanation.slice(0, 1200), points, terms, questions: clean };
  }

  function validateEval(obj) {
    if (!obj || typeof obj.feedback !== 'string' || !obj.feedback.trim()) throw new Error('Bad evaluation');
    const score = clamp(obj.score, 0, 10);
    const signal = SIGNALS.includes(obj.signal) ? obj.signal : signalForScore(score);
    const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    const done = score >= 8;
    return { score, feedback: obj.feedback.trim(), signal,
      gap: done ? '' : clip(obj.gap, 300), simpler: done ? '' : clip(obj.simpler_explanation, 700), followUp: done ? '' : clip(obj.follow_up_question, 300) };
  }

  async function fetchWithTimeout(url, opts, ms) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, { ...opts, signal: ctl.signal }); }
    finally { clearTimeout(timer); }
  }

  const L2T = [['gw', '\u2D33\u2D6F'], ['kw', '\u2D3D\u2D6F'], ['gh', '\u2D56'], ['kh', '\u2D45'], ['ch', '\u2D5B'], ['sh', '\u2D5B'],
    ['a', '\u2D30'], ['b', '\u2D31'], ['g', '\u2D33'], ['d', '\u2D37'], ['\u1E0D', '\u2D39'], ['e', '\u2D3B'], ['f', '\u2D3C'], ['k', '\u2D3D'],
    ['h', '\u2D40'], ['\u1E25', '\u2D43'], ['\u025B', '\u2D44'], ['x', '\u2D45'], ['q', '\u2D47'], ['i', '\u2D49'], ['j', '\u2D4A'], ['l', '\u2D4D'],
    ['m', '\u2D4E'], ['n', '\u2D4F'], ['u', '\u2D53'], ['r', '\u2D54'], ['\u1E5B', '\u2D55'], ['\u0263', '\u2D56'], ['s', '\u2D59'], ['\u1E63', '\u2D5A'],
    ['c', '\u2D5B'], ['\u010D', '\u2D5B'], ['t', '\u2D5C'], ['\u1E6D', '\u2D5F'], ['w', '\u2D61'], ['y', '\u2D62'], ['z', '\u2D63'], ['\u1E93', '\u2D65']];
  const T2L = { '\u2D30': 'a', '\u2D31': 'b', '\u2D33': 'g', '\u2D37': 'd', '\u2D39': '\u1E0D', '\u2D3B': 'e', '\u2D3C': 'f', '\u2D3D': 'k', '\u2D40': 'h',
    '\u2D43': '\u1E25', '\u2D44': '\u025B', '\u2D45': 'x', '\u2D47': 'q', '\u2D49': 'i', '\u2D4A': 'j', '\u2D4D': 'l', '\u2D4E': 'm', '\u2D4F': 'n',
    '\u2D53': 'u', '\u2D54': 'r', '\u2D55': '\u1E5B', '\u2D56': '\u0263', '\u2D59': 's', '\u2D5A': '\u1E63', '\u2D5B': 'c', '\u2D5C': 't', '\u2D5F': '\u1E6D',
    '\u2D61': 'w', '\u2D62': 'y', '\u2D63': 'z', '\u2D65': '\u1E93', '\u2D6F': 'w' };

  function latinToTifinagh(text) {
    const src = String(text == null ? '' : text).normalize('NFC').toLowerCase().replace(/\u0190|\u025B/g, '\u025B').replace(/\u0194/g, '\u0263');
    let out = '', i = 0;
    while (i < src.length) {
      let hit = null;
      for (const [k, v] of L2T) { if (src.startsWith(k, i)) { hit = [k, v]; break; } }
      if (hit) { out += hit[1]; i += hit[0].length; } else { out += src[i]; i++; }
    }
    return out;
  }

  function tifinaghToLatin(text) {
    return Array.from(String(text == null ? '' : text)).map(ch => (T2L[ch] !== undefined ? T2L[ch] : ch)).join('')
      .replace(/gw(?=\b)/g, 'gw').normalize('NFC');
  }

  const hasTifinagh = s => /[\u2D30-\u2D7F]/.test(String(s || ''));

  function splitSpeech(text, max) {
    max = max || 420;
    const sentences = String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?؟۔。！？…]+[.!?؟۔。！？…]*\s*/g) || [];
    const pieces = [];
    for (let s of sentences) {
      s = s.trim(); if (!s) continue;
      while (s.length > max) {
        let cut = Math.max(s.lastIndexOf(', ', max), s.lastIndexOf('، ', max), s.lastIndexOf('; ', max), s.lastIndexOf(' ', max));
        if (cut < max * 0.4) cut = max;
        pieces.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim();
      }
      if (s) pieces.push(s);
    }
    const out = [];
    for (const p of pieces) {
      if (out.length && (out[out.length - 1] + ' ' + p).length <= max) out[out.length - 1] += ' ' + p; else out.push(p);
    }
    return out;
  }

  function pcmToWav(u8, rate) {
    const n = u8.length, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n, true); new Uint8Array(buf, 44).set(u8);
    return new Uint8Array(buf);
  }

  function encodeWav(samples, rate) {
    const buf = new ArrayBuffer(44 + samples.length * 2), dv = new DataView(buf);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) { const v = Math.max(-1, Math.min(1, samples[i])); dv.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7FFF, true); }
    return buf;
  }


  const looseNorm = s => String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function redactSensitive(str) {
    let hidden = false;
    const out = String(str == null ? '' : str)
      .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,8}(?:[ ]?[A-Z0-9]{1,4})?\b/g, () => { hidden = true; return '[hidden]'; })
      .replace(/\b[A-Z]{1,2}\d{5,8}\b/g, () => { hidden = true; return '[hidden]'; })
      .replace(/(?<![\d/.:])\d(?:[ -]?\d){8,}(?![\d/.:])/g, m => { hidden = true; return '[hidden]'; });
    return { text: out, hidden };
  }

  function validateEnglish(obj) {
    const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    const feedback = clip(obj && obj.english_feedback, 600);
    if (!feedback) throw new Error('Bad English check');
    return { feedback, model: clip(obj.model_sentence, 300) };
  }

  function wordSpans(text) {
    const out = [];
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) if (s.isWordLike) out.push(s.index + s.segment.length);
    } else { const re = /\S+/g; let m; while ((m = re.exec(text))) out.push(m.index + m[0].length); }
    return out;
  }
  const countWords = text => wordSpans(String(text || '')).length;
  function limitWords(text, max) {
    text = String(text || ''); const ends = wordSpans(text);
    return ends.length > max ? text.slice(0, ends[max - 1]) : text;
  }

  const cedarStage = frac => (frac >= .8 ? 4 : frac >= .6 ? 3 : frac >= .4 ? 2 : frac >= .2 ? 1 : 0);

  function validateTutor(obj) {
    const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    const qs = (Array.isArray(obj && obj.tutor_questions) ? obj.tutor_questions : []).map(x => clip(x, 260)).filter(Boolean).slice(0, 5);
    if (!qs.length) throw new Error('Bad tutor questions');
    return { stuckOn: clip(obj.stuck_on, 300), questions: qs };
  }

  function buildTutorSheet(inp) {
    const short = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
    const items = (inp.items || []).filter(Boolean);
    const total = items.reduce((a, x) => a + (x.score || 0), 0), max = (inp.count || items.length) * 10;
    const missedAll = items.filter(x => (x.score || 0) < 8).sort((a, b) => a.score - b.score);
    const missed = missedAll.slice(0, 8).map(x => ({
      question: x.question, score: x.score, first: x.retried ? x.first : null,
      missing: x.gap || (x.expected ? 'Key ideas: ' + x.expected : x.feedback || '')
    }));
    const words = missedAll.filter(x => String(x.answer || '').trim()).slice(0, 8).map(x => ({ question: short(x.question, 140), answer: short(x.answer, 400) }));
    const understood = items.filter(x => (x.score || 0) >= 8).map(x => short(x.question, 120)).slice(0, 10);
    const topics = (inp.points && inp.points.length) ? inp.points.slice(0, 6) : items.slice(0, 6).map(x => short(x.question, 120));
    const terms = (inp.terms || []).map(x => x.term_en);
    const ai = inp.ai || null;
    const stuck = (ai && ai.stuckOn) || (missed.length ? "I'm stuck on: " + missed.slice(0, 3).map(x => short(x.question, 90)).join(' | ') : 'I understood everything I was asked. I would like harder questions.');
    let questions = ai && ai.questions && ai.questions.length ? ai.questions.slice() : [];
    if (!questions.length) {
      missed.slice(0, 3).forEach(x => questions.push('Can you explain "' + short(x.question, 110) + '" in a different way?'));
      if (terms.length) questions.push('Which of these terms matter most for the exam: ' + terms.slice(0, 6).join(', ') + '?');
      questions.push(missed.length ? 'What is the best way for me to practise the topics I missed?' : 'Can you give me a harder question on this topic?');
    }
    return { title: inp.title || 'Course', date: inp.date || '', total, max, count: inp.count || items.length, stuck, topics, missed, words, understood, questions, aiWritten: !!(ai && ai.questions && ai.questions.length) };
  }

  function tutorSheetText(s) {
    const L = [];
    L.push('TUTOR SUMMARY: ' + s.title);
    L.push('Date: ' + (s.date || '-') + '  |  Score: ' + s.total + '/' + s.max + '  |  Questions: ' + s.count);
    L.push("Made with AUI TechBack. The student's own words are kept as written.", '');
    L.push("I'M STUCK ON", s.stuck, '');
    L.push('TOPICS STUDIED'); s.topics.forEach(x => L.push('- ' + x)); L.push('');
    L.push('CONCEPTS I MISSED');
    if (!s.missed.length) L.push('- None: all answers scored 8 or more.');
    s.missed.forEach((x, i) => L.push((i + 1) + '. ' + x.question + ' (score ' + (x.first != null ? x.first + ' -> ' : '') + x.score + '/10)' + (x.missing ? '\n   Missing: ' + x.missing : '')));
    L.push('', 'MY OWN WORDS');
    if (!s.words.length) L.push('- Nothing to show.');
    s.words.forEach(x => { L.push('Q: ' + x.question); L.push('   "' + x.answer + '"'); });
    L.push('', 'QUESTIONS TO ASK MY TUTOR'); s.questions.forEach((x, i) => L.push((i + 1) + '. ' + x));
    if (s.understood.length) { L.push('', 'WHAT I ALREADY UNDERSTAND'); s.understood.forEach(x => L.push('- ' + x)); }
    return L.join('\n');
  }

  function validateUnderstand(obj, sourceText) {
    if (!obj || typeof obj !== 'object') throw new Error('unreadable');
    let hidden = false;
    const str = (v, max) => {
      const r = redactSensitive(String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 600));
      if (r.hidden) hidden = true; return r.text;
    };
    const list = (v, n, max) => (Array.isArray(v) ? v : (v ? [v] : [])).map(x => str(typeof x === 'object' && x ? (x.text || x.step || x.action || JSON.stringify(x)) : x, max)).filter(Boolean).slice(0, n);
    const hay = sourceText && String(sourceText).trim().length > 40 ? looseNorm(sourceText) : '';
    const deadlines = (Array.isArray(obj.deadlines_and_amounts) ? obj.deadlines_and_amounts : []).map(x => {
      const rawQuote = String(x && x.source_quote || ''), rawVal = String(x && x.date_or_amount || '');
      const inQuote = !!looseNorm(rawVal) && looseNorm(rawQuote).includes(looseNorm(rawVal));
      const inText = hay ? hay.includes(looseNorm(rawQuote)) && !!looseNorm(rawQuote) : null;
      return { item: str(x && x.item, 160), date_or_amount: str(rawVal, 120), source_quote: str(rawQuote, 300), verified: inQuote && inText !== false };
    }).filter(x => x.item && x.date_or_amount).slice(0, 20);
    const terms = (Array.isArray(obj.key_terms) ? obj.key_terms : []).map(x => ({ term_en: str(x && x.term_en, 80), meaning: str(x && x.meaning, 300) }))
      .filter(x => x.term_en && x.meaning).slice(0, 8);
    const out = {
      document_type: str(obj.document_type, 120), plain_summary: str(obj.plain_summary, 1200),
      what_to_do: list(obj.what_to_do, 12, 300), deadlines_and_amounts: deadlines, key_terms: terms,
      unclear_parts: list(obj.unclear_parts, 10, 300), notice: str(obj.notice, 300), redacted: hidden
    };
    if (!out.plain_summary && !out.document_type) throw new Error('unreadable');
    return out;
  }

  return { countWords, limitWords, cedarStage, validateTutor, buildTutorSheet, tutorSheetText, validateEnglish, splitSpeech, pcmToWav, looseNorm, redactSensitive, validateUnderstand, latinToTifinagh, tifinaghToLatin, hasTifinagh, encodeWav, SIGNALS, norm, matchTerm, clamp, signalForScore, fallbackEvaluate, deriveGroups, parseModelJson,
           validateCourse, validateEval, fetchWithTimeout };
});
