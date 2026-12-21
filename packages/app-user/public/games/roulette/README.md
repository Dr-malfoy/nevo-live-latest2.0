# Roulette Game (Mobile Casino UI)

A lightweight, framework-agnostic European Roulette game built with vanilla HTML5, CSS3, Canvas, and ES Modules—styled after the mobile arcade Roulette UI.

## Files

- `index.html` — Game layout + native `<dialog>` Rules & History modals
- `styles.css` — Mobile-first felt table, betting cards, chips, and wood dock styling
- `casino-bg.jpg` — Luxury casino hall background image
- `roulette-engine.js` — Reusable `RouletteGame` engine + `SoundFX` (Web Audio API, zero audio assets needed)
- `wheel-renderer.js` — High-DPI Canvas European Roulette wheel & physics-eased ball landing animation
- `app.js` — DOM bindings and `createRouletteApp(config)` entry point

## Run Locally

Because the project uses ES Modules (`type="module"`), serve the folder with any static server:

```sh
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser (or mobile DevTools view).

## How to Implement in Your Project

### 1. Drop-in Web / WebView (Android, iOS, Flutter)
Host these files or bundle them in your app assets, set `window.ROULETTE_MANUAL_INIT = true;` before loading `app.js`, and pass your backend/app hooks:

```html
<script>
  window.ROULETTE_MANUAL_INIT = true;
</script>
<script type="module">
  import { createRouletteApp } from './app.js';

  const game = createRouletteApp({
    initialBalance: 50000,
    bettingSeconds: 12,
    simulateTableBets: false, // disable simulated bots if using real players

    // Optional: send user's bet to your backend
    onBetPlace({ roundId, zoneId, amount, balance }) {
      console.log('Bet placed:', { roundId, zoneId, amount, balance });
    },

    // Optional: get authoritative winning number (0-36) from your server
    async onSpinRequest({ roundId, bets }) {
      const res = await fetch('/api/roulette/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundId, bets })
      });
      return res.json(); // must return { winningNumber: 0..36 }
    },

    // Optional: handle final payout / sync wallet
    onRoundResult(result) {
      console.log('Round finished:', result);
    },

    // Optional: handle Back button click
    onExit(snapshot) {
      window.history.back();
    }
  });
</script>
```

### 2. Engine-Only Usage (React / Vue / Custom UI)
Import `RouletteGame` directly from `roulette-engine.js` and subscribe to `onStateChange(state)`.
