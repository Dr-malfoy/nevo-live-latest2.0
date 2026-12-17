import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PiArrowRightBold as ArrowRight,
  PiCaretDownBold as ChevronDown,
  PiCaretRightBold as ChevronRight,
  PiCheckCircleFill as CheckCircle2,
} from 'react-icons/pi';
import { hostWageApi, type HostWageStatus, type HostWageTier } from '../../api/hostWage.api';
import { useAuthStore, useUIStore } from '../../stores';
import { CoinIcon } from '../ui/CurrencyIcon';

interface HourlyWagePanelProps {
  onEligibilityChange?: (eligible: boolean) => void;
}

function formatMinSec(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const HourlyWagePanel = ({ onEligibilityChange }: HourlyWagePanelProps) => {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const { user, updateUser, fetchProfile } = useAuthStore();

  const [status, setStatus] = useState<HostWageStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [selectedThreshold, setSelectedThreshold] = useState<number | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [tickSeconds, setTickSeconds] = useState(0);
  const fetchedAtRef = useRef<number>(Date.now());
  const refreshedAtTargetRef = useRef<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [dropdownOpen]);

  const loadStatus = async () => {
    if (!status) setLoading(true);
    setError(null);
    try {
      const res = await hostWageApi.getStatus();
      if (res.data?.success && res.data.data) {
        const data = res.data.data;
        fetchedAtRef.current = Date.now();
        refreshedAtTargetRef.current = false;
        setTickSeconds(0);
        setStatus(data);
        onEligibilityChange?.(data.eligible);
        if (data.eligible && selectedThreshold === null) {
          const defaultTier = data.currentTier.nextTier ?? data.tiers[data.tiers.length - 1];
          if (defaultTier) setSelectedThreshold(defaultTier.threshold);
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to load hourly wage status');
      onEligibilityChange?.(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    if (!status?.eligible || !status.isLive || status.maxHoursReached) {
      setTickSeconds(0);
      return;
    }
    const updateTick = () => {
      setTickSeconds(Math.max(0, Math.floor((Date.now() - fetchedAtRef.current) / 1000)));
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    if (!status?.eligible || !status.isLive || status.maxHoursReached) return;
    const baseSec = status.currentHourSeconds ?? status.currentHourMinutes * 60;
    const targetSec = status.targetSecondsPerHour ?? status.targetMinutesPerHour * 60;
    if (baseSec < targetSec && baseSec + tickSeconds >= targetSec && !refreshedAtTargetRef.current) {
      refreshedAtTargetRef.current = true;
      loadStatus();
    }
  }, [status, tickSeconds]);

  if (loading) {
    return (
      <div className="mx-3 mt-1 bg-white rounded-2xl border border-line p-4 shadow-sm animate-pulse space-y-3">
        <div className="h-4 w-48 bg-surface-sunken rounded" />
        <div className="h-12 bg-surface-sunken rounded-xl" />
        <div className="h-14 bg-surface-sunken rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-3 mt-1 bg-white rounded-2xl border border-line p-4 shadow-sm text-center">
        <p className="text-xs text-ink-muted mb-2">{error}</p>
        <button
          onClick={loadStatus}
          className="px-3 py-1.5 rounded-full bg-surface-sunken text-xs font-semibold text-ink hover:bg-surface-sunken/80"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!status || !status.eligible) {
    return null;
  }

  const selectedTier: HostWageTier =
    status.tiers.find((t) => t.threshold === selectedThreshold) ??
    status.currentTier.nextTier ??
    status.tiers[0];

  const stillNeed = Math.max(0, selectedTier.threshold - status.countedCoins);
  const baseHourSeconds = status.currentHourSeconds ?? status.currentHourMinutes * 60;
  const targetHourSeconds = status.targetSecondsPerHour ?? status.targetMinutesPerHour * 60;
  const displayHourSeconds = status.maxHoursReached
    ? targetHourSeconds
    : Math.min(
        targetHourSeconds,
        baseHourSeconds + (status.isLive ? tickSeconds : 0)
      );
  const progressPercent = status.maxHoursReached
    ? 100
    : Math.min(100, (displayHourSeconds / targetHourSeconds) * 100);

  const handleClaim = async () => {
    if (claiming || status.claimableHours <= 0) return;
    setClaiming(true);
    try {
      const res = await hostWageApi.claimHour();
      if (res.data?.success && res.data.data) {
        const result = res.data.data;
        showToast(`+${result.rewardCoins.toLocaleString('en-US')} Coins claimed!`, 'success');
        if (result.balance) {
          updateUser({ coins: result.balance.coins, diamonds: result.balance.diamonds });
        } else {
          updateUser({ coins: (user?.coins || 0) + result.rewardCoins });
        }
        fetchProfile();
        await loadStatus();
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to claim hourly wage', 'error');
      await loadStatus();
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="px-3 pt-1 space-y-3">
      <div className="bg-white rounded-2xl border border-line shadow-sm">
        {/* Header row: cycle date range + total counted earnings */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-amber-50/80 to-orange-50/60 border-b border-line rounded-t-2xl">
          <span className="text-xs font-semibold text-ink-muted">{status.cycleLabel}</span>
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink tabular-nums">
            <span className="text-ink-muted font-medium">Earnings:</span>
            <CoinIcon className="w-4 h-4 text-coin" />
            <span className="text-amber-700">{status.countedCoins.toLocaleString('en-US')}</span>
          </div>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Hourly Wage title + Still Need + Tier Dropdown */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-bold text-ink leading-tight">Hourly Wage</h3>
              <div className="flex items-center gap-1 mt-1 text-xs text-ink-muted">
                <span>Still Need</span>
                <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
                <span className="font-bold text-amber-600 tabular-nums">
                  {stillNeed.toLocaleString('en-US')}
                </span>
              </div>
            </div>

            <div ref={dropdownRef} className="relative shrink-0">
              <button
                type="button"
                aria-label="Select hourly wage tier"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((o) => !o)}
                className="flex items-center gap-1.5 bg-white border border-amber-400 hover:border-amber-500 rounded-full pl-2.5 pr-2.5 py-1.5 text-xs font-bold text-ink shadow-2xs transition-colors cursor-pointer"
              >
                <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
                <span className="tabular-nums">{selectedTier.label}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-ink-muted transition-transform duration-150 ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 mt-1.5 z-30 w-60 bg-white rounded-2xl border border-amber-200/80 shadow-xl p-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {status.tiers.map((t) => {
                      const isSelected = t.threshold === selectedTier.threshold;
                      return (
                        <button
                          key={t.threshold}
                          type="button"
                          onClick={() => {
                            setSelectedThreshold(t.threshold);
                            setDropdownOpen(false);
                          }}
                          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold tabular-nums border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-amber-50 border-amber-400 text-amber-800 shadow-2xs'
                              : 'bg-surface-soft hover:bg-amber-50/60 border-transparent text-ink'
                          }`}
                        >
                          <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
                          <span className="truncate">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Progress card: Base rate -> Selected/Target rate */}
          <div className="flex items-center justify-between bg-gradient-to-r from-amber-50/70 via-white to-orange-50/70 border border-amber-200/60 rounded-xl px-4 py-3">
            <div className="text-center">
              <span className="block text-[10px] font-medium text-ink-faint uppercase">Base Rate</span>
              <div className="inline-flex items-center justify-center gap-1 mt-0.5">
                <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
                <span className="text-sm font-extrabold bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 bg-clip-text text-transparent tabular-nums">
                  {status.baseRate.toLocaleString('en-US')}/h
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center w-8 h-8 rounded-full bg-amber-100/80 text-amber-600">
              <ArrowRight className="w-4 h-4" />
            </div>

            <div className="text-center">
              <span className="block text-[10px] font-medium text-amber-700/80 uppercase">
                Target ({selectedTier.maxHoursPerDay}h/day)
              </span>
              <div className="inline-flex items-center justify-center gap-1 mt-0.5">
                <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
                <span className="text-sm font-extrabold bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 bg-clip-text text-transparent tabular-nums">
                  {selectedTier.label}
                </span>
              </div>
            </div>
          </div>

          {/* Active tier summary */}
          <div className="flex items-center justify-between text-[11px] text-ink-muted px-1">
            <span className="inline-flex items-center gap-1">
              Current rate:{' '}
              <CoinIcon className="w-3.5 h-3.5 text-coin shrink-0" />
              <strong className="bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 bg-clip-text text-transparent font-extrabold">
                {status.currentTier.label}
              </strong>
            </span>
            <span className="tabular-nums">
              Claimed today: <strong className="text-ink">{status.claimedHours}/{status.maxHoursPerDay}h</strong>
            </span>
          </div>

          {/* Task row: Daily live duration >= 60 minutes */}
          <div className="pt-3 border-t border-line flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-sm font-semibold text-ink leading-snug">
                  Daily live duration ≥ 60 minutes
                </p>
                <span className="text-xs font-bold text-ink-faint tabular-nums inline-flex items-center gap-1">
                  {status.isLive && !status.maxHoursReached && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  )}
                  ({formatMinSec(displayHourSeconds)} / {formatMinSec(targetHourSeconds)})
                </span>
              </div>

              <div className="w-full bg-surface-sunken h-1.5 rounded-full mt-2 overflow-hidden max-w-xs">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    status.maxHoursReached
                      ? 'bg-emerald-500'
                      : status.claimableHours > 0
                      ? 'bg-amber-500'
                      : 'bg-accent-500'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="mt-2">
                <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-amber-50 border border-amber-200/60 text-xs font-bold text-amber-900 tabular-nums shadow-2xs">
                  <CoinIcon className="w-3.5 h-3.5 text-coin" />
                  <span>+{status.currentTier.hourlyRate.toLocaleString('en-US')}</span>
                </span>
              </div>
            </div>

            <div className="shrink-0">
              {status.maxHoursReached ? (
                <span className="h-8 px-3.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Done
                </span>
              ) : status.claimableHours > 0 ? (
                <button
                  onClick={handleClaim}
                  disabled={claiming}
                  className="h-8.5 px-4 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-[0.98] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-amber-500/30 transition-all disabled:opacity-50"
                >
                  {claiming ? 'Claiming...' : 'Claim'}
                </button>
              ) : (
                <button
                  onClick={() => navigate('/go-live')}
                  className="h-8 px-3.5 rounded-full bg-surface-sunken hover:bg-surface-sunken/80 border border-line-strong text-ink text-xs font-bold flex items-center gap-1 active:scale-[0.98] transition-all"
                >
                  GO <ChevronRight className="w-3.5 h-3.5 text-ink-muted" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
