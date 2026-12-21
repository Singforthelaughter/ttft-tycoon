// Level data: default config, knob lists, 8 lessons and 3 challenges, goals and recap text.
// ===== Levels: lessons then challenges =====
const DEFAULT_CFG = { wq: 'bf16', kvd: 'auto', util: 0.90, maxSeqs: 16, maxTok: 2048, maxLen: 4096, prefix: false, graphs: true, mtp: false, hfCache: true, compileCache: false };
const KNOB_ORDER = ['maxSeqs', 'wq', 'maxLen', 'maxTok', 'prefix', 'kvd'];
const RESTART_KNOBS = ['hfCache', 'compileCache', 'graphs'];

const LEVELS = [
  {
    id: 't0', kind: 'lesson', name: 'Meet the Server', knob: null, duration: 30000, rate: 1.2, startCfg: { maxTok: 1024 },
    mix: [{ p: 1, prompt: [200, 600], out: [80, 160] }],
    intro: 'Just watch this first round. Tok will point things out as they happen.',
    tips: [
      [1500, 'Each little person is a <b>request</b>. The paper they carry is their <b>prompt</b>.'],
      [6000, 'They walk into the GPU building and each one gets a room.'],
      [11000, 'A room <b>fills up blue</b> while the GPU reads the prompt. That\u2019s <b>prefill</b>. (Slowed down so you can see it.)'],
      [16000, 'The <b>white flash</b> is the first word of the answer. The wait until that moment is <b>TTFT</b>.'],
      [21000, 'Green means the answer is being written, one token at a time. That\u2019s <b>decode</b>. Then they leave.'],
      [26000, 'The bar under the screen splits TTFT into waiting in line (orange) and reading the prompt (blue).'],
    ],
    recap: [
      '<b>TTFT</b> (time to first token) is how long someone waits before the reply starts. It’s waiting in line + reading the prompt.',
      '<b>ITL</b> (inter-token latency) is the gap between words once the reply is streaming. Small gaps feel fast, big gaps feel laggy.',
      'Reading the prompt (<b>prefill</b>) is limited by how fast the GPU can do maths. Writing the reply (<b>decode</b>) is limited by how fast it can read its memory, because every step that writes the next token has to read through all of the model’s weights again.',
      'The <b>VRAM tank</b> on the right is the GPU’s memory. The grey part is the model itself. The blue part is the <b>KV cache</b>: the GPU’s notes on every conversation in progress, so it doesn’t have to re-read them.',
    ],
  },
  {
    id: 't1', kind: 'lesson', name: 'Max Sequences', knob: 'maxSeqs', duration: 30000, rate: 7,
    mix: [{ p: 1, prompt: [300, 800], out: [150, 300] }],
    startCfg: { maxSeqs: 16, maxTok: 1024 },
    intro: 'It’s the lunch rush: 7 new requests every second. But the building only has <b>16 rooms</b>, because <code>--max-num-seqs</code> is set to 16. That means only 16 requests can be worked on at the same time. Press START.',
    watch: 'Every room is full, and the line outside keeps getting longer. Look at the TTFT bar: it’s almost all orange. People aren’t waiting because the GPU is slow. They’re waiting because there’s nowhere to sit.',
    change: 'Give the building more rooms. Raise <b>Max sequences</b> to 96 or more, then press START.',
    explain: 'With more rooms, people stop piling up outside, so the waiting part of TTFT mostly goes away. There’s a catch though. The GPU now works on more requests in every step, so each step takes a little longer, and ITL goes up a bit. You’re trading a slightly slower stream for everyone in exchange for nobody stuck in line.',
    goals: [{ k: 'avgTTFT', lt: 600, label: 'Avg TTFT under 600 ms' }],
    affects: ['avgTTFT', 'avgQueue', 'p95ITL', 'tput'], dir: 'up',
  },
  {
    id: 't2', kind: 'lesson', name: 'Weight Precision', knob: 'wq', duration: 30000, rate: 7,
    mix: [{ p: 1, prompt: [300, 800], out: [150, 300] }],
    startCfg: { maxSeqs: 128, maxTok: 1024 },
    intro: 'Same crowd, and now there are enough rooms. The model’s weights are stored as <b>BF16</b>, which is 2 bytes per number, about 8 GB in total. Press START.',
    watch: 'Hardly anyone is waiting now, so TTFT is mostly prompt-reading time. Reading a prompt is heavy maths, and BF16 maths is the slower option on an L4.',
    change: 'Switch <b>Weights</b> to <b>FP8</b> (<code>--quantization fp8</code>), then press START.',
    explain: 'FP8 stores each number in 1 byte instead of 2. That helps in three ways. The L4 has special hardware that does FP8 maths about twice as fast, so prompts get read quicker and TTFT drops. Every reply step has to read through all the weights, and now there are half as many bytes to read, so ITL drops too. And you free up about 3.4 GB of memory for the KV cache. The downside is a tiny loss in answer quality, which at 8-bit is usually too small to notice.',
    goals: [{ k: 'avgTTFT', lt: 120, label: 'Avg TTFT under 120 ms' }],
    affects: ['avgTTFT', 'avgPrefill', 'p95ITL', 'tput'],
  },
  {
    id: 't3', kind: 'lesson', name: 'Max Model Length', knob: 'maxLen', duration: 30000, rate: 3,
    mix: [{ p: 0.8, prompt: [500, 1500], out: [150, 300] }, { p: 0.2, prompt: [5000, 7000], out: [150, 300], big: true }],
    startCfg: { maxSeqs: 64, wq: 'fp8', maxTok: 1024 },
    intro: 'Some customers are pasting in whole contracts, 5,000 to 7,000 tokens long (the long papers with a red tip). The server only accepts up to 4,096 tokens per request (<code>--max-model-len 4096</code>). Press START.',
    watch: 'The people with long papers get turned away before they even reach the door. Each one counts as an error.',
    change: 'Raise <b>Max model length</b> so the longest prompt plus its reply fits. 8192 is enough. Then press START.',
    explain: 'Max model length is the most tokens one request can have, counting both the prompt and the reply. Anything longer gets rejected. Raising it doesn’t use up memory by itself, because vLLM only grabs memory as tokens actually arrive. But once you let long requests in, they take longer to read and use a lot of KV cache, so average TTFT goes up. A good rule: set it to your longest real prompt plus the longest reply, with a bit of spare room. Don’t just set it to the biggest number the model supports.',
    goals: [{ k: 'errRate', lt: 0.02, label: 'Errors under 2%', fmt: 'pct' }],
    affects: ['errRate', 'avgTTFT', 'avgPrefill', 'p95ITL'], dir: 'up',
  },
  {
    id: 't4', kind: 'lesson', name: 'Batched Tokens', knob: 'maxTok', duration: 40000, rate: 2,
    mix: [{ p: 0.75, prompt: [200, 600], out: [300, 600] }, { p: 0.25, prompt: [6000, 7800], out: [200, 400], big: true }],
    startCfg: { maxSeqs: 64, wq: 'fp8', maxLen: 8192, maxTok: 8192 },
    intro: 'A mix of short chats and long documents. With <code>--max-num-batched-tokens 8192</code>, the GPU is allowed to read a whole 7,000-token document in a single step. Press START.',
    watch: 'Watch for the red STALL banner. When a long document arrives, the GPU spends one long step reading all of it. While that happens, everyone else who’s in the middle of a reply just sits there (dark rooms with hourglasses) and gets nothing.',
    change: 'Lower <b>Batched tokens</b> so long prompts get read in smaller pieces, spread over several steps. Don’t go too low though, or long prompts take forever to read. Then press START.',
    explain: 'This setting is how many tokens the GPU handles in one step. People already writing a reply get their next token first, and whatever’s left over goes to reading new prompts. A big limit means a long prompt gets read in one go. Good for that person’s TTFT, but everyone else freezes while it happens. A small limit cuts the prompt into pieces, so other people keep getting tokens in between, and nobody freezes. Go too small and the long prompt takes so many steps that TTFT climbs. You’re looking for the middle ground.',
    goals: [{ k: 'p99ITL', lt: 200, label: 'Worst stall under 200 ms' }, { k: 'avgTTFT', lt: 250, label: 'Avg TTFT under 250 ms' }],
    affects: ['p99ITL', 'stalls', 'avgTTFT', 'avgPrefill'], dir: 'down',
  },
  {
    id: 't5', kind: 'lesson', name: 'Prefix Caching', knob: 'prefix', duration: 30000, rate: 6,
    mix: [{ p: 1, prefix: 3000, prompt: [100, 400], out: [100, 200] }],
    startCfg: { maxSeqs: 64, wq: 'fp8', maxLen: 8192, maxTok: 1024 },
    intro: 'A customer support bot. Every single prompt starts with the <b>same 3,000-token set of instructions</b> (the gold part of the paper), followed by a short question from the customer. Press START.',
    watch: 'The GPU reads those same 3,000 tokens again for every person, as if it had never seen them. It can’t keep up, and the line grows.',
    change: 'Turn <b>Prefix caching</b> ON (<code>--enable-prefix-caching</code>), then press START.',
    explain: 'With prefix caching on, the GPU reads the shared instructions once and keeps its notes on them. Everyone after that only needs their own short question read. That’s a huge cut in work, so the line disappears and TTFT drops a lot. It only helps when prompts start with exactly the same text.',
    goals: [{ k: 'avgTTFT', lt: 150, label: 'Avg TTFT under 150 ms' }],
    affects: ['avgTTFT', 'avgQueue', 'avgPrefill', 'tput'],
  },
  {
    id: 't6', kind: 'lesson', name: 'KV Cache Precision', knob: 'kvd', duration: 45000, rate: 1.2,
    mix: [{ p: 1, prompt: [6000, 10000], out: [600, 1200] }],
    startCfg: { maxSeqs: 64, wq: 'fp8', maxLen: 16384, maxTok: 1024 },
    intro: 'Long documents, long answers. Each request needs the GPU to keep notes on around 10,000 tokens, and it holds onto them for a while. Press START and keep an eye on the VRAM tank.',
    watch: 'The tank fills up and turns red. When there’s no room left for the next token, vLLM <b>preempts</b> someone: it kicks them out of their room (it turns orange), throws away their notes and sends them back to the line. Later they have to start over from scratch, which wastes time.',
    change: 'Switch <b>KV cache dtype</b> to <b>FP8</b> (<code>--kv-cache-dtype fp8</code>), then press START.',
    explain: 'FP8 stores the GPU’s notes on each token in half the space, so about twice as many tokens fit in the same memory. Nobody gets kicked out, nothing gets redone, and TTFT drops. This doesn’t make the maths any faster. It only helps when memory is what’s running out. Other ways to free up memory are FP8 weights, fewer max sequences or a lower max model length.',
    goals: [{ k: 'preempt', lt: 3, label: 'Fewer than 3 people kicked out (preemptions)', fmt: 'int' }, { k: 'avgTTFT', lt: 1500, label: 'Avg TTFT under 1.5 s' }],
    affects: ['preempt', 'avgTTFT', 'avgQueue', 'tput'],
  },
  {
    id: 't7', kind: 'lesson', name: 'Restart Cost', knob: 'compileCache', knobs: RESTART_KNOBS, duration: 90000, rate: 2,
    mix: [{ p: 1, prompt: [300, 1200], out: [100, 250] }],
    startCfg: { maxSeqs: 128, maxLen: 8192, maxTok: 1024 },
    forceRestart: { at: 15000, change: { wq: 'fp8' } },
    intro: 'Picture a live load test where you\u2019re only allowed 25% errors. Every request that shows up while your server is restarting fails, and so does every request that was halfway through its reply.<br><br>In this lesson you’ll switch the weights to FP8 partway through, which means a restart. Watch how long the server is down and what it costs. Press START.',
    watch: 'At 15 seconds the server restarts. Read the boot steps on the building: starting the container, loading weights, <b>torch.compile</b>, capturing CUDA graphs. Everyone who shows up during that time gets turned away.',
    change: 'Make the restart shorter. Turn on the <b>Compile cache</b>: in Docker Compose, that means mounting <code>~/.cache/vllm</code> so vLLM can reuse its compiled code instead of compiling again. You can also try the other options. Then press START.',
    explain: 'A restart has a few steps, and each one has its own fix. <b>Loading weights</b> is quick when they’re already on disk (mount <code>~/.cache/huggingface</code>), and painfully slow if they have to download again. <b>torch.compile</b> takes the longest the first time. Mount <code>~/.cache/vllm</code> and later restarts reuse that work, as long as you’ve already booted that config once, which is a good reason to test your configs before the round. <b>Capturing CUDA graphs</b> also takes a few seconds. <code>--enforce-eager</code> skips it, but then every decode step is slower for the rest of the round, so that trade is often not worth it. Best of all, make changes before traffic starts or during a quiet period, when a restart costs you nothing.',
    goals: [{ k: 'errRate', lt: 0.25, label: 'Errors under 25%', fmt: 'pct' }],
    affects: ['errRate', 'downtime', 'avgTTFT', 'p95ITL'],
  },
  {
    id: 'c1', kind: 'challenge', name: 'The Contract Client', duration: 60000, rate: 3,
    mix: [{ p: 0.85, prompt: [500, 1500], out: [150, 300] }, { p: 0.15, prompt: [5000, 7000], out: [150, 300], big: true }],
    brief: 'All six P1 settings are unlocked. Serve everyone, including the people with 6,000-token contracts, without errors and without freezing everyone else’s replies.',
    goals: [
      { k: 'errRate', lt: 0.02, label: 'Errors under 2%', fmt: 'pct' },
      { k: 'p99ITL', lt: 120, label: 'Worst stall under 120 ms' },
      { k: 'avgTTFT', lt: 600, label: 'Avg TTFT under 600 ms' },
    ],
    stars: [600, 300, 210],
  },
  {
    id: 'c2', kind: 'challenge', name: 'The Gauntlet', duration: 90000, gauntlet: true, restartKnobs: true,
    rate: (t) => 3 + 2 * Math.max(0, Math.sin((t / 90000) * Math.PI * 2.2)),
    mix: [{ p: 0.8, prompt: [150, 1500], out: [300, 1200] }, { p: 0.2, prompt: [2000, 4000], out: [300, 1200] }],
    brief: 'A practice load test. Replies are long because the model thinks out loud, traffic comes in waves, and you’re ranked on average TTFT. Change a setting after START and the server restarts, so plan your setup first. Stay under 25% errors.',
    goals: [
      { k: 'errRate', lt: 0.25, label: 'Errors under 25%', fmt: 'pct' },
      { k: 'avgTTFT', lt: 800, label: 'Avg TTFT under 800 ms' },
    ],
    stars: [800, 300, 200],
  },
  {
    id: 'c3', kind: 'challenge', name: 'The Shapeshifter', duration: 120000, restartKnobs: true,
    rate: (t) => (t < 40000 ? 5 : t < 80000 ? 2.2 : 3 + 6 * Math.min(1, (t - 80000) / 15000)),
    mix: (t) => t < 40000
      ? [{ p: 0.8, prefix: 2500, prompt: [100, 300], out: [150, 400] }, { p: 0.2, prompt: [200, 600], out: [300, 800] }]
      : t < 80000
        ? [{ p: 0.6, prompt: [5000, 9000], out: [300, 700], big: true }, { p: 0.4, prefix: 2500, prompt: [100, 300], out: [150, 400] }]
        : [{ p: 1, prompt: [150, 600], out: [300, 900] }],
    brief: 'The final boss. The traffic changes three times and you get one setup for all of it.<br><br><b>0 to 40 s, support desk:</b> 5 requests a second, most starting with the same 2,500-token instructions.<br><b>40 to 80 s, document dump:</b> 5,000 to 9,000-token documents that eat memory and can freeze everyone.<br><b>80 to 120 s, viral spike:</b> traffic ramps up to 9 short chats a second with long replies.<br><br>Every setting you\u2019ve learned matters here, and leaving out any one of them costs you badly. Restarting mid-round is allowed, but it hurts.',
    goals: [
      { k: 'errRate', lt: 0.05, label: 'Errors under 5%', fmt: 'pct' },
      { k: 'p99ITL', lt: 200, label: 'Worst freeze under 200 ms' },
      { k: 'avgTTFT', lt: 1500, label: 'Avg TTFT under 1.5 s' },
    ],
    stars: [1500, 600, 300],
  },
];

const PEERS = [
  { name: 'kv_whisperer', ttft: 176 }, { name: 'fp8_or_bust', ttft: 198 }, { name: 'prefill_pls', ttft: 240 },
  { name: 'queue_slayer', ttft: 410 }, { name: 'bf16_forever', ttft: 2900 }, { name: 'oom_again', ttft: 6400 },
];




