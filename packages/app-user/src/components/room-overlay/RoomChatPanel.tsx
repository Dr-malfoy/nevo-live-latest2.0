import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PiArrowDownBold as ArrowDown, PiFireFill as FireIcon, PiGiftFill as GiftIcon, PiSpeakerHighFill as SpeakerIcon } from 'react-icons/pi';
import type { RoomMessage } from '../live/types';

export interface GlobalFeedMessage {
  id: string;
  source: 'lucky_gift' | 'lucky_spin' | 'aviator' | 'roulette' | 'teenpatti' | 'host_milestone' | 'system';
  message: string;
  highlightName?: string;
  amount?: number;
  ctaLabel?: string;
  ctaTarget?: string;
  roomType?: 'live' | 'party' | 'pk';
  roomId?: string;
  giftId?: string;
  timestamp: number;
}

export interface RoomSystemMessage {
  id: string;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  kind: 'gift' | 'lucky_win' | 'game_win' | 'reward' | 'join' | 'system';
  userId?: string;
  nickname?: string;
  avatar?: string;
  message: string;
  amount?: number;
  timestamp: number;
}

interface RoomChatPanelProps {
  socket: any;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  messages: RoomMessage[];
  initialGlobalFeed?: GlobalFeedMessage[];
  initialRoomEvents?: RoomSystemMessage[];
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
  onOpenGiftTab?: (tabSlug?: string, preselectGiftId?: string) => void;
  onMinimizeBeforeNavigate?: () => void;
}

const MAX_ITEMS = 100;
const EMPTY_GLOBAL: GlobalFeedMessage[] = [];
const EMPTY_ROOM: RoomSystemMessage[] = [];

export const RoomChatPanel = ({
  socket,
  roomType,
  roomId,
  messages,
  initialGlobalFeed = EMPTY_GLOBAL,
  initialRoomEvents = EMPTY_ROOM,
  onUserClick,
  onOpenGiftTab,
  onMinimizeBeforeNavigate,
}: RoomChatPanelProps) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'all' | 'room' | 'chat'>('all');
  const [globalItems, setGlobalItems] = useState<GlobalFeedMessage[]>(initialGlobalFeed);
  const [roomEvents, setRoomEvents] = useState<RoomSystemMessage[]>(initialRoomEvents);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [hasUnread, setHasUnread] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);

  // Sync initial hydration buffers when overlay-state loads or roomId changes
  useEffect(() => {
    setRoomEvents(initialRoomEvents.slice(-MAX_ITEMS));
  }, [roomId, initialRoomEvents]);

  useEffect(() => {
    if (initialGlobalFeed.length > 0) {
      setGlobalItems((prev) => {
        const merged = new Map<string, GlobalFeedMessage>();
        for (const item of [...initialGlobalFeed, ...prev]) merged.set(item.id, item);
        return Array.from(merged.values()).sort((a, b) => a.timestamp - b.timestamp).slice(-MAX_ITEMS);
      });
    }
  }, [initialGlobalFeed]);

  // Listen to socket global:feed-event and scoped room:system-event
  useEffect(() => {
    if (!socket) return;

    const onGlobalFeed = (ev: GlobalFeedMessage) => {
      if (!ev?.id) return;
      setGlobalItems((prev) => [...prev.slice(-(MAX_ITEMS - 1)), ev]);
    };

    const onRoomSystem = (ev: RoomSystemMessage) => {
      if (!ev?.id) return;
      if (roomId && ev.roomId && String(ev.roomId) !== String(roomId)) return;
      setRoomEvents((prev) => [...prev.slice(-(MAX_ITEMS - 1)), ev]);
    };

    socket.on('global:feed-event', onGlobalFeed);
    socket.on('room:system-event', onRoomSystem);
    return () => {
      socket.off('global:feed-event', onGlobalFeed);
      socket.off('room:system-event', onRoomSystem);
    };
  }, [socket, roomId]);

  const chatMessages = useMemo(() => {
    return messages
      .filter((m) => m.kind !== 'join' && !m.isGift && !m.gift)
      .slice(-MAX_ITEMS);
  }, [messages]);

  const roomOnlyEntries = useMemo(() => {
    const legacyJoinsAndGifts = messages
      .filter((m) => m.kind === 'join' || m.isGift || !!m.gift)
      .map((m, idx) => ({
        id: m.id || `leg_${idx}_${m.userId || 'x'}`,
        kind: m.kind === 'join' ? ('join' as const) : ('gift' as const),
        userId: m.userId,
        nickname: m.nickname,
        avatar: m.avatar,
        message:
          m.kind === 'join'
            ? `${m.nickname || 'Guest'} joined`
            : `${m.nickname || 'Guest'} sent ${typeof m.gift === 'object' ? (m.gift as any)?.name || 'a gift' : m.gift || 'a gift'} ×${m.count || 1}`,
        timestamp: (m as any).createdAt ? new Date((m as any).createdAt).getTime() : idx,
      }));

    const combined = [
      ...legacyJoinsAndGifts,
      ...roomEvents.map((e) => ({
        id: e.id,
        kind: e.kind,
        userId: e.userId,
        nickname: e.nickname,
        avatar: e.avatar,
        message: e.message,
        timestamp: e.timestamp,
      })),
    ];
    return combined.slice(-MAX_ITEMS);
  }, [messages, roomEvents]);

  const allEntries = useMemo(() => {
    type AllEntry =
      | { type: 'global'; id: string; timestamp: number; data: GlobalFeedMessage }
      | { type: 'room'; id: string; timestamp: number; data: (typeof roomOnlyEntries)[number] }
      | { type: 'chat'; id: string; timestamp: number; data: RoomMessage };

    const out: AllEntry[] = [];
    for (const g of globalItems.slice(-25)) {
      out.push({ type: 'global', id: `g_${g.id}`, timestamp: g.timestamp, data: g });
    }
    for (const r of roomOnlyEntries.slice(-25)) {
      out.push({ type: 'room', id: `r_${r.id}`, timestamp: r.timestamp, data: r });
    }
    for (let i = 0; i < chatMessages.length; i++) {
      const c = chatMessages[i];
      const ts = (c as any).createdAt ? new Date((c as any).createdAt).getTime() : Date.now() - (chatMessages.length - i);
      out.push({ type: 'chat', id: c.id || `c_${i}_${c.userId}`, timestamp: ts, data: c });
    }
    return out.sort((a, b) => a.timestamp - b.timestamp).slice(-MAX_ITEMS);
  }, [globalItems, roomOnlyEntries, chatMessages]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setHasUnread(false);
    setIsAtBottom(true);
  }, []);

  useEffect(() => {
    if (isAtBottom) {
      scrollToBottom(true);
    } else {
      setHasUnread(true);
    }
  }, [allEntries.length, roomOnlyEntries.length, chatMessages.length, activeTab, isAtBottom, scrollToBottom]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
    setIsAtBottom(nearBottom);
    if (nearBottom) setHasUnread(false);
  };

  const handleGlobalCta = (ev: GlobalFeedMessage) => {
    if (ev.source === 'lucky_gift') {
      if (ev.roomId && String(ev.roomId) === String(roomId) && onOpenGiftTab) {
        onOpenGiftTab('lucky', ev.giftId);
        return;
      }
      if (ev.ctaTarget) {
        onMinimizeBeforeNavigate?.();
        navigate(ev.ctaTarget);
        return;
      }
      onOpenGiftTab?.('lucky', ev.giftId);
      return;
    }

    if (ev.ctaTarget) {
      onMinimizeBeforeNavigate?.();
      navigate(ev.ctaTarget);
    }
  };

  const renderGlobalRow = (ev: GlobalFeedMessage) => {
    const isFire = ev.source === 'host_milestone';
    const isLucky = ev.source === 'lucky_gift';
    return (
      <div
        key={ev.id}
        className={`rounded-xl px-2.5 py-1.5 backdrop-blur-md text-[12.5px] leading-snug border ${
          isFire
            ? 'bg-gradient-to-r from-orange-600/70 to-rose-600/65 border-orange-300/30 text-white'
            : isLucky
            ? 'bg-gradient-to-r from-emerald-950/75 to-teal-900/65 border-emerald-400/30 text-white'
            : 'bg-gradient-to-r from-amber-950/70 to-yellow-900/55 border-amber-400/30 text-amber-100'
        }`}
      >
        <div className="flex items-start gap-1.5">
          {isFire ? (
            <FireIcon className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          ) : isLucky ? (
            <SpeakerIcon className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-0.5" />
          ) : (
            <GiftIcon className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <span className="font-medium">{ev.message} </span>
            {ev.ctaLabel && (
              <button
                type="button"
                onClick={() => handleGlobalCta(ev)}
                className="font-bold text-amber-300 hover:underline inline ml-1"
              >
                {ev.ctaLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderChatRow = (msg: RoomMessage, key: string) => (
    <div key={key} className="rounded-xl px-2.5 py-1 bg-black/50 backdrop-blur-md border border-white/5 max-w-[96%]">
      <div className="text-[12px] leading-snug break-words">
        {msg.level != null && (
          <span className="inline-flex items-center justify-center bg-gradient-to-r from-pink-500 to-rose-500 text-white rounded px-1 text-[9px] font-black mr-1">
            Lv.{msg.level || 1}
          </span>
        )}
        <button
          type="button"
          onClick={() => msg.userId && onUserClick?.({ _id: msg.userId, nickname: msg.nickname, avatar: msg.avatar })}
          className="font-bold text-[#5EE7F0] mr-1 hover:underline text-left"
        >
          {msg.nickname || 'Guest'}:
        </button>
        <span className="text-white/95 font-medium">{msg.message}</span>
      </div>
    </div>
  );

  const renderRoomRow = (entry: (typeof roomOnlyEntries)[number]) => (
    <div
      key={entry.id}
      className={`rounded-xl px-2.5 py-1 backdrop-blur-md border text-[11px] leading-snug max-w-[96%] ${
        entry.kind === 'lucky_win'
          ? 'bg-amber-500/25 border-amber-400/30 text-amber-100'
          : entry.kind === 'join'
          ? 'bg-orange-500/35 border-orange-400/25 text-white'
          : 'bg-purple-500/30 border-pink-400/25 text-white'
      }`}
    >
      {entry.message}
    </div>
  );

  return (
    <div
      data-room-scrollable="true"
      className="relative flex gap-1.5 items-end w-[min(330px,78vw)] max-w-[330px] pointer-events-none"
    >
      {/* Left vertical tabs: All / Room / Chat */}
      <div className="flex flex-col gap-1 mb-1 pointer-events-auto shrink-0">
        {(['all', 'room', 'chat'] as const).map((tab) => {
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-full py-2 px-1 flex items-center justify-center transition-all ${
                active ? 'bg-[#5b5cff] shadow-md' : 'bg-black/45 hover:bg-black/65'
              }`}
            >
              <span
                className={`text-[9px] font-bold tracking-widest uppercase [writing-mode:vertical-lr] ${
                  active ? 'text-white' : 'text-white/60'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'room' ? 'Room' : 'Chat'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Scrollable feed */}
      <div className="relative flex-1 min-w-0 flex flex-col justify-end">
        <div
          ref={listRef}
          onScroll={handleScroll}
          data-room-scrollable="true"
          className="no-scrollbar flex flex-col gap-1.5 overflow-y-auto max-h-[32vh] w-full pr-1 pb-1 pointer-events-auto items-start text-left"
          aria-live="polite"
          aria-label={`${roomType} room chat`}
        >
          {activeTab === 'all' &&
            allEntries.map((item) => {
              if (item.type === 'global') return renderGlobalRow(item.data);
              if (item.type === 'room') return renderRoomRow(item.data);
              return renderChatRow(item.data, item.id);
            })}

          {activeTab === 'room' && roomOnlyEntries.map((entry) => renderRoomRow(entry))}

          {activeTab === 'chat' &&
            chatMessages.map((msg, i) => renderChatRow(msg, msg.id || `c_${i}_${msg.userId}`))}
        </div>

        {hasUnread && !isAtBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="pointer-events-auto self-start mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#5b5cff] text-white text-[10px] font-bold shadow-md"
          >
            New messages <ArrowDown className="w-2.5 h-2.5" />
          </button>
        )}
      </div>
    </div>
  );
};
