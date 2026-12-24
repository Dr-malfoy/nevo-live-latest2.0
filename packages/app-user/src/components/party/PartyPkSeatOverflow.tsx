import React, { useEffect, useState } from 'react';
import {
  PiGiftFill as GiftIcon,
  PiMicrophoneFill as MicOn,
  PiMicrophoneSlashFill as MicOff,
  PiUserCircleFill as ProfileIcon,
  PiUserMinusBold as KickIcon,
  PiXBold as CloseIcon,
} from 'react-icons/pi';
import { getMediaUrl } from '../../lib/media';
import { compactNumber, initial } from '../../lib/time';

export interface PartyPkSeatMember {
  userId: string;
  seatIndex?: number;
  nickname: string;
  avatar?: string;
  muted?: boolean;
  giftCount?: number;
  side: 'mine' | 'opponent';
  isHost?: boolean;
}

interface PartyPkSeatOverflowProps {
  myTeam: PartyPkSeatMember[];
  opponentTeam: PartyPkSeatMember[];
  isHost: boolean;
  currentUserId?: string;
  onSendGift: (member: PartyPkSeatMember) => void;
  onViewProfile: (userId: string) => void;
  onToggleMute?: (member: PartyPkSeatMember) => void;
  onKick?: (member: PartyPkSeatMember) => void;
}

const SquareBoxCard: React.FC<{
  member: PartyPkSeatMember;
  onClick: (e: React.MouseEvent) => void;
  extraCount?: number;
}> = ({ member, onClick, extraCount }) => {
  const [imgErr, setImgErr] = useState(false);
  const isOpponent = member.side === 'opponent';
  const avatarSrc = member.avatar ? getMediaUrl(member.avatar) : '';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative w-16 h-16 shrink-0 bg-black/75 rounded-lg overflow-hidden border backdrop-blur-md shadow-lg active:scale-95 transition-transform flex flex-col items-center justify-center ${
        isOpponent
          ? 'border-rose-400/50 hover:border-rose-300'
          : 'border-sky-400/50 hover:border-sky-300'
      }`}
      aria-label={`${member.nickname}${isOpponent ? ' (Opponent)' : ' (My Team)'}`}
    >
      {/* Top-Left OPP/VS tag on Opponent Team boxes */}
      {isOpponent && (
        <span className="absolute top-0.5 left-0.5 z-10 px-1 rounded bg-rose-500/90 text-[7px] font-black uppercase text-white leading-tight">
          OPP
        </span>
      )}

      {/* Top-Right live gift badge */}
      <span className="absolute top-0.5 right-0.5 z-10 px-1 py-[1px] rounded bg-black/65 text-[8px] font-bold text-white flex items-center gap-0.5 tabular-nums leading-none">
        <GiftIcon className="w-2.5 h-2.5 text-pink-400 shrink-0" />
        <span>{compactNumber(member.giftCount ?? 0)}</span>
      </span>

      {/* Centered Avatar */}
      <div className="w-9 h-9 rounded-full overflow-hidden bg-white/10 border border-white/25 flex items-center justify-center">
        {avatarSrc && !imgErr ? (
          <img
            src={avatarSrc}
            alt={member.nickname}
            className="w-full h-full object-cover"
            crossOrigin="anonymous"
            onError={() => setImgErr(true)}
          />
        ) : (
          <span className="text-xs font-black text-white">
            {initial(member.nickname)}
          </span>
        )}
      </div>

      {/* Bottom Mic icon + Nickname */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-1 pb-0.5 pt-1.5 flex items-center justify-center gap-0.5">
        {member.muted ? (
          <MicOff className="w-2.5 h-2.5 text-red-400 shrink-0" />
        ) : (
          <MicOn className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
        )}
        <span className="text-[8px] font-semibold text-white truncate leading-tight max-w-[44px]">
          {member.nickname || 'User'}
        </span>
      </div>

      {/* Collapsed total member count pill */}
      {typeof extraCount === 'number' && extraCount > 0 && (
        <span className="absolute bottom-0.5 right-0.5 z-20 px-1 py-[1px] rounded-full bg-purple-600 text-[8px] font-black text-white shadow leading-none border border-white/30">
          +{extraCount}
        </span>
      )}
    </button>
  );
};

export const PartyPkSeatOverflow: React.FC<PartyPkSeatOverflowProps> = ({
  myTeam,
  opponentTeam,
  isHost,
  currentUserId,
  onSendGift,
  onViewProfile,
  onToggleMute,
  onKick,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<PartyPkSeatMember | null>(null);

  const allMembers = [...myTeam, ...opponentTeam];

  // Collapse when tapping anywhere outside on the main PK screen
  useEffect(() => {
    if (!expanded && !selected) return;
    const handleOutsideClick = () => {
      setExpanded(false);
      setSelected(null);
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [expanded, selected]);

  if (allMembers.length === 0) return null;

  const topMember = [...allMembers].sort((a, b) => (b.giftCount ?? 0) - (a.giftCount ?? 0))[0];
  const remainingCount = Math.max(0, allMembers.length - 1);

  return (
    <div
      className="relative"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Quick-action popover for selected member square box */}
      {selected && (
        <div
          className="fixed right-[80px] bottom-24 z-40 w-44 rounded-2xl bg-[#1A1033]/95 border border-white/15 p-2.5 shadow-2xl backdrop-blur-xl text-white"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-1.5 border-b border-white/10">
            <div className="min-w-0">
              <p className="text-[11px] font-bold truncate">{selected.nickname}</p>
              <span
                className={`text-[9px] font-extrabold uppercase ${
                  selected.side === 'opponent' ? 'text-rose-400' : 'text-sky-400'
                }`}
              >
                {selected.side === 'opponent' ? 'Opponent Side' : 'My Team'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Close"
              className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-white/70 shrink-0"
            >
              <CloseIcon className="w-3 h-3" />
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                onSendGift(selected);
                setSelected(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-pink-500/25 to-purple-500/25 hover:from-pink-500/40 hover:to-purple-500/40 border border-pink-400/30 text-[11px] font-bold text-white"
            >
              <GiftIcon className="w-3.5 h-3.5 text-pink-400 shrink-0" />
              <span>Send Gift</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onViewProfile(selected.userId);
                setSelected(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-[11px] font-semibold text-white/90"
            >
              <ProfileIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>View Profile</span>
            </button>

            {isHost &&
              selected.side === 'mine' &&
              !selected.isHost &&
              String(selected.userId) !== String(currentUserId || '') && (
                <>
                  {onToggleMute && selected.seatIndex != null && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMute(selected);
                        setSelected(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-[11px] font-semibold text-amber-300"
                    >
                      {selected.muted ? (
                        <MicOn className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{selected.muted ? 'Unmute Mic' : 'Mute Mic'}</span>
                    </button>
                  )}

                  {onKick && selected.seatIndex != null && (
                    <button
                      type="button"
                      onClick={() => {
                        onKick(selected);
                        setSelected(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/25 text-[11px] font-semibold text-rose-300"
                    >
                      <KickIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Kick from Board</span>
                    </button>
                  )}
                </>
              )}
          </div>
        </div>
      )}

      {/* Expanded State: Right-Side Vertical Square Box Overflow */}
      {expanded && (
        <div
          className="fixed right-2 bottom-20 max-h-[60vh] overflow-y-auto flex flex-col gap-1.5 z-30 pr-0.5 no-scrollbar"
          onClick={(e) => e.stopPropagation()}
        >
          {myTeam.map((member) => (
            <SquareBoxCard
              key={`mine-${member.userId}`}
              member={member}
              onClick={(e) => {
                e.stopPropagation();
                setSelected((prev) =>
                  prev?.userId === member.userId && prev?.side === 'mine' ? null : member
                );
              }}
            />
          ))}

          {opponentTeam.length > 0 && myTeam.length > 0 && (
            <div className="w-16 flex items-center justify-center">
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500/80 text-[8px] font-black text-white uppercase tracking-wider shadow">
                VS
              </span>
            </div>
          )}

          {opponentTeam.map((member) => (
            <SquareBoxCard
              key={`opp-${member.userId}`}
              member={member}
              onClick={(e) => {
                e.stopPropagation();
                setSelected((prev) =>
                  prev?.userId === member.userId && prev?.side === 'opponent' ? null : member
                );
              }}
            />
          ))}
        </div>
      )}

      {/* Collapsed State: Single Bottom-Right Square Mini-Box */}
      <SquareBoxCard
        member={topMember}
        extraCount={expanded ? 0 : remainingCount}
        onClick={(e) => {
          e.stopPropagation();
          if (expanded) {
            setExpanded(false);
            setSelected(null);
          } else {
            setExpanded(true);
          }
        }}
      />
    </div>
  );
};
