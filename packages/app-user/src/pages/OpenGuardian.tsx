import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  PiCaretLeftBold as ArrowLeft,
  PiCaretRightBold as ChevronRight,
  PiCaretDoubleLeftBold as DoubleLeft,
  PiCaretDoubleRightBold as DoubleRight,
  PiArmchairFill as ArmchairIcon,
  PiCheckBold as CheckIcon,
} from 'react-icons/pi';
import {
  guardianApi,
  type GuardianConfigResponse,
  type GuardianRecord,
  type GuardianUserSummary,
} from '../api/guardian.api';
import { usersApi } from '../api';
import { useAuthStore, useUIStore } from '../stores';
import {
  GUARDIAN_DURATIONS,
  GUARDIAN_THEMES,
  GUARDIAN_TIER_ORDER,
  type GuardianDurationMonths,
  type GuardianPrivilege,
  type GuardianTierKey,
} from '../lib/guardianConfig';
import { Avatar } from '../components/user/Avatar';
import { DiamondIcon } from '../components/ui/CurrencyIcon';
import {
  ConfirmGuardianModal,
  GuardianAnimatedBg,
  GuardianEmblem,
  GuardianPrivilegeIcon,
  GuardianRelationListModal,
  GuardianSuccessModal,
  GuardianUserPickerModal,
  InsufficientDiamondsModal,
  PrivilegePreviewModal,
} from '../components/guardian';

export const OpenGuardian = () => {
  const navigate = useNavigate();
  const { targetUserId: routeTargetId } = useParams<{ targetUserId?: string }>();
  const [searchParams] = useSearchParams();
  const showToast = useUIStore((s) => s.showToast);
  const { user, updateUser, fetchProfile } = useAuthStore();

  const initialTierParam = searchParams.get('tier') as GuardianTierKey | null;
  const initialTierIndex = initialTierParam
    ? Math.max(0, GUARDIAN_TIER_ORDER.indexOf(initialTierParam))
    : 0;

  const [tierIndex, setTierIndex] = useState<number>(initialTierIndex);
  const [slideDir, setSlideDir] = useState<number>(1);
  const [durationMonths, setDurationMonths] = useState<GuardianDurationMonths>(1);
  const [selectedUser, setSelectedUser] = useState<GuardianUserSummary | null>(null);
  const [config, setConfig] = useState<GuardianConfigResponse | null>(null);

  // Modals / drawers
  const [showUserPicker, setShowUserPicker] = useState(false);
  const [relationModal, setRelationModal] = useState<'my' | 'guard-me' | null>(null);
  const [activePrivilege, setActivePrivilege] = useState<GuardianPrivilege | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [insufficientModal, setInsufficientModal] = useState<{ open: boolean; needed: number }>({
    open: false,
    needed: 0,
  });
  const [successData, setSuccessData] = useState<{
    open: boolean;
    tier: GuardianTierKey;
    expiresAt?: string;
  }>({ open: false, tier: 'silver' });
  const [activating, setActivating] = useState(false);

  // Touch swipe tracking for top emblem carousel
  const touchStartX = useRef<number | null>(null);

  const activeTierKey = GUARDIAN_TIER_ORDER[tierIndex];
  const theme = GUARDIAN_THEMES[activeTierKey];

  // Fetch central config & refresh user diamond balance
  useEffect(() => {
    fetchProfile().catch(() => {});
    guardianApi
      .getConfig()
      .then(({ data }) => {
        if (data.success && data.data) {
          setConfig(data.data);
        }
      })
      .catch(() => {});
  }, [fetchProfile]);

  // Pre-select target user if passed via URL (?targetUserId= / ?userId= / /guardian/:targetUserId)
  useEffect(() => {
    const preselectedId =
      routeTargetId || searchParams.get('targetUserId') || searchParams.get('userId');
    if (!preselectedId) return;
    if (user && preselectedId === user._id) {
      showToast('You cannot guard yourself. Please select another user.', 'info');
      return;
    }
    let cancelled = false;
    usersApi
      .getPublicProfile(preselectedId)
      .then(({ data }) => {
        if (!cancelled && data.success && data.data) {
          const p = data.data;
          if (user && p._id === user._id) return;
          setSelectedUser({
            _id: p._id,
            uid: p.uid,
            nickname: p.nickname,
            avatar: p.avatar,
            level: p.level,
            wealthLevel: p.wealthLevel,
            liveLevel: p.liveLevel,
            online: p.online,
            isLive: p.isLive,
            isInParty: p.isInParty,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [routeTargetId, searchParams, user, showToast]);

  const pricePerMonth = useMemo(() => {
    const serverTier = config?.tiers?.find((t) => t.key === activeTierKey);
    return serverTier?.pricePerMonthDiamonds ?? theme.pricePerMonthDiamonds;
  }, [config, activeTierKey, theme.pricePerMonthDiamonds]);

  const totalDiamonds = useMemo(
    () => pricePerMonth * durationMonths,
    [pricePerMonth, durationMonths]
  );

  const switchTier = useCallback(
    (nextIndex: number) => {
      const wrapped =
        (nextIndex + GUARDIAN_TIER_ORDER.length) % GUARDIAN_TIER_ORDER.length;
      setSlideDir(nextIndex > tierIndex ? 1 : -1);
      setTierIndex(wrapped);
    },
    [tierIndex]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 40) {
      if (delta < 0) {
        switchTier(tierIndex + 1);
      } else {
        switchTier(tierIndex - 1);
      }
    }
  };

  const handleActivatePress = () => {
    if (!selectedUser) {
      showToast('Please select a user to guard first', 'info');
      setShowUserPicker(true);
      return;
    }
    if (user && selectedUser._id === user._id) {
      showToast('You cannot guard yourself', 'error');
      return;
    }
    const currentDiamonds = user?.diamonds ?? 0;
    if (currentDiamonds < totalDiamonds) {
      setInsufficientModal({ open: true, needed: totalDiamonds });
      return;
    }
    setShowConfirm(true);
  };

  const handleConfirmPurchase = async () => {
    if (!selectedUser || activating) return;
    setActivating(true);
    try {
      const idempotencyKey = `${selectedUser._id}-${activeTierKey}-${durationMonths}-${Date.now()}`;
      const { data } = await guardianApi.activate({
        targetUserId: selectedUser._id,
        tier: activeTierKey,
        durationMonths,
        idempotencyKey,
      });

      if (data.success && data.data) {
        if (typeof data.data.senderDiamonds === 'number') {
          updateUser({ diamonds: data.data.senderDiamonds });
        }
        fetchProfile().catch(() => {});
        setShowConfirm(false);
        setSuccessData({
          open: true,
          tier: activeTierKey,
          expiresAt: data.data.guardian?.expiresAt,
        });
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const errMsg = err?.response?.data?.error || 'Failed to activate Guardian';
      setShowConfirm(false);
      if (status === 402 || errMsg.toLowerCase().includes('insufficient')) {
        setInsufficientModal({ open: true, needed: totalDiamonds });
      } else {
        showToast(errMsg, 'error');
      }
    } finally {
      setActivating(false);
    }
  };

  const handleRenewFromList = (record: GuardianRecord) => {
    if (record.targetUser) {
      setSelectedUser(record.targetUser);
    }
    const idx = GUARDIAN_TIER_ORDER.indexOf(record.tier);
    if (idx !== -1) {
      setTierIndex(idx);
    }
    setDurationMonths(record.durationMonths || 1);
  };

  const currentBalance = user?.diamonds ?? 0;

  return (
    <div className="min-h-screen max-w-md mx-auto relative text-white flex flex-col overflow-x-hidden select-none">
      {/* Dynamic Animated Canvas & Mist Background */}
      <GuardianAnimatedBg tier={activeTierKey} />

      {/* ── Top Navigation Header ────────────────────────────────── */}
      <header className="sticky top-0 z-30 safe-top backdrop-blur-md bg-black/15 border-b border-white/5">
        <div className="flex items-center justify-between px-4 h-14">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Back"
            className="w-9 h-9 -ml-1 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white active:scale-95 transition-transform"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <h1 className="text-base font-bold tracking-tight text-white">Open Guardian</h1>

          <button
            type="button"
            onClick={() => navigate('/top-up')}
            className="h-8 px-2.5 rounded-full bg-white/10 border border-white/15 flex items-center gap-1.5 text-xs font-bold tabular-nums active:scale-95 transition-transform"
            title="Your Diamond balance (Tap to Top-Up)"
          >
            <DiamondIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="max-w-[78px] truncate">{currentBalance.toLocaleString()}</span>
          </button>
        </div>
      </header>

      {/* ── Main Scrollable Content ──────────────────────────────── */}
      <main className="relative z-10 flex-1 px-3.5 pb-24 space-y-2.5">
        {/* ── 1. Swipeable Tier Emblem Carousel ──────────────────── */}
        <section
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative pt-1 pb-1 flex flex-col items-center justify-center"
        >
          {/* Left Arrow << */}
          <button
            type="button"
            onClick={() => switchTier(tierIndex - 1)}
            aria-label="Previous Guardian Tier"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 active:scale-90 transition-all"
          >
            <DoubleLeft className="w-4 h-4 drop-shadow" />
          </button>

          {/* Animated Crest Transition */}
          <div className="w-full flex items-center justify-center min-h-[168px]">
            <AnimatePresence mode="wait" custom={slideDir}>
              <motion.div
                key={activeTierKey}
                custom={slideDir}
                initial={{ opacity: 0, x: slideDir * 45, scale: 0.92 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: slideDir * -45, scale: 0.92 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="flex flex-col items-center"
              >
                <GuardianEmblem tier={activeTierKey} size="md" />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Right Arrow >> */}
          <button
            type="button"
            onClick={() => switchTier(tierIndex + 1)}
            aria-label="Next Guardian Tier"
            className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 active:scale-90 transition-all"
          >
            <DoubleRight className="w-4 h-4 drop-shadow" />
          </button>

          {/* Tier Title & Switcher Dots */}
          <div className="text-center mt-0.5 space-y-1.5">
            <h2 className="text-xs font-bold tracking-wide text-white drop-shadow-sm">
              {theme.name}
            </h2>
            <div className="flex items-center justify-center gap-2">
              {GUARDIAN_TIER_ORDER.map((key, idx) => {
                const isCurrent = idx === tierIndex;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => switchTier(idx)}
                    aria-label={GUARDIAN_THEMES[key].name}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      isCurrent ? 'w-6 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]' : 'w-2 bg-white/30'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </section>

        {/* ── 2. Select User to Guard & Duration Card ────────────── */}
        <section
          className="rounded-xl p-3 backdrop-blur-md border border-white/15 shadow-md transition-colors duration-500"
          style={{ background: theme.cardTint }}
        >
          <h3 className="text-xs font-bold text-white tracking-tight">
            Select user to guard
          </h3>

          {/* User Preview + Select/Change Pill */}
          <div className="mt-2 flex items-center justify-between gap-2.5">
            <div
              onClick={() => setShowUserPicker(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
            >
              {selectedUser ? (
                <>
                  <Avatar
                    src={selectedUser.avatar}
                    nickname={selectedUser.nickname}
                    size="sm"
                    ringed
                    online={selectedUser.online}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {selectedUser.nickname}
                    </p>
                    <p className="text-[10px] text-white/60 font-mono">
                      ID: {selectedUser.uid}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-9 h-9 rounded-full bg-white/12 border border-white/25 flex items-center justify-center text-white/65 shrink-0 shadow-inner">
                    <ArmchairIcon className="w-4 h-4" />
                  </div>
                  <p className="text-[11px] text-white/55 truncate">
                    Tap Select to choose a user
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowUserPicker(true)}
              className="h-7 px-3.5 rounded-full bg-[#DCE6FF] hover:bg-white text-[#1B2B4B] text-[11px] font-extrabold shrink-0 shadow-sm active:scale-95 transition-all"
            >
              {selectedUser ? 'Change' : 'Select'}
            </button>
          </div>

          {/* 4 Duration Pills */}
          <div className="grid grid-cols-4 gap-1.5 mt-3">
            {GUARDIAN_DURATIONS.map((months) => {
              const isActive = durationMonths === months;
              const label = months === 1 ? '1 Month' : `${months} Months`;
              return (
                <button
                  key={months}
                  type="button"
                  onClick={() => setDurationMonths(months)}
                  className={`relative h-8 rounded-lg text-[11px] font-bold flex items-center justify-center overflow-hidden transition-all active:scale-95 ${
                    isActive
                      ? 'bg-white/12 text-white border-[1.5px] shadow-[0_0_10px_rgba(255,255,255,0.2)]'
                      : 'bg-white/[0.04] text-white/60 border border-white/15 hover:bg-white/10'
                  }`}
                  style={isActive ? { borderColor: theme.pillBorder } : undefined}
                >
                  <span className="px-1 truncate">{label}</span>

                  {/* Corner Checkmark Badge on Active Pill */}
                  {isActive && (
                    <span
                      className="absolute bottom-0 right-0 w-3.5 h-3.5 flex items-end justify-end"
                      aria-hidden="true"
                    >
                      <span
                        className="absolute inset-0 bg-white"
                        style={{ clipPath: 'polygon(100% 0, 0 100%, 100% 100%)' }}
                      />
                      <CheckIcon className="relative z-10 w-2 h-2 text-[#0D2B66] mr-[1px] mb-[1px]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Dynamic Diamond Pricing Display */}
          <div className="mt-2.5 flex items-center justify-end gap-1.5 text-[11px]">
            <span className="text-white/75 font-medium">Diamonds Needed:</span>
            <span className="inline-flex items-center gap-1 font-black text-sm text-white tabular-nums">
              <DiamondIcon className="w-3.5 h-3.5 text-cyan-300" />
              <span>{totalDiamonds.toLocaleString()}</span>
            </span>
          </div>
        </section>

        {/* ── 3. My Guardian & Guard Me Links ────────────────────── */}
        <section
          className="rounded-xl backdrop-blur-md border border-white/15 overflow-hidden shadow-md transition-colors duration-500"
          style={{ background: theme.cardTint }}
        >
          <button
            type="button"
            onClick={() => setRelationModal('my')}
            className="w-full px-3.5 h-10 flex items-center justify-between text-left hover:bg-white/5 active:bg-white/10 transition-colors"
          >
            <span className="text-xs font-semibold text-white">My Guardian</span>
            <ChevronRight className="w-3.5 h-3.5 text-white/65" />
          </button>

          <div className="h-px bg-white/10 mx-3.5" />

          <button
            type="button"
            onClick={() => setRelationModal('guard-me')}
            className="w-full px-3.5 h-10 flex items-center justify-between text-left hover:bg-white/5 active:bg-white/10 transition-colors"
          >
            <span className="text-xs font-semibold text-white">Guard Me</span>
            <ChevronRight className="w-3.5 h-3.5 text-white/65" />
          </button>
        </section>

        {/* ── 4. Guardian Privileges Grid (Dynamic Per Tier) ─────── */}
        <section
          className="rounded-xl p-3 backdrop-blur-md border border-white/15 shadow-md transition-colors duration-500"
          style={{ background: theme.cardTint }}
        >
          {/* Section Header with Horizontal Divider Lines */}
          <div className="flex items-center gap-2.5 mb-2.5">
            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/25 to-white/40" />
            <h3 className="text-[11px] font-bold tracking-wide text-white/85 whitespace-nowrap">
              Guardian Privileges
            </h3>
            <div className="flex-1 h-px bg-gradient-to-l from-transparent via-white/25 to-white/40" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {theme.privileges.map((priv) => (
              <button
                key={priv.id}
                type="button"
                onClick={() => setActivePrivilege(priv)}
                className={`relative rounded-lg p-2 min-h-[78px] flex flex-col items-center justify-center text-center gap-1.5 border transition-all active:scale-95 ${
                  priv.isTierExclusive
                    ? 'bg-white/12 border-white/35 shadow-[0_0_10px_rgba(255,255,255,0.1)]'
                    : 'bg-white/[0.04] border-white/12 hover:bg-white/10'
                }`}
              >
                {priv.isTierExclusive && (
                  <span
                    className={`absolute top-1 right-1 px-1 py-0.2 rounded text-[7px] font-black uppercase text-slate-950 bg-gradient-to-r ${theme.badgeGradient}`}
                  >
                    {activeTierKey === 'gold' ? 'Gold' : 'VIP'}
                  </span>
                )}
                <GuardianPrivilegeIcon icon={priv.icon} tier={activeTierKey} />
                <span className="text-[10px] font-semibold text-white/90 leading-tight line-clamp-2">
                  {priv.title}
                </span>
              </button>
            ))}
          </div>
        </section>
      </main>

      {/* ── 5. Sticky Bottom Activation Bar ──────────────────────── */}
      <div className="fixed bottom-0 inset-x-0 z-30 max-w-md mx-auto px-3.5 pt-2.5 pb-3.5 safe-bottom bg-gradient-to-t from-black/75 via-black/45 to-transparent backdrop-blur-[2px]">
        <button
          type="button"
          onClick={handleActivatePress}
          className="w-full h-11 rounded-full font-extrabold text-sm text-white tracking-wide active:scale-[0.98] transition-all"
          style={{
            background: theme.buttonGradient,
            boxShadow: theme.buttonShadow,
          }}
        >
          Activate {theme.name}
        </button>
      </div>

      {/* ── Interactive Modals & Drawers ─────────────────────────── */}
      <GuardianUserPickerModal
        isOpen={showUserPicker}
        onClose={() => setShowUserPicker(false)}
        selectedUserId={selectedUser?._id}
        onSelect={(u) => setSelectedUser(u)}
      />

      <GuardianRelationListModal
        mode={relationModal}
        onClose={() => setRelationModal(null)}
        onRenew={handleRenewFromList}
      />

      <PrivilegePreviewModal
        privilege={activePrivilege}
        tier={activeTierKey}
        onClose={() => setActivePrivilege(null)}
      />

      <ConfirmGuardianModal
        isOpen={showConfirm}
        onClose={() => setShowConfirm(false)}
        onConfirm={handleConfirmPurchase}
        loading={activating}
        targetUser={selectedUser}
        tier={activeTierKey}
        durationMonths={durationMonths}
        totalDiamonds={totalDiamonds}
      />

      <InsufficientDiamondsModal
        isOpen={insufficientModal.open}
        onClose={() => setInsufficientModal({ open: false, needed: 0 })}
        balance={currentBalance}
        needed={insufficientModal.needed}
      />

      <GuardianSuccessModal
        isOpen={successData.open}
        onClose={() => setSuccessData({ open: false, tier: activeTierKey })}
        tier={successData.tier}
        targetUser={selectedUser}
        expiresAt={successData.expiresAt}
      />
    </div>
  );
};
