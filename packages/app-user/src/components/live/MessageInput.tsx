import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PiPaperPlaneRightFill as Send, PiSmileyFill as Smile, PiXBold as CloseIcon } from 'react-icons/pi';
import { roomOverlayApi } from '../../api/roomOverlay.api';
import { getMediaUrl } from '../../lib/media';

const POPULAR_EMOJIS = [
  '❤️', '🔥', '👏', '😍', '😂', '🎉',
  '✨', '💎', '🚀', '👑', '💯', '🌹',
  '🥰', '😎', '🙌', '🥳', '🤩', '👍',
  '🙏', '💪', '💖', '⭐', '🎈', '⚡',
];

export interface MentionUser {
  _id: string;
  nickname: string;
  avatar?: string;
}

interface MessageInputProps {
  onSend: (message: string, mentions?: string[]) => void;
  autoFocus?: boolean;
  onClose?: () => void;
  mentionUsers?: MentionUser[];
  socket?: any;
  roomType?: 'live' | 'party' | 'pk';
  roomId?: string;
  placeholder?: string;
}

export const MessageInput = ({
  onSend,
  autoFocus = false,
  onClose,
  mentionUsers = [],
  socket,
  roomType,
  roomId,
  placeholder = 'Say something...',
}: MessageInputProps) => {
  const [input, setInput] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [focused, setFocused] = useState(false);
  const [roomViewers, setRoomViewers] = useState<MentionUser[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIndex, setMentionStartIndex] = useState<number | null>(null);
  const [activeMentionIdx, setActiveMentionIdx] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const selectedMentionsRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => {
        inputRef.current?.focus();
      }, 40);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  // Fetch room viewers for @mention autocomplete and keep updated via socket
  useEffect(() => {
    if (!roomType || !roomId) return;
    let active = true;
    roomOverlayApi
      .getState(roomType, roomId)
      .then(({ data }) => {
        if (!active || !data?.success || !data?.data?.viewers) return;
        const list = (data.data.viewers as any[])
          .filter((v) => v && (v._id || v.userId) && v.nickname)
          .map((v) => ({
            _id: String(v._id || v.userId),
            nickname: String(v.nickname),
            avatar: v.avatar,
          }));
        setRoomViewers(list);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [roomType, roomId]);

  useEffect(() => {
    if (!socket) return;
    const onViewers = (payload: { viewers?: any[] }) => {
      if (!Array.isArray(payload?.viewers)) return;
      const list = payload.viewers
        .filter((v) => v && (v._id || v.userId) && v.nickname)
        .map((v) => ({
          _id: String(v._id || v.userId),
          nickname: String(v.nickname),
          avatar: v.avatar,
        }));
      setRoomViewers(list);
    };
    socket.on('room:viewers-update', onViewers);
    return () => {
      socket.off('room:viewers-update', onViewers);
    };
  }, [socket]);

  const allCandidates = useMemo(() => {
    const byId = new Map<string, MentionUser>();
    for (const u of [...mentionUsers, ...roomViewers]) {
      if (!u?._id || !u?.nickname?.trim()) continue;
      const id = String(u._id);
      if (!byId.has(id)) {
        byId.set(id, { _id: id, nickname: u.nickname.trim(), avatar: u.avatar });
      }
    }
    return Array.from(byId.values());
  }, [mentionUsers, roomViewers]);

  const filteredCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    return allCandidates
      .filter((u) => !q || u.nickname.toLowerCase().includes(q))
      .slice(0, 8);
  }, [allCandidates, mentionQuery]);

  useEffect(() => {
    setActiveMentionIdx(0);
  }, [mentionQuery, filteredCandidates.length]);

  const updateMentionTrigger = (val: string, cursorPos: number) => {
    const slice = val.slice(0, cursorPos);
    const match = slice.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      const query = match[1];
      setMentionQuery(query);
      setMentionStartIndex(cursorPos - query.length - 1);
    } else {
      setMentionQuery(null);
      setMentionStartIndex(null);
    }
  };

  const selectMention = (candidate: MentionUser) => {
    const startIdx = mentionStartIndex;
    const queryLen = mentionQuery !== null ? mentionQuery.length + 1 : 0;
    if (startIdx === null) return;

    const before = input.slice(0, startIdx);
    const after = input.slice(startIdx + queryLen);
    const inserted = `@${candidate.nickname} `;
    const nextVal = `${before}${inserted}${after.replace(/^\s+/, '')}`;

    selectedMentionsRef.current.set(candidate.nickname.toLowerCase(), candidate._id);
    setInput(nextVal);
    setMentionQuery(null);
    setMentionStartIndex(null);

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        const pos = before.length + inserted.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const extractMentions = (text: string): string[] => {
    const ids = new Set<string>();
    const matches = text.match(/@([\w.-]+)/g) || [];
    for (const token of matches) {
      const nick = token.slice(1).toLowerCase();
      const mapped = selectedMentionsRef.current.get(nick);
      if (mapped) {
        ids.add(mapped);
        continue;
      }
      const found = allCandidates.find((c) => c.nickname.toLowerCase() === nick);
      if (found) ids.add(found._id);
    }
    return Array.from(ids);
  };

  const submit = () => {
    const cleanText = input.trim();
    if (!cleanText) return;
    const mentions = extractMentions(cleanText);
    onSend(cleanText, mentions.length > 0 ? mentions : undefined);
    setInput('');
    setShowEmoji(false);
    setMentionQuery(null);
    setMentionStartIndex(null);
    selectedMentionsRef.current.clear();
    onClose?.();
  };

  const insertEmoji = (e: string) => {
    setInput((v) => v + e);
  };

  const showMentionList = mentionQuery !== null && filteredCandidates.length > 0;

  return (
    <div className="relative flex items-center w-full min-w-0">
      {/* Floating @mention Autocomplete List */}
      <AnimatePresence>
        {showMentionList && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute bottom-full left-0 right-0 mb-2 z-50 max-h-48 overflow-y-auto no-scrollbar rounded-2xl bg-[#161426]/95 border border-white/15 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.75)] p-1.5"
            role="listbox"
            aria-label="Mention user"
          >
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
              Mention user in room
            </div>
            {filteredCandidates.map((candidate, idx) => {
              const isSelected = idx === activeMentionIdx;
              const avatarUrl = candidate.avatar ? getMediaUrl(candidate.avatar) : '';
              return (
                <button
                  key={candidate._id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectMention(candidate);
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-left transition-colors ${
                    isSelected ? 'bg-[#5b5cff]/35 text-white' : 'hover:bg-white/10 text-white/90'
                  }`}
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={candidate.nickname}
                      className="w-6 h-6 rounded-full object-cover shrink-0 border border-white/15"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {candidate.nickname.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="text-sm font-medium truncate flex-1">{candidate.nickname}</span>
                  <span className="text-xs text-sky-300 font-semibold shrink-0">@{candidate.nickname}</span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input container */}
      <div
        className={`flex items-center gap-1 sm:gap-1.5 px-2 py-1 sm:py-1.5 w-full min-w-0 rounded-full bg-black/45 border backdrop-blur-md transition-all shadow-lg ${
          focused || showEmoji ? 'border-pink-500/50 shadow-[0_0_12px_rgba(244,63,94,0.3)] bg-black/65' : 'border-white/15'
        }`}
      >
        <button
          type="button"
          onClick={() => setShowEmoji((s) => !s)}
          aria-label="Emoji picker"
          aria-expanded={showEmoji}
          className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-full hover:bg-white/10 active:scale-95 transition-all shrink-0 text-amber-300"
        >
          <Smile className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow" />
        </button>

        <input
          ref={inputRef}
          value={input}
          onChange={(e) => {
            const val = e.target.value;
            setInput(val);
            updateMentionTrigger(val, e.target.selectionStart ?? val.length);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setTimeout(() => setMentionQuery(null), 120);
          }}
          onKeyDown={(e) => {
            if (showMentionList) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveMentionIdx((i) => (i + 1) % filteredCandidates.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveMentionIdx((i) => (i - 1 + filteredCandidates.length) % filteredCandidates.length);
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                const chosen = filteredCandidates[activeMentionIdx];
                if (chosen) selectMention(chosen);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setMentionQuery(null);
                return;
              }
            }
            if (e.key === 'Enter') submit();
            else if (e.key === 'Escape') onClose?.();
          }}
          placeholder={placeholder}
          aria-label="Message"
          className="flex-1 min-w-0 bg-transparent outline-none text-xs sm:text-sm placeholder-white/40 text-white"
        />

        <motion.button
          type="button"
          onClick={submit}
          whileTap={{ scale: 0.88 }}
          aria-label="Send message"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-brand-primary flex items-center justify-center text-white disabled:opacity-30 disabled:pointer-events-none shadow-md shrink-0 active:scale-95 transition-all"
          disabled={!input.trim()}
        >
          <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </motion.button>
      </div>

      {/* Floating Responsive Emoji Picker */}
      <AnimatePresence>
        {showEmoji && (
          <>
            {/* Backdrop click-outside listener to close */}
            <div
              className="fixed inset-0 z-40 bg-black/10"
              onClick={() => setShowEmoji(false)}
            />

            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.95 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="fixed bottom-16 left-3 right-3 sm:left-4 sm:right-auto sm:w-[320px] max-w-[340px] z-50 bg-[#161426]/95 border border-white/15 rounded-2xl p-3 shadow-[0_12px_40px_rgba(0,0,0,0.85)] backdrop-blur-2xl text-white"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-2 border-b border-white/10 mb-2">
                <span className="text-[11px] font-bold text-white/70 uppercase tracking-wider flex items-center gap-1.5">
                  <span>Reactions & Emojis</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowEmoji(false)}
                  className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/60 hover:text-white transition-colors"
                >
                  <CloseIcon className="w-3 h-3" />
                </button>
              </div>

              {/* Emoji Grid */}
              <div className="grid grid-cols-6 gap-1.5 sm:gap-2 max-h-48 overflow-y-auto no-scrollbar">
                {POPULAR_EMOJIS.map((e) => (
                  <motion.button
                    type="button"
                    key={e}
                    whileTap={{ scale: 0.85 }}
                    onClick={() => insertEmoji(e)}
                    className="w-9 h-9 sm:w-10 sm:h-10 text-xl flex items-center justify-center rounded-xl hover:bg-white/10 active:bg-white/20 transition-all select-none"
                    aria-label={`Emoji ${e}`}
                  >
                    {e}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
