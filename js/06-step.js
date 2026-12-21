// Step mode: single-step forward/back through a run, keyboard shortcuts, pause/speed buttons, tile highlights.
// ---------- step mode ----------
function afterStep() {
  stall = null; sim.events.length = 0;
  simClock = sim.now;
  sprites = []; fx = []; syncQueue();
  for (const q of sprites) q.x = q.tx;
  cfgLive = { ...sim.cfg }; if (!canEdit() || running) cfgDraft = { ...sim.cfg };
  renderKnobs(); updateHUD(true); renderInspect();
  stepFlash = 6; lastSteps = sim.stats.steps;
}
function stepFwd() {
  if (!inspecting()) return;
  const alive = sim.stepOnce();
  blip(880, 0.03);
  afterStep();
  if (!alive) { setPaused(false); onRunEnd(); }
}
function stepBackUI() {
  if (!inspecting()) return;
  if (!sim.stepBack()) { say('That’s as far back as I remember (the last 250 steps).'); return; }
  blip(660, 0.03);
  afterStep();
}
$('bFwd').onclick = stepFwd;
$('bBack').onclick = stepBackUI;
document.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT')) return;
  if (!$('ovInfo').classList.contains('hide') || !$('ovMenu').classList.contains('hide') || !$('ovIntro').classList.contains('hide')) return;
  if (e.code === 'Space' && running) { e.preventDefault(); setPaused(!paused); }
  else if (e.code === 'ArrowRight' && inspecting()) { e.preventDefault(); stepFwd(); }
  else if (e.code === 'ArrowLeft' && inspecting()) { e.preventDefault(); stepBackUI(); }
});

function renderInspect() {
  const box = $('inspect');
  if (!inspecting()) return;
  const ls = sim.lastStep;
  const back = sim.history && sim.history.length;
  $('bBack').disabled = !back;
  if (!ls) { box.innerHTML = '<div class="h"><span>PAUSED</span></div>Press <b>STEP ▶</b> (or →) to run the GPU for exactly one step.'; return; }
  const dec = ls.work.filter((w) => !w.pre), pre = ls.work.filter((w) => w.pre);
  const preTok = pre.reduce((a, w) => a + w.n, 0);
  const bound = ls.memMs > ls.compMs ? 'memory-bound: most of the time went on reading the weights' : 'compute-bound: most of the time went on maths (reading prompts)';
  const items = [];
  if (dec.length) items.push(`<b>${dec.length}</b> ${dec.length === 1 ? 'person' : 'people'} writing a reply got <b>1 token</b> each`);
  if (pre.length) items.push(`<b>${preTok.toLocaleString()}</b> prompt tokens read for <b>${pre.length}</b> ${pre.length === 1 ? 'person' : 'people'}`);
  const ev = [];
  if (ls.admitted) ev.push(`${ls.admitted} got a room`);
  if (ls.firsts) ev.push(`${ls.firsts} got their first token`);
  if (ls.finished) ev.push(`${ls.finished} finished`);
  if (ls.preempted) ev.push(`<span class="warn">${ls.preempted} kicked out</span>`);
  if (ev.length) items.push(ev.join(' · '));
  box.innerHTML = `<div class="h"><span>STEP ${ls.n.toLocaleString()} · at ${(ls.t0 / 1000).toFixed(2)} s</span><span>took ${Math.round(ls.dt)} ms</span></div>
    <ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>
    ${ls.dt > 200 ? `<div class="warn">This step took over 200 ms, so everyone mid-reply waited that long for their next token.</div>` : ''}
    <div class="dim">${bound}. Budget used: ${ls.nTok.toLocaleString()} of ${sim.cfg.maxTok.toLocaleString()} tokens. Rooms that did work are outlined in yellow.</div>
    <div class="dim">← / → step back / forward · Space to resume${back ? '' : ' · (no earlier steps saved)'}</div>`;
}
$('bPause').onclick = () => { if (running) setPaused(!paused); };
const SPEEDS = [0.5, 1, 2, 4, 8];
$('bSpeed').onclick = () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; $('bSpeed').textContent = 'SPEED ' + speed + 'x'; };

function highlightTiles() {
  const aff = isLesson() && level.affects ? level.affects : [];
  $('tl_queue').classList.toggle('hl', aff.includes('avgQueue'));
  $('tl_itl').classList.toggle('hl', aff.includes('p95ITL') || aff.includes('p99ITL'));
  $('tl_kv').classList.toggle('hl', aff.includes('preempt'));
  $('tItlK').textContent = level && (level.id === 't4' || level.id === 'c1') ? 'Worst stall' : 'p95 ITL';
}

