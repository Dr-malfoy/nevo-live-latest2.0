import { PiStarFill as StarIcon } from 'react-icons/pi';
import { getMediaUrl } from '../../lib/media';
import type { RoomWishState } from '../../api/roomOverlay.api';

interface WishWidgetProps {
  wish: RoomWishState | null;
  isHost: boolean;
  onHostOpenWishModal: () => void;
  onViewerSendWish: (giftId: string) => void;
}

const isMedia = (val?: string) =>
  Boolean(val && (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')));

export const WishWidget = ({
  wish,
  isHost,
  onHostOpenWishModal,
  onViewerSendWish,
}: WishWidgetProps) => {
  if (!wish) {
    if (!isHost) return null;
    return (
      <button
        type="button"
        onClick={onHostOpenWishModal}
        className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/10 text-white text-[11px] font-semibold shadow-sm"
      >
        <StarIcon className="w-4 h-4 text-amber-300 shrink-0" />
        <span>Make A Wish</span>
      </button>
    );
  }

  const pct = Math.min(100, Math.round((wish.receivedCount / Math.max(1, wish.targetCount)) * 100));
  const icon = wish.gift?.icon || '🎁';

  return (
    <button
      type="button"
      onClick={() => (isHost ? onHostOpenWishModal() : onViewerSendWish(wish.giftId))}
      className="pointer-events-auto inline-flex items-center gap-2 px-2 py-1 rounded-xl bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/10 text-white shadow-sm max-w-[160px]"
    >
      <div className="w-7 h-7 flex items-center justify-center shrink-0">
        {isMedia(icon) ? (
          <img
            src={getMediaUrl(icon)}
            alt={wish.gift?.name || 'Wish'}
            className="w-6 h-6 object-contain"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="text-lg leading-none">{icon}</span>
        )}
      </div>
      <div className="flex flex-col items-start min-w-0 flex-1">
        <div className="flex items-center justify-between w-full gap-1">
          <span className="text-[10px] font-bold text-amber-200 truncate">Wish</span>
          <span className="text-[10px] font-semibold text-white/85 tabular-nums">
            {wish.receivedCount}/{wish.targetCount}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden mt-0.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-pink-500 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </button>
  );
};
