(() => {
  'use strict';

  const SEGMENTS = [
    { type: 'plum', color: 'url(#wedgeDark)' },
    { type: 'watermelon', color: 'url(#wedgeLight)' },
    { type: 'plum', color: 'url(#wedgeDark)' },
    { type: 'watermelon', color: 'url(#wedgeLight)' },
    { type: '99', color: 'url(#wedgePink)' },
    { type: 'plum', color: 'url(#wedgeDark)' },
    { type: 'watermelon', color: 'url(#wedgeLight)' },
    { type: 'plum', color: 'url(#wedgeDark)' },
    { type: 'watermelon', color: 'url(#wedgeLight)' }
  ];

  const MULTIPLIERS = { watermelon: 2, '99': 3, plum: 2 };
  const SEG_ANGLE = 360 / SEGMENTS.length; // 40 deg
  const BET_DURATION = 30;

  const state = {
    balance: 0,
    selectedChip: 100,
    phase: 'betting', // 'betting' | 'spinning' | 'result'
    timeLeft: BET_DURATION,
    wheelAngle: 0,
    soundEnabled: true,
    musicVolume: 100,
    sfxVolume: 50,
    bets: { watermelon: 0, '99': 0, plum: 0 },
    lastBets: { watermelon: 0, '99': 0, plum: 0 },
    pots: { watermelon: 100, '99': 700, plum: 200 },
    history: (() => {
      try {
        const saved = localStorage.getItem('lucky99_result_history');
        const parsed = saved ? JSON.parse(saved) : null;
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 25);
      } catch {}
      return ['plum', '99', 'watermelon', 'watermelon', 'watermelon', '99', 'watermelon', 'plum', '99', '99'];
    })(),
    betHistory: [
      {
        time: '2026-12-22 01:18:11',
        bets: { '99': 0, watermelon: 100, plum: 0 },
        winner: 'plum',
        winAmount: 0
      }
    ]
  };

  // DOM references
  const wheelRotator = document.getElementById('wheel-rotator');
  const hubText = document.getElementById('hub-text');
  const centerHub = document.getElementById('center-hub');
  const balanceText = document.getElementById('balance-text');
  const dialogMyBalance = document.getElementById('dialog-my-balance');
  const resultHistoryEl = document.getElementById('result-history');
  const winBanner = document.getElementById('win-banner');
  const winBannerLabel = document.getElementById('win-banner-label');
  const winBannerAmount = document.getElementById('win-banner-amount');
  const repeatBtn = document.getElementById('btn-repeat');
  const soundBtn = document.getElementById('btn-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');
  const backBtn = document.getElementById('btn-back');
  const pingText = document.getElementById('ping-text');

  const betCards = {
    watermelon: document.querySelector('.bet-card[data-bet="watermelon"]'),
    '99': document.querySelector('.bet-card[data-bet="99"]'),
    plum: document.querySelector('.bet-card[data-bet="plum"]')
  };

  const potEls = {
    watermelon: document.getElementById('pot-watermelon'),
    '99': document.getElementById('pot-99'),
    plum: document.getElementById('pot-plum')
  };

  const myBetEls = {
    watermelon: document.getElementById('mybet-watermelon'),
    '99': document.getElementById('mybet-99'),
    plum: document.getElementById('mybet-plum')
  };

  const chipStackEls = {
    watermelon: document.getElementById('chips-watermelon'),
    '99': document.getElementById('chips-99'),
    plum: document.getElementById('chips-plum')
  };

  // Web Audio Synthesizer for casino sounds
  let audioCtx = null;
  function ensureAudio() {
    if (!state.soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = ensureAudio();
    if (!ctx || state.sfxVolume <= 0) return;
    const scaledGain = gainVal * (state.sfxVolume / 100);
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(scaledGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playChipSound() {
    playTone(1450, 0.06, 'triangle', 0.09);
    playTone(2100, 0.05, 'sine', 0.06, 0.02);
  }

  function playTickSound() {
    playTone(620, 0.035, 'square', 0.04);
  }

  function playWinSound(isJackpot) {
    const notes = isJackpot ? [523, 659, 784, 1046, 1318] : [523, 659, 784];
    notes.forEach((n, i) => playTone(n, 0.22, 'triangle', 0.1, i * 0.08));
  }

  // Format numbers compactly (e.g., 3.2B, 1.5M, 50K)
  function formatCompact(num) {
    if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
    if (num >= 10_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return num.toLocaleString('en-US');
  }

  function chipClassAndLabel(val) {
    if (val >= 50000) return { cls: 'c-50k', label: '50K' };
    if (val >= 10000) return { cls: 'c-10k', label: '10K' };
    if (val >= 1000) return { cls: 'c-1k', label: '1K' };
    if (val >= 500) return { cls: 'c-500', label: '500' };
    return { cls: 'c-100', label: '100' };
  }

  // SVG helpers
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function createSymbolGroup(type) {
    const g = svgEl('g');
    if (type === 'watermelon') {
      const wrap = svgEl('g', { transform: 'rotate(-16) scale(1.22)' });
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 2.5, rx: 22.5, ry: 16, fill: 'url(#melonRind3D)', stroke: '#09360c', 'stroke-width': 1.4 }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: -0.5, rx: 21, ry: 14.5, fill: '#d9fcb8' }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: -2, rx: 18, ry: 12, fill: 'url(#melonRed3D)' }));
      wrap.appendChild(svgEl('ellipse', { cx: -4, cy: -5, rx: 9, ry: 4.5, fill: '#ff9e9e', opacity: 0.35 }));
      [[-8, -3], [-2, -6], [4, -5], [9, -1], [-3, 2], [3, 2]].forEach(([sx, sy]) => {
        wrap.appendChild(svgEl('ellipse', { cx: sx, cy: sy, rx: 1.3, ry: 2.1, fill: '#1c0d07' }));
      });
      g.appendChild(wrap);
    } else if (type === 'plum') {
      const wrap = svgEl('g', { transform: 'scale(1.18)' });
      wrap.appendChild(svgEl('path', {
        d: 'M6 -16 C10 -24 21 -23 23 -14 C16 -10 10 -12 6 -16 Z',
        fill: 'url(#leaf3D)',
        stroke: '#124a10',
        'stroke-width': 1.5
      }));
      wrap.appendChild(svgEl('path', { d: 'M3 -19 C5 -13 3 -9 1 -7', stroke: '#4d260c', 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' }));
      wrap.appendChild(svgEl('ellipse', { cx: 0, cy: 2, rx: 18.5, ry: 16.5, fill: 'url(#plumBody3D)', stroke: '#2c044d', 'stroke-width': 1.5 }));
      wrap.appendChild(svgEl('ellipse', { cx: -6, cy: -4, rx: 4.5, ry: 8, transform: 'rotate(-22 -6 -4)', fill: '#ffffff', opacity: 0.34 }));
      wrap.appendChild(svgEl('circle', { cx: -8.5, cy: -8, r: 2.4, fill: '#ffffff', opacity: 0.72 }));
      g.appendChild(wrap);
    } else {
      // 3D Extruded 99 for the pink wedge
      const wrap = svgEl('g', { transform: 'rotate(180) skewX(-9)' });
      const shadow = svgEl('text', {
        x: 2.5,
        y: 17,
        'text-anchor': 'middle',
        'font-family': 'Impact, Arial Black, sans-serif',
        'font-size': 44,
        'font-weight': 900,
        fill: '#2e034d',
        stroke: '#2e034d',
        'stroke-width': 7.5,
        'stroke-linejoin': 'round'
      });
      shadow.textContent = '99';
      const main = svgEl('text', {
        x: 0,
        y: 14,
        'text-anchor': 'middle',
        'font-family': 'Impact, Arial Black, sans-serif',
        'font-size': 44,
        'font-weight': 900,
        fill: 'url(#num99Grad)',
        stroke: 'url(#num99Gold)',
        'stroke-width': 4.5,
        'paint-order': 'stroke fill',
        'stroke-linejoin': 'round'
      });
      main.textContent = '99';
      wrap.appendChild(shadow);
      wrap.appendChild(main);
      g.appendChild(wrap);
    }
    return g;
  }

  function buildWheel() {
    wheelRotator.innerHTML = '';
    const radius = 178;
    const halfAngleRad = ((SEG_ANGLE / 2) * Math.PI) / 180;

    SEGMENTS.forEach((seg, i) => {
      const centerDeg = i * SEG_ANGLE;
      const startRad = -Math.PI / 2 - halfAngleRad;
      const endRad = -Math.PI / 2 + halfAngleRad;
      const x1 = radius * Math.cos(startRad);
      const y1 = radius * Math.sin(startRad);
      const x2 = radius * Math.cos(endRad);
      const y2 = radius * Math.sin(endRad);

      const wedgeGroup = svgEl('g', { transform: `rotate(${centerDeg})` });
      const path = svgEl('path', {
        d: `M 0 0 L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
        fill: seg.color,
        stroke: '#16357a',
        'stroke-width': 1.5
      });
      wedgeGroup.appendChild(path);

      // Symbol positioned at r = 122 from center
      const iconHolder = svgEl('g', {
        transform: 'translate(0, -122)',
        filter: 'url(#dropShadow3D)'
      });
      iconHolder.appendChild(createSymbolGroup(seg.type));
      wedgeGroup.appendChild(iconHolder);

      wheelRotator.appendChild(wedgeGroup);
    });
  }

  function renderMiniHistoryIcon(type) {
    const svg = svgEl('svg', { viewBox: '-24 -24 48 48' });
    if (type === '99') {
      const t = svgEl('text', {
        x: 0,
        y: 10,
        'text-anchor': 'middle',
        'font-family': 'Impact, Arial Black, sans-serif',
        'font-size': 26,
        'font-weight': 900,
        fill: '#d946ef',
        stroke: '#ffe266',
        'stroke-width': 1.5,
        'paint-order': 'stroke fill',
        'stroke-linejoin': 'round'
      });
      t.textContent = '99';
      svg.appendChild(t);
    } else {
      svg.appendChild(createSymbolGroup(type));
    }
    return svg;
  }

  function renderHistory() {
    resultHistoryEl.innerHTML = '';
    state.history.slice(0, 25).forEach((type, idx) => {
      const item = document.createElement('div');
      item.className = 'history-item';
      item.appendChild(renderMiniHistoryIcon(type));
      if (idx === 0) {
        const badge = document.createElement('span');
        badge.className = 'new-badge';
        badge.textContent = 'NEW';
        item.appendChild(badge);
      }
      resultHistoryEl.appendChild(item);
    });
  }

  function addChipVisual(betType, chipVal) {
    const stack = chipStackEls[betType];
    if (stack.children.length >= 10) return;
    const { cls, label } = chipClassAndLabel(chipVal);
    const chip = document.createElement('div');
    chip.className = `mini-chip ${cls}`;
    chip.textContent = label;
    const left = 12 + Math.random() * 64;
    const top = 26 + Math.random() * 44;
    chip.style.left = `${left}%`;
    chip.style.top = `${top}%`;
    stack.appendChild(chip);
  }

  function updateUI() {
    balanceText.textContent = formatCompact(state.balance);
    if (dialogMyBalance) dialogMyBalance.textContent = formatCompact(state.balance);

    ['watermelon', '99', 'plum'].forEach((k) => {
      potEls[k].textContent = formatCompact(state.pots[k]);
      myBetEls[k].textContent = formatCompact(state.bets[k]);
    });

    const hasLast = state.lastBets.watermelon + state.lastBets['99'] + state.lastBets.plum > 0;
    repeatBtn.disabled = state.phase !== 'betting' || !hasLast;
  }

  let luckyRoundId = 'l99_' + Date.now();
  let luckyBetSeq = 0;
  let lastBetRoundId = null;

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if ((data.type === 'WALLET_INIT' || data.type === 'WALLET_UPDATE') && typeof data.balance === 'number') {
      state.balance = Math.max(0, Math.floor(data.balance));
      updateUI();
    }
    if ((data.type === 'GAME_BET_RESULT' || data.type === 'GAME_SETTLE_RESULT') && data.ok && typeof data.balance === 'number') {
      state.balance = Math.max(0, Math.floor(data.balance));
      updateUI();
    }
  });
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'GAME_READY' }, '*');
  }

  function placeBet(betType, amount = state.selectedChip) {
    if (state.phase !== 'betting') return;
    if (state.balance < amount) {
      hubText.textContent = 'LOW';
      return;
    }
    const betRoundId = luckyRoundId + '_' + (++luckyBetSeq);
    lastBetRoundId = betRoundId;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'GAME_BET', roundId: betRoundId, betAmount: amount }, '*');
    }
    state.balance -= amount;
    state.bets[betType] += amount;
    state.pots[betType] += amount;
    addChipVisual(betType, amount);
    playChipSound();
    updateUI();
  }

  // Simulate other players trickling bets into the pot
  function simulateTableBets() {
    if (state.phase !== 'betting') return;
    const types = ['watermelon', '99', 'plum'];
    const pick = types[Math.floor(Math.random() * types.length)];
    const amounts = [100, 100, 500, 1000];
    state.pots[pick] += amounts[Math.floor(Math.random() * amounts.length)];
    updateUI();
  }

  // Spin physics
  function spinWheel() {
    if (state.phase !== 'betting') return;
    state.phase = 'spinning';
    hubText.textContent = '...';
    winBanner.hidden = true;
    Object.values(betCards).forEach((c) => c.classList.remove('is-winner'));

    const totalCurrentBet = state.bets.watermelon + state.bets['99'] + state.bets.plum;
    if (totalCurrentBet > 0) {
      state.lastBets = { ...state.bets };
    }
    updateUI();

    const targetIdx = Math.floor(Math.random() * SEGMENTS.length);
    const targetMod = (360 - targetIdx * SEG_ANGLE + 360) % 360;
    const currentMod = ((state.wheelAngle % 360) + 360) % 360;
    let deltaToTarget = targetMod - currentMod;
    if (deltaToTarget < 0) deltaToTarget += 360;

    const jitter = (Math.random() - 0.5) * 20; // stay well inside 40deg wedge
    const extraSpins = 6 * 360;
    const startAngle = state.wheelAngle;
    const endAngle = startAngle + extraSpins + deltaToTarget + jitter;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reducedMotion ? 450 : 4400;
    const startTime = performance.now();
    let lastTickStep = Math.floor(startAngle / SEG_ANGLE);

    function frame(now) {
      const t = Math.min(1, (now - startTime) / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3.2);
      state.wheelAngle = startAngle + (endAngle - startAngle) * eased;
      wheelRotator.setAttribute('transform', `rotate(${state.wheelAngle.toFixed(2)})`);

      const currentStep = Math.floor(state.wheelAngle / SEG_ANGLE);
      if (currentStep > lastTickStep) {
        lastTickStep = currentStep;
        if (!reducedMotion) playTickSound();
      }

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        finishRound(SEGMENTS[targetIdx].type);
      }
    }

    requestAnimationFrame(frame);
  }

  function finishRound(winnerType) {
    state.phase = 'result';
    const mult = MULTIPLIERS[winnerType];
    const betWon = state.bets[winnerType];
    const payout = betWon * mult;

    state.balance += payout;
    if (payout > 0 && lastBetRoundId && window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'GAME_SETTLE', roundId: lastBetRoundId, winAmount: Math.floor(payout) }, '*');
    }
    luckyRoundId = 'l99_' + Date.now();
    luckyBetSeq = 0;
    lastBetRoundId = null;
    state.history.unshift(winnerType);
    if (state.history.length > 25) state.history.length = 25;
    try { localStorage.setItem('lucky99_result_history', JSON.stringify(state.history)); } catch {}

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    state.betHistory.unshift({
      time: stamp,
      bets: { ...state.bets },
      winner: winnerType,
      winAmount: payout
    });
    if (state.betHistory.length > 15) state.betHistory.length = 15;
    renderBetHistory();

    betCards[winnerType].classList.add('is-winner');
    // Sync persistent 25-round history from server on load + live socket updates
  fetch('/api/games/lucky-99/state')
    .then((r) => r.json())
    .then((res) => {
      const list = res?.data?.history;
      if (Array.isArray(list) && list.length > 0) {
        state.history = list.map((h) => h.winningSlot).slice(0, 25);
        try { localStorage.setItem('lucky99_result_history', JSON.stringify(state.history)); } catch {}
        renderHistory();
      }
    })
    .catch(() => {});

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'LUCKY99_ROUND_RESULT' && msg.item?.winningSlot) {
      state.history.unshift(msg.item.winningSlot);
      if (state.history.length > 25) state.history.length = 25;
      try { localStorage.setItem('lucky99_result_history', JSON.stringify(state.history)); } catch {}
      renderHistory();
    }
  });

  renderHistory();

    if (payout > 0) {
      winBannerLabel.textContent = winnerType === '99' ? 'LUCKY 99!' : 'YOU WIN!';
      winBannerAmount.textContent = `+${formatCompact(payout)}`;
      winBanner.hidden = false;
      playWinSound(winnerType === '99');
    }

    hubText.textContent = winnerType === '99' ? '99' : mult + 'x';
    updateUI();

    setTimeout(startNextRound, 2600);
  }

  function startNextRound() {
    state.phase = 'betting';
    state.timeLeft = BET_DURATION;
    state.bets = { watermelon: 0, '99': 0, plum: 0 };
    state.pots = { watermelon: 100, '99': 700, plum: 200 };
    Object.values(chipStackEls).forEach((el) => { el.innerHTML = ''; });
    Object.values(betCards).forEach((c) => c.classList.remove('is-winner'));
    winBanner.hidden = true;
    hubText.textContent = String(state.timeLeft);
    updateUI();
  }

  // Event listeners
  document.querySelectorAll('.chip').forEach((chipBtn) => {
    chipBtn.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach((b) => {
        b.classList.remove('is-selected');
        b.setAttribute('aria-checked', 'false');
      });
      chipBtn.classList.add('is-selected');
      chipBtn.setAttribute('aria-checked', 'true');
      state.selectedChip = Number(chipBtn.dataset.value);
      playChipSound();
    });
  });

  Object.entries(betCards).forEach(([type, card]) => {
    card.addEventListener('click', () => placeBet(type));
  });

  repeatBtn.addEventListener('click', () => {
    if (state.phase !== 'betting') return;
    const needed = state.lastBets.watermelon + state.lastBets['99'] + state.lastBets.plum;
    if (needed === 0 || state.balance < needed) return;
    ['watermelon', '99', 'plum'].forEach((t) => {
      if (state.lastBets[t] > 0) placeBet(t, state.lastBets[t]);
    });
  });

  centerHub.addEventListener('click', () => {
    if (state.phase === 'betting') {
      spinWheel();
    }
  });

  soundBtn.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    soundBtn.setAttribute('aria-pressed', String(state.soundEnabled));
    iconSoundOn.hidden = !state.soundEnabled;
    iconSoundOff.hidden = state.soundEnabled;
  });

  backBtn.addEventListener('click', () => {
    if (state.phase === 'spinning') return;
    state.balance = 3_200_000_000;
    startNextRound();
  });

  // Fallback light-dismiss for browsers without <dialog closedby="any">
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
    }
  }

  // Fallback for declarative command="show-modal" / "close" if unsupported
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button[command]');
      if (!btn) return;
      const target = document.getElementById(btn.getAttribute('commandfor'));
      if (!target) return;
      if (btn.getAttribute('command') === 'show-modal') target.showModal();
      if (btn.getAttribute('command') === 'close') target.close();
    });
  }

  // 1-second round countdown & subtle ping/pot updates
  setInterval(() => {
    if (state.phase === 'betting') {
      state.timeLeft -= 1;
      if (state.timeLeft <= 0) {
        spinWheel();
      } else {
        hubText.textContent = String(state.timeLeft);
        if (Math.random() < 0.65) simulateTableBets();
      }
    }
    const ping = 56 + Math.floor(Math.random() * 9);
    pingText.textContent = `${ping}ms`;
  }, 1000);

  // Lucky 99 Pro Modal: Tabs, Setting Sliders, and Bet History
  const betHistoryList = document.getElementById('bet-history-list');
  const musicSlider = document.getElementById('music-slider');
  const musicFill = document.getElementById('music-fill');
  const musicBadge = document.getElementById('music-badge');
  const sfxSlider = document.getElementById('sfx-slider');
  const sfxFill = document.getElementById('sfx-fill');
  const sfxBadge = document.getElementById('sfx-badge');

  function createHistoryPair(type, amount) {
    const pair = document.createElement('span');
    pair.className = 'bh-pair';
    pair.appendChild(renderMiniHistoryIcon(type));
    const val = document.createElement('span');
    val.textContent = formatCompact(amount);
    pair.appendChild(val);
    return pair;
  }

  function renderBetHistory() {
    if (!betHistoryList) return;
    betHistoryList.innerHTML = '';
    state.betHistory.forEach((entry) => {
      const wrap = document.createElement('div');
      wrap.className = 'bet-history-entry';

      const timeEl = document.createElement('div');
      timeEl.className = 'bet-history-time';
      timeEl.textContent = entry.time;
      wrap.appendChild(timeEl);

      const card = document.createElement('div');
      card.className = 'bet-history-card';

      const betRow = document.createElement('div');
      betRow.className = 'bh-row';
      const betLabel = document.createElement('span');
      betLabel.className = 'bh-label';
      betLabel.textContent = 'BET:';
      betRow.appendChild(betLabel);
      betRow.appendChild(createHistoryPair('99', entry.bets['99'] || 0));
      betRow.appendChild(createHistoryPair('watermelon', entry.bets.watermelon || 0));
      betRow.appendChild(createHistoryPair('plum', entry.bets.plum || 0));

      const winRow = document.createElement('div');
      winRow.className = 'bh-row';
      const winLabel = document.createElement('span');
      winLabel.className = 'bh-label';
      winLabel.textContent = 'WIN:';
      winRow.appendChild(winLabel);
      winRow.appendChild(createHistoryPair(entry.winner, entry.winAmount || 0));

      card.appendChild(betRow);
      card.appendChild(winRow);
      wrap.appendChild(card);
      betHistoryList.appendChild(wrap);
    });
  }

  document.querySelectorAll('.pro-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.dataset.tab;
      document.querySelectorAll('.pro-tab').forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.pro-tabpanel').forEach((panel) => {
        panel.hidden = panel.id !== `tab-${target}`;
      });
    });
  });

  if (musicSlider) {
    musicSlider.addEventListener('input', () => {
      state.musicVolume = Number(musicSlider.value);
      musicFill.style.width = `${state.musicVolume}%`;
      musicBadge.style.left = `${state.musicVolume}%`;
      musicBadge.textContent = `${state.musicVolume}%`;
    });
  }

  if (sfxSlider) {
    sfxSlider.addEventListener('input', () => {
      state.sfxVolume = Number(sfxSlider.value);
      sfxFill.style.width = `${state.sfxVolume}%`;
      sfxBadge.style.left = `${state.sfxVolume}%`;
      sfxBadge.textContent = `${state.sfxVolume}%`;
    });
  }

  // Initialize
  buildWheel();
  // Sync persistent 25-round history from server on load + live socket updates
  fetch('/api/games/lucky-99/state')
    .then((r) => r.json())
    .then((res) => {
      const list = res?.data?.history;
      if (Array.isArray(list) && list.length > 0) {
        state.history = list.map((h) => h.winningSlot).slice(0, 25);
        try { localStorage.setItem('lucky99_result_history', JSON.stringify(state.history)); } catch {}
        renderHistory();
      }
    })
    .catch(() => {});

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'LUCKY99_ROUND_RESULT' && msg.item?.winningSlot) {
      state.history.unshift(msg.item.winningSlot);
      if (state.history.length > 25) state.history.length = 25;
      try { localStorage.setItem('lucky99_result_history', JSON.stringify(state.history)); } catch {}
      renderHistory();
    }
  });

  renderHistory();
  renderBetHistory();
  updateUI();
})();

(function initLucky99BigWinners() {
  const listEl = document.getElementById('lucky99-winner-list');
  if (!listEl) return;
  const avClasses = ['av-mia', 'av-ava', 'av-david', 'av-emily', 'av-michael'];

  async function loadBigWinners() {
    try {
      const res = await fetch('/api/games/lucky-99/winners');
      const json = await res.json();
      const rows = Array.isArray(json?.data) ? json.data : [];
      if (rows.length === 0) {
        listEl.innerHTML = '<li class="winner-row" style="justify-content:center;opacity:0.7;">No big winners yet. Play to be #1!</li>';
        return;
      }
      listEl.innerHTML = rows
        .slice(0, 10)
        .map((w, idx) => {
          const rank = idx + 1;
          const initial = String(w.nickname || 'P').charAt(0).toUpperCase();
          const avClass = avClasses[idx % avClasses.length];
          return `
            <li class="winner-row">
              <span class="winner-rank rank-num">${rank}</span>
              <span class="winner-avatar ${avClass}" aria-hidden="true">${initial}</span>
              <span class="winner-name">${String(w.nickname || 'Player').replace(/</g, '&lt;')}</span>
              <span class="winner-prize"><span class="winner-coin" aria-hidden="true"><svg viewBox="0 0 24 24" class="diamond-icon"><use href="#bal-diamond"/></svg></span>${Math.floor(Number(w.amount) || 0)}</span>
            </li>
          `;
        })
        .join('');
    } catch {
      listEl.innerHTML = '<li class="winner-row" style="justify-content:center;opacity:0.7;">Unable to load winners</li>';
    }
  }

  loadBigWinners();
  const dlg = document.getElementById('players-dialog');
  if (dlg) {
    new MutationObserver(() => {
      if (dlg.hasAttribute('open')) loadBigWinners();
    }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
  }
})();
