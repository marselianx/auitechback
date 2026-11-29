window.TBCapture = {
  async prepare(file) {
    const C = window.TB_CONFIG;
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, C.maxImageSide / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    return canvas.toDataURL('image/jpeg', C.jpegQuality);
  },

  MAX_CHARS: 24000,
  PDFJS: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/',

  readDataUrl(file) {
    return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(r.error); r.readAsDataURL(file); });
  },

  async pdfText(buf) {
    try {
      const lib = await Promise.race([import(this.PDFJS + 'pdf.min.mjs'), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))]);
      lib.GlobalWorkerOptions.workerSrc = this.PDFJS + 'pdf.worker.min.mjs';
      const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
      let out = '';
      for (let i = 1; i <= Math.min(pdf.numPages, 40) && out.length < this.MAX_CHARS; i++) {
        const tc = await (await pdf.getPage(i)).getTextContent();
        out += tc.items.map(x => x.str).join(' ') + '\n\n';
      }
      return out.trim();
    } catch (e) { return ''; }
  },

  async prepareDocument(file) {
    const name = file.name || 'document', ext = name.split('.').pop().toLowerCase();
    if (file.size > 20 * 1024 * 1024) throw new Error('TOO_BIG');
    let text = '', kind = 'text', dataUrl;
    if (['txt', 'md', 'markdown', 'csv', 'tsv', 'rtf'].includes(ext) || file.type.startsWith('text/')) text = await file.text();
    else if (ext === 'docx') text = await window.TB.extractDocx(await file.arrayBuffer());
    else if (ext === 'pptx') text = await window.TB.extractPptx(await file.arrayBuffer());
    else if (ext === 'pdf') { kind = 'pdf'; dataUrl = await this.readDataUrl(file); const buf = await file.arrayBuffer(); return { kind, name, text: null, dataUrl, buf }; }
    else throw new Error('UNSUPPORTED');
    text = text.replace(/\u0000/g, '').trim().slice(0, this.MAX_CHARS);
    if (kind !== 'pdf' && text.length < 40) throw new Error('EMPTY');
    return { kind, name, text, dataUrl };
  },

  async ensurePdfText(src) {
    if (src && src.kind === 'pdf' && src.text === null) src.text = (await this.pdfText(src.buf)).slice(0, this.MAX_CHARS);
    return src;
  }
};
