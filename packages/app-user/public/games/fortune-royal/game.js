(() => {
  "use strict";

  // =========================================================================
  // 1. GAME CONFIGURATION (Exact match to reference screenshots)
  // =========================================================================
  const PAYTABLE = {
    WILD:     { name: "WILD",     mult: 5,   weight: 1  },
    RUBY:     { name: "Ruby",     mult: 4,   weight: 3  },
    SAPPHIRE: { name: "Sapphire", mult: 3,   weight: 5  },
    EMERALD:  { name: "Emerald",  mult: 2.4, weight: 8  },
    A:        { name: "A",        mult: 2,   weight: 15 },
    K:        { name: "K",        mult: 1.6, weight: 20 },
    Q:        { name: "Q",        mult: 1,   weight: 24 },
    J:        { name: "J",        mult: 0.4, weight: 24 }
  };

  const MAIN_SYMBOL_KEYS = Object.keys(PAYTABLE);

  // 5 Fixed Paylines: [col0Row, col1Row, col2Row]
  const PAYLINES = [
    { id: 1, rows: [1, 1, 1], color: "#ffe600" }, // Middle
    { id: 2, rows: [0, 0, 0], color: "#ff4d4d" }, // Top
    { id: 3, rows: [2, 2, 2], color: "#4dff88" }, // Bottom
    { id: 4, rows: [0, 1, 2], color: "#38c6ff" }, // Diag TL->BR
    { id: 5, rows: [2, 1, 0], color: "#e066ff" }  // Diag BL->TR
  ];

  // Special Wheel (4th Reel) items & weights (total = 100, WHEEL = 0.05%)
  const SPECIAL_NORMAL = [
    { id: "M1",  mult: 1,  isWheel: false, weight: 72.95 },
    { id: "M2",  mult: 2,  isWheel: false, weight: 18 },
    { id: "M3",  mult: 3,  isWheel: false, weight: 6  },
    { id: "M5",  mult: 5,  isWheel: false, weight: 2  },
    { id: "M10", mult: 10, isWheel: false, weight: 0.7 },
    { id: "M15", mult: 15, isWheel: false, weight: 0.3 },
    { id: "WHEEL_NORMAL", mult: 0, isWheel: true, weight: 0.05 }
  ];

  // Extra Bet mode: 1x removed, higher multipliers, WHEEL = 0.05%
  const SPECIAL_EXTRA = [
    { id: "M2",  mult: 2,  isWheel: false, weight: 71.95 },
    { id: "M3",  mult: 3,  isWheel: false, weight: 18 },
    { id: "M5",  mult: 5,  isWheel: false, weight: 7  },
    { id: "M10", mult: 10, isWheel: false, weight: 2.2 },
    { id: "M15", mult: 15, isWheel: false, weight: 0.8 },
    { id: "WHEEL_SUPER", mult: 0, isWheel: true, weight: 0.05 }
  ];

  // Lucky Wheel 12 segments (matching images 1, 2 & 7)
  const WHEEL_SEGMENTS = [
    { mult: 1,    color: "#9b1de8", weight: 24 },
    { mult: 3,    color: "#226b2e", weight: 20 },
    { mult: 5,    color: "#6b4c32", weight: 16 },
    { mult: 8,    color: "#0b75d4", weight: 12 },
    { mult: 10,   color: "#6b4c32", weight: 9  },
    { mult: 15,   color: "#0b75d4", weight: 6  },
    { mult: 20,   color: "#9b1de8", weight: 5  },
    { mult: 30,   color: "#226b2e", weight: 3.5},
    { mult: 50,   color: "#9b1de8", weight: 2  },
    { mult: 100,  color: "#0b75d4", weight: 1.3},
    { mult: 200,  color: "#6b4c32", weight: 0.8},
    { mult: 1000, color: "#226b2e", weight: 0.4}
  ];

  const SUPER_WHEEL_MULTS = [1, 2, 3, 5, 10, 15];
  const BET_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const STORAGE_KEY = "fortune_royal_diamonds_v1";

  // =========================================================================
  // 2. STATE & DIAMOND CURRENCY APP BRIDGE
  // =========================================================================
  function getInitialDiamonds() {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = Number(params.get("diamonds"));
    if (!Number.isNaN(fromUrl) && fromUrl >= 0 && params.has("diamonds")) {
      return Math.floor(fromUrl);
    }
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    if (!Number.isNaN(saved) && saved >= 0 && localStorage.getItem(STORAGE_KEY) !== null) {
      return Math.floor(saved);
    }
    return 100000; // Default starting Diamonds
  }

  const state = {
    diamonds: getInitialDiamonds(),
    betIndex: 5, // 500 default
    extraBet: false,
    fastMode: false,
    autoSpin: false,
    spinning: false,
    wheelAngle: -Math.PI / 2 - (Math.PI * 2) / 12 * 4, // Starts with 5K/7.5K at top like screenshot
    grid: [
      ["J", "A", "RUBY"],
      ["Q", "RUBY", "J"],
      ["Q", "K", "A"]
    ],
    specialCol: ["M1", "M1", "M3"]
  };

  const listeners = { spin: [], win: [], back: [], balance: [] };

  function syncDiamondsToApp() {
    localStorage.setItem(STORAGE_KEY, String(state.diamonds));
    el.diamondBalance.textContent = formatNumber(state.diamonds);
    listeners.balance.forEach((fn) => fn(state.diamonds));
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "DIAMONDS_CHANGED", diamonds: state.diamonds }, "*");
    }
    if (window.Android && typeof window.Android.onDiamondsChanged === "function") {
      window.Android.onDiamondsChanged(state.diamonds);
    }
  }

  // Public Integration Bridge for User's App
  window.FortuneRoyalApp = {
    getDiamonds: () => state.diamonds,
    setDiamonds: (amount) => {
      const val = Math.max(0, Math.floor(Number(amount) || 0));
      state.diamonds = val;
      syncDiamondsToApp();
    },
    addDiamonds: (delta) => {
      state.diamonds = Math.max(0, state.diamonds + Math.floor(Number(delta) || 0));
      syncDiamondsToApp();
    },
    onSpin: (cb) => { if (typeof cb === "function") listeners.spin.push(cb); },
    onWin: (cb) => { if (typeof cb === "function") listeners.win.push(cb); },
    onBack: (cb) => { if (typeof cb === "function") listeners.back.push(cb); },
    onBalanceChange: (cb) => { if (typeof cb === "function") listeners.balance.push(cb); }
  };

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "SET_DIAMONDS" && typeof data.amount === "number") {
      window.FortuneRoyalApp.setDiamonds(data.amount);
    } else if (data.type === "ADD_DIAMONDS" && typeof data.amount === "number") {
      window.FortuneRoyalApp.addDiamonds(data.amount);
    }
  });

  // =========================================================================
  // 3. DOM REFERENCES
  // =========================================================================
  const el = {
    diamondBalance: document.getElementById("diamondBalance"),
    balanceDiamondIcon: document.getElementById("balanceDiamondIcon"),
    winDiamondIcon: document.getElementById("winDiamondIcon"),
    celebrationDiamondIcon: document.getElementById("celebrationDiamondIcon"),
    winAmount: document.getElementById("winAmount"),
    betValue: document.getElementById("betValue"),
    betExTag: document.getElementById("betExTag"),
    statusBar: document.getElementById("statusBar"),
    btnSpin: document.getElementById("btnSpin"),
    spinMainText: document.getElementById("spinMainText"),
    spinSubText: document.getElementById("spinSubText"),
    holdProgress: document.getElementById("holdProgress"),
    btnFast: document.getElementById("btnFast"),
    btnExtraBet: document.getElementById("btnExtraBet"),
    exBadgeIcon: document.getElementById("exBadgeIcon"),
    btnExInfo: document.getElementById("btnExInfo"),
    btnBetDown: document.getElementById("btnBetDown"),
    btnBetUp: document.getElementById("btnBetUp"),
    btnMenu: document.getElementById("btnMenu"),
    btnBack: document.getElementById("btnBack"),
    btnSound: document.getElementById("btnSound"),
    iconSoundOn: document.getElementById("iconSoundOn"),
    iconSoundOff: document.getElementById("iconSoundOff"),
    reelStrips: [
      document.getElementById("reelStrip0"),
      document.getElementById("reelStrip1"),
      document.getElementById("reelStrip2"),
      document.getElementById("reelStrip3")
    ],
    paylinesSvg: document.getElementById("paylinesSvg"),
    wheelCanvas: document.getElementById("luckyWheelCanvas"),
    wheelWrapper: document.getElementById("wheelWrapper"),
    wheelCenterMedallion: document.getElementById("wheelCenterMedallion"),
    superWheelBadge: document.getElementById("superWheelBadge"),
    superWheelMult: document.getElementById("superWheelMult"),
    winCelebration: document.getElementById("winCelebration"),
    celebrationTitle: document.getElementById("celebrationTitle"),
    celebrationSub: document.getElementById("celebrationSub"),
    celebrationAmount: document.getElementById("celebrationAmount"),
    infoDialog: document.getElementById("infoDialog"),
    paytableGrid: document.getElementById("paytableGrid"),
    wildInfoIcon: document.getElementById("wildInfoIcon"),
    wheelIconsRow: document.getElementById("wheelIconsRow"),
    exModalIcon: document.getElementById("exModalIcon")
  };

  // =========================================================================
  // 4. HELPERS
  // =========================================================================
  function formatNumber(n) {
    return Math.floor(n).toLocaleString("en-US");
  }

  function formatCompact(n) {
    if (n >= 1000000) return +(n / 1000000).toFixed(1) + "M";
    if (n >= 1000) return +(n / 1000).toFixed(1) + "K";
    return String(n);
  }

  function getNormalBet() {
    const customEl = document.getElementById("customBetInput");
    if (customEl) {
      const v = Math.floor(Number(customEl.value));
      if (Number.isFinite(v) && v >= 1) return v;
    }
    return BET_STEPS[state.betIndex];
  }

  function getTotalBet() {
    const base = getNormalBet();
    return state.extraBet ? Math.round(base * 1.5) : base;
  }

  function pickWeighted(items) {
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * total;
    for (const item of items) {
      r -= item.weight;
      if (r <= 0) return item;
    }
    return items[items.length - 1];
  }

  function pickMainSymbol() {
    const items = MAIN_SYMBOL_KEYS.map((k) => ({ key: k, weight: PAYTABLE[k].weight }));
    return pickWeighted(items).key;
  }

  function pickSpecialItem() {
    const pool = state.extraBet ? SPECIAL_EXTRA : SPECIAL_NORMAL;
    return pickWeighted(pool);
  }

  // =========================================================================
  // 5. RENDERING SYMBOLS, LUCKY WHEEL & MODAL CONTENT
  // =========================================================================
  function initStaticArt() {
    el.balanceDiamondIcon.innerHTML = SYMBOLS_SVG.DIAMOND;
    el.winDiamondIcon.innerHTML = SYMBOLS_SVG.DIAMOND;
    el.celebrationDiamondIcon.innerHTML = SYMBOLS_SVG.DIAMOND;
    el.exBadgeIcon.innerHTML = SYMBOLS_SVG.EX_BADGE;
    el.exModalIcon.innerHTML = SYMBOLS_SVG.EX_BADGE;
    el.wheelCenterMedallion.innerHTML = SYMBOLS_SVG.WILD;
    el.wildInfoIcon.innerHTML = SYMBOLS_SVG.WILD;
    el.wheelIconsRow.innerHTML = SYMBOLS_SVG.WHEEL_NORMAL + SYMBOLS_SVG.WHEEL_SUPER;

    // Populate Paytable Grid inside Info Dialog
    el.paytableGrid.innerHTML = MAIN_SYMBOL_KEYS.map((key) => `
      <div class="pt-card">
        <div class="pt-icon">${SYMBOLS_SVG[key]}</div>
        <div class="pt-val">×3 - ${PAYTABLE[key].mult}</div>
      </div>
    `).join("");
  }

  function renderAllReels() {
    for (let col = 0; col < 3; col++) {
      el.reelStrips[col].innerHTML = state.grid[col]
        .map((symKey, row) => `<div class="symbol-cell" data-col="${col}" data-row="${row}">${SYMBOLS_SVG[symKey]}</div>`)
        .join("");
    }
    el.reelStrips[3].innerHTML = state.specialCol
      .map((itemKey) => `<div class="special-cell">${SYMBOLS_SVG[itemKey]}</div>`)
      .join("");
  }

  function drawLuckyWheel() {
    const canvas = el.wheelCanvas;
    const ctx = canvas.getContext("2d");
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size / 2 - 6;
    const rimWidth = 22;
    const innerR = outerR - rimWidth;
    const segCount = WHEEL_SEGMENTS.length;
    const arc = (Math.PI * 2) / segCount;
    const normalBet = getNormalBet();

    ctx.clearRect(0, 0, size, size);

    // Draw Segments
    for (let i = 0; i < segCount; i++) {
      const start = state.wheelAngle + i * arc;
      const end = start + arc;
      const seg = WHEEL_SEGMENTS[i];

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, innerR, start, end);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#d4a138";
      ctx.stroke();

      // Label
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + arc / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = 4;
      ctx.fillText(formatCompact(seg.mult * normalBet), innerR - 18, 0);
      ctx.restore();
    }

    // 3D Inner Depth Shadow + Top Specular Sheen over Wheel Wedges
    const depthGrad = ctx.createRadialGradient(cx, cy, 36, cx, cy, innerR);
    depthGrad.addColorStop(0, "rgba(0, 0, 0, 0.42)");
    depthGrad.addColorStop(0.28, "rgba(255, 255, 255, 0.08)");
    depthGrad.addColorStop(0.75, "rgba(0, 0, 0, 0.04)");
    depthGrad.addColorStop(1, "rgba(0, 0, 0, 0.48)");
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = depthGrad;
    ctx.fill();

    // Golden Rim
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - rimWidth / 2, 0, Math.PI * 2);
    ctx.lineWidth = rimWidth;
    const rimGrad = ctx.createLinearGradient(0, 0, size, size);
    if (state.extraBet) {
      rimGrad.addColorStop(0, "#ffe47a");
      rimGrad.addColorStop(0.5, "#ff7b1c");
      rimGrad.addColorStop(1, "#a83200");
    } else {
      rimGrad.addColorStop(0, "#fff29c");
      rimGrad.addColorStop(0.5, "#e0a526");
      rimGrad.addColorStop(1, "#945b09");
    }
    ctx.strokeStyle = rimGrad;
    ctx.stroke();

    // Rim Inner & Outer Borders
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#5c3300";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#5c3300";
    ctx.stroke();

    // Carved Meander / Fret Pattern on Golden Rim
    const fretCount = 24;
    const fretArc = (Math.PI * 2) / fretCount;
    const midR = outerR - rimWidth / 2;
    ctx.save();
    ctx.strokeStyle = state.extraBet ? "rgba(120, 28, 0, 0.55)" : "rgba(115, 62, 4, 0.52)";
    ctx.lineWidth = 2;
    for (let i = 0; i < fretCount; i++) {
      const a = state.wheelAngle + i * fretArc;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(midR - 5, -6);
      ctx.lineTo(midR + 5, -6);
      ctx.lineTo(midR + 5, 4);
      ctx.lineTo(midR - 2, 4);
      ctx.lineTo(midR - 2, -1);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // =========================================================================
  // 6. SLOT SPIN & EVALUATION ENGINE
  // =========================================================================
  function evaluatePaylines(grid, normalBet) {
    const wins = [];
    for (const line of PAYLINES) {
      const syms = [grid[0][line.rows[0]], grid[1][line.rows[1]], grid[2][line.rows[2]]];
      const nonWild = syms.filter((s) => s !== "WILD");

      let matchKey = null;
      if (nonWild.length === 0) {
        matchKey = "WILD";
      } else if (nonWild.every((s) => s === nonWild[0])) {
        matchKey = nonWild[0];
      }

      if (matchKey) {
        const baseWin = Math.round(normalBet * PAYTABLE[matchKey].mult);
        wins.push({ line, matchKey, baseWin });
      }
    }
    return wins;
  }

  function clearHighlights() {
    el.paylinesSvg.innerHTML = "";
    document.querySelectorAll(".symbol-cell.win-highlight").forEach((c) => c.classList.remove("win-highlight"));
  }

  function showWinningLines(wins) {
    clearHighlights();
    if (!wins.length) return;

    const svgLines = [];
    const colCenters = [50, 150, 250];
    const rowCenters = [50, 150, 250];

    for (const w of wins) {
      const pts = w.line.rows.map((r, c) => `${colCenters[c]},${rowCenters[r]}`).join(" ");
      svgLines.push(
        `<polyline points="${pts}" fill="none" stroke="${w.line.color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9" />`
      );
      w.line.rows.forEach((r, c) => {
        const cell = document.querySelector(`.symbol-cell[data-col="${c}"][data-row="${r}"]`);
        if (cell) cell.classList.add("win-highlight");
      });
    }
    el.paylinesSvg.innerHTML = svgLines.join("");
  }

  function animateReelStrip(colIndex, finalSymbols, isSpecial, durationMs) {
    return new Promise((resolve) => {
      const strip = el.reelStrips[colIndex];
      const cellH = isSpecial ? 96 : 94;
      const fillerCount = state.fastMode ? 7 : 12 + colIndex * 3;
      const pool = isSpecial
        ? (state.extraBet ? SPECIAL_EXTRA : SPECIAL_NORMAL).map((x) => x.id)
        : MAIN_SYMBOL_KEYS;

      const filler = Array.from({ length: fillerCount }, () => pool[Math.floor(Math.random() * pool.length)]);
      // Final symbols sit at the TOP of the strip; we start scrolled down and animate to translateY(0)
      const allItems = [...finalSymbols, ...filler];

      strip.style.transition = "none";
      strip.innerHTML = allItems
        .map((key) => `<div class="${isSpecial ? "special-cell" : "symbol-cell"}">${SYMBOLS_SVG[key]}</div>`)
        .join("");

      const startY = -(fillerCount * cellH);
      strip.style.transform = `translateY(${startY}px)`;
      strip.offsetHeight; // force reflow

      strip.style.transition = `transform ${durationMs}ms cubic-bezier(0.15, 0.85, 0.25, 1)`;
      strip.style.transform = "translateY(0px)";

      setTimeout(() => {
        SlotAudio.reelStop(colIndex);
        strip.style.transition = "none";
        strip.innerHTML = finalSymbols
          .map((key, row) => {
            if (isSpecial) return `<div class="special-cell">${SYMBOLS_SVG[key]}</div>`;
            return `<div class="symbol-cell" data-col="${colIndex}" data-row="${row}">${SYMBOLS_SVG[key]}</div>`;
          })
          .join("");
        strip.style.transform = "translateY(0px)";
        resolve();
      }, durationMs);
    });
  }

  function spinLuckyWheel(isSuper) {
    return new Promise((resolve) => {
      const segIndex = WHEEL_SEGMENTS.indexOf(pickWeighted(WHEEL_SEGMENTS));
      const segCount = WHEEL_SEGMENTS.length;
      const arc = (Math.PI * 2) / segCount;

      // Top pointer sits at -Math.PI / 2
      const targetCenterAngle = -Math.PI / 2 - (segIndex + 0.5) * arc;
      const extraSpins = (state.fastMode ? 3 : 5) * Math.PI * 2;
      const currentMod = state.wheelAngle % (Math.PI * 2);
      let delta = targetCenterAngle - currentMod;
      if (delta <= 0) delta += Math.PI * 2;

      const startAngle = state.wheelAngle;
      const totalDelta = extraSpins + delta;
      const duration = state.fastMode ? 2200 : 3800;
      const startTime = performance.now();
      let lastTickSeg = -1;

      function frame(now) {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - t, 3.3);
        state.wheelAngle = startAngle + totalDelta * eased;
        drawLuckyWheel();

        const currentSeg = Math.floor(((state.wheelAngle % (Math.PI * 2)) + Math.PI * 2) / arc);
        if (currentSeg !== lastTickSeg) {
          lastTickSeg = currentSeg;
          SlotAudio.wheelTick();
        }

        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          const seg = WHEEL_SEGMENTS[segIndex];
          const superMult = isSuper
            ? SUPER_WHEEL_MULTS[Math.floor(Math.random() * SUPER_WHEEL_MULTS.length)]
            : 1;
          resolve({ segMult: seg.mult, superMult });
        }
      }

      requestAnimationFrame(frame);
    });
  }

  function animateWinCount(target) {
    const start = 0;
    const duration = Math.min(900, Math.max(250, target > 0 ? 550 : 0));
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      el.winAmount.textContent = formatNumber(Math.round(start + (target - start) * p));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function showCelebration(title, sub, amount) {
    el.celebrationTitle.textContent = title;
    el.celebrationSub.textContent = sub;
    el.celebrationAmount.textContent = formatNumber(amount);
    el.winCelebration.classList.remove("hidden");
    return new Promise((resolve) => {
      setTimeout(() => {
        el.winCelebration.classList.add("hidden");
        resolve();
      }, state.fastMode ? 1400 : 2100);
    });
  }

  // Wallet bridge for parent Nevo Live app
  const walletPending = new Map();
  const walletBridge = {
    request(type, payload) {
      return new Promise((resolve) => {
        const requestId = type + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
        walletPending.set(requestId, resolve);
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type, requestId, ...payload }, "*");
        } else {
          walletPending.delete(requestId);
          resolve({ ok: true, balance: state.diamonds });
        }
      });
    },
    placeBet(roundId, betAmount) {
      return this.request("GAME_BET", { roundId, betAmount });
    },
    settleRound(roundId, winAmount) {
      return this.request("GAME_SETTLE", { roundId, winAmount });
    },
  };

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if ((data.type === "WALLET_INIT" || data.type === "WALLET_UPDATE") && typeof data.balance === "number") {
      state.diamonds = Math.max(0, Math.floor(data.balance));
      if (el.diamondBalance) el.diamondBalance.textContent = formatNumber(state.diamonds);
      listeners.balance.forEach((fn) => fn(state.diamonds));
    }
    if ((data.type === "GAME_BET_RESULT" || data.type === "GAME_SETTLE_RESULT") && data.requestId) {
      const resolve = walletPending.get(data.requestId);
      if (resolve) {
        walletPending.delete(data.requestId);
        if (data.ok && typeof data.balance === "number") {
          state.diamonds = Math.max(0, Math.floor(data.balance));
          if (el.diamondBalance) el.diamondBalance.textContent = formatNumber(state.diamonds);
        }
        resolve(data);
      }
    }
  });
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: "GAME_READY" }, "*");
  }

  async function doSpin() {
    if (state.spinning) return;

    const totalBet = getTotalBet();
    const normalBet = getNormalBet();

    if (state.diamonds < totalBet) {
      state.autoSpin = false;
      updateSpinButtonUI();
      el.statusBar.textContent = "Not enough Diamonds!";
      return;
    }

    state.spinning = true;
    clearHighlights();
    el.winAmount.textContent = "0";
    el.statusBar.textContent = state.autoSpin ? "Auto Spinning..." : "Spinning...";
    updateControlsDisabled(true);

    // Deduct Diamonds via server-authoritative wallet
    const roundId = "fr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const betRes = await walletBridge.placeBet(roundId, totalBet);
    if (!betRes.ok) {
      state.spinning = false;
      state.autoSpin = false;
      updateSpinButtonUI();
      updateControlsDisabled(false);
      el.statusBar.textContent = betRes.error || "Not enough Diamonds!";
      return;
    }
    syncDiamondsToApp();
    SlotAudio.spinStart();
    listeners.spin.forEach((fn) => fn({ normalBet, totalBet, extraBet: state.extraBet }));

    // Generate next 3x3 grid + Special Wheel column (low win rate, high lose rate)
    const makeGrid = () => [
      [pickMainSymbol(), pickMainSymbol(), pickMainSymbol()],
      [pickMainSymbol(), pickMainSymbol(), pickMainSymbol()],
      [pickMainSymbol(), pickMainSymbol(), pickMainSymbol()]
    ];
    let nextGrid = makeGrid();
    if (evaluatePaylines(nextGrid, normalBet).length > 0 && Math.random() > 0.25) {
      for (let attempt = 0; attempt < 15; attempt++) {
        const candidate = makeGrid();
        if (evaluatePaylines(candidate, normalBet).length === 0) {
          nextGrid = candidate;
          break;
        }
      }
    }

    const specTop = pickSpecialItem();
    const specMid = pickSpecialItem();
    const specBot = pickSpecialItem();
    const nextSpecial = [specTop.id, specMid.id, specBot.id];

    state.grid = nextGrid;
    state.specialCol = nextSpecial;

    const baseTime = state.fastMode ? 360 : 720;
    const stepTime = state.fastMode ? 110 : 210;

    await Promise.all([
      animateReelStrip(0, nextGrid[0], false, baseTime),
      animateReelStrip(1, nextGrid[1], false, baseTime + stepTime),
      animateReelStrip(2, nextGrid[2], false, baseTime + stepTime * 2),
      animateReelStrip(3, nextSpecial, true, baseTime + stepTime * 3)
    ]);

    // Evaluate Paylines
    const lineWins = evaluatePaylines(nextGrid, normalBet);
    const baseLineTotal = lineWins.reduce((sum, w) => sum + w.baseWin, 0);
    let totalWin = 0;

    if (specMid.isWheel) {
      // Trigger Lucky Wheel!
      const isSuper = state.extraBet;
      el.statusBar.textContent = isSuper ? "SUPER LUCKY WHEEL!" : "LUCKY WHEEL TRIGGERED!";
      const { segMult, superMult } = await spinLuckyWheel(isSuper);

      if (isSuper) {
        el.superWheelMult.textContent = `${superMult}x`;
        el.superWheelBadge.classList.remove("hidden");
      }

      const wheelPrize = normalBet * segMult * superMult;
      const linePrize = baseLineTotal * 1;
      totalWin = wheelPrize + linePrize;

      if (lineWins.length > 0) showWinningLines(lineWins);

      SlotAudio.bigWin();
      animateWinCount(totalWin);
      await walletBridge.settleRound(roundId, totalWin);
      syncDiamondsToApp();
      listeners.win.forEach((fn) => fn({ amount: totalWin, type: isSuper ? "super_wheel" : "lucky_wheel" }));

      await showCelebration(
        isSuper ? "SUPER LUCKY WHEEL!" : "LUCKY WHEEL!",
        isSuper ? `${segMult}x Wheel × ${superMult}x Super` : `${segMult}x Normal Bet`,
        wheelPrize
      );
      el.superWheelBadge.classList.add("hidden");
      el.statusBar.textContent = `Won ${formatNumber(totalWin)} Diamonds!`;
    } else {
      // Normal Multiplier on Special Wheel
      const specialMult = specMid.mult;
      totalWin = baseLineTotal * specialMult;

      if (totalWin > 0) {
        showWinningLines(lineWins);
        animateWinCount(totalWin);
        await walletBridge.settleRound(roundId, totalWin);
        syncDiamondsToApp();
        listeners.win.forEach((fn) => fn({ amount: totalWin, type: "line_win", multiplier: specialMult }));

        if (totalWin >= normalBet * 10) {
          SlotAudio.bigWin();
          await showCelebration("BIG WIN!", `${specialMult}x Special Multiplier`, totalWin);
        } else {
          SlotAudio.win();
        }
        el.statusBar.textContent = `Won ${formatNumber(totalWin)} Diamonds (${specialMult}x)!`;
      } else {
        el.statusBar.textContent = "Ready";
      }
    }

    state.spinning = false;
    updateControlsDisabled(false);

    if (state.autoSpin) {
      if (autoSpinTimer) clearTimeout(autoSpinTimer);
      autoSpinTimer = setTimeout(() => {
        autoSpinTimer = null;
        if (state.autoSpin && !state.spinning) doSpin();
      }, state.fastMode ? 220 : 520);
    }
  }

  // =========================================================================
  // 7. UI CONTROLS & HOLD-FOR-AUTOSPIN
  // =========================================================================
  let autoSpinTimer = null;

  function stopAutoSpin() {
    state.autoSpin = false;
    if (autoSpinTimer) {
      clearTimeout(autoSpinTimer);
      autoSpinTimer = null;
    }
    updateSpinButtonUI();
    updateControlsDisabled(state.spinning);
    el.statusBar.textContent = state.spinning ? "Stopping after spin..." : "Ready";
  }

  function updateControlsDisabled(disabled) {
    el.btnBetDown.disabled = disabled || state.betIndex <= 0;
    el.btnBetUp.disabled = disabled || state.betIndex >= BET_STEPS.length - 1;
    el.btnExtraBet.disabled = disabled;
    el.btnSpin.disabled = disabled && !state.autoSpin;
  }

  function updateBetDisplay() {
    el.betValue.textContent = formatNumber(getTotalBet());
    el.betExTag.classList.toggle("hidden", !state.extraBet);
    el.btnBetDown.disabled = state.spinning;
    el.btnBetUp.disabled = state.spinning;
    drawLuckyWheel();
  }

  function updateSpinButtonUI() {
    if (state.autoSpin) {
      el.btnSpin.classList.add("autospin-active");
      el.btnSpin.disabled = false;
      el.spinMainText.textContent = "STOP";
      el.spinSubText.textContent = "AUTOSPIN ON";
    } else {
      el.btnSpin.classList.remove("autospin-active");
      el.spinMainText.textContent = "SPIN";
      el.spinSubText.textContent = "HOLD FOR AUTOSPIN";
    }
  }

  // Hold-for-Autospin Pointer Handling
  let holdTimer = null;
  let holdJustActivated = false;

  function startHold() {
    holdJustActivated = false;
    if (state.autoSpin) return;
    el.holdProgress.style.transition = "width 550ms linear";
    el.holdProgress.style.width = "100%";
    holdTimer = setTimeout(() => {
      holdJustActivated = true;
      state.autoSpin = true;
      updateSpinButtonUI();
      el.holdProgress.style.transition = "none";
      el.holdProgress.style.width = "0%";
      if (!state.spinning) doSpin();
    }, 550);
  }

  function cancelHold(shouldClickSpin) {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    el.holdProgress.style.transition = "none";
    el.holdProgress.style.width = "0%";

    if (shouldClickSpin && !holdJustActivated) {
      if (state.autoSpin) {
        stopAutoSpin();
      } else if (!state.spinning) {
        doSpin();
      }
    }
    holdJustActivated = false;
  }

  el.btnSpin.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    startHold();
  });
  el.btnSpin.addEventListener("pointerup", () => cancelHold(true));
  el.btnSpin.addEventListener("pointerleave", () => cancelHold(false));
  el.btnSpin.addEventListener("pointercancel", () => cancelHold(false));

  el.btnFast.addEventListener("click", () => {
    SlotAudio.click();
    state.fastMode = !state.fastMode;
    el.btnFast.classList.toggle("active", state.fastMode);
    el.btnFast.setAttribute("aria-pressed", String(state.fastMode));
  });

  el.btnExtraBet.addEventListener("click", () => {
    if (state.spinning) return;
    SlotAudio.click();
    state.extraBet = !state.extraBet;
    el.btnExtraBet.classList.toggle("active", state.extraBet);
    el.btnExtraBet.setAttribute("aria-pressed", String(state.extraBet));
    el.wheelWrapper.classList.toggle("super-mode", state.extraBet);
    updateBetDisplay();
  });

  let betStepDir = 0;
  let betStepStreak = 0;
  let betStepResetTimer = null;

  function stepCustomBet(dir) {
    if (state.spinning) return;
    if (betStepDir !== dir) {
      betStepDir = dir;
      betStepStreak = 1;
    } else {
      betStepStreak += 1;
    }
    clearTimeout(betStepResetTimer);
    betStepResetTimer = setTimeout(() => {
      betStepStreak = 0;
      betStepDir = 0;
    }, 800);

    const delta = betStepStreak > 5 ? 10 : 1;
    const customEl = document.getElementById("customBetInput");
    const cur = customEl ? Math.floor(Number(customEl.value)) || getNormalBet() : getNormalBet();
    const next = Math.max(1, Math.min(100000, cur + dir * delta));
    if (customEl) customEl.value = String(next);
    SlotAudio.click();
    updateBetDisplay();
  }

  el.btnBetDown.addEventListener("click", () => stepCustomBet(-1));
  el.btnBetUp.addEventListener("click", () => stepCustomBet(1));

  // Bet Amount Pill + Custom Bet Modal
  const btnOpenBetModal = document.getElementById("btnOpenBetModal");
  const betPillValue = document.getElementById("betPillValue");
  const betModal = document.getElementById("betModal");
  const betModalInput = document.getElementById("betModalInput");
  const btnCloseBetModal = document.getElementById("btnCloseBetModal");
  const btnCancelBetModal = document.getElementById("btnCancelBetModal");
  const btnConfirmBetModal = document.getElementById("btnConfirmBetModal");

  const syncBetPill = () => {
    if (betPillValue) betPillValue.textContent = formatNumber(getTotalBet());
  };
  syncBetPill();

  if (btnOpenBetModal && betModal && betModalInput) {
    const closeBetModal = () => betModal.classList.add("hidden");
    btnOpenBetModal.addEventListener("click", () => {
      if (state.spinning) return;
      betModalInput.value = String(state.customBet || getBaseBet());
      betModal.classList.remove("hidden");
      setTimeout(() => betModalInput.focus(), 50);
    });
    btnCloseBetModal?.addEventListener("click", closeBetModal);
    btnCancelBetModal?.addEventListener("click", closeBetModal);
    betModal.addEventListener("click", (e) => {
      if (e.target === betModal) closeBetModal();
    });
    betModal.querySelectorAll(".bet-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-preset");
        betModalInput.value = val === "MAX" ? String(Math.max(1, state.diamonds)) : String(val);
      });
    });
    btnConfirmBetModal?.addEventListener("click", () => {
      const parsed = Math.floor(Number(betModalInput.value));
      if (!Number.isFinite(parsed) || parsed < 1) return;
      const clamped = state.diamonds > 0 ? Math.min(parsed, state.diamonds) : parsed;
      state.customBet = clamped;
      updateBetDisplay();
      syncBetPill();
      closeBetModal();
    });
  }

  el.btnSound.addEventListener("click", () => {
    const next = !SlotAudio.isEnabled();
    SlotAudio.setEnabled(next);
    el.btnSound.setAttribute("aria-pressed", String(next));
    el.btnSound.classList.toggle("muted", !next);
    el.iconSoundOn.classList.toggle("hidden", !next);
    el.iconSoundOff.classList.toggle("hidden", next);
    if (next) SlotAudio.click();
  });

  el.btnBack.addEventListener("click", () => {
    SlotAudio.click();
    listeners.back.forEach((fn) => fn());
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "GAME_EXIT", diamonds: state.diamonds }, "*");
    }
    if (window.Android && typeof window.Android.exitGame === "function") {
      window.Android.exitGame();
    }
  });

  // =========================================================================
  // 8. MODAL DIALOG & TABS (With light-dismiss fallback)
  // =========================================================================
  function openInfoModal(tabId = "tabPaytable") {
    SlotAudio.click();
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== tabId);
      panel.classList.toggle("active", panel.id === tabId);
    });
    el.infoDialog.showModal();
  }

  el.btnMenu.addEventListener("click", () => openInfoModal("tabPaytable"));
  el.btnExInfo.addEventListener("click", () => openInfoModal("tabExtra"));

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      SlotAudio.click();
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.classList.toggle("hidden", p.id !== target);
        p.classList.toggle("active", p.id === target);
      });
    });
  });

  // Fallback for browsers without <dialog closedby="any"> support
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    el.infoDialog.addEventListener("pointerdown", (e) => {
      pressedOutside = isOutside(e, el.infoDialog);
    });
    el.infoDialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && isOutside(e, el.infoDialog)) {
        el.infoDialog.close();
      }
    });
  }

  // Spacebar shortcut to spin/stop autospin on desktop
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !el.infoDialog.open) {
      e.preventDefault();
      if (state.autoSpin) {
        stopAutoSpin();
      } else if (!state.spinning) {
        doSpin();
      }
    }
  });

  // =========================================================================
  // 9. INITIALIZE
  // =========================================================================
  initStaticArt();
  renderAllReels();
  syncDiamondsToApp();
  updateBetDisplay();
  updateSpinButtonUI();
})();

if (typeof document !== "undefined") {
  const frInput = document.getElementById("customBetInput");
  const frVal = document.getElementById("betValue");
  if (frInput) {
    frInput.addEventListener("input", (e) => {
      const raw = String(e.target.value || "").replace(/\D+/g, "");
      e.target.value = raw;
      const val = Math.floor(Number(raw));
      if (val >= 1 && window.FortuneRoyalAPI?.setBet) {
        window.FortuneRoyalAPI.setBet(val);
      } else if (frVal && val >= 1) {
        frVal.textContent = String(val);
      }
    });
  }
}
