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
} from 'react-icons/pi';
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
              {micOn ? <Mic className="h-[18px] w-[18px] sm:h-5 sm:w-5" /> : <MicOff className="h-[18px] w-[18px] sm:h-5 sm:w-5" />}
            </button>
          )}
        </div>

        {/* Right: Tools, Effects, Invite, PK, Game, Gift */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isHost && onOpenTools && (
            <button
              type="button"
              onClick={onOpenTools}
              aria-label="Open room tools"
              className="relative flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md active:scale-95 transition"
            >
              <ToolsGrid className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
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

          {onInvite && (
            <button
              type="button"
              onClick={onInvite}
              aria-label="Invite to PK"
              className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/40 text-sky-300 backdrop-blur-md active:scale-95 transition"
            >
              <InviteIcon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
            </button>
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
              aria-label="Open games"
              className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/40 text-emerald-300 backdrop-blur-md active:scale-95 transition"
            >
              <GameIcon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGift}
            aria-label="Send gift"
            className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF2D8A] to-[#FF5F40] text-white shadow-[0_0_16px_rgba(255,45,138,0.55)] active:scale-95 transition"
          >
            <GiftIcon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </button>
        </div>
      </div>
    </div>
  );
});
PKBottomBar.displayName = 'PKBottomBar';
