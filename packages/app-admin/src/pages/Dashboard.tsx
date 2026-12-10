import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Radio,
  ArrowLeftRight,
  Building2,
  Award,
  ArrowUpRight,
  ShoppingBag,
  Receipt,
  Plane,
  Dices,
  CircleDot,
  LifeBuoy,
  ArrowRight,
  ChevronRight,
  MessageSquare,
  CheckCircle,
  Send,
  X,
  Wallet,
} from 'lucide-react';
import { adminApi } from '../api';
import { CustomSelect } from '../components/CustomSelect';
import { StatsCard } from '../components/StatsCard';
import { DiamondIcon, CoinIcon } from '../components/CurrencyIcon';

export const Dashboard = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [teenPattiStats, setTeenPattiStats] = useState<any>(null);
  const [rouletteStats, setRouletteStats] = useState<any>(null);
  const [aviatorStats, setAviatorStats] = useState<any>(null);

  // Quick ticket review state
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [replyStatus, setReplyStatus] = useState<string>('resolved');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [replySuccess, setReplySuccess] = useState('');
  const [replyError, setReplyError] = useState('');

  const loadData = () => {
    adminApi.getDashboard().then(({ data }) => data.success && setStats(data.data));
    adminApi.getTeenPattiStats().then(({ data }) => data.success && setTeenPattiStats(data.data)).catch(() => {});
    adminApi.getRouletteStats().then(({ data }) => data.success && setRouletteStats(data.data)).catch(() => {});
    adminApi.getAviatorStats().then(({ data }) => data.success && setAviatorStats(data.data)).catch(() => {});
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 20000);
    return () => clearInterval(interval);
  }, []);

  const openReviewModal = (ticket: any) => {
    setSelectedTicket(ticket);
    setReplyMessage('');
    setReplyStatus('resolved');
    setReplyError('');
    setReplySuccess('');
  };

  const handleSendReply = async (customStatus?: string) => {
    if (!selectedTicket) return;
    const targetStatus = customStatus || replyStatus || 'resolved';

    if (!replyMessage.trim() && !customStatus) {
      setReplyError('Please write a reply message for the user.');
      return;
    }

    setSubmittingReply(true);
    setReplyError('');
    setReplySuccess('');

    try {
      const { data } = await adminApi.replyContactMessage(selectedTicket._id, {
        reply: replyMessage.trim() || undefined,
        status: targetStatus,
      });

      if (data.success) {
        setReplySuccess(`Reply sent and delivered directly to user's Messenger! Ticket marked as ${targetStatus}.`);
        setReplyMessage('');
        loadData();
        setTimeout(() => {
          setSelectedTicket(null);
          setReplySuccess('');
        }, 2000);
      }
    } catch (err: any) {
      setReplyError(err.response?.data?.error || 'Failed to send reply');
    } finally {
      setSubmittingReply(false);
    }
  };

  const pendingQueue = [
    {
      label: 'Customer Orders',
      count: stats?.pendingOrders ?? 0,
      icon: Receipt,
      to: '/orders',
    },
    {
      label: 'Agent Orders',
      count: stats?.pendingAgentOrders ?? 0,
      icon: ShoppingBag,
      to: '/agent-orders',
    },
    {
      label: 'Withdrawal Requests',
      count: stats?.pendingWithdrawals ?? 0,
      icon: ArrowUpRight,
      to: '/withdrawal-requests',
    },
    {
      label: 'Pending Transactions',
      count: stats?.pendingTransactions ?? 0,
      icon: ArrowLeftRight,
      to: '/transactions',
    },
    {
      label: 'Open Support Tickets',
      count: stats?.pendingTickets ?? 0,
      icon: LifeBuoy,
      to: '/contact-messages',
    },
  ];

  const gamesSummary = [
    {
      name: 'Teen Patti',
      subtitle: '3-Card Multiplayer',
      icon: Dices,
      accent: 'text-amber-500',
      rounds: teenPattiStats?.rounds ?? '—',
      bets: teenPattiStats?.totalBets ?? '—',
      wins: teenPattiStats?.totalWins ?? '—',
    },
    {
      name: 'Fly High',
      subtitle: 'Crash Multiplier',
      icon: Plane,
      accent: 'text-indigo-500',
      rounds: aviatorStats?.rounds ?? '—',
      bets: aviatorStats?.totalBets ?? '—',
      wins: aviatorStats?.totalWins ?? '—',
    },
    {
      name: 'Roulette',
      subtitle: '38-Slot Wheel',
      icon: CircleDot,
      accent: 'text-rose-500',
      rounds: rouletteStats?.rounds ?? '—',
      bets: rouletteStats?.totalBets ?? '—',
      wins: rouletteStats?.totalWins ?? '—',
    },
  ];

  const getTicketStatusPill = (status?: string) => {
    switch (status) {
      case 'in_progress':
        return { dot: 'bg-blue-500', cls: 'text-blue-500 bg-blue-500/10 border-blue-500/20', label: 'In Progress' };
      case 'resolved':
        return { dot: 'bg-emerald-500', cls: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20', label: 'Resolved' };
      case 'closed':
        return { dot: 'bg-dark-400', cls: 'text-dark-400 bg-dark-700/60 border-dark-600/50', label: 'Closed' };
      default:
        return { dot: 'bg-amber-500', cls: 'text-amber-500 bg-amber-500/10 border-amber-500/20', label: 'Pending' };
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Clean Top Header ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-dark-100">
            Dashboard Overview
          </h1>
          <p className="text-xs sm:text-sm text-dark-400 mt-1">
            Monitor users, platform inventory, pending reviews, and live activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/users')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium glass-panel text-dark-200 hover:border-primary-500/40 transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-dark-400" strokeWidth={1.75} />
            <span>Users</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/wallet')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium glass-panel text-dark-200 hover:border-primary-500/40 transition-colors"
          >
            <Wallet className="w-3.5 h-3.5 text-dark-400" strokeWidth={1.75} />
            <span>Wallet</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold app-gradient-btn"
          >
            <Receipt className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Orders</span>
          </button>
        </div>
      </div>

      {/* ── Primary KPI Row (4 Clean Cards) ────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div onClick={() => navigate('/users')} className="cursor-pointer">
          <StatsCard
            label="Total Users"
            value={stats?.totalUsers?.toLocaleString() ?? '—'}
            icon={<Users className="w-4 h-4" strokeWidth={1.75} />}
            color="text-indigo-500"
            hint="Registered accounts"
          />
        </div>
        <div onClick={() => navigate('/hosts')} className="cursor-pointer">
          <StatsCard
            label="Total Hosts"
            value={stats?.totalHosts?.toLocaleString() ?? '—'}
            icon={<Award className="w-4 h-4" strokeWidth={1.75} />}
            color="text-violet-500"
            hint="Active creators"
          />
        </div>
        <div onClick={() => navigate('/agents')} className="cursor-pointer">
          <StatsCard
            label="Total Agents"
            value={stats?.totalAgents?.toLocaleString() ?? '—'}
            icon={<Building2 className="w-4 h-4" strokeWidth={1.75} />}
            color="text-emerald-500"
            hint="Verified partners"
          />
        </div>
        <div onClick={() => navigate('/streams')} className="cursor-pointer">
          <StatsCard
            label="Active Streams"
            value={stats?.activeStreams?.toLocaleString() ?? '—'}
            icon={<Radio className="w-4 h-4" strokeWidth={1.75} />}
            color="text-rose-500"
            hint="Live right now"
          />
        </div>
      </div>

      {/* ── 2-Column Balanced Operations Grid ──────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Inventory & Action Queue */}
        <section className="lg:col-span-7 glass-panel rounded-xl p-5 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-dark-100">Finance &amp; Action Queue</h2>
              <p className="text-xs text-dark-400 mt-0.5">Reserve inventory and items awaiting review</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/wallet')}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-500 hover:underline shrink-0"
            >
              <span>Manage Wallet</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {/* 2 Clean Inventory Balances */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              onClick={() => navigate('/wallet')}
              className="cursor-pointer rounded-xl p-3.5 bg-dark-700/35 border border-dark-700/70 hover:border-primary-500/35 transition-colors flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-dark-400 uppercase tracking-wide">
                  Diamond Inventory
                </p>
                <p className="text-lg sm:text-xl font-bold text-dark-100 tabular-nums mt-1 truncate">
                  {stats?.diamondInventory?.toLocaleString() ?? '—'}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                <DiamondIcon className="w-4 h-4 text-cyan-500" />
              </div>
            </div>

            <div
              onClick={() => navigate('/wallet')}
              className="cursor-pointer rounded-xl p-3.5 bg-dark-700/35 border border-dark-700/70 hover:border-primary-500/35 transition-colors flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-dark-400 uppercase tracking-wide">
                  Coin Inventory
                </p>
                <p className="text-lg sm:text-xl font-bold text-dark-100 tabular-nums mt-1 truncate">
                  {stats?.coinInventory?.toLocaleString() ?? '—'}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                <CoinIcon className="w-4 h-4 text-amber-500" />
              </div>
            </div>
          </div>

          {/* Clean Clickable Pending Queue List */}
          <div className="divide-y divide-dark-700/50 border-t border-dark-700/60 -mx-5 px-5">
            {pendingQueue.map((item) => {
              const Icon = item.icon;
              const hasItems = Number(item.count) > 0;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-dark-700/25 -mx-2 px-2 rounded-lg transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-dark-400 group-hover:text-primary-500 transition-colors shrink-0" strokeWidth={1.75} />
                    <span className="text-sm font-medium text-dark-200 group-hover:text-dark-100 truncate">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums ${
                        hasItems
                          ? 'bg-primary-500/15 text-primary-600 dark:text-primary-400'
                          : 'bg-dark-700/60 text-dark-400'
                      }`}
                    >
                      {item.count}
                    </span>
                    <ChevronRight className="w-4 h-4 text-dark-500 group-hover:text-dark-200 transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Unified Gaming Engines Panel */}
        <section className="lg:col-span-5 glass-panel rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-dark-100">Gaming Engines</h2>
              <p className="text-xs text-dark-400 mt-0.5">Live rounds, bets, and payout counts</p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Active
            </span>
          </div>

          <div className="space-y-3 flex-1 flex flex-col justify-center">
            {gamesSummary.map((game) => {
              const Icon = game.icon;
              return (
                <div
                  key={game.name}
                  className="rounded-xl p-3.5 bg-dark-700/30 border border-dark-700/70 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-lg bg-dark-800 border border-dark-700/80 flex items-center justify-center shrink-0 ${game.accent}`}>
                        <Icon className="w-4 h-4" strokeWidth={1.75} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-dark-100 truncate">{game.name}</p>
                        <p className="text-[11px] text-dark-400 truncate">{game.subtitle}</p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-dark-400 tabular-nums shrink-0">
                      {game.rounds} rounds
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-dark-700/50 text-xs">
                    <div>
                      <span className="text-dark-400 block text-[11px]">Total Bets</span>
                      <span className="font-semibold text-dark-100 tabular-nums">{game.bets}</span>
                    </div>
                    <div>
                      <span className="text-dark-400 block text-[11px]">Total Wins</span>
                      <span className="font-semibold text-emerald-500 tabular-nums">{game.wins}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* ── Recent Support Tickets Section ─────────────────────────── */}
      <section className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-dark-100">Recent Support Tickets</h2>
            <p className="text-xs text-dark-400 mt-0.5">
              Review user inquiries and reply directly to Messenger.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/contact-messages')}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary-500 hover:underline self-start sm:self-auto"
          >
            <span>View All Tickets</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {stats?.recentTickets && stats.recentTickets.length > 0 ? (
          <>
            {/* Desktop Transparent Table */}
            <div className="hidden md:block glass-table-wrap">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="glass-table-head text-dark-400 font-semibold uppercase tracking-wider border-b border-dark-700/70">
                    <tr>
                      <th className="px-4 py-3">Ticket ID</th>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-700/45">
                    {stats.recentTickets.map((t: any) => {
                      const pill = getTicketStatusPill(t.status);
                      return (
                        <tr key={t._id} className="glass-table-row">
                          <td className="px-4 py-3 font-mono font-semibold text-primary-500 whitespace-nowrap">
                            {t.ticketId || `TK-${t._id.slice(-6).toUpperCase()}`}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-dark-100">{t.userId?.nickname || 'Unknown'}</div>
                            <div className="text-[11px] text-dark-400 font-mono">UID: {t.userId?.uid || '—'}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2 py-0.5 rounded-md bg-dark-700/60 text-dark-200 border border-dark-700/80 text-[11px]">
                              {t.category || 'General'}
                            </span>
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <div className="font-medium text-dark-100 truncate">{t.subject}</div>
                            <div className="text-[11px] text-dark-400 truncate mt-0.5">{t.message}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${pill.cls}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
                              {pill.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-dark-400 whitespace-nowrap tabular-nums">
                            {new Date(t.createdAt).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openReviewModal(t)}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-dark-700/80 text-dark-100 hover:border-primary-500/50 hover:text-primary-500 transition-colors inline-flex items-center gap-1.5 ml-auto"
                            >
                              <MessageSquare className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Reply</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden space-y-2.5">
              {stats.recentTickets.map((t: any) => {
                const pill = getTicketStatusPill(t.status);
                return (
                  <div key={t._id} className="rounded-xl p-3.5 bg-dark-700/30 border border-dark-700/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-primary-500">
                        {t.ticketId || `TK-${t._id.slice(-6).toUpperCase()}`}
                      </span>
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${pill.cls}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
                        {pill.label}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-dark-100 line-clamp-1">{t.subject}</p>
                      <p className="text-xs text-dark-400 line-clamp-2 mt-0.5">{t.message}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-dark-700/50 text-xs">
                      <span className="text-dark-400 truncate">
                        {t.userId?.nickname || 'Unknown'} · {new Date(t.createdAt).toLocaleDateString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => openReviewModal(t)}
                        className="px-2.5 py-1 app-gradient-btn rounded-lg text-xs font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        <MessageSquare className="w-3 h-3" strokeWidth={1.75} /> Reply
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="py-10 text-center text-dark-400 text-xs rounded-xl border border-dashed border-dark-700/80">
            No support tickets yet. New user tickets from Help Center will appear here automatically.
          </div>
        )}
      </section>

      {/* ── Quick Ticket Review Modal ─────────────────────────────────── */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            className="glass-panel rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-dark-700/70 glass-table-head flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-xs font-semibold text-primary-500 bg-primary-500/10 border border-primary-500/20 px-2.5 py-1 rounded-lg shrink-0">
                  {selectedTicket.ticketId || `TK-${selectedTicket._id.slice(-6).toUpperCase()}`}
                </span>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-dark-100 truncate">Review Ticket &amp; Reply</h4>
                  <p className="text-[11px] text-dark-400 truncate">
                    {selectedTicket.userId?.nickname || 'Unknown'} (UID: {selectedTicket.userId?.uid || '—'}) • {selectedTicket.category || 'General'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="p-1.5 text-dark-400 hover:text-dark-100 rounded-lg hover:bg-dark-700/50 shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              {replySuccess && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 rounded-xl text-xs font-medium flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{replySuccess}</span>
                </div>
              )}
              {replyError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-500 rounded-xl text-xs font-medium">
                  {replyError}
                </div>
              )}

              <div className="border-b border-dark-700/60 pb-3">
                <span className="text-[11px] text-dark-400 uppercase font-semibold tracking-wider">Subject</span>
                <h3 className="text-base font-semibold text-dark-100 mt-0.5">{selectedTicket.subject}</h3>
                <span className="text-[11px] text-dark-400">Submitted on {new Date(selectedTicket.createdAt).toLocaleString()}</span>
              </div>

              <div className="p-4 bg-dark-700/35 rounded-xl border border-dark-700/60 space-y-1">
                <span className="text-[11px] font-semibold text-amber-500 block uppercase tracking-wider">
                  User Message
                </span>
                <p className="text-xs text-dark-200 leading-relaxed whitespace-pre-wrap">{selectedTicket.message}</p>
              </div>

              {selectedTicket.replies && selectedTicket.replies.length > 0 && (
                <div className="space-y-2 pt-1">
                  <span className="text-xs font-semibold text-dark-300 block">Conversation History</span>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {selectedTicket.replies.map((r: any, idx: number) => {
                      const isStaff = r.sender === 'admin' || r.sender === 'support';
                      return (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-xl border text-xs space-y-1 ${
                            isStaff
                              ? 'bg-primary-500/8 border-primary-500/20 ml-4'
                              : 'bg-dark-700/40 border-dark-700/60 mr-4'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={`font-semibold ${isStaff ? 'text-primary-500' : 'text-dark-300'}`}>
                              {isStaff ? 'Official Support (Admin)' : r.senderName || 'User'}
                            </span>
                            <span className="text-dark-400">
                              {r.createdAt ? new Date(r.createdAt).toLocaleTimeString() : ''}
                            </span>
                          </div>
                          <p className="text-dark-100 whitespace-pre-wrap">{r.message}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] text-dark-400 font-medium">Quick Reply Presets</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Your asset password has been reset. Please verify and change it in Profile > Settings.',
                    'Your issue has been verified and resolved. Thank you for contacting Navo Live Support!',
                    'Please provide your transaction ID or screenshot so our billing team can verify.',
                    'Coins have been credited to your wallet balance. Please pull down to refresh.',
                  ].map((preset, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setReplyMessage((prev) => (prev ? `${prev}\n${preset}` : preset))}
                      className="text-[11px] px-2.5 py-1 bg-dark-700/50 hover:bg-primary-500/10 text-dark-300 hover:text-primary-500 rounded-lg transition-colors border border-dark-700/70"
                    >
                      {preset.slice(0, 34)}...
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <label className="text-xs font-semibold text-dark-200 flex flex-wrap items-center justify-between gap-2">
                  <span>Reply Message</span>
                  <span className="text-[11px] text-emerald-500 font-normal">
                    Delivered directly to user&apos;s Messenger
                  </span>
                </label>
                <textarea
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  rows={4}
                  placeholder="Write your reply..."
                  className="w-full bg-dark-700/40 border border-dark-700/80 rounded-xl p-3 text-xs text-dark-100 placeholder-dark-400 focus:outline-none focus:border-primary-500/50 resize-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-dark-400 font-medium">Status:</span>
                    <div className="min-w-[140px]">
                      <CustomSelect
                        size="sm"
                        value={replyStatus}
                        onChange={setReplyStatus}
                        options={[
                          { value: 'pending', label: 'Pending' },
                          { value: 'in_progress', label: 'In Progress' },
                          { value: 'resolved', label: 'Resolved' },
                          { value: 'closed', label: 'Closed' },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={submittingReply}
                      onClick={() => handleSendReply('closed')}
                      className="px-3 py-1.5 border border-dark-700/80 hover:bg-dark-700/50 text-dark-200 rounded-lg text-xs font-medium transition-colors"
                    >
                      Close Ticket
                    </button>
                    <button
                      type="button"
                      disabled={submittingReply}
                      onClick={() => handleSendReply()}
                      className="px-4 py-1.5 app-gradient-btn rounded-lg text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{submittingReply ? 'Sending...' : 'Send & Update'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 border-t border-dark-700/70 glass-table-head flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="px-4 py-1.5 border border-dark-700/80 hover:bg-dark-700/50 text-dark-200 rounded-lg text-xs font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
