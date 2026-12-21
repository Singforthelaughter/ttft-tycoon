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

Open `index.html` in a browser. It's a single file with no build step.

Static, single-file web game. No build step.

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
