import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiXBold as X,
  PiVideoCameraFill as Video,
  PiVideoCameraSlashFill as VideoOff,
  PiMicrophoneFill as Mic,
  PiMicrophoneSlashFill as MicOff,
  PiArrowsClockwiseBold as Repeat,
  PiCameraRotateFill as CameraRotate,
  PiMagicWandFill as Wand2,
  PiShareNetworkFill as Share2,
  PiPaperPlaneTiltFill as InviteIcon,
  PiGiftFill as Gift,
  PiFlagFill as Flag,
  PiStarFill as Star,
  PiGearSixFill as Gear,
  PiBroadcastFill as Broadcast,
  PiSlidersBold as Sliders,
  PiTrophyFill as Trophy,
  PiCoinsFill as Coins,
  PiShoppingBagFill as ShoppingBag,
  PiDiamondFill as Diamond,
  PiBackpackFill as Backpack,
  PiStorefrontFill as Storefront,
  PiCubeFill as Cube,
  PiChatCircleDotsFill as ChatDots,
  PiHeartFill as Heart,
  PiWaveformBold as Waveform,
  PiSwordBold as Swords,
  PiCornersOutBold as ExpandIcon,
  PiGameControllerFill,
  PiPhonePlusFill as PhonePlus,
} from 'react-icons/pi';
import { MouthIcon, MouthOffIcon } from './MouthIcons';
import { useUIStore, useLivePlayerStore } from '../../stores';
import { useNavigate } from 'react-router-dom';

export interface LiveToolsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  isHost: boolean;
  videoEnabled?: boolean;
  cameraOn?: boolean;
  micOn?: boolean;
  isSpeaker?: boolean;
  micRequestPending?: boolean;
  mirrorOn?: boolean;
  noiseReductionOn?: boolean;
  cameraFitMode?: 'contain' | 'cover';
  onToggleCameraFit?: () => void;
  speakers?: import('./TopGifterSeats').LiveSpeakerItem[];
  pendingMicRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  cameraApproved?: boolean;
  cameraRequestPending?: boolean;
  onRequestCamera?: () => void;
  pendingCameraRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptCameraRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineCameraRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onToggleSpeakerCamera?: (userId: string, cameraOn: boolean) => void;
  onMuteSpeaker?: (userId: string, isMuted: boolean) => void;
  onKickSpeaker?: (userId: string) => void;
  onOpenInviteCall?: () => void;
  onToggleCamera?: () => void;
  onToggleMic?: () => void;
  onRequestMic?: () => void;
  onSwitchCamera?: () => void;
  onToggleFilters?: () => void;
  onOpenGift?: () => void;
  onShare?: () => void;
  onInvite?: () => void;
  onReport?: () => void;
  onOpenLiveData?: () => void;
  onOpenMessenger?: () => void;
  onOpenBeauty?: () => void;
  onToggleMirror?: () => void;
  onToggleNoiseReduction?: () => void;
  onOpenPK?: () => void;
  onOpenPKRank?: () => void;
  onOpenRewards?: () => void;
  onOpenBag?: () => void;
  onOpenStore?: () => void;
  onOpenGiftGallery?: () => void;
  onOpenVIP?: () => void;
  onOpenLuckyBox?: () => void;
  onOpenAdmins?: () => void;
  onOpenGames?: () => void;
  onOpenMakeAWish?: () => void;
}

interface ToolButtonProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  active?: boolean;
  onClick: () => void;
}

const ToolButton: React.FC<ToolButtonProps> = ({
  label,
  icon,
  badge,
  badgeColor,
  active,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 active:scale-95 transition-all text-center select-none"
    >
      <div
        className={`relative w-13 h-13 rounded-2xl flex items-center justify-center transition-all shadow-md ${
          active === false
            ? 'bg-red-500/15 border border-red-500/30 text-red-400'
            : active === true
            ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
            : 'bg-white/10 hover:bg-white/15 border border-white/10 text-white'
        }`}
        style={{ width: '3.25rem', height: '3.25rem' }}
      >
        {icon}
        {badge && (
          <span
            className={`absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[8px] font-black text-white shadow ${
              badgeColor || 'bg-pink-500'
            }`}
          >
            {badge}
          </span>
        )}
      </div>
      <span className="text-[11px] text-white/90 font-medium leading-tight truncate w-16">
        {label}
      </span>
    </button>
  );
};

export const LiveToolsSheet: React.FC<LiveToolsSheetProps> = ({
  isOpen,
  onClose,
  isHost,
  videoEnabled = true,
  cameraOn = true,
  micOn = true,
  isSpeaker = false,
  micRequestPending = false,
  mirrorOn = false,
  noiseReductionOn = true,
  cameraFitMode = 'cover',
  onToggleCameraFit,
  speakers = [],
  pendingMicRequester = null,
  onAcceptMicRequest,
  onDeclineMicRequest,
  cameraApproved = false,
  cameraRequestPending = false,
  onRequestCamera,
  pendingCameraRequester = null,
  onAcceptCameraRequest,
  onDeclineCameraRequest,
  onToggleSpeakerCamera,
  onMuteSpeaker,
  onKickSpeaker,
  onOpenInviteCall,
  onToggleCamera,
  onToggleMic,
  onRequestMic,
  onSwitchCamera,
  onToggleFilters,
  onOpenGift,
  onShare,
  onInvite,
  onReport,
  onOpenLiveData,
  onOpenMessenger,
  onOpenBeauty,
  onToggleMirror,
  onToggleNoiseReduction,
  onOpenPK,
  onOpenPKRank,
  onOpenRewards,
  onOpenBag,
  onOpenStore,
  onOpenGiftGallery,
  onOpenVIP,
  onOpenLuckyBox,
  onOpenAdmins,
  onOpenGames,
  onOpenMakeAWish,
}) => {
  const showToast = useUIStore((s) => s.showToast);
  const navigate = useNavigate();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center pointer-events-auto">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      />

      {/* Sheet Content */}
      <div className="relative w-full max-w-lg bg-[#141423]/95 border-t border-white/15 rounded-t-[30px] flex flex-col max-h-[85vh] shadow-2xl animate-slide-up pb-safe text-white overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 h-13 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-pink-500 animate-pulse shadow-sm shadow-pink-500" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              {isHost ? 'Live Tools & Controls' : 'Basic Tools'}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center text-white/70 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isHost ? (
          /* Audience View: 3 Basic Tools (Mic, Message, Share) + Camera when seated on mic */
          <div className="px-5 py-6">
            <span className="text-xs font-bold text-white/50 uppercase tracking-wider block mb-4">
              Basic Tools
            </span>
            <div className={`grid ${isSpeaker && videoEnabled ? 'grid-cols-4' : 'grid-cols-3'} gap-4 place-items-center`}>
              {/* 1. Mic: request mic or mute/unmute if co-speaker */}
              <ToolButton
                id="audience_mic"
                label={isSpeaker ? (micOn ? 'Mic ON' : 'Mic OFF') : (micRequestPending ? 'Requested' : 'Request Mic')}
                icon={isSpeaker ? (micOn ? <Mic className="w-6 h-6 text-emerald-400" /> : <MicOff className="w-6 h-6 text-red-400" />) : <MouthIcon className="w-6 h-6 text-pink-400" />}
                badge={isSpeaker ? (micOn ? 'ON' : 'OFF') : (micRequestPending ? 'WAIT' : 'MIC')}
                badgeColor={isSpeaker ? (micOn ? 'bg-emerald-500' : 'bg-red-500') : (micRequestPending ? 'bg-amber-500' : 'bg-pink-500')}
                active={isSpeaker ? micOn : micRequestPending}
                onClick={() => {
                  if (isSpeaker) {
                    onToggleMic?.();
                  } else {
                    onClose();
                    onRequestMic?.();
                  }
                }}
              />

              {/* Optional Camera option only when seated co-speaker in a video live */}
              {isSpeaker && videoEnabled && (
                <ToolButton
                  id="audience_camera"
                  label={cameraApproved ? (cameraOn ? 'Cam ON' : 'Cam OFF') : (cameraRequestPending ? 'Requested' : 'Request Cam')}
                  icon={cameraApproved ? (cameraOn ? <Video className="w-6 h-6 text-cyan-400" /> : <VideoOff className="w-6 h-6 text-red-400" />) : <Video className="w-6 h-6 text-cyan-400" />}
                  badge={cameraApproved ? (cameraOn ? 'ON' : 'OFF') : (cameraRequestPending ? 'WAIT' : 'CAM')}
                  badgeColor={cameraApproved ? (cameraOn ? 'bg-emerald-500' : 'bg-red-500') : (cameraRequestPending ? 'bg-amber-500' : 'bg-cyan-500')}
                  active={cameraApproved ? cameraOn : cameraRequestPending}
                  onClick={() => {
                    if (cameraApproved) {
                      onToggleCamera?.();
                    } else {
                      onClose();
                      onRequestCamera?.();
                    }
                  }}
                />
              )}

              {/* 2. Message */}
              <ToolButton
                id="message"
                label="Message"
                icon={<ChatDots className="w-6 h-6 text-sky-400" />}
                badge="NEW"
                badgeColor="bg-red-500"
                onClick={() => {
                  onClose();
                  onOpenMessenger?.();
                }}
              />

              {/* 3. Share */}
              <ToolButton
                id="share"
                label="Share"
                icon={<Share2 className="w-6 h-6 text-cyan-400" />}
                onClick={() => {
                  onClose();
                  onShare?.();
                }}
              />

              {/* 4. Invite */}
              <ToolButton
                id="invite"
                label="Invite"
                icon={<InviteIcon className="w-6 h-6 text-fuchsia-400" />}
                onClick={() => {
                  onClose();
                  onInvite?.();
                }}
              />
            </div>
          </div>
        ) : (
          /* Host View: complete host tools, basic tools, and features center */
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
            {/* Section 1: Host Tools (Only shown for Host) */}
            <div>
              <span className="text-xs font-bold text-white/50 uppercase tracking-wider block mb-3">
                Host Tools
              </span>
              <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                <ToolButton
                  id="live_data"
                  label="Live Data"
                  icon={<Star className="w-6 h-6 text-amber-400 fill-current" />}
                  badge="HOT"
                  badgeColor="bg-amber-500"
                  onClick={() => {
                    onClose();
                    onOpenLiveData?.();
                  }}
                />
              </div>

              {/* Guest Mic Access & Active Co-Speakers Manager */}
              <div className="mt-4 bg-white/5 border border-white/10 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white/70 uppercase tracking-wider flex items-center gap-1.5">
                    <MouthIcon className="w-3.5 h-3.5 text-pink-400" />
                    Mic Access & Co-Speakers ({speakers?.length || 0})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onOpenInviteCall && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenInviteCall();
                        }}
                        className="px-2.5 py-1 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white text-[10px] font-black flex items-center gap-1 shadow-md active:scale-95 transition-all"
                      >
                        <PhonePlus className="w-3 h-3" />
                        Invite
                      </button>
                    )}
                    {speakers && speakers.length > 0 && (
                      <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                        Live on Mic
                      </span>
                    )}
                  </div>
                </div>

                {/* Pending Mic Requester alert inside tools */}
                {pendingMicRequester && onAcceptMicRequest && onDeclineMicRequest && (
                  <div className="bg-gradient-to-r from-pink-950/60 to-purple-950/60 border border-pink-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-black/40 border border-pink-400 shrink-0">
                        {pendingMicRequester.avatar ? (
                          <img src={pendingMicRequester.avatar} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center font-bold text-xs text-white">
                            {pendingMicRequester.nickname?.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{pendingMicRequester.nickname}</p>
                        <p className="text-[10px] text-pink-300">Requested to speak on mic</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAcceptMicRequest(pendingMicRequester)}
                        className="px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-[11px] font-bold shadow-md shadow-pink-600/30"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineMicRequest(pendingMicRequester)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-[11px] font-bold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}

                {/* Pending Camera Requester alert inside tools */}
                {pendingCameraRequester && onAcceptCameraRequest && onDeclineCameraRequest && (
                  <div className="bg-gradient-to-r from-cyan-950/60 to-purple-950/60 border border-cyan-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-black/40 border border-cyan-400 shrink-0">
                        {pendingCameraRequester.avatar ? (
                          <img src={pendingCameraRequester.avatar} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center font-bold text-xs text-white">
                            {pendingCameraRequester.nickname?.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{pendingCameraRequester.nickname}</p>
                        <p className="text-[10px] text-cyan-300">Requested to turn on camera</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAcceptCameraRequest(pendingCameraRequester)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold shadow-md shadow-cyan-600/30"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineCameraRequest(pendingCameraRequester)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-[11px] font-bold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}

                {/* Active Speakers on Mic */}
                {speakers && speakers.length > 0 ? (
                  <div className="space-y-1.5">
                    {speakers.map((sp) => (
                      <div
                        key={sp.userId}
                        className="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-full overflow-hidden bg-black/50 border border-purple-400 shrink-0">
                            {sp.avatar ? (
                              <img src={sp.avatar} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-purple-200">
                                {sp.nickname?.charAt(0)}
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-bold text-white truncate">{sp.nickname}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {sp.cameraOn && onToggleSpeakerCamera && (
                            <button
                              type="button"
                              onClick={() => onToggleSpeakerCamera(sp.userId, false)}
                              className="p-1.5 rounded-lg border text-xs font-bold transition-all bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                              title="Turn Off Camera"
                            >
                              <Video className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onMuteSpeaker && (
                            <button
                              type="button"
                              onClick={() => onMuteSpeaker(sp.userId, !sp.isMuted)}
                              className={`p-1.5 rounded-lg border text-xs font-bold transition-all ${
                                sp.isMuted
                                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              }`}
                              title={sp.isMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                            >
                              {sp.isMuted ? <MouthOffIcon className="w-3.5 h-3.5" /> : <MouthIcon className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          {onKickSpeaker && (
                            <button
                              type="button"
                              onClick={() => onKickSpeaker(sp.userId)}
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-red-600/30 text-white/70 hover:text-red-200 border border-white/10 text-xs font-bold transition-all"
                              title="Remove from Mic"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  !pendingMicRequester && !pendingCameraRequester && (
                    <p className="text-[11px] text-white/40 italic py-1">
                      No guest audience on mic currently. Audience can request mic during live.
                    </p>
                  )
                )}
              </div>
            </div>

            {/* Section 2: Basic Tools (Host view) */}
            <div>
              <span className="text-xs font-bold text-white/50 uppercase tracking-wider block mb-3">
                Basic Tools
              </span>
              <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                <ToolButton
                  id="message"
                  label="Message"
                  icon={<ChatDots className="w-6 h-6 text-sky-400" />}
                  badge="NEW"
                  badgeColor="bg-red-500"
                  onClick={() => {
                    onClose();
                    onOpenMessenger?.();
                  }}
                />

                {videoEnabled && onToggleCamera && (
                  <ToolButton
                    id="video"
                    label="Video"
                    icon={cameraOn ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
                    badge={cameraOn ? 'On' : 'Off'}
                    badgeColor={cameraOn ? 'bg-emerald-500' : 'bg-red-500'}
                    active={cameraOn}
                    onClick={() => onToggleCamera()}
                  />
                )}

                {onToggleMic && (
                  <ToolButton
                    id="host_mic"
                    label={micOn ? 'Mic ON' : 'Mic OFF'}
                    icon={micOn ? <Mic className="w-6 h-6 text-emerald-400" /> : <MicOff className="w-6 h-6 text-red-400" />}
                    badge={micOn ? 'ON' : 'OFF'}
                    badgeColor={micOn ? 'bg-emerald-500' : 'bg-red-500'}
                    active={micOn}
                    onClick={() => onToggleMic()}
                  />
                )}

                {onOpenMakeAWish && (
                  <ToolButton
                    id="make_a_wish"
                    label="Make A Wish"
                    icon={<Star className="w-6 h-6 text-amber-300" />}
                    onClick={() => {
                      onClose();
                      onOpenMakeAWish();
                    }}
                  />
                )}

                {videoEnabled && onSwitchCamera && (
                  <ToolButton
                    id="switch_camera"
                    label="Switch Camera"
                    icon={<CameraRotate className="w-6 h-6 text-cyan-300" />}
                    onClick={() => {
                      onSwitchCamera();
                      showToast('Camera switched', 'info');
                    }}
                  />
                )}

                <ToolButton
                  id="beauty"
                  label="Beauty"
                  icon={<Wand2 className="w-6 h-6 text-fuchsia-400" />}
                  badge="PRO"
                  badgeColor="bg-gradient-to-r from-purple-500 to-pink-500"
                  onClick={() => {
                    onClose();
                    onOpenBeauty?.();
                  }}
                />

                <ToolButton
                  id="mirror"
                  label="Mirror"
                  icon={<Repeat className="w-6 h-6 text-indigo-400 rotate-90" />}
                  badge={mirrorOn ? 'On' : 'Off'}
                  badgeColor={mirrorOn ? 'bg-emerald-500' : 'bg-slate-600'}
                  active={mirrorOn}
                  onClick={() => {
                    onToggleMirror?.();
                  }}
                />

                <ToolButton
                  id="camera_fit"
                  label="Camera Size"
                  icon={<ExpandIcon className="w-6 h-6 text-amber-400" />}
                  badge={cameraFitMode === 'cover' ? 'Full Screen' : 'Letterbox'}
                  badgeColor={cameraFitMode === 'cover' ? 'bg-emerald-500' : 'bg-purple-500'}
                  active={cameraFitMode === 'cover'}
                  onClick={() => {
                    onToggleCameraFit?.();
                  }}
                />

                <ToolButton
                  id="share"
                  label="Share"
                  icon={<Share2 className="w-6 h-6 text-cyan-400" />}
                  onClick={() => {
                    onClose();
                    onShare?.();
                  }}
                />

                <ToolButton
                  id="invite"
                  label="Invite"
                  icon={<InviteIcon className="w-6 h-6 text-fuchsia-400" />}
                  onClick={() => {
                    onClose();
                    onInvite?.();
                  }}
                />

                <ToolButton
                  id="noise_reduction"
                  label="Noise Reduction"
                  icon={<Waveform className="w-6 h-6 text-emerald-400" />}
                  badge={noiseReductionOn ? 'On' : 'Off'}
                  badgeColor={noiseReductionOn ? 'bg-emerald-500' : 'bg-slate-600'}
                  active={noiseReductionOn}
                  onClick={() => {
                    onToggleNoiseReduction?.();
                  }}
                />
              </div>
            </div>

            {/* Section 3: Features Center */}
            <div>
              <span className="text-xs font-bold text-white/50 uppercase tracking-wider block mb-3">
                Features Center
              </span>
              <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                <ToolButton
                  id="pk"
                  label="PK Battle"
                  icon={<Swords className="w-6 h-6 text-purple-400" />}
                  badge="VS"
                  badgeColor="bg-gradient-to-r from-purple-600 to-pink-600"
                  onClick={() => {
                    onClose();
                    onOpenPK?.();
                  }}
                />

                <ToolButton
                  id="games"
                  label="Games"
                  icon={<PiGameControllerFill className="w-6 h-6 text-violet-400" />}
                  badge="HOT"
                  badgeColor="bg-gradient-to-r from-violet-600 to-fuchsia-600"
                  onClick={() => {
                    onClose();
                    if (onOpenGames) {
                      onOpenGames();
                    } else {
                      useLivePlayerStore.getState().setMinimized(true);
                      navigate('/games');
                    }
                  }}
                />

                <ToolButton
                  id="rank"
                  label="Rank"
                  icon={<Trophy className="w-6 h-6 text-amber-400" />}
                  onClick={() => {
                    onClose();
                    onOpenPKRank?.();
                  }}
                />

                <ToolButton
                  id="rewards"
                  label="Rewards"
                  icon={<Coins className="w-6 h-6 text-yellow-400" />}
                  badge="GIVE"
                  badgeColor="bg-amber-500"
                  onClick={() => {
                    onClose();
                    onOpenRewards?.();
                  }}
                />

                <ToolButton
                  id="store"
                  label="Store"
                  icon={<ShoppingBag className="w-6 h-6 text-rose-400" />}
                  onClick={() => {
                    onClose();
                    if (onOpenStore) onOpenStore();
                    else navigate('/diamonds');
                  }}
                />

                <ToolButton
                  id="bag"
                  label="Bag"
                  icon={<Backpack className="w-6 h-6 text-sky-400" />}
                  onClick={() => {
                    onClose();
                    if (onOpenBag) onOpenBag();
                    else navigate('/backpack');
                  }}
                />

                <ToolButton
                  id="gift_gallery"
                  label="Gift Gallery"
                  icon={<Storefront className="w-6 h-6 text-cyan-400" />}
                  badge="TOP 3"
                  badgeColor="bg-cyan-500"
                  onClick={() => {
                    onClose();
                    onOpenGiftGallery?.();
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
