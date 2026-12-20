/* Read text out of files the person picks: plain text, subtitles, CSV, Word (.docx) and OpenDocument (.odt).
   Everything happens in the browser; nothing is uploaded. */
window.Files = (function () {
  'use strict';
  async function unzip(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), out = {};
    let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Not a zip file');
    let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true);
    for (let i = 0; i < n; i++) {
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
      out[name] = { method, csize, off };
      p += 46 + nl + xl + cl;
    }
    out.read = async name => {
      const f = out[name]; if (!f) return null;
      const lnl = v.getUint16(f.off + 26, true), lxl = v.getUint16(f.off + 28, true), start = f.off + 30 + lnl + lxl, data = u8.subarray(start, start + f.csize);
      if (f.method === 0) return new TextDecoder().decode(data);
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(ds).text();
    };
    return out;
  }
  function xmlText(xml, para, tab, br) {
    return xml.replace(new RegExp(`</${para}>`, 'g'), '\n').replace(new RegExp(`<${tab}[^>]*/>`, 'g'), '\t').replace(new RegExp(`<${br}[^>]*/>`, 'g'), '\n')
      .replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
  }
  async function text(file) {
    const name = (file.name || '').toLowerCase();
    if (name.endsWith('.docx')) { const z = await unzip(await file.arrayBuffer()); return xmlText(await z.read('word/document.xml') || '', 'w:p', 'w:tab', 'w:br'); }
    if (name.endsWith('.odt')) { const z = await unzip(await file.arrayBuffer()); return xmlText(await z.read('content.xml') || '', 'text:p', 'text:tab', 'text:line-break'); }
    if (name.endsWith('.pdf') || name.endsWith('.doc')) throw new Error('This file type is not supported here: save it as .docx or .txt');
    return await file.text();
  }
  function pick(accept, multiple) {
    return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.multiple = !!multiple; i.onchange = () => res([...i.files]); i.click(); });
  }
  function csv(rows) { return rows.map(r => r.map(c => { c = c == null ? '' : String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',')).join('\n'); }
  return { text, unzip, pick, csv };
})();
