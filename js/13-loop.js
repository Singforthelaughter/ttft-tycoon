// Main loop: requestAnimationFrame tick, speed, pause. Loaded last; boots the game.
// ===================== loop =====================
let adviceT = 0;
function frame(ts) {
  const dt = Math.min(100, ts - (lastTs || ts)); lastTs = ts;
  if (sim && running && !paused) {
    visT += dt;
    const frozen = stall && visT < stall.until;
    if (!frozen) simClock += dt * speed;
    const before = sim.stats.steps;
    const alive = sim.advance(simClock);
    if (sim.stats.steps !== before) { stepFlash = 4; lastSteps = sim.stats.steps; }
    consumeEvents();
    if (ts - adviceT > 1000) { adviceT = ts; adviceTick(); }
    if (phase === 'A_run' && level.tips && tipI < level.tips.length && sim.now >= level.tips[tipI][0]) { say(level.tips[tipI][1]); tipI++; blip(990, 0.05); }
    if (!alive) { updateHUD(true); onRunEnd(); }
  }
  if (stepFlash > 0) stepFlash--;
  if (sim) syncQueue();
  if (!(stall && visT < stall.until) && !inspecting()) moveSprites(dt);
  drawWorld(ts); drawTok(ts); updateHUD(false);
  requestAnimationFrame(frame);
}
renderKnobs();
applyVisibility();
if (store.get('seenIntro', false)) showMenu(); else showIntro();
requestAnimationFrame(frame);
