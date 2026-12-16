import React, { useState, useEffect, useRef } from 'react';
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
} from 'react-icons/pi';
import { VerificationGateModal } from '../components/ui';
import { streamsApi, uploadApi } from '../api';
import { roomsApi } from '../api/rooms.api';
import { useAuthStore, useUIStore } from '../stores';
import { canUseLiveFeatures } from '../services/verification';
import { getMediaUrl } from '../lib/media';
import { GenderSelectionModal } from '../components/user';
import { getOptimalCameraId } from '../hooks/useAgora';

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
  const [beautySmooth, setBeautySmooth] = useState<number>(0);
  const [beautyBright, setBeautyBright] = useState<number>(0);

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

  // Manage camera preview stream
  useEffect(() => {
    let isCancelled = false;

    const stopExistingStream = () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    if (type === 'voice' || !cameraActive) {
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
        if (videoRef.current) {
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
  }, [type, cameraActive, facingMode]);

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
        const { data } = await roomsApi.create({
          name: title.trim(),
          seatCount: 16,
        });
        if (data.success && data.data?._id) {
          showToast('Party room created!', 'success');
          navigate(`/party/${data.data._id}`, { replace: true });
          return;
        }
      }

      // One user = one active live session. Check before creating a new one.
      const active = await streamsApi.getMyActiveStream();
      if (active.data.success && active.data.data?._id) {
        showToast('You are already live on another session', 'info');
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
  const combinedFilterCss = [
    activeFilter.css !== 'none' ? activeFilter.css : '',
    beautyBright > 0 ? `brightness(${(1 + beautyBright * 0.0025).toFixed(3)})` : '',
    beautySmooth > 0 ? `contrast(${(1 - beautySmooth * 0.0012).toFixed(3)}) saturate(${(1 + beautySmooth * 0.0015).toFixed(3)})` : '',
  ]
    .filter(Boolean)
    .join(' ') || 'none';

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
        {type !== 'voice' && cameraActive && hasCameraAccess !== false ? (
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
        ) : type === 'voice' ? (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#1a1530] via-[#10111d] to-[#080910] px-6">
            <div className="relative mb-4">
              <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-[#5B52FF] via-[#ff4f7a] to-[#2AB6E4] shadow-[0_0_32px_rgba(91,82,255,0.45)]">
                {user?.avatar ? (
                  <img
                    src={getMediaUrl(user.avatar)}
                    alt=""
                    className="w-full h-full rounded-full object-cover"
                    crossOrigin="anonymous"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-black/50 flex items-center justify-center">
                    <Mic className="w-9 h-9 text-white" />
                  </div>
                )}
              </div>
            </div>
            <p className="text-sm font-bold text-white/90">Voice Party Room Ready</p>
            <p className="text-xs text-white/50 mt-1">16-Seat Audio Broadcast</p>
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
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Close"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-90 transition-all"
          >
            <CloseIcon className="w-6 h-6 drop-shadow" />
          </button>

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

            {type !== 'voice' && (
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

      {/* ── Open Center Camera Preview Spacer ─────────────────────────── */}
      <div className="flex-1 pointer-events-none" />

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
            <span>{type === 'voice' ? 'Start Party' : 'Go Live'}</span>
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

              {/* Beauty Sliders */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-white/75 font-medium">Softness</span>
                    <span className="text-white/50 font-mono">{beautySmooth}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={beautySmooth}
                    onChange={(e) => setBeautySmooth(Number(e.target.value))}
                    className="w-full accent-[#5B52FF]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-white/75 font-medium">Brightness</span>
                    <span className="text-white/50 font-mono">{beautyBright}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={beautyBright}
                    onChange={(e) => setBeautyBright(Number(e.target.value))}
                    className="w-full accent-[#5B52FF]"
                  />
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
