import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PiStarFill as StarIcon, PiTrashBold as TrashIcon, PiXBold as CloseIcon } from 'react-icons/pi';
import { giftsApi, type CatalogGiftItem } from '../../api/gifts.api';
import { roomOverlayApi, type RoomWishState } from '../../api/roomOverlay.api';
import { getMediaUrl } from '../../lib/media';

interface MakeAWishModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomType: 'live' | 'party';
  roomId: string;
  currentWish: RoomWishState | null;
  onUpdated: (wish: RoomWishState | null) => void;
}

const PRESET_COUNTS = [1, 5, 10, 50, 100];

const isMedia = (val?: string) =>
  Boolean(val && (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')));

export const MakeAWishModal = ({
  isOpen,
  onClose,
  roomType,
  roomId,
  currentWish,
  onUpdated,
}: MakeAWishModalProps) => {
  const [gifts, setGifts] = useState<CatalogGiftItem[]>([]);
  const [loadingGifts, setLoadingGifts] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState<string>('');
  const [targetCount, setTargetCount] = useState<number>(10);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (currentWish) {
      setSelectedGiftId(currentWish.giftId);
      setTargetCount(currentWish.targetCount);
    }

    let active = true;
    setLoadingGifts(true);

    const applyList = (raw: any[]) => {
      if (!active) return;
      const list = raw
        .filter((g) => g && g.isActive !== false && (g._id || g.id))
        .map((g) => ({ ...g, _id: g._id || g.id }))
        .sort((a, b) => Number(b.priceDiamonds ?? b.price ?? 0) - Number(a.priceDiamonds ?? a.price ?? 0));
      setGifts(list);
      if (list.length > 0) {
        setSelectedGiftId((prev) => (prev && list.some((g) => g._id === prev) ? prev : list[0]._id));
      }
    };

    giftsApi
      .getCatalog()
      .then(({ data }) => {
        const rawData: any = data?.data;
        let list: any[] = [];
        if (data?.success && Array.isArray(rawData?.gifts)) {
          list = rawData.gifts;
        } else if (data?.success && Array.isArray(rawData?.tabs)) {
          list = rawData.tabs.flatMap((t: any) => (Array.isArray(t?.gifts) ? t.gifts : []));
        } else if (data?.success && Array.isArray(rawData)) {
          list = rawData;
        }
        if (list.length > 0) {
          applyList(list);
          return;
        }
        return giftsApi.list().then((res) => {
          if (res.data?.success && Array.isArray(res.data.data)) {
            applyList(res.data.data);
          }
        });
      })
      .catch(() => {
        return giftsApi
          .list()
          .then((res) => {
            if (res.data?.success && Array.isArray(res.data.data)) {
              applyList(res.data.data);
            }
          })
          .catch(() => {});
      })
      .finally(() => {
        if (active) setLoadingGifts(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, currentWish]);

  const handleSave = async () => {
    if (!selectedGiftId) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await roomOverlayApi.setWish(roomType, roomId, selectedGiftId, targetCount);
      if (data.success) {
        onUpdated(data.data || null);
        onClose();
      }
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to save wish');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setError('');
    try {
      await roomOverlayApi.clearWish(roomType, roomId);
      onUpdated(null);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to clear wish');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/60" onClick={onClose} />
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="relative w-full max-w-md bg-[#161722] border border-white/10 rounded-t-3xl sm:rounded-3xl p-4 text-white space-y-4 max-h-[75vh] flex flex-col safe-bottom"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <StarIcon className="w-5 h-5 text-amber-300" /> Make A Wish
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-4 gap-2 pr-1">
              {loadingGifts && gifts.length === 0 ? (
                <div className="col-span-4 py-8 text-center text-xs text-white/50">
                  Loading gifts...
                </div>
              ) : gifts.length === 0 ? (
                <div className="col-span-4 py-8 text-center text-xs text-white/50">
                  No gifts available
                </div>
              ) : (
                gifts.map((g) => {
                  const active = selectedGiftId === g._id;
                  return (
                    <button
                      key={g._id}
                      type="button"
                      onClick={() => setSelectedGiftId(g._id)}
                      className={`flex flex-col items-center gap-1 p-2 rounded-xl border transition ${
                        active
                          ? 'bg-amber-500/20 border-amber-400'
                          : 'bg-white/5 border-transparent hover:bg-white/10'
                      }`}
                    >
                      <span className="w-9 h-9 flex items-center justify-center text-2xl">
                        {isMedia(g.icon) ? (
                          <img
                            src={getMediaUrl(g.icon)}
                            alt={g.name}
                            className="w-8 h-8 object-contain"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          g.icon || '🎁'
                        )}
                      </span>
                      <span className="text-[10px] truncate w-full text-center">{g.name}</span>
                      <span className="text-[10px] text-cyan-300 font-semibold">{g.priceDiamonds}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-white/70">
                <span>Target Quantity</span>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={targetCount}
                  onChange={(e) => setTargetCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 px-2 py-1 rounded-lg bg-black/40 border border-white/15 text-right text-white font-bold"
                />
              </div>
              <div className="flex gap-1.5">
                {PRESET_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTargetCount(n)}
                    className={`flex-1 py-1 rounded-lg text-xs font-bold ${
                      targetCount === n ? 'bg-amber-500 text-black' : 'bg-white/10 text-white/75'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {currentWish && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClear}
                  className="px-3 py-2.5 rounded-xl bg-red-500/20 text-red-300 text-xs font-bold inline-flex items-center gap-1"
                >
                  <TrashIcon className="w-3.5 h-3.5" /> Clear
                </button>
              )}
              <button
                type="button"
                disabled={saving || !selectedGiftId}
                onClick={handleSave}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-black text-sm font-black disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Set Wish'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
