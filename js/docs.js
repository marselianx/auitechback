(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TB = Object.assign(root.TB || {}, factory());
})(typeof self !== 'undefined' ? self : this, function () {
  async function inflateRaw(u8) {
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function listZip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a ZIP/Office file');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder(), entries = new Map();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      entries.set(dec.decode(u8.subarray(p + 46, p + 46 + nl)), { method, csize, off });
      p += 46 + nl + el + cl;
    }
    return entries;
  }

  async function readEntry(buf, e) {
    const dv = new DataView(buf);
    const start = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true);
    const raw = new Uint8Array(buf, start, e.csize);
    const out = e.method === 0 ? raw : await inflateRaw(raw);
    return new TextDecoder().decode(out);
  }

  function decodeEntities(s) {
    return s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  const tidy = s => s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  async function extractDocx(buf) {
    const entries = listZip(buf), e = entries.get('word/document.xml');
    if (!e) throw new Error('Not a .docx file');
    const xml = await readEntry(buf, e);
    return tidy(decodeEntities(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')));
  }

  async function extractPptx(buf) {
    const entries = listZip(buf);
    const slides = [...entries.keys()].filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => parseInt(a.match(/(\d+)\.xml/)[1]) - parseInt(b.match(/(\d+)\.xml/)[1]));
    if (!slides.length) throw new Error('Not a .pptx file');
    const out = [];
    for (let i = 0; i < slides.length; i++) {
      const xml = await readEntry(buf, entries.get(slides[i]));
      out.push('Slide ' + (i + 1) + ':\n' + tidy(decodeEntities(xml.replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, ''))));
    }
    return out.join('\n\n');
  }

  return { extractDocx, extractPptx };
});
