import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hostWageApi, type HostWageStatus } from '../../api/hostWage.api';
import { CoinIcon } from '../ui/CurrencyIcon';

interface WomenHostMissionWidgetProps {
  socket?: any;
  /** Optional stream/room start time for real-time in-session minute progress */
  liveStartedAt?: string | Date;
  onBeforeNavigate?: () => void;
  className?: string;
}

export const WomenHostMissionWidget = ({
  socket,
  liveStartedAt,
  onBeforeNavigate,
  className = '',
}: WomenHostMissionWidgetProps) => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<HostWageStatus | null>(null);
  const [tickMinutes, setTickMinutes] = useState(0);

  const fetchStatus = useCallback(() => {
    hostWageApi
      .getStatus()
      .then(({ data }) => {
        if (data.success && data.data) {
          setStatus(data.data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Update live elapsed minutes every 30s while in a live/party room
  useEffect(() => {
    if (!liveStartedAt) return;
    const updateTick = () => {
      const mins = Math.max(0, Math.floor((Date.now() - new Date(liveStartedAt).getTime()) / 60_000));
      setTickMinutes(mins % 60);
    };
    updateTick();
    const timer = setInterval(updateTick, 30_000);
    return () => clearInterval(timer);
  }, [liveStartedAt]);

  // Refresh when coins/gifts arrive so countedCoins & tier update in real time
  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => fetchStatus();
    socket.on('balance:update', onRefresh);
    socket.on('gift:popup', onRefresh);
    return () => {
      socket.off('balance:update', onRefresh);
      socket.off('gift:popup', onRefresh);
    };
  }, [socket, fetchStatus]);

  // Strictly visible ONLY for eligible Female ID hosts
  if (!status || !status.eligible) return null;

  const targetMins = status.targetMinutesPerHour || 60;
  const effectiveMins = liveStartedAt
    ? Math.max(status.currentHourMinutes, (status.currentHourMinutes + tickMinutes) % targetMins)
    : status.currentHourMinutes;
  const percent = status.maxHoursReached
    ? 100
    : Math.min(100, Math.round((effectiveMins / targetMins) * 100));

  const currentRate = status.currentTier?.hourlyRate ?? status.baseRate ?? 1000;
  const nextRate = status.currentTier?.nextTier?.hourlyRate;

  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  const handleClick = () => {
    onBeforeNavigate?.();
    navigate('/daily-tasks?group=live');
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`pointer-events-auto inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/40 hover:bg-black/55 backdrop-blur-md text-white ${className}`}
      title="Daily Live Mission — tap to open Live tasks"
    >
      {/* Circular Progress Ring (Pic 6) */}
      <div className="relative w-9 h-9 flex items-center justify-center shrink-0">
        <svg className="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
          <circle
            cx="18"
            cy="18"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="3"
          />
          <circle
            cx="18"
            cy="18"
            r={radius}
            fill="none"
            stroke="#fb7185"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <span className="absolute text-[9px] font-black tabular-nums">{percent}%</span>
      </div>

      {/* Hourly Rate & Next Target */}
      <div className="flex flex-col items-start leading-tight gap-0.5">
        <span className="text-xs font-extrabold flex items-center gap-1 tabular-nums">
          <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
          <span className="bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 bg-clip-text text-transparent">
            {currentRate.toLocaleString()}/h
          </span>
        </span>
        {nextRate ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold tabular-nums">
            <CoinIcon className="w-3 h-3 text-coin shrink-0" />
            <span className="bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 bg-clip-text text-transparent">
              {nextRate.toLocaleString()}/h
            </span>
          </span>
        ) : (
          <span className="px-1.5 py-0.5 bg-amber-400 text-black text-[10px] font-black">
            Max Tier
          </span>
        )}
      </div>
    </button>
  );
};
