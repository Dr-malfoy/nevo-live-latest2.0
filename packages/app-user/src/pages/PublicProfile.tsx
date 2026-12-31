import { useEffect, useState, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  PiCaretLeftBold as ArrowLeft,
  PiCakeFill as Cake,
  PiCopyFill as Copy,
  PiCheckBold as Check,
  PiFlagFill as Flag,
  PiMapPinFill as MapPin,
  PiChatCircleFill as MessageCircle,
  PiUserFill as UserIcon,
  PiPhoneFill as Phone,
  PiVideoCameraFill as VideoCamera,
  PiShareNetworkFill as Share2,
  PiXBold as CloseIcon,
  PiArrowsOutSimpleBold as ExpandIcon,
  PiCameraFill as CameraIcon,
  PiSparkleFill as Sparkles,
  PiGenderMaleBold as MaleIcon,
  PiGenderFemaleBold as FemaleIcon,
  PiBroadcastFill as BroadcastIcon,
  PiShieldCheckFill as ShieldCheck,
} from 'react-icons/pi';
import { CoinIcon, DiamondIcon } from '../components/ui/CurrencyIcon';
import { chatApi, guardianApi, usersApi, callApi } from '../api';
import type { UserGuardiansResponse } from '../api/guardian.api';
import { GuardianFrameWidget, GuardianSeatSheet } from '../components/guardian';
import {
  Avatar,
  FollowButton,
  ProfileStatsRow,
  RoleTags,
  UserNameplate,
  LiveLevelPill,
  WealthLevelPill,
  HostBadge,
  EquippedBadge,
  LevelDetailSheet,
  VerifiedBadge,
  NobleBadge,
  SellerBadge,
  FansContributionBanner,
} from '../components/user';
import { useAuthStore, useSocketStore, useUIStore } from '../stores';
import { ReportModal } from '../components/report/ReportModal';
import { Loading, ImageLightboxModal } from '../components/ui';
import { CountryFlag } from '../components/ui/CountryFlag';
import { InsufficientCoinsModal } from '../components/call/InsufficientCoinsModal';
import { CallScreen } from '../components/call/CallScreen';
import { requestMediaPermissions } from '../lib/permissions';
import { countryLabel, countryName, flagEmoji } from '../lib/countries';
import { getMediaUrl, getOriginalMediaUrl } from '../lib/media';
import { formatActiveStatus } from '../lib/time';
import { calculateWealthLevel, calculateLiveLevel } from '../lib/userLevels';
import type { PublicProfile as PublicProfileData } from '../types';

export const PublicProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const socket = useSocketStore((s) => s.socket);
  const showToast = useUIStore((s) => s.showToast);

  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showReport, setShowReport] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  // Lightbox Preview Modal for Picture & Cover
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
  } | null>(null);

  // Level Detail Sheet
  const [showLevelSheet, setShowLevelSheet] = useState(false);
  const [levelSheetTab, setLevelSheetTab] = useState<'wealth' | 'live'>('wealth');

  // Guardian Seat State
  const [guardianData, setGuardianData] = useState<UserGuardiansResponse | null>(null);
  const [showGuardianSheet, setShowGuardianSheet] = useState(false);

  // Call state
  const [insufficientCoins, setInsufficientCoins] = useState<{
    visible: boolean;
    reason?: string;
    coinsPerMinute?: number;
    balance?: number;
    minBalance?: number;
  }>({ visible: false });

  const [activeCall, setActiveCall] = useState<{
    callId: string;
    channel: string;
    type: 'audio' | 'video';
    token: string;
    coinsPerMinute: number;
  } | null>(null);
  const [callAccepted, setCallAccepted] = useState(false);
  const isStartingCallRef = useRef(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);

    usersApi
      .getPublicProfile(id)
      .then(({ data }) => {
        if (!cancelled && data.success) {
          const p = data.data as PublicProfileData;
          setProfile(p);
          guardianApi
            .getUserGuardians(p._id)
            .then(({ data: gRes }) => {
              if (!cancelled && gRes.success && gRes.data) {
                setGuardianData(gRes.data);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Real-time Live & Party room status updates while viewing this profile
  useEffect(() => {
    if (!socket || !profile?._id) return;

    const onLiveStatus = (data: { userId?: string; isLive?: boolean; streamId?: string; liveStream?: any }) => {
      if (!data?.userId || String(data.userId) !== String(profile._id)) return;
      setProfile((prev) => {
        if (!prev) return prev;
        const nextStreamId = data.isLive ? (data.streamId || data.liveStream?._id || null) : null;
        const nextActiveRoom =
          data.isLive && nextStreamId
            ? { isLive: true, roomType: 'live' as const, roomId: String(nextStreamId) }
            : prev.isInParty && prev.partyRoomId
              ? { isLive: true, roomType: 'party' as const, roomId: String(prev.partyRoomId) }
              : null;
        return {
          ...prev,
          isLive: Boolean(data.isLive),
          liveStreamId: nextStreamId,
          liveStream: data.isLive ? (data.liveStream || null) : null,
          activeRoom: nextActiveRoom,
        };
      });
    };

    const onRoomClosed = (data: { roomId?: string }) => {
      if (!data?.roomId) return;
      setProfile((prev) => {
        if (!prev) return prev;
        const matchesParty =
          String(prev.partyRoomId) === String(data.roomId) ||
          (prev.activeRoom?.roomType === 'party' && String(prev.activeRoom.roomId) === String(data.roomId));
        if (!matchesParty) return prev;
        return {
          ...prev,
          isInParty: false,
          partyRoomId: null,
          partyRoom: null,
          activeRoom:
            prev.isLive && prev.liveStreamId
              ? { isLive: true, roomType: 'live' as const, roomId: String(prev.liveStreamId) }
              : null,
        };
      });
    };

    const onGuardianActivated = (payload: { targetUserId?: string }) => {
      if (payload?.targetUserId && String(payload.targetUserId) === String(profile._id)) {
        guardianApi
          .getUserGuardians(profile._id)
          .then(({ data: gRes }) => {
            if (gRes.success && gRes.data) setGuardianData(gRes.data);
          })
          .catch(() => {});
      }
    };

    socket.on('user:live-status', onLiveStatus);
    socket.on('room:closed', onRoomClosed);
    socket.on('room:deleted', onRoomClosed);
    socket.on('guardian:activated', onGuardianActivated);

    return () => {
      socket.off('user:live-status', onLiveStatus);
      socket.off('room:closed', onRoomClosed);
      socket.off('room:deleted', onRoomClosed);
      socket.off('guardian:activated', onGuardianActivated);
    };
  }, [socket, profile?._id]);

  const isSelf = Boolean(profile && user && (profile._id === user._id || profile.uid === user.uid));

  // Calculated Levels
  const wealthInfo = useMemo(() => {
    const rawExp = Math.max(0, profile?.wealthExp || 0);
    return calculateWealthLevel(rawExp);
  }, [profile]);

  const liveInfo = useMemo(() => {
    const rawLiveExp = Math.max(0, profile?.liveExp || 0);
    return calculateLiveLevel(rawLiveExp);
  }, [profile]);

  // Socket listener for call accept & end
  useEffect(() => {
    if (!socket || !activeCall?.callId) return;

    const onCallAccept = (payload: any) => {
      if (payload?.callId === activeCall.callId) {
        setCallAccepted(true);
      }
    };
    const onCallEnd = (payload: any) => {
      if (payload?.callId === activeCall.callId) {
        setActiveCall(null);
        setCallAccepted(false);
      }
    };

    socket.on('call:accept', onCallAccept);
    socket.on('call:end', onCallEnd);

    return () => {
      socket.off('call:accept', onCallAccept);
      socket.off('call:end', onCallEnd);
    };
  }, [socket, activeCall?.callId]);

  // Real-time visitor cleared sync
  useEffect(() => {
    const handleVisitorsCleared = () => {
      setProfile((prev) => (prev ? { ...prev, visitors: 0 } : prev));
    };

    window.addEventListener('visitors:cleared', handleVisitorsCleared);
    if (socket) {
      socket.on('stats:visitors-cleared', handleVisitorsCleared);
    }
    return () => {
      window.removeEventListener('visitors:cleared', handleVisitorsCleared);
      if (socket) {
        socket.off('stats:visitors-cleared', handleVisitorsCleared);
      }
    };
  }, [socket]);

  const startProfileCall = async (type: 'audio' | 'video') => {
    if (!profile?._id) return;
    if (isStartingCallRef.current) return;
    isStartingCallRef.current = true;

    try {
      // Check & request camera/mic permissions
      const perm = await requestMediaPermissions(type);
      if (!perm.granted) {
        showToast(perm.error || 'Media permission denied', 'error');
        return;
      }

      // 1. Balance Check & Price Quote
      const { data: quoteRes } = await callApi.getQuote(profile._id);
      if (quoteRes.success && quoteRes.data) {
        if (!quoteRes.data.canCall) {
          setInsufficientCoins({
            visible: true,
            reason: quoteRes.data.reason,
            coinsPerMinute: quoteRes.data.coinsPerMinute,
            balance: quoteRes.data.balance,
            minBalance: quoteRes.data.minBalance,
          });
          return;
        }
      }

      // 2. Start Call Request
      setCallAccepted(false);
      const { data } = await callApi.create([profile._id], type, 'profile');
      if (data.success && data.data) {
        setActiveCall({
          callId: data.data.callId,
          channel: data.data.channel,
          type: data.data.type,
          token: data.data.token,
          coinsPerMinute: data.data.coinsPerMinute || quoteRes?.data?.coinsPerMinute || profile?.callPricePerMinute || 1000,
          recipientOnline: data.data.recipientOnline,
        });
      }
    } catch (err: any) {
      const errorData = err.response?.data;
      if (err.response?.status === 402 || errorData?.error?.includes('Insufficient Coins')) {
        const rate = profile?.callPricePerMinute || quoteRes?.data?.coinsPerMinute || 1000;
        setInsufficientCoins({
          visible: true,
          reason: errorData?.error || 'Insufficient Coins to start call',
          coinsPerMinute: rate,
          balance: user?.coins || 0,
          minBalance: rate * 1,
        });
      } else {
        showToast(errorData?.error || err.message || 'Could not start call', 'error');
      }
    } finally {
      setTimeout(() => {
        isStartingCallRef.current = false;
      }, 2500);
    }
  };

  const handleMessage = async () => {
    if (!profile?._id) return;
    try {
      const { data } = await chatApi.getOrCreateChat(profile._id);
      if (data.success) navigate(`/chat/${data.data._id}`);
    } catch {
      showToast('Could not open chat thread', 'error');
    }
  };

  const copyUid = async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.uid);
      setCopied(true);
      showToast('User ID copied to clipboard!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${profile?.nickname || 'User'} on Navo Live`,
          text: `Check out ${profile?.nickname || 'this user'}'s profile on Navo Live!`,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        setShared(true);
        showToast('Profile link copied to clipboard!', 'success');
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex flex-col items-center justify-center">
        <Loading size="lg" />
        <span className="text-xs text-ink-muted mt-2 font-medium">Loading profile...</span>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex flex-col items-center justify-center px-6 text-center">
        <div className="w-16 h-16 rounded-3xl bg-white shadow-md flex items-center justify-center text-3xl mb-3">
          🔍
        </div>
        <p className="text-base font-extrabold text-ink mb-1">User Not Found</p>
        <p className="text-xs text-ink-muted max-w-xs mb-4">
          This account may have been deleted, moved, or the ID is incorrect.
        </p>
        <button
          onClick={() => navigate(-1)}
          className="h-10 px-5 rounded-full bg-black text-white text-xs font-bold active:scale-95 transition-transform"
        >
          Go Back
        </button>
      </div>
    );
  }

  const coverMediaUrl = profile.cover ? getMediaUrl(profile.cover) : null;
  const avatarMediaUrl = profile.avatar ? getMediaUrl(profile.avatar) : null;
  const activeRoom =
    profile.activeRoom && profile.activeRoom.isLive && profile.activeRoom.roomId
      ? profile.activeRoom
      : profile.isLive && profile.liveStreamId
        ? { isLive: true, roomType: 'live' as const, roomId: profile.liveStreamId }
        : profile.isInParty && profile.partyRoomId
          ? { isLive: true, roomType: 'party' as const, roomId: profile.partyRoomId }
          : null;

  return (
    <div className="min-h-screen bg-[#F4F6F9] pb-24 select-none">
      {/* ── Cover Photo Banner (Interactive & Clickable) ─────────── */}
      <div className="relative">
        <div
          onClick={() => {
            if (coverMediaUrl) {
              setPreviewImage({
                url: getOriginalMediaUrl(coverMediaUrl),
                title: `${profile.nickname}'s Cover Photo`,
              });
            } else if (avatarMediaUrl) {
              setPreviewImage({
                url: getOriginalMediaUrl(avatarMediaUrl),
                title: `${profile.nickname}'s Photo`,
              });
            }
          }}
          className="h-52 w-full overflow-hidden bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 relative group cursor-pointer"
          title="Click to view full cover"
        >
          {coverMediaUrl ? (
            <img
              src={coverMediaUrl}
              alt="Cover photo"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              referrerPolicy="no-referrer"
              loading="eager"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-indigo-500/30 via-purple-500/20 to-pink-500/30 flex items-center justify-center">
              <span className="text-xs text-white/50 font-medium flex items-center gap-1.5">
                <CameraIcon className="w-4 h-4" />
                <span>Tap to view photo</span>
              </span>
            </div>
          )}

          {/* Vignette gradients for text readability */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/30 pointer-events-none" />

          {/* Expand Cover Pill */}
          {coverMediaUrl && (
            <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-md text-white text-[10px] font-semibold flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity pointer-events-none shadow-sm">
              <ExpandIcon className="w-3 h-3" />
              <span>View Cover</span>
            </div>
          )}
        </div>

        {/* Top Floating Action Bar */}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-3 h-14 z-20">
          <button
            onClick={() => navigate(-1)}
            aria-label="Back"
            className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center active:scale-95 transition-transform shadow-md"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleShare}
              aria-label="Share Profile"
              className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center active:scale-95 transition-transform shadow-md"
              title="Share Profile"
            >
              {shared ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>

            {!isSelf && (
              <button
                onClick={() => setShowReport(true)}
                aria-label="Report this user"
                className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center active:scale-95 transition-transform shadow-md"
                title="Report User"
              >
                <Flag className="w-4 h-4 text-rose-300" />
              </button>
            )}
          </div>
        </div>

        {/* Clickable Live / Party Status Pill (right-docked on cover banner) */}
        {activeRoom && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (activeRoom.roomType === 'live') {
                navigate(`/live/${activeRoom.roomId}`);
              } else {
                navigate(`/party/${activeRoom.roomId}`);
              }
            }}
            className="absolute bottom-14 right-0 z-20 cursor-pointer bg-white/95 text-gray-900 rounded-l-full shadow-md px-3 py-1.5 flex items-center gap-1.5 backdrop-blur-sm border border-r-0 border-purple-100/80 active:scale-95 transition-transform"
            title={activeRoom.roomType === 'live' ? 'Tap to join live stream' : 'Tap to join party room'}
          >
            <span className="inline-flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
              <span className="w-[3px] h-2 rounded-full bg-[#8B72D6] live-eq-bar" style={{ animationDelay: '0ms' }} />
              <span className="w-[3px] h-3.5 rounded-full bg-[#8B72D6] live-eq-bar" style={{ animationDelay: '180ms' }} />
              <span className="w-[3px] h-2.5 rounded-full bg-[#8B72D6] live-eq-bar" style={{ animationDelay: '360ms' }} />
            </span>
            <span className="text-[13px] font-semibold leading-none">
              {activeRoom.roomType === 'live' ? 'Live' : 'Party'}
            </span>
          </button>
        )}
      </div>

      {/* ── Main Profile Header Card ──────────────────────────────── */}
      <div className="bg-white mx-3 -mt-10 rounded-3xl p-4 shadow-sm border border-gray-100/80 relative z-10">
        <div className="flex items-start justify-between gap-3 -mt-12">
          {/* Avatar (Clickable with Lightbox Preview) + Guardian Frame Beside Avatar */}
          <div className="relative flex items-end shrink-0">
            <div className="relative group shrink-0">
              <button
                onClick={() => {
                  if (avatarMediaUrl) {
                    setPreviewImage({
                      url: getOriginalMediaUrl(avatarMediaUrl),
                      title: `${profile.nickname}'s Profile Picture`,
                    });
                  }
                }}
                className="w-24 h-24 ring-4 ring-white rounded-full bg-white shadow-lg shrink-0 aspect-square active:scale-95 transition-transform flex items-center justify-center relative"
                title="Click to view full picture"
              >
                <Avatar
                  src={profile.avatar}
                  nickname={profile.nickname}
                  size="2xl"
                  uid={profile.uid}
                  userId={profile._id}
                  online={Boolean(profile.online || profile.isLive || profile.isInParty)}
                  frame={profile.equippedFrame || (profile as any).equipped?.avatar_frame}
                />
                <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity rounded-full pointer-events-none">
                  <ExpandIcon className="w-5 h-5 drop-shadow" />
                </div>
              </button>
            </div>

            {/* Guardian Frame Widget next to Profile Picture (Default Silver / Gold / Diamond) */}
            <div className="-ml-4 mb-0.5 z-30">
              <GuardianFrameWidget
                tier={guardianData?.primaryGuardian?.tier || 'silver'}
                avatar={guardianData?.primaryGuardian?.guardianUser?.avatar}
                nickname={guardianData?.primaryGuardian?.guardianUser?.nickname}
                size="md"
                showEmptySeatWhenNone={!guardianData?.primaryGuardian}
                onClick={() => setShowGuardianSheet(true)}
              />
            </div>
          </div>

          {/* Quick Actions (when viewing another user) */}
          {!isSelf && (
            <div className="flex items-center gap-1.5 pt-12 flex-wrap justify-end">
              {/* Call Rate Badge */}
              <div className="h-9 px-3 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-600 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-2xs">
                <DiamondIcon className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span>{(profile.callPricePerMinute ?? 1000).toLocaleString()} Diamonds / min</span>
              </div>

              <button
                onClick={() => startProfileCall('audio')}
                className="h-9 px-3 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold inline-flex items-center gap-1.5 active:bg-emerald-100 transition-all shadow-2xs border border-emerald-200/60 active:scale-95"
                title={`Audio Call (${(profile.callPricePerMinute ?? 1000).toLocaleString()} Diamonds/min)`}
              >
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                <span>Call</span>
              </button>

              <button
                onClick={() => startProfileCall('video')}
                className="h-9 px-3 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 active:bg-indigo-100 transition-all shadow-2xs border border-indigo-200/60 active:scale-95"
                title={`Video Call (${(profile.callPricePerMinute ?? 1000).toLocaleString()} Diamonds/min)`}
              >
                <VideoCamera className="w-3.5 h-3.5 text-indigo-600" />
                <span>Video</span>
              </button>

              <button
                onClick={handleMessage}
                className="h-9 px-3.5 rounded-full bg-gray-100 text-ink text-xs font-bold inline-flex items-center gap-1.5 active:bg-gray-200 transition-all active:scale-95"
                title="Send Message"
              >
                <MessageCircle className="w-3.5 h-3.5 text-gray-700" />
                <span>Chat</span>
              </button>

              <FollowButton
                targetUserId={profile._id}
                initialFollowing={Boolean(profile.isFollowing)}
                size="md"
              />
            </div>
          )}

          {/* Quick Actions (when viewing own profile) */}
          {isSelf && (
            <div className="flex items-center gap-1.5 pt-12 flex-wrap justify-end">
              <button
                onClick={() => navigate('/call-price')}
                className="h-9 px-3.5 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-700 text-xs font-black inline-flex items-center gap-1.5 active:scale-95 transition-all shadow-2xs"
                title="Configure your 1:1 call per-minute rate"
              >
                <DiamondIcon className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span>Rate: {((user as any)?.callPricePerMinute ?? profile.callPricePerMinute ?? 1000).toLocaleString()} Diamonds / min</span>
                <span className="text-[10px] text-cyan-600 underline font-bold ml-0.5">Edit</span>
              </button>
            </div>
          )}
        </div>

        {/* User Details & Nameplate */}
        <div className="mt-3">
          {/* Row 1: Nickname + Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-black text-ink text-xl tracking-tight uppercase leading-snug">
              {profile.nickname}
            </h1>

            {profile.verification?.verified && (
              <VerifiedBadge className="w-4 h-4 inline-block text-sky-500" />
            )}

            {profile.hostBadge && profile.hostBadge !== 'none' && (
              <HostBadge badge={profile.hostBadge} size="sm" />
            )}

            {((profile as any).sellerType === 'diamond_seller' || (profile as any).isDiamondSeller || (profile as any).diamondSellerBadge || profile.role === 'diamond_seller') && (
              <SellerBadge sellerType="diamond_seller" showLabel={true} />
            )}

            {profile.equippedBadge && (
              <EquippedBadge
                badge={profile.equippedBadge}
                size="sm"
                animated={true}
              />
            )}

            {profile.noble && (
              <NobleBadge tier={profile.noble as any} className="h-4" />
            )}
          </div>

          {/* Messenger-style Active Status */}
          {!isSelf && (
            <div className="mt-1 flex items-center gap-1.5">
              {Boolean(profile.online || profile.isLive || profile.isInParty) ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="text-xs font-semibold text-emerald-600">Active now</span>
                </>
              ) : (
                <span className="text-xs font-medium text-ink-muted">
                  {formatActiveStatus(false, (profile as any).lastActiveAt)}
                </span>
              )}
            </div>
          )}

          {/* Role tags */}
          <div className="mt-1.5">
            <RoleTags user={profile as any} size="sm" />
          </div>

          {/* Row 2: Live Level + Wealth Level + ID */}
          <div className="flex items-center gap-2 mt-2.5 flex-wrap">
            <LiveLevelPill
              level={liveInfo.level}
              onClick={() => {
                setLevelSheetTab('live');
                setShowLevelSheet(true);
              }}
            />

            <WealthLevelPill
              level={wealthInfo.level}
              onClick={() => {
                setLevelSheetTab('wealth');
                setShowLevelSheet(true);
              }}
            />

            {/* ID Badge with 1-click Copy */}
            <button
              onClick={copyUid}
              className="h-6 px-2.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 text-[11px] font-mono font-bold flex items-center gap-1 active:scale-95 transition-transform"
              title="Click to copy ID"
            >
              <span>ID: {profile.uid}</span>
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-gray-400" />}
            </button>

            {/* 1:1 Call Rate Pill */}
            <div
              onClick={() => isSelf && navigate('/call-price')}
              className={`h-6 px-2.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 text-[11px] font-bold flex items-center gap-1 shadow-2xs ${
                isSelf ? 'cursor-pointer hover:bg-amber-500/20 active:scale-95 transition-transform' : ''
              }`}
              title="1:1 Call Rate (Diamonds per minute)"
            >
              <DiamondIcon className="w-3.5 h-3.5 text-cyan-500" />
              <span>{((isSelf ? (user as any)?.callPricePerMinute : profile.callPricePerMinute) ?? 1000).toLocaleString()} Diamonds/min</span>
            </div>

            {/* Mutual Follow / Friend Tag */}
            {profile.isFriend && (
              <span className="h-6 px-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center shadow-xs">
                Mutual Friends
              </span>
            )}
            {!profile.isFriend && profile.isFollowedBy && (
              <span className="h-6 px-2 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200/60 flex items-center">
                Follows You
              </span>
            )}
          </div>

          {/* Row 3: Gender, Age & Location Chips */}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            {profile.gender && profile.gender !== 'unspecified' && (
              <span
                className={`h-6 px-2 rounded-full text-xs font-bold flex items-center gap-1 shadow-2xs ${
                  profile.gender === 'male'
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : profile.gender === 'female'
                    ? 'bg-pink-50 text-pink-700 border border-pink-200'
                    : 'bg-purple-50 text-purple-700 border border-purple-200'
                }`}
              >
                {profile.gender === 'male' ? (
                  <MaleIcon className="w-3 h-3" />
                ) : profile.gender === 'female' ? (
                  <FemaleIcon className="w-3 h-3" />
                ) : (
                  <UserIcon className="w-3 h-3" />
                )}
                <span>{profile.age ? `${profile.age}` : profile.gender}</span>
              </span>
            )}

            {typeof profile.age === 'number' && !profile.gender && (
              <span className="h-6 px-2.5 rounded-full bg-gray-100 text-gray-700 text-xs font-semibold flex items-center gap-1">
                <Cake className="w-3 h-3 text-amber-500" />
                <span>{profile.age} yrs</span>
              </span>
            )}

            {(profile.countryCode || profile.country || profile.countryFlag) && (
              <span className="h-6 px-2.5 rounded-full bg-gray-100 text-gray-700 text-xs font-semibold flex items-center gap-1.5">
                {profile.countryCode || profile.country ? (
                  <CountryFlag code={profile.countryCode || profile.country} size="sm" />
                ) : (
                  <span>{profile.countryFlag}</span>
                )}
                <span>{profile.countryName || countryName(profile.countryCode || profile.country)}</span>
              </span>
            )}
          </div>

          {/* Bio text */}
          {profile.bio && (
            <div className="mt-3.5 p-3 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-700 leading-relaxed">
              <p className="italic">"{profile.bio}"</p>
            </div>
          )}

          {/* Tags */}
          {profile.tags && profile.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {profile.tags.map((tag) => (
                <span
                  key={tag}
                  className="h-6 px-2.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-semibold inline-flex items-center border border-indigo-100"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Interactive Stats Row ──────────────────────────────────── */}
      <div className="bg-white mx-3 mt-3 rounded-3xl py-3 px-2 shadow-2xs border border-gray-100">
        <ProfileStatsRow
          userId={profile._id}
          stats={profile}
          showVisitors={isSelf}
        />
      </div>

      {/* ── Fans Contribution Ranking Banner ────────────────────── */}
      <div className="mx-3 mt-3">
        <FansContributionBanner userId={profile._id} />
      </div>

      {/* ── Level & Privileges Showcase Card ───────────────────────── */}
      <div className="bg-white mx-3 mt-3 rounded-3xl p-4 shadow-2xs border border-gray-100 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-extrabold text-ink text-sm flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>Levels & Badges</span>
          </h2>
          <button
            onClick={() => {
              setLevelSheetTab('wealth');
              setShowLevelSheet(true);
            }}
            className="text-xs font-bold text-accent-600 hover:underline"
          >
            View Details
          </button>
        </div>

        {/* Wealth Level Ladder */}
        <div
          onClick={() => {
            setLevelSheetTab('wealth');
            setShowLevelSheet(true);
          }}
          className="p-3 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-amber-500/10 border border-amber-300/40 cursor-pointer active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-black text-amber-900 flex items-center gap-1.5">
              <DiamondIcon className="w-4 h-4 text-cyan-500" />
              <span>Wealth Level</span>
            </span>
            <span className="text-xs font-black text-amber-600">Lv.{wealthInfo.level}</span>
          </div>

          <div className="h-2 rounded-full bg-amber-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(5, wealthInfo.progress))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] text-amber-800/80 mt-1 font-semibold">
            <span>Exp: {wealthInfo.currentPoints.toLocaleString()}</span>
            <span>Next: {wealthInfo.tierNext === Infinity ? 'MAX' : wealthInfo.tierNext.toLocaleString()}</span>
          </div>
        </div>

        {/* Live Level Ladder */}
        <div
          onClick={() => {
            setLevelSheetTab('live');
            setShowLevelSheet(true);
          }}
          className="p-3 rounded-2xl bg-gradient-to-r from-sky-500/10 via-blue-500/5 to-indigo-500/10 border border-sky-300/40 cursor-pointer active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-black text-sky-900 flex items-center gap-1.5">
              <BroadcastIcon className="w-4 h-4 text-sky-600" />
              <span>Live Level (Gifts Received)</span>
            </span>
            <span className="text-xs font-black text-sky-600">Lv.{liveInfo.level}</span>
          </div>

          <div className="h-2 rounded-full bg-sky-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-600 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(5, liveInfo.progress))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] text-sky-800/80 mt-1 font-semibold">
            <span>Gift Exp: {liveInfo.currentPoints.toLocaleString()}</span>
            <span>Next: {liveInfo.tierNext === Infinity ? 'MAX' : liveInfo.tierNext.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* ── Interactive Lightbox Photo Viewer Modal ───────────────── */}
      {previewImage && (
        <ImageLightboxModal
          isOpen={Boolean(previewImage)}
          imageUrl={previewImage.url}
          title={previewImage.title}
          subtitle={`ID: ${profile.uid}`}
          avatar={profile.avatar}
          nickname={profile.nickname}
          onClose={() => setPreviewImage(null)}
          onEdit={isSelf ? () => navigate('/settings') : undefined}
        />
      )}

      {/* Level Detail Sheet Drawer */}
      <LevelDetailSheet
        isOpen={showLevelSheet}
        onClose={() => setShowLevelSheet(false)}
        defaultTab={levelSheetTab}
        userWealthExp={Math.max(0, profile.wealthExp || 0)}
        userLiveExp={Math.max(0, profile.liveExp || 0)}
        userWealthLevel={wealthInfo.level}
        userLiveLevel={liveInfo.level}
      />

      {/* Report Modal */}
      {showReport && (
        <ReportModal
          targetType="user"
          targetId={profile._id}
          onClose={() => setShowReport(false)}
        />
      )}

      {/* Insufficient Coins Modal */}
      <InsufficientCoinsModal
        visible={insufficientCoins.visible}
        reason={insufficientCoins.reason}
        coinsPerMinute={insufficientCoins.coinsPerMinute}
        balance={insufficientCoins.balance}
        minBalance={insufficientCoins.minBalance}
        onClose={() => setInsufficientCoins({ visible: false })}
      />

      {/* Guardian Half-Window Seat Sheet */}
      <GuardianSeatSheet
        isOpen={showGuardianSheet}
        onClose={() => setShowGuardianSheet(false)}
        targetUser={{
          _id: profile._id,
          uid: profile.uid,
          nickname: profile.nickname,
          avatar: profile.avatar,
        }}
        guardianData={guardianData}
        isSelf={isSelf}
      />

      {/* Active Call Screen */}
      {activeCall && (
        <CallScreen
          outgoing={{
            callId: activeCall.callId,
            channel: activeCall.channel,
            type: activeCall.type,
            token: activeCall.token,
            isFreeMinuteApplied: activeCall.isFreeMinuteApplied,
            callee: {
              nickname: profile.nickname,
              avatar: profile.avatar,
              online: Boolean(activeCall.recipientOnline ?? profile.online),
            },
          }}
          isFreeMinuteApplied={activeCall.isFreeMinuteApplied}
          accepted={callAccepted}
          coinsPerMinute={activeCall.coinsPerMinute}
          isAudience={true}
          onClose={() => {
            setActiveCall(null);
            setCallAccepted(false);
          }}
        />
      )}
    </div>
  );
};
