# Anime.js editor demo

A standalone Animated SVG demo of the Alphashri chart language, editable with the
[Anime.js editor](https://animejs.com/editor).

## What it shows

`index.html` + `animation.js` render a NIFTY 50 candlestick chart from real daily
candles (`nifty-data.js`, pulled from the Alphashri API) with:

- white up candles / deep steel-blue down candles (the app's unified chart ink)
- moving averages **MA20** (solid), **MA50** (dashed) and **MA200** (dotted)
- a price axis, IST date axis and a pulsing last-price marker

Every animation is registered with an `id` so the editor can list and edit it:
`grid lines`, `axis labels`, `legend labels`, `candles rise`, `ma 20 line`,
`ma 50 line`, `ma 200 line`, `last price pulse`.

## Run

```bash
npm install
npm run editor     # editor save server on http://localhost:7348
npx vite           # demo site on http://localhost:5173 (or --port 8082)
```

Open the demo site, and the editor attaches to the page. Edits made in the
editor are written straight back into `animation.js`.

## Using it in a project

1. `npx @animatorkit/editor` once per project (installs the editor, writes
   `editor.config.json` and an `editor` npm script).
2. Import the editor before the code that creates animations:
   ```js
   import "@animatorkit/editor";
   import { animate } from "animejs";
   ```
3. Give every animation an `id`:
   ```js
   animate(".candle", { id: "candles rise", scaleY: [0, 1], stagger(14) });
   ```
4. Start the save server (`npm run editor`) next to your dev server and open
   the page.

The same pattern is used in Alphashri's patterns grid
(`src/components/patterns/PatternMiniChart.tsx`): MA20/50/200 over the mini
candles, with a one-shot Anime.js entrance animation on the selected card
(skipped under `prefers-reduced-motion`).
