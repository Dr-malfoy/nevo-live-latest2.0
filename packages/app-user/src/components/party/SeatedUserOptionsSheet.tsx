import React from 'react';
import {
  PiUserCircleFill as ProfileIcon,
  PiChatCircleDotsFill as MessageIcon,
  PiGiftFill as GiftIcon,
  PiUserMinusFill as KickIcon,
  PiMicrophoneSlashFill as MuteIcon,
  PiXBold as CloseIcon,
} from 'react-icons/pi';
import { Avatar } from '../user';

export interface SeatedUserOption {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  visible?: boolean;
}

export interface SeatedUserTarget {
  user: {
    _id: string;
    nickname: string;
    avatar?: string;
    uid?: string;
  };
  seatIndex: number;
}

interface SeatedUserOptionsSheetProps {
  target: SeatedUserTarget | null;
  onClose: () => void;
  onViewProfile: (userId: string) => void;
  onSendMessage: (userId: string) => void;
  onSendGift: (userId: string) => void;
  isHost?: boolean;
  isSeatMuted?: boolean;
  onToggleMute?: (seatIndex: number, muted: boolean) => void;
  onKick?: (seatIndex: number, nickname: string) => void;
  extraOptions?: SeatedUserOption[];
}

export const SeatedUserOptionsSheet: React.FC<SeatedUserOptionsSheetProps> = ({
  target,
  onClose,
  onViewProfile,
  onSendMessage,
  onSendGift,
  isHost = false,
  isSeatMuted = false,
  onToggleMute,
  onKick,
  extraOptions = [],
}) => {
  if (!target) return null;

  const { user, seatIndex } = target;

  const baseOptions: SeatedUserOption[] = [
    {
      key: 'view_profile',
      label: 'View Profile',
      icon: <ProfileIcon className="w-5 h-5 text-sky-400" />,
      onClick: () => {
        onClose();
        onViewProfile(user._id);
      },
    },
    {
      key: 'send_message',
      label: 'Send Message',
      icon: <MessageIcon className="w-5 h-5 text-emerald-400" />,
      onClick: () => {
        onClose();
        onSendMessage(user._id);
      },
    },
    {
      key: 'send_gift',
      label: 'Send Gift',
      icon: <GiftIcon className="w-5 h-5 text-pink-400" />,
      onClick: () => {
        onClose();
        onSendGift(user._id);
      },
    },
    ...extraOptions,
    {
      key: 'toggle_mute',
      label: isSeatMuted ? 'Unmute Seat' : 'Mute Seat',
      icon: <MuteIcon className="w-5 h-5 text-amber-400" />,
      visible: isHost && Boolean(onToggleMute),
      onClick: () => {
        onClose();
        onToggleMute?.(seatIndex, !isSeatMuted);
      },
    },
    {
      key: 'kick',
      label: 'Kick from Seat',
      icon: <KickIcon className="w-5 h-5 text-rose-400" />,
      danger: true,
      visible: isHost && Boolean(onKick),
      onClick: () => {
        onClose();
        onKick?.(seatIndex, user.nickname);
      },
    },
  ];

  const visibleOptions = baseOptions.filter((opt) => opt.visible !== false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#1F133D] border-t border-white/15 rounded-t-3xl p-5 pb-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* User Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar src={user.avatar} name={user.nickname} size="md" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{user.nickname}</p>
              <p className="text-[11px] text-white/50">Seat {seatIndex}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white active:scale-95 transition"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Extensible Options List */}
        <div className="mt-3 space-y-2">
          {visibleOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={opt.onClick}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left font-semibold text-sm transition active:scale-[0.98] ${
                opt.danger
                  ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/20'
                  : 'bg-white/5 text-white hover:bg-white/10 border border-white/5'
              }`}
            >
              <span className="shrink-0">{opt.icon}</span>
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
