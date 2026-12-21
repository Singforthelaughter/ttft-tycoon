// Advisor: hints about which knob to change.
// ===================== advisor =====================
let lastAdvice = {};
function say(t, mood) { $('bubble').innerHTML = t; tokMood = mood || 'ok'; }
function advise(key, t, cool, mood) { const n = performance.now(); if (lastAdvice[key] && n - lastAdvice[key] < cool) return; lastAdvice[key] = n; say(t, mood); }
function adviceTick() {
  if (!sim || !running || phase !== 'C_run') return;
  const s = sim, c = s.cfg;
  if (s.broken) return advise('broken', 'The server won’t start: ' + s.broken, 8000, 'bad');
  if (s.now < s.downUntil) return;
  const q = s.waiting.length, r = s.running.length, kv = s.usedBytes() / s.d.pool;
  if (q > 8 && r >= c.maxSeqs) return advise('seats', `Every room is taken (${c.maxSeqs}) and ${q} people are waiting outside.`, 10000, 'bad');
  if (q > 8 && kv > 0.9) return advise('kv', `There are free rooms, but memory is ${Math.round(kv * 100)}% full, so nobody new can get in.`, 10000, 'bad');
  if (s.lastStep && s.lastStep.dt > 250) return advise('big', `One step just took ${Math.round(s.lastStep.dt)} ms and everyone mid-reply froze.`, 12000);
  if (q === 0 && s.now > 6000) return advise('ok', 'Nobody’s waiting. Now the only delay is reading prompts.', 20000, 'happy');
}

