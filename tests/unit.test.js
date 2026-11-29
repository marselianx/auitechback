const assert = require('assert');
const T = require('../js/core.js');
global.window = {};
require('vm').runInThisContext(require('fs').readFileSync(__dirname + '/../js/cache.js', 'utf8'));
const cache = window.TB_CACHE;
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ok  ' + name); };

ok('cache has 10 questions, each with groups and en/fr/ar/es/zh/ary text', () => {
  assert.strictEqual(cache.questions.length, 10);
  for (const q of cache.questions) {
    assert(q.groups.length >= 1);
    for (const l of ['en', 'fr', 'ar', 'ary', 'es', 'zh']) assert(q.q[l], l);
    for (const l of ['en', 'fr', 'ar']) assert(q.a[l], 'a.' + l);
  }
});

const build = window.TB_buildCachedCourse;
ok('buildCachedCourse falls back to English for Tamazight and flags it', () => {
  const c = build('ber'); assert(c.langFallback); assert.strictEqual(c.questions[0].text, 'What is photosynthesis?');
  assert(!build('fr').langFallback);
});

const grade = (lang, i, ans) => T.fallbackEvaluate(ans, build(lang).questions[i]);
ok('English good answer scores high, empty scores 0', () => {
  assert(grade('en', 0, 'Plants use sunlight to make sugar from water and CO2').score >= 8);
  assert.strictEqual(grade('en', 0, '').score, 0);
  assert.strictEqual(grade('en', 0, 'I like football').score, 0);
});
ok('French accents/plurals handled', () => {
  assert(grade('fr', 2, 'La chlorophylle').score === 10);
  assert(grade('fr', 3, "L'eau et le dioxyde de carbone").score === 10);
});
ok('Arabic and Darija answers', () => {
  assert(grade('ar', 2, 'الكلوروفيل').score === 10);
  assert(grade('ar', 3, 'الماء وثاني أكسيد الكربون').score === 10);
  assert(grade('ary', 3, 'الما و ثاني أكسيد الكربون').score === 10);
});
ok('Spanish and Chinese answers', () => {
  assert(grade('es', 2, 'La clorofila').score === 10);
  assert(grade('zh', 2, '叶绿素').score === 10);
  assert(grade('zh', 3, '水和二氧化碳').score === 10);
});
ok('Q10 needs 2 of 3 groups', () => {
  assert.strictEqual(grade('en', 9, 'light intensity').score, 5);
  assert.strictEqual(grade('en', 9, 'light and temperature').score, 10);
});
ok('word-start matching avoids "sun" in "business"', () => {
  assert(!T.matchTerm(T.norm('business'), 'sun'));
  assert(T.matchTerm(T.norm('sunlight'), 'sun'));
});
ok('deriveGroups produces a usable grader for AI questions', () => {
  const spec = T.deriveGroups('Chlorophyll absorbs red and blue light');
  assert(T.fallbackEvaluate('chlorophyll absorbs light', spec).score >= 5);
  assert.strictEqual(T.fallbackEvaluate('no idea', spec).score, 0);
});
ok('parseModelJson handles fences and surrounding text', () => {
  assert.deepStrictEqual(T.parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(T.parseModelJson('Here: {"a":2} thanks'), { a: 2 });
  assert.throws(() => T.parseModelJson('nope'));
});
ok('validateCourse honours n, tolerates >=70%, rejects fewer, handles unreadable', () => {
  const qs = n => Array.from({ length: n }, (_, i) => ({ text: 'Q' + i, expected: 'e' }));
  assert.strictEqual(T.validateCourse({ readable: true, title: 'x', questions: qs(12) }).questions.length, 10);
  assert.strictEqual(T.validateCourse({ readable: true, questions: qs(30) }, 5).questions.length, 5);
  assert.strictEqual(T.validateCourse({ readable: true, questions: qs(28) }, 40 - 10).questions.length, 28);
  assert.throws(() => T.validateCourse({ readable: true, questions: qs(6) }));
  assert.throws(() => T.validateCourse({ readable: false, questions: [] }), /unreadable/);
});
ok('validateEval clamps score and fixes bad signal', () => {
  const e = T.validateEval({ score: 14.2, feedback: ' good ', signal: 'WAT' });
  assert.deepStrictEqual([e.score, e.feedback, e.signal], [10, 'good', 'WELL_DONE']);
  assert.throws(() => T.validateEval({ score: 5, feedback: '' }));
});
console.log(n + ' tests passed');

ok('Tamazight Latin <-> Tifinagh', () => {
  assert.strictEqual(T.latinToTifinagh('tamazight'), '\u2D5C\u2D30\u2D4E\u2D30\u2D63\u2D49\u2D56\u2D5C');
  assert.strictEqual(T.latinToTifinagh('Tamaziɣt'), T.latinToTifinagh('tamazight'));
  assert.strictEqual(T.latinToTifinagh('azul'), '\u2D30\u2D63\u2D53\u2D4D');
  assert.strictEqual(T.tifinaghToLatin('\u2D5C\u2D30\u2D4E\u2D30\u2D63\u2D49\u2D56\u2D5C'), 'tamaziɣt');
  assert.strictEqual(T.latinToTifinagh('ṭaṛ, ẓeṛ 12'), '\u2D5F\u2D30\u2D55, \u2D65\u2D3B\u2D55 12');
  assert.strictEqual(T.latinToTifinagh('agwmar'), '\u2D30\u2D33\u2D6F\u2D4E\u2D30\u2D54');
  assert(T.hasTifinagh('\u2D30') && !T.hasTifinagh('abc'));
});
ok('validateUnderstand: shapes, caps, redaction, quote checks', () => {
  const doc = 'Fees: 12,500 MAD due before the start of the semester. Contact the office.';
  const v = T.validateUnderstand({ document_type: 'Fee notice', plain_summary: 'Pay. ID AB123456 and IBAN MA64 0111 5000 0012 3456 7890 12.', what_to_do: ['Pay', 'Send proof'],
    deadlines_and_amounts: [{ item: 'Fee', date_or_amount: '12,500 MAD', source_quote: 'Fees: 12,500 MAD due' }, { item: 'Fee 2', date_or_amount: '1,000 MAD', source_quote: 'Fees: 12,500 MAD due' }, { item: 'Ghost', date_or_amount: '5 MAD', source_quote: 'Not in the document 5 MAD' }, { item: 'No value', date_or_amount: '', source_quote: 'x' }],
    key_terms: Array.from({ length: 12 }, (_, i) => ({ term_en: 'T' + i, meaning: 'm' })), unclear_parts: 'one thing' }, doc);
  assert(!/AB123456|MA64/.test(JSON.stringify(v)) && v.redacted);
  assert.deepStrictEqual(v.deadlines_and_amounts.map(d => d.verified), [true, false, false]);
  assert.strictEqual(v.key_terms.length, 8); assert.deepStrictEqual(v.unclear_parts, ['one thing']);
  assert.strictEqual(T.validateUnderstand({ document_type: 'x', plain_summary: 'y' }, '').deadlines_and_amounts.length, 0);
  assert.throws(() => T.validateUnderstand({}, ''), /unreadable/);
  assert.strictEqual(T.redactSensitive('Fee 1 250 000 MAD on 2026-09-01, room A12').hidden, false);
});
ok('validateCourse keeps explanation and key points (falls back to a long summary)', () => {
  const qs = Array.from({ length: 3 }, (_, i) => ({ text: 'Q' + i + '?', expected: 'e' }));
  const a = T.validateCourse({ title: 't', explanation: ' Plants   make food. ', key_points: ['a', '', 'b'], questions: qs }, 3);
  assert.strictEqual(a.explanation, 'Plants make food.'); assert.deepStrictEqual(a.points, ['a', 'b']);
  assert.strictEqual(T.validateCourse({ title: 't', summary: 's', questions: qs }, 3).explanation, '');
  assert.strictEqual(T.validateCourse({ title: 't', summary: 'A one sentence summary that is long enough to explain.', questions: qs }, 3).explanation.length > 20, true);
});
ok('splitSpeech keeps order, respects the limit and handles Arabic/long sentences', () => {
  const long = Array.from({ length: 40 }, (_, i) => 'Sentence ' + i + ' is here.').join(' ');
  const p = T.splitSpeech(long, 200);
  assert(p.length > 3 && p.every(x => x.length <= 200)); assert.strictEqual(p.join(' '), long);
  assert.deepStrictEqual(T.splitSpeech('Hi.', 200), ['Hi.']); assert.deepStrictEqual(T.splitSpeech('', 200), []);
  const one = T.splitSpeech('word '.repeat(300), 100); assert(one.every(x => x.length <= 100) && one.length >= 15);
  assert.deepStrictEqual(T.splitSpeech('مرحبا. كيف حالك؟ أنا بخير.', 12).length >= 2, true);
});
ok('pcmToWav writes a valid 24 kHz mono 16-bit header', () => {
  const w = T.pcmToWav(new Uint8Array(10), 24000), dv = new DataView(w.buffer);
  assert.strictEqual(String.fromCharCode(...w.slice(0, 4)), 'RIFF'); assert.strictEqual(w.length, 54);
  assert.strictEqual(dv.getUint32(24, true), 24000); assert.strictEqual(dv.getUint16(22, true), 1); assert.strictEqual(dv.getUint32(40, true), 10);
});
ok('validateEval keeps coaching fields below 8 and blanks them at 8+', () => {
  const lo = T.validateEval({ score: 4, feedback: 'f', signal: 'TRY_AGAIN', gap: ' g  g ', simpler_explanation: 'se', follow_up_question: 'fq' });
  assert.deepStrictEqual([lo.gap, lo.simpler, lo.followUp], ['g g', 'se', 'fq']);
  const hi = T.validateEval({ score: 9, feedback: 'f', gap: 'x', simpler_explanation: 'y', follow_up_question: 'z' });
  assert.deepStrictEqual([hi.gap, hi.simpler, hi.followUp], ['', '', '']);
  assert.strictEqual(T.validateEval({ score: 3, feedback: 'f' }).followUp, '');
});
ok('validateCourse reads key_terms (meaning_native) and validateEnglish needs feedback', () => {
  const qs = Array.from({ length: 3 }, (_, i) => ({ text: 'Q' + i + '?', expected: 'e' }));
  const c = T.validateCourse({ title: 't', key_terms: [{ term_en: ' Cell ', meaning_native: ' la cellule ' }, { term_en: '', meaning_native: 'x' }, { term_en: 'A', meaning: 'b' }], questions: qs }, 3);
  assert.deepStrictEqual(c.terms, [{ term_en: 'Cell', meaning: 'la cellule' }, { term_en: 'A', meaning: 'b' }]);
  assert.deepStrictEqual(T.validateEnglish({ english_feedback: ' ok  ok ', model_sentence: ' A sentence. ' }), { feedback: 'ok ok', model: 'A sentence.' });
  assert.throws(() => T.validateEnglish({ model_sentence: 'x' }));
});
ok('buildTutorSheet + tutorSheetText: missed concepts, own words, fallback and AI questions', () => {
  const items = [{ question: 'What is X?', answer: 'something with y', score: 4, gap: 'Missing the cause.', expected: 'cause' }, { question: 'Define Z', answer: 'z is z', score: 9 },
    { question: 'Why W?', answer: 'because', score: 6, retried: true, first: 3, expected: 'w reason' }, null];
  const s = T.buildTutorSheet({ title: 'Course', date: '2026-11-28', count: 3, items, points: ['P1'], terms: [{ term_en: 'Alpha' }] });
  assert.strictEqual(s.total, 19); assert.strictEqual(s.max, 30);
  assert.deepStrictEqual(s.missed.map(m => m.score), [4, 6]); assert.strictEqual(s.missed[1].first, 3); assert.strictEqual(s.missed[1].missing, 'Key ideas: w reason');
  assert.deepStrictEqual(s.words.map(w => w.answer), ['something with y', 'because']); assert.deepStrictEqual(s.understood, ['Define Z']);
  assert(/^I'm stuck on: What is X\?/.test(s.stuck)); assert(s.questions.length >= 3 && s.questions.some(q => q.includes('Alpha')) && !s.aiWritten);
  const ai = T.buildTutorSheet({ title: 'C', count: 1, items: [items[0]], ai: T.validateTutor({ stuck_on: " I'm stuck on X ", tutor_questions: ['Q1?', '', 'Q2?'] }) });
  assert.deepStrictEqual(ai.questions, ['Q1?', 'Q2?']); assert.strictEqual(ai.stuck, "I'm stuck on X"); assert(ai.aiWritten);
  const txt = T.tutorSheetText(s); assert(/TUTOR SUMMARY: Course/.test(txt) && /3 -> 6\/10/.test(txt) && /"something with y"/.test(txt));
  assert(/None: all answers/.test(T.tutorSheetText(T.buildTutorSheet({ title: 'C', count: 1, items: [{ question: 'q', answer: 'a', score: 10 }] }))));
  assert.throws(() => T.validateTutor({ stuck_on: 'x' }));
});
ok('cedarStage maps progress to five growth stages', () => {
  assert.deepStrictEqual([0, .19, .2, .4, .6, .8, 1].map(T.cedarStage), [0, 0, 1, 2, 3, 4, 4]);
});
ok('countWords and limitWords cap answers at a word limit', () => {
  const t = Array.from({ length: 120 }, (_, i) => 'w' + i).join(' ') + ' ';
  assert.strictEqual(T.countWords(t), 120);
  const cut = T.limitWords(t, 100); assert.strictEqual(T.countWords(cut), 100); assert(cut.endsWith('w99'));
  assert.strictEqual(T.limitWords('short answer ', 100), 'short answer ');
  assert.strictEqual(T.countWords(''), 0);
});
ok('encodeWav writes a valid 16-bit mono header', () => {
  const b = T.encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000), dv = new DataView(b);
  assert.strictEqual(String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)), 'RIFF');
  assert.strictEqual(b.byteLength, 44 + 8); assert.strictEqual(dv.getUint32(24, true), 16000); assert.strictEqual(dv.getInt16(46, true), 32767); assert.strictEqual(dv.getInt16(48, true), -32768);
});

(async () => {
  const D = require('../js/docs.js'), fs = require('fs');
  const ab = f => { const b = fs.readFileSync(__dirname + '/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const docx = await D.extractDocx(ab('sample.docx'));
  assert(docx.includes('Photosynthesis & light') && docx.includes('chloroplasts') && docx.includes('الكلوروفيل'), docx);
  const pptx = await D.extractPptx(ab('sample.pptx'));
  assert(pptx.indexOf('Calvin') < pptx.indexOf('stomata'), 'slides ordered numerically: ' + pptx);
  await assert.rejects(() => D.extractDocx(ab('sample.pptx')));
  console.log('  ok  docx + pptx extraction (accents, entities, slide order)\n18 tests passed');
})();
