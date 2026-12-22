import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PiAirplaneFill as Plane, PiDiceFiveFill as Dices, PiCircleFill as CircleDot, PiBellFill as Bell, PiGameControllerFill as Gamepad2, PiGiftFill as Gift, PiGlobeHemisphereWestFill as Globe, PiMegaphoneFill as Megaphone, PiPlusBold as Plus, PiSparkleFill as Sparkles, PiXBold as X } from 'react-icons/pi';
import { gamesApi, type ActivityItem, type GameItem, type GameWinner } from '../api/economy.api';
import { optional } from '../api/pending';
import { useAuthStore, useUIStore } from '../stores';
import { ScreenHeader, TabBar, EmptyState, PendingApiNotice } from '../components/common';
import { Avatar } from '../components/user';
import { Loading } from '../components/ui';
import { compactNumber } from '../lib/time';

/**
 * Diamond Games hub — requirements #67 and #70.
 *
 * #67 is the game list, #70 is the same list with the header, quick actions and
 * winner ticker above it — so it's one screen. `/api/games*` is specified in
 * BACKEND-GUIDE.md §4.13.
 */

const BUILT_IN_GAMES: GameItem[] = [
  {
    key: 'aviator',
    name: 'Fly High',
    currency: 'diamond',
    launchUrl: '/game/aviator',
    badge: 'HOT 🚀',
    color: 'linear-gradient(135deg, #FF416C 0%, #FF4B2B 100%)',
  },
  {
    key: 'fortune-royal',
    name: 'Fortune Royal',
    currency: 'diamond',
    launchUrl: '/game/fortune-royal',
    badge: 'NEW 👑',
    color: 'linear-gradient(135deg, #F7971E 0%, #FFD200 100%)',
  },
  {
    key: 'plinko',
    name: 'Plinko',
    currency: 'diamond',
    launchUrl: '/game/plinko',
    badge: 'HOT 🔵',
    color: 'linear-gradient(135deg, #4776E6 0%, #8E54E9 100%)',
  },
  {
    key: 'lucky-99',
    name: 'Lucky 99',
    currency: 'diamond',
    launchUrl: '/game/lucky-99',
    badge: 'JACKPOT 🍉',
    color: 'linear-gradient(135deg, #FF512F 0%, #DD2476 100%)',
  },
  {
    key: 'roulette',
    name: 'Roulette',
    currency: 'diamond',
    launchUrl: '/game/roulette',
    badge: 'CLASSIC 🎡',
    color: 'linear-gradient(135deg, #834d9b 0%, #d04ed6 100%)',
  },
  {
    key: 'ace-master',
    name: 'Ace Master',
    currency: 'diamond',
    launchUrl: '/game/ace-master',
    badge: 'NEW 🃏',
    color: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
  },
  {
    key: 'teen-patti-gold',
    name: 'Teen Patti Gold',
    currency: 'diamond',
    launchUrl: '/game/teen-patti-gold',
    badge: 'GOLD 👑',
    color: 'linear-gradient(135deg, #D97706 0%, #F59E0B 100%)',
  },
];

const QUICK_ACTIONS = [
  { key: 'rank', label: 'Diamond Rank', Icon: Globe, tint: 'bg-[#1E3A8A] text-[#FFD700]', to: '/rankings?board=earnings' },
  { key: 'reward', label: 'Reward', Icon: Gift, tint: 'bg-[#FFECEC] text-[#FF4D4D]', to: '/rewards' },
  { key: 'event', label: 'Event', Icon: Megaphone, tint: 'bg-[#FFF3E0] text-[#F97316]', to: '/activities' },
  { key: 'spin', label: 'Lucky Spin', Icon: Sparkles, tint: 'bg-[#F3EDFF] text-[#A855F7]', to: '/lucky-spin' },
];

export const GamesHub = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const showToast = useUIStore((s) => s.showToast);

  const [tab, setTab] = useState<'diamonds' | 'coupons'>('diamonds');
  const [games, setGames] = useState<GameItem[]>(BUILT_IN_GAMES);
  const [winners, setWinners] = useState<GameWinner[]>([]);
  const [banner, setBanner] = useState<ActivityItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(true);
  const [warningOpen, setWarningOpen] = useState(true);
  const [winnersModalOpen, setWinnersModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      optional(gamesApi.home()).catch(() => null),
      optional(gamesApi.list()).catch(() => null),
      optional(gamesApi.winners()).catch(() => null),
    ])
      .then(([home, list, win]) => {
        if (cancelled) return;
        const rawItems = home?.data?.games ?? list?.data ?? [];
        const items = rawItems
          .filter((item: GameItem) => item.key !== 'teenpatti')
          .map((item: GameItem) => {
            if (item.key === 'aviator') {
              return {
                ...item,
                name: 'Fly High',
                launchUrl: '/game/aviator',
                color: item.color && item.color.includes('gradient') ? item.color : 'linear-gradient(135deg, #FF416C 0%, #FF4B2B 100%)',
                badge: item.badge || 'HOT 🚀',
              };
            }
            if (item.key === 'teenpatti') {
              return {
                ...item,
                launchUrl: '/game/teenpatti',
                color: item.color && item.color.includes('gradient') ? item.color : 'linear-gradient(135deg, #11998E 0%, #38EF7D 100%)',
                badge: item.badge || 'POPULAR ♠️',
              };
            }
            return item;
          });
        const existingKeys = new Set(items.map((i: GameItem) => i.key));
        const merged = [...BUILT_IN_GAMES.filter((g) => !existingKeys.has(g.key)), ...items];
        setGames(merged);
        setBanner(home?.data?.banner ?? null);
        setWinners(win?.data ?? []);
        setLive(true);
      })
      .catch(() => {
        if (!cancelled) {
          setGames(BUILT_IN_GAMES);
          setLive(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const visible = games
    .filter((g) => g.key !== 'teenpatti')
    .filter((g) =>
      tab === 'diamonds' ? g.currency === 'diamond' : g.currency === 'coupon'
    );

  const getGameUrl = (game: GameItem) => {
    if (game.key === 'aviator' || game.launchUrl === '/aviator') return '/game/aviator';
    if (game.key === 'teenpatti' || game.launchUrl === '/teenpatti') return '/game/teenpatti';
    if (game.key === 'roulette' || game.launchUrl === '/roulette') return '/game/roulette';
    if (game.key === 'fortune-royal') return '/game/fortune-royal';
    if (game.key === 'plinko') return '/game/plinko';
    if (game.key === 'lucky-99') return '/game/lucky-99';
    if (game.key === 'ace-master') return '/game/ace-master';
    if (game.key === 'teen-patti-gold') return '/game/teen-patti-gold';
    return game.launchUrl;
  };

  const open = (game: GameItem) => {
    const url = getGameUrl(game);
    if (url?.startsWith('/')) {
      navigate(url);
    } else if (url) {
      window.open(url, '_blank', 'noopener');
    } else {
      showToast(`${game.name} is not connected yet`, 'info');
    }
  };

  return (
    <div className="min-h-screen bg-white pb-8">
      <ScreenHeader title="Games" />

      {/* Arbitrage warning (#70.1) */}
      {warningOpen && (
        <div className="mx-3 mt-3 rounded-lg bg-accent-50 px-3 py-2.5 flex items-start gap-2">
          <Bell className="w-4 h-4 text-accent-600 shrink-0 mt-0.5" />
          <p className="flex-1 text-[12px] text-accent-600 leading-snug">
            The platform strictly prohibits any form of arbitrage.
          </p>
          <button
            onClick={() => setWarningOpen(false)}
            aria-label="Dismiss"
            className="text-accent-600/60 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Balances (#70.2) */}
      <div className="flex items-center gap-3 px-4 pt-4">
        <Avatar src={user?.avatar} nickname={user?.nickname || '?'} size="md" />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-ink truncate">{user?.nickname}</p>
          <div className="flex items-center gap-3 mt-1 text-sm tabular-nums">
            <span className="flex items-center gap-1 text-ink-soft">
              🪙 {compactNumber(user?.coins ?? 0)}
            </span>
            <span className="flex items-center gap-1 text-ink-soft">
              💎 {compactNumber(user?.diamonds ?? 0)}
            </span>
            <span className="flex items-center gap-1 text-ink-soft">
              🎟️ {compactNumber((user as any)?.tickets ?? 0)}
            </span>
          </div>
        </div>
        <button
          onClick={() => navigate('/top-up')}
          aria-label="Top up"
          className="w-8 h-8 rounded-full bg-role-seller text-white flex items-center justify-center shrink-0"
        >
          <Plus className="w-4 h-4" strokeWidth={3} />
        </button>
      </div>

      {/* Quick actions (#70.3) */}
      <div className="mx-3 mt-4 rounded-card bg-surface-soft p-3">
        <div className="grid grid-cols-4 gap-2">
          {QUICK_ACTIONS.map(({ key, label, Icon, tint, to, dot }) => (
            <button
              key={key}
              onClick={() => navigate(to)}
              className="flex flex-col items-center gap-1.5 active:opacity-60"
            >
              <span className={`relative w-11 h-11 rounded-2xl flex items-center justify-center ${tint}`}>
                <Icon className="w-5 h-5" />
                {dot && <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-status-live" />}
              </span>
              <span className="text-[10px] text-ink-soft text-center leading-tight">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Winner ticker (#70.4) */}
      {winners.length > 0 && (
        <button
          type="button"
          onClick={() => setWinnersModalOpen(true)}
          className="mx-3 mt-3 w-[calc(100%-1.5rem)] h-11 rounded-full bg-[#FFF0F0] hover:bg-[#FFE4E4] flex items-center gap-2 px-3 text-left transition active:scale-[0.99]"
        >
          <Avatar src={winners[0].avatar} nickname={winners[0].nickname} size="xs" />
          <p className="flex-1 text-[12px] truncate">
            <span className="text-accent-600 font-semibold">{winners[0].nickname}</span>
            <span className="text-ink-muted"> won </span>
            <span className="text-[#FF4D8A] font-bold tabular-nums">
              {compactNumber(winners[0].amount)}
            </span>
          </p>
          <span className="text-[11px] font-semibold text-[#FF4D8A]">View all →</span>
        </button>
      )}

      {/* All Winners Modal */}
      {winnersModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setWinnersModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[75vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <h3 className="text-sm font-bold text-gray-900">Recent Game Winners</h3>
              <button
                type="button"
                onClick={() => setWinnersModalOpen(false)}
                className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-600"
                aria-label="Close winners"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-gray-100 px-4 py-2">
              {winners.map((w, idx) => (
                <div key={`${w.nickname}-${idx}`} className="py-2.5 flex items-center gap-3">
                  <span className="w-5 text-xs font-bold text-gray-400 tabular-nums">#{idx + 1}</span>
                  <Avatar src={w.avatar} nickname={w.nickname} size="xs" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-900 truncate">{w.nickname}</p>
                    {w.gameName && <p className="text-[11px] text-gray-500 truncate">{w.gameName}</p>}
                  </div>
                  <span className="text-xs font-bold text-[#FF4D8A] tabular-nums">
                    +{compactNumber(w.amount)} 💎
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Event banner (#70.5) */}
      {banner && (
        <button
          onClick={() => navigate('/activities')}
          className="mx-3 mt-3 w-[calc(100%-1.5rem)] h-[100px] rounded-card overflow-hidden relative text-left"
        >
          {banner.banner ? (
            <img src={banner.banner} alt="" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-r from-[#1B5E20] to-[#43A047]" />
          )}
          <div className="absolute inset-0 bg-black/25" />
          <div className="absolute inset-0 p-4 flex flex-col justify-center">
            <p className="text-white font-bold">{banner.title}</p>
            <p className="text-white/85 text-sm tabular-nums mt-0.5">
              🪙 {compactNumber(banner.prizePool)}
            </p>
          </div>
        </button>
      )}

      {/* Currency tabs (#70.6) */}
      <div className="px-4 pt-4">
        <TabBar
          tabs={[
            { key: 'diamonds', label: 'Diamonds' },
            { key: 'coupons', label: 'Coupons' },
          ]}
          active={tab}
          onChange={(k) => setTab(k as 'diamonds' | 'coupons')}
        />
      </div>

      {loading ? (
        <Loading className="pt-12" size="lg" />
      ) : visible.length === 0 ? (
        <>
          <EmptyState
            icon={<Gamepad2 className="w-6 h-6" />}
            title={live ? 'No games in this category' : 'Games not connected'}
            hint={live ? 'Try the other currency tab.' : undefined}
          />
          {!live && <PendingApiNotice section="§4.13" what="The games list" />}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 px-3 pt-3">
          {visible.map((game) => (
            <button
              key={game.key}
              onClick={() => open(game)}
              className="relative h-[120px] rounded-2xl overflow-hidden text-left p-3.5 flex flex-col justify-between shadow-md active:scale-95 transition-all group"
              style={{ background: game.color || 'linear-gradient(135deg, #3B82F6, #1D4ED8)' }}
            >
              <div className="z-10">
                <span className="font-bold text-white text-base leading-snug drop-shadow-sm block">
                  {game.name}
                </span>
                <span className="text-[11px] text-white/85 font-medium block mt-0.5">
                  {game.key === 'aviator'
                    ? 'Crash Game'
                    : game.key === 'teenpatti'
                    ? '3-Card Poker'
                    : game.key === 'roulette'
                    ? 'Spin & Win'
                    : 'Play & Win'}
                </span>
              </div>

              <div className="flex items-center justify-between z-10">
                <span className="h-6 px-3 rounded-full bg-white/20 backdrop-blur-md text-white text-[11px] font-bold flex items-center shadow-sm">
                  PLAY
                </span>
              </div>

              {game.badge && (
                <span className="absolute top-2.5 right-2.5 h-[20px] px-2 rounded-full bg-black/40 backdrop-blur-md text-white text-[10px] font-bold flex items-center z-10 border border-white/20">
                  {game.badge}
                </span>
              )}

              {/* Decorative Card Icon */}
              <div className="absolute -bottom-2 -right-2 w-16 h-16 opacity-30 group-hover:scale-110 transition-transform flex items-center justify-center pointer-events-none">
                {game.key === 'aviator' && <Plane className="w-12 h-12 text-white" />}
                {game.key === 'teenpatti' && <Dices className="w-12 h-12 text-white" />}
                {game.key === 'roulette' && <CircleDot className="w-12 h-12 text-white" />}
                {game.icon && !['aviator', 'teenpatti', 'roulette'].includes(game.key) && (
                  <img src={game.icon} alt="" className="w-12 h-12 object-contain" />
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
