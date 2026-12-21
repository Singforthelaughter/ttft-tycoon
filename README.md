# TTFT Tycoon

A pixel-art browser game that teaches how an LLM inference server (modelled on vLLM running on an NVIDIA L4 GPU) behaves, by letting you run one.

## What the game is about

You run an AI server. People walk up as little pixel characters, each carrying a prompt, and queue outside a GPU "building". Each one gets a room, the GPU reads their prompt (**prefill**, shown in blue), the first word of the answer flashes white (**first token**), then the reply is written one token at a time (**decode**, shown in green) and they leave.

Your score is **TTFT** (time to first token): how long people wait before their answer starts. An on-screen bar splits TTFT into time spent waiting in line (orange) and time spent reading the prompt (blue). Other live stats are queue length, p95 ITL (inter-token latency) and KV cache usage, and a VRAM tank shows model weights versus KV cache.

Each lesson gives you one real vLLM server setting. You play a round, change the knob, play again and compare. A robot guide, Tok, explains what is happening as it happens.

**Lessons**
0. Meet the Server
1. Max Sequences (`--max-num-seqs`)
2. Weight Precision (BF16 vs. quantised weights)
3. Max Model Length
4. Batched Tokens
5. Prefix Caching
6. KV Cache Precision
7. Restart Cost

**Challenges**: The Contract Client, The Gauntlet, The Shapeshifter. These are star-rated and you have to tune several settings at once to hit the targets.

## Screenshots

![Intro](screenshots/01-intro.png)
![Level menu](screenshots/02-menu.png)
![Lesson 0: a request moving through the GPU](screenshots/03-gameplay.png)
![Lesson 1: too few rooms, so the queue backs up](screenshots/04-queue-backs-up.png)
![Run results with goals](screenshots/05-run-results.png)

## Run locally

Open `index.html` in a browser. There is no build step, no bundler and no dependencies. The scripts are classic `<script>` tags (not ES modules), so it also works straight from `file://`.

## Project layout

```
index.html        HTML markup only (screens, overlays, HUD). Loads the CSS and scripts below.
css/style.css     All styles.
js/               Game code. Loaded in numeric order; each file is a plain script.
screenshots/      Images used in this README.
```

| File | What it does |
|---|---|
| `js/01-engine.js` | Pure simulation of the server. No DOM. `HW` (GPU specs), `MODEL`, `Sim` (scheduler, prefill, decode, KV cache), `bootPlan`, `genArrivals` (seeded RNG via `mulberry32`), `validate`. |
| `js/02-levels.js` | Data only. `DEFAULT_CFG`, `KNOB_ORDER`, `LEVELS` (8 lessons, 3 challenges, with goals, tips, recap text). |
| `js/03-state.js` | Shared state: `store` (localStorage), `progress`, `KNOBS`, `METRICS`, the `$` DOM helper, `visibleKnobs`, `canEdit`, and the live `level`, `cfgLive`, `sim`. |
| `js/04-settings.js` | Knob panel and the `vllm serve` command preview (`renderKnobs`, `buildCmd`). |
| `js/05-flow.js` | Intro slides, level menu, START handler, `startLevel`, `newRun`, pause. |
| `js/06-step.js` | Step mode: step forward and back, inspect a step. Also the pause/speed buttons and keyboard shortcuts. |
| `js/07-results.js` | End of run: goals, stars, A/B compare, `insights`. |
| `js/08-advisor.js` | Hints that suggest which knob to change. |
| `js/09-audio.js` | WebAudio sound effects. |
| `js/10-world.js` | Canvas renderer: people sprites, GPU building, rooms, VRAM tank. |
| `js/11-tok.js` | Tok, the robot guide. |
| `js/12-hud.js` | Live stats bar (Avg TTFT, queue, p95 ITL, KV cache). |
| `js/13-loop.js` | Main `requestAnimationFrame` loop. Loaded last. |

### Notes for contributors and agents
- **Load order matters.** Scripts share one global scope, and top-level code runs as each file loads. A file may use only symbols from files with a lower number, or inside functions called later. Add new files to the `<script>` list in `index.html` in the right place.
- **Where to change things:**
  - Simulation or physics: `01-engine.js`.
  - A lesson, challenge or goal: `02-levels.js`.
  - A new knob: add to `DEFAULT_CFG` (value must be one of `KNOBS[k].vals` for list knobs) and to `KNOB_ORDER` at the slot of the lesson that teaches it (or `RESTART_KNOBS` for restart-type knobs) in `02-levels.js`; add to `KNOBS` in `03-state.js`; use `cfg.<key>` in `01-engine.js`; emit its flag in `buildCmd` in `04-settings.js` (it is hand-written per flag, so a new knob is otherwise missing from the vllm command preview); add a lesson in `LEVELS` with `knob:'<key>'`. `renderKnobs` draws the control automatically. Optional: an insights line in `07-results.js` and a hint in `08-advisor.js`.
  - Visuals: `10-world.js` for the canvas, `css/style.css` for the page.
- The engine has no DOM access, so it can be tested on its own in Node. The simulation is deterministic for a given seed.
- Progress is stored in `localStorage` under the game's keys (see `store` in `03-state.js`).

## Deploy on Vercel

Option A, dashboard:
1. Push this folder to a GitHub repo.
2. Vercel > Add New > Project > import the repo.
3. Framework Preset: Other. Leave Build Command and Output Directory empty.
4. Deploy.

Option B, CLI:
```
npm i -g vercel
cd ttft-tycoon
vercel        # preview
vercel --prod # production
```

## Notes
- Fonts load from Google Fonts (Press Start 2P, VT323). Offline, it falls back to a system font.
- Progress is saved in the browser's localStorage, per domain. Scores from the claude.ai version won't carry over.

## License

[MIT](LICENSE)
