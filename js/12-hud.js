// HUD: live stats (Avg TTFT, queue, p95 ITL, KV cache) and TTFT bar.
// ===================== HUD =====================
let hudT = 0;
function updateHUD(force) {
  const n = performance.now(); if (!force && n - hudT < 300) return; hudT = n;
  if (!sim) return;
  const m = sim.summary(), served = sim.stats.ttft.length;
  const stallMetric = level && (level.id === 't4' || level.id === 'c1');
  $('tAvg').textContent = served ? fmt(m.avgTTFT) : '-';
  $('tQ').textContent = sim.waiting.length; $('tQ').style.color = sim.waiting.length > 8 ? 'var(--red)' : '';
  $('tItl').textContent = sim.stats.itl.length ? fmt(stallMetric ? m.p99ITL : m.p95ITL) : '-';
  const kv = sim.d.pool > 0 ? sim.usedBytes() / sim.d.pool : 0;
  $('tKv').textContent = Math.round(kv * 100) + '%'; $('tKv').style.color = kv > 0.9 ? 'var(--red)' : '';
  const tot = m.avgQueue + m.avgPrefill;
  $('bdQ').style.width = tot ? (100 * m.avgQueue) / tot + '%' : '0';
  $('bdP').style.width = tot ? (100 * m.avgPrefill) / tot + '%' : '0';
  $('bdTxt').innerHTML = served ? `<span style="color:var(--orange)">queue ${fmt(m.avgQueue)}</span> + <span style="color:var(--cyan)">prefill ${fmt(m.avgPrefill)}</span>` : '<span style="color:var(--orange)">queue</span> + <span style="color:var(--cyan)">prefill</span>';
  const bits = [`running ${sim.running.length}/${sim.cfg.maxSeqs}`, `errors ${m.errors}`, `preemptions ${m.preempt}`, `stalls ${m.stalls}`];
  $('status').textContent = bits.join('  ·  ');
  $('clock').textContent = 'T-' + Math.max(0, (level.duration - sim.now) / 1000).toFixed(0) + 's';
}

