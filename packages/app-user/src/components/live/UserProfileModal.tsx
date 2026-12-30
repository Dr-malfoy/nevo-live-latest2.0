import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiXBold as X,
  PiGiftFill as GiftIcon,
  PiUserPlusBold as FollowIcon,
  PiCheckBold as CheckIcon,
  PiCopyBold as CopyIcon,
  PiSparkleFill as SparkleIcon,
  PiUserFill as UserIcon,
  PiPhoneFill as PhoneIcon,
  PiVideoCameraFill as VideoIcon,
  PiChatCircleDotsFill as ChatIcon,
  PiMapPinFill as PinIcon,
} from 'react-icons/pi';
import { callApi, chatApi, usersApi } from '../../api';
import { useCallStore, useUIStore } from '../../stores';
import { countryName } from '../../lib/countries';
import { Avatar } from '../user/Avatar';
import { CountryFlag } from '../ui/CountryFlag';
import { PremiumBadgeEmblem, getBadgeTierForLevel } from '../levels/PremiumLevelBadge';
import type { PublicProfile } from '../../types';

interface UserProfileModalProps {
  userId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenGiftToUser?: (userId: string) => void;
  currentUserId?: string;
}

export const UserProfileModal = ({
  userId,
  isOpen,
  onClose,
  onOpenGiftToUser,
  currentUserId,
}: UserProfileModalProps) => {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const setActiveCall = useCallStore((s) => s.setActiveCall);

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [callBusy, setCallBusy] = useState<'audio' | 'video' | null>(null);
  const [msgBusy, setMsgBusy] = useState(false);

  useEffect(() => {
    if (!isOpen || !userId) {
      setProfile(null);
      setError('');
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    usersApi
      .getPublicProfile(userId)
      .then(({ data }) => {
        if (!active) return;
        if (data.success && data.data) {
          setProfile(data.data as PublicProfile);
          setIsFollowing(Boolean((data.data as any).isFollowing));
        } else {
          setError('Profile unavailable');
        }
      })
      .catch(() => {
        if (active) setError('Failed to load profile');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, userId]);

  const handleToggleFollow = async () => {
    if (!profile || followLoading) return;
    setFollowLoading(true);
    try {
      if (isFollowing) {
        await usersApi.unfollow(profile._id);
        setIsFollowing(false);
        setProfile((prev: any) =>
          prev
            ? {
                ...prev,
                followerCount: Math.max(0, (prev.followerCount ?? prev.followersCount ?? 1) - 1),
              }
            : prev
        );
      } else {
        await usersApi.follow(profile._id);
        setIsFollowing(true);
        setProfile((prev: any) =>
          prev
            ? {
                ...prev,
                followerCount: (prev.followerCount ?? prev.followersCount ?? 0) + 1,
              }
            : prev
        );
      }
    } catch {
      showToast('Could not update follow status', 'error');
    } finally {
      setFollowLoading(false);
    }
  };

  const handleCopyId = async () => {
    if (!profile?.uid) return;
    try {
      await navigator.clipboard.writeText(String(profile.uid));
      setCopiedId(true);
      showToast('User ID copied', 'success');
      setTimeout(() => setCopiedId(false), 1800);
    } catch {}
  };

  const handleStartCall = async (type: 'audio' | 'video') => {
    if (!profile?._id || callBusy) return;
    setCallBusy(type);
    try {
      const { data: quoteRes } = await callApi.getQuote(profile._id);
      if (quoteRes.success && quoteRes.data && !quoteRes.data.canCall) {
        showToast(quoteRes.data.reason || 'Insufficient balance to start call', 'warning');
        return;
      }
      const { data } = await callApi.create([profile._id], type, 'profile');
      if (data.success && data.data) {
        onClose();
        setActiveCall({
          callId: data.data.callId,
          channel: data.data.channel,
          type: data.data.type,
          token: data.data.token,
          coinsPerMinute:
            data.data.coinsPerMinute ||
            quoteRes?.data?.coinsPerMinute ||
            (profile as any).callPricePerMinute ||
            1000,
          recipientOnline: data.data.recipientOnline,
        });
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Could not start call', 'error');
    } finally {
      setCallBusy(null);
    }
  };

  const handleMessage = async () => {
    if (!profile?._id || msgBusy) return;
    setMsgBusy(true);
    try {
      const { data } = await chatApi.getOrCreateChat(profile._id);
      if (data.success && data.data?._id) {
        onClose();
        navigate(`/chat/${data.data._id}`);
      }
    } catch {
      showToast('Could not open chat', 'error');
    } finally {
      setMsgBusy(false);
    }
  };

  const isSelf = Boolean(currentUserId && profile && profile._id === currentUserId);

  const handleOpenFullProfile = () => {
    if (!profile?._id) return;
    onClose();
    navigate(isSelf ? '/profile' : `/user/${profile._id}`);
  };

  const wealthLevel = Math.max(1, Number(profile?.wealthLevel || profile?.level || 1));
  const liveLevel = Math.max(1, Number(profile?.liveLevel || 1));
  const wealthTier = getBadgeTierForLevel(wealthLevel, 'wealth');
  const liveTier = getBadgeTierForLevel(liveLevel, 'livestream');
  const rawCountryCode = (profile as any)?.countryCode || profile?.country || '';
  const resolvedCountryName =
    (profile as any)?.countryName || (rawCountryCode ? countryName(rawCountryCode) : '');
  const callRate =
    typeof (profile as any)?.callPricePerMinute === 'number'
      ? (profile as any).callPricePerMinute
      : null;
  const followersCount =
    (profile as any)?.followerCount ?? (profile as any)?.followersCount ?? 0;
  const followingCount = (profile as any)?.followingCount ?? 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 pointer-events-auto select-none">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 18 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm bg-gradient-to-b from-[#1e1a36]/95 via-[#151427]/95 to-[#100f1e]/98 border border-white/15 rounded-3xl p-5 shadow-2xl z-10 text-white flex flex-col items-center gap-3.5 backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center text-white/75"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            {loading ? (
              <div className="py-14 flex flex-col items-center gap-3">
                <div className="w-9 h-9 rounded-full border-2 border-pink-500 border-t-transparent animate-spin" />
                <span className="text-xs text-white/60">Loading profile...</span>
              </div>
            ) : error || !profile ? (
              <div className="py-12 flex flex-col items-center gap-2 text-center">
                <p className="text-sm font-bold text-white/80">{error || 'Profile not found'}</p>
              </div>
            ) : (
              <>
                {/* Avatar + Frame + VIP */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleOpenFullProfile}
                  className="relative mt-1 cursor-pointer group hover:scale-105 active:scale-95 transition-transform"
                  title="View full profile"
                >
                  <Avatar
                    src={profile.avatar}
                    nickname={profile.nickname}
                    size="xl"
                    uid={profile.uid}
                    frame={(profile as any).equippedFrame || (profile as any).equipped?.avatarFrame}
                    ringed
                  />
                  {profile.isVip && (
                    <span className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-amber-600 text-[9px] font-black text-white shadow flex items-center gap-0.5">
                      <SparkleIcon className="w-2.5 h-2.5" /> VIP
                    </span>
                  )}
                </div>

                {/* Large Bold Name, ID (with Copy), Country */}
                <div className="text-center w-full px-2 space-y-1">
                  <button
                    type="button"
                    onClick={handleOpenFullProfile}
                    className="max-w-full inline-flex items-center justify-center gap-1 group"
                  >
                    <h3 className="text-xl font-black text-white tracking-tight truncate max-w-[230px] group-hover:text-pink-400 transition-colors">
                      {profile.nickname}
                    </h3>
                    <span className="text-sm text-pink-400 opacity-75 group-hover:opacity-100">›</span>
                  </button>

                  <div className="flex items-center justify-center gap-2 flex-wrap text-xs text-white/65">
                    <button
                      type="button"
                      onClick={handleCopyId}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 hover:bg-white/10 font-mono text-[11px] transition"
                      title="Copy User ID"
                    >
                      <span>ID: {profile.uid}</span>
                      {copiedId ? (
                        <CheckIcon className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <CopyIcon className="w-3 h-3 text-white/50" />
                      )}
                    </button>

                    {(rawCountryCode || resolvedCountryName) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 text-[11px]">
                        {rawCountryCode ? (
                          <CountryFlag code={rawCountryCode} size="sm" />
                        ) : (
                          <PinIcon className="w-3 h-3 text-pink-400" />
                        )}
                        <span>{resolvedCountryName || rawCountryCode}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Real Wealth Level & Live Level Badges with Configured Emblems */}
                <div className="w-full grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2 px-2.5 py-2 rounded-2xl bg-white/[0.06] border border-white/10">
                    <PremiumBadgeEmblem tier={wealthTier} level={wealthLevel} size="sm" showLevel={false} />
                    <div className="min-w-0">
                      <p className="text-[10px] text-white/50 font-semibold leading-tight">Wealth</p>
                      <p className="text-xs font-black text-amber-300 truncate">Lv.{wealthLevel}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 px-2.5 py-2 rounded-2xl bg-white/[0.06] border border-white/10">
                    <PremiumBadgeEmblem tier={liveTier} level={liveLevel} size="sm" showLevel={false} />
                    <div className="min-w-0">
                      <p className="text-[10px] text-white/50 font-semibold leading-tight">Live</p>
                      <p className="text-xs font-black text-pink-300 truncate">Lv.{liveLevel}</p>
                    </div>
                  </div>
                </div>

                {/* Real Bio (only if set in DB) */}
                {profile.bio && profile.bio.trim() && (
                  <p className="w-full text-xs text-white/75 text-center line-clamp-2 px-3 py-1.5 rounded-xl bg-white/[0.04] italic">
                    {profile.bio}
                  </p>
                )}

                {/* Real Followers / Following Counts */}
                <div className="w-full grid grid-cols-2 gap-2 p-2.5 rounded-2xl bg-white/[0.05] border border-white/10 text-center">
                  <div>
                    <p className="font-black text-white text-sm tabular-nums">
                      {followersCount.toLocaleString()}
                    </p>
                    <p className="text-[10px] text-white/50">Followers</p>
                  </div>
                  <div>
                    <p className="font-black text-white text-sm tabular-nums">
                      {followingCount.toLocaleString()}
                    </p>
                    <p className="text-[10px] text-white/50">Following</p>
                  </div>
                </div>

                {/* Call Rate & Direct Call Triggers */}
                {!isSelf && callRate !== null && (
                  <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-400/20">
                    <div className="min-w-0">
                      <p className="text-[10px] text-emerald-300/80 font-semibold">1-on-1 Call Rate</p>
                      <p className="text-xs font-black text-emerald-200 tabular-nums">
                        {callRate.toLocaleString()} Diamonds / min
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(callBusy)}
                        onClick={() => handleStartCall('audio')}
                        aria-label="Audio Call"
                        className="w-8 h-8 rounded-full bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200 flex items-center justify-center transition active:scale-95"
                      >
                        <PhoneIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(callBusy)}
                        onClick={() => handleStartCall('video')}
                        aria-label="Video Call"
                        className="w-8 h-8 rounded-full bg-pink-500/25 hover:bg-pink-500/40 text-pink-200 flex items-center justify-center transition active:scale-95"
                      >
                        <VideoIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="w-full flex flex-col gap-2">
                  {!isSelf && (
                    <div className="w-full flex gap-2">
                      <button
                        type="button"
                        onClick={handleToggleFollow}
                        disabled={followLoading}
                        className={`flex-1 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                          isFollowing
                            ? 'bg-white/15 text-white/85 hover:bg-white/20'
                            : 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-md shadow-pink-500/25'
                        }`}
                      >
                        {isFollowing ? (
                          <CheckIcon className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <FollowIcon className="w-3.5 h-3.5" />
                        )}
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>

                      <button
                        type="button"
                        onClick={handleMessage}
                        disabled={msgBusy}
                        className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center justify-center gap-1.5 active:scale-95 transition"
                      >
                        <ChatIcon className="w-3.5 h-3.5 text-cyan-300" />
                        Message
                      </button>

                      {onOpenGiftToUser && (
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = profile._id;
                            onClose();
                            onOpenGiftToUser(targetId);
                          }}
                          className="px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-xs font-bold text-white shadow flex items-center justify-center gap-1 active:scale-95 transition"
                          aria-label="Send Gift"
                        >
                          <GiftIcon className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleOpenFullProfile}
                    className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 transition-all text-xs font-bold text-white flex items-center justify-center gap-1.5 active:scale-95 border border-white/10"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-pink-400" />
                    <span>View Profile</span>
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
