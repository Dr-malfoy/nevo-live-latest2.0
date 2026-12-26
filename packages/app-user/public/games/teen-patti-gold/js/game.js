import { dealRoundHands, evaluateHand } from "./teenPattiEngine.js";
import { sound } from "./sound.js";

const SEATS = ["red", "blue", "green"];
const SEAT_LETTERS = { red: "A", blue: "B", green: "C" };
const MULTIPLIER = 2.9;
const INITIAL_BALANCE = 0;
const DEFAULT_CAPS = { red: 1_000_000, blue: 1_000_000, green: 1_000_000 };
const CHIP_LABELS = { 100: "100", 1000: "1K", 10000: "10K", 100000: "100K" };
const STORAGE_KEY = "tp_gold_diamond_balance";

/**
 * Format exact diamond balance with commas so every bet & win change is immediately visible.
 */
function formatExact(amount) {
  return Math.max(0, Math.round(amount)).toLocaleString("en-US");
}

function loadSavedBalance(fallback) {
  return fallback;
}

function saveBalance(_amount) {
  // Server-authoritative wallet: do not persist mock balance in localStorage
}

/**
 * Progressive enhancement fallback for <dialog closedby="any"> on browsers without closedBy.
 */
function initDialogClosedByFallback() {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

export class TeenPattiGame {
  constructor(customConfig = {}) {
    this.config = {
      betDurationSec: 15,
      multiplier: MULTIPLIER,
      seatCaps: { ...DEFAULT_CAPS },
      initialBalance: INITIAL_BALANCE,
      simulateBots: true,
      onPlaceBet: null,     // async (seat, amount, state) => boolean
      onResolveRound: null, // async (roundId) => { winner, seats } | null
      onExit: null,         // () => void
      ...customConfig,
    };

    const startingBalance =
      typeof customConfig.initialBalance === "number"
        ? customConfig.initialBalance
        : loadSavedBalance(this.config.initialBalance);

    this.state = {
      roundId: 1,
      phase: "betting", // "betting" | "revealing" | "settled"
      timeLeft: this.config.betDurationSec,
      balance: startingBalance,
      selectedChip: 100,
      myBets: { red: 0, blue: 0, green: 0 },
      tableBets: { red: 0, blue: 0, green: 0 },
      lastRoundBets: null,
      repeatedThisRound: false,
      history: (() => {
        try {
          const saved = localStorage.getItem("teen_patti_gold_history");
          const parsed = saved ? JSON.parse(saved) : null;
          if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 25);
        } catch {}
        return [
          { roundId: 88, winner: "red", handName: "Pair", myBet: 0, payout: 0 },
          { roundId: 87, winner: "blue", handName: "Color", myBet: 0, payout: 0 },
          { roundId: 86, winner: "blue", handName: "Sequence", myBet: 0, payout: 0 },
          { roundId: 85, winner: "green", handName: "Pure Sequence", myBet: 0, payout: 0 },
          { roundId: 84, winner: "red", handName: "Trail", myBet: 0, payout: 0 },
          { roundId: 83, winner: "blue", handName: "High Card", myBet: 0, payout: 0 },
          { roundId: 82, winner: "green", handName: "Pair", myBet: 0, payout: 0 },
        ];
      })(),
      winCounts: { red: 2, blue: 3, green: 2 },
      netProfit: 0,
    };

    this.timers = {
      countdown: null,
      botInterval: null,
      pingInterval: null,
      phaseTimeouts: [],
      toastTimeout: null,
    };

    this._cacheDom();
    this._bindEvents();
    initDialogClosedByFallback();

    this._renderAll();
    this.startRound();
    this._startPingSimulation();
  }

  _cacheDom() {
    this.dom = {
      stage: document.getElementById("game-stage"),
      hudTotalBet: document.getElementById("hud-total-bet"),
      hudMyBet: document.getElementById("hud-my-bet"),
      hudPing: document.getElementById("hud-ping"),
      recentBeads: document.getElementById("recent-beads"),
      timerBadge: document.getElementById("timer-badge"),
      timerValue: document.getElementById("timer-value"),
      timerArc: document.getElementById("timer-arc"),
      timerArcGlow: document.getElementById("timer-arc-glow"),
      phasePill: document.getElementById("phase-pill"),
      playerBalance: document.getElementById("player-balance"),
      balancePill: document.querySelector(".balance-pill"),
      balanceDelta: document.getElementById("balance-delta"),
      repeatBtn: document.getElementById("btn-repeat"),
      resultBanner: document.getElementById("result-banner"),
      resultWinnerChair: document.getElementById("result-winner-chair"),
      resultTitle: document.getElementById("result-banner-title"),
      resultSub: document.getElementById("result-banner-sub"),
      resultHandName: document.getElementById("result-banner-hand"),
      resultMyBet: document.getElementById("result-my-bet"),
      resultReward: document.getElementById("result-reward"),
      resultCardsRow: document.getElementById("result-cards-row"),
      startBanner: document.getElementById("start-banner"),
      toast: document.getElementById("toast-message"),
      chipButtons: [...document.querySelectorAll(".chip-btn")],
      betBoxes: [...document.querySelectorAll(".bet-box")],
      thrones: {},
      cards: {},
      ranks: {},
      myBetLabels: {},
      tableBetLabels: {},
      chipLayers: {},
      dialogs: {
        info: document.getElementById("dialog-info"),
        history: document.getElementById("dialog-history"),
        stats: document.getElementById("dialog-stats"),
        settings: document.getElementById("dialog-settings"),
        exit: document.getElementById("dialog-exit"),
      },
      historyList: document.getElementById("history-list"),
      statRed: document.getElementById("stat-red"),
      statBlue: document.getElementById("stat-blue"),
      statGreen: document.getElementById("stat-green"),
      statTotals: document.getElementById("stat-totals"),
      toggleSound: document.getElementById("toggle-sound"),
      toggleBots: document.getElementById("toggle-bots"),
    };

    for (const seat of SEATS) {
      this.dom.thrones[seat] = document.querySelector(`.throne-column[data-seat="${seat}"]`);
      this.dom.cards[seat] = document.getElementById(`cards-${seat}`);
      this.dom.ranks[seat] = document.getElementById(`rank-${seat}`);
      this.dom.myBetLabels[seat] = document.getElementById(`my-bet-${seat}`);
      this.dom.tableBetLabels[seat] = document.getElementById(`table-bet-${seat}`);
      this.dom.chipLayers[seat] = document.getElementById(`chips-${seat}`);
    }
  }

  _bindEvents() {
    // Chip selection
    for (const btn of this.dom.chipButtons) {
      btn.addEventListener("click", () => {
        sound.playClick();
        const val = Number(btn.dataset.chipValue);
        this.selectChip(val);
      });
    }

    // Bet boxes
    for (const box of this.dom.betBoxes) {
      box.addEventListener("click", () => {
        const seat = box.dataset.betSeat;
        this.placeBet(seat, this.state.selectedChip);
      });
    }

    // Repeat Bet
    this.dom.repeatBtn.addEventListener("click", () => {
      this.repeatLastBet();
    });

    // Top HUD modal buttons
    document.getElementById("btn-info").addEventListener("click", () => {
      sound.playClick();
      this.dom.dialogs.info.showModal();
    });

    document.getElementById("btn-history").addEventListener("click", () => {
      sound.playClick();
      this._renderHistoryDialog();
      this.dom.dialogs.history.showModal();
    });

    if (this.dom.recentBeads) {
      this.dom.recentBeads.addEventListener("click", () => {
        sound.playClick();
        this._renderHistoryDialog();
        this.dom.dialogs.history.showModal();
      });
    }

    document.getElementById("btn-stats").addEventListener("click", () => {
      sound.playClick();
      this._renderStatsDialog();
      this.dom.dialogs.stats.showModal();
    });

    document.getElementById("btn-settings").addEventListener("click", () => {
      sound.playClick();
      this.dom.dialogs.settings.showModal();
    });

    document.getElementById("btn-exit").addEventListener("click", () => {
      sound.playClick();
      this.dom.dialogs.exit.showModal();
    });

    // Exit dialog action
    this.dom.dialogs.exit.addEventListener("close", () => {
      const choice = this.dom.dialogs.exit.returnValue;
      this.dom.dialogs.exit.returnValue = "";
      if (choice === "leave") {
        if (typeof this.config.onExit === "function") {
          this.config.onExit();
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "GAME_BACK" }, "*");
        } else {
          this.showToast("Exited table (connect config.onExit to redirect).");
        }
      }
    });

    // Settings toggles
    this.dom.toggleSound.addEventListener("change", (e) => {
      sound.setEnabled(e.target.checked);
      if (e.target.checked) sound.playClick();
    });

    this.dom.toggleBots.addEventListener("change", (e) => {
      this.config.simulateBots = e.target.checked;
      sound.playClick();
    });

    // Free refill disabled: balance is strictly server-authoritative
  }

  selectChip(amount) {
    const clean = Math.max(1, Math.floor(Number(amount) || 100));
    this.state.selectedChip = clean;
    const customInput = document.getElementById("custom-bet-input");
    if (customInput && Number(customInput.value) !== clean) {
      customInput.value = String(clean);
    }
    for (const btn of this.dom.chipButtons) {
      const isSelected = Number(btn.dataset.chipValue) === clean;
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-checked", String(isSelected));
    }
  }

  async placeBet(seat, amount, { isBot = false } = {}) {
    if (this.state.phase !== "betting") {
      if (!isBot) this.showToast("Betting is closed for this round.");
      return false;
    }

    if (!SEATS.includes(seat)) return false;

    if (!isBot) {
      const customEl = document.getElementById("custom-bet-input");
      if (customEl) {
        const typed = Math.floor(Number(customEl.value));
        if (Number.isFinite(typed) && typed >= 1) {
          amount = typed;
          this.state.selectedChip = typed;
        }
      }
      if (this.state.balance < amount) {
        this.showToast("Insufficient diamond balance!");
        return false;
      }

      const cap = this.config.seatCaps[seat];
      if (this.state.myBets[seat] + amount > cap) {
        const letter = SEAT_LETTERS[seat] || seat.toUpperCase();
        this.showToast(`Max bet on ${letter} is ${cap.toLocaleString()}!`);
        return false;
      }

      if (typeof this.config.onPlaceBet === "function") {
        const ok = await this.config.onPlaceBet(seat, amount, this.getSnapshot());
        if (!ok) return false;
      }

      this.state.balance -= amount;
      this.state.myBets[seat] += amount;
      saveBalance(this.state.balance);
      const betRoundId = `tpg_${this.state.roundId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      this._lastBetRoundId = betRoundId;
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "GAME_BET", roundId: betRoundId, betAmount: amount }, "*");
      }
      this._showBalanceDelta(-amount);
      sound.playChip();
    }

    this.state.tableBets[seat] += amount;
    this._spawnChipVisual(seat, amount);
    this._renderBetCounts();
    this._renderBalance();
    this._updateRepeatButton();
    return true;
  }

  async repeatLastBet() {
    if (this.state.phase !== "betting" || !this.state.lastRoundBets || this.state.repeatedThisRound) {
      return;
    }

    const totalNeeded = SEATS.reduce((sum, s) => sum + this.state.lastRoundBets[s], 0);
    if (totalNeeded <= 0) return;

    if (this.state.balance < totalNeeded) {
      this.showToast("Not enough diamonds to repeat previous bet.");
      return;
    }

    this.state.repeatedThisRound = true;
    for (const seat of SEATS) {
      const amt = this.state.lastRoundBets[seat];
      if (amt > 0) {
        await this.placeBet(seat, amt);
      }
    }
    this._updateRepeatButton();
  }

  startRound() {
    this._clearTimers();
    this.state.phase = "starting";
    this.state.timeLeft = this.config.betDurationSec;
    this.state.myBets = { red: 0, blue: 0, green: 0 };
    this.state.tableBets = { red: 0, blue: 0, green: 0 };
    this.state.repeatedThisRound = false;

    this.dom.stage.dataset.phase = "starting";
    this.dom.resultBanner.hidden = true;
    this.dom.phasePill.textContent = "GET READY";

    for (const seat of SEATS) {
      this.dom.thrones[seat].classList.remove("is-winner");
      this.dom.betBoxes
        .find((b) => b.dataset.betSeat === seat)
        .classList.remove("is-winning-box");
      this.dom.ranks[seat].classList.remove("is-visible");
      this.dom.ranks[seat].textContent = "";
      this.dom.chipLayers[seat].replaceChildren();
      this._renderFaceDownCards(seat);
    }

    this._setBetBoxesDisabled(true);
    this._renderAll();

    // Play START + chair entrance animation before countdown begins
    if (this.dom.startBanner) {
      this.dom.startBanner.hidden = true;
      void this.dom.startBanner.offsetWidth;
      this.dom.startBanner.hidden = false;
    }

    const introTimeout = setTimeout(() => {
      this._beginBettingPhase();
    }, 1400);
    this.timers.phaseTimeouts.push(introTimeout);
  }

  _beginBettingPhase() {
    if (this.dom.startBanner) {
      this.dom.startBanner.hidden = true;
    }
    this.state.phase = "betting";
    this.dom.stage.dataset.phase = "betting";
    this.dom.phasePill.textContent = "PLACE YOUR BETS";

    this._setBetBoxesDisabled(false);
    this._updateRepeatButton();
    this._renderTimer();

    // Countdown interval
    this.timers.countdown = setInterval(() => {
      this.state.timeLeft -= 1;
      if (this.state.timeLeft <= 3 && this.state.timeLeft > 0) {
        sound.playTick();
      }
      this._renderTimer();

      if (this.state.timeLeft <= 0) {
        clearInterval(this.timers.countdown);
        this.timers.countdown = null;
        this._beginShowdown();
      }
    }, 1000);

    // Crowd bet simulation
    if (this.config.simulateBots) {
      this._seedInitialCrowdBets();
      this.timers.botInterval = setInterval(() => {
        if (!this.config.simulateBots || this.state.phase !== "betting") return;
        const seat = SEATS[Math.floor(Math.random() * SEATS.length)];
        const pool = [100, 100, 1000, 1000, 10000];
        const chip = pool[Math.floor(Math.random() * pool.length)];
        this.placeBet(seat, chip, { isBot: true });
      }, 650);
    }
  }

  _seedInitialCrowdBets() {
    const initialPicks = [
      ["blue", 1000],
      ["red", 1000],
      ["green", 100],
      ["blue", 100],
    ];
    for (const [seat, chip] of initialPicks) {
      this.placeBet(seat, chip, { isBot: true });
    }
  }

  async _beginShowdown() {
    this.state.phase = "revealing";
    this.dom.stage.dataset.phase = "revealing";
    this._setBetBoxesDisabled(true);
    this._updateRepeatButton();

    if (this.timers.botInterval) {
      clearInterval(this.timers.botInterval);
      this.timers.botInterval = null;
    }

    this.dom.timerBadge.classList.remove("is-urgent");
    this.dom.timerBadge.style.setProperty("--timer-progress", "0%");
    this.dom.timerValue.textContent = "0";
    this.dom.phasePill.textContent = "SHOWDOWN";
    // Reset SVG arc to empty
    if (this.dom.timerArc) {
      this.dom.timerArc.setAttribute("stroke-dashoffset", "314.16");
    }
    if (this.dom.timerArcGlow) {
      this.dom.timerArcGlow.setAttribute("stroke-dashoffset", "314.16");
    }

    // Allow backend hook or use local Teen Patti engine
    let outcome = null;
    if (typeof this.config.onResolveRound === "function") {
      outcome = await this.config.onResolveRound(this.state.roundId);
    }
    if (!outcome) {
      outcome = dealRoundHands();
    } else {
      // Ensure evaluated metadata exists if server only sends raw cards
      for (const seat of SEATS) {
        if (!outcome.seats[seat].eval) {
          outcome.seats[seat].eval = evaluateHand(outcome.seats[seat].cards);
        }
      }
    }

    // Save last round bets for Repeat Bet if player placed any
    const myTotal = this._getMyTotalBet();
    if (myTotal > 0) {
      this.state.lastRoundBets = { ...this.state.myBets };
    }

    // Populate front card faces before flipping each seat sequentially
    for (const seat of SEATS) {
      this._populateCardFaces(seat, outcome.seats[seat].cards);
    }

    SEATS.forEach((seat, idx) => {
      const t = setTimeout(() => {
        this._flipSeatCards(seat, outcome.seats[seat].eval.name);
      }, idx * 650 + 350);
      this.timers.phaseTimeouts.push(t);
    });

    const settleTimeout = setTimeout(() => {
      this._settleRound(outcome);
    }, SEATS.length * 650 + 600);
    this.timers.phaseTimeouts.push(settleTimeout);
  }

  _settleRound(outcome) {
    this.state.phase = "settled";
    this.dom.stage.dataset.phase = "settled";

    const winner = outcome.winner;
    const winningHandName = outcome.seats[winner].eval.name;
    const myBetOnWinner = this.state.myBets[winner];
    const myTotalBet = this._getMyTotalBet();
    const payout = Math.round(myBetOnWinner * this.config.multiplier);

    if (payout > 0) {
      this.state.balance += payout;
      saveBalance(this.state.balance);
      if (this._lastBetRoundId && window.parent && window.parent !== window) {
        const rid = this._lastBetRoundId;
        this._lastBetRoundId = null;
        window.parent.postMessage({ type: "GAME_SETTLE", roundId: rid, winAmount: payout }, "*");
      }
      this._showBalanceDelta(payout);
      sound.playWin();
    }

    this.state.netProfit += payout - myTotalBet;
    this.state.winCounts[winner] += 1;
    this.state.history.unshift({
      roundId: this.state.roundId,
      winner,
      handName: winningHandName,
      myBet: myTotalBet,
      payout,
    });
    if (this.state.history.length > 25) {
      this.state.history.pop();
    }
    try { localStorage.setItem("teen_patti_gold_history", JSON.stringify(this.state.history)); } catch {}

    this.dom.thrones[winner].classList.add("is-winner");
    this.dom.betBoxes
      .find((b) => b.dataset.betSeat === winner)
      .classList.add("is-winning-box");

    const winLetter = SEAT_LETTERS[winner] || winner.toUpperCase();
    this.dom.phasePill.textContent = `${winLetter} WINS!`;

    // --- New WIN banner ---
    const banner = this.dom.resultBanner;
    // Set winner color variant
    banner.dataset.winner = winner;
    // Replace chair with winning letter badge (A, B, C) in the announcement showcase
    if (this.dom.resultWinnerChair) {
      const badgeSvg = this.dom.thrones[winner].querySelector(".royal-seat-badge");
      this.dom.resultWinnerChair.replaceChildren();
      if (badgeSvg) {
        this.dom.resultWinnerChair.append(badgeSvg.cloneNode(true));
      }
    }
    // Render winner's 3 cards in the banner behind WIN
    if (this.dom.resultCardsRow) {
      this._renderBannerCards(outcome.seats[winner].cards);
    }
    // Hand name label
    if (this.dom.resultHandName) {
      this.dom.resultHandName.textContent = winningHandName;
    }
    // My Bet & Reward amounts
    if (this.dom.resultMyBet) {
      this.dom.resultMyBet.textContent = myTotalBet > 0
        ? myTotalBet.toLocaleString("en-US")
        : "0";
    }
    if (this.dom.resultReward) {
      this.dom.resultReward.textContent = payout > 0
        ? `+${payout.toLocaleString("en-US")}`
        : "0";
    }
    // Reset animation so it plays every round
    banner.hidden = true;
    void banner.offsetWidth;
    banner.hidden = false;

    this._renderBalance();
    this._renderRecentBeads();

    const nextTimeout = setTimeout(() => {
      this.state.roundId += 1;
      this.startRound();
    }, 3800);
    this.timers.phaseTimeouts.push(nextTimeout);
  }

  /**
   * Build mini card elements inside the WIN banner.
   * @param {Array} cards - Array of card objects with { label, symbol, isRed }
   */
  _renderBannerCards(cards) {
    const row = this.dom.resultCardsRow;
    row.replaceChildren();
    cards.forEach((c) => {
      const card = document.createElement("div");
      card.className = `result-card ${c.isRed ? "is-red" : "is-black"}`;

      const rankTop = document.createElement("div");
      rankTop.className = "result-card-rank";
      rankTop.textContent = c.label;

      const suitSm = document.createElement("div");
      suitSm.className = "result-card-suit-sm";
      suitSm.textContent = c.symbol;

      const suitBig = document.createElement("div");
      suitBig.className = "result-card-suit";
      suitBig.textContent = c.symbol;

      card.append(rankTop, suitSm, suitBig);
      row.append(card);
    });
  }

  _renderFaceDownCards(seat) {
    const container = this.dom.cards[seat];
    container.replaceChildren();
    for (let i = 0; i < 3; i++) {
      const card = document.createElement("div");
      card.className = "playing-card";

      const back = document.createElement("div");
      back.className = "card-face card-face--back";

      const front = document.createElement("div");
      front.className = "card-face card-face--front";

      card.append(back, front);
      container.append(card);
    }
  }

  _populateCardFaces(seat, cards) {
    const cardEls = this.dom.cards[seat].querySelectorAll(".playing-card");
    cards.forEach((c, idx) => {
      const front = cardEls[idx].querySelector(".card-face--front");
      front.classList.toggle("is-red-suit", Boolean(c.isRed));
      front.replaceChildren();

      const corner = document.createElement("div");
      corner.className = "card-corner";
      const rankSpan = document.createElement("span");
      rankSpan.textContent = c.label;
      const smallSuit = document.createElement("span");
      smallSuit.textContent = c.symbol;
      corner.append(rankSpan, smallSuit);

      const centerSuit = document.createElement("div");
      centerSuit.className = "card-center-suit";
      centerSuit.textContent = c.symbol;

      front.append(corner, centerSuit);
    });
  }

  _flipSeatCards(seat, handName) {
    sound.playCardFlip();
    const cardEls = this.dom.cards[seat].querySelectorAll(".playing-card");
    cardEls.forEach((el, idx) => {
      setTimeout(() => {
        el.classList.add("is-flipped");
      }, idx * 80);
    });
    const badge = this.dom.ranks[seat];
    badge.textContent = handName;
    badge.classList.add("is-visible");
  }

  _spawnChipVisual(seat, amount) {
    const layer = this.dom.chipLayers[seat];
    // Cap visual chips per box at 16 so DOM stays lean
    if (layer.children.length >= 16) {
      layer.firstElementChild.remove();
    }
    const chip = document.createElement("span");
    const chipClass =
      amount <= 100 ? 100 : amount <= 1000 ? 1000 : amount <= 10000 ? 10000 : 100000;
    chip.className = `dropped-chip dropped-chip--${chipClass}`;
    chip.textContent =
      amount >= 1000
        ? amount % 1000 === 0
          ? `${amount / 1000}K`
          : `${(amount / 1000).toFixed(1)}K`
        : String(amount);

    const x = 18 + Math.random() * 64;
    const y = 20 + Math.random() * 60;
    chip.style.left = `${x}%`;
    chip.style.top = `${y}%`;
    layer.append(chip);
  }

  _renderAll() {
    this._renderTimer();
    this._renderBetCounts();
    this._renderBalance();
    this._renderRecentBeads();
    this._updateRepeatButton();
  }

  _renderTimer() {
    const safeLeft = Math.max(0, this.state.timeLeft);
    const pct = Math.max(0, Math.min(100, (safeLeft / this.config.betDurationSec) * 100));
    const circumference = 314.16; // 2π × 50
    const dashoffset = circumference * (1 - pct / 100);

    // Digit pop animation each second tick
    const digits = this.dom.timerValue;
    if (digits.textContent !== String(safeLeft)) {
      digits.classList.remove("tick-pop");
      void digits.offsetWidth; // force reflow to restart animation
      digits.classList.add("tick-pop");
    }

    digits.textContent = String(safeLeft);
    this.dom.timerBadge.style.setProperty("--timer-progress", `${pct}%`);

    if (this.dom.timerArc) {
      this.dom.timerArc.setAttribute("stroke-dashoffset", String(dashoffset));
    }
    if (this.dom.timerArcGlow) {
      this.dom.timerArcGlow.setAttribute("stroke-dashoffset", String(dashoffset));
    }

    this.dom.timerBadge.classList.toggle(
      "is-urgent",
      this.state.phase === "betting" && this.state.timeLeft <= 3 && this.state.timeLeft > 0
    );
  }

  _renderBetCounts() {
    const totalAll = SEATS.reduce((sum, s) => sum + this.state.tableBets[s], 0);
    const myTotal = this._getMyTotalBet();
    this.dom.hudTotalBet.textContent = totalAll.toLocaleString("en-US");
    this.dom.hudMyBet.textContent = myTotal.toLocaleString("en-US");

    for (const seat of SEATS) {
      this.dom.myBetLabels[seat].textContent = this.state.myBets[seat].toLocaleString("en-US");
      this.dom.tableBetLabels[seat].textContent = this.state.tableBets[seat].toLocaleString("en-US");
    }
  }

  _renderBalance() {
    this.dom.playerBalance.textContent = formatExact(this.state.balance);
  }

  _showBalanceDelta(delta) {
    if (!delta) return;
    const el = this.dom.balanceDelta;
    const pill = this.dom.balancePill;
    el.className = "balance-delta";
    pill.classList.remove("is-bump");
    void el.offsetWidth; // restart CSS animation cleanly
    el.textContent = delta > 0 ? `+${formatExact(delta)}` : `-${formatExact(Math.abs(delta))}`;
    el.classList.add(delta > 0 ? "is-win" : "is-loss");
    pill.classList.add("is-bump");
    setTimeout(() => pill.classList.remove("is-bump"), 180);
  }

  _renderRecentBeads() {
    if (!this.dom.recentBeads) return;
    const latest = this.state.history.slice(0, 25);
    this.dom.recentBeads.replaceChildren();

    const tag = document.createElement("span");
    tag.className = "road-label";
    tag.textContent = "REC";
    this.dom.recentBeads.append(tag);

    latest.forEach((item, idx) => {
      const bead = document.createElement("span");
      const letter = SEAT_LETTERS[item.winner] || "A";
      bead.className = `bead bead--${item.winner} bead--${letter.toLowerCase()}${idx === 0 ? " bead--latest" : ""}`;
      bead.textContent = letter;
      bead.title = `Round #${item.roundId}: ${letter} (${item.handName})`;
      this.dom.recentBeads.append(bead);
    });
  }

  _renderHistoryDialog() {
    const container = this.dom.historyList;
    if (this.state.history.length === 0) {
      container.innerHTML = `<p class="empty-note">No rounds completed yet. Finish a round to see results here.</p>`;
      return;
    }

    container.replaceChildren();
    for (const item of this.state.history.slice(0, 25)) {
      const row = document.createElement("div");
      row.className = "history-item";

      const left = document.createElement("span");
      left.textContent = `#${item.roundId} \u2022 ${item.handName}`;

      const badge = document.createElement("span");
      badge.className = `history-seat history-seat--${item.winner}`;
      badge.textContent = SEAT_LETTERS[item.winner] || item.winner;

      const right = document.createElement("span");
      right.textContent = item.payout > 0 ? `+${item.payout.toLocaleString()}` : item.myBet > 0 ? `-${item.myBet.toLocaleString()}` : "Watch";

      row.append(left, badge, right);
      container.append(row);
    }
  }

  _renderStatsDialog() {
    const total = this.state.winCounts.red + this.state.winCounts.blue + this.state.winCounts.green;
    const pct = (n) => (total === 0 ? "0%" : `${Math.round((n / total) * 100)}%`);
    this.dom.statRed.textContent = pct(this.state.winCounts.red);
    this.dom.statBlue.textContent = pct(this.state.winCounts.blue);
    this.dom.statGreen.textContent = pct(this.state.winCounts.green);
    const sign = this.state.netProfit > 0 ? "+" : "";
    this.dom.statTotals.textContent = `Total Rounds Played: ${total} \u2022 Net Session P/L: ${sign}${this.state.netProfit.toLocaleString()}`;
  }

  _updateRepeatButton() {
    const canRepeat =
      this.state.phase === "betting" &&
      Boolean(this.state.lastRoundBets) &&
      !this.state.repeatedThisRound;
    this.dom.repeatBtn.disabled = !canRepeat;
  }

  _setBetBoxesDisabled(disabled) {
    for (const box of this.dom.betBoxes) {
      box.disabled = disabled;
    }
  }

  _getMyTotalBet() {
    return SEATS.reduce((sum, s) => sum + this.state.myBets[s], 0);
  }

  showToast(message) {
    this.dom.toast.textContent = message;
    this.dom.toast.hidden = false;
    clearTimeout(this.timers.toastTimeout);
    this.timers.toastTimeout = setTimeout(() => {
      this.dom.toast.hidden = true;
    }, 2200);
  }

  _startPingSimulation() {
    this.timers.pingInterval = setInterval(() => {
      const ms = 32 + Math.floor(Math.random() * 24);
      this.dom.hudPing.textContent = `${ms}ms`;
    }, 3000);
  }

  _clearTimers() {
    if (this.timers.countdown) clearInterval(this.timers.countdown);
    if (this.timers.botInterval) clearInterval(this.timers.botInterval);
    for (const t of this.timers.phaseTimeouts) clearTimeout(t);
    this.timers.countdown = null;
    this.timers.botInterval = null;
    this.timers.phaseTimeouts = [];
  }

  /* =========================================================
     PUBLIC INTEGRATION API FOR YOUR OWN BACKEND
     ========================================================= */
  setBalance(newBalance) {
    this.state.balance = Math.max(0, Number(newBalance) || 0);
    saveBalance(this.state.balance);
    this._renderBalance();
  }

  setPing(ms) {
    clearInterval(this.timers.pingInterval);
    this.dom.hudPing.textContent = `${ms}ms`;
  }

  getSnapshot() {
    return {
      roundId: this.state.roundId,
      phase: this.state.phase,
      timeLeft: this.state.timeLeft,
      balance: this.state.balance,
      myBets: { ...this.state.myBets },
      tableBets: { ...this.state.tableBets },
    };
  }
}

// Auto-boot using optional window.TeenPattiConfig
const game = new TeenPattiGame(window.TeenPattiConfig || {});
window.TeenPattiInstance = game;

if (typeof window !== "undefined") {
  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if ((data.type === "WALLET_INIT" || data.type === "WALLET_UPDATE" || data.type === "GAME_BET_RESULT" || data.type === "GAME_SETTLE_RESULT") && typeof data.balance === "number") {
      const bal = Math.max(0, Math.floor(data.balance));
      if (window.TeenPattiInstance?.state) {
        window.TeenPattiInstance.state.balance = bal;
        window.TeenPattiInstance._renderBalance?.();
      }
    }
  });
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: "GAME_READY" }, "*");
  }
}

if (typeof document !== "undefined") {
  const customBetEl = document.getElementById("custom-bet-input");
  if (customBetEl) {
    customBetEl.addEventListener("input", (e) => {
      const raw = String(e.target.value || "").replace(/\D+/g, "");
      e.target.value = raw;
      const val = Math.floor(Number(raw));
      if (val >= 1 && window.TeenPattiInstance) {
        window.TeenPattiInstance.selectChip(val);
      }
    });
  }
}
