// Audio: WebAudio blips.
// ===================== audio =====================
let actx = null;
function initAudio() { if (actx) return; try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
function blip(f, d = 0.05, type = 'square', vol = 0.04) {
  if (muted || !actx) return;
  try { const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d); o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + d); } catch (e) {}
}
function jingle(fs) { fs.forEach((f, i) => setTimeout(() => blip(f, 0.12, 'square', 0.05), i * 110)); }
let lastBlip = 0;
function tick(f) { const n = performance.now(); if (n - lastBlip > 80) { lastBlip = n; blip(f, 0.03, 'square', 0.012); } }

