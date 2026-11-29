(function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const section = (title, cls) => { const s = el('section', 'ub ' + (cls || '')); s.append(el('h3', null, title)); return s; };

  function render(box, d, t, dir) {
    box.replaceChildren(); box.dir = dir || 'ltr';
    const head = el('div', 'uhead'); head.append(el('span', 'pillnum', t('uDocType')), el('strong', null, d.document_type || '—'));
    box.append(head);
    if (d.redacted) box.append(el('p', 'uwarn', t('uRedacted')));

    const sum = section(t('uSummary'), 'usum'); sum.append(el('p', null, d.plain_summary || '—')); box.append(sum);

    if (d.what_to_do.length) {
      const s = section(t('uTodo')), ol = el('ol', 'usteps');
      d.what_to_do.forEach(x => ol.append(el('li', null, x))); s.append(ol); box.append(s);
    }
    if (d.deadlines_and_amounts.length) {
      const s = section(t('uDates')), ul = el('ul', 'udates');
      d.deadlines_and_amounts.forEach(x => {
        const li = el('li'); li.append(el('span', 'uitem', x.item), el('b', 'uval', x.date_or_amount));
        if (x.source_quote) li.append(el('q', 'uquote', x.source_quote));
        if (!x.verified) li.append(el('span', 'uunv', '⚠ ' + t('uUnverified')));
        ul.append(li);
      });
      s.append(ul); box.append(s);
    }
    if (d.key_terms.length) {
      const s = section(t('uTerms')), dl = el('dl', 'uterms');
      d.key_terms.forEach(x => { const dt = el('dt', null, x.term_en); dt.dir = 'auto'; dl.append(dt, el('dd', null, x.meaning)); });
      s.append(dl); box.append(s);
    }
    const un = section(t('uUnclear'), 'uunclear'), ul = el('ul');
    (d.unclear_parts.length ? d.unclear_parts : [t('uNothingUnclear')]).forEach(x => ul.append(el('li', null, x)));
    un.append(ul); box.append(un);
    box.append(el('p', 'unotice', d.notice || t('uNotice')));
  }

  function speechText(d, t, max) {
    const parts = [];
    if (d.document_type) parts.push(d.document_type + '.');
    if (d.plain_summary) parts.push(d.plain_summary);
    if (d.what_to_do.length) parts.push(t('uTodo') + '. ' + d.what_to_do.map((x, i) => (i + 1) + '. ' + x).join(' '));
    if (d.deadlines_and_amounts.length) parts.push(t('uDates') + '. ' + d.deadlines_and_amounts.map(x => x.item + ': ' + x.date_or_amount + '.').join(' '));
    if (d.unclear_parts.length) parts.push(t('uUnclear') + '. ' + d.unclear_parts.join(' '));
    parts.push(d.notice || t('uNotice'));
    let out = parts.join(' ').replace(/\s+/g, ' ').trim();
    max = max || 2500;
    if (out.length > max) { const cut = out.slice(0, max), i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('؟ ')); out = (i > 200 ? cut.slice(0, i + 1) : cut).trim(); }
    return out;
  }

  const SAMPLE = {
    document_type: 'Housing fee notice (made-up sample)',
    plain_summary: 'This is a sample letter about paying for a room in student housing. It is for students who asked for a room. You must pay the room fee before the date in the letter. If you do not pay, you may lose your room.',
    what_to_do: ['Read the letter to the end.', 'Pay the room fee before the deadline.', 'Keep the payment proof.', 'Ask the housing office if you have a question.'],
    deadlines_and_amounts: [
      { item: 'Room fee', date_or_amount: '9,000 MAD', source_quote: 'Room fee: 9,000 MAD per semester', verified: true },
      { item: 'Payment deadline', date_or_amount: 'September 5', source_quote: 'Payment must be received by September 5', verified: true }
    ],
    key_terms: [
      { term_en: 'Room fee', meaning: 'The money you pay to live in a university room.' },
      { term_en: 'Deadline', meaning: 'The last day you can do something.' },
      { term_en: 'Payment proof', meaning: 'A paper or message that shows you paid.' },
      { term_en: 'Semester', meaning: 'One half of the school year.' },
      { term_en: 'Housing office', meaning: 'The office that takes care of student rooms.' }
    ],
    unclear_parts: ['This is a made-up sample, not a real AUI document.'],
    notice: 'This is a simplified explanation, not an official statement; please confirm important details with the relevant office.',
    redacted: false
  };

  window.TBUnderstand = { render, speechText, SAMPLE };
})();
