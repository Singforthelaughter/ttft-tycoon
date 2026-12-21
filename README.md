# TTFT Tycoon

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
