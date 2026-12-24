import { useEffect, useRef, useState, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapacitorCamera } from '@capacitor/camera';
import { FilesetResolver, FaceLandmarker, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import {
  PiArrowLeftBold as ArrowLeftIcon,
  PiArrowRightBold as ArrowRightIcon,
  PiArrowUpBold as ArrowUpIcon,
  PiArrowDownBold as ArrowDownIcon,
  PiEyeFill as EyeIcon,
  PiCameraFill as CameraIcon,
  PiCheckCircleFill as CheckCircle2,
  PiSpinnerBold as Loader2,
  PiWarningCircleFill as AlertCircle,
  PiXCircleFill as XCircle,
  PiArrowClockwiseBold as RefreshCw,
  PiShieldCheckFill as ShieldCheck,
  PiUsersThreeFill as MultipleFacesIcon,
} from 'react-icons/pi';
import { authApi, verificationApi } from '../../api';

export type LivenessStepId =
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'LOOK_UP'
  | 'LOOK_DOWN'
  | 'BLINK'
  | 'CENTER_CAPTURE';

export interface LiveFaceVerifiedPayload {
  faceVerificationToken: string;
  faceEmbedding?: number[];
  facePhotoUrl?: string;
  previewDataUrl?: string;
  user?: any;
}

export interface LiveFaceScannerProps {
  mode: 'signup' | 'profile';
  identifierHint?: string;
  onCapture?: (blob: Blob, previewDataUrl: string) => Promise<void>;
  onVerified: (payload: LiveFaceVerifiedPayload) => void;
  onError?: (err: { status?: number; code?: string; message: string }) => void;
  onCancel?: () => void;
  timeoutSeconds?: number;
}

interface ChallengeStepMeta {
  id: LivenessStepId;
  shortLabel: string;
  instruction: string;
  subHint: string;
}

const CHALLENGE_STEPS: ChallengeStepMeta[] = [
  {
    id: 'TURN_LEFT',
    shortLabel: 'Left',
    instruction: 'Turn your head LEFT',
    subHint: 'Slowly turn your face slightly to the left',
  },
  {
    id: 'TURN_RIGHT',
    shortLabel: 'Right',
    instruction: 'Turn your head RIGHT',
    subHint: 'Slowly turn your face slightly to the right',
  },
  {
    id: 'LOOK_UP',
    shortLabel: 'Up',
    instruction: 'Look UP',
    subHint: 'Tilt your chin slightly upward while keeping eyes visible',
  },
  {
    id: 'LOOK_DOWN',
    shortLabel: 'Down',
    instruction: 'Look DOWN',
    subHint: 'Tilt your chin slightly downward',
  },
  {
    id: 'BLINK',
    shortLabel: 'Blink',
    instruction: 'Blink your eyes naturally',
    subHint: 'Close and open both eyes naturally once',
  },
  {
    id: 'CENTER_CAPTURE',
    shortLabel: 'Verify',
    instruction: 'Look straight at the camera',
    subHint: 'Hold steady inside the circle for automatic capture',
  },
];

const YAW_THRESHOLD_DEG = 13;
const PITCH_THRESHOLD_DEG = 9;
const CENTER_TOLERANCE_DEG = 9;
const POSE_HOLD_MS = 220;
const CENTER_HOLD_MS = 380;
const BLINK_OPEN_THRESHOLD = 0.30;
const BLINK_CLOSED_THRESHOLD = 0.42;

const LOCAL_WASM_PATH = '/mediapipe/wasm';
const LOCAL_MODEL_PATH = '/mediapipe/face_landmarker.task';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getBlendshapeScore(result: FaceLandmarkerResult, name: string): number {
  const cats = result.faceBlendshapes?.[0]?.categories;
  if (!cats || cats.length === 0) return 0;
  for (let i = 0; i < cats.length; i++) {
    if (cats[i].categoryName === name) {
      return cats[i].score || 0;
    }
  }
  return 0;
}

function extractHeadPoseAngles(result: FaceLandmarkerResult): { yawDeg: number; pitchDeg: number } | null {
  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  if (matrix && matrix.length >= 11) {
    // 3rd column (m[8], m[9], m[10]) represents the canonical face +Z vector in camera coordinates
    const yawDeg = (Math.asin(clamp(matrix[8], -1, 1)) * 180) / Math.PI;
    const pitchDeg = (Math.asin(clamp(matrix[9], -1, 1)) * 180) / Math.PI;
    return { yawDeg, pitchDeg };
  }

  // Geometric landmark fallback if transformation matrix isn't available on a frame
  const lm = result.faceLandmarks?.[0];
  if (!lm || lm.length < 455) return null;
  const nose = lm[1];
  const leftCheek = lm[234];
  const rightCheek = lm[454];
  const eyeMidY = (lm[33].y + lm[263].y) * 0.5;
  const mouthMidY = (lm[13].y + lm[14].y) * 0.5;
  const faceW = Math.max(0.05, Math.abs(rightCheek.x - leftCheek.x));
  const cheekMidX = (leftCheek.x + rightCheek.x) * 0.5;
  const yawDeg = clamp(((nose.x - cheekMidX) / faceW) * 70, -45, 45);

  const faceH = Math.max(0.05, mouthMidY - eyeMidY);
  const noseRelY = (nose.y - eyeMidY) / faceH; // neutral ~0.58
  const pitchDeg = clamp((0.58 - noseRelY) * 65, -45, 45);
  return { yawDeg, pitchDeg };
}

export const LiveFaceScanner = ({
  mode,
  identifierHint,
  onCapture,
  onVerified,
  onError,
  onCancel,
  timeoutSeconds = 60,
}: LiveFaceScannerProps) => {
  const [phase, setPhase] = useState<
    'initializing' | 'scanning' | 'uploading' | 'verified' | 'error' | 'permission_denied'
  >('initializing');
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Record<LivenessStepId, boolean>>({
    TURN_LEFT: false,
    TURN_RIGHT: false,
    LOOK_UP: false,
    LOOK_DOWN: false,
    BLINK: false,
    CENTER_CAPTURE: false,
  });
  const [statusMessage, setStatusMessage] = useState('Initializing AI Face Scanner...');
  const [warningBanner, setWarningBanner] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDuplicateError, setIsDuplicateError] = useState(false);
  const [faceCount, setFaceCount] = useState(0);
  const [stepProgressPct, setStepProgressPct] = useState(0);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const sessionActiveRef = useRef(true);
  const isSubmittingRef = useRef(false);

  // Mutable liveness challenge refs inside RAF loop
  const stepIdxRef = useRef(0);
  const poseHoldStartRef = useRef<number | null>(null);
  const blinkStageRef = useRef<'waiting_open' | 'seen_open' | 'seen_closed'>('waiting_open');
  const lastVideoTimeRef = useRef(-1);
  const lastLumCheckRef = useRef(0);
  const scanStartTimeRef = useRef<number>(Date.now());

  const stopResources = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetProgressState = useCallback(() => {
    stepIdxRef.current = 0;
    poseHoldStartRef.current = null;
    blinkStageRef.current = 'waiting_open';
    lastVideoTimeRef.current = -1;
    isSubmittingRef.current = false;
    scanStartTimeRef.current = Date.now();
    setCurrentStepIdx(0);
    setCompletedSteps({
      TURN_LEFT: false,
      TURN_RIGHT: false,
      LOOK_UP: false,
      LOOK_DOWN: false,
      BLINK: false,
      CENTER_CAPTURE: false,
    });
    setStepProgressPct(0);
    setWarningBanner(null);
    setErrorMessage(null);
    setIsDuplicateError(false);
    setCapturedPreviewUrl(null);
  }, []);

  const ensureFaceLandmarker = useCallback(async (): Promise<FaceLandmarker> => {
    if (landmarkerRef.current) return landmarkerRef.current;

    const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
    try {
      const lm = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: LOCAL_MODEL_PATH,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFacialTransformationMatrixes: true,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
      landmarkerRef.current = lm;
      return lm;
    } catch (gpuErr) {
      console.warn('[LiveFaceScanner] GPU delegate failed, falling back to CPU delegate:', gpuErr);
      const lmCpu = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: LOCAL_MODEL_PATH,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFacialTransformationMatrixes: true,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
      landmarkerRef.current = lmCpu;
      return lmCpu;
    }
  }, []);

  const requestCameraPermission = useCallback(async (): Promise<boolean> => {
    if (Capacitor.isNativePlatform()) {
      try {
        const perm = await CapacitorCamera.checkPermissions();
        if (perm.camera !== 'granted') {
          const requested = await CapacitorCamera.requestPermissions({ permissions: ['camera'] });
          if (requested.camera === 'denied') {
            return false;
          }
        }
      } catch (err) {
        console.warn('[LiveFaceScanner] Capacitor Camera permission check warning:', err);
      }
    }
    return true;
  }, []);

  const submitCapturedSelfie = useCallback(
    async (blob: Blob, previewDataUrl: string) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setPhase('uploading');
      setCapturedPreviewUrl(previewDataUrl);
      setStatusMessage(
        onCapture
          ? 'Verifying unique face & creating account...'
          : 'Verifying face uniqueness with AI security...'
      );
      stopResources();

      try {
        if (onCapture) {
          await onCapture(blob, previewDataUrl);
          setPhase('verified');
          setStatusMessage('Live face verified!');
          onVerified({
            faceVerificationToken: 'signup_completed',
            previewDataUrl,
          });
          return;
        }

        const formData = new FormData();
        formData.append('file', blob, `live-selfie-${Date.now()}.jpg`);
        if (identifierHint) {
          formData.append('phone', identifierHint);
        }

        if (mode === 'signup') {
          const { data } = await authApi.verifyFace(formData);
          if (data?.success && data?.data?.faceVerificationToken) {
            setPhase('verified');
            setStatusMessage('Live face verified!');
            onVerified({
              faceVerificationToken: data.data.faceVerificationToken,
              faceEmbedding: data.data.faceEmbedding,
              facePhotoUrl: data.data.facePhotoUrl,
              previewDataUrl,
            });
            return;
          }
          throw new Error(data?.error || 'Face verification failed.');
        } else {
          const { data } = await verificationApi.verifyFace(formData);
          if (data?.success && data?.data) {
            setPhase('verified');
            setStatusMessage('Live face verified!');
            onVerified({
              faceVerificationToken: 'profile_verified',
              facePhotoUrl: data.data.user?.verification?.facePhotoUrl,
              previewDataUrl,
              user: data.data.user,
            });
            return;
          }
          throw new Error(data?.error || 'Face verification failed.');
        }
      } catch (err: any) {
        const status = err?.response?.status;
        const code = err?.response?.data?.code;
        const serverMsg = err?.response?.data?.error || err?.response?.data?.message || err?.message;

        if (
          status === 409 &&
          (code === 'DUPLICATE_FACE' || String(serverMsg || '').toLowerCase().includes('duplicate account'))
        ) {
          const dupMsg = 'Duplicate account detected. Only one account is allowed per person.';
          setIsDuplicateError(true);
          setErrorMessage(dupMsg);
          setPhase('error');
          onError?.({ status: 409, code: 'DUPLICATE_FACE', message: dupMsg });
        } else {
          const msg = serverMsg || 'Face verification failed. Please ensure clear lighting and try again.';
          setIsDuplicateError(false);
          setErrorMessage(msg);
          setPhase('error');
          onError?.({ status, code, message: msg });
        }
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [identifierHint, mode, onCapture, onError, onVerified, stopResources]
  );

  const captureAndSubmitFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    // Capture clean unmirrored square center crop (max 720px) for InsightFace buffalo_l
    const size = Math.min(vw, vh, 720);
    const cropDim = Math.min(vw, vh);
    const sx = (vw - cropDim) / 2;
    const sy = (vh - cropDim) / 2;

    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, sx, sy, cropDim, cropDim, 0, 0, size, size);
    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.92);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrorMessage('Failed to capture selfie image. Please retry.');
          setPhase('error');
          return;
        }
        void submitCapturedSelfie(blob, previewDataUrl);
      },
      'image/jpeg',
      0.92
    );
  }, [submitCapturedSelfie]);

  const checkFrameLighting = useCallback((video: HTMLVideoElement): boolean => {
    const now = performance.now();
    if (now - lastLumCheckRef.current < 400) return true;
    lastLumCheckRef.current = now;

    if (!lumCanvasRef.current) {
      lumCanvasRef.current = document.createElement('canvas');
    }
    const c = lumCanvasRef.current;
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return true;

    ctx.drawImage(video, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    let sum = 0;
    const pxCount = 48 * 48;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const avg = sum / pxCount;
    return avg >= 24;
  }, []);

  const startScanner = useCallback(async () => {
    stopResources();
    resetProgressState();
    setPhase('initializing');
    setStatusMessage('Preparing camera & AI face detector...');

    const granted = await requestCameraPermission();
    if (!sessionActiveRef.current) return;

    if (!granted) {
      setPhase('permission_denied');
      setErrorMessage('Camera permission denied. Please grant camera access in device settings and retry.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPhase('error');
      setErrorMessage('Camera access is not supported in this browser or WebView.');
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
        audio: false,
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
      } catch (fallbackErr: any) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (finalErr: any) {
          const name = finalErr?.name || fallbackErr?.name || '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            setPhase('permission_denied');
            setErrorMessage('Camera permission denied. Please allow camera access and tap Retry.');
          } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
            setPhase('error');
            setErrorMessage('No front-facing camera found on this device.');
          } else if (name === 'NotReadableError' || name === 'TrackStartError') {
            setPhase('error');
            setErrorMessage('Camera is in use by another app. Close other camera apps and retry.');
          } else {
            setPhase('error');
            setErrorMessage(finalErr?.message || 'Could not start camera.');
          }
          return;
        }
      }
    }

    if (!sessionActiveRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    streamRef.current = stream;

    try {
      await ensureFaceLandmarker();
    } catch (mpErr: any) {
      console.error('[LiveFaceScanner] Failed to load MediaPipe FaceLandmarker:', mpErr);
      stopResources();
      setPhase('error');
      setErrorMessage('Failed to load on-device AI face detector. Please retry.');
      return;
    }

    if (!sessionActiveRef.current) return;

    setPhase('scanning');
    scanStartTimeRef.current = Date.now();
    setStatusMessage(CHALLENGE_STEPS[0].instruction);

    const attachAndRun = () => {
      const video = videoRef.current;
      if (!video || !streamRef.current) return;
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current;
      }
      video.play().catch(() => {});

      const detectLoop = () => {
        if (!sessionActiveRef.current || isSubmittingRef.current) return;
        const vid = videoRef.current;
        const landmarker = landmarkerRef.current;
        if (!vid || !landmarker || !streamRef.current) return;

        // Check scan timeout
        if (Date.now() - scanStartTimeRef.current > timeoutSeconds * 1000) {
          stopResources();
          setPhase('error');
          setErrorMessage('Verification timed out due to inactivity. Please try again in good lighting.');
          return;
        }

        if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = vid.currentTime;

          const hasGoodLighting = checkFrameLighting(vid);
          if (!hasGoodLighting) {
            setWarningBanner('Poor lighting detected — please move to a brighter area.');
            poseHoldStartRef.current = null;
            rafRef.current = requestAnimationFrame(detectLoop);
            return;
          }

          let result: FaceLandmarkerResult | null = null;
          try {
            result = landmarker.detectForVideo(vid, performance.now());
          } catch {
            result = null;
          }

          const detectedFaces = result?.faceLandmarks?.length || 0;
          setFaceCount(detectedFaces);

          if (detectedFaces === 0) {
            setWarningBanner('No face detected. Position your face inside the circle.');
            poseHoldStartRef.current = null;
            setStepProgressPct(0);
            rafRef.current = requestAnimationFrame(detectLoop);
            return;
          }

          if (detectedFaces > 1) {
            setWarningBanner('Multiple faces detected! Only one person allowed in frame.');
            poseHoldStartRef.current = null;
            setStepProgressPct(0);
            rafRef.current = requestAnimationFrame(detectLoop);
            return;
          }

          // Exactly 1 face detected
          const lm = result!.faceLandmarks[0];
          const nose = lm[1];
          const leftCheek = lm[234];
          const rightCheek = lm[454];
          const faceWidth = Math.abs(rightCheek.x - leftCheek.x);
          const faceCenteredInFrame =
            nose.x >= 0.22 && nose.x <= 0.78 && nose.y >= 0.18 && nose.y <= 0.82 && faceWidth >= 0.14;

          if (!faceCenteredInFrame) {
            setWarningBanner('Keep your face centered and clearly visible inside the circle.');
            poseHoldStartRef.current = null;
            setStepProgressPct(0);
            rafRef.current = requestAnimationFrame(detectLoop);
            return;
          }

          setWarningBanner(null);

          const pose = extractHeadPoseAngles(result!);
          if (!pose) {
            rafRef.current = requestAnimationFrame(detectLoop);
            return;
          }

          const currentStep = CHALLENGE_STEPS[stepIdxRef.current];
          if (!currentStep) return;

          const now = performance.now();
          let stepPassed = false;

          if (currentStep.id === 'TURN_LEFT') {
            const matches = pose.yawDeg >= YAW_THRESHOLD_DEG;
            if (matches) {
              if (!poseHoldStartRef.current) poseHoldStartRef.current = now;
              const elapsed = now - poseHoldStartRef.current;
              setStepProgressPct(clamp(Math.round((elapsed / POSE_HOLD_MS) * 100), 10, 100));
              if (elapsed >= POSE_HOLD_MS) stepPassed = true;
            } else {
              poseHoldStartRef.current = null;
              setStepProgressPct(clamp(Math.round((Math.max(0, pose.yawDeg) / YAW_THRESHOLD_DEG) * 85), 0, 85));
            }
          } else if (currentStep.id === 'TURN_RIGHT') {
            const matches = pose.yawDeg <= -YAW_THRESHOLD_DEG;
            if (matches) {
              if (!poseHoldStartRef.current) poseHoldStartRef.current = now;
              const elapsed = now - poseHoldStartRef.current;
              setStepProgressPct(clamp(Math.round((elapsed / POSE_HOLD_MS) * 100), 10, 100));
              if (elapsed >= POSE_HOLD_MS) stepPassed = true;
            } else {
              poseHoldStartRef.current = null;
              setStepProgressPct(clamp(Math.round((Math.max(0, -pose.yawDeg) / YAW_THRESHOLD_DEG) * 85), 0, 85));
            }
          } else if (currentStep.id === 'LOOK_UP') {
            const matches = pose.pitchDeg >= PITCH_THRESHOLD_DEG;
            if (matches) {
              if (!poseHoldStartRef.current) poseHoldStartRef.current = now;
              const elapsed = now - poseHoldStartRef.current;
              setStepProgressPct(clamp(Math.round((elapsed / POSE_HOLD_MS) * 100), 10, 100));
              if (elapsed >= POSE_HOLD_MS) stepPassed = true;
            } else {
              poseHoldStartRef.current = null;
              setStepProgressPct(clamp(Math.round((Math.max(0, pose.pitchDeg) / PITCH_THRESHOLD_DEG) * 85), 0, 85));
            }
          } else if (currentStep.id === 'LOOK_DOWN') {
            const matches = pose.pitchDeg <= -PITCH_THRESHOLD_DEG;
            if (matches) {
              if (!poseHoldStartRef.current) poseHoldStartRef.current = now;
              const elapsed = now - poseHoldStartRef.current;
              setStepProgressPct(clamp(Math.round((elapsed / POSE_HOLD_MS) * 100), 10, 100));
              if (elapsed >= POSE_HOLD_MS) stepPassed = true;
            } else {
              poseHoldStartRef.current = null;
              setStepProgressPct(clamp(Math.round((Math.max(0, -pose.pitchDeg) / PITCH_THRESHOLD_DEG) * 85), 0, 85));
            }
          } else if (currentStep.id === 'BLINK') {
            const blinkLeft = getBlendshapeScore(result!, 'eyeBlinkLeft');
            const blinkRight = getBlendshapeScore(result!, 'eyeBlinkRight');
            const eyesOpen = blinkLeft < BLINK_OPEN_THRESHOLD && blinkRight < BLINK_OPEN_THRESHOLD;
            const eyesClosed =
              (blinkLeft >= BLINK_CLOSED_THRESHOLD && blinkRight >= BLINK_CLOSED_THRESHOLD) ||
              (blinkLeft + blinkRight) * 0.5 >= BLINK_CLOSED_THRESHOLD + 0.03;

            if (blinkStageRef.current === 'waiting_open' && eyesOpen) {
              blinkStageRef.current = 'seen_open';
              setStepProgressPct(25);
            } else if (blinkStageRef.current === 'seen_open' && eyesClosed) {
              blinkStageRef.current = 'seen_closed';
              setStepProgressPct(75);
            } else if (blinkStageRef.current === 'seen_closed' && eyesOpen) {
              setStepProgressPct(100);
              stepPassed = true;
            }
          } else if (currentStep.id === 'CENTER_CAPTURE') {
            const blinkLeft = getBlendshapeScore(result!, 'eyeBlinkLeft');
            const blinkRight = getBlendshapeScore(result!, 'eyeBlinkRight');
            const isFrontal =
              Math.abs(pose.yawDeg) <= CENTER_TOLERANCE_DEG &&
              Math.abs(pose.pitchDeg) <= CENTER_TOLERANCE_DEG &&
              blinkLeft < 0.35 &&
              blinkRight < 0.35;

            if (isFrontal) {
              if (!poseHoldStartRef.current) poseHoldStartRef.current = now;
              const elapsed = now - poseHoldStartRef.current;
              setStepProgressPct(clamp(Math.round((elapsed / CENTER_HOLD_MS) * 100), 15, 100));
              if (elapsed >= CENTER_HOLD_MS) {
                setCompletedSteps((prev) => ({ ...prev, CENTER_CAPTURE: true }));
                captureAndSubmitFrame();
                return;
              }
            } else {
              poseHoldStartRef.current = null;
              setStepProgressPct(10);
            }
          }

          if (stepPassed) {
            const passedId = currentStep.id;
            poseHoldStartRef.current = null;
            setStepProgressPct(0);
            setCompletedSteps((prev) => ({ ...prev, [passedId]: true }));

            const nextIdx = stepIdxRef.current + 1;
            if (nextIdx < CHALLENGE_STEPS.length) {
              stepIdxRef.current = nextIdx;
              setCurrentStepIdx(nextIdx);
              setStatusMessage(CHALLENGE_STEPS[nextIdx].instruction);
              if (CHALLENGE_STEPS[nextIdx].id === 'BLINK') {
                blinkStageRef.current = 'waiting_open';
              }
            }
          }
        }

        rafRef.current = requestAnimationFrame(detectLoop);
      };

      rafRef.current = requestAnimationFrame(detectLoop);
    };

    // Wait briefly for React to mount <video> element after phase switches to 'scanning'
    requestAnimationFrame(() => attachAndRun());
  }, [
    captureAndSubmitFrame,
    checkFrameLighting,
    ensureFaceLandmarker,
    requestCameraPermission,
    resetProgressState,
    stopResources,
    timeoutSeconds,
  ]);

  useEffect(() => {
    sessionActiveRef.current = true;
    void startScanner();
    return () => {
      sessionActiveRef.current = false;
      stopResources();
    };
  }, [startScanner, stopResources]);

  const activeStep = CHALLENGE_STEPS[currentStepIdx] || CHALLENGE_STEPS[0];
  const completedCount = Object.values(completedSteps).filter(Boolean).length;
  const overallProgress =
    phase === 'verified' || phase === 'uploading'
      ? 100
      : Math.round(((completedCount + stepProgressPct / 100) / CHALLENGE_STEPS.length) * 100);

  const renderStepArrow = () => {
    if (phase !== 'scanning') return null;
    switch (activeStep.id) {
      case 'TURN_LEFT':
        return <ArrowLeftIcon className="w-5 h-5 text-cyan-300 animate-pulse" />;
      case 'TURN_RIGHT':
        return <ArrowRightIcon className="w-5 h-5 text-cyan-300 animate-pulse" />;
      case 'LOOK_UP':
        return <ArrowUpIcon className="w-5 h-5 text-cyan-300 animate-pulse" />;
      case 'LOOK_DOWN':
        return <ArrowDownIcon className="w-5 h-5 text-cyan-300 animate-pulse" />;
      case 'BLINK':
        return <EyeIcon className="w-5 h-5 text-amber-300 animate-pulse" />;
      case 'CENTER_CAPTURE':
        return <CameraIcon className="w-5 h-5 text-emerald-300 animate-pulse" />;
    }
  };

  const renderStepSmallIcon = (id: LivenessStepId, done: boolean) => {
    if (done) return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
    switch (id) {
      case 'TURN_LEFT':
        return <ArrowLeftIcon className="w-3 h-3" />;
      case 'TURN_RIGHT':
        return <ArrowRightIcon className="w-3 h-3" />;
      case 'LOOK_UP':
        return <ArrowUpIcon className="w-3 h-3" />;
      case 'LOOK_DOWN':
        return <ArrowDownIcon className="w-3 h-3" />;
      case 'BLINK':
        return <EyeIcon className="w-3 h-3" />;
      case 'CENTER_CAPTURE':
        return <CameraIcon className="w-3 h-3" />;
    }
  };

  const circumference = 2 * Math.PI * 136;
  const strokeDashoffset = circumference - (circumference * overallProgress) / 100;

  return (
    <div className="w-full flex flex-col items-center space-y-4 select-none">
      {/* Live Challenge Instruction Pill */}
      <div className="w-full max-w-xs text-center space-y-1.5">
        <div
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-extrabold transition-all shadow-md ${
            phase === 'verified'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : phase === 'uploading'
              ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40 animate-pulse'
              : phase === 'error' || phase === 'permission_denied'
              ? 'bg-red-500/20 text-red-200 border border-red-500/40'
              : warningBanner
              ? 'bg-amber-500/20 text-amber-200 border border-amber-500/50'
              : 'bg-cyan-500/15 text-white border border-cyan-400/40'
          }`}
        >
          {phase === 'initializing' || phase === 'uploading' ? (
            <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
          ) : phase === 'verified' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : phase === 'error' || phase === 'permission_denied' ? (
            <AlertCircle className="w-4 h-4 text-red-400" />
          ) : warningBanner ? (
            faceCount > 1 ? (
              <MultipleFacesIcon className="w-4 h-4 text-amber-300" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-300" />
            )
          ) : (
            renderStepArrow()
          )}
          <span>
            {phase === 'scanning'
              ? warningBanner || activeStep.instruction
              : statusMessage}
          </span>
        </div>

        {phase === 'scanning' && !warningBanner && (
          <p className="text-[11px] text-white/65">{activeStep.subHint}</p>
        )}
      </div>

      {/* Circular Face Scan Frame */}
      <div className="relative flex items-center justify-center">
        <svg className="w-72 h-72 -rotate-90 pointer-events-none z-20" viewBox="0 0 288 288">
          <circle
            cx="144"
            cy="144"
            r="136"
            className="stroke-white/15 fill-none"
            strokeWidth="5"
          />
          <circle
            cx="144"
            cy="144"
            r="136"
            className={`fill-none transition-all duration-150 ${
              phase === 'verified'
                ? 'stroke-emerald-400'
                : phase === 'error' || phase === 'permission_denied'
                ? 'stroke-red-500'
                : warningBanner
                ? 'stroke-amber-400'
                : 'stroke-cyan-400'
            }`}
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
          />
        </svg>

        <div
          className={`absolute w-64 h-64 rounded-full overflow-hidden border-4 bg-slate-950 flex items-center justify-center shadow-2xl transition-all ${
            phase === 'verified'
              ? 'border-emerald-400 shadow-emerald-500/30'
              : phase === 'error' || phase === 'permission_denied'
              ? 'border-red-500 shadow-red-500/30'
              : warningBanner
              ? 'border-amber-400 shadow-amber-500/20'
              : 'border-cyan-400/70 shadow-cyan-500/20'
          }`}
        >
          {phase === 'uploading' ? (
            <div className="relative w-full h-full flex flex-col items-center justify-center">
              {capturedPreviewUrl && (
                <img
                  src={capturedPreviewUrl}
                  alt="Captured selfie"
                  className="absolute inset-0 w-full h-full object-cover opacity-35 -scale-x-100"
                />
              )}
              <div className="relative z-10 flex flex-col items-center gap-2 p-4 text-center">
                <Loader2 className="w-10 h-10 text-purple-300 animate-spin" />
                <p className="text-xs font-bold text-white">AI Duplicate Check...</p>
                <p className="text-[11px] text-white/75">Verifying unique identity</p>
              </div>
            </div>
          ) : phase === 'verified' ? (
            <div className="flex flex-col items-center gap-2.5 p-4 text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-9 h-9 text-emerald-400" />
              </div>
              <p className="text-sm font-bold text-emerald-300">Live Face Verified</p>
            </div>
          ) : phase === 'error' || phase === 'permission_denied' ? (
            <div className="flex flex-col items-center gap-2 p-5 text-center">
              <div className="w-12 h-12 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center">
                <XCircle className="w-7 h-7 text-red-400" />
              </div>
              <p className="text-xs font-bold text-red-200">
                {phase === 'permission_denied'
                  ? 'Camera Access Denied'
                  : isDuplicateError
                  ? 'Duplicate Face Blocked'
                  : 'Verification Interrupted'}
              </p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover transform -scale-x-100"
              />
              {phase === 'initializing' && (
                <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
                  <span className="text-xs font-medium text-white/80">Starting camera...</span>
                </div>
              )}

              {/* Directional Guidance Overlay Arrows inside Circle */}
              {phase === 'scanning' && !warningBanner && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div
                    className={`w-44 h-52 rounded-[50%] border-2 transition-colors ${
                      activeStep.id === 'CENTER_CAPTURE'
                        ? 'border-emerald-400/80 shadow-[0_0_20px_rgba(52,211,153,0.4)]'
                        : 'border-dashed border-white/40'
                    }`}
                  />
                  {activeStep.id === 'TURN_LEFT' && (
                    <div className="absolute left-3 bg-cyan-500/80 text-white p-1.5 rounded-full animate-bounce shadow-lg">
                      <ArrowLeftIcon className="w-4 h-4" />
                    </div>
                  )}
                  {activeStep.id === 'TURN_RIGHT' && (
                    <div className="absolute right-3 bg-cyan-500/80 text-white p-1.5 rounded-full animate-bounce shadow-lg">
                      <ArrowRightIcon className="w-4 h-4" />
                    </div>
                  )}
                  {activeStep.id === 'LOOK_UP' && (
                    <div className="absolute top-3 bg-cyan-500/80 text-white p-1.5 rounded-full animate-bounce shadow-lg">
                      <ArrowUpIcon className="w-4 h-4" />
                    </div>
                  )}
                  {activeStep.id === 'LOOK_DOWN' && (
                    <div className="absolute bottom-3 bg-cyan-500/80 text-white p-1.5 rounded-full animate-bounce shadow-lg">
                      <ArrowDownIcon className="w-4 h-4" />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Multi-Step Challenge Checklist Indicators */}
      <div className="w-full max-w-xs grid grid-cols-6 gap-1.5">
        {CHALLENGE_STEPS.map((step, idx) => {
          const isDone = completedSteps[step.id];
          const isCurrent = phase === 'scanning' && idx === currentStepIdx;
          return (
            <div
              key={step.id}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl border text-[10px] font-bold transition-all ${
                isDone
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : isCurrent
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 scale-105 shadow-sm'
                  : 'bg-white/5 border-white/10 text-white/45'
              }`}
            >
              {renderStepSmallIcon(step.id, isDone)}
              <span className="mt-0.5 truncate">{step.shortLabel}</span>
            </div>
          );
        })}
      </div>

      {/* Detailed Error Alert & Retry Action */}
      {errorMessage && (phase === 'error' || phase === 'permission_denied') && (
        <div className="w-full max-w-xs space-y-2.5">
          <div className="p-3 rounded-xl bg-red-950/90 border border-red-500/50 text-red-200 text-xs font-semibold flex items-start gap-2">
            <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
          {!isDuplicateError && (
            <button
              type="button"
              onClick={() => void startScanner()}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 font-bold text-white text-xs flex items-center justify-center gap-2 shadow-lg transition-all"
            >
              <RefreshCw className="w-4 h-4" /> Retry Live Face Scan
            </button>
          )}
        </div>
      )}

      {/* Security Guarantee Footer */}
      <div className="w-full max-w-xs flex items-center justify-center gap-2 py-2 px-3 bg-white/5 rounded-xl border border-white/10 text-white/65 text-[11px]">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>Live in-app camera only • 1 person per account enforced</span>
      </div>

      {onCancel && phase !== 'uploading' && phase !== 'verified' && (
        <button
          type="button"
          onClick={() => {
            stopResources();
            onCancel();
          }}
          className="text-xs font-semibold text-white/60 hover:text-white underline underline-offset-2"
        >
          Go Back
        </button>
      )}
    </div>
  );
};
