// Shared game state, DOM helpers, localStorage wrapper.
// ===================== state =====================
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('ttft2_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ttft2_' + k, JSON.stringify(v)); } catch (e) {} },
};
let progress = store.get('prog', {}), unlockAll = store.get('unlock', false), muted = store.get('mute', false);

const KNOBS = {
  maxSeqs: { name: 'Max sequences', flag: '--max-num-seqs', type: 'list', vals: [8, 16, 32, 48, 64, 96, 128, 160, 200, 256],
    help: 'How many requests the GPU works on at the same time (the rooms). When every room is taken, new people wait in line.', affects: 'waiting time, TTFT, ITL' },
  wq: { name: 'Weights', flag: '--quantization', type: 'seg', opts: [['bf16', 'BF16'], ['fp8', 'FP8']],
    help: 'How many bytes each number in the model uses. FP8 uses half as many: the maths runs faster on an L4, there is less to read each step, and more memory is left over.', affects: 'TTFT, ITL, free memory' },
  maxLen: { name: 'Max model length', flag: '--max-model-len', type: 'list', vals: [2048, 4096, 8192, 16384, 32768],
    help: 'The most tokens one request can have, prompt and reply together. Longer prompts are turned away.', affects: 'errors, memory per request' },
  maxTok: { name: 'Batched tokens', flag: '--max-num-batched-tokens', type: 'list', vals: [256, 512, 1024, 2048, 4096, 8192, 16384],
    help: 'How many tokens the GPU handles in one step. Big: long prompts get read in one go, but everyone else freezes meanwhile. Small: no freezing, but long prompts take more steps.', affects: 'TTFT vs freezes' },
  prefix: { name: 'Prefix caching', flag: '--enable-prefix-caching', type: 'seg', opts: [[false, 'OFF'], [true, 'ON']],
    help: 'If many prompts start with the same text, read it once and reuse the notes instead of reading it again every time.', affects: 'TTFT' },
  kvd: { name: 'KV cache dtype', flag: '--kv-cache-dtype', type: 'seg', opts: [['auto', 'AUTO'], ['fp8', 'FP8']],
    help: 'How much space the GPU’s notes on each token take. FP8 halves it, so about twice as many tokens fit and fewer people get kicked out.', affects: 'memory, preemptions' },
  hfCache: { name: 'Weights on disk', flag: 'mount ~/.cache/huggingface', type: 'seg', opts: [[true, 'CACHED'], [false, 'DOWNLOAD']],
    help: 'If the model files stay on the machine, a restart just loads them. If not, every restart downloads about 8 GB again.', affects: 'restart time' },
  compileCache: { name: 'Compile cache', flag: 'mount ~/.cache/vllm', type: 'seg', opts: [[false, 'OFF'], [true, 'ON']],
    help: 'vLLM compiles the model the first time it boots a config. Keep that folder between restarts and later boots skip most of the work.', affects: 'restart time' },
  graphs: { name: 'CUDA graphs', flag: '--enforce-eager turns them off', type: 'seg', opts: [[true, 'ON'], [false, 'OFF (eager)']],
    help: 'On: at boot, vLLM records its decode steps so it can replay them quickly later. Costs a few seconds at boot. Off (eager): faster boot, but every decode step is slower.', affects: 'restart time, ITL' },
};
const METRICS = {
  avgTTFT: ['Avg TTFT', 'ms'], avgQueue: ['  queue wait', 'ms'], avgPrefill: ['  prefill', 'ms'], p95ITL: ['p95 ITL', 'ms'],
  p99ITL: ['Worst freeze (p99 ITL)', 'ms'], stalls: ['Stalls (steps over 200 ms)', 'int'], downtime: ['Time server was down', 'sec'], tput: ['Throughput', 'tps', true], errRate: ['Errors', 'pct'], preempt: ['Kicked out (preemptions)', 'int'],
};

let level = null, li = 0, phase = 'idle';  // idle | A_ready | A_run | B_ready | B_run | C_ready | C_run | done
let cfgLive = { ...DEFAULT_CFG }, cfgDraft = { ...DEFAULT_CFG };
let sim = null, running = false, paused = false, speed = 2, simClock = 0, lastTs = 0;
let resA = null, cfgA = null, runStartCfg = null, tipI = 0;

const isLesson = () => level && level.kind === 'lesson';
const visibleKnobs = () => {
  if (!level) return [];
  if (level.kind === 'challenge') return level.restartKnobs ? [...KNOB_ORDER, ...RESTART_KNOBS] : KNOB_ORDER;
  if (level.knobs) return level.knobs;
  if (!level.knob) return [];
  return KNOB_ORDER.slice(0, KNOB_ORDER.indexOf(level.knob) + 1);
};
const canEdit = () => {
  if (!level) return false;
  if (level.kind === 'challenge') return phase !== 'done';
  return phase === 'B_ready';
};

