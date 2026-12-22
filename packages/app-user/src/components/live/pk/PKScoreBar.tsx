import React from 'react';
import { motion } from 'framer-motion';
import { computePkScoreRatio } from './perspective';

interface PKScoreBarProps {
  ownScore: number;
  opponentScore: number;
}

export const PKScoreBar = React.memo(({
  ownScore,
  opponentScore,
}: PKScoreBarProps) => {
  const ownPct = computePkScoreRatio(ownScore, opponentScore);

  return (
    <div className="relative z-20 flex flex-col items-center">
      {/* Full-width split ratio bar */}
      <div className="relative h-[16px] w-full overflow-hidden bg-[#2979FF]">
        {/* Right (Opponent) Blue Gradient Base */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#2979FF] to-[#2BC4FF]" />

        {/* Left (Own) Pink Gradient */}
        <motion.div
          initial={false}
          animate={{ width: `${ownPct}%` }}
          transition={{ type: 'spring', stiffness: 140, damping: 20 }}
          className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#FF2D8A] to-[#FF5FA2]"
        />

        {/* Facing Lions Tug-of-War Ornament at Split Point */}
        <motion.div
          initial={false}
          animate={{ left: `${ownPct}%` }}
          transition={{ type: 'spring', stiffness: 140, damping: 20 }}
          className="pointer-events-none absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 flex items-center gap-0.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
        >
          <span className="text-[13px] leading-none scale-x-[-1]" aria-hidden="true">🦁</span>
          <span className="text-[13px] leading-none" aria-hidden="true">🦁</span>
        </motion.div>

        {/* Left & Right Score Numbers */}
        <div className="relative z-10 flex h-full items-center justify-between px-2.5 text-[12px] font-bold text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          <span>{ownScore.toLocaleString()}</span>
          <span>{opponentScore.toLocaleString()}</span>
        </div>
      </div>
    </div>
  );
});
PKScoreBar.displayName = 'PKScoreBar';
