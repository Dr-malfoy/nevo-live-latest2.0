// Compact "recent numbers" strip — always visible above the betting board.
// Mirrors the classic roulette history ribbon: color-coded winning numbers
// in a horizontally scrollable row.

import React, { memo, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { rouletteApi } from '../../../api';
import type { RouletteHistoryEntry } from '../../../types/roulette';
import { colorOf } from '../utils/wheel';
import { wheelLabel } from '../utils/wheel';

const DOT: Record<string, string> = {
  red: 'bg-gradient-to-b from-red-500 to-red-700',
  black: 'bg-gradient-to-b from-zinc-600 to-zinc-900',
  green: 'bg-gradient-to-b from-emerald-500 to-emerald-700',
};

const RecentNumbersInner = () => {
  const [history, setHistory] = useState<RouletteHistoryEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  });

  useEffect(() => {
    let alive = true;
    rouletteApi
      .getHistory({ page: 1, limit: 25 })
      .then(({ data }) => {
        if (alive && data.success && Array.isArray(data.data)) setHistory(data.data.slice(0, 25));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    dragRef.current = { active: true, startX: e.pageX - el.offsetLeft, scrollLeft: el.scrollLeft };
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!dragRef.current.active || !el) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    el.scrollLeft = dragRef.current.scrollLeft - (x - dragRef.current.startX);
  };

  const stopDrag = () => {
    dragRef.current.active = false;
  };

  return (
    <div className="roulette-glass p-2.5 w-full max-w-full min-w-0 overflow-hidden">
      <p className="text-[10px] font-bold text-dark-400 uppercase tracking-wider mb-1.5">Recent Numbers</p>
      <div
        ref={scrollRef}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        className="w-full max-w-full overflow-x-auto overflow-y-hidden flex items-center gap-1.5 py-1 px-1 touch-pan-x no-scrollbar cursor-grab active:cursor-grabbing select-none"
      >
        {history.length === 0 ? (
          <p className="text-[11px] text-dark-500">Waiting for results…</p>
        ) : (
          history.map((h, i) => {
            const idx = h.winningNumber;
            const isLegacy = idx < 0 || idx > 36;
            const color = isLegacy ? 'green' : colorOf(idx);
            return (
              <motion.span
                key={h._id || h.roundNumber}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.015 }}
                className={`w-7 h-7 shrink-0 rounded-full ${DOT[color]} text-[10px] font-bold text-white flex items-center justify-center shadow-md border border-white/10`}
                title={`Round #${h.roundNumber}`}
              >
                {isLegacy ? '—' : wheelLabel(idx)}
              </motion.span>
            );
          })
        )}
      </div>
    </div>
  );
};

export const RecentNumbers = memo(RecentNumbersInner);
