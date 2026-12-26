/**
 * Plinko Bridge SDK
 * Seamless integration layer for Flutter, React Native, Android WebView, 
 * iOS WKWebView, and Web/Iframe applications.
 */

class PlinkoBridgeSDK {
  constructor() {
    this.handlers = {
      bet: [],
      win: [],
      exit: [],
      deposit: [],
      balanceChange: [],
      error: []
    };

    this.diamonds = 0;
    this.pendingRounds = [];
    this.initMessageListeners();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'GAME_READY' }, '*');
    }
  }

  initStorage() {
    const saved = localStorage.getItem('plinko_diamonds');
    if (saved !== null && !isNaN(Number(saved))) {
      this.diamonds = Number(saved);
    }
  }

  saveDiamonds(amount) {
    this.diamonds = Math.max(0, Math.floor(amount));
    localStorage.setItem('plinko_diamonds', this.diamonds);
    this.emit('balanceChange', { diamonds: this.diamonds });
    this.sendToHostApp('BALANCE_CHANGED', { diamonds: this.diamonds });
  }

  getDiamondBalance() {
    return this.diamonds;
  }

  setDiamondBalance(amount) {
    this.saveDiamonds(amount);
    if (window.plinkoGame) {
      window.plinkoGame.updateUI();
    }
  }

  addDiamonds(amount) {
    if (window.parent && window.parent !== window) {
      if (this.pendingRounds.length > 0) {
        const roundId = this.pendingRounds.shift();
        window.parent.postMessage({ type: 'GAME_SETTLE', roundId, winAmount: Math.floor(amount) }, '*');
      }
      return;
    }
    this.saveDiamonds(this.diamonds + amount);
    if (window.plinkoGame) {
      window.plinkoGame.updateUI();
    }
  }

  /**
   * Deduct diamonds for a bet
   * Returns true if balance was sufficient, false otherwise
   */
  deductBet(betAmount) {
    if (this.diamonds < betAmount) {
      this.emit('error', { code: 'INSUFFICIENT_DIAMONDS', message: 'Not enough diamonds!' });
      this.sendToHostApp('ERROR', { code: 'INSUFFICIENT_DIAMONDS', message: 'Not enough diamonds!' });
      return false;
    }

    const roundId = 'pl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    this.pendingRounds.push(roundId);
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'GAME_BET', roundId, betAmount }, '*');
    }

    this.saveDiamonds(this.diamonds - betAmount);
    this.emit('bet', {
      betAmount: betAmount,
      remainingDiamonds: this.diamonds,
      timestamp: Date.now()
    });

    this.sendToHostApp('BET_PLACED', {
      betAmount: betAmount,
      remainingDiamonds: this.diamonds,
      timestamp: Date.now()
    });

    return true;
  }

  /**
   * Credit win amount
   */
  processWin(betAmount, multiplier, bucketIndex) {
    const winAmount = Math.floor(betAmount * multiplier);
    this.saveDiamonds(this.diamonds + winAmount);

    const winPayload = {
      betAmount: betAmount,
      multiplier: multiplier,
      winAmount: winAmount,
      balance: this.diamonds,
      bucketIndex: bucketIndex,
      timestamp: Date.now()
    };

    this.emit('win', winPayload);
    this.sendToHostApp('WIN_RESULT', winPayload);

    return winAmount;
  }

  /**
   * Exit game event (triggered by back button)
   */
  exitGame() {
    this.emit('exit', { timestamp: Date.now() });
    this.sendToHostApp('EXIT_GAME', { timestamp: Date.now() });
  }

  /**
   * Request deposit screen (triggered by (+) button)
   */
  requestDeposit() {
    this.emit('deposit', { balance: this.diamonds, timestamp: Date.now() });
    this.sendToHostApp('OPEN_DEPOSIT', { balance: this.diamonds, timestamp: Date.now() });
  }

  // Event Subscription
  on(event, callback) {
    if (this.handlers[event]) {
      this.handlers[event].push(callback);
    }
    return this;
  }

  off(event, callback) {
    if (this.handlers[event]) {
      this.handlers[event] = this.handlers[event].filter(cb => cb !== callback);
    }
    return this;
  }

  emit(event, data) {
    if (this.handlers[event]) {
      this.handlers[event].forEach(cb => {
        try {
          cb(data);
        } catch (e) {
          console.error(`Error in Plinko SDK event handler [${event}]:`, e);
        }
      });
    }
  }

  /**
   * Send data to parent application across different environments:
   * 1. React Native WebView
   * 2. Flutter InAppWebView / Flutter JavaScriptChannel
   * 3. Android Native JavascriptInterface
   * 4. iOS WKScriptMessageHandler
   * 5. Parent iframe or window.opener
   */
  sendToHostApp(action, payload) {
    const message = {
      source: 'PLINKO_GAME',
      action: action,
      data: payload,
      timestamp: Date.now()
    };

    const jsonString = JSON.stringify(message);

    // 1. React Native WebView
    if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      window.ReactNativeWebView.postMessage(jsonString);
    }

    // 2. Flutter (inappwebview or JavaScriptChannel)
    if (window.flutter_inappwebview && typeof window.flutter_inappwebview.callHandler === 'function') {
      window.flutter_inappwebview.callHandler('plinko_message', message);
    } else if (window.FlutterBridge && typeof window.FlutterBridge.postMessage === 'function') {
      window.FlutterBridge.postMessage(jsonString);
    }

    // 3. Android Native Bridge
    if (window.AndroidPlinko && typeof window.AndroidPlinko.onEvent === 'function') {
      window.AndroidPlinko.onEvent(jsonString);
    }

    // 4. iOS WKWebView MessageHandler
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.plinkoHandler) {
      window.webkit.messageHandlers.plinkoHandler.postMessage(message);
    }

    // 5. Parent Window / Iframe
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(message, '*');
    }
  }

  /**
   * Listen for incoming commands from parent app via postMessage
   */
  initMessageListeners() {
    window.addEventListener('message', (event) => {
      try {
        let msg = event.data;
        if (typeof msg === 'string') {
          try { msg = JSON.parse(msg); } catch (e) { return; }
        }

        if (!msg || typeof msg !== 'object') return;

        switch (msg.action || msg.type) {
          case 'WALLET_INIT':
          case 'WALLET_UPDATE':
          case 'GAME_BET_RESULT':
          case 'GAME_SETTLE_RESULT':
            if (typeof msg.balance === 'number') {
              this.setDiamondBalance(msg.balance);
            }
            break;

          case 'SET_DIAMONDS':
            if (typeof msg.amount === 'number') {
              this.setDiamondBalance(msg.amount);
            }
            break;

          case 'ADD_DIAMONDS':
            if (typeof msg.amount === 'number') {
              this.addDiamonds(msg.amount);
            }
            break;

          case 'MUTE_AUDIO':
            if (window.plinkoAudio) window.plinkoAudio.setMuted(true);
            break;

          case 'UNMUTE_AUDIO':
            if (window.plinkoAudio) window.plinkoAudio.setMuted(false);
            break;

          case 'TRIGGER_DROP':
            if (window.plinkoGame) window.plinkoGame.triggerDrop();
            break;

          case 'GET_STATE':
            this.sendToHostApp('CURRENT_STATE', {
              diamonds: this.diamonds,
              betAmount: window.plinkoGame ? window.plinkoGame.betAmount : 1000,
              rows: window.plinkoGame ? window.plinkoGame.rows : 16,
              risk: window.plinkoRiskLevel || 'regular'
            });
            break;
        }
      } catch (e) {
        console.error('Error processing host message:', e);
      }
    });
  }
}

window.PlinkoSDK = new PlinkoBridgeSDK();
