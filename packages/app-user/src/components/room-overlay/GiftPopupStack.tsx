import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { getMediaUrl } from '../../lib/media';

export interface GiftPopupItem {
  id: string;
  kind: 'gift' | 'lucky_win';
  senderName: string;
  senderAvatar?: string;
  giftName: string;
  giftIcon: string;
  count: number;
  winAmount?: number;
  createdAt: number;
}

interface GiftPopupStackProps {
  socket: any;
  roomId?: string;
  /** Additional stream IDs to accept (e.g. opponent stream in PK) */
  acceptedRoomIds?: string[];
}

const MAX_VISIBLE_POPUPS = 3;
const POPUP_TTL_MS = 3000;

const isMedia = (val?: string) =>
  Boolean(val && (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')));

export const GiftPopupStack = ({ socket, roomId, acceptedRoomIds }: GiftPopupStackProps) => {
  const [items, setItems] = useState<GiftPopupItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const recentKeysRef = useRef<Map<string, number>>(new Map());
  const reduceMotion = useReducedMotion();

  const pushPopup = (item: GiftPopupItem, dedupeKey?: string) => {
    if (dedupeKey) {
      const now = Date.now();
      const prevTs = recentKeysRef.current.get(dedupeKey);
      if (prevTs && now - prevTs < 1500) {
        return;
      }
      recentKeysRef.current.set(dedupeKey, now);
      if (recentKeysRef.current.size > 50) {
        for (const [k, ts] of recentKeysRef.current.entries()) {
          if (now - ts > 3000) recentKeysRef.current.delete(k);
        }
      }
    }

    setItems((prev) => {
      const next = [...prev, item];
      while (next.length > MAX_VISIBLE_POPUPS) {
        const removed = next.shift();
        if (removed) {
          const t = timersRef.current.get(removed.id);
          if (t) {
            clearTimeout(t);
            timersRef.current.delete(removed.id);
          }
        }
      }
      return next;
    });

    const timer = setTimeout(() => {
      setItems((prev) => prev.filter((p) => p.id !== item.id));
      timersRef.current.delete(item.id);
    }, POPUP_TTL_MS);
    timersRef.current.set(item.id, timer);
  };

  useEffect(() => {
    setItems([]);
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current.clear();
  }, [roomId]);

  useEffect(() => {
    if (!socket) return;

    const validIds = new Set<string>([
      ...(roomId ? [String(roomId)] : []),
      ...(acceptedRoomIds || []).map(String),
    ]);

    const onGiftPopup = (payload: any) => {
      if (!payload) return;
      if (validIds.size > 0 && payload.roomId && !validIds.has(String(payload.roomId))) return;
      const senderName = payload.sender?.nickname || 'User';
      const giftName = payload.gift?.name || 'Gift';
      const count = payload.comboCount || payload.quantity || 1;
      const dedupeKey = payload.clientGiftId
        ? `cid:${payload.clientGiftId}`
        : `gift:${senderName}:${giftName}:${payload.quantity || count}`;
      pushPopup(
        {
          id: payload.id || `gp_${Date.now()}_${Math.random()}`,
          kind: 'gift',
          senderName,
          senderAvatar: payload.sender?.avatar,
          giftName,
          giftIcon: payload.gift?.icon || '🎁',
          count,
          createdAt: Date.now(),
        },
        dedupeKey
      );
    };

    const onLegacyStreamGift = (payload: any) => {
      if (!payload?.gift) return;
      if (payload.isFromHost && payload.receiverId) return;
      const senderName = payload.nickname || payload.senderNickname || 'User';
      const giftName = payload.gift?.name || 'Gift';
      const count = payload.count || 1;
      const dedupeKey = payload.clientGiftId
        ? `cid:${payload.clientGiftId}`
        : `gift:${senderName}:${giftName}:${count}`;
      pushPopup(
        {
          id: `sg_${Date.now()}_${Math.random()}`,
          kind: 'gift',
          senderName,
          senderAvatar: payload.avatar,
          giftName,
          giftIcon: payload.gift?.icon || payload.gift?.animation || '🎁',
          count,
          createdAt: Date.now(),
        },
        dedupeKey
      );
    };

    const onLegacyRoomGift = (payload: any) => {
      if (!payload?.gift) return;
      const senderName = payload.senderName || payload.senderNickname || payload.nickname || 'User';
      const giftName = payload.gift?.name || 'Gift';
      const count = payload.count || 1;
      const dedupeKey = payload.clientGiftId
        ? `cid:${payload.clientGiftId}`
        : `gift:${senderName}:${giftName}:${count}`;
      pushPopup(
        {
          id: `rg_${Date.now()}_${Math.random()}`,
          kind: 'gift',
          senderName,
          senderAvatar: payload.senderAvatar || payload.avatar,
          giftName,
          giftIcon: payload.gift?.icon || payload.gift?.animation || '🎁',
          count,
          createdAt: Date.now(),
        },
        dedupeKey
      );
    };

    const onLuckyWin = (payload: any) => {
      if (!payload || !payload.totalWin) return;
      if (validIds.size > 0 && payload.roomId && !validIds.has(String(payload.roomId))) return;
      pushPopup({
        id: payload.id || `lw_${Date.now()}_${Math.random()}`,
        kind: 'lucky_win',
        senderName: payload.sender?.nickname || 'Guest',
        senderAvatar: payload.sender?.avatar,
        giftName: payload.gift?.name || 'Lucky Gift',
        giftIcon: payload.gift?.icon || '🍀',
        count: 1,
        winAmount: payload.totalWin,
        createdAt: Date.now(),
      });
    };

    socket.on('gift:popup', onGiftPopup);
    socket.on('stream:gift-received', onLegacyStreamGift);
    socket.on('room:gift', onLegacyRoomGift);
    socket.on('gift:lucky-win', onLuckyWin);

    return () => {
      socket.off('gift:popup', onGiftPopup);
      socket.off('stream:gift-received', onLegacyStreamGift);
      socket.off('room:gift', onLegacyRoomGift);
      socket.off('gift:lucky-win', onLuckyWin);
    };
  }, [socket, roomId, acceptedRoomIds]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      className="pointer-events-none absolute left-2.5 top-[34%] z-30 flex flex-col gap-2 max-w-[82vw]"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => {
          const isLucky = item.kind === 'lucky_win';
          return (
            <motion.div
              key={item.id}
              layout={!reduceMotion}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -40, scale: 0.92 }}
              animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -24, scale: 0.92 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className={`flex items-center gap-2 rounded-full pl-1 pr-3 py-1 shadow-lg backdrop-blur-md border ${
                isLucky
                  ? 'bg-gradient-to-r from-amber-500/95 via-yellow-500/90 to-orange-500/95 border-amber-200/50 text-white'
                  : 'bg-gradient-to-r from-black/75 via-slate-900/70 to-black/55 border-white/15 text-white'
              }`}
            >
              {/* Sender Avatar */}
              <div className="w-8 h-8 rounded-full overflow-hidden bg-white/15 border border-white/30 shrink-0 flex items-center justify-center text-xs font-bold">
                {item.senderAvatar ? (
                  <img
                    src={getMediaUrl(item.senderAvatar)}
                    alt={item.senderName}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  item.senderName.charAt(0).toUpperCase()
                )}
              </div>

              {/* Text */}
              <div className="min-w-0 flex flex-col leading-tight">
                <span className="text-[11px] font-bold truncate max-w-[130px] drop-shadow-sm">
                  {item.senderName}
                </span>
                {isLucky ? (
                  <span className="text-[11px] font-extrabold text-white drop-shadow-sm flex items-center gap-1">
                    {(item.winAmount || 0) >= 5000 ? '🏆 JACKPOT ' : 'won '}
                    {(item.winAmount || 0).toLocaleString()} <span className="text-cyan-200">💎</span>
                  </span>
                ) : (
                  <span className="text-[10px] text-white/85 truncate max-w-[130px]">
                    send {item.giftName}
                  </span>
                )}
              </div>

              {/* Gift Thumbnail */}
              <div className="w-8 h-8 flex items-center justify-center shrink-0">
                {isMedia(item.giftIcon) ? (
                  <img
                    src={getMediaUrl(item.giftIcon)}
                    alt={item.giftName}
                    className="w-7 h-7 object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-xl leading-none">{item.giftIcon}</span>
                )}
              </div>

              {/* Combo Count or WIN Room Badge */}
              {isLucky ? (
                <div className="flex flex-col items-center leading-none shrink-0">
                  <span className="text-[13px] font-black italic tracking-tight text-yellow-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                    WIN
                  </span>
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-[9px] font-bold text-white mt-0.5">
                    Room
                  </span>
                </div>
              ) : (
                <motion.span
                  key={`${item.id}-${item.count}`}
                  initial={reduceMotion ? false : { scale: 1.35 }}
                  animate={{ scale: 1 }}
                  className="text-base font-black italic text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] pl-0.5"
                >
                  ×{item.count}
                </motion.span>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
