import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiXBold as X,
  PiCaretRightBold as ChevronRight,
  PiPaperPlaneRightFill as SendIcon,
  PiLightningFill as ComboIcon,
} from 'react-icons/pi';
import { giftsApi } from '../../api';
import { useAuthStore } from '../../stores';
import { Avatar } from '../user';
import { DiamondIcon } from '../ui/CurrencyIcon';
import { getMediaUrl } from '../../lib/media';
import type { Gift } from '../../types';

interface ChatGiftDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  recipientName: string;
  recipientAvatar?: string;
  onSend: (gift: Gift, quantity: number) => Promise<void> | void;
}

const GIFT_TABS = [
  { key: 'new', label: 'New' },
  { key: 'gift', label: 'Gift' },
  { key: 'lucky', label: 'Lucky' },
  { key: 'fanclub', label: 'Fan Club' },
] as const;

type GiftTabKey = (typeof GIFT_TABS)[number]['key'];

export const ChatGiftDrawer = ({
  isOpen,
  onClose,
  recipientName,
  recipientAvatar,
  onSend,
}: ChatGiftDrawerProps) => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const diamonds = user?.diamonds ?? 0;

  const [gifts, setGifts] = useState<Gift[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<GiftTabKey>('gift');
  const [selected, setSelected] = useState<Gift | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    giftsApi
      .list()
      .then(({ data }) => {
        if (data.success) {
          setGifts(data.data || []);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isOpen]);

  const getGiftPrice = (g: any): number =>
    Number(g?.price ?? g?.cost ?? g?.priceDiamonds ?? g?.priceCoins ?? 0) || 0;

  const filteredAndSortedGifts = useMemo(() => {
    const filtered = gifts.filter((g) => {
      const cat = String((g as any).category || (g as any).type || 'gift').toLowerCase();
      if (activeTab === 'new') return Boolean((g as any).isNew) || cat === 'new' || true;
      if (activeTab === 'lucky') return Boolean((g as any).isLucky) || cat === 'lucky';
      if (activeTab === 'fanclub') return cat === 'fanclub' || cat === 'fan_club' || Boolean((g as any).fanClubOnly);
      return !Boolean((g as any).isLucky) && cat !== 'lucky';
    });

    const list = filtered.length > 0 ? filtered : gifts;
    return [...list].sort((a, b) => getGiftPrice(b) - getGiftPrice(a));
  }, [gifts, activeTab]);

  const handleSend = async () => {
    if (!selected || sending) return;
    const cost = getGiftPrice(selected);
    if (diamonds < cost) {
      setError('Insufficient diamonds. Please recharge.');
      return;
    }

    setError('');
    setSending(true);
    try {
      await onSend(selected, 1);
      if (activeTab !== 'lucky') {
        setSelected(null);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to send gift');
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/45 flex flex-col justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="w-full max-w-full max-h-[55dvh] sm:max-h-[50dvh] rounded-t-2xl bg-white text-gray-900 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            {/* Top Header & Category Tabs */}
            <div className="shrink-0 bg-white border-b border-gray-100">
              <div className="flex items-center justify-between px-3.5 pt-3 pb-2 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar src={recipientAvatar} nickname={recipientName} size="xs" />
                  <span className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                    Send Gift to {recipientName}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold tabular-nums">
                    <DiamondIcon className="w-3.5 h-3.5 text-sky-500" />
                    <span>{diamonds.toLocaleString()}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-7 h-7 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200 active:scale-95 transition-all"
                    aria-label="Close gift drawer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 px-3.5 pb-2 overflow-x-auto no-scrollbar">
                {GIFT_TABS.map((tab) => {
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.key);
                        setSelected(null);
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                        isActive
                          ? 'bg-gray-900 text-white shadow-xs'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vertically Scrollable 4-Column Gift Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-3 py-2.5 bg-white">
              {loading ? (
                <div className="py-12 text-center text-xs text-gray-400">Loading gifts...</div>
              ) : filteredAndSortedGifts.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">No gifts available.</div>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {filteredAndSortedGifts.map((gift) => {
                    const isSelected = selected?._id === gift._id;
                    const iconSrc = gift.icon ? getMediaUrl(gift.icon) : '';
                    return (
                      <button
                        key={gift._id}
                        type="button"
                        onClick={() => {
                          setSelected(gift);
                          setError('');
                        }}
                        className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                          isSelected
                            ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-400'
                            : 'border-gray-100 bg-gray-50/70 hover:bg-sky-50/60'
                        }`}
                      >
                        {iconSrc ? (
                          <img
                            src={iconSrc}
                            alt={gift.name}
                            className="w-10 h-10 sm:w-12 sm:h-12 object-contain"
                            loading="lazy"
                          />
                        ) : (
                          <span className="text-2xl sm:text-3xl leading-none">🎁</span>
                        )}
                        <span className="text-gray-800 text-[11px] font-semibold truncate w-full text-center">
                          {gift.name}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-sky-600 text-[10px] font-bold tabular-nums">
                          <DiamondIcon className="w-2.5 h-2.5 text-sky-500" />
                          <span>{getGiftPrice(gift).toLocaleString()}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {error && (
              <div className="shrink-0 px-3.5 py-1 bg-rose-50 text-rose-600 text-[11px] font-semibold text-center border-t border-rose-100">
                {error}
              </div>
            )}

            {/* Pinned Bottom Action Bar */}
            <div className="shrink-0 bg-white border-t border-gray-100 px-3 py-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/recharge');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-700 active:opacity-80"
              >
                <span>Recharge</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                disabled={!selected || sending}
                onClick={handleSend}
                className={`px-5 py-2 rounded-full text-xs font-bold text-white flex items-center gap-1.5 shadow-sm transition-all active:scale-95 disabled:opacity-40 ${
                  activeTab === 'lucky'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                    : 'bg-gradient-to-r from-pink-500 to-rose-500'
                }`}
              >
                {activeTab === 'lucky' ? (
                  <>
                    <ComboIcon className="w-3.5 h-3.5" />
                    <span>{sending ? 'Sending...' : 'Combo'}</span>
                  </>
                ) : (
                  <>
                    <SendIcon className="w-3.5 h-3.5" />
                    <span>{sending ? 'Sending...' : 'Send'}</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
