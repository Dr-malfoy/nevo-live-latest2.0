import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  PiCheckBold as CheckIcon,
  PiMagnifyingGlassBold as SearchIcon,
  PiMicrophoneFill as MicIcon,
  PiPaperPlaneTiltFill as SendIcon,
  PiUsersFill as UsersIcon,
  PiXBold as CloseIcon,
} from 'react-icons/pi';
import { chatApi, usersApi } from '../../api';
import { getMediaUrl } from '../../lib/media';
import { useUIStore } from '../../stores';
import type { ViewerItem, SpeakerItem } from './types';

interface FriendContact {
  _id: string;
  uid?: string;
  nickname: string;
  avatar?: string;
}

export interface CoSpeakerInviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  streamId: string;
  streamTitle: string;
  hostId: string;
  hostName: string;
  coverImage?: string;
  viewers: ViewerItem[];
  speakers: SpeakerItem[];
  onInviteAudience: (userId: string) => void;
}

export const CoSpeakerInviteModal: React.FC<CoSpeakerInviteModalProps> = ({
  isOpen,
  onClose,
  streamId,
  streamTitle,
  hostId,
  hostName,
  coverImage,
  viewers,
  speakers,
  onInviteAudience,
}) => {
  const showToast = useUIStore((s) => s.showToast);
  const [activeTab, setActiveTab] = useState<'audience' | 'friends'>('audience');
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<FriendContact[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [invitedAudience, setInvitedAudience] = useState<Record<string, boolean>>({});
  const [invitedFriends, setInvitedFriends] = useState<Record<string, boolean>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setInvitedAudience({});
    setInvitedFriends({});
    setLoadingFriends(true);

    Promise.all([
      usersApi.getFriends(undefined, 1).then(({ data }) => (data.success ? data.data || [] : [])),
      chatApi.getChats({ limit: 30 }).then(({ data }) => (data.success ? data.data || [] : [])),
    ])
      .then(([friendsList, chats]) => {
        const merged = new Map<string, FriendContact>();
        [...friendsList, ...chats.map((c: any) => c.other)].forEach((u: any) => {
          if (u?._id && !u.isOfficial && String(u._id) !== String(hostId)) {
            merged.set(String(u._id), u);
          }
        });
        setFriends(Array.from(merged.values()));
      })
      .catch(() => setFriends([]))
      .finally(() => setLoadingFriends(false));
  }, [isOpen, hostId]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'friends') return;
    const val = query.trim();
    if (!val) return;
    const timer = setTimeout(() => {
      usersApi
        .searchUsers(val)
        .then(({ data }) => {
          if (data.success && Array.isArray(data.data)) {
            setFriends((prev) => {
              const merged = new Map(prev.map((u) => [String(u._id), u]));
              data.data.forEach((u: FriendContact) => {
                if (u?._id && String(u._id) !== String(hostId)) {
                  merged.set(String(u._id), u);
                }
              });
              return Array.from(merged.values());
            });
          }
        })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [query, activeTab, isOpen, hostId]);

  const speakerIds = useMemo(
    () => new Set(speakers.map((s) => String(s.userId))),
    [speakers]
  );

  const eligibleAudience = useMemo(() => {
    const q = query.trim().toLowerCase();
    return viewers.filter((v) => {
      const vid = String(v.userId || '');
      if (!vid || vid === String(hostId) || speakerIds.has(vid)) return false;
      if (!q) return true;
      return `${v.nickname || ''} ${vid}`.toLowerCase().includes(q);
    });
  }, [viewers, hostId, speakerIds, query]);

  const filteredFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter((f) =>
      `${f.nickname || ''} ${f.uid || ''} ${f._id}`.toLowerCase().includes(q)
    );
  }, [friends, query]);

  const handleInviteViewer = (viewer: ViewerItem) => {
    const vid = String(viewer.userId);
    if (invitedAudience[vid]) return;
    onInviteAudience(vid);
    setInvitedAudience((prev) => ({ ...prev, [vid]: true }));
    showToast(`Mic invitation sent to ${viewer.nickname}`, 'success');
  };

  const handleInviteFriend = async (friend: FriendContact) => {
    if (sendingId || invitedFriends[friend._id]) return;
    setSendingId(friend._id);
    try {
      const { data: chatRes } = await chatApi.getOrCreateChat(friend._id);
      const chatId = chatRes.data?._id || chatRes.data?.id;
      if (!chatId) throw new Error('Chat unavailable');

      await chatApi.sendMessage(
        chatId,
        `${hostName} invited you to join the live call: ${streamTitle}`,
        {
          kind: 'live_mic_invite',
          roomInvite: {
            roomType: 'live',
            roomId: streamId,
            title: streamTitle,
            coverImage,
            hostName,
            joinUrl: `/live/${streamId}?autoJoinMic=true`,
          },
        }
      );

      setInvitedFriends((prev) => ({ ...prev, [friend._id]: true }));
      showToast(`Co-speaker invite sent to ${friend.nickname}`, 'success');
    } catch {
      showToast('Failed to send invitation', 'error');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: '100%', opacity: 0.5 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#161326] border border-white/10 text-white shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-pink-500/20 border border-pink-400/30 flex items-center justify-center">
                  <MicIcon className="w-4 h-4 text-pink-400" />
                </div>
                <div>
                  <h3 className="text-sm font-black leading-tight">Invite Co-Speaker</h3>
                  <p className="text-[11px] text-white/50">
                    Invite viewers or friends to join on mic
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Dual Tabs */}
            <div className="px-4 pt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('audience')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === 'audience'
                    ? 'bg-gradient-to-r from-pink-500 to-fuchsia-600 text-white shadow-md'
                    : 'bg-white/5 text-white/65 hover:bg-white/10'
                }`}
              >
                <UsersIcon className="w-3.5 h-3.5" />
                Live Audience ({eligibleAudience.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('friends')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === 'friends'
                    ? 'bg-gradient-to-r from-pink-500 to-fuchsia-600 text-white shadow-md'
                    : 'bg-white/5 text-white/65 hover:bg-white/10'
                }`}
              >
                <SendIcon className="w-3.5 h-3.5" />
                Friends
              </button>
            </div>

            {/* Search Bar */}
            <div className="px-4 py-2.5">
              <div className="flex items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2">
                <SearchIcon className="w-4 h-4 text-white/40 shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by username or User ID..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-white/40 outline-none"
                />
              </div>
            </div>

            {/* List */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-5 space-y-2">
              {activeTab === 'audience' ? (
                eligibleAudience.length === 0 ? (
                  <div className="py-10 text-center text-xs text-white/50">
                    No eligible viewers in the room right now
                  </div>
                ) : (
                  eligibleAudience.map((viewer) => {
                    const isSent = Boolean(invitedAudience[String(viewer.userId)]);
                    return (
                      <div
                        key={viewer.userId}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {viewer.avatar ? (
                            <img
                              src={getMediaUrl(viewer.avatar)}
                              alt={viewer.nickname}
                              className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/15"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-pink-500/25 flex items-center justify-center text-sm font-bold shrink-0">
                              {viewer.nickname?.charAt(0) || 'V'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{viewer.nickname}</p>
                            <p className="text-[10px] text-white/45">
                              Lv.{viewer.level || 1} · Watching live
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isSent}
                          onClick={() => handleInviteViewer(viewer)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 transition ${
                            isSent
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-pink-500 hover:bg-pink-600 text-white active:scale-95'
                          }`}
                        >
                          {isSent ? (
                            <>
                              <CheckIcon className="w-3.5 h-3.5" /> Invited
                            </>
                          ) : (
                            'Invite'
                          )}
                        </button>
                      </div>
                    );
                  })
                )
              ) : loadingFriends && filteredFriends.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/50">Loading friends...</div>
              ) : filteredFriends.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/50">No friends found</div>
              ) : (
                filteredFriends.map((friend) => {
                  const isSent = Boolean(invitedFriends[friend._id]);
                  const isBusy = sendingId === friend._id;
                  return (
                    <div
                      key={friend._id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {friend.avatar ? (
                          <img
                            src={getMediaUrl(friend.avatar)}
                            alt={friend.nickname}
                            className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/15"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-fuchsia-500/25 flex items-center justify-center text-sm font-bold shrink-0">
                            {friend.nickname?.charAt(0) || 'F'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{friend.nickname}</p>
                          <p className="text-[10px] text-white/45">
                            {friend.uid ? `ID: ${friend.uid}` : 'Messenger Contact'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSent || isBusy}
                        onClick={() => handleInviteFriend(friend)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 transition ${
                          isSent
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-gradient-to-r from-pink-500 to-fuchsia-600 hover:opacity-95 text-white active:scale-95'
                        }`}
                      >
                        {isSent ? (
                          <>
                            <CheckIcon className="w-3.5 h-3.5" /> Sent
                          </>
                        ) : isBusy ? (
                          'Sending...'
                        ) : (
                          'Invite'
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
