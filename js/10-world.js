// Pixel world: canvas renderer for people, GPU building, rooms, VRAM tank.
// ===================== pixel world =====================
// Logical canvas 320 x 180, drawn at 3x.
const W = $('world'), g = W.getContext('2d');
const GROUND = 150, PY = GROUND - 8;          // person top y
const BX = 118, BW = 136, BTOP = 30;           // GPU building
const DOOR_IN = BX + 2, DOOR_OUT = BX + BW - 8;
const QX = BX - 12, QGAP = 9, QMAX = 10;
const HUES = [['#ff7a7a', '#b84a4a'], ['#7ad1ff', '#3f86b8'], ['#ffd27a', '#b8903f'], ['#b07aff', '#7445b8'], ['#7affb0', '#3fb870'], ['#ff9fd6', '#b85f92']];
const SKIN = ['#f2c9a0', '#d9a066', '#8d5a3b'];
let sprites = [], fx = [], doorIn = 0, doorOut = 0, stepFlash = 0, lastSteps = 0;
// Slow-motion room display: prefill is held on screen for at least PRE_VIS ms (real time) so it is visible.
const PRE_VIS = 900, FLASH = 220;
let VIS = new Map(), visT = 0, walking = new Set();
let stall = null;   // {dt, preTok, decoders, big:Set, until}
function roomState(r) {
  const realPre = r.computed < r.target;
  const prog = realPre ? r.computed / r.target : 1;
  if (inspecting()) return realPre ? { c: r.preempts ? '#ff9f43' : '#4f7cff', fill: Math.max(0.08, prog), pre: true } : (r.firstT !== null && sim.lastStep && r.firstT === sim.now && sim.lastStep.work.some((w) => w.id === r.id && w.pre) ? { c: '#ffffff', fill: 1 } : { c: '#5df27a', fill: 1 });
  let v = VIS.get(r.id);
  if (!v || (realPre && v.green)) { v = { t0: visT, green: false, flashT: 0, rec: !!r.preempts }; VIS.set(r.id, v); }
  if (!v.green) {
    const p = Math.min(prog, (visT - v.t0) / PRE_VIS);
    if (p >= 1) { v.green = true; v.flashT = visT; }
    else return { c: v.rec ? '#ff9f43' : '#4f7cff', fill: Math.max(0.08, p), pre: true };
  }
  if (visT - v.flashT < FLASH) return { c: '#ffffff', fill: 1 };
  return { c: '#5df27a', fill: 1 };
}

function R(x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }
function T(s, x, y, c, size = 5, align = 'left') { g.fillStyle = c; g.font = `${size}px "Press Start 2P"`; g.textAlign = align; g.textBaseline = 'top'; g.fillText(s, Math.round(x), Math.round(y)); }

function drawPerson(p, t) {
  const x = Math.round(p.x), y = Math.round(p.y), [body, dark] = HUES[p.r.hue % 6], skin = SKIN[p.r.id % 3];
  const walk = Math.abs(p.vx) > 0.02 && Math.floor(t / 120) % 2 === 0;
  R(x + 1, y, 4, 3, skin); R(x + 1, y, 4, 1, p.r.id % 2 ? '#3b2a20' : '#1b1b35');
  const eye = p.mood === 'mad' ? '#b00020' : '#1b1b35';
  R(x + 2, y + 1, 1, 1, eye); R(x + 4, y + 1, 1, 1, eye);
  if (p.mood === 'sweat') R(x + 6, y, 1, 2, '#7ad1ff');
  R(x + 1, y + 3, 4, 3, body); R(x, y + 4, 1, 2, body); R(x + 5, y + 4, 1, 2, body); R(x + 1, y + 5, 4, 1, dark);
  R(x + 1, y + 6, 1, walk ? 1 : 2, '#2a2d55'); R(x + 4, y + 6, 1, walk ? 2 : 2, '#2a2d55'); if (walk) R(x + 2, y + 7, 1, 1, '#2a2d55');
  if (p.scroll) {
    const w = Math.min(20, 2 + Math.round(p.r.prompt / 450)), sx = x + 3 - w / 2;
    R(sx, y - 4, w, 2, '#f4e4bc');
    if (p.r.prefixLen) R(sx, y - 4, Math.min(w, Math.round(p.r.prefixLen / 450)), 2, '#ffbf3f');
    if (p.r.big) R(sx + w - 1, y - 4, 1, 2, '#ff4f6d');
  }
  if (p.emote) emote(x + 1, y - 9, p.emote);
}
function emote(x, y, e) {
  if (e === 'heart') { R(x, y + 1, 2, 2, '#ff4f6d'); R(x + 3, y + 1, 2, 2, '#ff4f6d'); R(x + 1, y + 2, 3, 2, '#ff4f6d'); R(x + 2, y + 4, 1, 1, '#ff4f6d'); }
  else if (e === 'meh') { R(x, y + 2, 5, 1, '#ffd23f'); }
  else if (e === 'mad') { R(x + 2, y, 1, 3, '#ff4f6d'); R(x + 2, y + 4, 1, 1, '#ff4f6d'); }
  else if (e === 'x') { for (let i = 0; i < 5; i++) { R(x + i, y + i, 1, 1, '#ff4f6d'); R(x + 4 - i, y + i, 1, 1, '#ff4f6d'); } }
}
function spawn(r, x, state, tx) { const p = { r, x, y: PY, tx, vx: 0, state, mood: '', emote: null, scroll: true }; sprites.push(p); return p; }
function exitSprite(r, em) { const p = spawn(r, DOOR_OUT, 'exit', 340); p.scroll = false; p.emote = em; doorOut = 10; }
function float(text, x, y, color) { fx.push({ text, x, y, color, life: 0 }); if (fx.length > 10) fx.shift(); }

function consumeEvents() {
  for (const e of sim.events) {
    const r = e.r;
    if (e.type === 'arrive') { tick(1200); if (!sprites.some((q) => q.r === r && (q.state === 'queue' || q.state === 'enter'))) spawn(r, -8, 'queue', QX); }
    else if (e.type === 'rejected') { const p = spawn(r, -8, 'reject', 26); p.emote = 'x'; float('TOO LONG', 30, PY - 20, '#ff4f6d'); blip(110, 0.12, 'sawtooth', 0.03); }
    else if (e.type === 'lost') {
      let p = sprites.find((s) => s.r === r && (s.state === 'queue' || s.state === 'enter'));
      if (!p) p = spawn(r, DOOR_IN, 'leave', -12); else { p.state = 'leave'; p.tx = -12; }
      p.emote = 'x'; p.mood = 'mad';
    }
    else if (e.type === 'first') tick(1600);
    else if (e.type === 'done' && VIS.size > 600) VIS.delete(r.id);
    else if (e.type === 'done') {
      const ttft = r.firstT - r.arr, em = ttft < 300 ? 'heart' : ttft < 1200 ? 'meh' : 'mad';
      const w = sprites.find((q) => q.r === r && (q.state === 'queue' || q.state === 'enter'));
      if (w) { w.state = 'enter'; w.tx = DOOR_IN; w.thenExit = em; }
      else exitSprite(r, em);
    }
    else if (e.type === 'preempt') { float('PREEMPTED', BX + BW / 2, BTOP + 12, '#ff9f43'); blip(200, 0.15, 'triangle', 0.05); }
    else if (e.type === 'hit') { if (Math.random() < 0.2) float('CACHE HIT', BX + BW / 2, BTOP + 12, '#ffbf3f'); }
    else if (e.type === 'stall') {
      const hold = Math.min(2200, Math.max(900, e.dt * 2.8));
      stall = { dt: e.dt, preTok: e.preTok, decoders: e.decoders, big: new Set(e.big), until: visT + hold, dur: hold };
      blip(140, 0.25, 'sawtooth', 0.04);
    }
    else if (e.type === 'forced') {
      cfgLive = { ...sim.cfg }; cfgDraft = { ...sim.cfg }; renderKnobs();
      say('You just switched the weights to FP8, so the server has to restart. Everyone in the middle of a reply, and everyone who shows up before it\u2019s back, gets an error.', 'bad');
    }
    else if (e.type === 'restart') { blip(150, 0.3, 'sawtooth', 0.04); }
  }
  sim.events.length = 0;
}

function syncQueue() {
  const idx = new Map(); sim.waiting.forEach((r, i) => { if (i < QMAX) idx.set(r, i); });
  const runSet = new Set(sim.running), have = new Set();
  walking = new Set();
  for (const p of sprites) {
    if (p.state !== 'queue' && p.state !== 'enter') continue;
    have.add(p.r); walking.add(p.r);
    if (p.thenExit) continue;
    if (idx.has(p.r)) { p.state = 'queue'; p.tx = QX - idx.get(p.r) * QGAP; }
    else if (runSet.has(p.r)) { p.state = 'enter'; p.tx = DOOR_IN; }
    else p.state = 'gone';
  }
  for (const [r, i] of idx) if (!have.has(r)) {
    const back = !!r.preempts && r.computed === 0;  // preempted: walks back out of the GPU
    spawn(r, back ? DOOR_IN : -8, 'queue', QX - i * QGAP);
    if (back) doorIn = 10;
  }
  for (const p of sprites) if (p.state === 'queue') { const w = sim.now - p.r.arr; p.mood = w > 4000 ? 'mad' : w > 1500 ? 'sweat' : ''; }
}

function moveSprites(dt) {
  const sp = 0.1 * dt * Math.min(2, Math.max(1, speed / 2));
  for (const p of sprites) {
    const dx = p.tx - p.x, st = Math.min(Math.abs(dx), p.state === 'enter' ? sp * 2 : sp);
    p.vx = Math.sign(dx) * st; p.x += p.vx;
    if (Math.abs(p.tx - p.x) < 0.5) {
      if (p.state === 'enter') { p.state = 'gone'; doorIn = 10; if (p.thenExit) exitSprite(p.r, p.thenExit); }
      else if (p.state === 'exit' || p.state === 'leave') p.state = 'gone';
      else if (p.state === 'reject') { p.state = 'leave'; p.tx = -12; }
    }
  }
  sprites = sprites.filter((p) => p.state !== 'gone');
  if (sprites.length > 150) sprites.splice(0, sprites.length - 150);
  for (const f of fx) { f.life += dt; f.y -= dt * 0.008; }
  fx = fx.filter((f) => f.life < 1500);
  if (doorIn > 0) doorIn--; if (doorOut > 0) doorOut--;
}

function drawWorld(t) {
  g.setTransform(3, 0, 0, 3, 0, 0);
  // sky / back wall
  R(0, 0, 320, GROUND, '#171936');
  for (let i = 0; i < 26; i++) R((i * 53) % 320, (i * 29) % 30 + 2, 1, 1, '#4a4f90');
  // city silhouette
  for (let x = 0; x < 320; x += 22) { const h = 30 + ((x * 7) % 40); R(x, GROUND - h, 18, h, '#1f2247'); for (let y = GROUND - h + 4; y < GROUND - 6; y += 7) R(x + 4, y, 2, 2, '#2b2f66'); }
  // ground
  R(0, GROUND, 320, 30, '#2a2440'); R(0, GROUND, 320, 1, '#4a4170');
  for (let x = 0; x < 320; x += 12) R(x, GROUND + 6, 6, 1, '#3a3256');
  // entrance sign + queue rope
  T('vLLM :8000', 6, 6, '#4fd1ff', 6); T('seed 42', 6, 15, '#8f96c9', 4);
  for (let x = 20; x <= QX + 6; x += 22) { R(x, GROUND - 10, 1, 10, '#d8b45a'); }
  R(20, GROUND - 9, QX - 14, 1, '#a8432f');
  T('QUEUE', 22, GROUND - 22, '#8f96c9', 4);
  if (sim && sim.waiting.length > QMAX) T('+' + (sim.waiting.length - QMAX) + ' more', 22, GROUND + 10, '#ff9f43', 5);

  // GPU building
  const roofY = BTOP, bodyY = BTOP + 10;
  R(BX - 4, roofY, BW + 8, 10, '#3b2f6b'); R(BX - 2, roofY + 2, BW + 4, 6, '#4a3c86');
  T('NVIDIA L4 GPU', BX + BW / 2, roofY + 3, '#ffd23f', 4, 'center');
  R(BX, bodyY, BW, GROUND - bodyY, '#5a4f8f');
  for (let y = bodyY + 2; y < GROUND; y += 4) for (let x = BX + ((y / 4) % 2 ? 0 : 3); x < BX + BW; x += 6) R(x, y, 5, 3, '#544989');
  // window with rooms
  const wx = BX + 8, wy = bodyY + 5, ww = BW - 16, wh = GROUND - bodyY - 27;
  R(wx - 2, wy - 2, ww + 4, wh + 4, '#2b2450'); R(wx, wy, ww, wh, '#0f0c22');
  if (sim) rooms(wx + 1, wy + 1, ww - 2, wh - 2);
  // doors
  const dIn = doorIn > 0, dOut = doorOut > 0;
  R(BX + 1, GROUND - 14, 9, 14, '#2b2450'); R(BX + 2, GROUND - 13, 7, 13, dIn ? '#0b0918' : '#8a5a36'); if (!dIn) R(BX + 7, GROUND - 7, 1, 1, '#ffd23f');
  R(BX + BW - 10, GROUND - 14, 9, 14, '#2b2450'); R(BX + BW - 9, GROUND - 13, 7, 13, dOut ? '#0b0918' : '#8a5a36'); if (!dOut) R(BX + BW - 8, GROUND - 7, 1, 1, '#ffd23f');
  T('IN', BX + 3, GROUND - 20, '#8f96c9', 4); T('OUT', BX + BW - 12, GROUND - 20, '#8f96c9', 4);
  // step time
  if (sim && sim.lastStep && running) T('step ' + Math.round(sim.lastStep.dt) + ' ms', BX + BW / 2, GROUND - 13, '#e8ecff', 4, 'center');
  // colour key
  const key = [['#4f7cff', 'prefill'], ['#ffffff', '1st token'], ['#5df27a', 'decode'], ['#ff9f43', 'recompute']];
  let kx = 110; key.forEach(([c, l]) => { R(kx, 7, 4, 4, c); T(l, kx + 6, 7, '#8f96c9', 4); kx += 8 + l.length * 4; });
  T('rooms shown in slow motion', 110, 15, '#5a5f99', 4);
  R(222, 15, 4, 4, '#4f7cff'); R(223, 16, 2, 2, '#171936'); T('reserved', 228, 15, '#8f96c9', 4);
  // VRAM tank
  if (sim) tank(BX + BW + 9, BTOP + 18, 12, 88);
  // exit label
  T('EXIT', 300, GROUND - 22, '#8f96c9', 4);
  // people
  for (const p of sprites) drawPerson(p, t);
  // overlays
  if (sim && (sim.broken || sim.now < sim.downUntil)) {
    R(BX, bodyY + 28, BW, 28, 'rgba(10,10,30,.9)');
    if (sim.broken) T('FAILED TO START', BX + BW / 2, bodyY + 39, '#ff4f6d', 5, 'center');
    else {
      const tot = sim.bootTotal || 1, el = sim.now - (sim.downStart || 0), d = el / tot;
      let acc = 0, stage = '';
      for (const [name, ms] of bootPlan(sim.cfg)) { acc += ms; if (el < acc) { stage = name; break; } }
      T('RESTARTING ' + Math.ceil((sim.downUntil - sim.now) / 1000) + 's', BX + BW / 2, bodyY + 33, '#ffd23f', 5, 'center');
      T(stage, BX + BW / 2, bodyY + 41, '#e8ecff', 4, 'center');
      R(BX + 10, bodyY + 48, BW - 20, 3, '#0d0e22'); R(BX + 10, bodyY + 48, (BW - 20) * Math.max(0, Math.min(1, d)), 3, '#ffd23f');
    }
  }
  if (stall && visT < stall.until) {
    const bx = BX - 6, bw = BW + 12, by = BTOP - 26;
    R(bx, by, bw, 22, '#a8132f'); R(bx + 1, by + 1, bw - 2, 20, '#d6203f');
    T('STALL ' + Math.round(stall.dt) + ' ms', bx + bw / 2, by + 3, '#ffffff', 6, 'center');
    T(stall.preTok.toLocaleString() + ' prompt tokens in one step', bx + bw / 2, by + 11, '#ffe0e6', 4, 'center');
    T(stall.decoders + ' decoding users got 0 tokens', bx + bw / 2, by + 16, '#ffe0e6', 4, 'center');
    const left = Math.max(0, (stall.until - visT) / stall.dur);
    R(bx + 1, by + 21, Math.round((bw - 2) * left), 1, '#ffd23f');
  }
  for (const f of fx) { g.globalAlpha = Math.max(0, 1 - f.life / 1500); T(f.text, f.x, f.y, f.color, 5, 'center'); g.globalAlpha = 1; }
  if (!sim) { R(80, 70, 160, 26, 'rgba(10,10,30,.88)'); T('OPEN THE MENU', 160, 79, '#ffd23f', 6, 'center'); }
  else if (!running && phase !== 'done' && Math.floor(t / 500) % 2) T('PRESS START', 70, 60, '#ffd23f', 6, 'center');
}

function rooms(x, y, w, h) {
  const n = sim.cfg.maxSeqs, cols = Math.ceil(Math.sqrt(n * (w / h))), rows = Math.ceil(n / cols);
  const cw = Math.max(2, Math.floor(w / cols)), ch = Math.max(2, Math.floor(h / rows));
  const gap = cw >= 5 && ch >= 5 ? 1 : 0;
  const ox = x + Math.floor((w - cols * cw) / 2), oy = y + Math.floor((h - rows * ch) / 2);
  const run = sim.running;
  const workIds = inspecting() && sim.lastStep ? new Map(sim.lastStep.work.map((w) => [w.id, w])) : null;
  const outlines = [];
  for (let i = 0; i < n; i++) {
    const cx = ox + (i % cols) * cw, cy = oy + Math.floor(i / cols) * ch, r = run[i];
    const iw = cw - gap, ih = ch - gap;
    if (r && workIds && workIds.has(r.id)) outlines.push([cx, cy, iw, ih, workIds.get(r.id)]);
    if (!r) { R(cx, cy, iw, ih, '#1d1838'); continue; }
    const inStall = stall && visT < stall.until;
    if (inStall && stall.big.has(r) && Math.floor(visT / 150) % 2) R(cx - 1, cy - 1, iw + 2, ih + 2, '#ff4f6d');
    if (inStall && !stall.big.has(r) && r.computed >= r.target) {
      // this user is really decoding and gets no token during the stall
      R(cx, cy, iw, ih, '#163626');
      if (iw >= 4 && ih >= 5) {
        const hx = cx + Math.floor(iw / 2) - 1, hy = cy + Math.floor(ih / 2) - 2;
        R(hx, hy, 3, 1, '#ffd23f'); R(hx + 1, hy + 1, 1, 1, '#ffd23f'); R(hx, hy + 2, 3, 1, '#ffd23f');
        if (Math.floor(visT / 250) % 2) R(hx + 1, hy + 2, 1, 1, '#ff9f43');
      } else R(cx, cy, iw, ih, '#2a5a3a');
      continue;
    }
    if (walking.has(r) && !inspecting()) {
      // reserved: the request is admitted but its person is still walking to the door
      R(cx, cy, iw, ih, '#1d1838');
      if (iw >= 4 && ih >= 4) { R(cx, cy, iw, 1, '#4f7cff'); R(cx, cy + ih - 1, iw, 1, '#4f7cff'); R(cx, cy, 1, ih, '#4f7cff'); R(cx + iw - 1, cy, 1, ih, '#4f7cff'); }
      continue;
    }
    const st = roomState(r);
    const frozen = stall && visT < stall.until;
    if (frozen && !st.pre && st.c === '#5df27a') {
      R(cx, cy, iw, ih, '#163626');
      if (iw >= 4 && ih >= 5) {
        const hx = cx + Math.floor(iw / 2) - 1, hy = cy + Math.floor(ih / 2) - 2;
        R(hx, hy, 3, 1, '#ffd23f'); R(hx + 1, hy + 1, 1, 1, '#ffd23f'); R(hx, hy + 2, 3, 1, '#ffd23f');
        if (Math.floor(visT / 250) % 2) R(hx + 1, hy + 2, 1, 1, '#ff9f43');
      } else R(cx, cy, iw, ih, '#2a5a3a');
      continue;
    }
    const mode = iw >= 8 && ih >= 10 ? 'big' : iw >= 4 && ih >= 6 ? 'small' : 'tiny';
    // background
    if (st.pre) {
      R(cx, cy, iw, ih, st.c === '#4f7cff' ? '#1f2a66' : '#5a3a1a');
      const fh = Math.max(1, Math.round(ih * st.fill));
      R(cx, cy + ih - fh, iw, fh, mode === 'tiny' ? st.c : (st.c === '#4f7cff' ? '#34509e' : '#a8642a'));
    } else if (st.c === '#ffffff') R(cx, cy, iw, ih, '#ffffff');
    else R(cx, cy, iw, ih, mode === 'tiny' ? (stepFlash > 0 && (i + lastSteps) % 3 === 0 ? '#b9ffca' : '#5df27a') : '#1e6b3c');
    if (mode === 'tiny') continue;
    const [body, dark] = HUES[r.hue % 6], skin = SKIN[r.id % 3];
    const phase = (visT / 140 + i * 1.7);
    if (mode === 'big') {
      const sc = iw >= 20 && ih >= 16 ? 2 : 1;            // double-size person when the room has space
      const px = cx + 1, py = cy + ih - 8 * sc;
      const P = (x, y, w, h, c) => R(px + x * sc, py + y * sc, w * sc, h * sc, c);
      const lw = Math.floor((iw - 1) / sc);               // room width in person pixels
      P(1, 0, 4, 3, skin); P(1, 0, 4, 1, r.id % 2 ? '#3b2a20' : '#1b1b35'); P(4, 1, 1, 1, '#1b1b35');
      P(1, 3, 4, 3, body); P(1, 5, 4, 1, dark); P(1, 6, 1, 2, '#2a2d55'); P(4, 6, 1, 2, '#2a2d55');
      if (st.pre) {
        // reading the prompt: the paper shrinks as tokens are processed
        const maxW = Math.max(2, lw - 7), pw = Math.max(1, Math.round(maxW * (1 - st.fill)));
        P(5, 3, 1, 1, skin);
        P(6, 2, pw, 4, '#f4e4bc');
        if (r.prefixLen && sim.cfg.prefix) P(6, 2, Math.max(0, Math.round(pw * r.prefixLen / r.prompt)), 1, '#ffbf3f');
        for (let k = 0; k < pw - 1; k += 2) P(6 + k, 4, 1, 1, '#b8a98a');
        if (Math.floor(phase) % 2) P(4, 1, 1, 1, '#4fd1ff');
      } else if (st.c !== '#ffffff') {
        // decoding: one token pops out per step and floats up
        P(5, 3, 1, 1, skin); P(6, 2, 1, 1, skin);
        const topRoom = Math.floor((ih - 2) / sc);
        for (let k = 0; k < 3; k++) {
          const f = ((phase + k * 1.3) % 4) / 4;
          const tx = 6 + ((k * 2 + r.id) % Math.max(1, lw - 7));
          const ty = 1 - Math.round(f * (topRoom - 2));
          if (py + ty * sc > cy) P(tx, ty, 1, 1, f < 0.15 ? '#ffffff' : '#5df27a');
        }
        if (stepFlash > 0 && (i + lastSteps) % 2 === 0) R(cx, cy, iw, 1, '#b9ffca');
      }
    } else {
      // small rooms: mini person
      const px = cx + Math.floor((iw - 3) / 2), py = cy + ih - 5;
      R(px, py, 3, 2, skin); R(px, py + 2, 3, 3, body);
      if (st.pre) { const pw = Math.max(1, Math.round((iw - 1) * (1 - st.fill))); R(cx, cy, pw, 1, '#f4e4bc'); }
      else if (st.c !== '#ffffff') { const f = (phase % 3) / 3; const ty = py - 1 - Math.round(f * (ih - 6)); if (ty >= cy) R(px + 1, ty, 1, 1, '#5df27a'); }
    }
  }
  for (const [cx, cy, iw, ih, w] of outlines) {
    const c = '#ffd23f';
    R(cx - 1, cy - 1, iw + 2, 1, c); R(cx - 1, cy + ih, iw + 2, 1, c); R(cx - 1, cy - 1, 1, ih + 2, c); R(cx + iw, cy - 1, 1, ih + 2, c);
    if (iw >= 14 && ih >= 10) { const label = '+' + (w.pre ? w.n.toLocaleString() : '1'); R(cx + iw - label.length * 4 - 2, cy, label.length * 4 + 2, 6, '#0d0e22'); T(label, cx + iw - 1, cy + 1, w.pre ? '#7ad1ff' : '#5df27a', 4, 'right'); }
  }
}

function tank(x, y, w, h) {
  const d = sim.d, tot = HW.vram * sim.cfg.util;
  let kv = sim.prefixTok * d.kvTok;
  for (const r of sim.running) kv += d.state + r.kv * d.kvTok;
  R(x - 2, y - 2, w + 4, h + 4, '#2b2450'); R(x, y, w, h, '#0d0e22');
  const hw = (d.weights / tot) * h, ho = (MODEL.overhead / tot) * h, hk = Math.min(h - hw - ho, (kv / tot) * h);
  R(x, y + h - hw, w, Math.ceil(hw), '#8f96c9');
  R(x, y + h - hw - ho, w, Math.ceil(ho), '#4a4f80');
  const full = kv / Math.max(1, d.pool);
  R(x, y + h - hw - ho - hk, w, Math.ceil(hk), full > 0.9 ? '#ff4f6d' : '#4fd1ff');
  for (let i = 4; i < h; i += 6) R(x, y + i, 2, 1, '#2b2450');
  T('VRAM', x + w / 2, y - 9, '#8f96c9', 4, 'center');
  T('KV', x + w + 3, y + h - hw - ho - hk / 2 - 2, full > 0.9 ? '#ff4f6d' : '#4fd1ff', 4);
  T('W', x + w + 3, y + h - hw / 2 - 2, '#8f96c9', 4);
}

