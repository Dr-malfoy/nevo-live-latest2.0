import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PiCaretRightBold as ChevronRight } from 'react-icons/pi';
import { usersApi } from '../../api';
import { ContributionRankFrame } from './ContributionRankFrame';
import type { ContributionRankingResponse } from '../../types';

interface FansContributionBannerProps {
  userId: string;
  className?: string;
}

export const FansContributionBanner: React.FC<FansContributionBannerProps> = ({
  userId,
  className = '',
}) => {
  const navigate = useNavigate();
  const [data, setData] = useState<ContributionRankingResponse | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    usersApi
      .getContributionRanking(userId, { period: 'monthly', limit: 3 })
      .then(({ data: res }) => {
        if (!cancelled && res.success && res.data) {
          setData(res.data);
        }
      })
      .catch(() => {
        // Keep graceful default 0-participants banner on network failure
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const totalParticipants = data?.totalParticipants ?? 0;
  const top3 = data?.top3 ?? [];

  const handleOpen = () => {
    if (!userId) return;
    if (data && data.totalParticipants > 0 && !data.hasTodayContributors) {
      navigate(`/user/${userId}/contribution-ranking?period=monthly`);
    } else {
      navigate(`/user/${userId}/contribution-ranking`);
    }
  };

  return (
    <button
      type="button"
      onClick={handleOpen}
      className={`w-full bg-gradient-to-r from-[#FDF2FB] via-[#FCEEF9] to-[#FDF5FC] border border-[#F5DCF0] rounded-2xl shadow-[0_2px_10px_rgba(168,85,147,0.06)] px-3.5 py-3 flex items-center justify-between gap-2 active:scale-[0.985] transition-transform ${className}`}
    >
      <div className="min-w-0 flex-1 text-left">
        <p className="text-[15px] font-bold text-[#3B1848] leading-tight tracking-tight truncate">
          Fans Contribution Ranking
        </p>
        <p className="text-[12px] font-medium text-[#6B4B75] mt-1 tabular-nums">
          Ranked Participants: {totalParticipants.toLocaleString()}
        </p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <ContributionRankFrame
          rank={1}
          size="sm"
          theme="light"
          avatar={top3[0]?.user?.avatar}
          nickname={top3[0]?.user?.nickname}
        />
        <ContributionRankFrame
          rank={2}
          size="sm"
          theme="light"
          avatar={top3[1]?.user?.avatar}
          nickname={top3[1]?.user?.nickname}
        />
        <ContributionRankFrame
          rank={3}
          size="sm"
          theme="light"
          avatar={top3[2]?.user?.avatar}
          nickname={top3[2]?.user?.nickname}
        />
        <span className="w-5 h-5 rounded-full bg-[#4A171E] text-white flex items-center justify-center shrink-0 ml-1">
          <ChevronRight className="w-3 h-3" />
        </span>
      </div>
    </button>
  );
};
