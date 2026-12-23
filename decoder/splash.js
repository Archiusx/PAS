(() => {
const s = document.getElementById('splash');
if (sessionStorage.pas || location.hash) return s.remove();   // already open: no splash on refresh
let done;
const close = () => { s.classList.add('out'); setTimeout(() => s.remove(), 500); };
s.onclick = () => {
  if (done) return; done = 1; s.classList.add('go');
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)(); a.resume();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * .13;
      o.frequency.value = f; g.gain.setValueAtTime(.0001, t);
      g.gain.exponentialRampToValueAtTime(.18, t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + .9);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 1);
    });
  } catch {}
  setTimeout(close, 1400);
};
})();
