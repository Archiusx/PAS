// Drax Code: 12x12, 32 bits = sign(1) | E(15) | checksum(16), in the first 16 non-anchor cells
(function (g) {
const N = 12, C = [[1.5,1.5],[10.5,1.5],[1.5,10.5],[10.5,10.5]]; // TL TR BL BR
const reserved = (r,c) => (r<3||r>8) && (c<3||c>8);
const cells = []; for (let r=0;r<N;r++) for (let c=0;c<N;c++) if (!reserved(r,c)) cells.push([r,c]);
const sum = E => ((E*31) ^ 0xA5A5) & 0xFFFF;

function encode(pin) {               // returns 16 two-bit values
  const E = Number(pin) + 2;         // P = (-E*-3 - 6)/3 when sign is 1
  const word = ((1<<31) | (E<<16) | sum(E)) >>> 0;
  return Array.from({length:16}, (_,i) => (word >>> (30 - 2*i)) & 3);
}
function decodeSymbols(s) {
  const w = s.reduce((a,v) => ((a<<2) | v) >>> 0, 0);
  const sign = w >>> 31, mag = (w >>> 16) & 0x7FFF;
  if (sum(mag) !== (w & 0xFFFF)) return null;
  const E = sign ? -mag : mag, P = (E * -3 - 6) / 3;
  return Number.isInteger(P) && P >= 0 && P <= 9999 ? String(P).padStart(4,'0') : null;
}
function draw(cv, pin, key) {        // key: 32 hex chars (128 bits) in cells 17-80
  const S = 40, x = cv.getContext('2d'); cv.width = cv.height = S*14;
  x.fillStyle = '#fff'; x.fillRect(0,0,cv.width,cv.height); x.translate(S,S);
  const disc = (a,b,r,col='#000') => { x.fillStyle=col; x.beginPath(); x.arc(a*S,b*S,r*S,0,7); x.fill(); };
  C.slice(0,3).forEach(([a,b]) => { disc(a,b,1.3); disc(a,b,.9,'#fff'); disc(a,b,.45); });
  x.fillStyle='#000'; x.fillRect(9.3*S,9.3*S,2.4*S,2.4*S);
  x.fillStyle='#fff'; x.fillRect(9.65*S,9.65*S,1.7*S,1.7*S); disc(10.5,10.5,.4);
  const sym = encode(pin).concat([...key].flatMap(h => [parseInt(h,16)>>2, parseInt(h,16)&3]));
  cells.forEach(([r,c],i) => {
    const v = i < 80 ? sym[i] : Math.random()*4|0, a = c+.5, b = r+.5; // cells 81+ are decoration
    if (v === 1) disc(a,b,.18);
    if (v > 1) { x.strokeStyle='#000'; x.lineWidth=.36*S; x.lineCap='round'; x.beginPath();
      const dx = v===2 ? .24 : 0, dy = v===3 ? .24 : 0;
      x.moveTo((a-dx)*S,(b-dy)*S); x.lineTo((a+dx)*S,(b+dy)*S); x.stroke(); }
  });
}
// image: {data,width,height} from getImageData
function scan({data, width:W, height:H}) {
  const lum = new Uint8Array(W*H); let total = 0;
  for (let i=0;i<W*H;i++) { lum[i] = (data[4*i]*3 + data[4*i+1]*6 + data[4*i+2])/10; total += lum[i]; }
  const th = total/(W*H)*.7, dark = lum.map(v => v < th ? 1 : 0);
  const seen = new Uint8Array(W*H), blobs = [];
  for (let s=0;s<W*H;s++) {
    if (!dark[s] || seen[s]) continue;
    const q=[s]; seen[s]=1; let sx=0, sy=0, x0=W, x1=0, y0=H, y1=0;
    for (let k=0;k<q.length;k++) {
      const p=q[k], x=p%W, y=p/W|0; sx+=x; sy+=y;
      x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
      for (const n of [x>0?p-1:-1, x<W-1?p+1:-1, p-W, p+W])
        if (n>=0 && n<W*H && dark[n] && !seen[n]) { seen[n]=1; q.push(n); }
    }
    if (q.length < 12) continue;
    const cx=sx/q.length, cy=sy/q.length; let far=0;
    for (const p of q) far = Math.max(far, Math.hypot(p%W-cx, (p/W|0)-cy));
    blobs.push({cx, cy, n:q.length, size:Math.max(x1-x0,y1-y0), far});
  }
  // markers = a hollow blob with a smaller blob at the same centre
  const marks = blobs.filter(o => blobs.some(i => i!==o && i.size < o.size*.65 && i.size > o.size*.2 &&
    Math.hypot(i.cx-o.cx, i.cy-o.cy) < o.size*.1)).sort((a,b) => b.size-a.size).slice(0,4);
  if (marks.length < 4) return null;
  const shape = m => m.far / Math.sqrt(m.n);   // rotation-independent: square is higher than ring
  const br = [...marks].sort((a,b) => shape(b)-shape(a))[0];
  const d = m => Math.hypot(m.cx-br.cx, m.cy-br.cy);
  const [tl, a, b] = marks.filter(m => m!==br).sort((p,q) => d(q)-d(p));
  const cross = (a.cx-tl.cx)*(b.cy-tl.cy) - (a.cy-tl.cy)*(b.cx-tl.cx);
  const [tr, bl] = cross > 0 ? [a,b] : [b,a];
  // homography: grid -> pixels (8x8 Gaussian elimination)
  const M = [];
  [tl,tr,bl,br].forEach((p,i) => { const [u,v]=C[i];
    M.push([u,v,1,0,0,0,-u*p.cx,-v*p.cx,p.cx], [0,0,0,u,v,1,-u*p.cy,-v*p.cy,p.cy]); });
  for (let c=0;c<8;c++) {
    let p=c; for (let r=c+1;r<8;r++) if (Math.abs(M[r][c])>Math.abs(M[p][c])) p=r;
    [M[c],M[p]]=[M[p],M[c]]; if (!M[c][c]) return null;
    for (let r=0;r<8;r++) if (r!==c) { const f=M[r][c]/M[c][c]; M[r]=M[r].map((v,k)=>v-f*M[c][k]); }
  }
  const h = M.map((r,i) => r[8]/r[i]);
  const at = (u,v) => { const z=h[6]*u+h[7]*v+1;
    return dark[Math.round((h[3]*u+h[4]*v+h[5])/z)*W + Math.round((h[0]*u+h[1]*v+h[2])/z)] || 0; };
  const sym = cells.slice(0,80).map(([r,c]) => {
    const u=c+.5, v=r+.5;
    if (!at(u,v)) return 0;
    if (at(u-.29,v) && at(u+.29,v)) return 2;
    if (at(u,v-.29) && at(u,v+.29)) return 3;
    return 1;
  });
  const pin = decodeSymbols(sym.slice(0,16)); if (!pin) return null;
  let key = ''; for (let i=16;i<80;i+=2) key += (sym[i]<<2 | sym[i+1]).toString(16);
  return {pin, key};
}
const api = {encode, decodeSymbols, draw, scan};
typeof module !== 'undefined' ? module.exports = api : g.Drax = api;
})(this);
