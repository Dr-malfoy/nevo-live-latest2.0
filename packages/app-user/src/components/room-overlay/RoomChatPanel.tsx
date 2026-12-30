import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PiArrowDownBold as ArrowDown } from 'react-icons/pi';
import { useAuthStore } from '../../stores';
import { getMediaUrl } from '../../lib/media';
import type { RoomMessage } from '../live/types';

export interface GlobalFeedMessage {
  id: string;
  source: 'lucky_gift' | 'lucky_spin' | 'aviator' | 'roulette' | 'teenpatti' | 'host_milestone' | 'system';
  message: string;
  highlightName?: string;
  highlights?: string[];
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
  level?: number;
  message: string;
  highlights?: string[];
  amount?: number;
  giftName?: string;
  giftIcon?: string;
  count?: number;
  recipientName?: string;
  timestamp: number;
}

interface RoomChatPanelProps {
  socket: any;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  hostNickname?: string;
  messages: RoomMessage[];
  initialGlobalFeed?: GlobalFeedMessage[];
  initialRoomEvents?: RoomSystemMessage[];
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
  onOpenGiftTab?: (tabSlug?: string, preselectGiftId?: string) => void;
  onMinimizeBeforeNavigate?: () => void;
}

type TabKey = 'all' | 'room' | 'chat';

const MAX_ITEMS = 100;
const EMPTY_GLOBAL: GlobalFeedMessage[] = [];
const EMPTY_ROOM: RoomSystemMessage[] = [];

function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(
  rawMessage: string,
  highlights?: string[],
  highlightName?: string
) {
  const cleanMsg = rawMessage.replace(/^[🔊🏆📢]\s*/u, '').trim();
  if (!cleanMsg) return null;

  const explicitTokens = new Set<string>();
  if (highlightName?.trim()) explicitTokens.add(highlightName.trim());
  if (Array.isArray(highlights)) {
    for (const h of highlights) {
      if (typeof h === 'string' && h.trim()) explicitTokens.add(h.trim());
    }
  }

  const sortedExplicit = Array.from(explicitTokens)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);

  const fallbackPatterns = [
    'Level\\s+\\d+',
    '\\d[\\d,.]*\\s*(?:diamonds?|points?|coins?|x)\\b',
    '\\d[\\d,.]*\\s*💎',
    '(?:Rank\\s*#?\\d+|Top\\s*\\d+|#\\d+)',
    '\\b(?:Aviator|Roulette|Teen Patti|Lucky Spin)\\b',
    'Flower|Egg|PK',
  ];

  const patternParts = [...sortedExplicit, ...fallbackPatterns];
  const combinedRegex = new RegExp(`(${patternParts.join('|')})`, 'gi');
  const parts = cleanMsg.split(combinedRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    const isMatch = idx % 2 === 1;
    return isMatch ? (
      <span key={idx} className="text-amber-300 font-semibold">
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    );
  });
}

function renderChatTextWithMentions(message: string) {
  const parts = message.split(/(@[\w.-]+)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span key={idx} className="text-amber-300 font-bold">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function parseGiftDetailsFromMessage(entry: {
  nickname?: string;
  message: string;
  giftName?: string;
  giftIcon?: string;
  count?: number;
  recipientName?: string;
}) {
  if (entry.giftName) {
    return {
      senderName: entry.nickname || 'Guest',
      giftName: entry.giftName,
      giftIcon: entry.giftIcon,
      count: entry.count || 1,
      recipientName: entry.recipientName,
    };
  }

  // Parse patterns like "Alice sent 5x Rose to Bob" or "Alice sent Rose ×5"
  const match = entry.message.match(/^(.+?)\s+sent\s+(?:(\d+)x\s+)?(.+?)(?:\s+[×x](\d+))?(?:\s+to\s+(.+))?$/i);
  if (match) {
    return {
      senderName: entry.nickname || match[1].trim(),
      count: Number(match[2] || match[4] || entry.count || 1),
      giftName: match[3].trim(),
      giftIcon: entry.giftIcon,
      recipientName: entry.recipientName || (match[5] ? match[5].trim() : undefined),
    };
  }

  return {
    senderName: entry.nickname || 'Guest',
    giftName: 'a gift',
    giftIcon: entry.giftIcon,
    count: entry.count || 1,
    recipientName: entry.recipientName,
  };
}

export const RoomChatPanel = ({
  socket,
  roomType,
  roomId,
  hostNickname,
  messages,
  initialGlobalFeed = EMPTY_GLOBAL,
  initialRoomEvents = EMPTY_ROOM,
  onUserClick,
  onOpenGiftTab,
  onMinimizeBeforeNavigate,
}: RoomChatPanelProps) => {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [globalItems, setGlobalItems] = useState<GlobalFeedMessage[]>([]);
  const [roomEvents, setRoomEvents] = useState<RoomSystemMessage[]>([]);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [hasUnread, setHasUnread] = useState(false);
  const [pkEntryTimestamp, setPkEntryTimestamp] = useState<number>(() => Date.now());
  const [showEntryNotice, setShowEntryNotice] = useState(true);
  const [dismissedRoomIds, setDismissedRoomIds] = useState<Set<string>>(() => new Set());
  const [isLoadingGlobal, setIsLoadingGlobal] = useState(true);

  const listRef = useRef<HTMLDivElement>(null);
  const globalTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const roomTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const scrollStateRef = useRef<Record<TabKey, { scrollTop: number; isAtBottom: boolean }>>({
    all: { scrollTop: 0, isAtBottom: true },
    room: { scrollTop: 0, isAtBottom: true },
    chat: { scrollTop: 0, isAtBottom: true },
  });
  const justSwitchedTabRef = useRef(false);

  // Reset buffers on room change, show entry prompt & skeleton briefly
  useEffect(() => {
    setGlobalItems([]);
    setRoomEvents([]);
    setPkEntryTimestamp(Date.now());
    setShowEntryNotice(true);
    setIsLoadingGlobal(true);

    const entryTimer = setTimeout(() => setShowEntryNotice(false), 2000);
    const skeletonTimer = setTimeout(() => setIsLoadingGlobal(false), 900);
    return () => {
      clearTimeout(entryTimer);
      clearTimeout(skeletonTimer);
    };
  }, [roomType, roomId]);

  useEffect(() => {
    if (initialGlobalFeed.length > 0) {
      setIsLoadingGlobal(false);
    }
  }, [initialGlobalFeed]);

  // Listen to socket global:feed-event and scoped room:system-event
  useEffect(() => {
    if (!socket) return;

    const onGlobalFeed = (ev: GlobalFeedMessage) => {
      if (!ev?.id) return;
      setGlobalItems((prev) => {
        if (prev.some((item) => item.id === ev.id)) return prev;
        return [...prev.slice(-(MAX_ITEMS - 1)), ev];
      });
    };

    const onRoomSystem = (ev: RoomSystemMessage) => {
      if (!ev?.id) return;
      if (roomId && ev.roomId && String(ev.roomId) !== String(roomId)) return;
      setRoomEvents((prev) => {
        if (prev.some((item) => item.id === ev.id)) return prev;
        return [...prev.slice(-(MAX_ITEMS - 1)), ev];
      });
    };

    socket.on('global:feed-event', onGlobalFeed);
    socket.on('room:system-event', onRoomSystem);
    return () => {
      socket.off('global:feed-event', onGlobalFeed);
      socket.off('room:system-event', onRoomSystem);
    };
  }, [socket, roomId]);

  // Auto-remove GLOBAL messages after 2 seconds (2000ms)
  useEffect(() => {
    for (const item of globalItems) {
      if (!item?.id || globalTimersRef.current.has(item.id)) continue;
      const timer = setTimeout(() => {
        setGlobalItems((prev) => prev.filter((g) => g.id !== item.id));
        globalTimersRef.current.delete(item.id);
      }, 2000);
      globalTimersRef.current.set(item.id, timer);
    }
  }, [globalItems]);

  // Clean up GLOBAL and room notification timers on unmount
  useEffect(() => {
    const gTimers = globalTimersRef.current;
    const rTimers = roomTimersRef.current;
    return () => {
      gTimers.forEach((t) => clearTimeout(t));
      gTimers.clear();
      rTimers.forEach((t) => clearTimeout(t));
      rTimers.clear();
    };
  }, []);

  const pkEntryNotice = useMemo<RoomSystemMessage>(() => {
    if (roomType === 'pk') {
      return {
        id: `pk_entry_prompt_${roomId || 'active'}`,
        roomType: 'pk',
        roomId: roomId || 'active',
        kind: 'system',
        message: '🔊 Click the Flower or Egg button to help your host win the PK!',
        highlights: ['Flower', 'Egg', 'PK'],
        timestamp: pkEntryTimestamp,
      };
    }

    const userName = (currentUser?.nickname || 'Guest').trim();
    const roomLabel = roomType === 'party' ? 'Party Room' : 'Live Room';
    const cleanHost = (hostNickname || '').trim();
    const message = cleanHost
      ? `🔊 Welcome ${userName} to ${cleanHost}'s ${roomLabel}!`
      : `🔊 Welcome ${userName} to the ${roomLabel}!`;
    const highlights = [userName, ...(cleanHost ? [cleanHost] : []), roomLabel];

    return {
      id: `room_welcome_${roomType}_${roomId || 'active'}`,
      roomType,
      roomId: roomId || 'active',
      kind: 'system',
      message,
      highlights,
      timestamp: pkEntryTimestamp,
    };
  }, [roomType, roomId, pkEntryTimestamp, currentUser?.nickname, hostNickname]);

  const chatMessages = useMemo(() => {
    return messages
      .filter((m) => m.kind !== 'join' && !m.isGift && !m.gift)
      .slice(-MAX_ITEMS);
  }, [messages]);

  const legacyGiftMessages = useMemo(() => {
    return messages
      .filter((m) => m.isGift || !!m.gift)
      .map((m, idx) => ({
        id: m.id || `gift_${idx}_${m.userId || 'x'}`,
        kind: 'gift' as const,
        userId: m.userId,
        nickname: m.nickname,
        avatar: m.avatar,
        level: m.level,
        giftName: typeof m.gift === 'object' ? (m.gift as any)?.name || 'Gift' : m.gift || 'Gift',
        giftIcon: typeof m.gift === 'object' ? (m.gift as any)?.icon : undefined,
        count: m.count || 1,
        message: `${m.nickname || 'Guest'} sent ${
          typeof m.gift === 'object' ? (m.gift as any)?.name || 'Gift' : m.gift || 'Gift'
        } ×${m.count || 1}`,
        timestamp: (m as any).createdAt ? new Date((m as any).createdAt).getTime() : idx,
      }));
  }, [messages]);

  const roomOnlyEntries = useMemo(() => {
    const legacyJoins = messages
      .filter((m) => m.kind === 'join')
      .map((m, idx) => ({
        id: m.id || `join_${idx}_${m.userId || 'x'}`,
        kind: 'join' as const,
        userId: m.userId,
        nickname: m.nickname,
        avatar: m.avatar,
        highlights: m.nickname ? [m.nickname] : undefined,
        message: `${m.nickname || 'Guest'} joined the room`,
        timestamp: (m as any).createdAt ? new Date((m as any).createdAt).getTime() : idx,
      }));

    const combined = [
      ...legacyJoins,
      ...legacyGiftMessages,
      ...roomEvents.map((e) => ({
        id: e.id,
        kind: e.kind,
        userId: e.userId,
        nickname: e.nickname,
        avatar: e.avatar,
        level: e.level,
        highlights: e.highlights || (e.nickname ? [e.nickname] : undefined),
        giftName: e.giftName,
        giftIcon: e.giftIcon,
        count: e.count,
        recipientName: e.recipientName,
        message: e.message,
        timestamp: e.timestamp,
      })),
    ];
    return combined.filter((item) => !dismissedRoomIds.has(item.id)).slice(-MAX_ITEMS);
  }, [messages, legacyGiftMessages, roomEvents, dismissedRoomIds]);

  // Auto-remove all non-chat notifications (room events, gifts, joins) after 2 seconds (2000ms)
  useEffect(() => {
    for (const item of roomOnlyEntries) {
      if (!item?.id || roomTimersRef.current.has(item.id)) continue;
      const timer = setTimeout(() => {
        setRoomEvents((prev) => prev.filter((e) => e.id !== item.id));
        setDismissedRoomIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          return next;
        });
        roomTimersRef.current.delete(item.id);
      }, 2000);
      roomTimersRef.current.set(item.id, timer);
    }
  }, [roomOnlyEntries]);

  type FeedEntry =
    | { type: 'global'; id: string; timestamp: number; data: GlobalFeedMessage }
    | { type: 'gift'; id: string; timestamp: number; data: (typeof roomOnlyEntries)[number] }
    | { type: 'system'; id: string; timestamp: number; data: (typeof roomOnlyEntries)[number] }
    | { type: 'chat'; id: string; timestamp: number; data: RoomMessage };

  // Room Tab: Room system alerts & gifts + PK/Room entry notice (NO Global broadcasts)
  const roomTabEntries = useMemo(() => {
    const out: FeedEntry[] = [];
    for (const r of roomOnlyEntries.slice(-60)) {
      out.push({
        type: r.kind === 'gift' ? 'gift' : 'system',
        id: `r_${r.id}`,
        timestamp: r.timestamp,
        data: r,
      });
    }
    if (showEntryNotice) {
      out.push({
        type: 'system',
        id: pkEntryNotice.id,
        timestamp: pkEntryNotice.timestamp,
        data: {
          id: pkEntryNotice.id,
          kind: 'system',
          userId: undefined,
          nickname: undefined,
          avatar: undefined,
          highlights: pkEntryNotice.highlights,
          message: pkEntryNotice.message,
          timestamp: pkEntryNotice.timestamp,
        },
      });
    }
    return out.sort((a, b) => a.timestamp - b.timestamp).slice(-MAX_ITEMS);
  }, [roomOnlyEntries, pkEntryNotice, showEntryNotice]);

  // Chat Tab: Regular user chats + gift cards + PK/Room entry notice (NO Global broadcasts)
  const chatTabEntries = useMemo(() => {
    const out: FeedEntry[] = [];
    for (let i = 0; i < chatMessages.length; i++) {
      const c = chatMessages[i];
      const ts = (c as any).createdAt
        ? new Date((c as any).createdAt).getTime()
        : Date.now() - (chatMessages.length - i);
      out.push({ type: 'chat', id: c.id || `c_${i}_${c.userId}`, timestamp: ts, data: c });
    }
    for (const g of legacyGiftMessages.filter((x) => !dismissedRoomIds.has(x.id)).slice(-25)) {
      out.push({ type: 'gift', id: `cg_${g.id}`, timestamp: g.timestamp, data: g });
    }
    if (showEntryNotice) {
      out.push({
        type: 'system',
        id: pkEntryNotice.id,
        timestamp: pkEntryNotice.timestamp,
        data: {
          id: pkEntryNotice.id,
          kind: 'system',
          userId: undefined,
          nickname: undefined,
          avatar: undefined,
          highlights: pkEntryNotice.highlights,
          message: pkEntryNotice.message,
          timestamp: pkEntryNotice.timestamp,
        },
      });
    }
    return out.sort((a, b) => a.timestamp - b.timestamp).slice(-MAX_ITEMS);
  }, [chatMessages, legacyGiftMessages, dismissedRoomIds, pkEntryNotice, showEntryNotice]);

  // All Tab: Global broadcasts + Room system/gifts + User chats + PK/Room entry notice
  const allEntries = useMemo(() => {
    const out: FeedEntry[] = [];
    for (const g of globalItems.slice(-25)) {
      out.push({ type: 'global', id: `g_${g.id}`, timestamp: g.timestamp, data: g });
    }
    for (const r of roomOnlyEntries.slice(-25)) {
      out.push({
        type: r.kind === 'gift' ? 'gift' : 'system',
        id: `r_${r.id}`,
        timestamp: r.timestamp,
        data: r,
      });
    }
    for (let i = 0; i < chatMessages.length; i++) {
      const c = chatMessages[i];
      const ts = (c as any).createdAt
        ? new Date((c as any).createdAt).getTime()
        : Date.now() - (chatMessages.length - i);
      out.push({ type: 'chat', id: c.id || `c_${i}_${c.userId}`, timestamp: ts, data: c });
    }
    if (showEntryNotice) {
      out.push({
        type: 'system',
        id: pkEntryNotice.id,
        timestamp: pkEntryNotice.timestamp,
        data: {
          id: pkEntryNotice.id,
          kind: 'system',
          userId: undefined,
          nickname: undefined,
          avatar: undefined,
          highlights: pkEntryNotice.highlights,
          message: pkEntryNotice.message,
          timestamp: pkEntryNotice.timestamp,
        },
      });
    }
    return out.sort((a, b) => a.timestamp - b.timestamp).slice(-MAX_ITEMS);
  }, [globalItems, roomOnlyEntries, chatMessages, pkEntryNotice, showEntryNotice]);

  const scrollToBottom = useCallback(
    (smooth = true) => {
      const el = listRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
      scrollStateRef.current[activeTab] = { scrollTop: el.scrollHeight, isAtBottom: true };
      setHasUnread(false);
      setIsAtBottom(true);
    },
    [activeTab]
  );

  // Restore scroll position cleanly when switching tabs
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || !justSwitchedTabRef.current) return;
    justSwitchedTabRef.current = false;
    const saved = scrollStateRef.current[activeTab];
    if (saved.isAtBottom) {
      el.scrollTop = el.scrollHeight;
      setIsAtBottom(true);
      setHasUnread(false);
    } else {
      el.scrollTop = saved.scrollTop;
      setIsAtBottom(false);
    }
  }, [activeTab]);

  // Auto-scroll when new messages arrive and user is at bottom
  useEffect(() => {
    if (justSwitchedTabRef.current) return;
    if (isAtBottom) {
      scrollToBottom(true);
    } else {
      setHasUnread(true);
    }
  }, [allEntries.length, roomTabEntries.length, chatTabEntries.length, isAtBottom, scrollToBottom]);

  const handleTabChange = (nextTab: TabKey) => {
    if (nextTab === activeTab) return;
    const el = listRef.current;
    if (el) {
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
      scrollStateRef.current[activeTab] = {
        scrollTop: el.scrollTop,
        isAtBottom: nearBottom,
      };
    }
    justSwitchedTabRef.current = true;
    setActiveTab(nextTab);
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
    scrollStateRef.current[activeTab] = {
      scrollTop: el.scrollTop,
      isAtBottom: nearBottom,
    };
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

  // 1. Attractive Gift Notification Card (type: "gift")
  const renderGiftRow = (entry: (typeof roomOnlyEntries)[number], key: string) => {
    const { senderName, giftName, giftIcon, count, recipientName } = parseGiftDetailsFromMessage(entry);
    const isImageIcon =
      typeof giftIcon === 'string' &&
      (giftIcon.startsWith('http') || giftIcon.startsWith('/') || giftIcon.startsWith('data:'));

    return (
      <div
        key={key}
        className="animate-fade-in transition-all duration-300 bg-gradient-to-r from-purple-900/75 via-fuchsia-900/65 to-amber-900/50 backdrop-blur-md border border-pink-400/35 rounded-2xl px-3 py-2 mb-1.5 shadow-sm flex items-center justify-between gap-2 w-full max-w-[98%]"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isImageIcon ? (
            <img
              src={getMediaUrl(giftIcon)}
              alt={giftName}
              className="w-7 h-7 object-contain shrink-0 drop-shadow"
            />
          ) : (
            <span className="text-xl leading-none shrink-0" aria-hidden="true">
              {giftIcon || '🎁'}
            </span>
          )}
          <div className="text-[14.5px] leading-snug break-words min-w-0">
            {entry.level != null && (
              <span className="inline-flex items-center justify-center bg-gradient-to-r from-amber-500 to-rose-500 text-white rounded px-1.5 py-0.5 text-[10px] font-black mr-1.5 align-middle shadow-xs">
                Lv.{entry.level || 1}
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                entry.userId &&
                onUserClick?.({ _id: entry.userId, nickname: senderName, avatar: entry.avatar })
              }
              className="text-amber-300 font-bold hover:underline text-left"
            >
              {senderName}
            </button>
            <span className="text-pink-100/90"> sent </span>
            <span className="text-pink-200 font-semibold">{giftName}</span>
            {(roomType === 'party' || recipientName) && recipientName && (
              <span className="text-amber-200 font-semibold"> to @{recipientName}</span>
            )}
          </div>
        </div>
        <span className="bg-gradient-to-r from-amber-400 to-orange-500 text-black font-extrabold text-xs px-2 py-0.5 rounded-full shadow shrink-0">
          x{count}
        </span>
      </div>
    );
  };

  // 2. Regular User Text Chat (type: "chat")
  const renderChatRow = (msg: RoomMessage, key: string) => {
    const isSystemChat = msg.userId === 'system' || msg.kind === 'system';
    if (isSystemChat) {
      return (
        <div
          key={key}
          className="bg-sky-950/55 backdrop-blur-sm border border-sky-400/25 rounded-xl px-3 py-1.5 mb-1.5 flex items-start gap-2 max-w-[98%] shadow-sm"
        >
          <span className="shrink-0 select-none text-[14.5px]" aria-hidden="true">
            🔊
          </span>
          <div className="text-[14.5px] leading-snug text-sky-200 break-words">
            {renderHighlightedText(msg.message)}
          </div>
        </div>
      );
    }

    const myId = currentUser?._id ? String(currentUser._id) : '';
    const myNick = (currentUser?.nickname || '').trim();
    const isMentioned =
      Boolean(myId && msg.mentions?.includes(myId)) ||
      Boolean(myNick && new RegExp(`@${escapeRegExp(myNick)}\\b`, 'i').test(msg.message || ''));

    return (
      <div
        key={key}
        className={`bg-black/40 backdrop-blur-sm border border-white/10 rounded-xl px-3 py-1.5 mb-1.5 max-w-[98%] shadow-sm ${
          isMentioned ? 'ring-1 ring-amber-400/60 bg-amber-500/15 shadow-[0_0_12px_rgba(251,191,36,0.2)]' : ''
        }`}
      >
        <div className="text-[14.5px] leading-snug break-words">
          {msg.level != null && (
            <span className="inline-flex items-center justify-center bg-gradient-to-r from-amber-500 to-rose-500 text-white rounded px-1.5 py-0.5 text-[10px] font-black mr-1.5 align-middle shadow-xs">
              Lv.{msg.level || 1}
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              msg.userId &&
              onUserClick?.({ _id: msg.userId, nickname: msg.nickname, avatar: msg.avatar })
            }
            className="font-semibold text-sky-300 hover:underline text-left"
          >
            {msg.nickname || 'Guest'}
          </button>
          <span className="text-sky-300 font-semibold">: </span>
          <span className="text-white font-normal">
            {renderChatTextWithMentions(msg.message || '')}
          </span>
        </div>
      </div>
    );
  };

  // 3. Room System & Entry Notices (type: "system")
  const renderSystemRow = (entry: (typeof roomOnlyEntries)[number], key: string) => (
    <div
      key={key}
      className="bg-sky-950/55 backdrop-blur-sm border border-sky-400/25 rounded-xl px-3 py-1.5 mb-1.5 flex items-start gap-2 max-w-[98%] shadow-sm"
    >
      <span className="shrink-0 select-none text-[14.5px]" aria-hidden="true">
        🔊
      </span>
      <div className="text-[14.5px] leading-snug text-sky-200 break-words">
        {renderHighlightedText(entry.message, entry.highlights, entry.nickname)}
      </div>
    </div>
  );

  // 4. Global Announcements Exclusively in All Tab (type: "global")
  const renderGlobalRow = (ev: GlobalFeedMessage, key: string) => {
    const isTrophy =
      ev.source === 'aviator' ||
      ev.source === 'roulette' ||
      ev.source === 'teenpatti' ||
      ev.source === 'lucky_spin';

    return (
      <div
        key={key}
        className="bg-gradient-to-r from-amber-950/80 via-yellow-900/60 to-amber-950/80 backdrop-blur-md border border-amber-400/50 rounded-xl px-3 py-2 mb-1.5 max-w-[98%] shadow-sm"
      >
        <div className="flex items-start gap-2">
          <span className="shrink-0 select-none text-[14.5px]" aria-hidden="true">
            {isTrophy ? '🏆' : '📢'}
          </span>
          <div className="flex-1 min-w-0 text-[14.5px] leading-snug text-amber-100 break-words">
            <span className="inline-block align-middle mr-1.5 bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded">
              GLOBAL
            </span>
            {renderHighlightedText(ev.message, ev.highlights, ev.highlightName)}
            {ev.ctaLabel && (
              <button
                type="button"
                onClick={() => handleGlobalCta(ev)}
                className="font-semibold text-amber-300 hover:underline inline ml-1.5"
              >
                {ev.ctaLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const currentEntries =
    activeTab === 'all' ? allEntries : activeTab === 'room' ? roomTabEntries : chatTabEntries;

  return (
    <div
      data-room-scrollable="true"
      className={`relative flex gap-2 items-end w-[min(370px,86vw)] max-w-[370px] pointer-events-none ${
        roomType === 'pk' ? 'h-full max-h-full min-h-0' : ''
      }`}
    >
      {/* Left vertical tabs: All / Room / Chat */}
      <div className="flex flex-col gap-3 mb-2 pointer-events-auto shrink-0">
        {(['all', 'room', 'chat'] as const).map((tab) => {
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabChange(tab)}
              className={`rounded-full py-2 px-1 flex items-center justify-center transition-all ${
                active ? 'bg-[#5b5cff] shadow-md' : 'bg-black/45 hover:bg-black/65'
              }`}
            >
              <span
                className={`text-[11px] font-['Roboto',sans-serif] font-bold tracking-widest uppercase [writing-mode:vertical-lr] ${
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
      <div className={`relative flex-1 min-w-0 flex flex-col justify-end ${roomType === 'pk' ? 'h-full max-h-full min-h-0' : ''}`}>
        <div
          ref={listRef}
          onScroll={handleScroll}
          data-room-scrollable="true"
          className={`no-scrollbar flex flex-col overflow-y-auto w-full pr-1 pb-1 pointer-events-auto items-start text-left [mask-image:linear-gradient(to_bottom,transparent_0%,black_15%,black_100%)] ${
            roomType === 'pk' ? 'max-h-full pt-2' : 'max-h-[38vh] pt-4'
          }`}
          aria-live="polite"
          aria-label={`${roomType} room chat`}
        >
          {activeTab === 'all' && isLoadingGlobal && globalItems.length === 0 && (
            <div className="animate-pulse bg-amber-950/50 backdrop-blur-md border border-amber-400/25 rounded-xl px-3 py-2 mb-1.5 w-full max-w-[98%] shadow-sm">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-amber-400/30 shrink-0" />
                <div className="h-3 w-12 rounded bg-amber-400/30 shrink-0" />
                <div className="h-3.5 flex-1 rounded bg-amber-200/20" />
              </div>
            </div>
          )}
          {currentEntries.map((item) => {
            if (item.type === 'global') return renderGlobalRow(item.data, item.id);
            if (item.type === 'gift') return renderGiftRow(item.data, item.id);
            if (item.type === 'system') return renderSystemRow(item.data, item.id);
            return renderChatRow(item.data, item.id);
          })}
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
