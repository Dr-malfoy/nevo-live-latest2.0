import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiVideoCameraFill as Video,
  PiVideoCameraSlashFill as VideoOff,
  PiMicrophoneFill as Mic,
  PiMicrophoneSlashFill as MicOff,
  PiGameControllerFill as Gamepad2,
  PiCameraRotateBold as FlipCamera,
  PiSparkleFill as Sparkles,
  PiShieldCheckFill as ShieldCheck,
  PiXBold as CloseIcon,
  PiCameraBold as CameraIcon,
  PiBellFill as BellIcon,
  PiTrashBold as TrashIcon,
  PiPencilSimpleLineBold as PencilIcon,
  PiMagicWandFill as WandIcon,
  PiDotsThreeBold as DotsThreeIcon,
  PiMapPinSimpleBold as PinOnIcon,
  PiArrowsHorizontalBold as MirrorIcon,
  PiCaretRightBold as ChevronRightIcon,
  PiLightningFill as LightningIcon,
  PiCoinsFill as CoinsIcon,
} from 'react-icons/pi';
import { VerificationGateModal } from '../components/ui';
import { streamsApi, uploadApi } from '../api';
import { hostWageApi, type HostWageStatus } from '../api/hostWage.api';
import { roomsApi } from '../api/rooms.api';
import { useAuthStore, useUIStore, useBeautyStore } from '../stores';
import { canUseLiveFeatures } from '../services/verification';
import { getMediaUrl } from '../lib/media';
import { GenderSelectionModal } from '../components/user';
import { getOptimalCameraId } from '../hooks/useAgora';
import {
  DeepARBeautyPipeline,
  AR_STICKER_OPTIONS,
  DEEPAR_LICENSE_KEY,
} from '../services/deepArBeautyPipeline';

interface FilterPreset {
  id: string;
  name: string;
  css: string;
}

const FILTER_PRESETS: FilterPreset[] = [
  { id: 'natural', name: 'Original', css: 'none' },
  { id: 'glow', name: 'Studio Glow', css: 'contrast(1.08) brightness(1.06) saturate(1.12)' },
  { id: 'warm', name: 'Warm Sunset', css: 'sepia(0.12) saturate(1.18) brightness(1.04)' },
  { id: 'vivid', name: 'Vivid Pop', css: 'saturate(1.28) contrast(1.06)' },
  { id: 'silk', name: 'Soft Radiant', css: 'brightness(1.07) contrast(0.96) saturate(1.08)' },
];

const LIVE_CATEGORIES = [
  { id: 'chatting', label: 'Chatting', apiCategory: 'talk' as const },
  { id: 'singing', label: 'Singing', apiCategory: 'music' as const },
  { id: 'dancing', label: 'Dancing', apiCategory: 'other' as const },
  { id: 'makeup', label: 'Makeup', apiCategory: 'other' as const },
  { id: 'gaming', label: 'Gaming', apiCategory: 'game' as const },
];

const STREAM_MODES = [
  { value: 'video' as const, label: 'Video Live', icon: Video },
  { value: 'voice' as const, label: 'Voice Party', icon: Mic },
  { value: 'game' as const, label: 'Game Live', icon: Gamepad2 },
];

export const GoLive: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuthStore();
  const showToast = useUIStore((s) => s.showToast);

  const [title, setTitle] = useState('');
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const paramType = searchParams.get('type');
  const [type, setType] = useState<'video' | 'voice' | 'game'>(
    paramType === 'voice' || paramType === 'party' ? 'voice' : paramType === 'game' ? 'game' : 'video'
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    paramType === 'game' ? 'gaming' : 'chatting'
  );

  const [loading, setLoading] = useState(false);
  const [showGate, setShowGate] = useState(false);
  const [showGenderModal, setShowGenderModal] = useState(false);
  const [showGuidelines, setShowGuidelines] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [notifyFollowers, setNotifyFollowers] = useState(true);
  const [hostWageStatus, setHostWageStatus] = useState<HostWageStatus | null>(null);

  useEffect(() => {
    let active = true;
    hostWageApi
      .getStatus()
      .then((res) => {
        if (active && res.data?.data) {
          setHostWageStatus(res.data.data);
        }
      })
      .catch(() => {
        // Non-blocking: banner is omitted if status fails to load
      });
    return () => {
      active = false;
    };
  }, []);

  // Camera preview & beauty controls
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(true);
  const [micActive, setMicActive] = useState(true);
  const [mirrorOn, setMirrorOn] = useState(true);
  const [hideLocation, setHideLocation] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [hasCameraAccess, setHasCameraAccess] = useState<boolean | null>(null);
  const [activeFilterId, setActiveFilterId] = useState<string>('glow');
  const [showFilterPicker, setShowFilterPicker] = useState(false);
  const previewPipelineRef = useRef<DeepARBeautyPipeline | null>(null);
  const {
    smoothness: beautySmooth,
    whitening: beautyBright,
    activeSticker,
    setSmoothness: setBeautySmooth,
    setWhitening: setBeautyBright,
    setActiveSticker,
  } = useBeautyStore();

  // Party setup options (when type === 'voice')
  const [partyMediaMode, setPartyMediaMode] = useState<'video' | 'voice'>('video');
  const [partyLayout, setPartyLayout] = useState<'4' | '9' | 'featured' | '16'>('4');
  const [partyPrivate, setPartyPrivate] = useState(false);
  const [partyPassword, setPartyPassword] = useState('');

  useEffect(() => {
    const t = searchParams.get('type');
    if (t === 'party' || t === 'voice') {
      setType('voice');
    } else if (t === 'game') {
      setType('game');
      setSelectedCategoryId('gaming');
    }
  }, [searchParams]);

  // Set default title if empty so user can tap Go Live immediately or edit freely
  useEffect(() => {
    if (!title) {
      if (type === 'voice') {
        setTitle(`${user?.nickname || 'Creator'}'s Voice Lounge`);
      } else if (type === 'game') {
        setTitle(`Gaming Live with ${user?.nickname || 'Me'}`);
      } else {
        setTitle(`Live with ${user?.nickname || 'Me'}`);
      }
    }
  }, [type, user?.nickname]);

  const releaseCameraPreview = useCallback(async () => {
    if (previewPipelineRef.current) {
      const pipe = previewPipelineRef.current;
      previewPipelineRef.current = null;
      await pipe.destroy().catch(() => {});
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Manage camera preview stream
  useEffect(() => {
    let isCancelled = false;

    const stopExistingStream = () => {
      void releaseCameraPreview();
    };

    const shouldShowCameraPreview = (type !== 'voice' || partyMediaMode === 'video') && cameraActive;

    if (!shouldShowCameraPreview) {
      stopExistingStream();
      return;
    }

    const startCamera = async () => {
      stopExistingStream();
      try {
        if (!navigator?.mediaDevices?.getUserMedia) {
          setHasCameraAccess(false);
          return;
        }

        const targetCameraId = await getOptimalCameraId(facingMode);

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: targetCameraId ? { ideal: targetCameraId } : undefined,
            facingMode,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;
        const { smoothness: s, whitening: w, activeSticker: st } = useBeautyStore.getState();
        if (s > 0.001 || w > 0.001 || st !== 'none') {
          try {
            const pipeline = new DeepARBeautyPipeline(DEEPAR_LICENSE_KEY);
            const processedTrack = await pipeline.start(stream, { smoothness: s, whitening: w, sticker: st });
            if (isCancelled) {
              await pipeline.destroy();
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            previewPipelineRef.current = pipeline;
            if (videoRef.current) {
              videoRef.current.srcObject = new MediaStream([processedTrack]);
              videoRef.current.play().catch(() => {});
            }
          } catch {
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.play().catch(() => {});
            }
          }
        } else if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setHasCameraAccess(true);
      } catch (err) {
        console.warn('Camera preview not available:', err);
        if (!isCancelled) {
          setHasCameraAccess(false);
        }
      }
    };

    startCamera();

    return () => {
      isCancelled = true;
      stopExistingStream();
    };
  }, [type, partyMediaMode, cameraActive, facingMode]);

  // Sync face-only beauty & AR stickers to GoLive preview pipeline in real-time
  useEffect(() => {
    const rawStream = mediaStreamRef.current;
    if (!rawStream || !hasCameraAccess) return;

    const needsPipeline = beautySmooth > 0.001 || beautyBright > 0.001 || activeSticker !== 'none';
    if (previewPipelineRef.current) {
      previewPipelineRef.current.setSmoothing(beautySmooth);
      previewPipelineRef.current.setWhitening(beautyBright);
      void previewPipelineRef.current.setSticker(activeSticker);
      return;
    }

    if (!needsPipeline) return;
    let cancelled = false;
    (async () => {
      try {
        const pipeline = new DeepARBeautyPipeline(DEEPAR_LICENSE_KEY);
        const processedTrack = await pipeline.start(rawStream, {
          smoothness: beautySmooth,
          whitening: beautyBright,
          sticker: activeSticker,
        });
        if (cancelled) {
          await pipeline.destroy();
          return;
        }
        previewPipelineRef.current = pipeline;
        if (videoRef.current) {
          videoRef.current.srcObject = new MediaStream([processedTrack]);
          videoRef.current.play().catch(() => {});
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [beautySmooth, beautyBright, activeSticker, hasCameraAccess]);

  const toggleCamera = () => {
    setCameraActive((prev) => !prev);
  };

  const toggleMic = () => {
    setMicActive((prev) => !prev);
  };

  const flipCamera = () => {
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const handleSelectThumbnail = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showToast('Image must be under 5MB', 'error');
        return;
      }
      setThumbnail(file);
      setThumbnailPreview(URL.createObjectURL(file));
    }
  };

  const clearThumbnail = () => {
    setThumbnail(null);
    setThumbnailPreview(null);
    if (thumbnailInputRef.current) {
      thumbnailInputRef.current.value = '';
    }
  };

  const handleGoLive = async () => {
    if (!title.trim()) {
      showToast('Please enter a stream title', 'warning');
      titleInputRef.current?.focus();
      return;
    }

    // Mandatory Gender check
    if (!user?.gender || user.gender === 'unspecified') {
      setShowGenderModal(true);
      return;
    }

    // Live Face Verification gate for going live
    if (!canUseLiveFeatures(user?.verification, user?.role)) {
      setShowGate(true);
      return;
    }

    setLoading(true);
    let coverUrl = '';
    if (thumbnail) {
      try {
        coverUrl = await uploadApi.upload(thumbnail);
      } catch (err) {
        showToast('Failed to upload cover photo', 'error');
        setLoading(false);
        return;
      }
    }

    try {
      if (type === 'voice') {
        if (partyPrivate && !partyPassword.trim()) {
          showToast('Please enter a password for the private party room', 'error');
          setLoading(false);
          setShowSettingsSheet(true);
          return;
        }
        const seatCountMap: Record<'4' | '9' | 'featured' | '16', number> = {
          '4': 4,
          featured: 8,
          '9': 9,
          '16': 16,
        };
        const selectedCat = LIVE_CATEGORIES.find((c) => c.id === selectedCategoryId) || LIVE_CATEGORIES[0];
        const { data } = await roomsApi.create({
          name: title.trim(),
          seatCount: seatCountMap[partyLayout],
          layout: partyLayout,
          mode: partyMediaMode,
          cover: coverUrl,
          category: selectedCat.label,
          isPrivate: partyPrivate,
          password: partyPrivate ? partyPassword.trim() : undefined,
        });
        if (data.success && data.data?._id) {
          if (partyPrivate && partyPassword.trim()) {
            sessionStorage.setItem(`party_pwd_${data.data._id}`, partyPassword.trim());
          }
          showToast('Party room created!', 'success');
          await releaseCameraPreview();
          await new Promise((r) => setTimeout(r, 150));
          navigate(`/party/${data.data._id}`, { replace: true });
          return;
        }
      }

      // One user = one active live session. Check before creating a new one.
      const active = await streamsApi.getMyActiveStream();
      if (active.data.success && active.data.data?._id) {
        showToast('You are already live on another session', 'info');
        await releaseCameraPreview();
        await new Promise((r) => setTimeout(r, 150));
        navigate(`/live/${active.data.data._id}`, { replace: true });
        return;
      }

      const selectedCat = LIVE_CATEGORIES.find((c) => c.id === selectedCategoryId) || LIVE_CATEGORIES[0];
      const { data } = await streamsApi.createStream({
        title: title.trim(),
        type,
        category: type === 'game' ? 'game' : selectedCat.apiCategory,
        cover: coverUrl,
      });
      if (data.success && data.data) {
        await releaseCameraPreview();
        await new Promise((r) => setTimeout(r, 150));
        navigate(`/live/${data.data._id}`, { replace: true });
      }
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to start stream', 'error');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const activeFilter = FILTER_PRESETS.find((f) => f.id === activeFilterId) || FILTER_PRESETS[0];
  // Color preset only — face beauty & AR stickers are rendered into the video stream (zero background change)
  const combinedFilterCss = activeFilter.css !== 'none' ? activeFilter.css : 'none';

  const coverSrc = thumbnailPreview
    ? getMediaUrl(thumbnailPreview)
    : user?.avatar
    ? getMediaUrl(user.avatar)
    : '';

  return (
    <div className="fixed inset-0 w-full h-[100dvh] bg-black text-white overflow-hidden flex flex-col justify-between select-none">
      {/* Hidden Cover File Input */}
      <input
        type="file"
        ref={thumbnailInputRef}
        className="hidden"
        accept="image/png,image/jpeg,image/webp,image/jpg"
        onChange={handleSelectThumbnail}
      />

      {/* ── Full-Screen Live Camera Background ────────────────────────── */}
      <div className="absolute inset-0 z-0 bg-[#0d0e15]">
        {(type !== 'voice' || partyMediaMode === 'video') && cameraActive && hasCameraAccess !== false ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover transition-all duration-300 ${
              facingMode === 'user' && mirrorOn ? 'scale-x-[-1]' : 'scale-x-100'
            }`}
            style={{ filter: combinedFilterCss }}
          />
        ) : type === 'voice' && partyMediaMode === 'voice' ? (
          <div className="w-full h-full relative flex flex-col items-center justify-center bg-gradient-to-b from-[#1e1638] via-[#120d26] to-[#080612] px-6">
            {coverSrc && (
              <img
                src={coverSrc}
                alt=""
                className="absolute inset-0 w-full h-full object-cover opacity-25 blur-xl scale-110 pointer-events-none"
                crossOrigin="anonymous"
              />
            )}
            <div className="relative z-10 flex flex-col items-center">
              <div className="w-28 h-28 rounded-full p-1 bg-gradient-to-tr from-[#5B52FF] via-[#ff4f7a] to-[#2AB6E4] shadow-[0_0_36px_rgba(91,82,255,0.45)] mb-4">
                {coverSrc ? (
                  <img
                    src={coverSrc}
                    alt=""
                    className="w-full h-full rounded-full object-cover"
                    crossOrigin="anonymous"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-black/50 flex items-center justify-center">
                    <Mic className="w-10 h-10 text-white" />
                  </div>
                )}
              </div>
              <p className="text-sm font-bold text-white/95">Voice Party Room Ready</p>
              <p className="text-xs text-white/60 mt-1">
                {partyLayout === '4' ? '4 Seats' : partyLayout === '9' ? '9 Seats' : partyLayout === 'featured' ? '8 Seats (Featured)' : '16 Seats'} · Audio Broadcast
              </p>
            </div>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#161826] via-[#0e0f17] to-black px-6">
            <div className="w-24 h-24 rounded-full border-2 border-dashed border-white/20 p-1 mb-3 flex items-center justify-center overflow-hidden">
              {user?.avatar ? (
                <img
                  src={getMediaUrl(user.avatar)}
                  alt=""
                  className="w-full h-full object-cover rounded-full opacity-60"
                  crossOrigin="anonymous"
                />
              ) : (
                <VideoOff className="w-8 h-8 text-white/40" />
              )}
            </div>
            <p className="text-sm font-semibold text-white/80">Camera is Off</p>
            <p className="text-xs text-white/45 mt-1 text-center">
              {hasCameraAccess === false
                ? 'Camera permission denied or unavailable'
                : 'Enable camera from settings below'}
            </p>
            {hasCameraAccess !== false && (
              <button
                type="button"
                onClick={toggleCamera}
                className="mt-3 px-4 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-all"
              >
                Turn On Camera
              </button>
            )}
          </div>
        )}

        {/* Top & bottom subtle gradient scrims for legibility */}
        <div className="absolute top-0 inset-x-0 h-56 bg-gradient-to-b from-black/55 via-black/15 to-transparent pointer-events-none" />
        <div className="absolute bottom-0 inset-x-0 h-40 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />
      </div>

      {/* ── Top Header + Frosted Cover/Title/Category Card ────────────── */}
      <div className="relative z-20 flex flex-col max-w-lg w-full mx-auto">
        {/* Top Icon Row */}
        <header
          className="flex items-center justify-between px-4 pb-2"
          style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Close"
              className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-90 transition-all"
            >
              <CloseIcon className="w-6 h-6 drop-shadow" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setHideLocation((prev) => {
                  const next = !prev;
                  showToast(next ? 'Location hidden' : 'Location visible', 'info');
                  return next;
                });
              }}
              aria-label="Toggle location visibility"
              className="relative w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-90 transition-all"
            >
              <PinOnIcon className={`w-6 h-6 drop-shadow ${hideLocation ? 'opacity-75' : ''}`} />
              {hideLocation && (
                <span className="absolute w-6 h-0.5 bg-white rotate-45 rounded-full shadow" />
              )}
            </button>

            {(type !== 'voice' || partyMediaMode === 'video') && (
              <button
                type="button"
                onClick={flipCamera}
                aria-label="Flip camera"
                className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-90 transition-all"
              >
                <FlipCamera className="w-6 h-6 drop-shadow" />
              </button>
            )}
          </div>
        </header>

        {/* Frosted Glass Setup Card: Cover + Editable Title + Category Pills */}
        <div className="mx-4 mt-2 rounded-2xl bg-black/35 backdrop-blur-md border border-white/15 p-3 shadow-lg">
          <div className="flex items-center gap-3">
            {/* Left Square Cover Box */}
            <button
              type="button"
              onClick={() => thumbnailInputRef.current?.click()}
              className="relative w-[68px] h-[68px] rounded-xl overflow-hidden shrink-0 border border-white/25 bg-black/50 group active:scale-95 transition-transform"
            >
              {coverSrc ? (
                <img
                  src={coverSrc}
                  alt="Cover"
                  className="w-full h-full object-cover"
                  crossOrigin="anonymous"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white/50">
                  <CameraIcon className="w-6 h-6" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-black/65 py-0.5 text-center">
                <span className="text-[10px] font-semibold text-white leading-tight block">
                  Change Cover
                </span>
              </div>
            </button>

            {/* Right Column: Title Input + Category Pills */}
            <div className="flex-1 min-w-0 flex flex-col gap-2.5">
              {/* Editable Title Row */}
              <div className="flex items-center gap-2">
                <input
                  ref={titleInputRef}
                  type="text"
                  maxLength={60}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Add a live title..."
                  className="flex-1 min-w-0 bg-transparent text-[15px] font-semibold text-white placeholder:text-white/60 outline-none"
                />
                <button
                  type="button"
                  onClick={() => titleInputRef.current?.focus()}
                  aria-label="Edit title"
                  className="p-1 text-white/80 hover:text-white shrink-0"
                >
                  <PencilIcon className="w-4 h-4" />
                </button>
              </div>

              {/* Horizontal Category Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {LIVE_CATEGORIES.map((cat) => {
                  const isSelected = selectedCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(cat.id);
                        if (cat.id === 'gaming') {
                          setType('game');
                        } else if (type === 'game') {
                          setType('video');
                        }
                      }}
                      className={`px-3 py-1 rounded-full text-xs shrink-0 transition-all ${
                        isSelected
                          ? 'border border-white bg-white/15 text-white font-semibold'
                          : 'border border-transparent bg-white/10 text-white/75 hover:bg-white/20'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Host Hourly Rate & Level-Up Criteria Banner ─────────────────── */}
      {hostWageStatus && hostWageStatus.eligible && (
        <div className="relative z-20 max-w-lg w-full mx-auto px-5 pt-2.5">
          <button
            type="button"
            onClick={() => navigate('/rewards?group=live')}
            className="bg-black/35 backdrop-blur-md rounded-2xl px-3 py-2.5 flex items-center gap-3 w-full text-left border border-white/10 hover:bg-black/45 active:scale-[0.99] transition-all"
          >
            {/* Left Icon: Glowing Level/Coin Badge */}
            <div className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-br from-amber-400 via-pink-500 to-purple-600 p-[1.5px] shadow-[0_0_16px_rgba(244,114,182,0.45)]">
              <div className="w-full h-full rounded-[10px] bg-black/55 backdrop-blur-sm flex items-center justify-center">
                <CoinsIcon className="w-5 h-5 text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.8)]" />
              </div>
            </div>

            {/* Center Content: Two Rows */}
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              {/* Top Row */}
              <div className="flex items-center gap-1.5 flex-wrap leading-tight">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gradient-to-tr from-pink-500 to-amber-400 shrink-0">
                  <CoinsIcon className="w-2.5 h-2.5 text-white" />
                </span>
                <span className="text-white font-bold text-sm tracking-tight">
                  {hostWageStatus.currentHourlyRate.toLocaleString('en-US')}/h
                </span>
                <span className="text-white/70 text-xs truncate">
                  {hostWageStatus.upcomingTiers.length === 0
                    ? 'Max level reached'
                    : `${hostWageStatus.pointsLeftToLevelUp.toLocaleString('en-US')} points left to level up`}
                </span>
              </div>

              {/* Bottom Row: Horizontal Scrollable Tier Pills */}
              {hostWageStatus.upcomingTiers.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {hostWageStatus.upcomingTiers.map((rate, idx) => {
                    const isNextTier = idx === 0;
                    return (
                      <div
                        key={rate}
                        className={`relative overflow-hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold flex items-center gap-0.5 ${
                          isNextTier
                            ? 'bg-white/20 text-white border border-white/80'
                            : 'bg-white/15 text-white/70 border border-transparent'
                        }`}
                      >
                        <LightningIcon className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                        <span>{rate.toLocaleString('en-US')}/h</span>
                        {isNextTier && (
                          <div
                            className="absolute bottom-0 left-0 h-[2px] bg-gradient-to-r from-amber-300 to-pink-400 transition-all duration-300"
                            style={{ width: `${hostWageStatus.progressPercent}%` }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Action: Chevron */}
            <ChevronRightIcon className="w-4 h-4 text-white/70 shrink-0" />
          </button>
        </div>
      )}

      {/* ── Open Center Camera Preview Spacer ─────────────────────────── */}
      <div className="flex-1 pointer-events-none" />

      {/* ── Go Party Video/Voice Toggle & Seat Layout Selector (Reference 1) ── */}
      {type === 'voice' && (
        <div className="relative z-20 max-w-lg w-full mx-auto px-5 pb-2 flex flex-col items-center gap-4">
          {/* Video / Voice Pill Toggle */}
          <div className="inline-flex items-center p-1 rounded-full bg-black/45 backdrop-blur-md border border-white/15 shadow-lg">
            <button
              type="button"
              onClick={() => {
                setPartyMediaMode('video');
                setCameraActive(true);
              }}
              className={`px-6 py-1.5 rounded-full text-xs font-bold transition-all ${
                partyMediaMode === 'video'
                  ? 'bg-[#5B6BFF] text-white shadow-[0_2px_12px_rgba(91,107,255,0.5)]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Video
            </button>
            <button
              type="button"
              onClick={() => setPartyMediaMode('voice')}
              className={`px-6 py-1.5 rounded-full text-xs font-bold transition-all ${
                partyMediaMode === 'voice'
                  ? 'bg-[#5B6BFF] text-white shadow-[0_2px_12px_rgba(91,107,255,0.5)]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              Voice
            </button>
          </div>

          {/* 4 Layout Selector Grid Icons */}
          <div className="w-full max-w-[320px] grid grid-cols-4 gap-5 items-center justify-items-center">
            {/* 1. 4-Seat (2x2) */}
            <button
              type="button"
              onClick={() => setPartyLayout('4')}
              aria-label="4 Seats Layout"
              className={`p-1.5 rounded-xl transition-all active:scale-95 ${
                partyLayout === '4'
                  ? 'opacity-100 scale-105 drop-shadow-[0_0_10px_rgba(255,255,255,0.45)]'
                  : 'opacity-45 hover:opacity-75'
              }`}
            >
              <div className="w-11 h-11 grid grid-cols-2 grid-rows-2 gap-1">
                <span className="rounded-[4px] bg-white" />
                <span className="rounded-[4px] bg-white" />
                <span className="rounded-[4px] bg-white" />
                <span className="rounded-[4px] bg-white" />
              </div>
            </button>

            {/* 2. 9-Seat (3x3) */}
            <button
              type="button"
              onClick={() => setPartyLayout('9')}
              aria-label="9 Seats Layout"
              className={`p-1.5 rounded-xl transition-all active:scale-95 ${
                partyLayout === '9'
                  ? 'opacity-100 scale-105 drop-shadow-[0_0_10px_rgba(255,255,255,0.45)]'
                  : 'opacity-45 hover:opacity-75'
              }`}
            >
              <div className="w-11 h-11 grid grid-cols-3 grid-rows-3 gap-0.5">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <span key={idx} className="rounded-[2.5px] bg-white" />
                ))}
              </div>
            </button>

            {/* 3. Featured 8-Seat (1 Tall Left + 1 Top Right + 6 Bottom Right) */}
            <button
              type="button"
              onClick={() => setPartyLayout('featured')}
              aria-label="Featured 8 Seats Layout"
              className={`p-1.5 rounded-xl transition-all active:scale-95 ${
                partyLayout === 'featured'
                  ? 'opacity-100 scale-105 drop-shadow-[0_0_10px_rgba(255,255,255,0.45)]'
                  : 'opacity-45 hover:opacity-75'
              }`}
            >
              <div className="w-11 h-11 grid grid-cols-4 grid-rows-4 gap-0.5">
                <span className="col-span-2 row-span-4 rounded-[3px] bg-white" />
                <span className="col-span-2 row-span-2 rounded-[3px] bg-white" />
                <span className="col-span-1 row-span-1 rounded-[2px] bg-white" />
                <span className="col-span-1 row-span-1 rounded-[2px] bg-white" />
                <span className="col-span-1 row-span-1 rounded-[2px] bg-white" />
                <span className="col-span-1 row-span-1 rounded-[2px] bg-white" />
              </div>
            </button>

            {/* 4. 16-Seat (4x4) */}
            <button
              type="button"
              onClick={() => setPartyLayout('16')}
              aria-label="16 Seats Layout"
              className={`p-1.5 rounded-xl transition-all active:scale-95 ${
                partyLayout === '16'
                  ? 'opacity-100 scale-105 drop-shadow-[0_0_10px_rgba(255,255,255,0.45)]'
                  : 'opacity-45 hover:opacity-75'
              }`}
            >
              <div className="w-11 h-11 grid grid-cols-4 grid-rows-4 gap-0.5">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <span key={idx} className="rounded-[2px] bg-white" />
                ))}
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ── Bottom Action Bar: Beauty/Filter | Go Live | 3 Dots ───────── */}
      <div
        className="relative z-20 max-w-lg w-full mx-auto px-5 pt-3 flex items-center justify-between gap-3.5"
        style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        {/* Left: Beauty & Filter Button */}
        <button
          type="button"
          onClick={() => {
            setShowSettingsSheet(false);
            setShowFilterPicker(true);
          }}
          aria-label="Beauty and filters"
          className="w-12 h-12 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center shrink-0 text-white hover:bg-black/65 active:scale-95 transition-all"
        >
          <WandIcon className="w-5 h-5" />
        </button>

        {/* Center: Primary Go Live Button */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={handleGoLive}
          disabled={loading}
          className="flex-1 h-12 rounded-full bg-gradient-to-r from-[#5B52FF] to-[#6B5BFF] hover:brightness-110 text-white font-bold text-[16px] shadow-[0_8px_28px_rgba(91,82,255,0.45)] flex items-center justify-center gap-2 transition-all disabled:opacity-60"
        >
          {loading ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>Starting...</span>
            </>
          ) : (
            <span>{type === 'voice' ? 'Hold A Party' : 'Go Live'}</span>
          )}
        </motion.button>

        {/* Right: 3 Dots Other Settings Button */}
        <button
          type="button"
          onClick={() => {
            setShowFilterPicker(false);
            setShowSettingsSheet(true);
          }}
          aria-label="Other settings"
          className="w-12 h-12 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center shrink-0 text-white hover:bg-black/65 active:scale-95 transition-all relative"
        >
          <DotsThreeIcon className="w-6 h-6" />
        </button>
      </div>

      {/* ── Beauty & Filter Bottom Sheet ──────────────────────────────── */}
      <AnimatePresence>
        {showFilterPicker && (
          <div
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 backdrop-blur-[2px]"
            onClick={() => setShowFilterPicker(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-t-3xl bg-[#151624]/95 backdrop-blur-xl border-t border-white/15 p-5 space-y-5 text-white"
              style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold">Beauty & Filters</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilterPicker(false)}
                  className="text-xs font-semibold text-white/70 hover:text-white px-2.5 py-1 rounded-full bg-white/10"
                >
                  Done
                </button>
              </div>

              {/* Filter Presets */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-white/50 uppercase tracking-wider">
                  Color Filters
                </span>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {FILTER_PRESETS.map((f) => {
                    const isSel = activeFilterId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setActiveFilterId(f.id)}
                        className={`flex-shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                          isSel
                            ? 'bg-gradient-to-r from-[#5B52FF] to-[#6B5BFF] text-white shadow-md'
                            : 'bg-white/10 text-white/75 hover:bg-white/20'
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Face-Only Beauty Sliders */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-white/75 font-medium">Face Smoothing (Skin Only)</span>
                    <span className="text-white/50 font-mono">{Math.round(beautySmooth * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(beautySmooth * 100)}
                    onChange={(e) => setBeautySmooth(Number(e.target.value) / 100)}
                    className="w-full accent-[#5B52FF]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-white/75 font-medium">Face Whitening (Skin Only)</span>
                    <span className="text-white/50 font-mono">{Math.round(beautyBright * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(beautyBright * 100)}
                    onChange={(e) => setBeautyBright(Number(e.target.value) / 100)}
                    className="w-full accent-[#5B52FF]"
                  />
                </div>
              </div>

              {/* Messenger-Style Animated AR Stickers */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-white/50 uppercase tracking-wider">
                  AR Face Stickers
                </span>
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {AR_STICKER_OPTIONS.map((item) => {
                    const isSel = activeSticker === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveSticker(item.id)}
                        className={`flex-shrink-0 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                          isSel
                            ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-md'
                            : 'bg-white/10 text-white/75 hover:bg-white/20'
                        }`}
                      >
                        <span>{item.emoji}</span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Other Settings (3 Dots) Bottom Sheet ──────────────────────── */}
      <AnimatePresence>
        {showSettingsSheet && (
          <div
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 backdrop-blur-[2px]"
            onClick={() => setShowSettingsSheet(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-t-3xl bg-[#151624]/95 backdrop-blur-xl border-t border-white/15 p-5 space-y-5 text-white"
              style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Other Settings</h3>
                <button
                  type="button"
                  onClick={() => setShowSettingsSheet(false)}
                  className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white"
                >
                  <CloseIcon className="w-4 h-4" />
                </button>
              </div>

              {/* Stream Type Selector */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-white/50 uppercase tracking-wider">
                  Live Mode
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {STREAM_MODES.map((m) => {
                    const Icon = m.icon;
                    const active = type === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => {
                          setType(m.value);
                          if (m.value === 'game') setSelectedCategoryId('gaming');
                          else if (selectedCategoryId === 'gaming') setSelectedCategoryId('chatting');
                        }}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 transition-all ${
                          active
                            ? 'bg-[#5B52FF]/25 border-[#5B52FF] text-white'
                            : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Controls */}
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={toggleCamera}
                  className={`py-3 rounded-2xl border flex flex-col items-center gap-1.5 text-[11px] font-semibold transition-all ${
                    cameraActive
                      ? 'bg-white/10 border-white/15 text-white'
                      : 'bg-red-500/20 border-red-500/40 text-red-300'
                  }`}
                >
                  {cameraActive ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                  <span>{cameraActive ? 'Cam On' : 'Cam Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleMic}
                  className={`py-3 rounded-2xl border flex flex-col items-center gap-1.5 text-[11px] font-semibold transition-all ${
                    micActive
                      ? 'bg-white/10 border-white/15 text-white'
                      : 'bg-red-500/20 border-red-500/40 text-red-300'
                  }`}
                >
                  {micActive ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  <span>{micActive ? 'Mic On' : 'Mic Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMirrorOn((v) => !v)}
                  className={`py-3 rounded-2xl border flex flex-col items-center gap-1.5 text-[11px] font-semibold transition-all ${
                    mirrorOn
                      ? 'bg-white/10 border-white/15 text-white'
                      : 'bg-white/5 border-white/10 text-white/50'
                  }`}
                >
                  <MirrorIcon className="w-5 h-5" />
                  <span>{mirrorOn ? 'Mirror On' : 'Mirror Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNotifyFollowers((v) => !v)}
                  className={`py-3 rounded-2xl border flex flex-col items-center gap-1.5 text-[11px] font-semibold transition-all ${
                    notifyFollowers
                      ? 'bg-white/10 border-white/15 text-white'
                      : 'bg-white/5 border-white/10 text-white/50'
                  }`}
                >
                  <BellIcon className="w-5 h-5" />
                  <span>{notifyFollowers ? 'Notify On' : 'Notify Off'}</span>
                </button>
              </div>

              {/* Extra Actions */}
              {type === 'voice' && (
                <div className="space-y-2.5 p-3 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-white">Private Party Room</p>
                      <p className="text-[11px] text-white/50">Require password to enter</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={partyPrivate}
                      onChange={(e) => {
                        setPartyPrivate(e.target.checked);
                        if (!e.target.checked) setPartyPassword('');
                      }}
                      className="w-5 h-5 rounded accent-[#5B6BFF]"
                    />
                  </div>
                  {partyPrivate && (
                    <input
                      type="password"
                      value={partyPassword}
                      onChange={(e) => setPartyPassword(e.target.value)}
                      placeholder="Enter Room Password"
                      className="w-full h-10 px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#5B6BFF]"
                    />
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                {thumbnailPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      clearThumbnail();
                      showToast('Cover reset to profile photo', 'info');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <TrashIcon className="w-4 h-4" />
                    <span>Reset Cover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsSheet(false);
                    setShowGuidelines(true);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-white/10 border border-white/10 text-white/85 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Guidelines</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Community Guidelines Modal ────────────────────────────────── */}
      <AnimatePresence>
        {showGuidelines && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl bg-[#141522] border border-white/10 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Streamer Guidelines</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuidelines(false)}
                  className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white"
                >
                  <CloseIcon className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs text-white/75">
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center flex-shrink-0 text-[11px]">
                    1
                  </span>
                  <p>
                    <strong className="text-white">Be Respectful & Welcoming:</strong> Keep your room safe, positive, and inclusive for all viewers.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center flex-shrink-0 text-[11px]">
                    2
                  </span>
                  <p>
                    <strong className="text-white">Prohibited Content:</strong> Violence, hate speech, explicit nudity, copyright infringement, and scams are strictly forbidden.
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#ff2851]/20 text-[#ff2851] font-bold flex items-center justify-center flex-shrink-0 text-[11px]">
                    3
                  </span>
                  <p>
                    <strong className="text-white">Account Safety:</strong> Violations will result in temporary suspension or permanent live broadcasting ban.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuidelines(false)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#5B52FF] to-[#6B5BFF] text-white text-xs font-bold uppercase tracking-wider"
              >
                I Understand & Agree
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Required Business Gate Modals ─────────────────────────────── */}
      <VerificationGateModal isOpen={showGate} onClose={() => setShowGate(false)} type="face" />
      <GenderSelectionModal
        isOpen={showGenderModal}
        onClose={() => setShowGenderModal(false)}
        onSuccess={() => handleGoLive()}
        title="Gender Required to Go Live"
        reason="Please select your gender before starting a live stream. Gender selection is mandatory and cannot be changed for 60 days."
      />
    </div>
  );
};
