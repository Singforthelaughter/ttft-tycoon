// Menu and flow: intro slides, level select, START handler, startLevel, newRun, pause, progressive UI reveal.
// ===================== menu & flow =====================
function done(i) { return progress[LEVELS[i].id] || 0; }
function unlocked(i) { return unlockAll || i === 0 || done(i - 1) > 0; }

// ---------- intro slides ----------
const SLIDES = [
  ['YOU RUN AN AI SERVER', 'When someone asks a chatbot a question, a GPU has to read it and write the answer. This GPU is yours.', 'server'],
  ['PEOPLE HATE WAITING', 'Your score is how long people wait before their answer starts. That wait is called TTFT.', 'wait'],
  ['TURN THE KNOBS', 'Each lesson gives you one real server setting. Play, change it, play again, compare.', 'knob'],
];
let slideI = 0;
function drawSlideArt(kind) {
  const c = $('slideArt').getContext('2d'); c.clearRect(0, 0, 64, 32);
  const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const person = (x, y, body) => { r(x + 1, y, 4, 3, '#f2c9a0'); r(x + 1, y, 4, 1, '#1b1b35'); r(x + 2, y + 1, 1, 1, '#1b1b35'); r(x + 4, y + 1, 1, 1, '#1b1b35'); r(x + 1, y + 3, 4, 3, body); r(x + 1, y + 6, 1, 2, '#2a2d55'); r(x + 4, y + 6, 1, 2, '#2a2d55'); };
  r(0, 30, 64, 2, '#3a3256');
  if (kind === 'server') {
    r(22, 4, 22, 26, '#5a4f8f'); r(20, 2, 26, 4, '#4a3c86'); r(25, 8, 16, 14, '#0f0c22');
    [[26, 9, '#5df27a'], [31, 9, '#4f7cff'], [36, 9, '#5df27a'], [26, 15, '#5df27a'], [31, 15, '#1d1838'], [36, 15, '#4f7cff']].forEach(([x, y, col]) => r(x, y, 4, 5, col));
    r(23, 24, 4, 6, '#8a5a36'); r(39, 24, 4, 6, '#8a5a36');
    person(6, 22, '#ff7a7a'); r(7, 18, 8, 2, '#f4e4bc'); person(52, 22, '#7ad1ff'); r(53, 15, 2, 2, '#ff4f6d'); r(56, 15, 2, 2, '#ff4f6d'); r(54, 16, 3, 2, '#ff4f6d');
  } else if (kind === 'wait') {
    [8, 18, 28].forEach((x, i) => person(x, 22, ['#ffd27a', '#b07aff', '#7affb0'][i]));
    r(31, 17, 1, 3, '#ff4f6d'); r(31, 21, 1, 1, '#ff4f6d');
    r(44, 8, 14, 14, '#e8ecff'); r(45, 9, 12, 12, '#1d1f42'); r(50, 11, 2, 5, '#ffd23f'); r(50, 15, 4, 1, '#ffd23f');
  } else {
    for (let i = 0; i < 3; i++) { const y = 6 + i * 9; r(8, y + 2, 48, 2, '#3d4387'); r(14 + i * 14, y, 5, 6, '#ffd23f'); }
  }
}
function showSlide() {
  const [t, p, k] = SLIDES[slideI];
  $('slideT').textContent = t; $('slideP').textContent = p; drawSlideArt(k);
  $('slideDots').innerHTML = SLIDES.map((_, i) => `<span class="${i === slideI ? 'on' : ''}">■</span>`).join('');
  $('bSlide').textContent = slideI === SLIDES.length - 1 ? "LET'S GO" : 'NEXT';
}
function showIntro() { slideI = 0; showSlide(); $('ovMenu').classList.add('hide'); $('ovIntro').classList.remove('hide'); }
function endIntro() { store.set('seenIntro', true); $('ovIntro').classList.add('hide'); if (!sim) startLevel(0); else showMenu(); }
$('bSlide').onclick = () => { initAudio(); blip(660, 0.04); if (slideI < SLIDES.length - 1) { slideI++; showSlide(); } else endIntro(); };
$('bSkip').onclick = () => endIntro();
$('bHow').onclick = () => showIntro();

// ---------- reveal the screen bit by bit ----------
function applyVisibility() {
  const lessonIdx = level && level.kind === 'lesson' ? li : 99;
  const show = { queue: lessonIdx >= 1, itl: lessonIdx >= 2, status: lessonIdx >= 4, kv: lessonIdx >= 6 };
  const tiles = { queue: 'tl_queue', itl: 'tl_itl', kv: 'tl_kv' };
  for (const [k, id] of Object.entries(tiles)) {
    const el = $(id), was = !el.classList.contains('hidden');
    el.classList.toggle('hidden', !show[k]);
    el.classList.toggle('new', show[k] && !was && lessonIdx < 99);
  }
  $('status').classList.toggle('hidden', !show.status);
  const hasKnobs = visibleKnobs().length > 0;
  $('knobs').closest('.panel').classList.toggle('hidden', !hasKnobs);
  $('grid').classList.toggle('solo', !hasKnobs);
}

function showMenu() {
  const mk = (grid, kind) => {
    const g = $(grid); g.innerHTML = '';
    LEVELS.forEach((L, i) => {
      if (L.kind !== kind) return;
      const b = document.createElement('button'); b.className = 'lv' + (unlocked(i) ? '' : ' lock');
      const n = kind === 'lesson' ? 'LESSON ' + i : 'CHALLENGE';
      const st = !unlocked(i) ? 'locked' : kind === 'lesson' ? (done(i) ? '✔ done' : '') : '★'.repeat(done(i)) + '☆'.repeat(3 - done(i));
      b.innerHTML = `<div class="n">${n}</div><div>${L.name}</div><div class="st">${st}</div>`;
      b.onclick = () => { if (unlocked(i)) startLevel(i); };
      g.appendChild(b);
    });
  };
  mk('gridL', 'lesson'); mk('gridC', 'challenge');
  $('bResume').style.display = sim && phase !== 'done' && phase !== 'idle' ? '' : 'none';
  $('bSound').textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  $('ovMenu').classList.remove('hide');
}
$('bMenu').onclick = () => { if (running) setPaused(true); showMenu(); };
$('bResume').onclick = () => $('ovMenu').classList.add('hide');
$('bUnlock').onclick = () => { unlockAll = true; store.set('unlock', true); showMenu(); };
$('bSound').onclick = () => { muted = !muted; store.set('mute', muted); showMenu(); };

function modal(title, html, buttons) {
  $('inTitle').textContent = title; $('inBody').innerHTML = html;
  const f = $('inFoot'); f.innerHTML = '';
  for (const [label, fn, cls] of buttons) { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = () => { $('ovInfo').classList.add('hide'); fn(); }; f.appendChild(b); }
  $('ovInfo').classList.remove('hide');
}

function startLevel(i) {
  li = i; level = LEVELS[i];
  $('ovMenu').classList.add('hide');
  resA = null;
  $('lvlName').textContent = (level.kind === 'lesson' ? 'LESSON ' + i + ': ' : 'CHALLENGE: ') + level.name;
  applyVisibility(); tipI = 0;
  if (level.kind === 'lesson') {
    newRun({ ...DEFAULT_CFG, ...(level.startCfg || {}) }, 'A_ready');
    const knobLine = level.knob ? `<p>Setting in this lesson: <b>${KNOBS[level.knob].name}</b> <code>${KNOBS[level.knob].flag}</code></p>` : '';
    modal(level.name.toUpperCase(), `${knobLine}<p>${level.intro}</p>`, [['MENU', showMenu], ["LET'S GO", () => {}, 'go']]);
    say(level.intro);
  } else {
    newRun({ ...DEFAULT_CFG }, 'C_ready');
    const goals = level.goals.map((g) => `<li>${g.label}</li>`).join('');
    modal(level.name.toUpperCase(), `<p>${level.brief}</p><h4>GOALS</h4><ul>${goals}</ul><p style="color:var(--dim)">Stars on avg TTFT: ★ goals met · ★★ under ${fmt(level.stars[1], 'ms')} · ★★★ under ${fmt(level.stars[2], 'ms')}. Settings are free to change before START.</p>`,
      [['MENU', showMenu], ['SET UP', () => {}, 'go']]);
    say('Set things up the way you want, then press START. Changing anything after that restarts the server.');
  }
}

function newRun(cfg, ph) {
  runStartCfg = { ...cfg };
  cfgLive = { ...cfg }; cfgDraft = { ...cfg };
  sim = new Sim(level, cfgLive, 42);
  sim.history = [];
  running = false; paused = false; simClock = 0; phase = ph;
  sprites = []; fx = []; lastAdvice = {}; VIS = new Map(); visT = 0; walking = new Set(); stall = null;
  $('bStart').disabled = false; $('bStart').textContent = 'START';
  highlightTiles();
  renderKnobs(); updateHUD(true);
}

$('bStart').onclick = () => {
  initAudio();
  if (!sim || running) return;
  if (phase === 'B_ready') {
    if (JSON.stringify(cfgDraft) === JSON.stringify(cfgA)) { say(`Change <b>${KNOBS[level.knob].name}</b> first, then press START.`, 'bad'); return; }
    const v = validate(cfgDraft); if (v) { say('That would not start: ' + v, 'bad'); return; }
    newRun(cfgDraft, 'B_ready');
  }
  if (phase === 'C_ready' && JSON.stringify(cfgDraft) !== JSON.stringify(cfgLive)) $('bApply').onclick();
  phase = { A_ready: 'A_run', B_ready: 'B_run', C_ready: 'C_run' }[phase] || phase;
  running = true; setPaused(false);
  $('bStart').disabled = true; $('bStart').textContent = 'RUNNING';
  if (phase === 'A_run') say(level.tips ? 'Here they come.' : level.watch);
  else if (phase === 'B_run') say('Exact same crowd as before, just one setting changed. Let’s see what’s different.');
  else say(sim.broken ? 'The server won’t start. Fix the settings and press APPLY.' : 'Doors are open!');
  jingle([523, 659, 784]);
  renderKnobs();
};
function setPaused(p) {
  paused = p; $('bPause').textContent = p ? 'RESUME' : 'PAUSE'; $('bPause').classList.toggle('on', p);
  const show = p && running;
  $('bBack').classList.toggle('hidden', !show); $('bFwd').classList.toggle('hidden', !show);
  $('inspect').classList.toggle('hidden', !show);
  if (show) { stall = null; sprites = sprites.filter((q) => q.state === 'queue' || q.state === 'enter'); renderInspect(); }
}
const inspecting = () => paused && running && sim;

