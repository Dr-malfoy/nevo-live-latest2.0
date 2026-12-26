import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PiCaretLeftBold as ArrowLeft, PiXBold as CloseIcon } from 'react-icons/pi';
import { usersApi } from '../api';
import { useAuthStore } from '../stores';
import { Avatar, ContributionRankFrame, LiveLevelPill, WealthLevelPill } from '../components/user';
import { Loading } from '../components/ui';
import { calculateLiveLevel, calculateWealthLevel } from '../lib/userLevels';
import type { ContributionPeriod, ContributionRankingResponse, ContributionRankRow } from '../types';

const PERIOD_TABS: { key: ContributionPeriod; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: '7days', label: 'Last 7 Days' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'all', label: 'All' },
];

const parsePeriod = (raw: string | null): ContributionPeriod => {
  if (raw === '7days' || raw === 'weekly') return '7days';
  if (raw === 'monthly') return 'monthly';
  if (raw === 'all') return 'all';
  return 'today';
};

const GoldCoinMark = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#FBBF24" stroke="#FDE68A" strokeWidth="1.5" />
    <circle cx="12" cy="12" r="7" fill="#F59E0B" />
    <path
      d="M12 7.5L13.3 10.3L16.3 10.7L14.1 12.8L14.6 15.8L12 14.4L9.4 15.8L9.9 12.8L7.7 10.7L10.7 10.3L12 7.5Z"
      fill="#FEF3C7"
    />
  </svg>
);

const SadHippoMascot = () => (
  <svg viewBox="0 0 140 130" className="w-32 h-32 mx-auto select-none" fill="none" aria-hidden="true">
    {/* Little floating dust/leaves */}
    <path d="M22 48C26 44 30 46 27 51C24 52 21 51 22 48Z" fill="#7E84A8" opacity="0.65" />
    <path d="M114 42C118 39 122 42 118 46C115 47 113 45 114 42Z" fill="#7E84A8" opacity="0.65" />
    <path d="M26 30C33 27 38 35 32 42" stroke="#686E92" strokeWidth="1.2" strokeDasharray="2 2" />
    <path d="M108 26C116 28 117 37 110 43" stroke="#686E92" strokeWidth="1.2" strokeDasharray="2 2" />

    {/* Seated hippo body & shirt */}
    <ellipse cx="70" cy="112" rx="34" ry="8" fill="#0F101A" opacity="0.45" />
    <path d="M40 84C40 72 52 65 70 65C88 65 100 72 100 84V104C100 109 92 113 70 113C48 113 40 109 40 104V84Z" fill="#F1F5F9" />
    {/* Collar */}
    <path d="M56 67L70 76L84 67" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />

    {/* Arms */}
    <ellipse cx="38" cy="87" rx="8" ry="12" transform="rotate(15 38 87)" fill="#7A86C2" />
    <ellipse cx="102" cy="87" rx="8" ry="12" transform="rotate(-15 102 87)" fill="#7A86C2" />

    {/* Feet */}
    <ellipse cx="48" cy="107" rx="11" ry="8" fill="#6D79B5" />
    <ellipse cx="92" cy="107" rx="11" ry="8" fill="#6D79B5" />
    <circle cx="44" cy="106" r="2" fill="#9DA8DC" />
    <circle cx="49" cy="105" r="2" fill="#9DA8DC" />
    <circle cx="96" cy="106" r="2" fill="#9DA8DC" />
    <circle cx="91" cy="105" r="2" fill="#9DA8DC" />

    {/* Ears & Hair */}
    <circle cx="49" cy="28" r="6" fill="#7A86C2" />
    <circle cx="49" cy="28" r="3" fill="#B5BCE6" />
    <circle cx="91" cy="28" r="6" fill="#7A86C2" />
    <circle cx="91" cy="28" r="3" fill="#B5BCE6" />
    <path d="M67 21C69 14 76 15 74 22C78 18 81 22 76 26Z" fill="#5D4037" />

    {/* Head */}
    <ellipse cx="70" cy="43" rx="23" ry="19" fill="#7A86C2" />
    {/* Muzzle */}
    <ellipse cx="70" cy="54" rx="22" ry="13" fill="#C7CEEF" />
    {/* Nostrils */}
    <circle cx="62" cy="51" r="2.2" fill="#556099" />
    <circle cx="78" cy="51" r="2.2" fill="#556099" />
    {/* Sad mouth */}
    <path d="M64 60C67 57.5 73 57.5 76 60" stroke="#475082" strokeWidth="1.8" strokeLinecap="round" />

    {/* Sad eyes */}
    <circle cx="60" cy="40" r="2.4" fill="#1E2340" />
    <circle cx="80" cy="40" r="2.4" fill="#1E2340" />
    <path d="M55 36L63 38" stroke="#475082" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M85 36L77 38" stroke="#475082" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const ContributionList = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUser = useAuthStore((s) => s.user);

  const targetId = id || currentUser?._id || '';
  const period = parsePeriod(searchParams.get('period'));

  const [data, setData] = useState<ContributionRankingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (!targetId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    usersApi
      .getContributionRanking(targetId, { period, limit: 50 })
      .then(({ data: res }) => {
        if (!cancelled && res.success && res.data) {
          setData(res.data);
        } else if (!cancelled) {
          setData(null);
        }
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetId, period]);

  const handlePeriodChange = (next: ContributionPeriod) => {
    setSearchParams({ period: next }, { replace: true });
  };

  const rows = data?.rows ?? [];
  const top1: ContributionRankRow | undefined = rows[0];
  const top2: ContributionRankRow | undefined = rows[1];
  const top3: ContributionRankRow | undefined = rows[2];
  const restRows = rows.slice(3);
  const me = data?.me ?? { rank: null, score: 0 };
  const myRank = data?.myContribution?.rank ?? me.rank;
  const myCoins = data?.myContribution?.totalCoinsEarnedByHost ?? me.score ?? 0;

  const renderPodiumSlot = (
    rank: 1 | 2 | 3,
    row?: ContributionRankRow,
    wrapperClass = ''
  ) => (
    <div className={`flex flex-col items-center text-center min-w-0 ${wrapperClass}`}>
      <ContributionRankFrame
        rank={rank}
        size={rank === 1 ? 'lg' : 'md'}
        theme="dark"
        avatar={row?.user?.avatar}
        nickname={row?.user?.nickname}
        onClick={row ? () => navigate(`/user/${row.user._id}`) : undefined}
      />
      {row && (
        <button
          type="button"
          onClick={() => navigate(`/user/${row.user._id}`)}
          className="mt-1.5 flex flex-col items-center max-w-full px-1 active:opacity-75"
        >
          <span className="text-xs font-semibold text-white truncate max-w-[96px]">
            {row.user.nickname}
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 tabular-nums">
            <GoldCoinMark className="w-3.5 h-3.5" />
            <span>{row.score.toLocaleString()}</span>
          </span>
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen max-w-md mx-auto bg-[#161724] text-white flex flex-col relative overflow-x-hidden">
      {/* Subtle Top Stage Spotlight Glow */}
      <div
        className="absolute inset-x-0 top-0 h-80 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 85% 65% at 50% 25%, rgba(65, 69, 108, 0.35) 0%, rgba(22, 23, 36, 0) 75%)',
        }}
      />

      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between px-4 h-14 bg-[#161724]/80 backdrop-blur-md">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="w-9 h-9 -ml-1.5 flex items-center justify-center rounded-full text-white/90 hover:bg-white/10 active:scale-95 transition"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[17px] font-semibold text-white tracking-tight">
          Contribution List
        </h1>
        <button
          type="button"
          onClick={() => setShowHelp(true)}
          aria-label="Contribution List Rules"
          className="w-6 h-6 rounded-full border border-white/60 flex items-center justify-center text-white/90 text-xs font-bold hover:bg-white/10 active:scale-95 transition"
        >
          ?
        </button>
      </header>

      {/* Period Filter Pills */}
      <div className="relative z-10 flex items-center justify-center gap-2.5 px-4 pt-1 pb-5">
        {PERIOD_TABS.map((tab) => {
          const active = period === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => handlePeriodChange(tab.key)}
              className={`h-8 px-4 rounded-full text-[13px] font-medium transition-all ${
                active
                  ? 'bg-[#35374D]/90 text-white border border-white/80 shadow-sm'
                  : 'bg-[#25273B]/90 text-white/60 border border-transparent hover:text-white/85'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Top 3 Podium */}
      <div className="relative z-10 grid grid-cols-3 items-start gap-1 px-4 pt-2 pb-6">
        {renderPodiumSlot(2, top2, 'pt-6')}
        {renderPodiumSlot(1, top1, '-mt-2')}
        {renderPodiumSlot(3, top3, 'pt-6')}
      </div>

      {/* Body: Loading / Empty State / Ranks 4+ */}
      <div className="relative z-10 flex-1 px-4 pb-24 flex flex-col">
        {loading ? (
          <div className="flex-1 flex items-center justify-center py-12">
            <Loading size="md" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-8">
            <SadHippoMascot />
            <p className="text-[13px] text-white/40 mt-3 font-medium">No More Data</p>
          </div>
        ) : (
          <div className="space-y-2">
            {restRows.map((row) => {
              const wealthLevel = calculateWealthLevel(Math.max(0, row.user.wealthExp || 0)).level;
              const liveLevel = calculateLiveLevel(Math.max(0, row.user.liveExp || 0)).level;
              return (
                <button
                  key={row.user._id}
                  type="button"
                  onClick={() => navigate(`/user/${row.user._id}`)}
                  className="w-full bg-[#202234]/90 border border-white/5 rounded-2xl px-3.5 py-2.5 flex items-center gap-3 text-left active:bg-[#2A2D45] transition-colors"
                >
                  <span className="w-6 text-center text-sm font-bold text-white/60 tabular-nums shrink-0">
                    {row.rank}
                  </span>
                  <Avatar
                    src={row.user.avatar}
                    nickname={row.user.nickname}
                    size="sm"
                    frame={row.user.equippedFrame || (row.user as any).equipped?.avatar_frame}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {row.user.nickname}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <WealthLevelPill level={wealthLevel} className="scale-[0.85] origin-left" />
                      <LiveLevelPill level={liveLevel} className="scale-[0.85] origin-left" />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <GoldCoinMark className="w-4 h-4" />
                    <span className="text-sm font-bold text-amber-300 tabular-nums">
                      {row.score.toLocaleString()}
                    </span>
                  </div>
                </button>
              );
            })}
            <p className="text-center text-[12px] text-white/35 pt-4 pb-2 font-medium">
              No More Data
            </p>
          </div>
        )}
      </div>

      {/* Sticky Bottom My Rank Bar */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-[#2C2D44] border-t border-white/10 px-4 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="text-white/90">My Rank :</span>
          {myRank != null ? (
            <span className="text-amber-300 font-bold tabular-nums">#{myRank}</span>
          ) : (
            <span className="text-[#D96B6B] font-bold">Unranked</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <GoldCoinMark className="w-4 h-4" />
          <span className="text-sm font-bold text-white tabular-nums">
            {myCoins.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Help Rules Sheet */}
      {showHelp && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="w-full max-w-md bg-[#212336] border-t border-white/10 rounded-t-3xl p-5 text-white space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Contribution List Rules</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/80"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-white/75 space-y-2 leading-relaxed">
              <p>
                1. Contribution points are calculated from total Diamonds spent on gifts and 1:1 calls sent to this user.
              </p>
              <p>
                2. Rankings refresh automatically across three time windows: <strong className="text-white">Today</strong>, <strong className="text-white">Last 7 Days</strong>, and <strong className="text-white">Monthly</strong>.
              </p>
              <p>
                3. The top 3 contributors claim the Gold, Silver, and Bronze crowns on the podium and profile banner.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
