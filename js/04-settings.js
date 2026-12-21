// Settings panel: knob buttons, vllm command preview, apply/restart.
// ===================== settings panel =====================
function renderKnobs() {
  const box = $('knobs'); box.innerHTML = '';
  const vis = visibleKnobs();
  if (!vis.length) { box.innerHTML = '<div style="color:var(--dim);font-size:17px">Nothing to change in this lesson. Just watch.</div>'; }
  for (const k of vis) {
    const K = KNOBS[k];
    if (k === RESTART_KNOBS[0]) { const hd = document.createElement('h3'); hd.textContent = 'RESTART SETUP'; hd.style.marginTop = '12px'; box.appendChild(hd); }
    const focus = isLesson() && level.knob === k && phase === 'B_ready';
    const el = document.createElement('div');
    el.className = 'knob' + (focus ? ' focus' : '') + (canEdit() ? '' : ' lock');
    const valTxt = K.type === 'seg' ? '' : `<span class="val">${Number(cfgDraft[k]).toLocaleString()}</span>`;
    el.innerHTML = `<div class="top"><span class="name">${K.name}</span>${valTxt}<button class="q">?</button></div>`;
    if (K.type === 'seg') {
      const seg = document.createElement('div'); seg.className = 'seg';
      for (const [v, t] of K.opts) {
        const b = document.createElement('button'); b.textContent = t; b.disabled = !canEdit();
        if (cfgDraft[k] === v) b.className = 'on';
        b.onclick = () => { cfgDraft[k] = v; blip(660, 0.03); renderKnobs(); };
        seg.appendChild(b);
      }
      el.appendChild(seg);
    } else {
      const r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = K.vals.length - 1; r.step = 1;
      r.value = Math.max(0, K.vals.indexOf(cfgDraft[k])); r.disabled = !canEdit();
      r.oninput = () => { cfgDraft[k] = K.vals[+r.value]; el.querySelector('.val').textContent = cfgDraft[k].toLocaleString(); renderFooter(); };
      r.onchange = () => renderKnobs();
      el.appendChild(r);
    }
    const h = document.createElement('div'); h.className = 'help';
    h.innerHTML = `<div class="flag">${K.flag}</div>${K.help}<div style="color:var(--yellow)">Affects: ${K.affects}</div>`;
    el.appendChild(h);
    el.querySelector('.q').onclick = () => el.classList.toggle('open');
    box.appendChild(el);
  }
  renderFooter();
}

function renderFooter() {
  const d = derive(cfgDraft);
  const kvTokens = Math.max(0, Math.floor(d.pool / d.kvTok));
  let memTxt = `VRAM: model ${(d.weights / 1e9).toFixed(1)} GB, room for about ${Math.round(kvTokens / 1000)}k tokens of notes (KV)`;
  if (visibleKnobs().includes('compileCache')) {
    const plan = bootPlan(cfgDraft);
    memTxt += `<br>A restart takes <b>${(bootMs(cfgDraft) / 1000).toFixed(0)} s</b>: ` + plan.map((x) => `${x[0].toLowerCase()} ${x[1] / 1000}s`).join(', ') + '. (Game time. A real boot takes about 5x longer.)';
  }
  $('mem').innerHTML = memTxt;
  const v = validate(cfgDraft);
  $('err').textContent = v ? 'Server would fail to start: ' + v : '';
  const changed = JSON.stringify(cfgDraft) !== JSON.stringify(cfgLive);
  const mid = level && level.kind === 'challenge' && running;
  const b = $('bApply');
  b.style.display = level && level.kind === 'challenge' ? '' : 'none';
  b.disabled = !changed || !canEdit();
  b.textContent = changed ? (mid ? 'APPLY (RESTARTS SERVER)' : 'APPLY') : 'APPLIED';
  b.className = mid && changed ? 'warn' : 'go';
  $('cmd').textContent = buildCmd(cfgDraft);
}

function buildCmd(c) {
  const p = ['vllm serve Qwen/Qwen3.5-4B', '--port 8000', '--language-model-only'];
  if (c.wq === 'fp8') p.push('--quantization fp8');
  if (c.kvd === 'fp8') p.push('--kv-cache-dtype fp8');
  p.push('--max-num-seqs ' + c.maxSeqs, '--max-num-batched-tokens ' + c.maxTok, '--max-model-len ' + c.maxLen);
  p.push(c.prefix ? '--enable-prefix-caching' : '--no-enable-prefix-caching');
  if (c.graphs === false) p.push('--enforce-eager');
  return p.join(' \\\n  ');
}
$('bCmd').onclick = () => { const c = $('cmd'); const show = c.style.display !== 'block'; c.style.display = show ? 'block' : 'none'; $('bCmd').textContent = show ? 'hide vllm command' : 'show vllm command'; };

$('bApply').onclick = () => {
  if (!sim) return;
  cfgLive = { ...cfgDraft };
  const mid = running;
  sim.setConfig(cfgLive, mid);
  const v = validate(cfgLive);
  if (v) say('Server failed to start: ' + v + ' Every request fails until you fix it.', 'bad');
  else if (mid) say('Restarting. Anyone mid-reply, and anyone who shows up before it’s back, gets an error.', 'bad');
  else say('Applied. Press START when ready.');
  blip(v ? 120 : 880, 0.08);
  renderFooter();
};

