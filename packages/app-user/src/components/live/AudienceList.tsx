import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiXBold as X,
  PiUsersFill as Users,
  PiPhonePlusFill as PhonePlus,
  PiCheckBold as Check,
  PiMagnifyingGlassBold as Search,
  PiUserPlusFill as FriendIcon,
} from 'react-icons/pi';
import { Avatar } from '../user';
import { streamsApi, usersApi } from '../../api';

export interface Viewer {
  userId: string;
  nickname: string;
  avatar?: string;
  level?: number;
  wealthLevel?: number;
  liveLevel?: number;
  diamonds?: number;
  coins?: number;
  isVip?: boolean;
  noble?: { type: string; expiry: string | Date };
}

interface AudienceListProps {
  open: boolean;
  streamId?: string;
  viewers: Viewer[];
  isHost?: boolean;
  currentUserId?: string;
  initialTab?: 'viewers' | 'friends';
  speakers?: { userId: string }[];
  onInviteSpeaker?: (userId: string) => void;
  onClose: () => void;
  onViewerClick?: (viewer: Viewer) => void;
}

export const AudienceList = ({
  open,
  streamId,
  viewers: initialViewers,
  isHost = false,
  currentUserId,
  initialTab = 'viewers',
  speakers = [],
  onInviteSpeaker,
  onClose,
  onViewerClick,
}: AudienceListProps) => {
  const [apiViewers, setApiViewers] = useState<Viewer[]>([]);
  const [friends, setFriends] = useState<(Viewer & { online?: boolean })[]>([]);
  const [activeTab, setActiveTab] = useState<'viewers' | 'friends'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [loadingFriends, setLoadingFriends] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(isHost && onInviteSpeaker ? initialTab : 'viewers');
      setSearchQuery('');
    }
  }, [open, initialTab, isHost, onInviteSpeaker]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // When audience modal opens, fetch the full active viewer list with complete levels from DB
  useEffect(() => {
    if (open && streamId) {
      setLoading(true);
      streamsApi.getViewers(streamId)
        .then(({ data }) => {
          if (data?.success && Array.isArray(data.data)) {
            setApiViewers(data.data);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [open, streamId]);

  // For hosts with invite capability, also load friends so host can invite friends + viewers to call
  useEffect(() => {
    if (open && isHost && onInviteSpeaker) {
      setLoadingFriends(true);
      usersApi.getFriends('me', 1)
        .then(({ data }) => {
          const raw = (data as any)?.data ?? data ?? [];
          const list = Array.isArray(raw) ? raw : [];
          const mapped: (Viewer & { online?: boolean })[] = list
            .map((u: any) => ({
              userId: String(u._id || u.userId || u.id || ''),
              nickname: u.nickname || u.name || 'Friend',
              avatar: u.avatar,
              level: u.level || 1,
              online: Boolean(u.online),
            }))
            .filter((u: Viewer & { online?: boolean }) => Boolean(u.userId) && (!currentUserId || u.userId !== String(currentUserId)));
          setFriends(mapped);
        })
        .catch(() => {})
        .finally(() => setLoadingFriends(false));
    }
  }, [open, isHost, onInviteSpeaker, currentUserId]);

  const handleInviteClick = (userId: string) => {
    if (!onInviteSpeaker || !userId) return;
    onInviteSpeaker(userId);
    setInvitedIds((prev) => ({ ...prev, [userId]: true }));
    setTimeout(() => {
      setInvitedIds((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    }, 15000);
  };

  // Merge initial (socket/chat) viewers with API viewers, prioritising richer level data
  const mergedViewers = (() => {
    const map = new Map<string, Viewer>();
    // First seed with props
    for (const v of initialViewers) {
      if (v.userId) map.set(v.userId, v);
    }
    // Overlay with API viewers
    for (const v of apiViewers) {
      if (v.userId) {
        const existing = map.get(v.userId);
        map.set(v.userId, {
          ...existing,
          ...v,
          diamonds: v.diamonds !== undefined ? v.diamonds : existing?.diamonds,
          coins: v.coins !== undefined ? v.coins : existing?.coins,
          level: v.level || existing?.level || 1,
          wealthLevel: v.wealthLevel || existing?.wealthLevel || v.level || 1,
          liveLevel: v.liveLevel || existing?.liveLevel || v.level || 1,
          isVip: Boolean(v.isVip || existing?.isVip || (v.diamonds && v.diamonds > 0) || (existing?.diamonds && existing.diamonds > 0)),
        });
      }
    }
    return [...map.values()];
  })();

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const displayViewers = mergedViewers.filter(
    (v) =>
      (!currentUserId || !isHost || String(v.userId) !== String(currentUserId)) &&
      (!normalizedQuery || (v.nickname || '').toLowerCase().includes(normalizedQuery))
  );
  const displayFriends = friends.filter(
    (f) => !normalizedQuery || (f.nickname || '').toLowerCase().includes(normalizedQuery)
  );
  const showInviteTabs = Boolean(isHost && onInviteSpeaker);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={showInviteTabs ? 'Invite to Call' : 'Viewers'}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#181528] text-white border-t sm:border border-white/10 shadow-2xl p-4 pb-8 max-h-[75dvh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-3">
              <h3 className="font-bold text-lg flex items-center gap-2 text-white">
                {showInviteTabs ? (
                  <PhonePlus className="w-5 h-5 text-pink-400" />
                ) : (
                  <Users className="w-5 h-5 text-pink-400" />
                )}
                <span>{showInviteTabs ? 'Invite to Call' : 'Audience'}</span>
                <span className="text-xs text-white/60 font-semibold px-2 py-0.5 rounded-full bg-white/10">
                  {activeTab === 'friends' ? displayFriends.length : displayViewers.length}
                </span>
              </h3>
              <button
                onClick={onClose}
                aria-label="Close viewers"
                className="p-1.5 hover:bg-white/10 rounded-full transition-colors text-white/70 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Host Tabs: Viewers | Friends + Search */}
            {showInviteTabs && (
              <div className="space-y-2.5 mb-3">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setActiveTab('viewers')}
                    className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      activeTab === 'viewers'
                        ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-md'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Viewers ({displayViewers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('friends')}
                    className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      activeTab === 'friends'
                        ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-md'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    <FriendIcon className="w-3.5 h-3.5" />
                    Friends ({displayFriends.length})
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={activeTab === 'friends' ? 'Search friends to invite...' : 'Search viewers to invite...'}
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-white/40 focus:outline-none focus:border-pink-500/60"
                  />
                </div>
              </div>
            )}

            {/* Viewer or Friends list */}
            <div className="flex-1 overflow-y-auto no-scrollbar space-y-2">
              {activeTab === 'viewers' ? (
                <>
                  <AnimatePresence>
                    {displayViewers.map((v, index) => {
                      const isOnCall = speakers.some((s) => String(s.userId) === String(v.userId));
                      const isInvited = Boolean(v.userId && invitedIds[String(v.userId)]);
                      const isSelf = Boolean(currentUserId && v.userId && String(v.userId) === String(currentUserId));
                      return (
                        <motion.div
                          key={v.userId || index}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          onClick={() => onViewerClick?.(v)}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 transition-colors cursor-pointer"
                        >
                          {/* Left: Avatar + Nickname */}
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative">
                              <Avatar
                                src={v.avatar}
                                nickname={v.nickname}
                                size="sm"
                                className="!w-10 !h-10 text-xs rounded-full border border-white/20"
                              />
                            </div>
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="text-sm font-bold truncate text-white">
                                {v.nickname || 'Viewer'}
                              </span>
                              <span className="text-[10px] text-white/40">
                                {isOnCall ? 'Live on call' : index === 0 ? 'Top viewer' : `Viewer #${index + 1}`}
                              </span>
                            </div>
                          </div>

                          {/* Right: Invite / On Call button for Host */}
                          {isHost && onInviteSpeaker && v.userId && !isSelf && (
                            isOnCall ? (
                              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold shrink-0">
                                On Call
                              </span>
                            ) : isInvited ? (
                              <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white/80 text-[11px] font-bold flex items-center gap-1 shrink-0">
                                <Check className="w-3 h-3 text-emerald-400" />
                                Invited
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleInviteClick(String(v.userId));
                                }}
                                className="px-3 py-1.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-md active:scale-95 transition-all"
                              >
                                <PhonePlus className="w-3.5 h-3.5" />
                                Invite
                              </button>
                            )
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {displayViewers.length === 0 && !loading && (
                    <div className="text-center text-white/40 text-sm py-12 flex flex-col items-center gap-2">
                      <Users className="w-8 h-8 opacity-40 text-pink-400" />
                      <p>No viewers yet — waiting for audience to join!</p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <AnimatePresence>
                    {displayFriends.map((f) => {
                      const isOnCall = speakers.some((s) => String(s.userId) === String(f.userId));
                      const isInvited = Boolean(invitedIds[String(f.userId)]);
                      return (
                        <motion.div
                          key={f.userId}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative">
                              <Avatar
                                src={f.avatar}
                                nickname={f.nickname}
                                size="sm"
                                className="!w-10 !h-10 text-xs rounded-full border border-white/20"
                              />
                              {f.online && (
                                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#181528]" />
                              )}
                            </div>
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="text-sm font-bold truncate text-white">{f.nickname}</span>
                              <span className="text-[10px] text-white/45">
                                {isOnCall ? 'Live on call' : f.online ? 'Online friend' : 'Friend'}
                              </span>
                            </div>
                          </div>

                          {isOnCall ? (
                            <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold shrink-0">
                              On Call
                            </span>
                          ) : isInvited ? (
                            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white/80 text-[11px] font-bold flex items-center gap-1 shrink-0">
                              <Check className="w-3 h-3 text-emerald-400" />
                              Invited
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleInviteClick(String(f.userId))}
                              className="px-3 py-1.5 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 shadow-md active:scale-95 transition-all"
                            >
                              <PhonePlus className="w-3.5 h-3.5" />
                              Invite
                            </button>
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {loadingFriends && (
                    <div className="text-center text-white/50 text-xs py-10">Loading friends...</div>
                  )}

                  {displayFriends.length === 0 && !loadingFriends && (
                    <div className="text-center text-white/40 text-sm py-12 flex flex-col items-center gap-2">
                      <FriendIcon className="w-8 h-8 opacity-40 text-pink-400" />
                      <p>No friends found to invite.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
