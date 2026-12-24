import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  PiCaretLeftBold as ArrowLeft,
  PiShieldCheckFill as ShieldCheck,
  PiSealCheckFill as BadgeCheck,
  PiSpinnerBold as Loader2,
  PiUploadSimpleBold as Upload,
  PiCameraFill as Camera,
  PiCreditCardFill as CreditCard,
  PiCheckCircleFill as CheckCircle2,
  PiXCircleFill as XCircle,
  PiClockFill as Clock,
  PiVideoCameraFill as VideoCamera,
  PiChatCircleDotsFill as ChatDots,
  PiImagesFill as Images,
  PiCoinsFill as Coins,
  PiArrowsLeftRightFill as ArrowsLeftRight,
  PiArrowClockwiseBold as RefreshCw,
  PiSparkleFill as Sparkle,
  PiUserCheckFill as UserCheck,
} from 'react-icons/pi';
import { DiamondIcon as Diamond } from '../components/ui/CurrencyIcon';
import { LiveFaceScanner } from '../components/verification';
import { useAuthStore } from '../stores';
import { verificationApi, uploadApi, usersApi } from '../api';
import { getMediaUrl } from '../lib/media';
import type { VerificationRequest } from '../types';

type Mode = 'hub' | 'face_scan' | 'nid_form';

const UPLOAD_FOLDER = 'verification';

export const VerificationCenter = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, updateUser } = useAuthStore();

  const [mode, setMode] = useState<Mode>('hub');
  const [, setRequest] = useState<VerificationRequest | null>(null);
  const [, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // ── NID Verification state ──────────────────────────────────────────
  const [nidFullName, setNidFullName] = useState(user?.nickname || '');
  const [nidNumber, setNidNumber] = useState(user?.verification?.nidNumber || '');
  const [nidDob, setNidDob] = useState(user?.birthday ? new Date(user.birthday).toISOString().slice(0, 10) : '');
  const [nidDocType, setNidDocType] = useState<'nid' | 'smart_card' | 'passport' | 'driving_license'>('nid');
  const [nidFrontUrl, setNidFrontUrl] = useState('');
  const [nidBackUrl, setNidBackUrl] = useState('');
  const [nidSelfieUrl, setNidSelfieUrl] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState<null | 'front' | 'back' | 'selfie'>(null);

  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);
  const selfieDocInputRef = useRef<HTMLInputElement | null>(null);

  const verification = user?.verification;
  const isFaceVerified = Boolean(user?.isFaceVerified || verification?.faceVerified || (verification?.verified && !verification?.nidVerified));
  const isNidVerified = Boolean(verification?.nidVerified);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'face' && !isFaceVerified) {
      setMode('face_scan');
    } else if (tab === 'nid' && !isNidVerified) {
      setMode('nid_form');
    }
  }, [searchParams, isFaceVerified, isNidVerified]);

  // Load existing verification request data
  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await verificationApi.getMyRequest();
        if (data.success && data.data && data.data.request) {
          setRequest(data.data.request);
        }
      } catch {
        // non-fatal
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Sync profile after changes
  const refreshProfile = async () => {
    try {
      const profile = await usersApi.getProfile();
      if (profile.data.success && profile.data.data) {
        updateUser(profile.data.data);
      }
    } catch {
      // non-fatal
    }
  };

  // ── NID Document Upload Handlers ────────────────────────────────────
  const handleDocUpload = async (file: File, kind: 'front' | 'back' | 'selfie') => {
    setUploadingDoc(kind);
    setError('');
    try {
      const url = await uploadApi.upload(file, UPLOAD_FOLDER);
      if (kind === 'front') setNidFrontUrl(url);
      else if (kind === 'back') setNidBackUrl(url);
      else setNidSelfieUrl(url);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Upload failed. Try a different image.');
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleNidSubmit = async () => {
    if (!nidFullName.trim() || !nidNumber.trim() || !nidDob || !nidFrontUrl || !nidBackUrl) {
      setError('Please fill in all required fields and upload both front and back photos of your NID.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const { data } = await verificationApi.submitNid({
        fullName: nidFullName.trim(),
        nidNumber: nidNumber.trim(),
        dateOfBirth: nidDob,
        documentType: nidDocType as any,
        documentFrontUrl: nidFrontUrl,
        documentBackUrl: nidBackUrl,
        selfieUrl: nidSelfieUrl || undefined,
        autoApprove: false,
      });

      if (data.success) {
        setSuccessMessage('NID submitted! Your documents are currently under review by admin.');
        await refreshProfile();
        setTimeout(() => {
          setMode('hub');
          setSuccessMessage('');
        }, 2000);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'NID verification submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // Helper for document upload boxes
  const renderUploadBox = (
    kind: 'front' | 'back' | 'selfie',
    label: string,
    url: string,
    inputRef: React.RefObject<HTMLInputElement>
  ) => (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-ink-muted">{label}</label>
      <div
        onClick={() => inputRef.current?.click()}
        className={`relative w-full h-36 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden ${
          url
            ? 'border-emerald-500/60 bg-emerald-50/50'
            : 'border-line-strong bg-surface-sunken/60 hover:bg-surface-sunken hover:border-amber-500/50'
        }`}
      >
        {uploadingDoc === kind ? (
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="w-7 h-7 text-amber-500 animate-spin" />
            <span className="text-xs font-medium text-ink-muted">Uploading...</span>
          </div>
        ) : url ? (
          <div className="relative w-full h-full group">
            <img src={getMediaUrl(url)} alt={label} className="w-full h-full object-cover" crossOrigin="anonymous" />
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
              <span className="text-xs font-semibold text-white bg-black/70 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" /> Replace
              </span>
            </div>
            <div className="absolute top-2 right-2 bg-emerald-500 text-white rounded-full p-1 shadow-md">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-ink-muted p-4 text-center">
            <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm border border-line">
              <Upload className="w-5 h-5 text-amber-500" />
            </div>
            <span className="text-xs font-semibold text-ink">Upload {label}</span>
            <span className="text-[10px] text-ink-faint">JPG, PNG up to 10MB</span>
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleDocUpload(file, kind);
          e.target.value = '';
        }}
      />
    </div>
  );

  // ═════════════════════════════════════════════════════════════════════
  // MODE: MULTI-STEP LIVE FACE LIVENESS & 1:N VERIFICATION
  // ═════════════════════════════════════════════════════════════════════
  if (mode === 'face_scan') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col select-none">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-white/10">
          <div className="flex items-center justify-between px-4 h-14 max-w-md mx-auto w-full">
            <button
              onClick={() => setMode('hub')}
              className="p-2 -ml-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div className="text-center">
              <h1 className="text-base font-bold text-white">Live Face Verification</h1>
              <p className="text-[11px] font-medium text-emerald-400">Multi-Step Liveness &amp; AI Security</p>
            </div>
            <div className="w-8" />
          </div>
        </header>

        {/* Guided Multi-Step Scanner */}
        <main className="flex-1 max-w-md w-full mx-auto p-4 flex flex-col items-center justify-center py-6 space-y-5">
          {successMessage && (
            <div className="w-full max-w-xs p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-xl text-xs font-medium text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{successMessage}</span>
            </div>
          )}

          <LiveFaceScanner
            mode="profile"
            identifierHint={user?.phone || (user as any)?.email || user?.uid}
            onVerified={async (payload) => {
              if (payload.user) {
                updateUser(payload.user);
              } else {
                await refreshProfile();
              }
              setSuccessMessage('Face Verified! Live streaming, Party rooms, Chat, and Moments are now unlocked!');
              setTimeout(() => {
                setMode('hub');
                setSuccessMessage('');
              }, 1800);
            }}
            onCancel={() => setMode('hub')}
          />
        </main>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════
  // MODE: NID FORM
  // ═════════════════════════════════════════════════════════════════════
  if (mode === 'nid_form') {
    return (
      <div className="min-h-screen bg-surface-soft text-ink pb-12">
        {/* Header */}
        <header className="sticky top-0 z-20 bg-white border-b border-line">
          <div className="flex items-center justify-between px-4 h-14 max-w-md mx-auto w-full">
            <button
              onClick={() => setMode('hub')}
              className="p-2 -ml-2 rounded-xl text-ink hover:text-ink-muted hover:bg-surface-sunken transition-colors"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div className="text-center">
              <h1 className="text-base font-bold text-ink">NID / ID Verification</h1>
              <p className="text-[11px] font-medium text-amber-600">Unlock Trading & Financial Features</p>
            </div>
            <div className="w-8" />
          </div>
        </header>

        {/* Form Container */}
        <main className="max-w-md mx-auto px-4 py-4 space-y-4">
          {/* Identity Information */}
          <div className="bg-white rounded-2xl border border-line p-4 sm:p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-amber-500" /> Identity Information
            </h3>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1.5">Full Name (as on NID)</label>
              <input
                value={nidFullName}
                onChange={(e) => setNidFullName(e.target.value)}
                placeholder="Enter full legal name"
                className="w-full bg-surface-sunken/70 hover:bg-surface-sunken focus:bg-white border border-line-strong rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1.5">NID / ID Number</label>
              <input
                value={nidNumber}
                onChange={(e) => setNidNumber(e.target.value)}
                placeholder="e.g. 1994829102938"
                className="w-full bg-surface-sunken/70 hover:bg-surface-sunken focus:bg-white border border-line-strong rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1.5">Date of Birth</label>
              <input
                type="date"
                value={nidDob}
                onChange={(e) => setNidDob(e.target.value)}
                className="w-full bg-surface-sunken/70 hover:bg-surface-sunken focus:bg-white border border-line-strong rounded-xl px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1.5">Document Type</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'nid', label: 'National ID (NID)' },
                  { id: 'smart_card', label: 'Smart NID Card' },
                  { id: 'passport', label: 'Passport' },
                  { id: 'driving_license', label: 'Driving License' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNidDocType(item.id as any)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all text-center ${
                      nidDocType === item.id
                        ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-sm'
                        : 'border-line-strong bg-surface-sunken/70 text-ink-muted hover:bg-surface-sunken hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Document Uploads */}
          <div className="bg-white rounded-2xl border border-line p-4 sm:p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <Upload className="w-4 h-4 text-amber-500" /> Document Photos
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderUploadBox('front', 'NID Front Side', nidFrontUrl, frontInputRef)}
              {renderUploadBox('back', 'NID Back Side', nidBackUrl, backInputRef)}
            </div>

            {renderUploadBox('selfie', 'Holding NID Selfie (Optional)', nidSelfieUrl, selfieDocInputRef)}
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
              <span>{successMessage}</span>
            </div>
          )}

          <button
            onClick={handleNidSubmit}
            disabled={submitting || !nidFrontUrl || !nidBackUrl || !nidFullName.trim() || !nidNumber.trim()}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-[0.99] font-bold text-white shadow-md shadow-amber-500/25 flex items-center justify-center gap-2 text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
            {submitting ? 'Submitting & Verifying...' : 'Submit & Verify NID'}
          </button>
        </main>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════
  // MODE: VERIFICATION HUB (DEFAULT)
  // ═════════════════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen bg-surface-soft text-ink pb-12">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-line">
        <div className="flex items-center justify-between px-4 h-14 max-w-md mx-auto w-full">
          <button
            onClick={() => navigate(-1)}
            aria-label="Back"
            className="p-2 -ml-2 rounded-xl text-ink hover:text-ink-muted hover:bg-surface-sunken transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-base font-bold text-ink">Verification Center</h1>
          <div className="w-8" />
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-4 space-y-4">
        {/* Top Status Banner */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-4.5 sm:p-5 shadow-lg border border-slate-800">
          <div className="absolute top-0 right-0 w-36 h-36 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border-2 border-white/20 bg-black/40">
                <img
                  src={getMediaUrl(user?.avatar) || 'https://via.placeholder.com/150'}
                  alt={user?.nickname}
                  className="w-full h-full object-cover"
                  crossOrigin="anonymous"
                />
              </div>
              {(isFaceVerified || isNidVerified) && (
                <div className="absolute -bottom-1 -right-1 bg-sky-400 text-black rounded-full p-1 shadow-md">
                  <BadgeCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-white truncate">{user?.nickname}</h2>
                <span className="text-[11px] text-white/60 font-mono bg-white/10 px-2 py-0.5 rounded-md">ID: {user?.uid}</span>
              </div>
              <p className="text-xs text-white/80 mt-1 flex items-center gap-1 font-medium truncate">
                {isFaceVerified && isNidVerified
                  ? '🌟 Fully Verified (Social + Financial)'
                  : isFaceVerified
                  ? '✨ Live Face Verified'
                  : isNidVerified
                  ? '🪪 NID Verified'
                  : 'Unverified Account'}
              </p>
            </div>
          </div>

          {/* Verification Status Badges Row */}
          <div className="grid grid-cols-2 gap-2.5 mt-4 pt-3.5 border-t border-white/10">
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-3 py-2 rounded-xl border border-white/10">
              <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isFaceVerified ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-white/30'}`} />
              <span className="text-xs text-white/80 truncate">Face Scan</span>
              <span className={`text-xs font-semibold ml-auto shrink-0 ${isFaceVerified ? 'text-emerald-300' : 'text-white/50'}`}>
                {isFaceVerified ? 'Active ✓' : 'Not Set'}
              </span>
            </div>

            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm px-3 py-2 rounded-xl border border-white/10">
              <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isNidVerified ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : user?.verification?.nidStatus === 'PENDING' ? 'bg-blue-400 animate-pulse' : 'bg-white/30'}`} />
              <span className="text-xs text-white/80 truncate">NID ID</span>
              <span className={`text-xs font-semibold ml-auto shrink-0 ${isNidVerified ? 'text-amber-300' : user?.verification?.nidStatus === 'PENDING' ? 'text-blue-300' : 'text-white/50'}`}>
                {isNidVerified ? 'Active ✓' : user?.verification?.nidStatus === 'PENDING' ? 'Pending ⏳' : 'Not Set'}
              </span>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* CARD 1: LIVE FACE VERIFICATION */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        <div className={`rounded-2xl p-4 sm:p-5 border transition-all ${
          isFaceVerified
            ? 'bg-purple-50/40 border-purple-200'
            : 'bg-white border-line hover:border-purple-300 shadow-sm'
        }`}>
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
                <Camera className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-sm sm:text-base text-ink truncate">Live Face Verification</h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 shrink-0">
                    Instant
                  </span>
                </div>
                <p className="text-xs text-ink-muted truncate">Automatic Profile & Creator Verification</p>
              </div>
            </div>

            {isFaceVerified ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" /> Verified
              </span>
            ) : (
              <span className="text-xs font-medium text-ink-muted bg-surface-sunken px-2.5 py-1 rounded-full shrink-0">
                Required
              </span>
            )}
          </div>

          <p className="text-xs text-ink-muted leading-relaxed mb-3.5">
            Verify with your live camera face scan to instantly unlock all social and broadcasting features:
          </p>

          {/* Unlocked Features List */}
          <div className="grid grid-cols-2 gap-2 mb-4">
            {[
              { icon: Diamond, title: 'Top Up & Recharge', desc: 'Buy diamonds & coins' },
              { icon: VideoCamera, title: 'Go Live', desc: 'Broadcast video & audio' },
              { icon: UserCheck, title: 'Party Rooms', desc: 'Host voice chat rooms' },
              { icon: ChatDots, title: 'Chat & Moments', desc: 'Message & share posts' },
            ].map((feat) => (
              <div key={feat.title} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-surface-soft border border-line">
                <feat.icon className={`w-4 h-4 shrink-0 ${isFaceVerified ? 'text-purple-600' : 'text-ink-muted'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">{feat.title}</p>
                  <p className="text-[10px] text-ink-faint truncate">{feat.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Action Button */}
          {isFaceVerified ? (
            <div className="w-full py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2 text-xs font-bold text-emerald-700">
              <BadgeCheck className="w-4 h-4" /> Live Face Verified & Profile Active
            </div>
          ) : (
            <button
              onClick={() => {
                setMode('face_scan');
              }}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 active:scale-[0.99] font-bold flex items-center justify-center gap-2 text-sm text-white shadow-md shadow-purple-600/25 transition-all"
            >
              <Sparkle className="w-4 h-4" /> Verify Live Face (Instant)
            </button>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* CARD 2: NID IDENTIFICATION */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        <div className={`rounded-2xl p-4 sm:p-5 border transition-all ${
          isNidVerified
            ? 'bg-amber-50/40 border-amber-200'
            : 'bg-white border-line hover:border-amber-300 shadow-sm'
        }`}>
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
                <CreditCard className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-sm sm:text-base text-ink truncate">NID / ID Verification</h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                    Official
                  </span>
                </div>
                <p className="text-xs text-ink-muted truncate">Alpha / Aurora Host & Diamond Seller</p>
              </div>
            </div>

            {isNidVerified ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" /> Verified
              </span>
            ) : user?.verification?.nidStatus === 'PENDING' ? (
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full shrink-0">
                Pending Admin Review
              </span>
            ) : (
              <span className="text-xs font-medium text-ink-muted bg-surface-sunken px-2.5 py-1 rounded-full shrink-0">
                Required
              </span>
            )}
          </div>

          <p className="text-xs text-ink-muted leading-relaxed mb-3.5">
            Submit your official government NID to unlock official host and diamond seller roles:
          </p>

          {/* Unlocked Features List */}
          <div className="grid grid-cols-2 gap-2 mb-4">
            {[
              { icon: ShieldCheck, title: 'Alpha Host', desc: 'Male official host application' },
              { icon: Sparkle, title: 'Aurora Host', desc: 'Female official host application' },
              { icon: Diamond, title: 'Diamond Seller', desc: 'Certified seller application' },
              { icon: ArrowsLeftRight, title: 'Official Roles', desc: 'Badge & gateway certification' },
            ].map((feat) => (
              <div key={feat.title} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-surface-soft border border-line">
                <feat.icon className={`w-4 h-4 shrink-0 ${isNidVerified ? 'text-amber-600' : 'text-ink-muted'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">{feat.title}</p>
                  <p className="text-[10px] text-ink-faint truncate">{feat.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Action Button */}
          {isNidVerified ? (
            <div className="w-full py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2 text-xs font-bold text-emerald-700">
              <BadgeCheck className="w-4 h-4" /> NID Verified & Trading Active
            </div>
          ) : user?.verification?.nidStatus === 'PENDING' ? (
            <div className="w-full py-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center gap-2 text-xs font-bold text-blue-700">
              <Clock className="w-4 h-4 animate-spin" /> Documents Under Admin Review
            </div>
          ) : (
            <button
              onClick={() => setMode('nid_form')}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-[0.99] font-bold flex items-center justify-center gap-2 text-sm text-white shadow-md shadow-amber-500/25 transition-all"
            >
              <CreditCard className="w-4 h-4" /> Submit NID for Verification
            </button>
          )}
        </div>
      </main>
    </div>
  );
};
