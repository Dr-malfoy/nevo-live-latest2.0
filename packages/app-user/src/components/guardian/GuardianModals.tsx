import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  PiXBold as CloseIcon,
  PiMagnifyingGlassBold as SearchIcon,
  PiCheckCircleFill as CheckCircleIcon,
  PiWarningCircleFill as WarningIcon,
  PiSparkleFill as SparkleIcon,
  PiClockFill as ClockIcon,
  PiShieldCheckFill as ShieldIcon,
  PiArrowClockwiseBold as RenewIcon,
} from 'react-icons/pi';
import { guardianApi, type GuardianRecord, type GuardianUserSummary } from '../../api/guardian.api';
import { usersApi } from '../../api';
import { useAuthStore } from '../../stores';
import {
  GUARDIAN_THEMES,
  getGuardianGifSrc,
  type GuardianDurationMonths,
  type GuardianPrivilege,
  type GuardianTierKey,
} from '../../lib/guardianConfig';
import { Avatar } from '../user/Avatar';
import { DiamondIcon } from '../ui/CurrencyIcon';
import { GuardianPrivilegeIcon } from './GuardianPrivilegeIcon';
import { GuardianFrameWidget } from './GuardianFrameWidget';

/* ── 1. White-Theme Following / Followers User Picker Modal ────────────────── */
export const GuardianUserPickerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  selectedUserId?: string;
  onSelect: (user: GuardianUserSummary) => void;
}> = ({ isOpen, onClose, selectedUserId, onSelect }) => {
  const currentUserId = useAuthStore((s) => s.user?._id);
  const [activeTab, setActiveTab] = useState<'following' | 'followers'>('following');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [followingUsers, setFollowingUsers] = useState<GuardianUserSummary[]>([]);
  const [followerUsers, setFollowerUsers] = useState<GuardianUserSummary[]>([]);
  const [searchResults, setSearchResults] = useState<GuardianUserSummary[]>([]);
  const [loading, setLoading] = useState(false);

  // Load Following & Followers lists when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      usersApi.getFollowing('me', 1).catch(() => null),
      usersApi.getFollowers('me', 1).catch(() => null),
    ])
      .then(([followingRes, followersRes]) => {
        if (cancelled) return;
        const mapList = (res: any): GuardianUserSummary[] => {
          const arr = res?.data?.data || [];
          return arr
            .filter((u: any) => u && u._id && String(u._id) !== String(currentUserId))
            .map((u: any) => ({
              _id: u._id,
              uid: u.uid,
              nickname: u.nickname,
              avatar: u.avatar,
              online: u.online,
              isLive: u.isLive,
              isInParty: u.isInParty,
            }));
        };
        setFollowingUsers(mapList(followingRes));
        setFollowerUsers(mapList(followersRes));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentUserId]);

  // Global search when search input has text
  useEffect(() => {
    if (!isOpen || !searchOpen) return;
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      guardianApi
        .getPickerUsers(q)
        .then(({ data }) => {
          if (!cancelled && data.success) {
            setSearchResults(data.data || []);
          }
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, searchOpen, query]);

  const displayedUsers =
    searchOpen && query.trim()
      ? searchResults
      : activeTab === 'following'
        ? followingUsers
        : followerUsers;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[140] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-white text-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[86vh] sm:h-[80vh]"
          >
            {/* Top Bar: Cancel | Choose a guardian target | Search Icon */}
            <div className="flex items-center justify-between px-4 h-14 border-b border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setQuery('');
                  onClose();
                }}
                className="text-sm font-medium text-slate-700 hover:text-slate-900 px-1 py-1"
              >
                Cancel
              </button>

              <h3 className="text-[15px] font-bold text-slate-900">
                Choose a guardian target
              </h3>

              <button
                type="button"
                onClick={() => {
                  setSearchOpen((prev) => {
                    if (prev) setQuery('');
                    return !prev;
                  });
                }}
                aria-label="Search users"
                className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-800 active:scale-95 transition-transform"
              >
                {searchOpen ? <CloseIcon className="w-5 h-5" /> : <SearchIcon className="w-5 h-5" />}
              </button>
            </div>

            {/* Expandable Search Input */}
            {searchOpen && (
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 shrink-0">
                <div className="relative">
                  <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search by nickname or User ID..."
                    className="w-full h-10 pl-10 pr-4 rounded-full bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>
            )}

            {/* 2-Part Tab Bar: Following | Followers */}
            {!(searchOpen && query.trim()) && (
              <div className="grid grid-cols-2 border-b border-slate-100 shrink-0">
                {(['following', 'followers'] as const).map((tabKey) => {
                  const isActive = activeTab === tabKey;
                  return (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setActiveTab(tabKey)}
                      className="pt-3 pb-2.5 flex flex-col items-center justify-center gap-1.5 relative"
                    >
                      <span
                        className={`text-sm transition-colors ${
                          isActive ? 'font-bold text-slate-900' : 'font-medium text-slate-400'
                        }`}
                      >
                        {tabKey === 'following' ? 'Following' : 'Followers'}
                      </span>
                      <span
                        className={`w-5 h-[3px] rounded-full transition-all ${
                          isActive ? 'bg-slate-900 opacity-100' : 'bg-transparent opacity-0'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Section Subheading */}
            <div className="px-4 pt-3.5 pb-1.5 shrink-0">
              <p className="text-[13px] font-semibold text-slate-800">
                {searchOpen && query.trim() ? 'Search results' : 'Choose a guardian target'}
              </p>
            </div>

            {/* User List */}
            <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-1.5 safe-bottom">
              {loading ? (
                <div className="py-14 text-center text-xs text-slate-400">Loading users...</div>
              ) : displayedUsers.length === 0 ? (
                <div className="py-14 text-center text-xs text-slate-400">
                  {searchOpen && query.trim()
                    ? 'No matching users found.'
                    : activeTab === 'following'
                      ? 'You are not following anyone yet.'
                      : 'No followers yet.'}
                </div>
              ) : (
                displayedUsers.map((u) => {
                  const isSelected = selectedUserId === u._id;
                  return (
                    <button
                      key={u._id}
                      type="button"
                      onClick={() => {
                        onSelect(u);
                        onClose();
                      }}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-2xl transition-colors text-left active:scale-[0.99] ${
                        isSelected
                          ? 'bg-slate-100 ring-1 ring-slate-300'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <Avatar src={u.avatar} nickname={u.nickname} size="md" online={u.online} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {u.nickname}
                          </span>
                          {u.isLive && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-black uppercase">
                              Live
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 font-mono">ID: {u.uid}</p>
                      </div>
                      {isSelected ? (
                        <CheckCircleIcon className="w-5 h-5 text-slate-900 shrink-0" />
                      ) : (
                        <span className="px-3.5 py-1.5 rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                          Select
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ── 2. My Guardian / Guard Me List Modal ─────────────────────────────────── */
export const GuardianRelationListModal: React.FC<{
  mode: 'my' | 'guard-me' | null;
  onClose: () => void;
  onRenew: (record: GuardianRecord) => void;
}> = ({ mode, onClose, onRenew }) => {
  const navigate = useNavigate();
  const [records, setRecords] = useState<GuardianRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!mode) return;
    let cancelled = false;
    setLoading(true);
    const req = mode === 'my' ? guardianApi.getMyGuardians() : guardianApi.getGuardMe();
    req
      .then(({ data }) => {
        if (!cancelled && data.success) setRecords(data.data || []);
      })
      .catch(() => {
        if (!cancelled) setRecords([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="w-full max-w-md bg-[#0E162B] text-white rounded-t-3xl sm:rounded-3xl border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h3 className="text-base font-extrabold">
                  {mode === 'my' ? 'My Guardian' : 'Guard Me'}
                </h3>
                <p className="text-[11px] text-white/55">
                  {mode === 'my'
                    ? 'Users you are protecting with Guardian status'
                    : 'Guardians currently protecting your profile'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/80"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 pb-safe">
              {loading ? (
                <div className="py-12 text-center text-xs text-white/55">Loading guardians...</div>
              ) : records.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <ShieldIcon className="w-10 h-10 text-white/25 mx-auto" />
                  <p className="text-sm font-bold text-white/75">
                    {mode === 'my'
                      ? 'You are not guarding anyone yet'
                      : 'No one is guarding you yet'}
                  </p>
                  <p className="text-xs text-white/45">
                    {mode === 'my'
                      ? 'Select a user and activate a Guardian tier to unlock privileges.'
                      : 'Share your profile so fans can become your Guardian.'}
                  </p>
                </div>
              ) : (
                records.map((rec) => {
                  const person = mode === 'my' ? rec.targetUser : rec.guardianUser;
                  const theme = GUARDIAN_THEMES[rec.tier];
                  const expiryDate = new Date(rec.expiresAt).toLocaleDateString();

                  return (
                    <div
                      key={rec._id}
                      className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3"
                    >
                      <GuardianFrameWidget
                        tier={rec.tier}
                        avatar={person?.avatar}
                        nickname={person?.nickname}
                        size="sm"
                        onClick={() => {
                          if (person?._id) {
                            onClose();
                            navigate(`/user/${person._id}`);
                          }
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-sm text-white truncate">
                            {person?.nickname || 'User'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase text-slate-950 bg-gradient-to-r ${theme.badgeGradient}`}
                          >
                            {theme.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-white/60">
                          <ClockIcon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span>
                            {rec.status === 'active'
                              ? `${rec.remainingDays}d left • Expires ${expiryDate}`
                              : `Expired ${expiryDate}`}
                          </span>
                        </div>
                      </div>

                      {mode === 'my' && rec.targetUser && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onRenew(rec);
                          }}
                          className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white flex items-center gap-1 shrink-0 active:scale-95 transition-transform"
                        >
                          <RenewIcon className="w-3.5 h-3.5" />
                          <span>Renew</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ── 3. Privilege Tooltip / Preview Modal ─────────────────────────────────── */
export const PrivilegePreviewModal: React.FC<{
  privilege: GuardianPrivilege | null;
  tier: GuardianTierKey;
  onClose: () => void;
}> = ({ privilege, tier, onClose }) => {
  const theme = GUARDIAN_THEMES[tier];
  const showEntryGif =
    privilege?.icon === 'entry' || privilege?.icon === 'vip_room';

  return (
    <AnimatePresence>
      {privilege && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[150] bg-black/70 backdrop-blur-sm flex items-center justify-center px-5"
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            className="w-full max-w-sm rounded-3xl p-5 text-white border border-white/15 shadow-2xl relative"
            style={{
              background: `linear-gradient(160deg, ${theme.bgTo} 0%, #090D1A 100%)`,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/75"
            >
              <CloseIcon className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center text-center pt-1">
              <GuardianPrivilegeIcon icon={privilege.icon} tier={tier} />
              <span
                className={`mt-3 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase text-slate-950 bg-gradient-to-r ${theme.badgeGradient}`}
              >
                {theme.name} Perk
              </span>
              <h4 className="text-lg font-extrabold mt-2">{privilege.title}</h4>
              <p className="text-xs text-white/65 mt-1">{privilege.shortDesc}</p>

              {showEntryGif && (
                <div className="mt-3 w-full rounded-2xl overflow-hidden border border-white/15 bg-black/40">
                  <img
                    src={getGuardianGifSrc(tier)}
                    alt={`${theme.name} effect preview`}
                    className="w-full h-32 object-cover"
                  />
                </div>
              )}

              <div className="mt-4 w-full rounded-2xl bg-white/8 border border-white/10 p-3.5 text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/55 mb-1">
                  In Live &amp; Party Rooms
                </p>
                <p className="text-xs text-white/90 leading-relaxed">{privilege.roomEffect}</p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full h-10 rounded-full bg-white/15 hover:bg-white/20 text-xs font-bold text-white"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ── 4. Purchase Confirmation Modal ───────────────────────────────────────── */
export const ConfirmGuardianModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
  targetUser: GuardianUserSummary | null;
  tier: GuardianTierKey;
  durationMonths: GuardianDurationMonths;
  totalDiamonds: number;
}> = ({
  isOpen,
  onClose,
  onConfirm,
  loading,
  targetUser,
  tier,
  durationMonths,
  totalDiamonds,
}) => {
  const theme = GUARDIAN_THEMES[tier];

  return (
    <AnimatePresence>
      {isOpen && targetUser && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => !loading && e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-sm flex items-center justify-center px-5"
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            className="w-full max-w-sm rounded-3xl p-5 text-white border border-white/15 shadow-2xl"
            style={{
              background: `linear-gradient(170deg, ${theme.bgTo} 0%, #0A1022 100%)`,
            }}
          >
            <h3 className="text-lg font-extrabold text-center">Confirm Guardian Activation</h3>
            <p className="text-xs text-white/60 text-center mt-1">
              Review your Guardian protection summary
            </p>

            <div className="mt-4 rounded-2xl bg-white/8 border border-white/12 p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/60">Target User</span>
                <div className="flex items-center gap-2">
                  <Avatar src={targetUser.avatar} nickname={targetUser.nickname} size="xs" />
                  <span className="font-bold text-xs">{targetUser.nickname}</span>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-white/60">Guardian Tier</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-black text-slate-950 bg-gradient-to-r ${theme.badgeGradient}`}
                >
                  {theme.name}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-white/60">Duration</span>
                <span className="font-bold text-xs">
                  {durationMonths} {durationMonths === 1 ? 'Month' : 'Months'}
                </span>
              </div>

              <div className="h-px bg-white/10" />

              <div className="flex items-center justify-between">
                <span className="text-xs text-white/75 font-semibold">Total Diamonds</span>
                <span className="font-black text-base flex items-center gap-1.5 text-cyan-300 tabular-nums">
                  <DiamondIcon className="w-4 h-4 text-cyan-400" />
                  {totalDiamonds.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mt-5">
              <button
                type="button"
                disabled={loading}
                onClick={onClose}
                className="h-11 rounded-full bg-white/10 hover:bg-white/15 font-bold text-xs text-white disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={onConfirm}
                className="h-11 rounded-full font-extrabold text-xs text-white shadow-lg active:scale-95 transition-transform disabled:opacity-60"
                style={{ background: theme.buttonGradient }}
              >
                {loading ? 'Activating...' : 'Confirm & Pay'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ── 5. Insufficient Diamonds Modal ───────────────────────────────────────── */
export const InsufficientDiamondsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  balance: number;
  needed: number;
}> = ({ isOpen, onClose, balance, needed }) => {
  const navigate = useNavigate();

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-sm flex items-center justify-center px-5"
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            className="w-full max-w-sm rounded-3xl p-5 bg-[#11182D] text-white border border-white/15 shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-full bg-rose-500/20 flex items-center justify-center text-rose-400">
                <WarningIcon className="w-6 h-6" />
              </span>
              <div>
                <h3 className="text-base font-extrabold">Insufficient Diamonds</h3>
                <p className="text-[11px] text-white/60">
                  Top up Diamonds to activate Guardian
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-2xl bg-white/8 border border-white/10 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-white/60">Your Balance</span>
                <span className="font-bold flex items-center gap-1 tabular-nums">
                  <DiamondIcon className="w-3.5 h-3.5 text-cyan-400" />
                  {balance.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/60">Required Diamonds</span>
                <span className="font-bold text-rose-300 flex items-center gap-1 tabular-nums">
                  <DiamondIcon className="w-3.5 h-3.5 text-cyan-400" />
                  {needed.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-white/10">
                <span className="text-white/75 font-semibold">Shortfall</span>
                <span className="font-black text-amber-300 tabular-nums">
                  {Math.max(0, needed - balance).toLocaleString()} Diamonds
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mt-5">
              <button
                type="button"
                onClick={onClose}
                className="h-11 rounded-full bg-white/10 font-bold text-xs text-white"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/top-up');
                }}
                className="h-11 rounded-full bg-gradient-to-r from-cyan-400 to-blue-600 font-extrabold text-xs text-white shadow-lg active:scale-95 transition-transform"
              >
                Top-Up Now
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ── 6. Celebratory Success Modal ─────────────────────────────────────────── */
export const GuardianSuccessModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  tier: GuardianTierKey;
  targetUser: GuardianUserSummary | null;
  expiresAt?: string;
}> = ({ isOpen, onClose, tier, targetUser, expiresAt }) => {
  const theme = GUARDIAN_THEMES[tier];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[160] bg-black/80 backdrop-blur-md flex items-center justify-center px-5"
        >
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.85, opacity: 0 }}
            className="w-full max-w-sm rounded-3xl p-5 text-white border border-white/20 shadow-2xl text-center relative overflow-hidden"
            style={{
              background: `linear-gradient(175deg, ${theme.bgTo} 0%, #090D1A 100%)`,
            }}
          >
            <div className="w-full rounded-2xl overflow-hidden border border-white/15 bg-black/40 mb-4">
              <img
                src={getGuardianGifSrc(tier)}
                alt={`${theme.name} unlocked`}
                className="w-full h-36 object-cover"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-black text-amber-200">
              <SparkleIcon className="w-3.5 h-3.5 text-amber-300" />
              <span>Guardian Activated!</span>
            </div>

            <h3 className="text-xl font-black mt-2">{theme.name}</h3>
            {targetUser && (
              <p className="text-xs text-white/75 mt-1">
                You are now guarding <span className="font-bold text-white">{targetUser.nickname}</span>
                {expiresAt ? ` until ${new Date(expiresAt).toLocaleDateString()}` : ''}.
              </p>
            )}

            <p className="text-[11px] text-white/55 mt-2">
              Your Guardian Prestige Badge and Entry Effect are unlocked and ready in Live &amp; Party rooms.
            </p>

            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full h-11 rounded-full font-extrabold text-sm text-white shadow-lg active:scale-95 transition-transform"
              style={{ background: theme.buttonGradient }}
            >
              Awesome!
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
