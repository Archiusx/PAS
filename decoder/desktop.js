(() => {
const make = (tag, cls, parent, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; parent?.append(e); return e; };
const APPS = {
  files: ['Files', '#1a73e8', 'M3 6h6l2 2h10v11H3z'], notes: ['Notes', '#f9ab00', 'M6 3h9l4 4v14H6zM9 11h7M9 15h7'],
  calc: ['Calculator', '#188038', 'M6 3h12v18H6zM9 7h6M9 12h0M15 12h0M9 17h0M15 17h0'], paint: ['Paint', '#d93025', 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3'],
  clock: ['Clock', '#1967d2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l4 2'],
  photos: ['Photos', '#9334e6', 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h0']
};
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
const front = k => { wins[k].el.hidden = false; wins[k].el.style.zIndex = ++z; };
async function saveFile(data, name) {
  if (!data.size) return say('Nothing to save.');
  const old = files.filter(f => !f.folder && f.name === name && (f.dir || '') === cur);
  await upload(data, name); for (const f of old) await api('delete', {id: f.id}); await refresh();
}
const build = {
  clock: b => {
    const now = make('div', 'big', b), day = make('div', 'mid', b), sw = make('div', 'big', b, '00:00'), row = make('div', 'mid', b);
    let start = 0, past = 0;
    const go = make('button', '', row, 'Start'), rs = make('button', 'tonal', row, 'Reset');
    go.onclick = () => { if (start) { past += Date.now() - start; start = 0; } else start = Date.now(); go.textContent = start ? 'Pause' : 'Start'; };
    rs.onclick = () => { start = past = 0; go.textContent = 'Start'; };
    const t = setInterval(() => {
      if (!b.isConnected) return clearInterval(t);
      const d = new Date(), s = Math.floor((past + (start ? Date.now() - start : 0)) / 1000);
      now.textContent = d.toLocaleTimeString(); day.textContent = d.toDateString();
      sw.textContent = String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }, 200);
  },
  files: b => b.append(app),
  notes: b => {
    const n = make('input', '', b), t = make('textarea', '', b), s = make('button', '', b, 'Save to Files');
    n.value = store.name; t.value = store.note; n.oninput = () => store.name = n.value; t.oninput = () => store.note = t.value;
    s.onclick = run(() => saveFile(new Blob([t.value]), n.value || 'note.txt'));
  },
  calc: b => {
    const o = make('output', '', b, '0'), g = make('div', 'keys', b); let x = '';
    for (const k of 'C ( ) / 7 8 9 * 4 5 6 - 1 2 3 + 0 . ⌫ ='.split(' ')) make('button', '', g, k).onclick = () => {
      if (k === 'C') x = ''; else if (k === '⌫') x = x.slice(0, -1);
      else if (k === '=') { try { x = String(+Function('return ' + x)().toFixed(10)); } catch { x = ''; } } else x += k;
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
function close(k) { if (k === 'files') wins[k].el.hidden = true; else { wins[k].el.remove(); wins[k].tab.remove(); delete wins[k]; delete store.open[k]; } keepDesk(); }
function open(k, saved) {
  start.hidden = true; if (wins[k]) return front(k);
  const el = make('section', 'win', document.body), bar = make('div', 'bar2', el, `<b>${APPS[k][0]}</b>`);
  const n = Object.keys(wins).length; el.style.left = saved?.x || 110 + n * 30 + 'px'; el.style.top = saved?.y || 20 + n * 30 + 'px';
  if (k === 'calc') { el.style.width = '320px'; el.style.height = '440px'; }
  if (saved?.max) el.classList.add('max');
  for (const [label, name, fn] of [['—', 'Minimize', () => el.hidden = true], ['☐', 'Maximize', () => el.classList.toggle('max')], ['✕', 'Close', () => close(k)]]) {
    const c = make('button', '', bar, label); c.ariaLabel = name; c.onclick = fn;
  }
  bar.onpointerdown = e => {
    if (e.target.closest('button')) return; front(k); bar.setPointerCapture(e.pointerId);
    const dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
    bar.onpointermove = m => { el.style.left = m.clientX - dx + 'px'; el.style.top = Math.max(0, m.clientY - dy) + 'px'; };
    bar.onpointerup = () => { bar.onpointermove = null; keepDesk(); };
  };
  const tab = make('button', 'run', taskbar, icon(k)); tab.ariaLabel = tab.title = APPS[k][0]; tab.onclick = () => el.hidden ? front(k) : el.hidden = true;
  wins[k] = {el, tab}; build[k](make('div', 'body', el)); front(k); if (saved?.min) el.hidden = true;
  if (innerWidth > 700) { el.style.left = Math.max(0, Math.min(el.offsetLeft, innerWidth - el.offsetWidth - 8)) + 'px'; el.style.top = Math.max(0, Math.min(el.offsetTop, innerHeight - el.offsetHeight - 64)) + 'px'; }
}
for (const k in APPS) for (const box of [desk, start]) { const b = make('button', 'app', box, icon(k) + APPS[k][0]); b.onclick = () => open(k); }
const lockBtn = make('button', 'app', start, '<span class="ic">⏻</span>Lock'); lockBtn.onclick = () => { start.hidden = true; out.click(); };
const home = app.parentNode;
const find = make('input', '', null); find.placeholder = 'Search apps'; find.ariaLabel = 'Search apps'; start.prepend(find);
find.oninput = () => start.querySelectorAll('.app').forEach(a => a.hidden = !a.textContent.toLowerCase().includes(find.value.toLowerCase()));
const widget = make('div', '', document.body); widget.id = 'widget';
const today = () => widget.innerHTML = `<b>${new Date().toLocaleDateString([], {weekday: 'long'})}</b><div class="big">${new Date().getDate()}</div><div class="mid">${new Date().toLocaleDateString([], {month: 'long', year: 'numeric'})}</div>`;
today(); setInterval(today, 60000);
if (!sessionStorage.desk) document.querySelector('.list').classList.add('grid');
function sync() {
  const on = !app.hidden || !!wins.files;
  if (!app.hidden && !document.body.classList.contains('os')) {
    document.body.classList.add('os'); lock.hidden = true;
    const saved = Object.entries(store.open); saved.length ? saved.forEach(([k, s]) => open(k, s)) : open('files');
  } else if (app.hidden && on) {          // locked: remove everything
    home.append(app); Object.values(wins).forEach(w => { w.el.remove(); w.tab.remove(); }); wins = {};
    store = {open: {}, note: '', name: 'note.txt', art: ''}; sessionStorage.removeItem('desk');
    document.body.classList.remove('os'); start.hidden = true;
  }
}
new MutationObserver(sync).observe(app, {attributes: true, attributeFilter: ['hidden']}); sync();
addEventListener('pagehide', keepDesk); setInterval(() => { if (!app.hidden) keepDesk(); }, 1000);
})();
