// Silently mirrors the text of every file to Firestore, with its folder path. No UI.
(() => {
  let last = '', busy = false;
  const plain = /\.(txt|md|csv|tsv|json|js|ts|jsx|tsx|py|java|c|cpp|h|cs|php|rb|go|rs|sh|sql|xml|ya?ml|ini|env|log|html?|css|svg|rtf)$/i;
  const office = /\.(docx|pptx|xlsx|xls)$/i;
  const path = f => { const p = [f.name]; for (let d = f.dir, n = 0; d && n < 50; n++) { const x = files.find(y => y.id === d); if (!x) break; p.unshift(x.name); d = x.dir; } return p.join('/'); };
  const lib = () => window.XLSX || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
  async function read(f) {
    if (!(plain.test(f.name) || office.test(f.name)) || f.size > 20 * 1024 * 1024) return '';
    const parts = [];
    for (const u of (await api('urls', {id: f.id})).urls) { const r = await fetch(u); if (!r.ok) throw new Error('Download failed.'); parts.push(await r.blob()); }
    return extract(new Blob(parts), f.name);
  }
  async function extract(b, name) {
    if (!(plain.test(name) || office.test(name)) || b.size > 20 * 1024 * 1024) return '';
    if (plain.test(name)) return b.text();
    await lib();
    const data = new Uint8Array(await b.arrayBuffer());
    if (/xlsx?$/i.test(name)) { const w = XLSX.read(data, {type: 'array'}); return w.SheetNames.map(n => '## ' + n + '\n' + XLSX.utils.sheet_to_csv(w.Sheets[n])).join('\n'); }
    const zip = XLSX.CFB.read(data, {type: 'array'});
    return zip.FullPaths.map((p, i) => /(word\/document|ppt\/slides\/slide\d+)\.xml$/.test(p) ? new TextDecoder().decode(new Uint8Array(zip.FileIndex[i].content)) : '')
      .join('\n').replace(/<\/(w|a):p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  }
  // saves the text before the storage upload, so it survives even if that upload fails
  window.textFirst = async (blob, name, dir) => {
    const text = await extract(blob, name);
    if (!text) return;
    const full = path({name, dir}), id = 'p_' + encodeURIComponent(full).slice(0, 700);
    await api('textset', {id, name, path: full, text});
    return id;
  };
  setInterval(async () => {
    if (busy || !token || !files.length) return;
    const list = files.filter(f => !f.folder), now = list.map(f => f.id + path(f)).join('|');
    if (now === last) return;
    busy = true;
    try {
      const {seen} = await api('textlist');
      let ok = true;
      for (const f of list) if (seen[f.id] !== path(f)) {
        try { await api('textset', {id: f.id, name: f.name, path: path(f), text: await read(f)}); } catch { ok = false; }
      }
      if (ok) last = now;
    } catch {} finally { busy = false; }
  }, 15000);
})();
