import { PiCaretRightBold as ChevronRight } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';
import type { UserPublic } from '../../types';
import { timeAgo } from '../../lib/time';
import { Avatar } from './Avatar';
import { UserNameplate } from './UserNameplate';
import { FollowButton } from './FollowButton';
import { SvgaPlayer } from './SvgaPlayer';
import { DEV_NAMEPLATE_SVGA, isSpecialDevAccount } from '../../lib/specialAccounts';

interface UserListRowProps {
  user: UserPublic & { visitTime?: string; isFollowing?: boolean };
  /** Show the Follow / Following pill (requirement #2). */
  showFollow?: boolean;
  /** Show "2h ago" under the name — visitor lists. */
  showVisitTime?: boolean;
  /** Replaces the default chevron + navigation. */
  right?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

/**
 * Requirement #4 — the standard user card:
 *
 *   [Pic] 🟢 Mehedi Hasan 🇧🇩 [Lv.15] [VIP3]   [Follow]  ›
 *         HOST
 *
 * The whole row (and the `›`) opens that user's full details page.
 */
export const UserListRow = ({
  user,
  showFollow = false,
  showVisitTime = false,
  right,
  onClick,
  className = '',
}: UserListRowProps) => {
  const navigate = useNavigate();
  const open = onClick ?? (() => navigate(`/user/${user._id}`));
  const activeLiveId = user.isLive && user.liveStreamId ? user.liveStreamId : null;
  const activePartyId = !activeLiveId && user.isInParty && user.partyRoomId ? user.partyRoomId : null;
  const isDev = isSpecialDevAccount(user);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') open();
      }}
      className={`relative overflow-hidden flex items-center gap-3 px-4 py-3 ${
        isDev ? 'bg-slate-900' : 'bg-white active:bg-surface-sunken'
      } transition-colors cursor-pointer ${className}`}
    >
      {isDev && (
        <>
          <SvgaPlayer
            src={DEV_NAMEPLATE_SVGA}
            contentMode="Fill"
            className="absolute inset-0 w-full h-full z-0"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 z-0 bg-gradient-to-r from-black/55 via-black/35 to-black/45 pointer-events-none"
          />
        </>
      )}

      <div className="relative z-10 shrink-0">
        <Avatar
          src={user.avatar}
          nickname={user.nickname}
          size="md"
          online={user.online}
          uid={user.uid}
          userId={user._id}
          frame={(user as any).equippedFrame}
        />
      </div>

      <div className="relative z-10 flex-1 min-w-0">
        <UserNameplate user={user} size="sm" wrap onDark={isDev} />
        {showVisitTime && user.visitTime && (
          <p className={`text-xs mt-0.5 ${isDev ? 'text-white/80 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]' : 'text-ink-faint'}`}>
            Visited {timeAgo(user.visitTime)}
          </p>
        )}
        {!showVisitTime && user.bio && (
          <p className={`text-xs mt-0.5 truncate ${isDev ? 'text-white/85 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]' : 'text-ink-muted'}`}>
            {user.bio}
          </p>
        )}
      </div>

      {(activeLiveId || activePartyId) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (activeLiveId) {
              navigate(`/live/${activeLiveId}`);
            } else if (activePartyId) {
              navigate(`/party/${activePartyId}`);
            }
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-50 border border-purple-200/80 text-[#5E5A75] text-xs font-semibold shrink-0 shadow-2xs active:scale-95 transition-transform"
          title={activeLiveId ? 'Tap to join live stream' : 'Tap to join party room'}
        >
          <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
            <span className="w-[2.5px] h-1.5 rounded-full bg-[#8B72D6] live-eq-bar" style={{ animationDelay: '0ms' }} />
            <span className="w-[2.5px] h-3 rounded-full bg-[#8B72D6] live-eq-bar" style={{ animationDelay: '180ms' }} />
            <span className="w-[2.5px] h-2 rounded-full bg-[#8B72D6] live-eq-bar" style={{ animationDelay: '360ms' }} />
          </span>
          <span className="leading-none">{activeLiveId ? 'Live' : 'Party'}</span>
        </button>
      )}

      {right && <div className="relative z-10 shrink-0">{right}</div>}

      {showFollow && (
        <div className="relative z-10 shrink-0">
          <FollowButton targetUserId={user._id} initialFollowing={user.isFollowing} size="sm" />
        </div>
      )}

      {/* Requirement #4 — the arrow into the full details page. */}
      <ChevronRight className={`relative z-10 w-5 h-5 shrink-0 ${isDev ? 'text-white/80' : 'text-ink-ghost'}`} />
    </div>
  );
};
