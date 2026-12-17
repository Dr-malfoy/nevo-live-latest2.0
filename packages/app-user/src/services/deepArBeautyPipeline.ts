import type { ARStickerId, BeautyEngineMode } from '../stores/beautyStore';

export const DEEPAR_LICENSE_KEY: string =
  (import.meta as any).env?.VITE_DEEPAR_LICENSE_KEY || 'YOUR_DEEPAR_LICENSE_KEY_HERE';

export interface ARStickerOption {
  id: ARStickerId;
  label: string;
  emoji: string;
  effectUrl: string | null;
}

export const AR_STICKER_OPTIONS: ARStickerOption[] = [
  { id: 'none', label: 'None', emoji: '🚫', effectUrl: null },
  { id: 'sunglasses.deepar', label: 'Sunglasses', emoji: '🕶️', effectUrl: '/effects/sunglasses.deepar' },
  { id: 'bunny_ears.deepar', label: 'Bunny Ears', emoji: '🐰', effectUrl: '/effects/bunny_ears.deepar' },
  { id: 'cat_ears.deepar', label: 'Cat Ears', emoji: '🐱', effectUrl: '/effects/cat_ears.deepar' },
  { id: 'crown.deepar', label: 'Royal Crown', emoji: '👑', effectUrl: '/effects/crown.deepar' },
  { id: 'hearts.deepar', label: 'Love Hearts', emoji: '💖', effectUrl: '/effects/hearts.deepar' },
];

export interface BeautyStateSnapshot {
  smoothness: number; // 0.0 to 1.0
  whitening: number; // 0.0 to 1.0
  sticker: ARStickerId;
}

interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

interface TrackedFaceMetrics {
  /** Normalized 468/478 MediaPipe landmarks (if available) */
  landmarks: NormalizedLandmark[] | null;
  /** Center X in canvas pixels */
  cx: number;
  /** Center Y in canvas pixels */
  cy: number;
  /** Face width in canvas pixels */
  faceWidth: number;
  /** Face height in canvas pixels */
  faceHeight: number;
  /** Inter-ocular distance in canvas pixels */
  eyeDist: number;
  /** Midpoint between eyes */
  eyeMidX: number;
  eyeMidY: number;
  /** Head roll angle in radians */
  rollAngle: number;
  /** Nose tip in canvas pixels */
  noseX: number;
  noseY: number;
  /** Left & right cheek centers */
  leftCheekX: number;
  leftCheekY: number;
  rightCheekX: number;
  rightCheekY: number;
  /** Forehead top */
  foreheadX: number;
  foreheadY: number;
}

// Standard MediaPipe FaceMesh contour indices
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];
const LEFT_EYE_INDICES = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const RIGHT_EYE_INDICES = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LEFT_EYEBROW_INDICES = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const RIGHT_EYEBROW_INDICES = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const LIPS_INDICES = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MEDIAPIPE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const VERTEX_SHADER_SRC = `
  attribute vec2 a_position;
  attribute vec2 a_texCoord;
  varying vec2 v_texCoord;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
    v_texCoord = a_texCoord;
  }
`;

/**
 * Face-only beauty shader:
 * - Zero background modification (hard early return outside face mask)
 * - Inclusive YCbCr skin probability gate so hair/eyes/glasses/background edges stay crisp
 * - 13-tap bilateral skin smoothing + non-linear porcelain whitening strictly on skin pixels
 */
const FRAGMENT_SHADER_SRC = `
  precision mediump float;
  uniform sampler2D u_video;
  uniform sampler2D u_faceMask;
  uniform vec2 u_texelSize;
  uniform float u_smoothness;
  uniform float u_whitening;
  varying vec2 v_texCoord;

  float skinProbability(vec3 rgb) {
    float r = rgb.r * 255.0;
    float g = rgb.g * 255.0;
    float b = rgb.b * 255.0;
    float y  = 0.299 * r + 0.587 * g + 0.114 * b;
    float cb = 128.0 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    float cr = 128.0 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    float cbScore = smoothstep(70.0, 82.0, cb) * (1.0 - smoothstep(126.0, 138.0, cb));
    float crScore = smoothstep(128.0, 137.0, cr) * (1.0 - smoothstep(173.0, 185.0, cr));
    float lumaGate = smoothstep(18.0, 42.0, y);
    return clamp(cbScore * crScore * lumaGate, 0.0, 1.0);
  }

  vec3 bilateralSample(vec2 uv, vec3 centerRgb, vec2 offset, inout float weightSum) {
    vec3 sampleRgb = texture2D(u_video, clamp(uv + offset, vec2(0.001), vec2(0.999))).rgb;
    vec3 diff = sampleRgb - centerRgb;
    float colorDist2 = dot(diff, diff);
    float rangeWeight = exp(-colorDist2 * 38.0);
    weightSum += rangeWeight;
    return sampleRgb * rangeWeight;
  }

  void main() {
    vec4 orig = texture2D(u_video, v_texCoord);
    float faceRegion = texture2D(u_faceMask, v_texCoord).r;

    if (faceRegion < 0.004 || (u_smoothness <= 0.001 && u_whitening <= 0.001)) {
      gl_FragColor = orig;
      return;
    }

    float skinMask = faceRegion * skinProbability(orig.rgb);
    if (skinMask < 0.004) {
      gl_FragColor = orig;
      return;
    }

    vec3 result = orig.rgb;

    if (u_smoothness > 0.001) {
      float radius = 1.2 + u_smoothness * 2.6;
      vec2 step1 = u_texelSize * radius;
      vec2 step2 = u_texelSize * (radius * 2.0);
      float wSum = 1.0;
      vec3 accum = orig.rgb;

      accum += bilateralSample(v_texCoord, orig.rgb, vec2(step1.x, 0.0), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(-step1.x, 0.0), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(0.0, step1.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(0.0, -step1.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(step1.x, step1.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(-step1.x, step1.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(step1.x, -step1.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(-step1.x, -step1.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(step2.x, 0.0), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(-step2.x, 0.0), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(0.0, step2.y), wSum);
      accum += bilateralSample(v_texCoord, orig.rgb, vec2(0.0, -step2.y), wSum);

      vec3 smoothed = accum / max(wSum, 0.001);
      result = mix(result, smoothed, clamp(u_smoothness * 0.88 * skinMask, 0.0, 0.92));
    }

    if (u_whitening > 0.001) {
      float w = clamp(u_whitening, 0.0, 1.0);
      vec3 lifted = 1.0 - pow(max(vec3(0.0001), 1.0 - result), vec3(1.0 + w * 0.55));
      lifted *= vec3(1.0 + w * 0.03, 1.0 + w * 0.015, 1.0 + w * 0.025);
      lifted = clamp(lifted, 0.0, 1.0);
      result = mix(result, lifted, clamp(w * skinMask, 0.0, 0.95));
    }

    gl_FragColor = vec4(result, orig.a);
  }
`;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

const isValidLicenseKey = (key: string): boolean => {
  const k = (key || '').trim();
  return Boolean(k && k !== 'YOUR_DEEPAR_LICENSE_KEY_HERE' && k.length > 16);
};

interface GLState {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  videoTex: WebGLTexture;
  maskTex: WebGLTexture;
  uTexelSize: WebGLUniformLocation | null;
  uSmoothness: WebGLUniformLocation | null;
  uWhitening: WebGLUniformLocation | null;
}

/**
 * Real-time Face-Only Beauty & Messenger-Style Animated AR Stickers Pipeline.
 *
 * - Primary engine: DeepAR SDK (when valid license key + `.deepar` files are configured)
 * - Built-in zero-license engine: MediaPipe FaceLandmarker + WebGL1 bilateral skin smoothing/whitening
 *   + Canvas 2D animated AR stickers, leaving background pixels 100% untouched.
 * - Preserves exact native camera aspect ratio (zero zoom / zero crop / zero stretch).
 */
export class DeepARBeautyPipeline {
  private licenseKey: string;
  private fps = 30;
  private smoothness = 0;
  private whitening = 0;
  private activeSticker: ARStickerId = 'none';
  private engineMode: BeautyEngineMode = 'idle';

  private inputStream: MediaStream | null = null;
  private sourceVideo: HTMLVideoElement | null = null;
  private outputCanvas: HTMLCanvasElement | null = null;
  private outputCtx: CanvasRenderingContext2D | null = null;
  private outputStream: MediaStream | null = null;
  private outputTrack: MediaStreamTrack | null = null;

  private glCanvas: HTMLCanvasElement | null = null;
  private glState: GLState | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskCtx: CanvasRenderingContext2D | null = null;
  private skinScanCanvas: HTMLCanvasElement | null = null;
  private skinScanCtx: CanvasRenderingContext2D | null = null;

  private deepAR: any = null;
  private deeparCanvas: HTMLCanvasElement | null = null;
  private deeparBeautyLoaded = false;

  private faceLandmarker: any = null;
  private faceLandmarkerLoading = false;
  private nativeFaceDetector: any = null;
  private lastFaces: TrackedFaceMetrics[] = [];
  private lastDetectVideoTime = -1;
  private frameCounter = 0;

  private rafId: number | null = null;
  private running = false;
  private destroyed = false;
  private targetW = 640;
  private targetH = 480;

  constructor(licenseKey: string = DEEPAR_LICENSE_KEY) {
    this.licenseKey = licenseKey;
  }

  public getEngineMode(): BeautyEngineMode {
    return this.engineMode;
  }

  public getOutputVideoTrack(): MediaStreamTrack | null {
    return this.outputTrack;
  }

  public async start(
    inputStream: MediaStream,
    initialState?: Partial<BeautyStateSnapshot>
  ): Promise<MediaStreamTrack> {
    this.destroyed = false;
    this.inputStream = inputStream;
    if (typeof initialState?.smoothness === 'number') this.smoothness = clamp01(initialState.smoothness);
    if (typeof initialState?.whitening === 'number') this.whitening = clamp01(initialState.whitening);
    if (initialState?.sticker) this.activeSticker = initialState.sticker;

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.srcObject = inputStream;
    this.sourceVideo = video;

    await this.waitForVideoDimensions(video);
    this.syncDimensionsFromVideo(video);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = this.targetW;
    outCanvas.height = this.targetH;
    this.outputCanvas = outCanvas;
    this.outputCtx = outCanvas.getContext('2d', { alpha: false });

    // Draw first raw frame immediately so Agora never sees a black frame
    if (this.outputCtx && video.readyState >= 2) {
      this.outputCtx.drawImage(video, 0, 0, this.targetW, this.targetH);
    }

    const captured = outCanvas.captureStream(this.fps);
    this.outputStream = captured;
    this.outputTrack = captured.getVideoTracks()[0] || null;
    if (!this.outputTrack) {
      throw new Error('Failed to capture video track from DeepARBeautyPipeline canvas');
    }

    // Try DeepAR SDK if a real license key is provided; otherwise use built-in Skin-AI engine
    let deeparStarted = false;
    if (isValidLicenseKey(this.licenseKey)) {
      deeparStarted = await this.tryInitDeepAR(video);
    }

    if (!deeparStarted) {
      this.initSkinAIEngine();
    }

    this.running = true;
    this.startRenderLoop();

    return this.outputTrack;
  }

  public async updateInputStream(newStream: MediaStream): Promise<void> {
    if (this.destroyed || !this.sourceVideo) return;
    this.inputStream = newStream;
    this.sourceVideo.srcObject = newStream;
    this.lastDetectVideoTime = -1;
    this.lastFaces = [];

    await this.waitForVideoDimensions(this.sourceVideo);
    this.syncDimensionsFromVideo(this.sourceVideo);

    if (this.deepAR && this.engineMode === 'deepar') {
      try {
        this.deepAR.setVideoElement(this.sourceVideo, false);
      } catch (e) {
        console.warn('[DeepARBeautyPipeline] setVideoElement update failed:', e);
      }
    }
  }

  public setSmoothing(intensity: number): void {
    this.smoothness = clamp01(intensity);
    if (this.deepAR && this.deeparBeautyLoaded) {
      try {
        this.deepAR.changeParameterFloat('Beauty', 'SkinSmoothing', 'strength', this.smoothness);
      } catch {}
    }
  }

  public setWhitening(intensity: number): void {
    this.whitening = clamp01(intensity);
    if (this.deepAR && this.deeparBeautyLoaded) {
      try {
        this.deepAR.changeParameterFloat('Beauty', 'SkinWhitening', 'strength', this.whitening);
      } catch {}
    }
  }

  public async setSticker(stickerId: ARStickerId): Promise<void> {
    this.activeSticker = stickerId;
    if (this.deepAR && this.engineMode === 'deepar') {
      try {
        if (stickerId === 'none') {
          this.deepAR.clearEffect('sticker');
        } else {
          const opt = AR_STICKER_OPTIONS.find((s) => s.id === stickerId);
          if (opt?.effectUrl) {
            await this.deepAR.switchEffect(opt.effectUrl, { slot: 'sticker' });
          }
        }
      } catch (err) {
        console.warn('[DeepARBeautyPipeline] DeepAR switchEffect failed (using Canvas AR fallback):', err);
      }
    }
  }

  public async destroy(): Promise<void> {
    this.destroyed = true;
    this.running = false;
    this.engineMode = 'idle';

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.deepAR) {
      try {
        this.deepAR.shutdown?.();
      } catch {}
      this.deepAR = null;
      this.deeparBeautyLoaded = false;
    }
    this.deeparCanvas = null;

    if (this.faceLandmarker) {
      try {
        this.faceLandmarker.close?.();
      } catch {}
      this.faceLandmarker = null;
    }

    if (this.glState) {
      try {
        const { gl, program, videoTex, maskTex } = this.glState;
        gl.deleteTexture(videoTex);
        gl.deleteTexture(maskTex);
        gl.deleteProgram(program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
      this.glState = null;
    }
    this.glCanvas = null;
    this.maskCtx = null;
    this.maskCanvas = null;
    this.skinScanCtx = null;
    this.skinScanCanvas = null;

    if (this.outputStream) {
      this.outputStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      this.outputStream = null;
    }
    this.outputTrack = null;

    if (this.sourceVideo) {
      try {
        this.sourceVideo.pause();
        this.sourceVideo.srcObject = null;
      } catch {}
      this.sourceVideo = null;
    }

    this.outputCtx = null;
    this.outputCanvas = null;
    this.inputStream = null;
    this.lastFaces = [];
  }

  private async waitForVideoDimensions(video: HTMLVideoElement): Promise<void> {
    try {
      await video.play();
    } catch {}

    if (video.videoWidth > 0 && video.videoHeight > 0) return;

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        video.removeEventListener('loadedmetadata', check);
        video.removeEventListener('loadeddata', check);
        resolve();
      };
      const check = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) done();
      };
      video.addEventListener('loadedmetadata', check);
      video.addEventListener('loadeddata', check);
      setTimeout(done, 1800);
    });
  }

  private syncDimensionsFromVideo(video: HTMLVideoElement): void {
    const rawW = video.videoWidth || 640;
    const rawH = video.videoHeight || 480;
    const maxEdge = 720;
    const scale = Math.min(1, maxEdge / Math.max(rawW, rawH));
    // Round to even integers while preserving exact native aspect ratio (zero zoom/stretch)
    const w = Math.max(2, Math.round((rawW * scale) / 2) * 2);
    const h = Math.max(2, Math.round((rawH * scale) / 2) * 2);

    if (w !== this.targetW || h !== this.targetH) {
      this.targetW = w;
      this.targetH = h;
      if (this.outputCanvas) {
        this.outputCanvas.width = w;
        this.outputCanvas.height = h;
      }
      if (this.glCanvas) {
        this.glCanvas.width = w;
        this.glCanvas.height = h;
        this.glState?.gl.viewport(0, 0, w, h);
      }
      if (this.maskCanvas) {
        this.maskCanvas.width = Math.max(2, Math.floor(w / 2));
        this.maskCanvas.height = Math.max(2, Math.floor(h / 2));
      }
      if (this.deeparCanvas) {
        this.deeparCanvas.width = w;
        this.deeparCanvas.height = h;
      }
    }
  }

  private async tryInitDeepAR(video: HTMLVideoElement): Promise<boolean> {
    try {
      const deepar = await import('deepar');
      if (this.destroyed) return false;

      const dCanvas = document.createElement('canvas');
      dCanvas.width = this.targetW;
      dCanvas.height = this.targetH;
      this.deeparCanvas = dCanvas;

      const instance = await deepar.initialize({
        licenseKey: this.licenseKey,
        canvas: dCanvas,
        additionalOptions: {
          cameraConfig: {
            disableDefaultCamera: true,
          },
          hint: ['faceInit'],
        },
      });

      if (this.destroyed) {
        instance.shutdown?.();
        return false;
      }

      this.deepAR = instance;
      instance.setVideoElement(video, false);

      // Load beauty effect slot (optional if user placed /effects/beauty.deepar)
      try {
        await instance.switchEffect('/effects/beauty.deepar', { slot: 'beauty' });
        this.deeparBeautyLoaded = true;
        this.setSmoothing(this.smoothness);
        this.setWhitening(this.whitening);
      } catch {
        this.deeparBeautyLoaded = false;
      }

      if (this.activeSticker !== 'none') {
        await this.setSticker(this.activeSticker);
      }

      this.engineMode = 'deepar';
      return true;
    } catch (err) {
      console.warn('[DeepARBeautyPipeline] DeepAR init failed, using built-in Skin-AI engine:', err);
      this.deepAR = null;
      this.deeparCanvas = null;
      return false;
    }
  }

  private initSkinAIEngine(): void {
    // 1. Half-res face-only mask canvas (pure black = background untouched)
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = Math.max(2, Math.floor(this.targetW / 2));
    maskCanvas.height = Math.max(2, Math.floor(this.targetH / 2));
    this.maskCanvas = maskCanvas;
    this.maskCtx = maskCanvas.getContext('2d', { willReadFrequently: false });

    // 2. WebGL1 beauty shader canvas
    const glCanvas = document.createElement('canvas');
    glCanvas.width = this.targetW;
    glCanvas.height = this.targetH;
    this.glCanvas = glCanvas;
    this.glState = this.createWebGLState(glCanvas);

    // 3. Downsampled skin-cluster fallback canvas (only used if MediaPipe CDN is unreachable)
    const scanCanvas = document.createElement('canvas');
    scanCanvas.width = 80;
    scanCanvas.height = 60;
    this.skinScanCanvas = scanCanvas;
    this.skinScanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });

    // 4. Optional native FaceDetector API
    if (typeof window !== 'undefined' && 'FaceDetector' in window) {
      try {
        this.nativeFaceDetector = new (window as any).FaceDetector({ fastMode: true, maxDetectedFaces: 2 });
      } catch {}
    }

    this.engineMode = 'skin-ai';
    void this.loadFaceLandmarker();
  }

  private async loadFaceLandmarker(): Promise<void> {
    if (this.faceLandmarker || this.faceLandmarkerLoading || this.destroyed) return;
    this.faceLandmarkerLoading = true;
    try {
      const vision = await import('@mediapipe/tasks-vision');
      if (this.destroyed) return;
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      if (this.destroyed) return;

      try {
        this.faceLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 2,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      } catch {
        // Fallback to CPU delegate if GPU delegate is unavailable in WebView
        if (this.destroyed) return;
        this.faceLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 2,
        });
      }
    } catch (err) {
      console.warn('[DeepARBeautyPipeline] MediaPipe FaceLandmarker unavailable, using skin-cluster tracker:', err);
    } finally {
      this.faceLandmarkerLoading = false;
    }
  }

  private createWebGLState(canvas: HTMLCanvasElement): GLState | null {
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const compile = (type: number, src: string): WebGLShader | null => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return null;

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    gl.useProgram(program);

    const posLoc = gl.getAttribLocation(program, 'a_position');
    const texLoc = gl.getAttribLocation(program, 'a_texCoord');

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1, 0, 1,
         1, -1, 1, 1,
        -1,  1, 0, 0,
         1,  1, 1, 0,
      ]),
      gl.STATIC_DRAW
    );

    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(texLoc);
    gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 16, 8);

    const createTex = (): WebGLTexture | null => {
      const t = gl.createTexture();
      if (!t) return null;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };

    const videoTex = createTex();
    const maskTex = createTex();
    if (!videoTex || !maskTex) return null;

    const uVideo = gl.getUniformLocation(program, 'u_video');
    const uMask = gl.getUniformLocation(program, 'u_faceMask');
    gl.uniform1i(uVideo, 0);
    gl.uniform1i(uMask, 1);

    return {
      gl,
      program,
      videoTex,
      maskTex,
      uTexelSize: gl.getUniformLocation(program, 'u_texelSize'),
      uSmoothness: gl.getUniformLocation(program, 'u_smoothness'),
      uWhitening: gl.getUniformLocation(program, 'u_whitening'),
    };
  }

  private startRenderLoop(): void {
    const tick = () => {
      if (!this.running || this.destroyed) return;
      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderFrame(): void {
    const video = this.sourceVideo;
    const outCtx = this.outputCtx;
    if (!video || !outCtx || video.readyState < 2 || video.videoWidth === 0) return;

    this.syncDimensionsFromVideo(video);
    this.frameCounter += 1;

    // 1. DeepAR primary mode
    if (this.engineMode === 'deepar' && this.deeparCanvas) {
      outCtx.drawImage(this.deeparCanvas, 0, 0, this.targetW, this.targetH);
      return;
    }

    const needsBeauty = this.smoothness > 0.001 || this.whitening > 0.001;
    const needsSticker = this.activeSticker !== 'none';

    // Zero overhead passthrough when both beauty and stickers are off
    if (!needsBeauty && !needsSticker) {
      outCtx.drawImage(video, 0, 0, this.targetW, this.targetH);
      return;
    }

    // 2. Throttled AI face landmark detection (~15 Hz, every 2nd frame)
    if (this.frameCounter % 2 === 0 && video.currentTime !== this.lastDetectVideoTime) {
      this.lastDetectVideoTime = video.currentTime;
      this.detectFaces(video);
    }

    // 3. Apply WebGL face-only skin smoothing & whitening (background remains 100% untouched)
    if (needsBeauty && this.glState && this.glCanvas && this.maskCanvas && this.maskCtx) {
      this.drawFaceOnlyMask(this.maskCtx, this.maskCanvas.width, this.maskCanvas.height);
      const { gl, program, videoTex, maskTex, uTexelSize, uSmoothness, uWhitening } = this.glState;

      gl.useProgram(program);
      gl.viewport(0, 0, this.targetW, this.targetH);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, videoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.maskCanvas);

      if (uTexelSize) gl.uniform2f(uTexelSize, 1 / this.targetW, 1 / this.targetH);
      if (uSmoothness) gl.uniform1f(uSmoothness, this.smoothness);
      if (uWhitening) gl.uniform1f(uWhitening, this.whitening);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      outCtx.drawImage(this.glCanvas, 0, 0, this.targetW, this.targetH);
    } else {
      outCtx.drawImage(video, 0, 0, this.targetW, this.targetH);
    }

    // 4. Render Messenger-style animated AR sticker locked to face landmarks
    if (needsSticker && this.lastFaces.length > 0) {
      const nowSec = performance.now() / 1000;
      for (const face of this.lastFaces) {
        this.drawAnimatedSticker(outCtx, face, this.activeSticker, nowSec);
      }
    }
  }

  private detectFaces(video: HTMLVideoElement): void {
    if (this.faceLandmarker) {
      try {
        const result = this.faceLandmarker.detectForVideo(video, performance.now());
        if (result?.faceLandmarks && result.faceLandmarks.length > 0) {
          this.lastFaces = result.faceLandmarks.map((rawLm: NormalizedLandmark[], idx: number) =>
            this.computeMetricsFromLandmarks(rawLm, this.lastFaces[idx])
          );
          return;
        }
        this.lastFaces = [];
        return;
      } catch {
        // Fall through to fallback tracker
      }
    }

    // Fallback: fast YCbCr skin-cluster bounding ellipse tracker
    const fallbackFace = this.detectSkinClusterFace(video);
    if (fallbackFace) {
      this.lastFaces = [this.smoothMetrics(fallbackFace, this.lastFaces[0])];
    } else {
      this.lastFaces = [];
    }
  }

  private computeMetricsFromLandmarks(
    rawLm: NormalizedLandmark[],
    prev?: TrackedFaceMetrics
  ): TrackedFaceMetrics {
    const alpha = 0.68;
    const lm: NormalizedLandmark[] =
      prev?.landmarks && prev.landmarks.length === rawLm.length
        ? rawLm.map((p, i) => ({
            x: prev.landmarks![i].x * (1 - alpha) + p.x * alpha,
            y: prev.landmarks![i].y * (1 - alpha) + p.y * alpha,
          }))
        : rawLm;

    const w = this.targetW;
    const h = this.targetH;
    const leftEye = lm[33] || lm[133];
    const rightEye = lm[263] || lm[362];
    const nose = lm[1] || lm[4];
    const forehead = lm[10];
    const chin = lm[152];
    const leftCheek = lm[234];
    const rightCheek = lm[454];

    const lx = leftEye.x * w;
    const ly = leftEye.y * h;
    const rx = rightEye.x * w;
    const ry = rightEye.y * h;

    const eyeMidX = (lx + rx) * 0.5;
    const eyeMidY = (ly + ry) * 0.5;
    const eyeDist = Math.max(12, Math.hypot(rx - lx, ry - ly));
    const rollAngle = Math.atan2(ry - ly, rx - lx);

    const faceWidth = Math.max(eyeDist * 2.1, Math.hypot((rightCheek.x - leftCheek.x) * w, (rightCheek.y - leftCheek.y) * h));
    const faceHeight = Math.max(eyeDist * 2.4, Math.hypot((chin.x - forehead.x) * w, (chin.y - forehead.y) * h));

    return {
      landmarks: lm,
      cx: (leftCheek.x + rightCheek.x) * 0.5 * w,
      cy: (forehead.y + chin.y) * 0.5 * h,
      faceWidth,
      faceHeight,
      eyeDist,
      eyeMidX,
      eyeMidY,
      rollAngle,
      noseX: nose.x * w,
      noseY: nose.y * h,
      leftCheekX: (lm[116]?.x ?? (leftCheek.x * 0.65 + nose.x * 0.35)) * w,
      leftCheekY: (lm[116]?.y ?? nose.y) * h,
      rightCheekX: (lm[345]?.x ?? (rightCheek.x * 0.65 + nose.x * 0.35)) * w,
      rightCheekY: (lm[345]?.y ?? nose.y) * h,
      foreheadX: forehead.x * w,
      foreheadY: forehead.y * h,
    };
  }

  private detectSkinClusterFace(video: HTMLVideoElement): TrackedFaceMetrics | null {
    const ctx = this.skinScanCtx;
    const canvas = this.skinScanCanvas;
    if (!ctx || !canvas) return null;

    const sw = canvas.width;
    const sh = canvas.height;
    ctx.drawImage(video, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    let minX = sw;
    let maxX = 0;
    let minY = sh;
    let maxY = 0;
    let count = 0;
    let sumX = 0;
    let sumY = 0;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        if (luma > 30 && cb >= 77 && cb <= 128 && cr >= 133 && cr <= 176) {
          count++;
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (count < 45) return null;

    const scaleX = this.targetW / sw;
    const scaleY = this.targetH / sh;
    const cx = (sumX / count) * scaleX;
    const cy = (sumY / count) * scaleY;
    const rawW = (maxX - minX) * scaleX;
    const rawH = (maxY - minY) * scaleY;
    const faceWidth = Math.min(this.targetW * 0.55, Math.max(this.targetW * 0.18, rawW * 0.72));
    const faceHeight = Math.min(this.targetH * 0.65, Math.max(faceWidth * 1.22, rawH * 0.65));
    const eyeDist = faceWidth * 0.44;

    return {
      landmarks: null,
      cx,
      cy,
      faceWidth,
      faceHeight,
      eyeDist,
      eyeMidX: cx,
      eyeMidY: cy - faceHeight * 0.12,
      rollAngle: 0,
      noseX: cx,
      noseY: cy + faceHeight * 0.04,
      leftCheekX: cx - faceWidth * 0.28,
      leftCheekY: cy + faceHeight * 0.06,
      rightCheekX: cx + faceWidth * 0.28,
      rightCheekY: cy + faceHeight * 0.06,
      foreheadX: cx,
      foreheadY: cy - faceHeight * 0.42,
    };
  }

  private smoothMetrics(next: TrackedFaceMetrics, prev?: TrackedFaceMetrics): TrackedFaceMetrics {
    if (!prev) return next;
    const a = 0.35;
    const lerp = (p: number, n: number) => p * (1 - a) + n * a;
    return {
      landmarks: next.landmarks,
      cx: lerp(prev.cx, next.cx),
      cy: lerp(prev.cy, next.cy),
      faceWidth: lerp(prev.faceWidth, next.faceWidth),
      faceHeight: lerp(prev.faceHeight, next.faceHeight),
      eyeDist: lerp(prev.eyeDist, next.eyeDist),
      eyeMidX: lerp(prev.eyeMidX, next.eyeMidX),
      eyeMidY: lerp(prev.eyeMidY, next.eyeMidY),
      rollAngle: lerp(prev.rollAngle, next.rollAngle),
      noseX: lerp(prev.noseX, next.noseX),
      noseY: lerp(prev.noseY, next.noseY),
      leftCheekX: lerp(prev.leftCheekX, next.leftCheekX),
      leftCheekY: lerp(prev.leftCheekY, next.leftCheekY),
      rightCheekX: lerp(prev.rightCheekX, next.rightCheekX),
      rightCheekY: lerp(prev.rightCheekY, next.rightCheekY),
      foreheadX: lerp(prev.foreheadX, next.foreheadX),
      foreheadY: lerp(prev.foreheadY, next.foreheadY),
    };
  }

  private drawFaceOnlyMask(ctx: CanvasRenderingContext2D, mw: number, mh: number): void {
    // Pure black background -> 0.0 mask -> 100% untouched background pixels
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, mw, mh);

    if (this.lastFaces.length === 0) return;

    const sx = mw / this.targetW;
    const sy = mh / this.targetH;

    for (const face of this.lastFaces) {
      ctx.save();
      if ('filter' in ctx) {
        (ctx as any).filter = 'blur(5px)';
      }
      ctx.fillStyle = '#ffffff';

      if (face.landmarks && face.landmarks.length >= 468) {
        // Draw face oval polygon
        ctx.beginPath();
        FACE_OVAL_INDICES.forEach((idx, i) => {
          const pt = face.landmarks![idx];
          const x = pt.x * mw;
          const y = pt.y * mh;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fill();

        // Soft chin/neck skin sub-oval (strictly gated by YCbCr skin shader)
        const chin = face.landmarks[152];
        ctx.beginPath();
        ctx.ellipse(
          chin.x * mw,
          chin.y * mh + face.faceHeight * sy * 0.14,
          face.faceWidth * sx * 0.34,
          face.faceHeight * sy * 0.18,
          face.rollAngle,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Subtract eyes, eyebrows, and lips so facial features remain razor sharp
        ctx.fillStyle = '#000000';
        const punchPolygon = (indices: number[]) => {
          ctx.beginPath();
          indices.forEach((idx, i) => {
            const pt = face.landmarks![idx];
            const x = pt.x * mw;
            const y = pt.y * mh;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.fill();
        };
        punchPolygon(LEFT_EYE_INDICES);
        punchPolygon(RIGHT_EYE_INDICES);
        punchPolygon(LEFT_EYEBROW_INDICES);
        punchPolygon(RIGHT_EYEBROW_INDICES);
        punchPolygon(LIPS_INDICES);
      } else {
        // Fallback radial ellipse mask when landmarks unavailable
        ctx.beginPath();
        ctx.ellipse(
          face.cx * sx,
          face.cy * sy,
          face.faceWidth * sx * 0.48,
          face.faceHeight * sy * 0.52,
          face.rollAngle,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawAnimatedSticker(
    ctx: CanvasRenderingContext2D,
    face: TrackedFaceMetrics,
    sticker: ARStickerId,
    t: number
  ): void {
    if (sticker === 'none') return;

    ctx.save();
    const { eyeMidX, eyeMidY, eyeDist, rollAngle } = face;

    if (sticker === 'sunglasses.deepar') {
      ctx.translate(eyeMidX, eyeMidY);
      ctx.rotate(rollAngle);

      const lensW = eyeDist * 0.78;
      const lensH = eyeDist * 0.52;
      const bridgeGap = eyeDist * 0.14;

      // Frame shadow & bridge
      ctx.lineWidth = Math.max(2.5, eyeDist * 0.055);
      ctx.strokeStyle = '#111827';
      ctx.beginPath();
      ctx.moveTo(-bridgeGap, -lensH * 0.15);
      ctx.quadraticCurveTo(0, -lensH * 0.35, bridgeGap, -lensH * 0.15);
      ctx.moveTo(-bridgeGap - lensW, -lensH * 0.25);
      ctx.lineTo(-bridgeGap - lensW * 1.28, -lensH * 0.32);
      ctx.moveTo(bridgeGap + lensW, -lensH * 0.25);
      ctx.lineTo(bridgeGap + lensW * 1.28, -lensH * 0.32);
      ctx.stroke();

      const drawLens = (cx: number) => {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cx - lensW * 0.5, -lensH * 0.45, lensW, lensH, lensH * 0.32);
        const grad = ctx.createLinearGradient(cx - lensW * 0.5, -lensH * 0.45, cx + lensW * 0.5, lensH * 0.55);
        grad.addColorStop(0, 'rgba(30, 27, 75, 0.92)');
        grad.addColorStop(0.5, 'rgba(139, 92, 246, 0.85)');
        grad.addColorStop(1, 'rgba(236, 72, 153, 0.85)');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = Math.max(2, eyeDist * 0.045);
        ctx.strokeStyle = '#f8fafc';
        ctx.stroke();

        // Animated diagonal shimmer
        ctx.clip();
        const shimmerX = ((t * 1.4) % 2 - 0.5) * lensW * 2.2;
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.beginPath();
        ctx.moveTo(cx + shimmerX - lensW * 0.2, -lensH);
        ctx.lineTo(cx + shimmerX + lensW * 0.12, -lensH);
        ctx.lineTo(cx + shimmerX - lensW * 0.15, lensH);
        ctx.lineTo(cx + shimmerX - lensW * 0.47, lensH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      drawLens(-bridgeGap - lensW * 0.5);
      drawLens(bridgeGap + lensW * 0.5);
    } else if (sticker === 'bunny_ears.deepar') {
      const bounce = Math.sin(t * 4.5) * eyeDist * 0.06;
      ctx.translate(face.foreheadX, face.foreheadY - eyeDist * 0.22 + bounce);
      ctx.rotate(rollAngle);

      const drawEar = (side: -1 | 1) => {
        ctx.save();
        const sway = Math.sin(t * 3.5 + side) * 0.08;
        ctx.translate(side * eyeDist * 0.48, 0);
        ctx.rotate(side * 0.22 + sway);
        // Outer plush white ear
        ctx.beginPath();
        ctx.ellipse(0, -eyeDist * 0.72, eyeDist * 0.24, eyeDist * 0.72, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fbcfe8';
        ctx.stroke();
        // Inner pink ear
        ctx.beginPath();
        ctx.ellipse(0, -eyeDist * 0.68, eyeDist * 0.13, eyeDist * 0.48, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#f472b6';
        ctx.fill();
        ctx.restore();
      };
      drawEar(-1);
      drawEar(1);
      ctx.restore();

      // Cute twitching bunny nose & whiskers
      ctx.save();
      ctx.translate(face.noseX, face.noseY);
      ctx.rotate(rollAngle);
      const noseScale = 1 + Math.sin(t * 7) * 0.08;
      ctx.scale(noseScale, noseScale);
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeDist * 0.14, eyeDist * 0.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fb7185';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1.5, eyeDist * 0.025);
      [-1, 1].forEach((dir) => {
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(dir * eyeDist * 0.24, i * eyeDist * 0.08);
          ctx.lineTo(dir * eyeDist * 0.72, i * eyeDist * 0.16);
          ctx.stroke();
        }
      });
    } else if (sticker === 'cat_ears.deepar') {
      ctx.translate(face.foreheadX, face.foreheadY - eyeDist * 0.12);
      ctx.rotate(rollAngle);

      const drawCatEar = (side: -1 | 1) => {
        ctx.save();
        const twitch = Math.sin(t * 5 + side * 2) * 0.06;
        ctx.translate(side * eyeDist * 0.62, 0);
        ctx.rotate(side * 0.26 + twitch);
        ctx.beginPath();
        ctx.moveTo(-eyeDist * 0.34, 0);
        ctx.lineTo(0, -eyeDist * 0.85);
        ctx.lineTo(eyeDist * 0.34, 0);
        ctx.closePath();
        ctx.fillStyle = '#1f2937';
        ctx.fill();
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-eyeDist * 0.18, -eyeDist * 0.08);
        ctx.lineTo(0, -eyeDist * 0.56);
        ctx.lineTo(eyeDist * 0.18, -eyeDist * 0.08);
        ctx.closePath();
        ctx.fillStyle = '#f472b6';
        ctx.fill();
        ctx.restore();
      };
      drawCatEar(-1);
      drawCatEar(1);
      ctx.restore();

      // Glowing whiskers
      ctx.save();
      ctx.translate(face.noseX, face.noseY);
      ctx.rotate(rollAngle);
      ctx.beginPath();
      ctx.arc(0, 0, eyeDist * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = '#f472b6';
      ctx.fill();
      ctx.strokeStyle = '#f9a8d4';
      ctx.lineWidth = Math.max(1.5, eyeDist * 0.025);
      [-1, 1].forEach((dir) => {
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(dir * eyeDist * 0.26, i * eyeDist * 0.08);
          ctx.lineTo(dir * eyeDist * 0.78, i * eyeDist * 0.15);
          ctx.stroke();
        }
      });
    } else if (sticker === 'crown.deepar') {
      const hover = Math.sin(t * 3.2) * eyeDist * 0.05;
      ctx.translate(face.foreheadX, face.foreheadY - eyeDist * 0.28 + hover);
      ctx.rotate(rollAngle);

      const cw = eyeDist * 1.35;
      const ch = eyeDist * 0.75;
      const grad = ctx.createLinearGradient(-cw * 0.5, -ch, cw * 0.5, 0);
      grad.addColorStop(0, '#fbbf24');
      grad.addColorStop(0.5, '#fef08a');
      grad.addColorStop(1, '#f59e0b');

      ctx.beginPath();
      ctx.moveTo(-cw * 0.5, 0);
      ctx.lineTo(-cw * 0.58, -ch * 0.82);
      ctx.lineTo(-cw * 0.22, -ch * 0.38);
      ctx.lineTo(0, -ch);
      ctx.lineTo(cw * 0.22, -ch * 0.38);
      ctx.lineTo(cw * 0.58, -ch * 0.82);
      ctx.lineTo(cw * 0.5, 0);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // Twinkling gems & sparkles
      const gemColors = ['#ec4899', '#38bdf8', '#ec4899'];
      [-cw * 0.28, 0, cw * 0.28].forEach((gx, idx) => {
        ctx.beginPath();
        ctx.arc(gx, -ch * 0.2, eyeDist * 0.075, 0, Math.PI * 2);
        ctx.fillStyle = gemColors[idx];
        ctx.fill();
      });

      for (let i = 0; i < 4; i++) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6 + i * 1.6);
        const sx = Math.cos(i * 1.7 + t) * cw * 0.65;
        const sy = -ch * 0.65 + Math.sin(i * 2.1 + t) * ch * 0.35;
        ctx.fillStyle = `rgba(255, 255, 255, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, eyeDist * 0.045 * (0.6 + pulse * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sticker === 'hearts.deepar') {
      const drawHeart = (hx: number, hy: number, size: number, alpha: number) => {
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(rollAngle);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.moveTo(0, size * 0.3);
        ctx.bezierCurveTo(-size * 0.6, -size * 0.35, -size * 1.05, size * 0.35, 0, size);
        ctx.bezierCurveTo(size * 1.05, size * 0.35, size * 0.6, -size * 0.35, 0, size * 0.3);
        ctx.fill();
        ctx.restore();
      };

      // Cheek hearts + floating animated hearts above forehead
      const pulse = 1 + Math.sin(t * 5) * 0.12;
      drawHeart(face.leftCheekX, face.leftCheekY, eyeDist * 0.22 * pulse, 0.92);
      drawHeart(face.rightCheekX, face.rightCheekY, eyeDist * 0.22 * pulse, 0.92);

      for (let i = 0; i < 5; i++) {
        const phase = (t * 0.7 + i * 0.2) % 1;
        const angle = (i - 2) * 0.45 + Math.sin(t * 2 + i) * 0.15;
        const hx = face.foreheadX + Math.sin(angle) * eyeDist * 0.85;
        const hy = face.foreheadY - eyeDist * 0.15 - phase * eyeDist * 0.95;
        const alpha = Math.sin(phase * Math.PI);
        drawHeart(hx, hy, eyeDist * 0.18, alpha * 0.9);
      }
    }

    ctx.restore();
  }
}
