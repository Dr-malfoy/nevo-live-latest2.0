import React from 'react';

interface PKEventCardProps {
  onClick?: () => void;
}

export const PKEventCard = React.memo(({ onClick }: PKEventCardProps) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Income Ranking event"
      className="flex h-[80px] w-[80px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-xl border border-amber-300/40 bg-gradient-to-b from-[#3d1b63] via-[#59216f] to-[#281042] p-1.5 text-center shadow-lg active:scale-95 transition"
    >
      <span className="text-[9px] font-extrabold leading-tight text-amber-200">
        Income Ranking
      </span>
      <span className="text-[10px] font-black text-white tabular-nums">6,000,000</span>
      <span className="w-full rounded-md bg-gradient-to-r from-[#FF9F1C] to-[#FFC83D] py-0.5 text-[9px] font-black text-[#2a1200]">
        Ongoing
      </span>
    </button>
  );
});
PKEventCard.displayName = 'PKEventCard';
