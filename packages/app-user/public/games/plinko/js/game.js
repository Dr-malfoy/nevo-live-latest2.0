/**
 * Plinko Game Controller
 * Manages UI interactions, bet logic, auto-dropping, diamond balance,
 * history tracking, and event binding.
 */

class PlinkoGame {
  constructor() {
    this.betAmount = PLINKO_CONFIG.defaults.betAmount;
    this.minBet = PLINKO_CONFIG.defaults.minBet;
    this.maxBet = PLINKO_CONFIG.defaults.maxBet;
    this.rows = PLINKO_CONFIG.defaults.rows;
    this.risk = PLINKO_CONFIG.defaults.risk;
    window.plinkoRiskLevel = this.risk;

    this.isAutoDropping = false;
    this.autoDropIntervalId = null;
    this.autoDropCounter = 0;
    this.holdTimer = null;
    this.isHolding = false;

    this.mineHistory = [];
    try {
      const saved = localStorage.getItem('plinko_player_history');
      const parsed = saved ? JSON.parse(saved) : [];
      this.playerHistory = Array.isArray(parsed) ? parsed.slice(0, 25) : [];
    } catch {
      this.playerHistory = [];
    }
    this.currentFeedTab = 'Player'; // 'Player' | 'Multiple'

    this.initDOM();
    this.initPhysics();
    this.bindEvents();
    this.updateUI();
    this.renderPlayerFeed();
    this.startPingSimulation();
    this.startLiveFeedSimulation();
  }

  initDOM() {
    this.canvas = document.getElementById('plinko-canvas');
    this.balanceEl = document.getElementById('diamond-balance');
    this.betAmountEl = document.getElementById('bet-amount-value');
    this.betMinusBtn = document.getElementById('btn-bet-minus');
    this.betPlusBtn = document.getElementById('btn-bet-plus');
    this.riskBtn = document.getElementById('btn-risk-level');
    this.rowBtns = document.querySelectorAll('.btn-row-select');
    this.startBtn = document.getElementById('btn-start-drop');
    this.pingEl = document.getElementById('ping-value');
    this.mineListEl = document.getElementById('mine-history-list');
    this.playerFeedListEl = document.getElementById('player-feed-list');
    this.soundBtn = document.getElementById('btn-sound-toggle');
    this.helpBtn = document.getElementById('btn-help');
    this.recordsBtn = document.getElementById('btn-records');
    this.backBtn = document.getElementById('btn-back');
    this.trophyBtn = document.getElementById('btn-trophy');
    this.depositBtn = document.getElementById('btn-add-diamonds');
  }

  initPhysics() {
    this.physics = new PlinkoPhysics(this.canvas, {
      onBucketLand: (bucketIndex, metadata, bucket) => {
        this.onBallLanded(bucketIndex, metadata, bucket);
      },
      onPegHit: (peg, depthRatio) => {
        window.plinkoAudio.playPegBounce(depthRatio);
      }
    });

    this.physics.setRows(this.rows);

    window.addEventListener('resize', () => {
      if (this.physics) this.physics.resize();
    });
  }

  bindEvents() {
    // Bet controls
    this.betMinusBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      this.adjustBet(-1);
    });

    this.betPlusBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      this.adjustBet(1);
    });

    // Row selector
    this.rowBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        window.plinkoAudio.playClick();
        const r = parseInt(btn.getAttribute('data-rows'), 10);
        this.setRows(r);
      });
    });

    // Risk level toggle (Regular -> High -> Low -> Regular)
    this.riskBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      const risks = ['regular', 'high', 'low'];
      const nextIdx = (risks.indexOf(this.risk) + 1) % risks.length;
      this.setRisk(risks[nextIdx]);
    });

    // Start Button: Single Drop on Click, Auto Drop on Hold / Toggle
    let lastTouchTime = 0;

    const handleStartPress = (e) => {
      if (e.type === 'touchstart') {
        lastTouchTime = Date.now();
      } else if (Date.now() - lastTouchTime < 600) {
        return;
      }
      this.isHolding = false;
      this.holdTimer = setTimeout(() => {
        this.isHolding = true;
        this.toggleAutoDrop(true);
      }, 500);
    };

    const handleStartRelease = (e) => {
      if (e.type === 'touchend') {
        lastTouchTime = Date.now();
        if (e.cancelable) e.preventDefault();
      } else if (Date.now() - lastTouchTime < 600) {
        return;
      }
      clearTimeout(this.holdTimer);
      if (!this.isHolding) {
        if (this.isAutoDropping) {
          this.toggleAutoDrop(false);
        } else {
          this.triggerDrop();
        }
      }
      this.isHolding = false;
    };

    this.startBtn.addEventListener('mousedown', handleStartPress);
    this.startBtn.addEventListener('mouseup', handleStartRelease);
    this.startBtn.addEventListener('touchstart', handleStartPress, { passive: true });
    this.startBtn.addEventListener('touchend', handleStartRelease);

    // Audio Mute toggle
    this.soundBtn.addEventListener('click', () => {
      const isMuted = window.plinkoAudio.toggleMute();
      this.updateSoundIcon(isMuted);
    });
    this.updateSoundIcon(window.plinkoAudio.muted);

    // Header buttons
    this.backBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      window.PlinkoSDK.exitGame();
    });

    this.depositBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'GAME_RECHARGE' }, '*');
      } else {
        window.location.href = '/recharge';
      }
    });

    this.helpBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      this.openModal('modal-help');
    });

    this.recordsBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      this.renderFullRecords();
      this.openModal('modal-records');
    });

    this.trophyBtn.addEventListener('click', () => {
      window.plinkoAudio.playClick();
      this.openModal('modal-leaderboard');
    });

    // Feed tab toggle (Player vs Multiple)
    const tabPlayer = document.getElementById('tab-feed-player');
    const tabMultiple = document.getElementById('tab-feed-multiple');
    if (tabPlayer && tabMultiple) {
      tabPlayer.addEventListener('click', () => {
        this.currentFeedTab = 'Player';
        tabPlayer.classList.add('active');
        tabMultiple.classList.remove('active');
        this.renderPlayerFeed();
      });
      tabMultiple.addEventListener('click', () => {
        this.currentFeedTab = 'Multiple';
        tabMultiple.classList.add('active');
        tabPlayer.classList.remove('active');
        this.renderPlayerFeed();
      });
    }

    // Modal Close buttons
    document.querySelectorAll('.modal-close-btn, .modal-backdrop').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target === el) {
          document.querySelectorAll('.game-modal').forEach(m => m.classList.remove('active'));
        }
      });
    });

    // SDK balance change listener
    window.PlinkoSDK.on('balanceChange', () => {
      this.updateUI();
    });
  }

  adjustBet(direction) {
    let step = 100;
    if (this.betAmount >= 50000) step = 10000;
    else if (this.betAmount >= 10000) step = 2000;
    else if (this.betAmount >= 2000) step = 500;
    else if (this.betAmount >= 500) step = 100;
    else step = 20;

    let newBet = this.betAmount + direction * step;
    newBet = Math.max(this.minBet, Math.min(this.maxBet, newBet));
    this.betAmount = newBet;
    this.updateUI();
  }

  setRows(r) {
    if (this.rows === r) return;
    this.rows = r;
    this.rowBtns.forEach(btn => {
      const btnRows = parseInt(btn.getAttribute('data-rows'), 10);
      btn.classList.toggle('active', btnRows === r);
    });
    this.physics.setRows(r);
  }

  setRisk(risk) {
    this.risk = risk;
    window.plinkoRiskLevel = risk;
    this.riskBtn.innerText = risk.toUpperCase();
    this.physics.drawBuckets(this.physics.ctx);
  }

  triggerDrop() {
    // Check if player has enough diamonds
    const success = window.PlinkoSDK.deductBet(this.betAmount);
    if (!success) {
      this.showToast('💎 Not enough diamonds! Please recharge.');
      if (this.isAutoDropping) {
        this.toggleAutoDrop(false);
      }
      return false;
    }

    window.plinkoAudio.playDrop();

    // Spawn ball with bet metadata
    this.physics.dropBall({
      betAmount: this.betAmount,
      rows: this.rows,
      risk: this.risk,
      dropTime: Date.now()
    });

    this.updateUI();
    return true;
  }

  toggleAutoDrop(forceState) {
    const newState = forceState !== undefined ? forceState : !this.isAutoDropping;
    if (this.isAutoDropping === newState) return;

    this.isAutoDropping = newState;

    if (this.isAutoDropping) {
      this.autoDropCounter = 0;
      this.startBtn.classList.add('auto-active');
      this.updateAutoButtonUI();

      // Start first drop immediately
      this.triggerDrop();
      this.autoDropCounter++;
      this.updateAutoButtonUI();

      this.autoDropIntervalId = setInterval(() => {
        if (!this.isAutoDropping) return;
        const dropped = this.triggerDrop();
        if (dropped) {
          this.autoDropCounter++;
          this.updateAutoButtonUI();
        }
      }, PLINKO_CONFIG.defaults.autoDropInterval);
    } else {
      clearInterval(this.autoDropIntervalId);
      this.autoDropIntervalId = null;
      this.startBtn.classList.remove('auto-active');
      this.startBtn.innerHTML = `<span>START</span><span class="subtext">HOLD FOR AUTO</span>`;
    }
  }

  updateAutoButtonUI() {
    this.startBtn.innerHTML = `<span>AUTO</span><span class="auto-count">${this.autoDropCounter}</span>`;
  }

  onBallLanded(bucketIndex, metadata, bucket) {
    const betAmount = metadata && metadata.betAmount ? metadata.betAmount : this.betAmount;
    const currentMultipliers = PLINKO_CONFIG.multipliers[this.rows][this.risk];
    const multiplier = currentMultipliers[bucketIndex] !== undefined ? currentMultipliers[bucketIndex] : 1;

    // Process winnings in diamond wallet
    const winAmount = window.PlinkoSDK.processWin(betAmount, multiplier, bucketIndex);

    // Audio FX
    window.plinkoAudio.playBucketHit(multiplier);
    if (multiplier >= 2) {
      window.plinkoAudio.playDiamondChime();
    }

    // Add to "Mine" recent history
    this.addMineHistory({
      multiplier: multiplier,
      betAmount: betAmount,
      winAmount: winAmount,
      timestamp: Date.now()
    });

    // Add to player feed
    this.addPlayerFeedItem({
      user: 'You',
      multiplier: multiplier,
      winAmount: winAmount,
      isMine: true
    });

    this.updateUI();
  }

  addMineHistory(item) {
    this.mineHistory.unshift(item);
    if (this.mineHistory.length > 10) this.mineHistory.pop();
    this.renderMineHistory();
  }

  renderMineHistory() {
    if (!this.mineListEl) return;
    this.mineListEl.innerHTML = '';

    this.mineHistory.forEach((item, index) => {
      const color = PLINKO_CONFIG.getSlotColor(item.multiplier, this.rows, this.risk);
      const badge = document.createElement('div');
      badge.className = 'mine-badge' + (index === 0 ? ' is-new' : '');
      badge.style.backgroundColor = color.bg;
      badge.style.color = color.text;

      const newLabel = index === 0 ? '<span class="new-tag">NEW</span>' : '';
      badge.innerHTML = `${newLabel}<span>${item.multiplier}x</span>`;
      this.mineListEl.appendChild(badge);
    });
  }

  addPlayerFeedItem(item) {
    this.playerHistory.unshift(item);
    if (this.playerHistory.length > 25) this.playerHistory.pop();
    try {
      localStorage.setItem('plinko_player_history', JSON.stringify(this.playerHistory));
    } catch {}
    this.renderPlayerFeed();
  }

  renderPlayerFeed() {
    if (!this.playerFeedListEl) return;
    this.playerFeedListEl.innerHTML = '';

    const list = this.currentFeedTab === 'Player' 
      ? this.playerHistory.filter(i => i.isMine)
      : this.playerHistory;

    list.slice(0, 25).forEach(item => {
      const row = document.createElement('div');
      row.className = 'feed-row';
      const multColor = PLINKO_CONFIG.getSlotColor(item.multiplier, this.rows, this.risk);
      row.innerHTML = `
        <span class="feed-user">${item.user}</span>
        <span class="feed-mult" style="color: ${multColor.bg}; font-weight:bold;">${item.multiplier}x</span>
      `;
      this.playerFeedListEl.appendChild(row);
    });
  }

  startLiveFeedSimulation() {
    // Load persistent global last-25 Plinko rounds from server
    fetch('/api/games/plinko/history')
      .then((r) => r.json())
      .then((res) => {
        const list = res?.data;
        if (Array.isArray(list) && list.length > 0) {
          this.playerHistory = list.slice(0, 25).map((d) => ({
            user: d.username || 'Player',
            multiplier: Number(d.multiplier) || 0,
            winAmount: Number(d.winAmount) || 0,
            isMine: false,
          }));
          try {
            localStorage.setItem('plinko_player_history', JSON.stringify(this.playerHistory));
          } catch {}
          this.renderPlayerFeed();
        }
      })
      .catch(() => {});

    // Listen for real-time global multiplayer drops from the host app
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'PLINKO_GLOBAL_DROP' || data.type === 'GAME_FEED') {
        const item = data.item;
        if (!item || item.isMine) return;
        this.addPlayerFeedItem({
          user: item.username || item.nickname || 'Player',
          multiplier: Number(item.multiplier) || 0,
          winAmount: Number(item.winAmount) || 0,
          isMine: false,
        });
      }
    });
  }

  startPingSimulation() {
    const updatePing = () => {
      const pings = [32, 34, 40, 48, 65, 110, 203, 38];
      const p = pings[Math.floor(Math.random() * pings.length)];
      if (this.pingEl) {
        this.pingEl.innerText = `${p}ms`;
        const color = p < 80 ? '#00e676' : p < 150 ? '#ffb300' : '#ff5252';
        this.pingEl.style.color = color;
      }
      setTimeout(updatePing, 4000 + Math.random() * 3000);
    };
    updatePing();
  }

  updateUI() {
    const diamonds = window.PlinkoSDK.getDiamondBalance();
    if (this.balanceEl) {
      this.balanceEl.innerText = this.formatNumber(diamonds);
    }
    if (this.betAmountEl) {
      this.betAmountEl.innerText = this.formatNumber(this.betAmount);
    }
    const customInput = document.getElementById('plinko-custom-bet');
    if (customInput && Number(customInput.value) !== this.betAmount) {
      customInput.value = String(this.betAmount);
    }
  }

  updateSoundIcon(isMuted) {
    if (this.soundBtn) {
      this.soundBtn.innerHTML = isMuted 
        ? `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>`
        : `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>`;
    }
  }

  openDepositModal() {
    // If running in an integrated app, notify host app to show native store
    window.PlinkoSDK.requestDeposit();
    this.openModal('modal-deposit');
  }

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('active');
  }

  closeModals() {
    document.querySelectorAll('.game-modal').forEach(m => m.classList.remove('active'));
  }

  renderFullRecords() {
    const recordsList = document.getElementById('full-records-list');
    if (!recordsList) return;
    recordsList.innerHTML = '';

    if (this.mineHistory.length === 0) {
      recordsList.innerHTML = '<div class="empty-state">No drops yet. Tap START to play!</div>';
      return;
    }

    this.mineHistory.forEach(item => {
      const row = document.createElement('div');
      row.className = 'record-item';
      const profit = item.winAmount - item.betAmount;
      const profitColor = profit >= 0 ? '#00e676' : '#ff5252';
      row.innerHTML = `
        <div class="record-time">${new Date(item.timestamp).toLocaleTimeString()}</div>
        <div class="record-bet">Bet: ${this.formatNumber(item.betAmount)} 💎</div>
        <div class="record-mult">${item.multiplier}x</div>
        <div class="record-profit" style="color: ${profitColor}">${profit >= 0 ? '+' : ''}${this.formatNumber(profit)} 💎</div>
      `;
      recordsList.appendChild(row);
    });
  }

  showToast(message) {
    let toast = document.getElementById('plinko-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'plinko-toast';
      document.body.appendChild(toast);
    }
    toast.innerText = message;
    toast.className = 'toast-show';
    setTimeout(() => {
      toast.className = '';
    }, 2400);
  }

  formatNumber(num) {
    return Number(num).toLocaleString('en-US');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.plinkoGame = new PlinkoGame();
});

if (typeof document !== 'undefined') {
  const pInput = document.getElementById('plinko-custom-bet');
  if (pInput) {
    pInput.addEventListener('input', (e) => {
      const raw = String(e.target.value || '').replace(/\D+/g, '');
      e.target.value = raw;
      const val = Math.floor(Number(raw));
      if (val >= 1 && window.plinkoGame) {
        window.plinkoGame.betAmount = val;
        if (window.plinkoGame.betAmountEl) window.plinkoGame.betAmountEl.innerText = window.plinkoGame.formatNumber(val);
      }
    });
  }
}
