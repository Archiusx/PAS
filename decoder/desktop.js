(() => {
const make = (tag, cls, parent, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; parent?.append(e); return e; };
const APPS = {
  files: ['Files', '#1a73e8', 'M3 6h6l2 2h10v11H3z'], notes: ['Notes', '#f9ab00', 'M6 3h9l4 4v14H6zM9 11h7M9 15h7'],
  calc: ['Calculator', '#188038', 'M6 3h12v18H6zM9 7h6M9 12h0M15 12h0M9 17h0M15 17h0'], paint: ['Paint', '#d93025', 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3'],
  clock: ['Clock', '#1967d2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l4 2'],
  photos: ['Photos', '#9334e6', 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h0']
};
const PLUGINS = {
  mail: ['Mail', '#d93025', 'M3 6h18v12H3zM3 7l9 7 9-7', 'Write a draft and send it with your mail app'],
  voice: ['Recorder', '#e8710a', 'M12 3v10M9 6v5M15 6v5M5 11a7 7 0 0 0 14 0M12 18v3', 'Record audio and save it to Files'],
  player: ['Player', '#9334e6', 'M7 4l13 8-13 8z', 'Play your video and audio files'],
  terminal: ['Terminal', '#3c4043', 'M4 6l6 6-6 6M12 18h8', 'Browse your files with commands'],
  settings: ['Settings', '#5f6368', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', 'Change the wallpaper']
};
Object.assign(APPS, {devices: ['Devices', '#0b57d0', 'M7 7l10 10-5 4V3l5 4L7 17'], tasks: ['Task Manager', '#455a64', 'M4 20V10M10 20V4M16 20v-7M22 20H2'], shop: ['PAS Store', '#00897b', 'M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0']}, PLUGINS);
let got = [], wall = '';
try { got = JSON.parse(localStorage.pasStore || '[]'); wall = localStorage.pasWall || ''; } catch {}
document.body.dataset.wall = wall;
const keepPref = (k, v) => { try { localStorage[k] = v; } catch {} };
const icon = k => `<span class="ic" style="color:${APPS[k][1]}"><svg viewBox="0 0 24 24"><path d="${APPS[k][2]}"/></svg></span>`;
const desk = make('div', '', document.body); desk.id = 'desk';
const start = make('div', '', document.body); start.id = 'start'; start.hidden = true;
const launcher = make('button', 'run', null, '<span class="ic" style="color:#444"><svg viewBox="0 0 24 24"><path d="M6 6h0M12 6h0M18 6h0M6 12h0M12 12h0M18 12h0M6 18h0M12 18h0M18 18h0"/></svg></span>'); launcher.ariaLabel = 'Apps'; taskbar.prepend(launcher);
launcher.onclick = () => start.hidden = !start.hidden;
let store = {open: {}, note: '', name: 'note.txt', art: ''}, z = 10, wins = {};
try { store = JSON.parse(sessionStorage.desk) || store; } catch {}
const keepDesk = () => { try {
  for (const [k, w] of Object.entries(wins)) store.open[k] = {x: w.el.style.left, y: w.el.style.top, max: w.el.classList.contains('max'), min: w.el.hidden};
  sessionStorage.desk = JSON.stringify(store); } catch {} };
const front = k => { wins[k].el.hidden = false; wins[k].el.style.zIndex = ++z;
  if (z > 60) { z = 10; Object.values(wins).sort((a, b) => a.el.style.zIndex - b.el.style.zIndex).forEach(w => w.el.style.zIndex = ++z); } };
async function saveFile(data, name) {
  if (!data.size) return say('Nothing to save.');
  const old = files.filter(f => !f.folder && f.name === name && (f.dir || '') === cur);
  await upload(data, name); for (const f of old) await api('delete', {id: f.id}); await refresh();
}
const build = {
  clock: b => {
    const nums = [...Array(12)].map((_, i) => { const r = (i + 1) * Math.PI / 6; return `<text x="${100 + 66 * Math.sin(r)}" y="${105 - 66 * Math.cos(r)}">${i + 1}</text>`; }).join('');
    const rim = [...Array(12)].map((_, i) => { const r = i * Math.PI / 6; return `<circle cx="${100 + 72 * Math.sin(r)}" cy="${100 - 72 * Math.cos(r)}" r="22"/>`; }).join('');
    make('div', 'face', b, `<svg viewBox="0 0 200 200"><g fill="#aecbfa">${rim}<circle cx="100" cy="100" r="76"/></g><circle cx="100" cy="100" r="82" fill="#fef7e0"/><g text-anchor="middle" font-size="14">${nums}</g><line class="h" x1="100" y1="100" x2="100" y2="60" stroke="#4f6fb0" stroke-width="9" stroke-linecap="round"/><line class="m" x1="100" y1="100" x2="100" y2="40" stroke="#8ab4f8" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="100" r="5" fill="#3c4a6b"/></svg>`);
    const now = make('div', 'mid', b), world = make('div', 'world', b), sw = make('div', 'big', b, '00:00'), row = make('div', 'mid', b);
    let start = 0, past = 0;
    const go = make('button', '', row, 'Start'), rs = make('button', 'tonal', row, 'Reset');
    go.onclick = () => { if (start) { past += Date.now() - start; start = 0; } else start = Date.now(); go.textContent = start ? 'Pause' : 'Start'; };
    rs.onclick = () => { start = past = 0; go.textContent = 'Start'; };
    const tick = () => { const d = new Date(), s = Math.floor((past + (start ? Date.now() - start : 0)) / 1000), t = {hour: 'numeric', minute: '2-digit'};
      b.querySelector('.h').setAttribute('transform', `rotate(${d.getHours() % 12 * 30 + d.getMinutes() / 2} 100 100)`);
      b.querySelector('.m').setAttribute('transform', `rotate(${d.getMinutes() * 6} 100 100)`);
      now.textContent = d.toLocaleTimeString('en-US', t);
      world.innerHTML = [['New York', 'America/New_York'], ['London', 'Europe/London'], ['Tokyo', 'Asia/Tokyo']].map(([n, z]) => `<div>${n}<b>${d.toLocaleTimeString('en-US', {...t, timeZone: z})}</b></div>`).join('');
      sw.textContent = String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    tick(); const id = setInterval(() => b.isConnected ? tick() : clearInterval(id), 500);
  },
  files: b => b.append(app),
  notes: b => {
    const n = make('input', '', b), t = make('textarea', '', b), s = make('button', '', b, 'Save to Files');
    let wait; const push = () => { clearTimeout(wait); wait = setTimeout(() => api('noteset', {name: n.value, text: t.value}).catch(() => {}), 1500); };
    n.value = store.name; t.value = store.note; n.oninput = () => { store.name = n.value; push(); }; t.oninput = () => { store.note = t.value; push(); };
    if (!store.note) api('noteget').then(d => { if (t.value || !d.text) return; n.value = store.name = d.name || n.value; t.value = store.note = d.text; t.dispatchEvent(new Event('input')); }).catch(() => {});
    b.classList.add('notes');
    const bar = make('div', 'fmt'), st = make('div', 'stat', b); b.insertBefore(bar, t); b.insertBefore(s, t);
    const count = () => { const up = t.value.slice(0, t.selectionStart).split('\n'); st.textContent = `Line ${up.length}, Col ${up.at(-1).length + 1} • ${(t.value.match(/\S+/g) || []).length} words`; };
    for (const [label, mark] of [['☑ Checklist', () => '☐ '], ['• List', () => '• '], ['1. List', i => i + 1 + '. ']]) make('button', '', bar, label).onclick = () => {
      const from = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1, to = Math.max(from, t.selectionEnd);
      t.setRangeText(t.value.slice(from, to).split('\n').map((l, i) => mark(i) + l).join('\n'), from, to, 'end'); store.note = t.value; t.focus(); count(); push();
    };
    t.addEventListener('input', count); t.onkeyup = t.onclick = count; count();
    s.onclick = run(() => saveFile(new Blob([t.value]), n.value || 'note.txt'));
  },
  calc: b => {
    const h = make('div', 'hist', b), o = make('output', '', b, '0'), g = make('div', 'keys', b); let x = '';
    for (const k of 'C () % ÷ 7 8 9 × 4 5 6 − 1 2 3 + ⌫ 0 . ='.split(' ')) make('button', '', g, k).onclick = () => {
      if (k === 'C') x = ''; else if (k === '⌫') x = x.slice(0, -1);
      else if (k === '=') { try { h.textContent = x + ' ='; x = String(+Function('return ' + x.replace(/÷/g, '/').replace(/×/g, '*').replace(/−/g, '-').replace(/%/g, '/100').replace(/(^|[^\d.])0+(?=\d)/g, '$1'))().toFixed(10)); } catch { x = ''; } } else if (k === '()') x += (x.split('(').length > x.split(')').length && /[\d)%]$/.test(x)) ? ')' : '(';
      else x += k;
      o.textContent = x || '0';
    };
  },
  paint: b => {
    const col = make('input', '', b); col.type = 'color';
    const clr = make('button', 'tonal', b, 'Clear'), s = make('button', '', b, 'Save to Files'), c = make('canvas', '', b);
    c.width = 800; c.height = 450; const x = c.getContext('2d');
    const wipe = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 450); }; wipe();
    if (store.art) { const i = new Image(); i.onload = () => x.drawImage(i, 0, 0); i.src = store.art; }
    const at = e => [e.offsetX * 800 / c.clientWidth, e.offsetY * 450 / c.clientHeight];
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); x.strokeStyle = col.value; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.moveTo(...at(e)); };
    c.onpointermove = e => { if (e.buttons) { x.lineTo(...at(e)); x.stroke(); } };
    c.onpointerup = () => store.art = c.toDataURL();
    clr.onclick = () => { wipe(); store.art = ''; };
    s.onclick = () => c.toBlob(run(d => saveFile(d, 'drawing-' + Date.now() + '.png')));
  },
  photos: b => {
    const list = make('div', '', b), img = make('img', '', b);
    const show = make('button', 'tonal', list, 'Show pictures');
    const fill = () => { list.replaceChildren(show); for (const f of files.filter(f => /\.(png|jpe?g|gif|webp)$/i.test(f.name))) {
      const p = make('button', 'tonal', list); p.textContent = f.name;
      p.onclick = run(async () => { URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(await blob(f)); }); } };
    show.onclick = run(async () => { await refresh(); fill(); }); fill();
  }
};
Object.assign(build, {
  shop: b => {
    const g = make('div', 'shop', b);
    for (const [k, a] of Object.entries(PLUGINS)) {
      const c = make('div', 'item', g, `${icon(k)}<b>${a[0]}</b><small>${a[3]}</small>`), t = make('button', '', c);
      const label = () => { t.textContent = got.includes(k) ? 'Remove' : 'Install'; t.className = got.includes(k) ? 'tonal' : ''; };
      const open2 = make('button', 'tonal', c, 'Open'); open2.onclick = () => open(k);
      t.onclick = () => { if (got.includes(k)) { got = got.filter(x => x !== k); if (wins[k]) close(k); } else got.push(k); keepPref('pasStore', JSON.stringify(got)); label(); open2.hidden = !got.includes(k); shelf(); };
      label(); open2.hidden = !got.includes(k);
    }
  },
  mail: b => {
    const to = make('input', 'full', b), sub = make('input', 'full', b), body = make('textarea', '', b), send = make('button', '', b, 'Open in mail app');
    to.placeholder = 'To'; sub.placeholder = 'Subject'; body.placeholder = 'Message';
    send.onclick = () => location.href = `mailto:${encodeURIComponent(to.value)}?subject=${encodeURIComponent(sub.value)}&body=${encodeURIComponent(body.value)}`;
  },
  voice: b => {
    const time = make('div', 'big', b, '00:00'), t = make('div', 'mid', b), rec = make('button', '', t, 'Record'); let m;
    rec.onclick = run(async () => {
      if (m?.state === 'recording') return m.stop();
      const mic = await navigator.mediaDevices.getUserMedia({audio: true}), parts = []; let sec = 0;
      m = new MediaRecorder(mic); m.ondataavailable = e => parts.push(e.data); m.start(); rec.textContent = 'Stop and save';
      const id = setInterval(() => { if (!b.isConnected) return m.state === 'recording' && m.stop(); sec++; time.textContent = String(sec / 60 | 0).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }, 1000);
      m.onstop = run(async () => { clearInterval(id); mic.getTracks().forEach(x => x.stop()); rec.textContent = 'Record';
        if (b.isConnected) await saveFile(new Blob(parts, {type: m.mimeType}), 'recording-' + Date.now() + (m.mimeType.includes('mp4') ? '.m4a' : '.weba')); });
    });
  },
  player: b => {
    const list = make('div', '', b), v = make('video', '', b); v.controls = true; v.playsInline = true;
    const fill = () => { list.replaceChildren(); make('button', '', list, 'Refresh list').onclick = fill;
      for (const f of files.filter(f => /\.(mp4|webm|weba|m4a|mp3|wav|ogg|mov)$/i.test(f.name))) {
        const p = make('button', 'tonal', list); p.textContent = f.name;
        p.onclick = run(async () => { URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(await blob(f)); await v.play(); }); } };
    fill();
  },
  terminal: b => {
    const out = make('pre', 'term', b, 'Type help'), i = make('input', 'full', b); i.placeholder = 'Command'; i.autocapitalize = 'off';
    const here = () => files.filter(f => (f.dir || '') === cur);
    i.onkeydown = e => {
      if (e.key !== 'Enter') return; const [c, ...r] = i.value.trim().split(' '), a = r.join(' '); let res = 'Unknown command. Type help';
      if (c === 'help') res = 'ls, cd <folder>, cd .., pwd, date, echo <text>, clear';
      if (c === 'ls') res = here().map(f => f.name + (f.folder ? '/' : '')).join('\n') || '(empty)';
      if (c === 'pwd') { const p = []; for (let f = byId(cur); f; f = byId(f.dir)) p.unshift(f.name); res = '/' + p.join('/'); }
      if (c === 'cd') { const d = here().find(f => f.folder && f.name === a); if (d) go(d.id); else if (a === '..') go(byId(cur)?.dir || ''); res = d || a === '..' ? '' : 'No such folder'; }
      if (c === 'date') res = new Date().toString();
      if (c === 'echo') res = a;
      out.textContent = c === 'clear' ? '' : out.textContent + '\n$ ' + i.value + '\n' + res; i.value = ''; b.scrollTop = b.scrollHeight;
    };
  },
  settings: b => {
    make('h3', '', b, 'Wallpaper');
    for (const [v, n] of [['', 'Pastel'], ['blue', 'Blue'], ['mint', 'Mint'], ['dusk', 'Dusk'], ['night', 'Night']]) make('button', 'tonal', b, n).onclick = () => { document.body.dataset.wall = v; keepPref('pasWall', v); };
  }
});
build.devices = b => {
  const note = make('p', '', b), stat = () => note.textContent = navigator.onLine ? 'Online' : 'Offline';
  stat(); navigator.getBattery?.().then(x => note.textContent += ' • Battery ' + Math.round(x.level * 100) + '%');
  make('h3', '', b, 'Bluetooth'); const bt = make('button', '', b, 'Find device'), dev = make('p', '', b);
  bt.onclick = run(async () => {
    if (!navigator.bluetooth) return dev.textContent = 'This browser does not support Bluetooth. Try Chrome on Android or a computer.';
    const d = await navigator.bluetooth.requestDevice({acceptAllDevices: true, optionalServices: ['battery_service']});
    const g = await d.gatt.connect(); let text = 'Connected: ' + (d.name || 'device');
    try { const c = await (await g.getPrimaryService('battery_service')).getCharacteristic('battery_level'); text += ' • ' + (await c.readValue()).getUint8(0) + '%'; } catch {}
    dev.textContent = text; d.ongattserverdisconnected = () => dev.textContent = 'Disconnected';
  });
  make('h3', '', b, 'Share a file'); const list = make('div', '', b), out = make('div', '', b);
  for (const f of files.filter(f => !f.folder)) {
    const p = make('button', 'tonal', list); p.textContent = f.name;
    p.onclick = run(async () => {
      out.replaceChildren(); const file = new File([await blob(f)], f.name, {type: /\.png$/i.test(f.name) ? 'image/png' : /\.jpe?g$/i.test(f.name) ? 'image/jpeg' : /\.pdf$/i.test(f.name) ? 'application/pdf' : /\.txt$/i.test(f.name) ? 'text/plain' : ''});
      const go2 = make('button', '', out); go2.textContent = 'Share ' + f.name;
      go2.onclick = run(async () => { if (!navigator.canShare?.({files: [file]})) return say('This browser cannot share this file. Use Export instead.'); await navigator.share({files: [file]}); });
    });
  }
  make('h3', '', b, 'Screen'); make('button', 'tonal', b, 'Full screen').onclick = run(() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
};
build.tasks = b => { let last;
  const draw = () => { const keys = Object.keys(wins).filter(k => k !== 'tasks' && !(k === 'files' && wins[k].el.hidden)); if (String(keys) === last) return; last = String(keys);
    b.replaceChildren(); if (!keys.length) b.textContent = 'No other apps are open.';
    for (const k of keys) { const r = make('div', 'task', b, `${icon(k)}<b>${APPS[k][0]}</b>`); make('button', 'tonal', r, 'End task').onclick = () => { close(k); draw(); }; } };
  draw(); const id = setInterval(() => b.isConnected ? draw() : clearInterval(id), 1000);
};
// Extra apps. Third-party sites run in cross-origin frames: they cannot read the PAS session or files.
const WEB = {
  photopea: ['Photopea', '#18a497', 'M4 5h16v14H4zM9 15V9h3a2 2 0 0 1 0 4H9', 'https://www.photopea.com/'],
  diagrams: ['Diagrams', '#f08705', 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4', 'https://embed.diagrams.net/?ui=min&spin=1'],
  maps: ['Maps', '#188038', 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 9h0', 'https://www.openstreetmap.org/export/embed.html?bbox=68,6,98,36&layer=mapnik'],
  wiki: ['Wikipedia', '#3c4043', 'M3 6l5 12 4-10 4 10 5-12', 'https://en.m.wikipedia.org/']
};
const MINE = {preview: ['Preview', '#1967d2', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  mines: ['Minesweeper', '#455a64', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 3v4M12 17v4M3 12h4M17 12h4'],
  night: ['Night Light', '#e8710a', 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z']};
MINE.asset = ['Asset Studio', '#9C27B0', 'M4 4h7v5H4zM13 15h7v5h-7zM7.5 9v8.5H13'];
MINE.classroom = ['Classroom', '#188038', 'M3 5h18v14H3zM12 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7 19c1-4 9-4 10 0'];
WEB.linux = ['Linux', '#202124', 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5', 'https://copy.sh/v86/?profile=linux26'];
MINE.terminal = ['Terminal', '#37474f', 'M4 6l6 6-6 6M12 18h8'];
Object.assign(APPS, WEB, MINE);
build.terminal = b => { b.classList.add('webapp'); const f = make('iframe', '', null); f.title = 'Terminal'; f.src = 'terminal.html'; b.append(f); };
build.classroom = b => { b.classList.add('webapp'); const f = make('iframe', '', null); f.title = 'Classroom'; f.src = 'classroom.html'; b.append(f); };
let assetId = null;
const ASSET = /\.(appflow|concept|reltable|erd|swimlane|word|pdfdoc|slides|ui|xlsx|xls|csv|docx)$/i;
build.asset = b => {
  b.classList.add('webapp');
  const f = make('iframe', '', null); f.title = 'Asset Studio'; f.src = 'assets.html' + (assetId ? '?id=' + encodeURIComponent(assetId) : ''); b.append(f);
  assetId = null;
};
const openAsset = id => { assetId = id; if (wins.asset) { if (!confirm('Replace the open asset? Unsaved changes are lost.')) return; close('asset'); } open('asset'); };
bAsset.onclick = () => openAsset(null);
window.PAS = {
  token: () => token,
  async load(id) { if (!byId(id)) await refresh(); const f = byId(id); if (!f) throw new Error('File not found.'); return {name: f.name, dir: f.dir || '', data: await (await blob(f)).arrayBuffer()}; },
  async save(old, name, text, dir) {
    const id = await upload(new Blob([text]), name, dir ?? cur); // text may be a string or bytes
    if (old) await api('delete', {id: old}).catch(() => {});
    await refresh(); return {id, dir: byId(id)?.dir || ''};
  }
};
for (const [k, a] of Object.entries(WEB)) build[k] = b => {
  b.classList.add('webapp');
  const bar = make('div', 'webbar', b, '<small>Third-party site. Blank? </small>'), link = make('a', '', bar, 'Open in new tab');
  link.href = a[3]; link.target = '_blank'; link.rel = 'noopener noreferrer';
  const f = make('iframe', '', null); f.title = a[0]; f.referrerPolicy = 'no-referrer';
  f.sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals';
  f.src = a[3]; b.append(f);
};
let viewing = null;
const KINDS = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', webp:'image/webp', svg:'image/svg+xml', pdf:'application/pdf', mp4:'video/mp4', webm:'video/webm', mov:'video/quicktime', mp3:'audio/mpeg', wav:'audio/wav', m4a:'audio/mp4', ogg:'audio/ogg', weba:'audio/webm'};
const ext = f => f.name.split('.').pop().toLowerCase();
build.preview = b => {
  const f = viewing && byId(viewing);
  if (!f) return void (b.textContent = 'Double-click a file in Files to open it here.');
  make('b', '', b).textContent = f.name;
  run(async () => {
    const kind = KINDS[ext(f)];
    if (!kind && !isText(f)) return void make('p', '', b, 'No preview for this type. Use Export.');
    const data = await blob(f); if (!b.isConnected) return;
    if (!kind) return void (make('pre', 'term', b).textContent = await data.text()); // text is never run as HTML
    const tag = kind.startsWith('image') ? 'img' : kind.startsWith('video') ? 'video' : kind.startsWith('audio') ? 'audio' : 'iframe';
    const v = make(tag, 'view', b); v.controls = true; v.src = URL.createObjectURL(new Blob([data], {type: kind}));
  })();
};
let tapped = {id: null, at: 0};
rows.addEventListener('click', e => {
  const tr = e.target.closest('tr'); if (!tr || tr.classList.contains('drive') || !document.body.classList.contains('os')) return;
  const name = tr.cells[0].textContent, f = files.find(x => !x.folder && x.name === name && (query.value || (x.dir || '') === cur));
  if (!f) return;
  if (tapped.id === f.id && Date.now() - tapped.at < 450) { if (ASSET.test(f.name)) openAsset(f.id); else { viewing = f.id; if (wins.preview) close('preview'); open('preview'); } }
  tapped = {id: f.id, at: Date.now()};
}, true);
build.mines = b => {
  const info = make('p', '', b), again = make('button', 'tonal', b, 'New game'), g = make('div', 'mines', b);
  const start = () => {
    g.replaceChildren(); info.textContent = '10 mines. Right-click or long-press to flag.';
    let bombs = null, over = false, left = 71;
    const near = i => [-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => [i % 9 + x, (i / 9 | 0) + y])).filter(([x, y]) => x >= 0 && x < 9 && y >= 0 && y < 9).map(([x, y]) => y * 9 + x);
    const cells = [...Array(81)].map((_, i) => { const c = make('button', '', g);
      c.onclick = () => dig(i); c.oncontextmenu = e => { e.preventDefault(); if (!over && !c.disabled) c.textContent = c.textContent ? '' : '🚩'; }; return c; });
    function dig(i) {
      const c = cells[i]; if (over || c.disabled || c.textContent === '🚩') return;
      if (!bombs) { bombs = new Set(); while (bombs.size < 10) { const n = Math.random() * 81 | 0; if (n !== i) bombs.add(n); } } // first tap is safe
      if (bombs.has(i)) { over = true; for (const n of bombs) cells[n].textContent = '💣'; return info.textContent = 'Boom. Try again.'; }
      const count = near(i).filter(n => bombs.has(n)).length; c.disabled = true; c.textContent = count || '';
      if (!--left) { over = true; info.textContent = 'You win!'; } else if (!count) near(i).forEach(dig);
    }
  };
  again.onclick = start; start();
};
const shade = make('div', 'shade', document.body); shade.hidden = true;
build.night = b => { const t = make('button', '', b), label = () => t.textContent = shade.hidden ? 'Turn on' : 'Turn off'; t.onclick = () => { shade.hidden = !shade.hidden; label(); }; label(); };
const pins = {};
for (const k in APPS) { const p = pins[k] = make('button', 'run', taskbar, icon(k)); p.ariaLabel = p.title = APPS[k][0]; p.onclick = () => open(k); if ((WEB[k] || MINE[k]) && k !== 'classroom') p.classList.add('extra'); }
const unpin = k => { pins[k].classList.remove('on'); pins[k].onclick = () => open(k); };
const pill = make('button', 'run pill', null, 'Search apps and files'); launcher.after(pill);
pill.onclick = () => { start.hidden = false; find.focus(); };
function close(k) { if (k === 'files') wins[k].el.hidden = true; else { wins[k].el.remove(); unpin(k); delete wins[k]; delete store.open[k]; } keepDesk(); }
function open(k, saved) {
  start.hidden = true; if (wins[k]) return front(k);
  const el = make('section', 'win', document.body), bar = make('div', 'bar2', el, `${icon(k)}<b>${APPS[k][0]}</b>`);
  const n = Object.keys(wins).length; el.style.left = saved?.x || 110 + n * 30 + 'px'; el.style.top = saved?.y || 20 + n * 30 + 'px';
  if (k === 'calc') { el.style.width = '320px'; el.style.height = '440px'; }
  if (saved?.max) el.classList.add('max');
  for (const [label, name, fn] of [['—', 'Minimize', () => el.hidden = true], ['☐', 'Maximize', () => el.classList.toggle('max')], ['✕', 'Close', () => close(k)]]) {
    const c = make('button', '', bar, label); c.ariaLabel = name; c.onclick = fn;
  }
  bar.onpointerdown = e => {
    if (e.target.closest('button') || el.classList.contains('max')) return; front(k); bar.setPointerCapture(e.pointerId);
    const dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
    el.classList.remove('snapL', 'snapR');
    bar.onpointermove = m => { el.style.left = Math.min(innerWidth - 80, Math.max(80 - el.offsetWidth, m.clientX - dx)) + 'px'; el.style.top = Math.min(innerHeight - 130, Math.max(0, m.clientY - dy)) + 'px'; };
    bar.onpointercancel = () => { bar.onpointermove = null; };
    bar.onpointerup = u => { bar.onpointermove = null;
      if (Math.hypot(u.clientX - e.clientX, u.clientY - e.clientY) > 20) { if (u.clientY < 8) el.classList.add('max'); else if (u.clientX < 16) el.classList.add('snapL'); else if (u.clientX > innerWidth - 16) el.classList.add('snapR'); }
      keepDesk(); };
  };
  const tab = pins[k]; tab.classList.add('on'); tab.onclick = () => el.hidden || +el.style.zIndex < z ? front(k) : el.hidden = true;
  wins[k] = {el, tab}; el.addEventListener('pointerdown', () => front(k)); bar.ondblclick = e => { if (!e.target.closest('button')) el.classList.toggle('max'); }; build[k](make('div', 'body', el)); front(k); if (saved?.min) el.hidden = true;
  { el.style.left = Math.max(0, Math.min(el.offsetLeft, innerWidth - el.offsetWidth - 8)) + 'px'; el.style.top = Math.max(0, Math.min(el.offsetTop, innerHeight - el.offsetHeight - 76)) + 'px'; }
}
for (const k in APPS) for (const box of [desk, start]) { const b = make('button', 'app', box, icon(k) + APPS[k][0]); b.onclick = () => open(k); }
function shelf() {
  for (const k in PLUGINS) { const off = !got.includes(k); pins[k].classList.toggle('off', off);
    for (const box of [desk, start]) box.querySelectorAll('.app')[Object.keys(APPS).indexOf(k)].classList.toggle('off', off); }
}
shelf();
const lockBtn = make('button', 'app', start, '<span class="ic">⏻</span>Lock'); lockBtn.onclick = () => { start.hidden = true; out.click(); };
const home = app.parentNode;
const find = make('input', '', null); find.placeholder = 'Search apps'; find.ariaLabel = 'Search apps'; start.prepend(find);
find.oninput = () => start.querySelectorAll('.app').forEach(a => a.hidden = !a.textContent.toLowerCase().includes(find.value.toLowerCase()));
const widget = make('div', '', document.body); widget.id = 'widget';
const today = () => { const d = new Date();
  widget.innerHTML = `<div class="card2"><small>Calendar</small><h3>${d.toLocaleDateString('en-US', {weekday: 'long', month: 'short', day: 'numeric'})}</h3></div><button class="card2 note">Quick note</button>`;
  widget.querySelector('.note').onclick = () => open('notes'); };
today(); setInterval(today, 60000);
const detail = make('aside', '', app); detail.id = 'detail'; detail.hidden = true;
new MutationObserver(() => {
  const f = sel.size === 1 && byId([...sel][0]); detail.hidden = !f; if (!f) return;
  detail.innerHTML = '<h3>Details</h3><p class="fn"></p><dl><dt>Type</dt><dd></dd><dt>Size</dt><dd></dd><dt>Modified</dt><dd></dd></dl>';
  detail.querySelector('.fn').textContent = f.name;
  [type(f), f.folder ? '—' : fmt(f.size), new Date(f.at).toLocaleDateString('en-GB')].forEach((v, i) => detail.querySelectorAll('dd')[i].textContent = v);
}).observe(rows, {childList: true});
const BIN = 'Recycle Bin', bin = () => files.find(f => f.folder && !f.dir && f.name === BIN);
const inBin = f => { for (; f; f = byId(f.dir)) if (f === bin()) return true; return false; };
act(bDel, async () => {
  const list = chosen(), forever = list.some(inBin);
  if (!confirm(forever ? 'Delete permanently? This cannot be undone.' : 'Move ' + list.length + ' item(s) to Recycle Bin?')) return;
  if (!forever && !bin()) { await api('mkdir', {name: BIN, dir: ''}); await refresh(); }
  for (const f of list) forever || f === bin() ? await remove(f) : await api('move', {id: f.id, dir: bin().id});
  sel.clear();
});
const sys = (name, path, fn) => { const b = make('button', 'sys', null, `<span class="ic" style="color:#1a73e8"><svg viewBox="0 0 24 24"><path d="${path}"/></svg></span>${name}`); b.onclick = fn; desk.prepend(b); };
sys(BIN, 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', () => { open('files'); bin() ? go(bin().id) : say('Recycle Bin is empty.'); });
sys('This PC', 'M3 5h18v11H3zM8 20h8M12 16v4', () => { open('files'); go(''); });
const menu = make('div', 'pop', document.body); menu.hidden = true;
desk.oncontextmenu = e => { e.preventDefault(); menu.replaceChildren();
  for (const [n, fn] of [['Refresh', run(refresh)], ['New folder', () => bNew.click()], ['New note', () => open('notes')], ['Task Manager', () => open('tasks')], ['Personalise', () => open(got.includes('settings') ? 'settings' : 'shop')]])
    make('button', '', menu, n).onclick = () => { menu.hidden = true; fn(); };
  menu.hidden = false; menu.style.left = Math.min(e.clientX, innerWidth - 200) + 'px'; menu.style.top = Math.min(e.clientY, innerHeight - 290) + 'px'; };
const cal = make('div', 'pop cal', document.body); cal.hidden = true;
clock.onclick = () => { const d = new Date(), y = d.getFullYear(), m = d.getMonth();
  cal.innerHTML = `<b>${d.toLocaleDateString('en-US', {month: 'long', year: 'numeric'})}</b><div>${[...'SMTWTFS'].map(x => `<small>${x}</small>`).join('')}${'<i></i>'.repeat(new Date(y, m, 1).getDay())}${[...Array(new Date(y, m + 1, 0).getDate())].map((_, i) => `<span class="${i + 1 === d.getDate() ? 'now' : ''}">${i + 1}</span>`).join('')}</div>`;
  cal.hidden = !cal.hidden; };
addEventListener('pointerdown', e => { if (!menu.contains(e.target)) menu.hidden = true; if (e.target !== clock && !cal.contains(e.target)) cal.hidden = true; });
make('button', 'app', start, '<span class="ic">↻</span>Restart').onclick = () => location.reload();
new MutationObserver(() => { if (!document.body.classList.contains('os')) menu.hidden = cal.hidden = true; }).observe(document.body, {attributes: true, attributeFilter: ['class']});
const shut = () => { start.hidden = true; find.value = ''; find.oninput(); };
addEventListener('pointerdown', e => { if (!start.hidden && !start.contains(e.target) && !launcher.contains(e.target) && e.target !== pill) shut(); });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { shut(); menu.hidden = cal.hidden = true; }
  if (!document.body.classList.contains('os') || e.target.closest('input,textarea')) return;
  const top = Object.keys(wins).filter(k => !wins[k].el.hidden).sort((a, b) => wins[b].el.style.zIndex - wins[a].el.style.zIndex)[0];
  if (top === 'calc') { const key = {'/': '÷', '*': '×', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'C', '(': '()', ')': '()'}[e.key] || e.key;
    const b = [...wins.calc.el.querySelectorAll('.keys button')].find(b => b.textContent === key); if (b) { e.preventDefault(); b.click(); } }
  if (top === 'files') { const b = e.ctrlKey || e.metaKey ? {c: bCopy, x: bCut, v: bPaste}[e.key] : {Delete: bDel, F2: bRen}[e.key]; if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});
// drag files from the computer onto the Files window
app.addEventListener('dragover', e => e.preventDefault());
app.addEventListener('drop', run(async e => { e.preventDefault(); try { for (const f of e.dataTransfer.files) await upload(f); } finally { await refresh(); } }));
const hub = make('div', '', document.body); hub.id = 'hub'; hub.hidden = true;
let page = 'glance', tasks = [];
try { tasks = JSON.parse(localStorage.pasTasks || '[]'); } catch {}
const mine = () => Object.keys(APPS).filter(k => !PLUGINS[k] || got.includes(k));
const launch = (box, k, cls) => { const b = make('button', cls, box, icon(k) + `<span>${APPS[k][0]}</span>`); b.onclick = () => { hub.hidden = true; open(k); }; return b; };
function drawHub() {
  hub.replaceChildren(); hub.className = page;
  const body = make('div', 'hubbody', hub), nav = make('nav', '', hub);
  if (page === 'glance') {
    const d = new Date(), h = d.getHours();
    make('h2', '', body, h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
    make('div', 'card3', body, `<small>Today</small><h3>${d.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})}</h3>`);
    const card = make('div', 'card3', body, '<h3>Tasks</h3>'), list = make('div', '', card), add = make('input', 'full', card);
    add.placeholder = 'Add a task, then press Enter';
    const show = () => { keepPref('pasTasks', JSON.stringify(tasks)); list.replaceChildren();
      tasks.forEach((t, i) => { const r = make('label', 'todo', list), c = make('input', '', r), n = make('span', '', r), x = make('button', '', r, '✕');
        c.type = 'checkbox'; c.checked = t.done; n.textContent = t.text; x.ariaLabel = 'Remove task';
        c.onchange = () => { t.done = c.checked; show(); }; x.onclick = e => { e.preventDefault(); tasks.splice(i, 1); show(); }; }); };
    add.onkeydown = e => { if (e.key === 'Enter' && add.value.trim()) { tasks.push({text: add.value.trim()}); add.value = ''; show(); } };
    show();
    const recent = make('div', 'card3', body, '<h3>Recent files</h3>');
    for (const f of files.filter(f => !f.folder).slice(0, 4)) { const b = make('button', 'recent', recent); b.textContent = f.name; b.onclick = () => { hub.hidden = true; open('files'); go(f.dir || ''); }; }
  } else {
    const q = make('input', 'full', body), g = make('div', page === 'tiles' ? 'tiles' : 'alist', body); q.placeholder = 'Search apps';
    const fill = () => { g.replaceChildren(); for (const k of mine().filter(k => APPS[k][0].toLowerCase().includes(q.value.toLowerCase()))) { const b = launch(g, k, 'hubapp'); if (page === 'tiles') b.style.background = APPS[k][1]; } };
    q.oninput = fill; fill();
  }
  for (const [id, n] of [['glance', 'Glance'], ['tiles', 'Tiles'], ['alist', 'All apps']]) make('button', id === page ? 'sel' : '', nav, n).onclick = () => { page = id; drawHub(); };
  make('button', '', nav, 'Close').onclick = () => hub.hidden = true;
}
const home2 = make('button', 'run', null, '<span class="ic" style="color:#1a73e8"><svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7M6 10v10h12V10"/></svg></span>');
home2.ariaLabel = home2.title = 'Home screens'; launcher.after(home2);
home2.onclick = () => { shut(); hub.hidden = !hub.hidden; if (!hub.hidden) drawHub(); };
taskbar.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b !== home2) hub.hidden = true; });
addEventListener('keydown', e => { if (e.key === 'Escape') hub.hidden = true; });
new MutationObserver(() => { if (!document.body.classList.contains('os')) { hub.hidden = true; hub.replaceChildren(); } }).observe(document.body, {attributes: true, attributeFilter: ['class']});
// Start menu: search, pinned apps, recent files, power
const grid = make('div', 'sgrid', null), foot = make('div', 'sfoot', null, '<b>PAS</b>');
const apps = [...start.querySelectorAll('.app')], power = apps.splice(Object.keys(APPS).length);
grid.append(...apps); foot.append(...power);
const head = make('h4', '', null, 'Pinned'), rhead = make('h4', '', null, 'Recommended'), recents = make('div', 'srec', null);
const scroll = make('div', 'sscroll', null); scroll.append(head, grid, rhead, recents); start.append(scroll, foot);
find.placeholder = 'Search apps and files';
find.oninput = () => { const q = find.value.toLowerCase();
  grid.querySelectorAll('.app').forEach(x => x.hidden = !x.textContent.toLowerCase().includes(q));
  head.textContent = q ? 'Apps' : 'Pinned'; rhead.textContent = q ? 'Files' : 'Recommended';
  recents.replaceChildren();
  const list = files.filter(f => !f.folder && !inBin(f) && f.name.toLowerCase().includes(q)).sort((x, y) => new Date(y.at) - new Date(x.at)).slice(0, 4);
  if (!list.length) recents.textContent = 'No files to show.';
  for (const f of list) { const x = make('button', 'sfile', recents); x.textContent = f.name; x.onclick = () => { shut(); open('files'); go(f.dir || ''); }; } };
new MutationObserver(() => { if (!start.hidden) { find.oninput(); if (matchMedia('(pointer:fine)').matches) find.focus(); } }).observe(start, {attributes: true, attributeFilter: ['hidden']});
const toggleStart = () => { if (!document.body.classList.contains('os')) return; if (start.hidden) { hub.hidden = true; start.hidden = false; } else shut(); };
launcher.onclick = toggleStart;
let alone = false;
addEventListener('keydown', e => { alone = e.key === 'Meta'; if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); toggleStart(); } });
addEventListener('keyup', e => { if (e.key === 'Meta' && alone) toggleStart(); alone = false; });
// Drive shortcuts shown in Files > Home
let links = null;
function showLinks() {
  if (!links || cur !== '' || rows.querySelector('.drive')) return;
  for (const l of links) { const tr = make('tr', 'drive', rows), td = make('td', '', tr);
    td.innerHTML = '<span><svg class="i i-file" viewBox="0 0 24 24"><path d="M6 2h8l4 4v16H6zM14 2v4h4"/></svg></span>';
    td.append(l.name + ' (Drive)'); tr.title = 'Open in Google Drive';
    tr.onclick = e => { e.stopPropagation(); window.open(l.url, '_blank', 'noopener'); }; }
}
let asked = false;
new MutationObserver(async () => {
  if (!document.body.classList.contains('os')) { links = null; asked = false; return; }
  if (!asked) { asked = true; try { links = (await api('links')).links; } catch { asked = false; } }
  showLinks();
}).observe(rows, {childList: true});
if (!sessionStorage.desk) document.querySelector('.list').classList.add('grid');
function sync() {
  const on = !app.hidden || !!wins.files;
  if (!app.hidden && !document.body.classList.contains('os')) {
    document.body.classList.add('os'); lock.hidden = true;
    const saved = Object.entries(store.open); saved.length ? saved.forEach(([k, s]) => open(k, s)) : open('files');
  } else if (app.hidden && on) {          // locked: remove everything
    home.append(app); Object.entries(wins).forEach(([k, w]) => { w.el.remove(); unpin(k); }); wins = {};
    store = {open: {}, note: '', name: 'note.txt', art: ''}; sessionStorage.removeItem('desk');
    document.body.classList.remove('os'); start.hidden = true;
  }
}
new MutationObserver(sync).observe(app, {attributes: true, attributeFilter: ['hidden']}); sync();
addEventListener('resize', () => { for (const {el} of Object.values(wins)) { if (el.hidden) continue;
  el.style.left = Math.max(0, Math.min(el.offsetLeft, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = Math.max(0, Math.min(el.offsetTop, innerHeight - el.offsetHeight - 76)) + 'px'; } });
addEventListener('pagehide', keepDesk); setInterval(() => { if (!app.hidden) keepDesk(); }, 1000);
(() => {
  const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch { return ''; } };
  const look = () => {
    document.body.classList.toggle('dark', pref('dark') === '1'); document.body.classList.toggle('glass', pref('glass') === '1');
    document.body.style.setProperty('--accent', pref('accent') || '#1a73e8');
    document.body.style.backgroundImage = pref('paper') ? `url(${pref('paper')})` : '';
  };
  APPS.browser = ['Browser', '#1a73e8', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'];
  build.browser = b => {
    b.classList.add('web');
    const u = make('input', '', b); u.placeholder = 'Type a web address and press Enter';
    make('small', '', b, 'Many sites (Google, YouTube pages) refuse to load inside another page.');
    const f = make('iframe', '', b); f.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups'); f.title = 'Web page';
    u.onkeydown = e => { if (e.key === 'Enter') f.src = 'https://' + u.value.trim().replace(/^\w+:\/*/, ''); };
  };
  APPS.look = ['Appearance', '#9334e6', 'M12 3a9 9 0 1 0 0 18c3 0 0-4 3-4h3a3 3 0 0 0 3-3c0-6-4-11-9-11zM7 11h0M10 7h0M15 7h0'];
  build.look = b => {
    for (const [k, label] of [['dark', 'Dark mode'], ['glass', 'Glass blur']]) {
      const c = make('input', '', make('label', '', b, label + ' ')); c.type = 'checkbox'; c.checked = pref(k) === '1';
      c.onchange = () => { pref(k, c.checked ? '1' : '0'); look(); };
    }
    const a = make('input', '', make('label', '', b, 'Accent colour ')); a.type = 'color'; a.value = pref('accent') || '#1a73e8'; a.oninput = () => { pref('accent', a.value); look(); };
    const w = make('input', '', make('label', '', b, 'Your wallpaper ')); w.type = 'file'; w.accept = 'image/*';
    w.onchange = async () => {     // shrunk so that it fits in browser storage
      const img = await createImageBitmap(w.files[0]), s = Math.min(1, 1600 / img.width), c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      pref('paper', c.toDataURL('image/jpeg', .8)); look();
    };
    make('button', '', b, 'Remove my wallpaper').onclick = () => { pref('paper', ''); look(); };
    make('h3', '', b, 'About This PC');
    const info = make('p', '', b), used = files.reduce((n, f) => n + (f.size || 0), 0);
    info.textContent = `${navigator.userAgent} • ${navigator.hardwareConcurrency} CPU threads • RAM ${navigator.deviceMemory || '?'} GB (approx.) • Your files: ${(used / 1048576).toFixed(1)} MB`;
  };
  for (const k of ['browser', 'look']) {
    for (const box of [desk, start]) make('button', 'app', box, icon(k) + APPS[k][0]).onclick = () => open(k);
    const p = pins[k] = make('button', 'run', taskbar, icon(k)); p.title = p.ariaLabel = APPS[k][0]; p.onclick = () => open(k);
  }
  // desktop icons: drag one onto another to reorder (they stay on the grid)
  const order = () => { try { return JSON.parse(pref('icons') || '[]'); } catch { return []; } };
  for (const name of order()) { const e = [...desk.children].find(x => x.textContent === name); if (e) desk.append(e); }
  let dragged;
  for (const e of desk.children) {
    e.draggable = true; e.ondragstart = () => dragged = e; e.ondragover = v => v.preventDefault();
    e.ondrop = v => { v.preventDefault(); if (!dragged || dragged === e) return; e.before(dragged); dragged = null; pref('icons', JSON.stringify([...desk.children].map(x => x.textContent))); };
  }
  addEventListener('keydown', e => {
    if (!document.body.classList.contains('os')) return;
    const shown = Object.keys(wins).sort((a, b) => wins[a].el.style.zIndex - wins[b].el.style.zIndex);
    if (e.altKey && (e.key === 'Tab' || e.code === 'Backquote') && shown.length) { e.preventDefault(); front(shown[0]); wins[shown[0]].el.hidden = false; }
    else if (e.key === 'Meta') start.hidden = !start.hidden;
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); document.querySelector('.body.notes > button')?.click(); }
  });
  look();
})();
// give every text button that has none its own icon
const GLYPH = [[/admin key|passkey/i, 'M14 10a5 5 0 1 0-4 4l1 0v3h3v3h4v-4l-5-5M8 8h0'], [/sign in|unlock/i, 'M14 4h6v16h-6M4 12h11M11 8l4 4-4 4'], [/scan|camera|qr/i, 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 12h8'],
  [/save|download|export/i, 'M12 3v12M7 10l5 5 5-5M4 21h16'], [/remove|delete|clear/i, 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'], [/checklist/i, 'M4 12l5 5L20 6'], [/list/i, 'M9 6h11M9 12h11M9 18h11M4 6h0M4 12h0M4 18h0'],
  [/start|play|record/i, 'M8 5l11 7-11 7z'], [/stop|pause|reset/i, 'M7 7h10v10H7z'], [/find|search/i, 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5'], [/install|add|new/i, 'M12 5v14M5 12h14']];
const deco = () => { for (const b of document.querySelectorAll('button:not([data-i])')) {
  if (b.firstElementChild || b.closest('.keys,.bar2,#crumbs,#side,.cal') || b.textContent.trim().length < 3) continue;
  const g = GLYPH.find(([r]) => r.test(b.textContent));
  if (g) b.insertAdjacentHTML('afterbegin', `<svg class="gl" viewBox="0 0 24 24"><path d="${g[1]}"/></svg>`);
} };
new MutationObserver(deco).observe(document.body, {childList: true, subtree: true}); deco();
})();
