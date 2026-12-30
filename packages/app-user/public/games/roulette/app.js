import {
  RouletteGame,
  formatCompact,
  getNumberColor
} from './roulette-engine.js?v=15';
import { WheelRenderer } from './wheel-renderer.js?v=9';

/**
 * Progressive enhancement fallbacks for native <dialog> features
 * (closedby="any" light dismiss & Invoker Commands commandfor).
 */
function setupDialogFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    }
  }

  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    for (const btn of document.querySelectorAll('button[command="show-modal"][commandfor]')) {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.getAttribute('commandfor'));
        if (target && typeof target.showModal === 'function' && !target.open) {
          target.showModal();
        }
      });
    }
  }

  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  }
}

export function createRouletteApp(customConfig = {}) {
  setupDialogFallbacks();

  const els = {
    wheelCanvas: document.getElementById('rouletteWheel'),
    phaseBanner: document.getElementById('phaseBanner'),
    timerDigits: document.getElementById('timerDigits'),
    timerRing: document.querySelector('.timer-ring'),
    btnTimerSpin: document.getElementById('btnTimerSpin'),
    recentNumbersTrack: document.getElementById('recentNumbersTrack'),
    playerCountLabel: document.getElementById('playerCountLabel'),
    winningPill: document.getElementById('winningPill'),
    winPillNum: document.getElementById('winPillNum'),
    winPillColor: document.getElementById('winPillColor'),
    betCards: [...document.querySelectorAll('.number-cell, .bet-card')],
    chipButtons: [...document.querySelectorAll('.chip-btn')],
    balanceValue: document.getElementById('balanceValue'),
    btnRepeat: document.getElementById('btnRepeat'),
    btnSound: document.getElementById('btnSound'),
    btnSettings: document.getElementById('btnSettings'),
    settingsDialog: document.getElementById('settingsDialog'),
    toggleSound: document.getElementById('toggleSound'),
    toggleBots: document.getElementById('toggleBots'),
    btnBack: document.getElementById('btnBack'),
    resultToast: document.getElementById('resultToast'),
    resultToastNum: document.getElementById('resultToastNum'),
    resultToastText: document.getElementById('resultToastText'),
    historyGrid: document.getElementById('historyGrid')
  };

  const renderer = new WheelRenderer(els.wheelCanvas);
  const MAX_VISIBLE_CHIPS_PER_ZONE = 12;

  function addChipVisual(zoneId, amount) {
    const card = els.betCards.find((c) => c.dataset.zone === zoneId);
    if (!card) return;
    const layer = card.querySelector('.chip-layer');
    if (!layer) return;

    if (layer.children.length >= MAX_VISIBLE_CHIPS_PER_ZONE) {
      layer.firstElementChild?.remove();
    }

    const chip = document.createElement('span');
    chip.className = `table-chip v-${amount}`;
    chip.textContent = formatCompact(amount);

    // Scatter inside middle/outer edges so the central label stays readable
    const leftPct = 14 + Math.random() * 72;
    const topPct = 16 + Math.random() * 68;
    chip.style.left = `${leftPct.toFixed(1)}%`;
    chip.style.top = `${topPct.toFixed(1)}%`;
    layer.appendChild(chip);
  }

  function clearAllChipVisuals() {
    for (const card of els.betCards) {
      card.classList.remove('is-winner');
      const layer = card.querySelector('.chip-layer');
      if (layer) layer.replaceChildren();
    }
  }

  function renderRecentLandscape(history) {
    if (!els.recentNumbersTrack) return;
    const last7 = history.slice(0, 7);
    els.recentNumbersTrack.replaceChildren();

    last7.forEach((num, idx) => {
      const ball = document.createElement('div');
      const color = getNumberColor(num);
      ball.className = `recent-ball is-${color}${idx === 0 ? ' is-new' : ''}`;

      if (idx === 0) {
        const tag = document.createElement('span');
        tag.className = 'new-tag';
        tag.textContent = 'NEW';
        ball.appendChild(tag);
      }

      const numEl = document.createElement('span');
      numEl.className = 'ball-num';
      numEl.textContent = String(num);
      ball.appendChild(numEl);

      els.recentNumbersTrack.appendChild(ball);
    });
  }

  function renderHistoryDialog(history) {
    els.historyGrid.replaceChildren();
    for (const num of history.slice(0, 25)) {
      const chip = document.createElement('span');
      chip.className = `history-chip is-${getNumberColor(num)}`;
      chip.textContent = String(num);
      els.historyGrid.appendChild(chip);
    }
  }

  function showToast(text, num = null) {
    if (num === null) {
      els.resultToastNum.hidden = true;
    } else {
      els.resultToastNum.hidden = false;
      els.resultToastNum.textContent = String(num);
      els.resultToastNum.className = `result-number-badge is-${getNumberColor(num)}`;
    }
    els.resultToastText.textContent = text;
    els.resultToast.hidden = false;
  }

  function hideToast() {
    els.resultToast.hidden = true;
  }

  const game = new RouletteGame({
    initialBalance: 0,
    bettingSeconds: 30,
    simulateTableBets: true,
    ...customConfig,

    onSpinStart(payload) {
      customConfig.onSpinStart?.(payload);
      renderer.spinTo(payload.winningNumber, () => {
        game.completeSpin(payload.winningNumber);
      });
    },

    onError(msg) {
      customConfig.onError?.(msg);
      showToast(msg, null);
      setTimeout(() => {
        if (game.phase === 'BETTING') hideToast();
      }, 1800);
    },

    onStateChange(state, meta) {
      customConfig.onStateChange?.(state, meta);
      if (state.phase === 'RESULT' && state.lastResult && state.lastResult.totalWin > 0 && window._rouletteLastBetRoundId) {
        const rid = window._rouletteLastBetRoundId;
        window._rouletteLastBetRoundId = null;
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'GAME_SETTLE', roundId: rid, winAmount: Math.floor(state.lastResult.totalWin) }, '*');
        }
      }

      if (meta.clearChips) {
        clearAllChipVisuals();
        hideToast();
      }
      if (meta.addedChip) {
        addChipVisual(meta.addedChip.zoneId, meta.addedChip.amount);
      }

      // Phase label if banner element exists
      if (els.phaseBanner) {
        if (state.phase === 'BETTING') {
          els.phaseBanner.textContent = 'Place Your Bets';
        } else if (state.phase === 'SPINNING') {
          els.phaseBanner.textContent = 'Spinning...';
        } else {
          els.phaseBanner.textContent = 'Result';
        }
      }

      // Timer
      els.timerDigits.textContent = String(state.timeLeft).padStart(2, '0');
      els.timerRing.classList.toggle('is-urgent', state.phase === 'BETTING' && state.timeLeft <= 3);

      // Players & Balance
      if (els.playerCountLabel) {
        els.playerCountLabel.textContent = `${state.playerCount} ${state.playerCount === 1 ? 'Player' : 'Players'}`;
      }
      els.balanceValue.textContent = Math.floor(Number(state.balance) || 0).toLocaleString('en-US');

      // Centered 2-Second Full-Screen Result & Win Popup
      if (els.winningPill) {
        const isResult = state.phase === 'RESULT' && Boolean(state.lastResult);
        if (isResult) {
          const roundKey = `${state.roundNumber}-${state.lastResult.winningNumber}`;
          if (els.winningPill.dataset.shownRound !== roundKey) {
            els.winningPill.dataset.shownRound = roundKey;
            const { winningNumber, color, totalWin } = state.lastResult;
            const numColor = color || getNumberColor(winningNumber);
            const titleEl = document.getElementById('winPillTitle');
            const payoutEl = document.getElementById('winPillPayout');

            if (titleEl) {
              titleEl.textContent = totalWin > 0 ? 'YOU WON!' : 'ROUND RESULT';
            }
            if (els.winPillNum) {
              els.winPillNum.textContent = String(winningNumber);
              els.winPillNum.className = `win-pill-ball is-${numColor}`;
            }
            if (els.winPillColor) {
              els.winPillColor.textContent = `${winningNumber} • ${numColor.toUpperCase()}`;
              els.winPillColor.style.color =
                numColor === 'red' ? '#fca5a5' : numColor === 'black' ? '#e2e8f0' : '#86efac';
            }
            if (payoutEl) {
              if (totalWin > 0) {
                payoutEl.textContent = `+${Math.floor(Number(totalWin)).toLocaleString('en-US')} 💎`;
                payoutEl.hidden = false;
              } else {
                payoutEl.textContent = '';
                payoutEl.hidden = true;
              }
            }

            els.winningPill.hidden = false;
            clearTimeout(Number(els.winningPill.dataset.hideTimer || 0));
            const tId = window.setTimeout(() => {
              if (els.winningPill) els.winningPill.hidden = true;
            }, 2000);
            els.winningPill.dataset.hideTimer = String(tId);
          }
        } else {
          els.winningPill.hidden = true;
          delete els.winningPill.dataset.shownRound;
        }
      }

      // Recent winning numbers: last 7 in landscape bar & full history modal
      renderRecentLandscape(state.history);
      renderHistoryDialog(state.history);

      // Sound button & Settings dialog toggles sync
      els.btnSound.setAttribute('aria-pressed', String(state.soundEnabled));
      if (els.toggleSound && els.toggleSound.checked !== state.soundEnabled) {
        els.toggleSound.checked = state.soundEnabled;
      }
      if (els.toggleBots && els.toggleBots.checked !== state.simulateCrowd) {
        els.toggleBots.checked = state.simulateCrowd;
      }

      // Repeat button
      els.btnRepeat.disabled = !state.canRepeat;

      // Selected chip highlight & pointer arrow
      for (const btn of els.chipButtons) {
        const val = Number(btn.dataset.value);
        const active = val === state.selectedChip;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-checked', String(active));
        const wrap = btn.closest('.chip-wrap');
        if (wrap) {
          wrap.classList.toggle('is-selected-wrap', active);
        }
      }

      // Bet cards values & win highlight
      const bettingOpen = state.phase === 'BETTING';
      for (const card of els.betCards) {
        const zone = card.dataset.zone;
        const myAmt = state.myBets[zone] || 0;
        const totalAmt = state.tableBets[zone] || 0;

        const myEl = card.querySelector('.my-bet');
        const totalEl = card.querySelector('.total-bet');
        const multEl = card.querySelector('.bet-mult');
        const badge = card.querySelector('.cell-bet-badge');
        if (multEl && state.zoneMultipliers && state.zoneMultipliers[zone] !== undefined) {
          multEl.textContent = `${state.zoneMultipliers[zone]}X`;
        }
        if (myEl) {
          myEl.textContent = formatCompact(myAmt);
          myEl.classList.toggle('has-bet', myAmt > 0);
        }
        if (totalEl) {
          totalEl.textContent = formatCompact(totalAmt);
        }
        if (badge) {
          if (myAmt > 0) {
            badge.textContent = formatCompact(myAmt);
            badge.classList.add('has-bet');
          } else if (totalAmt > 0) {
            badge.textContent = formatCompact(totalAmt);
            badge.classList.remove('has-bet');
          } else {
            badge.textContent = '';
            badge.classList.remove('has-bet');
          }
        }

        card.disabled = !bettingOpen;
        if (state.lastResult) {
          card.classList.toggle('is-winner', state.lastResult.winningZones.includes(zone));
        }
      }

      // Middle winning number display removed as requested by user;
      // winning number is now exclusively displayed in the top-right #winningPill.
    }
  });

  // Event listeners
  for (const card of els.betCards) {
    card.addEventListener('click', () => {
      const prevBal = game.balance ?? game.state?.balance ?? 0;
      game.placeBet(card.dataset.zone);
      const newBal = game.balance ?? game.state?.balance ?? 0;
      const spent = prevBal - newBal;
      if (spent > 0 && window.parent && window.parent !== window) {
        const rid = 'rl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        window._rouletteLastBetRoundId = rid;
        window.parent.postMessage({ type: 'GAME_BET', roundId: rid, betAmount: spent }, '*');
      }
    });
  }

  for (const btn of els.chipButtons) {
    btn.addEventListener('click', () => {
      game.selectChip(Number(btn.dataset.value));
    });
  }

  els.btnRepeat.addEventListener('click', () => {
    game.repeatLastBets();
  });

  els.btnTimerSpin.addEventListener('click', () => {
    if (game.phase === 'BETTING') {
      game.spinNow();
    }
  });

  els.btnSound.addEventListener('click', () => {
    game.setSoundEnabled(!game.sound.enabled);
  });

  if (els.btnSettings && els.settingsDialog) {
    els.btnSettings.addEventListener('click', () => {
      if (!els.settingsDialog.open && typeof els.settingsDialog.showModal === 'function') {
        els.settingsDialog.showModal();
      }
    });
  }

  if (els.toggleSound) {
    els.toggleSound.addEventListener('change', (e) => {
      game.setSoundEnabled(e.target.checked);
    });
  }

  if (els.toggleBots) {
    els.toggleBots.addEventListener('change', (e) => {
      game.setSimulateTableBets(e.target.checked);
    });
  }

  els.btnBack.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('roulette:back', { detail: game.getSnapshot() }));
    if (typeof customConfig.onExit === 'function') {
      customConfig.onExit(game.getSnapshot());
    } else if (window.history.length > 1) {
      window.history.back();
    } else {
      showToast('Going back...', null);
      setTimeout(() => {
        if (game.phase === 'BETTING') hideToast();
      }, 1200);
    }
  });

  // Resume Web Audio context seamlessly on very first user interaction
  const unlockAudio = () => {
    game.sound._ensureCtx();
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if ((data.type === 'WALLET_INIT' || data.type === 'WALLET_UPDATE' || data.type === 'GAME_BET_RESULT' || data.type === 'GAME_SETTLE_RESULT') && typeof data.balance === 'number') {
      const bal = Math.max(0, Math.floor(data.balance));
      if (game.state) game.state.balance = bal;
      if ('balance' in game) game.balance = bal;
      if (els.balanceValue) els.balanceValue.textContent = Math.floor(Number(bal) || 0).toLocaleString('en-US');
    }
  });
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'GAME_READY' }, '*');
  }

  game.start();
  return game;
}

// Auto-initialize when loaded directly in browser
if (typeof window !== 'undefined') {
  window.createRouletteApp = createRouletteApp;
  if (!window.ROULETTE_MANUAL_INIT) {
    window.rouletteGame = createRouletteApp();
  }
}
