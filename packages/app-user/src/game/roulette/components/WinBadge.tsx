// Win badge — "You won!" banner with balance count-up.

import React, { memo, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface WinBadgeProps {
  amount: number;
  visible: boolean;
  onDone: () => void;
}

const BadgeInner = ({ amount, visible, onDone }: WinBadgeProps) => {
  const [shown, setShown] = useState(0);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (!visible) return;
    const start = performance.now();
    const dur = 900;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(amount * eased));
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    const hideTimer = setTimeout(() => onDone(), 2800);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      clearTimeout(hideTimer);
    };
  }, [visible, amount, onDone]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          onClick={onDone}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="status"
          aria-live="polite"
        >
          <motion.div
            className="w-full max-w-[300px] rounded-2xl bg-gradient-to-b from-amber-900/95 via-zinc-900/95 to-black border-2 border-amber-400 p-5 text-center shadow-2xl space-y-2"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
          >
            <div className="text-4xl leading-none">🏆</div>
            <p className="text-2xl font-extrabold text-amber-300 tracking-wide">YOU WON!</p>
            <p className="text-3xl font-black text-emerald-400 tabular-nums">
              +{shown.toLocaleString()} 💎
            </p>
            <p className="text-[11px] text-amber-200/70">Tap anywhere to close</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const WinBadge = memo(BadgeInner);
