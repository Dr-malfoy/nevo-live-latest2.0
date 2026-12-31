import React from 'react';
import {
  PiChatCircleDotsFill as ChatDots,
  PiGameControllerFill as GameIcon,
  PiGiftFill as GiftIcon,
  PiMicrophoneFill as Mic,
  PiMicrophoneSlashFill as MicOff,
  PiSlidersBold as ToolsGrid,
  PiSparkleFill as EffectsIcon,
  PiUserPlusFill as InviteIcon,
  PiPhonePlusFill as PhonePlusIcon,
  PiPhoneDisconnectFill as PhoneOffIcon,
} from 'react-icons/pi';
import { BsGrid } from 'react-icons/bs';
import { MessageInput, type MentionUser } from '../MessageInput';

interface PKBottomBarProps {
  showChatInput: boolean;
  setShowChatInput: React.Dispatch<React.SetStateAction<boolean>>;
  onSendChatMessage: (message: string, mentions?: string[]) => void;
  mentionUsers?: MentionUser[];
  socket?: any;
  roomId?: string;
  micOn: boolean;
  canToggleMic: boolean;
  onToggleMic?: () => void;
  isHost: boolean;
  onOpenTools?: () => void;
  onOpenEffects?: () => void;
  onOpenPKRank?: () => void;
  onInvite?: () => void;
  onOpenGame?: () => void;
  onOpenGift?: () => void;
  pkCallStatus?: 'idle' | 'pending' | 'active';
  pkCallMicMuted?: boolean;
  onJoinPkCall?: () => void;
  onCancelPkCall?: () => void;
  onLeavePkCall?: () => void;
  onTogglePkCallMic?: () => void;
}

export const PKBottomBar = React.memo(({
  showChatInput,
  setShowChatInput,
  onSendChatMessage,
  mentionUsers,
  socket,
  roomId,
  micOn,
  canToggleMic,
  onToggleMic,
  isHost,
  onOpenTools,
  onOpenEffects,
  onOpenPKRank,
  onInvite,
  onOpenGame,
  onOpenGift,
  pkCallStatus = 'idle',
  pkCallMicMuted = false,
  onJoinPkCall,
  onCancelPkCall,
  onLeavePkCall,
  onTogglePkCallMic,
}: PKBottomBarProps) => {
  return (
    <div className="relative z-20 shrink-0 px-2.5 sm:px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      {showChatInput && (
        <div className="mb-2">
          <MessageInput
            onSend={(msg, mentions) => {
              onSendChatMessage(msg, mentions);
              setShowChatInput(false);
            }}
            autoFocus
            onClose={() => setShowChatInput(false)}
            mentionUsers={mentionUsers}
            socket={socket}
            roomType="pk"
            roomId={roomId}
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Left: Chat + Mic */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowChatInput((v) => !v)}
            aria-label="Open chat input"
            className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border backdrop-blur-md transition active:scale-95 ${
              showChatInput
                ? 'border-[#5B4DFF] bg-[#5B4DFF]/40 text-white'
                : 'border-white/10 bg-black/40 text-white'
            }`}
          >
            <ChatDots className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </button>

          {canToggleMic && onToggleMic && (
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
              className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border backdrop-blur-md transition active:scale-95 ${
                micOn
                  ? 'border-white/10 bg-black/40 text-white'
                  : 'border-red-400/60 bg-red-500/60 text-white'
              }`}
            >
              <img
                src="/assest/logos/mic_button_logo.png"
                alt="Mic"
                className={`w-5 h-5 object-contain brightness-0 invert ${!micOn ? 'opacity-50' : ''}`}
              />
            </button>
          )}
        </div>

        {/* Right: Tools, Effects, Invite, PK, Game, Gift */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {(isHost || pkCallStatus === 'active') && onOpenTools && (
            <button
              type="button"
              onClick={onOpenTools}
              aria-label="Open room tools"
              className="relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md active:scale-95 transition"
            >
              <BsGrid className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" />
            </button>
          )}

          {isHost && onOpenEffects && (
            <button
              type="button"
              onClick={onOpenEffects}
              aria-label="Open effects"
              className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md active:scale-95 transition"
            >
              <EffectsIcon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
            </button>
          )}

          {!isHost && pkCallStatus === 'idle' && onJoinPkCall && (
            <button
              type="button"
              onClick={onJoinPkCall}
              aria-label="Join PK call"
              className="flex h-9 sm:h-10 shrink-0 items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2.5 text-[11px] font-bold text-white backdrop-blur-md active:scale-95 transition hover:bg-white/15"
            >
              <PhonePlusIcon className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
              <span className="whitespace-nowrap">Join Call</span>
            </button>
          )}

          {!isHost && pkCallStatus === 'pending' && (
            <button
              type="button"
              onClick={onCancelPkCall}
              aria-label="Cancel PK call request"
              className="flex h-9 sm:h-10 shrink-0 items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/25 px-2.5 text-[11px] font-bold text-amber-200 backdrop-blur-md active:scale-95 transition animate-pulse"
            >
              <PhonePlusIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">Request Sent...</span>
            </button>
          )}

          {!isHost && pkCallStatus === 'active' && (
            <>
              <button
                type="button"
                onClick={onTogglePkCallMic}
                aria-label={pkCallMicMuted ? 'Unmute call mic' : 'Mute call mic'}
                className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border backdrop-blur-md active:scale-95 transition ${
                  pkCallMicMuted
                    ? 'border-red-400/60 bg-red-600/75 text-white'
                    : 'border-emerald-400/60 bg-emerald-600/65 text-white'
                }`}
              >
                {pkCallMicMuted ? <MicOff className="h-[18px] w-[18px]" /> : <Mic className="h-[18px] w-[18px]" />}
              </button>
              <button
                type="button"
                onClick={onLeavePkCall}
                aria-label="Leave PK call"
                className="flex h-9 sm:h-10 shrink-0 items-center gap-1 rounded-full border border-rose-400/50 bg-rose-600/80 px-2.5 text-[11px] font-bold text-white backdrop-blur-md active:scale-95 transition"
              >
                <PhoneOffIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">Leave</span>
              </button>
            </>
          )}


          {onOpenPKRank && (
            <button
              type="button"
              onClick={onOpenPKRank}
              aria-label="Open PK ranking"
              className="relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/40 backdrop-blur-md active:scale-95 transition"
            >
              <span className="bg-gradient-to-b from-[#FFC83D] to-[#FF9F1C] bg-clip-text text-[12px] sm:text-[13px] font-black italic text-transparent">
                PK
              </span>
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-teal-400" />
            </button>
          )}

          {onOpenGame && (
            <button
              type="button"
              onClick={onOpenGame}
              aria-label="Play Teen Patti Gold"
              title="Teen Patti Gold"
              className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-full bg-transparent flex items-center justify-center active:scale-90 transition-transform"
            >
              <img
                src="/assest/game_cover/teen_patti_shortcut.png"
                alt="Teen Patti Gold"
                className="w-full h-full object-contain"
              />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGift}
            aria-label="Send gift"
            className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-transparent active:scale-90 transition-transform"
          >
            <img
              src="/assest/logos/gift_logo.png"
              alt="Gift"
              className="w-full h-full object-contain"
            />
          </button>
        </div>
      </div>
    </div>
  );
});
PKBottomBar.displayName = 'PKBottomBar';
