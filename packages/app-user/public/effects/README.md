# DeepAR Effect Files (`.deepar`)

Place your DeepAR Studio exported `.deepar` effect files in this directory to enable native DeepAR WebGL rendering alongside your `VITE_DEEPAR_LICENSE_KEY` in `packages/app-user/.env`:

- `beauty.deepar` — Face-only beauty effect (exposes float parameters for smoothing & whitening)
- `sunglasses.deepar` — Animated 3D sunglasses AR sticker
- `bunny_ears.deepar` — Animated 3D bunny ears AR sticker
- `cat_ears.deepar` — Animated 3D cat ears AR sticker
- `crown.deepar` — Animated 3D royal crown AR sticker
- `hearts.deepar` — Animated 3D floating hearts AR sticker

When `VITE_DEEPAR_LICENSE_KEY` is left as `YOUR_DEEPAR_LICENSE_KEY_HERE` (or if `.deepar` files are not yet added), the app automatically uses the built-in MediaPipe FaceLandmarker + WebGL2/WebGL1 skin-segmentation engine and Messenger-style animated AR stickers with zero background modification.
