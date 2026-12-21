// Simulation engine: pure model of the GPU server (no DOM). Prefill, decode, KV cache, scheduler.
// ===== Simulation engine (no DOM) =====
// Simplified model of vLLM V1 scheduling for Qwen3.5-4B (hybrid) on one NVIDIA L4.
const HW = { vram: 24e9, bw: 300e9 };
const MODEL = {
  wBytes: { bf16: 8.0e9, fp8: 4.6e9 },
  flopsPerTok: 8e9,
  eff: { bf16: 60e12, fp8: 110e12 },
  kvPerTok: 32768,      // full-attention layers only, bf16
  statePerSeq: 50.3e6,  // linear-attention state per request (fp32)
  overhead: 2.0e9,
  attnCoef: 1.6e-9,     // ms per (token x context) for prefill attention
};

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function derive(cfg) {
  const weights = MODEL.wBytes[cfg.wq];
  const pool = cfg.util * HW.vram - weights - MODEL.overhead;
  const kvTok = MODEL.kvPerTok * (cfg.kvd === 'fp8' ? 0.5 : 1);
  const state = MODEL.statePerSeq * (cfg.mtp ? 3 : 1); // spec decode keeps a state copy per speculative token
  return { weights, pool, kvTok, state, eff: MODEL.eff[cfg.wq] };
}

// Returns null if the server can start, else an error string (like vLLM startup failures).
function validate(cfg) {
  const d = derive(cfg);
  if (d.pool <= 0) return 'CUDA out of memory while loading weights. Raise --gpu-memory-utilization or quantise.';
  if (cfg.maxTok < cfg.maxSeqs) return 'max-num-batched-tokens (' + cfg.maxTok + ') must be >= max-num-seqs (' + cfg.maxSeqs + ').';
  if (cfg.maxSeqs * d.state > d.pool * 0.9)
    return 'Not enough memory for the linear-attention state of ' + cfg.maxSeqs + ' sequences' + (cfg.mtp ? ' (MTP triples it)' : '') + '. Lower --max-num-seqs, or free memory (fp8 weights, higher utilisation).';
  if (d.state + cfg.maxLen * d.kvTok > d.pool)
    return 'One max-model-len request would not fit in KV cache. Lower --max-model-len.';
  return null;
}

// Restart time (game seconds, scaled down about 5x from a real boot so it fits a short round).
function bootPlan(cfg) {
  const plan = [
    ['Starting container', 2000],
    [cfg.hfCache === false ? 'Downloading weights' : 'Loading weights from cache', cfg.hfCache === false ? 23000 : 3000],
    [cfg.compileCache ? 'torch.compile (cache hit)' : 'torch.compile (from scratch)', cfg.compileCache ? 2000 : 10000],
  ];
  if (cfg.graphs !== false) plan.push(['Capturing CUDA graphs', 5000]);
  plan.push(['Setting up KV cache', 1000]);
  return plan;
}
function bootMs(cfg) { return bootPlan(cfg).reduce((a, b) => a + b[1], 0); }

function genArrivals(level, seed) {
  const rnd = mulberry32(seed);
  const out = [];
  let t = 0, id = 0;
  const pick = (a, b) => Math.round(a + rnd() * (b - a));
  while (true) {
    const rate = typeof level.rate === 'function' ? level.rate(t) : level.rate;
    t += (-Math.log(1 - rnd()) / rate) * 1000;
    if (t >= level.duration) break;
    const mixArr = typeof level.mix === 'function' ? level.mix(t) : level.mix;
    let mix = mixArr[0];
    const u = rnd(); let acc = 0;
    for (const m of mixArr) { acc += m.p; if (u <= acc) { mix = m; break; } }
    const prefixLen = mix.prefix || 0;
    const prompt = prefixLen + pick(mix.prompt[0], mix.prompt[1]);
    out.push({ id: id++, arr: t, prompt, out: pick(mix.out[0], mix.out[1]), prefixLen, big: !!mix.big, hue: Math.floor(rnd() * 6) });
  }
  return out;
}

class Sim {
  constructor(level, cfg, seed = 42) {
    this.level = level;
    this.arrivals = genArrivals(level, seed);
    this.ai = 0;
    this.now = 0;
    this.waiting = [];
    this.running = [];
    this.events = [];          // UI events {type, r, t}
    this.done = [];
    this.stats = { ttft: [], qwait: [], pref: [], itl: [], errors: 0, rejected: 0, lost: 0, truncated: 0, preempt: 0, tokens: 0, finished: 0, total: 0, steps: 0, bigSteps: 0 };
    this.series = [];          // per second {t, ttft, queue, running, kv, itl}
    this.win = { ttft: [], itl: [], tok: 0 };
    this.prefixCached = false; this.prefixUsers = 0; this.prefixTok = 0;
    this.downUntil = 0; this.broken = null;
    this.lastStepMs = 0;
    this.setConfig(cfg, false);
    this.nextSample = 1000;
  }

  setConfig(cfg, restart) {
    this.cfg = { ...cfg };
    this.d = derive(this.cfg);
    this.broken = validate(this.cfg);
    if (restart) {
      for (const r of [...this.running, ...this.waiting]) this.fail(r, 'lost');
      this.running = []; this.waiting = [];
      this.prefixCached = false; this.prefixUsers = 0; this.prefixTok = 0;
      const boot = bootMs(this.cfg);
      this.downStart = this.now; this.bootTotal = boot;
      this.downUntil = this.now + boot;
      this.stats.downMs = (this.stats.downMs || 0) + boot;
      this.events.push({ type: 'restart', t: this.now, boot });
    }
  }

  usedBytes() {
    let u = this.prefixTok * this.d.kvTok;
    for (const r of this.running) u += this.d.state + r.kv * this.d.kvTok;
    return u;
  }
  freeBytes() { return this.d.pool - this.usedBytes(); }

  fail(r, why) {
    this.stats.errors++; this.stats.total++;
    if (why === 'rejected') this.stats.rejected++; else this.stats.lost++;
    this.events.push({ type: why, r, t: this.now });
  }

  arrive(r) {
    if (this.now < this.downUntil || this.broken) { this.fail(r, 'lost'); return; }
    if (r.prompt >= this.cfg.maxLen) { this.fail(r, 'rejected'); return; }
    r.outEff = Math.min(r.out, this.cfg.maxLen - r.prompt);
    if (r.outEff < r.out) this.stats.truncated++;
    r.computed = 0; r.target = r.prompt; r.gen = 0; r.kv = 0; r.usesPrefix = false;
    r.admitT = null; r.firstT = null; r.lastTokT = null;
    this.waiting.push(r);
    this.events.push({ type: 'arrive', r, t: this.now });
  }

  evictPrefix() {
    if (this.prefixCached && this.prefixUsers === 0) { this.prefixCached = false; this.prefixTok = 0; return true; }
    return false;
  }

  preempt(victim) {
    const i = this.running.indexOf(victim);
    if (i >= 0) this.running.splice(i, 1);
    if (victim.usesPrefix) this.prefixUsers--;
    victim.kv = 0; victim.computed = 0; victim.usesPrefix = false;
    victim.target = victim.prompt + victim.gen;  // recompute prompt + generated tokens
    this.waiting.unshift(victim);
    victim.preempts = (victim.preempts || 0) + 1;
    this.stats.preempt++;
    this.events.push({ type: 'preempt', r: victim, t: this.now });
  }

  step() {
    const cfg = this.cfg, d = this.d;
    const preBefore = this.stats.preempt;
    let budget = cfg.maxTok;
    let admittedNow = 0;
    const sched = [];
    const specN = cfg.mtp ? 3 : 1;
    // 1. running requests first (decode + unfinished prefill chunks)
    for (let i = 0; i < this.running.length; i++) {
      const r = this.running[i];
      const pre = r.computed < r.target;
      let n = pre ? Math.min(r.target - r.computed, budget) : specN;
      if (n <= 0 || n > budget) continue;
      while (this.freeBytes() < n * d.kvTok) {
        if (this.evictPrefix()) continue;
        const victim = this.running[this.running.length - 1];
        this.preempt(victim);
        if (victim === r) { n = 0; break; }
      }
      if (n === 0) { i--; continue; }
      r.kv += n; budget -= n;
      sched.push({ r, n, pre });
    }
    // 2. admit waiting requests
    while (this.waiting.length && this.running.length < cfg.maxSeqs && budget > 0) {
      const r = this.waiting[0];
      let hit = 0;
      if (cfg.prefix && r.prefixLen && this.prefixCached && r.computed === 0) hit = r.prefixLen;
      const n = Math.min(r.target - hit, budget);
      const need = d.state + n * d.kvTok;
      if (this.freeBytes() < need) { if (this.evictPrefix()) continue; break; }
      this.waiting.shift();
      if (hit) { r.computed = hit; r.usesPrefix = true; this.prefixUsers++; this.events.push({ type: 'hit', r, t: this.now }); }
      if (r.admitT === null) r.admitT = this.now;
      this.running.push(r); admittedNow++;
      r.kv += n; budget -= n;
      sched.push({ r, n, pre: true });
    }
    if (!sched.length) return false;

    // 3. step time
    let nTok = 0, ctxRead = 0, decodeSeqs = 0, attn = 0;
    for (const s of sched) {
      nTok += s.n;
      if (s.pre) attn += s.n * (s.r.computed + s.n / 2) * MODEL.attnCoef;
      else { decodeSeqs++; ctxRead += s.r.kv + (s.r.usesPrefix ? s.r.prefixLen : 0); }
    }
    const memMs = (d.weights * (cfg.mtp ? 1.12 : 1) + ctxRead * d.kvTok + decodeSeqs * MODEL.statePerSeq * (cfg.mtp ? 1.6 : 1)) / HW.bw * 1000;
    const compMs = nTok * MODEL.flopsPerTok / d.eff * 1000 + attn;
    const ovh = cfg.graphs ? 3 : 3 + 9 + 0.06 * sched.length;
    const dt = ovh + Math.max(memMs, compMs);
    this.now += dt; this.lastStepMs = dt; this.stats.steps++;
    if (dt > 250) this.stats.bigSteps++;
    const preTok = nTok - decodeSeqs * specN;
    if (dt > 200 && preTok > 1000) {
      this.stats.stalls = (this.stats.stalls || 0) + 1;
      this.events.push({ type: 'stall', t: this.now, dt, preTok, decoders: decodeSeqs, big: sched.filter((x) => x.pre).map((x) => x.r) });
    }
    this.lastStep = { nTok, decodeSeqs, prefillTok: nTok - decodeSeqs * specN, memMs, compMs, dt, t0: this.now - dt, n: this.stats.steps,
      work: sched.map((x) => ({ id: x.r.id, n: x.n, pre: x.pre })), admitted: 0, finished: 0, firsts: 0, preempted: this.stats.preempt - preBefore };

    this.lastStep.admitted = admittedNow;
    // 4. results
    for (const s of sched) {
      const r = s.r;
      if (s.pre) {
        r.computed += s.n;
        if (cfg.prefix && r.prefixLen && !this.prefixCached && !r.usesPrefix && r.computed >= r.prefixLen) {
          this.prefixCached = true; this.prefixTok = r.prefixLen; r.kv -= r.prefixLen; r.usesPrefix = true; this.prefixUsers++;
        }
        if (r.computed >= r.target) {
          if (r.firstT === null) {
            r.firstT = this.now;
            const ttft = r.firstT - r.arr;
            this.stats.ttft.push(ttft); this.stats.qwait.push(r.admitT - r.arr); this.stats.pref.push(r.firstT - r.admitT);
            this.win.ttft.push(ttft);
            this.events.push({ type: 'first', r, t: this.now, ttft }); this.lastStep.firsts++;
          }
          r.gen += 1; r.lastTokT = this.now; this.stats.tokens++; this.win.tok++;
        }
      } else {
        let k = 1;
        if (cfg.mtp) { if (Math.random() < 0.72) { k++; if (Math.random() < 0.6) k++; } }
        const per = (this.now - r.lastTokT) / k;
        for (let j = 0; j < k; j++) { this.stats.itl.push(per); this.win.itl.push(per); }
        r.gen += k; r.lastTokT = this.now; this.stats.tokens += k; this.win.tok += k;
      }
      if (r.gen >= r.outEff && r.computed >= r.target) {
        const i = this.running.indexOf(r);
        if (i >= 0) this.running.splice(i, 1);
        if (r.usesPrefix) this.prefixUsers--;
        r.kv = 0;
        this.stats.finished++; this.stats.total++;
        this.events.push({ type: 'done', r, t: this.now }); this.lastStep.finished++;
      }
    }
    return true;
  }

  sample() {
    while (this.now >= this.nextSample) {
      const w = this.win;
      this.series.push({
        t: this.nextSample,
        ttft: w.ttft.length ? avg(w.ttft) : null,
        itl: w.itl.length ? pct(w.itl, 95) : null,
        queue: this.waiting.length, running: this.running.length,
        kv: Math.max(0, Math.min(1, this.usedBytes() / this.d.pool)), tok: w.tok,
      });
      this.win = { ttft: [], itl: [], tok: 0 };
      this.nextSample += 1000;
    }
  }

  // ---- history for stepping backwards ----
  snap() {
    const st = this.stats;
    const reqs = [...this.waiting, ...this.running].map((r) => [r, { computed: r.computed, target: r.target, gen: r.gen, kv: r.kv, usesPrefix: r.usesPrefix, admitT: r.admitT, firstT: r.firstT, lastTokT: r.lastTokT, preempts: r.preempts, outEff: r.outEff }]);
    return {
      now: this.now, ai: this.ai, waiting: [...this.waiting], running: [...this.running], reqs,
      prefixCached: this.prefixCached, prefixUsers: this.prefixUsers, prefixTok: this.prefixTok,
      downUntil: this.downUntil, downStart: this.downStart, bootTotal: this.bootTotal, broken: this.broken, forced: this.forced,
      cfg: this.cfg, d: this.d, nextSample: this.nextSample, seriesLen: this.series.length, lastStep: this.lastStep, lastStepMs: this.lastStepMs,
      win: { ttft: [...this.win.ttft], itl: [...this.win.itl], tok: this.win.tok },
      scal: { errors: st.errors, rejected: st.rejected, lost: st.lost, truncated: st.truncated, preempt: st.preempt, tokens: st.tokens, finished: st.finished, total: st.total, steps: st.steps, bigSteps: st.bigSteps, stalls: st.stalls, downMs: st.downMs },
      lens: { ttft: st.ttft.length, qwait: st.qwait.length, pref: st.pref.length, itl: st.itl.length },
    };
  }
  restore(sn) {
    for (const [r, f] of sn.reqs) Object.assign(r, f);
    for (const k of ['now', 'ai', 'prefixCached', 'prefixUsers', 'prefixTok', 'downUntil', 'downStart', 'bootTotal', 'broken', 'forced', 'cfg', 'd', 'nextSample', 'lastStep', 'lastStepMs']) this[k] = sn[k];
    this.waiting = [...sn.waiting]; this.running = [...sn.running];
    this.series.length = sn.seriesLen;
    this.win = { ttft: [...sn.win.ttft], itl: [...sn.win.itl], tok: sn.win.tok };
    Object.assign(this.stats, sn.scal);
    for (const k in sn.lens) this.stats[k].length = sn.lens[k];
    this.events.length = 0;
    this.finished = false;
  }
  // One loop iteration. Returns true if a GPU step ran.
  _once(T) {
    const fr = this.level.forceRestart;
    if (fr && !this.forced && this.now >= fr.at) {
      if (this.history) this.history.push(this.snap());
      this.forced = true;
      this.setConfig({ ...this.cfg, ...fr.change }, true);
      this.events.push({ type: 'forced', t: this.now });
    }
    while (this.ai < this.arrivals.length && this.arrivals[this.ai].arr <= this.now) this.arrive(this.arrivals[this.ai++]);
    const busy = this.now >= this.downUntil && !this.broken && (this.running.length || this.waiting.length);
    if (busy) {
      const sn = this.history ? this.snap() : null;
      if (this.step()) {
        if (sn) { this.history.push(sn); if (this.history.length > 250) this.history.shift(); }
        this.sample(); return true;
      }
    }
    const nextA = this.ai < this.arrivals.length ? this.arrivals[this.ai].arr : Infinity;
    let next = Math.min(nextA, T);
    if (this.now < this.downUntil) next = Math.min(next, this.downUntil);
    this.now = Math.max(this.now, next === this.now ? this.now + 1 : next);
    this.sample();
    return false;
  }
  // Run until exactly one GPU step has happened (skipping idle time). Returns false at the end of the level.
  stepOnce() {
    const end = this.level.duration;
    for (let g = 0; g < 100000; g++) {
      if (this.now >= end) { this.finish(); return false; }
      if (this._once(end)) return true;
    }
    return true;
  }
  stepBack() {
    if (!this.history || !this.history.length) return false;
    this.restore(this.history.pop());
    return true;
  }

  // Advance simulation to time T (ms). Returns false when the level is over.
  advance(T) {
    const end = this.level.duration;
    T = Math.min(T, end);
    let guard = 0;
    while (this.now < T && guard++ < 4000) this._once(T);
    if (this.now >= end) { this.finish(); return false; }
    return true;
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    // requests that never got a first token count as waiting until the end
    for (const r of [...this.waiting, ...this.running]) {
      if (r.firstT === null) { const w = this.now - r.arr; this.stats.ttft.push(w); this.stats.qwait.push(r.admitT === null ? w : r.admitT - r.arr); this.stats.pref.push(r.admitT === null ? 0 : this.now - r.admitT); }
    }
  }

  summary() {
    const s = this.stats;
    const served = s.ttft.length;
    const totalReq = served + s.errors;
    return {
      avgTTFT: served ? avg(s.ttft) : 0,
      p95TTFT: served ? pct(s.ttft, 95) : 0,
      avgQueue: served ? avg(s.qwait) : 0,
      avgPrefill: served ? avg(s.pref) : 0,
      p95ITL: s.itl.length ? pct(s.itl, 95) : 0,
      p99ITL: s.itl.length ? pct(s.itl, 99) : 0,
      avgITL: s.itl.length ? avg(s.itl) : 0,
      tput: s.tokens / (this.now / 1000),
      errRate: totalReq ? s.errors / totalReq : 0,
      errors: s.errors, rejected: s.rejected, lost: s.lost, preempt: s.preempt, truncated: s.truncated,
      requests: totalReq, bigSteps: s.bigSteps, steps: s.steps, stalls: s.stalls || 0, downtime: s.downMs || 0,
    };
  }
}

function avg(a) { let s = 0; for (const x of a) s += x; return s / a.length; }
function pct(a, p) { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor((p / 100) * b.length))]; }



