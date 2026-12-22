# Plinko Arcade - Diamond Edition 💎

An arcade casino Plinko mobile game designed specifically for seamless integration into mobile apps (**Flutter, React Native, Android WebView, iOS WKWebView, or Web**). Built with high-performance Canvas 2D physics, procedural Web Audio sound synthesis, and a **Diamond (💎) balance economy**.

---

## 📸 Screenshots & UI Design
Faithfully matches the reference mobile arcade interface:
- **Diamond Balance Bar**: Formatted diamonds (e.g. `26,932,300`), shiny diamond icon 💎, quick deposit `(+)` button.
- **Dynamic Ping**: Live network latency indicator (`34ms`, `40ms`, `110ms`, `203ms`).
- **Interactive Peg Board**: Supports **12, 14, and 16 rows**. White pins light up with glowing blooms upon collision.
- **Glowing Magenta Balls**: Vibrantly glowing balls with physics motion trails.
- **Side Panels**:
  - Left: "Player" / "Multiple" live drop feed.
  - Right: "Mine" vertical history stack showing recent multipliers (`NEW 0.6x`, `2x`, `33x`, etc.).
- **Multiplier Buckets**: Vibrant rainbow gradient buckets matching original multipliers for 12, 14, and 16 rows.
- **Controls**: Bet amount stepper, Risk Level toggle (`REGULAR`, `LOW`, `HIGH`), Row selector, and `START` (Hold for `AUTO`).

---

## 🚀 Quick Start / How to Run Locally

You can open `index.html` directly in any browser, or run a lightweight local server:

```bash
# Using Python
python -m http.server 8080

# Or using Node.js / npx
npx serve .
```

Then visit:
- Game: `http://localhost:8080/index.html`
- Integration Test Console: `http://localhost:8080/test-integration.html`

---

## 📱 App Integration Guide (মোবাইল অ্যাপে যেভাবে ইন্টিগ্রেট করবেন)

### 1. Flutter Integration (`flutter_inappwebview`)

Put the game files in your `assets/plinko/` directory and enable them in `pubspec.yaml`:

```yaml
flutter:
  assets:
    - assets/plinko/
    - assets/plinko/css/
    - assets/plinko/js/
```

In your Flutter Widget:

```dart
import 'package:flutter/material.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';

class PlinkoGameScreen extends StatefulWidget {
  final int userDiamonds;
  const PlinkoGameScreen({Key? key, required this.userDiamonds}) : super(key: key);

  @override
  _PlinkoGameScreenState createState() => _PlinkoGameScreenState();
}

class _PlinkoGameScreenState extends State<PlinkoGameScreen> {
  InAppWebViewController? webViewController;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: InAppWebView(
          initialFile: "assets/plinko/index.html",
          initialOptions: InAppWebViewGroupOptions(
            crossPlatform: InAppWebViewOptions(
              transparentBackground: true,
              useShouldOverrideUrlLoading: true,
            ),
          ),
          onWebViewCreated: (controller) {
            webViewController = controller;

            // Listen for events from Plinko Game
            controller.addJavaScriptHandler(
              handlerName: 'plinko_message',
              callback: (args) {
                var message = args[0];
                var action = message['action'];
                var data = message['data'];

                if (action == 'BET_PLACED') {
                  int betAmount = data['betAmount'];
                  // TODO: Deduct diamonds from user profile in your backend
                  print("Bet placed: $betAmount diamonds");
                } 
                else if (action == 'WIN_RESULT') {
                  int winAmount = data['winAmount'];
                  double multiplier = data['multiplier'];
                  // TODO: Credit diamonds to user profile in your backend
                  print("Win: $winAmount diamonds ($multiplier x)");
                } 
                else if (action == 'OPEN_DEPOSIT') {
                  // Open native diamond recharge / store modal
                  Navigator.pushNamed(context, '/diamond-store');
                } 
                else if (action == 'EXIT_GAME') {
                  // Close game and return
                  Navigator.pop(context);
                }
              },
            );
          },
          onLoadStop: (controller, url) {
            // Set user's initial diamond balance from your app database
            controller.evaluateJavascript(
              source: "window.PlinkoSDK.setDiamondBalance(${widget.userDiamonds});"
            );
          },
        ),
      ),
    );
  }
}
```

---

### 2. React Native Integration (`react-native-webview`)

```tsx
import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

export default function PlinkoScreen({ navigation, userDiamonds }) {
  const webViewRef = useRef(null);

  const handleMessage = (event) => {
    try {
      const { action, data } = JSON.parse(event.nativeEvent.data);

      switch (action) {
        case 'BET_PLACED':
          console.log('Bet placed:', data.betAmount);
          // Backend API call: deduct diamonds
          break;

        case 'WIN_RESULT':
          console.log('Won diamonds:', data.winAmount, 'Multiplier:', data.multiplier);
          // Backend API call: award diamonds
          break;

        case 'OPEN_DEPOSIT':
          // Open React Native modal or navigate to in-app purchase
          navigation.navigate('DiamondStore');
          break;

        case 'EXIT_GAME':
          navigation.goBack();
          break;
      }
    } catch (e) {
      console.error(e);
    }
  };

  const onLoadEnd = () => {
    // Send user's diamond balance into game
    webViewRef.current?.postMessage(
      JSON.stringify({ action: 'SET_DIAMONDS', amount: userDiamonds })
    );
  };

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        source={{ uri: 'https://your-domain.com/plinko/index.html' }} // or local html
        onMessage={handleMessage}
        onLoadEnd={onLoadEnd}
        allowsInlineMediaPlayback
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1438' }
});
```

---

### 3. Android Native (`WebView` + `JavascriptInterface`)

```kotlin
class PlinkoActivity : AppCompatActivity() {
    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_plinko)

        webView = findViewById(R.id.plinkoWebView)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true

        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun onEvent(jsonStr: String) {
                val json = JSONObject(jsonStr)
                val action = json.getString("action")
                val data = json.getJSONObject("data")

                runOnUiThread {
                    when (action) {
                        "BET_PLACED" -> {
                            val bet = data.getInt("betAmount")
                            // Sync with backend wallet
                        }
                        "WIN_RESULT" -> {
                            val win = data.getInt("winAmount")
                            // Sync winnings
                        }
                        "OPEN_DEPOSIT" -> {
                            // Open native Google Play Billing or Diamond Store
                        }
                        "EXIT_GAME" -> finish()
                    }
                }
            }
        }, "AndroidPlinko")

        webView.loadUrl("file:///android_asset/plinko/index.html")
    }
}
```

---

### 4. Web / Iframe Integration

```html
<iframe id="plinko-frame" src="index.html" style="width: 420px; height: 800px; border: none;"></iframe>

<script>
  const iframe = document.getElementById('plinko-frame');

  // 1. Send diamonds from host app to game
  function updateDiamonds(amount) {
    iframe.contentWindow.postMessage({
      action: 'SET_DIAMONDS',
      amount: amount
    }, '*');
  }

  // 2. Listen to game events
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg && msg.source === 'PLINKO_GAME') {
      console.log('Action:', msg.action, 'Payload:', msg.data);
      if (msg.action === 'WIN_RESULT') {
        alert('Won ' + msg.data.winAmount + ' Diamonds!');
      }
    }
  });
</script>
```

---

## 🛠️ PlinkoBridgeSDK API Reference

Accessible via `window.PlinkoSDK`:

| Method | Parameters | Description |
| :--- | :--- | :--- |
| `getDiamondBalance()` | *none* | Returns current diamond balance integer |
| `setDiamondBalance(amount)` | `amount: number` | Sets diamond balance and refreshes UI |
| `addDiamonds(amount)` | `amount: number` | Adds diamonds to balance |
| `on(event, callback)` | `'bet' \| 'win' \| 'exit' \| 'deposit' \| 'balanceChange'` | Registers event listener |
| `exitGame()` | *none* | Triggers exit signal to host app |
| `requestDeposit()` | *none* | Triggers deposit store signal to host app |

---

## 📁 Project Architecture

```
plinko game/
├── index.html              # Main game UI & viewport
├── test-integration.html   # Live interactive test & bridge monitor
├── css/
│   └── style.css           # Authentic arcade styling, diamond theme, glossy buttons
├── js/
│   ├── config.js           # Multipliers for 12/14/16 rows, risk levels, colors
│   ├── audio.js            # Zero-dependency Web Audio procedural sound synthesizer
│   ├── physics.js          # 2D sub-step collision physics & canvas rendering
│   ├── sdk.js              # Multi-platform bridge (Flutter/React Native/Android/iOS/Web)
│   └── game.js             # UI controller, wallet, auto-drop, and history manager
└── README.md               # Integration guide
```
