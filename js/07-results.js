// End of run: scoring, goals, stars, recap and compare screens.
// ===================== end of runs =====================
function fmt(v, u) {
  if (u === 'pct') return (v * 100).toFixed(1) + '%';
  if (u === 'int') return String(v);
  if (u === 'sec') return (v / 1000).toFixed(0) + ' s';
  if (u === 'tps') return Math.round(v) + ' tok/s';
  return v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms';
}
function goalList(m) {
  return level.goals.map((g) => { const ok = m[g.k] < g.lt; return { ok, html: `<li class="${ok ? 'pass' : 'fail'}">${ok ? '✔' : '✘'} ${g.label} (yours: ${fmt(m[g.k], g.fmt || 'ms')})</li>` }; });
}

function onRunEnd() {
  running = false;
  const m = sim.summary();
  $('bStart').textContent = 'DONE';
  if (phase === 'A_run' && !level.knob) {
    progress[level.id] = 1; store.set('prog', progress);
    phase = 'done';
    modal('LESSON COMPLETE', `<p>Your run: avg TTFT <b>${fmt(m.avgTTFT)}</b> = queue <b>${fmt(m.avgQueue)}</b> + prefill <b>${fmt(m.avgPrefill)}</b>. p95 ITL <b>${fmt(m.p95ITL)}</b>.</p><h4>REMEMBER</h4><ul>${level.recap.map((x) => `<li>${x}</li>`).join('')}</ul>`,
      [['MENU', showMenu], ['NEXT LESSON', () => startLevel(li + 1), 'go']]);
    jingle([523, 659, 784, 1047]);
    return;
  }
  if (phase === 'A_run') {
    resA = m; cfgA = { ...runStartCfg }; cfgLive = { ...runStartCfg }; cfgDraft = { ...runStartCfg };
    phase = 'B_ready';
    const goals = goalList(m);
    modal('RUN 1 RESULTS', `<table>${level.affects.map((k) => `<tr><td>${METRICS[k][0]}</td><td>${fmt(m[k], METRICS[k][1])}</td></tr>`).join('')}</table>
      <h4>GOALS</h4><ul>${goals.map((x) => x.html).join('')}</ul><h4>NOW YOU TRY</h4><p>${level.change}</p>`,
      [['CHANGE THE SETTING', () => { say(level.change); }, 'go']]);
    $('bStart').disabled = false; $('bStart').textContent = 'START';
    jingle([392, 330]);
    renderKnobs();
    return;
  }
  if (phase === 'B_run') {
    const goals = goalList(m), ok = goals.every((x) => x.ok);
    if (ok) { progress[level.id] = 1; store.set('prog', progress); }
    phase = ok ? 'done' : 'B_ready';
    const rows = level.affects.map((k) => {
      const a = resA[k], b = m[k], hi = METRICS[k][2];
      const better = hi ? b > a * 1.03 : b < a * 0.97, worse = hi ? b < a * 0.97 : b > a * 1.03;
      return `<tr><td>${METRICS[k][0]}</td><td>${fmt(a, METRICS[k][1])}</td><td class="${better ? 'better' : worse ? 'worse' : ''}">${fmt(b, METRICS[k][1])} ${b > a * 1.03 ? '▲' : b < a * 0.97 ? '▼' : '='}</td></tr>`;
    }).join('');
    const kn = KNOBS[level.knob];
    let hint = '';
    if (!ok && level.dir && typeof cfgLive[level.knob] === 'number') {
      const went = cfgLive[level.knob] > cfgA[level.knob] ? 'up' : 'down';
      if (went !== level.dir) hint = `<p class="fail">You moved ${kn.name} ${went}, but this problem needs it to go ${level.dir}.</p>`;
      else hint = `<p style="color:var(--yellow)">Right direction. Try a bigger or smaller step.</p>`;
    }
    const show = (k, v) => { const K = KNOBS[k]; if (K.type === 'seg') { const o = K.opts.find((x) => x[0] === v); return o ? o[1] : String(v); } return Number(v).toLocaleString(); };
    const changed = visibleKnobs().filter((k) => cfgA[k] !== runStartCfg[k]);
    const fromTo = (changed.length ? changed : [level.knob]).map((k) => `${KNOBS[k].name}: <b>${show(k, cfgA[k])}</b> \u2192 <b>${show(k, runStartCfg[k])}</b>`).join('<br>');
    modal(ok ? 'LESSON COMPLETE' : 'NOT QUITE', `<p>${fromTo}</p><p style="color:var(--dim);font-size:16px">▲▼ = went up / down. <span class="better">Green</span> = better, <span class="worse">red</span> = worse.</p><table><tr><th></th><th>RUN 1</th><th>RUN 2</th></tr>${rows}</table>
      <h4>GOALS</h4><ul>${goals.map((x) => x.html).join('')}</ul>${hint}<h4>WHY</h4><p>${level.explain}</p>`,
      ok ? [['TRY ANOTHER VALUE', () => { phase = 'B_ready'; newRunKeepA(); }], ['NEXT', () => startLevel(li + 1), 'go']]
         : [['MENU', showMenu], ['TRY AGAIN', () => newRunKeepA(), 'go']]);
    if (ok) jingle([523, 659, 784, 1047]); else jingle([300, 220]);
    return;
  }
  if (phase === 'C_run') {
    phase = 'done';
    const goals = goalList(m), ok = goals.every((x) => x.ok);
    let stars = 0;
    if (ok) { stars = 1; if (m.avgTTFT < level.stars[1]) stars = 2; if (m.avgTTFT < level.stars[2]) stars = 3; }
    if (stars > done(li)) { progress[level.id] = stars; store.set('prog', progress); }
    let lb = '';
    if (level.gauntlet) {
      const all = [...PEERS, { name: 'you', ttft: m.avgTTFT, me: true }].sort((a, b) => a.ttft - b.ttft);
      lb = '<h4>LEADERBOARD</h4><table class="lb">' + all.map((p, i) => `<tr class="${p.me ? 'me' : ''}"><td>#${i + 1} ${p.name}</td><td>${fmt(p.ttft)}</td></tr>`).join('') + '</table>';
    }
    const rows = ['avgTTFT', 'avgQueue', 'avgPrefill', 'p95ITL', 'p99ITL', 'errRate', 'preempt'].map((k) => `<tr><td>${METRICS[k][0]}</td><td>${fmt(m[k], METRICS[k][1])}</td></tr>`).join('');
    modal(ok ? 'CLEARED' : 'FAILED', `<div class="bigstars">${[0, 1, 2].map((i) => i < stars ? '★' : '<span class="off">★</span>').join('')}</div>
      <ul>${goals.map((x) => x.html).join('')}</ul><table>${rows}</table><h4>WHAT HAPPENED</h4><ul>${insights(m).map((x) => `<li>${x}</li>`).join('')}</ul>${lb}`,
      [['MENU', showMenu], ['RETRY', () => { const keep = { ...cfgLive }; newRun(keep, 'C_ready'); say('Your last flags are loaded. Adjust and press START.'); }, 'go']]);
    jingle(stars ? [523, 659, 784, 1047] : [300, 220, 160]);
    renderKnobs();
  }
}
function newRunKeepA() { const keep = { ...cfgLive }; newRun(keep, 'B_ready'); $('bStart').disabled = false; say(level.change); }

function insights(m) {
  const c = cfgLive, out = [], tot = m.avgQueue + m.avgPrefill || 1;
  if (m.avgQueue > m.avgPrefill) out.push(`Most of the wait (${Math.round((100 * m.avgQueue) / tot)}%) was people standing in line. Either the rooms were full (max sequences), memory was full, or the GPU couldn't read prompts fast enough to keep up.`);
  else out.push(`Most of the wait (${Math.round((100 * m.avgPrefill) / tot)}%) was the GPU reading prompts, so the line was short. To go faster, make reading cheaper: FP8 weights, or prefix caching if prompts share a start.`);
  if (m.rejected) out.push(`${m.rejected} people were turned away because their prompt was longer than max model length (${c.maxLen}).`);
  if (m.lost) out.push(`${m.lost} requests failed because the server was restarting (${fmt(m.downtime, 'sec')} down in total) or couldn't start.`);
  if (m.preempt) out.push(`${m.preempt} times someone got kicked out because memory ran out, and had to start over later. FP8 for the KV cache or weights gives more room.`);
  if (m.p99ITL > 150) out.push(`Some replies froze for up to ${fmt(m.p99ITL)}. That happens when the GPU reads a huge prompt in one step. Lower batched tokens to split it up.`);
  if (c.wq === 'bf16') out.push('The weights were BF16. On an L4, FP8 reads prompts about twice as fast.');
  return out;
}

