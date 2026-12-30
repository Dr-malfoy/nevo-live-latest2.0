import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { PiXBold as X, PiHouseFill as HomeIcon, PiCaretRightBold as CaretRight } from 'react-icons/pi';
import { giftsApi, type CatalogGiftItem, type GiftCategoryItem, type SendGiftResult } from '../../api/gifts.api';
import { useAuthStore } from '../../stores';
import { DiamondIcon } from '../ui/CurrencyIcon';
import { getMediaUrl } from '../../lib/media';
import type { Gift } from '../../types';

const isMediaUrl = (val?: string) => {
  if (!val || typeof val !== 'string') return false;
  const t = val.trim();
  return (
    t.startsWith('http://') ||
    t.startsWith('https://') ||
    t.startsWith('/') ||
    t.startsWith('data:') ||
    t.startsWith('blob:') ||
    /\.(png|jpe?g|gif|webp|svg|bmp)(\?.*)?$/i.test(t)
  );
};

export interface GiftRecipientInfo {
  userId?: string;
  nickname?: string;
  avatar?: string;
  isHost?: boolean;
  seatIndex?: number;
}

export interface GiftSendMeta {
  idempotencyKey: string;
  comboCount: number;
  roomType?: 'live' | 'party' | 'pk' | 'other';
  roomId?: string;
  pkBattleId?: string;
}

interface GiftBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  receiverId: string;
  recipient?: GiftRecipientInfo;
  recipients?: GiftRecipientInfo[];
  onSelectRecipient?: (recipient: GiftRecipientInfo) => void;
  roomType?: 'live' | 'party' | 'pk' | 'other';
  roomId?: string;
  pkBattleId?: string;
  initialTab?: string;
  preselectGiftId?: string;
  onSend: (gift: Gift, quantity: number, meta?: GiftSendMeta) => Promise<SendGiftResult | void> | SendGiftResult | void;
}

const sortGiftsByPriceDesc = <T extends { priceDiamonds?: number; price?: number }>(list: T[]): T[] =>
  [...list].sort(
    (a, b) => Number(b.priceDiamonds ?? b.price ?? 0) - Number(a.priceDiamonds ?? a.price ?? 0)
  );

const DEFAULT_QUANTITIES = [1, 10, 55, 99];

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `g_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const GiftBottomSheet = ({
  isOpen,
  onClose,
  receiverId,
  recipient,
  recipients,
  onSelectRecipient,
  roomType = 'live',
  roomId,
  pkBattleId,
  initialTab,
  preselectGiftId,
  onSend,
}: GiftBottomSheetProps) => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [categories, setCategories] = useState<GiftCategoryItem[]>([]);
  const [gifts, setGifts] = useState<CatalogGiftItem[]>([]);
  const [quantityPresets, setQuantityPresets] = useState<number[]>(DEFAULT_QUANTITIES);
  const [maxComboBurst, setMaxComboBurst] = useState(50);
  const [luckyEnabled, setLuckyEnabled] = useState(true);
  const [loadingGifts, setLoadingGifts] = useState(false);

  const [activeTab, setActiveTab] = useState<string>(initialTab || 'gift');
  const [selected, setSelected] = useState<CatalogGiftItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState('');

  // Combo burst & floating cashback pills state
  const [comboCount, setComboCount] = useState(0);
  const [cashbackPills, setCashbackPills] = useState<Array<{ id: string; amount: number; isJackpot?: boolean }>>([]);
  const [jackpotBanner, setJackpotBanner] = useState<{ id: string; amount: number; giftName: string } | null>(null);
  const comboTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setError('');
      setComboCount(0);
      setCashbackPills([]);
      setJackpotBanner(null);
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
      return;
    }

    if (initialTab) setActiveTab(initialTab);

    setLoadingGifts(true);
    giftsApi
      .getCatalog()
      .then(({ data }) => {
        if (data.success && data.data) {
          const catData = data.data;
          setCategories(catData.categories || []);
          setGifts(sortGiftsByPriceDesc(catData.gifts || []));
          if (catData.quantityPresets?.length) setQuantityPresets(catData.quantityPresets);
          if (catData.maxComboBurst) setMaxComboBurst(catData.maxComboBurst);
          setLuckyEnabled(catData.luckyEnabled !== false);
        }
      })
      .catch(() => {
        // Fallback to legacy /gifts endpoint if catalog fails
        giftsApi.list().then(({ data }) => {
          if (data.success) setGifts(sortGiftsByPriceDesc(data.data || []));
        }).catch(() => {});
      })
      .finally(() => setLoadingGifts(false));
  }, [isOpen, initialTab]);

  // Preselect gift when requested (e.g. from Wish widget)
  useEffect(() => {
    if (!isOpen || !preselectGiftId || gifts.length === 0) return;
    const match = gifts.find((g) => g._id === preselectGiftId || g.giftId === preselectGiftId);
    if (match) {
      setSelected(match);
      if (match.isLucky) {
        const luckyCat = categories.find((c) => c.isLuckyCategory);
        if (luckyCat) setActiveTab(luckyCat.slug);
      }
    }
  }, [isOpen, preselectGiftId, gifts, categories]);

  const tabs = useMemo(() => {
    const list: Array<{ slug: string; name: string; bannerText?: string; isLucky?: boolean }> = [
      { slug: 'new', name: 'New', bannerText: 'Freshly added gifts' },
    ];
    for (const c of categories) {
      list.push({
        slug: c.slug,
        name: c.name,
        bannerText: c.bannerText,
        isLucky: c.isLuckyCategory,
      });
    }
    if (categories.length === 0) {
      list.push({ slug: 'gift', name: 'Gift' });
    }
    return list;
  }, [categories]);

  const visibleGifts = useMemo(() => {
    const now = Date.now();
    let list: CatalogGiftItem[];
    if (activeTab === 'new') {
      list = gifts.filter((g) => {
        if (!g.isNew) return false;
        if (g.newUntil && new Date(g.newUntil).getTime() < now) return false;
        return true;
      });
    } else {
      const activeCat = categories.find((c) => c.slug === activeTab);
      if (activeCat?.isLuckyCategory) {
        list = gifts.filter((g) => Boolean(g.isLucky));
      } else if (activeCat) {
        // Strictly exclude Lucky gifts from normal tabs
        list = gifts.filter((g) => {
          if (g.isLucky) return false;
          const gCatId = typeof g.categoryId === 'object' ? g.categoryId?._id : g.categoryId;
          if (gCatId) return gCatId === activeCat._id;
          return activeCat.slug === 'gift';
        });
      } else {
        list = gifts.filter((g) => !g.isLucky);
      }
    }

    return sortGiftsByPriceDesc(list);
  }, [gifts, categories, activeTab]);

  // Auto-select first visible gift when switching tab
  useEffect(() => {
    if (visibleGifts.length > 0) {
      setSelected((prev) => (prev && visibleGifts.some((g) => g._id === prev._id) ? prev : visibleGifts[0]));
      setComboCount(0);
    }
  }, [activeTab, visibleGifts]);

  const diamonds = user?.diamonds ?? 0;
  const totalCost = selected ? selected.priceDiamonds * quantity : 0;
  const canAfford = selected ? diamonds >= totalCost : false;
  const isLuckyKillSwitched = Boolean(selected?.isLucky && !luckyEnabled);
  const canSend =
    !!receiverId &&
    !!selected &&
    selected.isActive !== false &&
    !isLuckyKillSwitched &&
    canAfford;

  const activeTabMeta = tabs.find((t) => t.slug === activeTab);
  const isLuckyTab = Boolean(activeTabMeta?.isLucky);
  const bannerMessage = selected?.isLucky
    ? `[${selected.name}] Random coin payback! · ${activeTabMeta?.bannerText || 'RTP: 96%'}`
    : activeTabMeta?.bannerText || 'Send a gift to light up the room!';

  // Wealth XP progress bar
  const wealthLevel = user?.wealthLevel || 1;
  const wealthExp = user?.wealthExp || 0;
  const nextLevelXp = Math.max(1000, Math.round(1000 * Math.pow(wealthLevel, 2.2)));
  const xpPercent = Math.min(100, Math.max(4, Math.round(((wealthExp % nextLevelXp) / nextLevelXp) * 100)));

  const triggerSend = (isComboTap: boolean) => {
    if (!selected || !canSend) return;

    if (isComboTap && comboCount >= maxComboBurst) {
      setError(`Max combo burst (${maxComboBurst}) reached — tap again to start new burst`);
      setComboCount(0);
      return;
    }

    const giftToSend = selected;
    const nextCombo = isComboTap ? comboCount + 1 : 1;
    setError('');

    if (isComboTap && giftToSend.comboEnabled !== false) {
      setComboCount(nextCombo);
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
      comboTimerRef.current = setTimeout(() => setComboCount(0), 3000);
    } else if (!isLuckyTab) {
      // Single-shot send in standard tabs: deselect immediately after sending
      setSelected(null);
      setComboCount(0);
    }

    void Promise.resolve(
      onSend(giftToSend, quantity, {
        idempotencyKey: makeIdempotencyKey(),
        comboCount: nextCombo,
        roomType,
        roomId,
        pkBattleId,
      })
    )
      .then((res) => {
        const luckyWin = (res as SendGiftResult | undefined)?.luckyWin;
        if (!luckyWin || !luckyWin.totalPayout) return;
        const drops = luckyWin.drops?.length ? luckyWin.drops : [luckyWin.totalPayout];
        drops.forEach((amount, idx) => {
          if (amount <= 0) return;
          const pillId = `cb_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
          const isJackpot = amount >= 5000;
          setTimeout(() => {
            setCashbackPills((prev) => [...prev.slice(-4), { id: pillId, amount, isJackpot }]);
            setTimeout(() => {
              setCashbackPills((prev) => prev.filter((p) => p.id !== pillId));
            }, 1450);
          }, idx * 140);
        });
        if (luckyWin.jackpotHit || luckyWin.totalPayout >= 5000) {
          const bId = `jp_${Date.now()}`;
          setJackpotBanner({ id: bId, amount: luckyWin.totalPayout, giftName: giftToSend.name });
          setTimeout(() => {
            setJackpotBanner((curr) => (curr?.id === bId ? null : curr));
          }, 4200);
        }
      })
      .catch((err: any) => {
        setError(err?.response?.data?.error || err?.message || 'Failed to send gift');
      });
  };

  const stopScrollPropagation = (e: React.TouchEvent | React.WheelEvent) => {
    e.stopPropagation();
  };

  const recipientInitial = (recipient?.nickname || 'H').charAt(0).toUpperCase();
  const hasMultipleRecipients = Boolean(recipients && recipients.length > 1);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[75] flex items-end justify-center pointer-events-auto">
          {/* Light dim with no blur so Live / PK / Party view stays sharp */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/30"
            onClick={onClose}
          />

          {/* Responsive half-page dark bottom sheet */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onTouchStart={stopScrollPropagation}
            onTouchMove={stopScrollPropagation}
            onWheel={stopScrollPropagation}
            className="relative w-full max-w-full sm:max-w-md max-h-[55dvh] sm:max-h-[50dvh] flex flex-col overflow-hidden rounded-t-2xl bg-gray-950/95 backdrop-blur-md border-t border-white/15 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_40px_rgba(0,0,0,0.7)] text-white"
          >
            {/* ZONE 1: Fixed Top Header & Category Tabs (shrink-0) */}
            <div className="shrink-0">
              {/* Recipient Selector / Badge + Diamond Balance + Close */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10">
                <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {hasMultipleRecipients ? (
                    recipients!.map((r, idx) => {
                      const isSelectedRec =
                        (r.userId && r.userId === receiverId) ||
                        (!r.userId && idx === 0 && !receiverId);
                      const initialChar = (r.nickname || 'U').charAt(0).toUpperCase();
                      return (
                        <button
                          key={r.userId || `${r.nickname}-${idx}`}
                          type="button"
                          onClick={() => onSelectRecipient?.(r)}
                          className={`shrink-0 flex items-center gap-1.5 rounded-full pr-2 pl-0.5 py-0.5 border transition-colors ${
                            isSelectedRec
                              ? 'bg-[#6C63FF]/25 border-[#6C63FF] text-white'
                              : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                          }`}
                        >
                          <div className="relative w-5 h-5 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-[10px] font-bold">
                            {r.avatar ? (
                              <img
                                src={getMediaUrl(r.avatar)}
                                alt={r.nickname || 'User'}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              initialChar
                            )}
                            {r.isHost && (
                              <HomeIcon className="w-2 h-2 text-[#6C63FF] absolute bottom-0 right-0" />
                            )}
                          </div>
                          <span className="text-[10px] font-medium max-w-[64px] truncate">
                            {r.nickname || (r.seatIndex ? `Seat ${r.seatIndex}` : 'Host')}
                          </span>
                        </button>
                      );
                    })
                  ) : recipient ? (
                    <div className="flex items-center gap-1.5 bg-white/5 rounded-full pr-2.5 pl-0.5 py-0.5 border border-white/10">
                      <span className="text-[10px] text-white/55 pl-1.5">To</span>
                      <div className="relative w-5 h-5 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-[10px] font-bold">
                        {recipient.avatar ? (
                          <img
                            src={getMediaUrl(recipient.avatar)}
                            alt={recipient.nickname || 'Host'}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          recipientInitial
                        )}
                        {recipient.isHost && (
                          <HomeIcon className="w-2 h-2 text-[#6C63FF] absolute bottom-0 right-0" />
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-white/90 max-w-[110px] truncate">
                        {recipient.nickname || 'Host'}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-white">Send Gift</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/recharge');
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 border border-white/10 hover:bg-white/15"
                    title="Diamond balance"
                  >
                    <DiamondIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="text-[11px] font-bold text-cyan-300 tabular-nums">
                      {diamonds.toLocaleString()}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/75"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Category Tabs */}
              <div className="flex items-center gap-1 px-2.5 py-1.5 border-b border-white/10 overflow-x-auto no-scrollbar">
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.slug;
                  return (
                    <button
                      key={tab.slug}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.slug);
                        setComboCount(0);
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                        isActive
                          ? tab.isLucky
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black font-bold shadow-sm'
                            : 'bg-white/15 text-white font-bold'
                          : 'text-white/55 hover:text-white/85'
                      }`}
                    >
                      {tab.name}
                    </button>
                  );
                })}
              </div>

              {/* Compact Banner + Wealth Level XP strip */}
              {jackpotBanner ? (
                <motion.div
                  key={jackpotBanner.id}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="px-3 py-1.5 flex items-center justify-center gap-1.5 bg-gradient-to-r from-amber-500 via-yellow-400 to-orange-500 text-black font-black text-[11px] shadow-md"
                >
                  <span>🏆 MEGA JACKPOT! +{jackpotBanner.amount.toLocaleString()} 💎</span>
                </motion.div>
              ) : (
                <div className="px-3 py-1 flex items-center justify-between gap-2 border-b border-white/5 bg-white/[0.02]">
                  <p className="text-[10px] text-amber-200/90 truncate flex-1">{bannerMessage}</p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.2 rounded bg-gradient-to-r from-rose-500 to-pink-500 text-[9px] font-black text-white">
                      Lv.{wealthLevel}
                    </span>
                    <div className="w-14 h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-pink-500 to-violet-500 transition-all duration-300"
                        style={{ width: `${xpPercent}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ZONE 2: Vertically Scrollable Gift Grid (flex-1 min-h-0 overflow-y-auto) */}
            <div
              onTouchStart={stopScrollPropagation}
              onTouchMove={stopScrollPropagation}
              onWheel={stopScrollPropagation}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-2.5 py-2"
            >
              {loadingGifts && gifts.length === 0 ? (
                <div className="h-32 flex items-center justify-center text-xs text-white/50">
                  Loading gifts...
                </div>
              ) : visibleGifts.length === 0 ? (
                <div className="h-32 flex items-center justify-center text-xs text-white/45">
                  No gifts in this category yet
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {visibleGifts.map((gift) => {
                    const isSelected = selected?._id === gift._id;
                    const disabled = gift.isActive === false || (gift.isLucky && !luckyEnabled);
                    return (
                      <button
                        key={gift._id}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setSelected(gift);
                          setError('');
                          setComboCount(0);
                        }}
                        className={`relative p-1.5 rounded-xl flex flex-col items-center justify-between transition-all disabled:opacity-40 ${
                          isSelected
                            ? 'bg-white/[0.14] border border-[#6C63FF] ring-1 ring-[#6C63FF]/60 shadow-[0_0_12px_rgba(108,99,255,0.28)]'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border border-transparent'
                        }`}
                      >
                        {/* Top-right badge */}
                        {(gift.isHot || gift.isNew || gift.isLucky) && (
                          <span
                            className={`absolute top-1 right-1 px-1 py-0.2 rounded text-[8px] font-black uppercase leading-tight ${
                              gift.isHot
                                ? 'bg-rose-500 text-white'
                                : gift.isNew
                                ? 'bg-cyan-400 text-black'
                                : 'bg-amber-400 text-black'
                            }`}
                          >
                            {gift.isHot ? 'Hot' : gift.isNew ? 'New' : 'Lucky'}
                          </span>
                        )}

                        <span className="w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center text-2xl">
                          {isMediaUrl(gift.icon) ? (
                            <img
                              src={getMediaUrl(gift.icon)}
                              alt={gift.name}
                              loading="lazy"
                              className="w-10 h-10 sm:w-12 sm:h-12 object-contain"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            gift.icon || '🎁'
                          )}
                        </span>
                        <span className="text-[11px] font-medium text-white/90 truncate w-full text-center mt-0.5">
                          {gift.name}
                        </span>
                        <span className="text-[10px] text-cyan-400 font-semibold inline-flex items-center gap-0.5 tabular-nums">
                          <DiamondIcon className="w-2.5 h-2.5 text-cyan-400" />
                          {gift.priceDiamonds.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inline status / warning strip */}
            {(!receiverId || isLuckyKillSwitched || (selected && !canAfford) || error) && (
              <div className="shrink-0 px-3 py-1 bg-black/50 flex items-center justify-center gap-2 border-t border-white/5">
                {!receiverId ? (
                  <p className="text-[11px] text-yellow-400">Host unavailable — cannot send gifts</p>
                ) : isLuckyKillSwitched ? (
                  <p className="text-[11px] text-amber-400">Lucky gifts are temporarily paused</p>
                ) : selected && !canAfford ? (
                  <>
                    <p className="text-[11px] text-red-400">Insufficient diamonds</p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/recharge');
                      }}
                      className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-bold"
                    >
                      Recharge
                    </button>
                  </>
                ) : error ? (
                  <p className="text-[11px] text-red-400 truncate">{error}</p>
                ) : null}
              </div>
            )}

            {/* ZONE 3: Pinned Bottom Action Bar (shrink-0) */}
            <div className="shrink-0 px-2.5 sm:px-3 py-2 border-t border-white/10 bg-gray-950/95 flex items-center justify-between gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/recharge');
                }}
                className="flex items-center gap-1 min-w-0 px-2 py-1 rounded-full bg-white/[0.06] hover:bg-white/10 transition-colors"
                title="Recharge diamonds"
              >
                <DiamondIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-[11px] font-semibold text-amber-300 truncate">Recharge</span>
                <CaretRight className="w-3 h-3 text-white/50 shrink-0" />
              </button>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="flex items-center bg-white/[0.08] rounded-full p-0.5 border border-white/10">
                  {quantityPresets.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setQuantity(q);
                        setComboCount(0);
                      }}
                      className={`px-2 py-1 text-[11px] rounded-full transition-colors ${
                        quantity === q
                          ? 'bg-white/20 text-white font-bold'
                          : 'text-white/60 hover:text-white/85'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {isLuckyTab ? (
                  <div className="relative">
                    {/* Floating cashback pills above Combo button */}
                    <div className="pointer-events-none absolute -top-9 right-0 flex flex-col items-end gap-0.5 z-20">
                      <AnimatePresence>
                        {cashbackPills.map((pill) => (
                          <motion.div
                            key={pill.id}
                            initial={{ opacity: 0, y: 8, scale: 0.85 }}
                            animate={{ opacity: 1, y: -10, scale: 1 }}
                            exit={{ opacity: 0, y: -22, scale: 0.9 }}
                            transition={{ duration: 0.35, ease: 'easeOut' }}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap shadow-lg border ${
                              pill.isJackpot
                                ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-black border-white'
                                : 'bg-gray-900/95 text-cyan-300 border-cyan-400/50'
                            }`}
                          >
                            +{pill.amount.toLocaleString()} 💎
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                    {comboCount > 0 && (
                      <motion.span
                        key={comboCount}
                        initial={{ scale: 1.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="absolute -top-4 left-1/2 -translate-x-1/2 text-xs font-black text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] pointer-events-none"
                      >
                        x{comboCount}
                      </motion.span>
                    )}
                    <button
                      type="button"
                      disabled={!canSend}
                      onClick={() => triggerSend(Boolean(selected && selected.comboEnabled !== false))}
                      className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-400 via-pink-500 to-purple-600 p-[2px] shadow-[0_0_16px_rgba(236,72,153,0.55)] disabled:opacity-40 active:scale-90 transition-transform"
                    >
                      <span className="w-full h-full rounded-full bg-gradient-to-b from-pink-500 to-purple-700 flex flex-col items-center justify-center text-[10px] font-black leading-tight text-white">
                        Combo
                      </span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!canSend}
                    onClick={() => triggerSend(false)}
                    className="px-4 sm:px-5 py-2 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-xs sm:text-sm font-bold text-black disabled:opacity-40 active:scale-95 transition-transform"
                  >
                    Send
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
