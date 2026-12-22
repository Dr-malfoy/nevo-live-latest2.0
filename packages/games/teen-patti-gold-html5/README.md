# Teen Patti Gold — 3-Chair HTML5 Game

A standalone, zero-dependency HTML5/CSS3/ES6+ implementation of the **Teen Patti Gold (Red / Blue / Green 3-Chair, 2.9x)** prediction & betting game.

## Project Structure

- `index.html` — Semantic game stage, SVG velvet thrones, 3 betting zones, chip dock, and native `<dialog>` modals (Rules, History, Stats, Settings, Leave Confirmation).
- `css/style.css` — Royal palace backdrop, golden-mandala 3D flip cards, chamfered lattice betting boxes, glowing chips, and mobile-first responsive `100dvh` portrait viewport.
- `js/teenPattiEngine.js` — Standard 52-card shuffle and Teen Patti 3-card evaluator (`Trail > Pure Seq > Sequence > Color > Pair > High Card`).
- `js/sound.js` — Zero-asset Web Audio API sound effects (chips, card flips, countdown tick, win fanfare).
- `js/game.js` — Core `TeenPattiGame` loop, crowd bet simulation, and backend integration hooks.

## Quick Run

Serve the folder over any local static server (required for ES modules `<script type="module">`):

```bash
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

## Integrating Into Your Own App / Backend

Define `window.TeenPattiConfig` **before** loading `js/game.js` in `index.html`:

```html
<script>
  window.TeenPattiConfig = {
    initialBalance: 50000,
    betDurationSec: 15,
    multiplier: 2.9,
    seatCaps: { red: 2300, blue: 2300, green: 3000 },
    simulateBots: false, // Turn off demo bots in production

    // 1. Validate & deduct bet on your server
    onPlaceBet: async (seat, amount, snapshot) => {
      const res = await fetch("/api/teenpatti/bet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roundId: snapshot.roundId, seat, amount }),
      });
      return res.ok;
    },

    // 2. Return authoritative cards & winner from your server
    onResolveRound: async (roundId) => {
      const res = await fetch(`/api/teenpatti/result?roundId=${roundId}`);
      return await res.json();
      // Expected format:
      // {
      //   winner: "blue",
      //   seats: {
      //     red:   { cards: [{ rank: 14, label: "A", suit: "spades", symbol: "♠", isRed: false }, ...] },
      //     blue:  { cards: [...] },
      //     green: { cards: [...] }
      //   }
      // }
    },

    // 3. Handle the top-left Leave Table button
    onExit: () => {
      window.location.href = "/lobby";
    },
  };
</script>
<script type="module" src="js/game.js"></script>
```

You can also control the running instance anytime via `window.TeenPattiInstance.setBalance(amount)` or `window.TeenPattiInstance.setPing(ms)`.
