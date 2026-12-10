import { useEffect, useState } from 'react';
import {
  Activity,
  Lock,
  Search,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { adminApi } from '../api';
import { DataTable } from '../components/DataTable';
import { CustomSelect } from '../components/CustomSelect';
import { DiamondIcon, CoinIcon } from '../components/CurrencyIcon';

interface GrantSummary {
  totalAmount: number;
  totalDiamonds: number;
  totalCoins: number;
  count: number;
}

interface AdminOption {
  _id: string;
  name: string;
  email: string;
  uid: string;
  adminLevel: string;
}

const SOURCE_LABELS: Record<string, string> = {
  direct_transfer: 'Direct Grant',
  order_confirm: 'Order Confirm',
  agent_order_confirm: 'Agent Order',
  host_bonus: 'Host Bonus',
};

export const Monitor = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [admins, setAdmins] = useState<AdminOption[]>([]);
  const [summary, setSummary] = useState<GrantSummary>({
    totalAmount: 0,
    totalDiamonds: 0,
    totalCoins: 0,
    count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Filters — default to all given diamonds sorted newest date & time first
  const [adminId, setAdminId] = useState('');
  const [receiver, setReceiver] = useState('');
  const [actionFilter, setActionFilter] = useState('give');
  const [currency, setCurrency] = useState('diamond');
  const [source, setSource] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedReceiver, setAppliedReceiver] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const params: Record<string, any> = { page, limit: 25 };
      if (adminId) params.adminId = adminId;
      if (appliedReceiver.trim()) params.receiver = appliedReceiver.trim();
      if (actionFilter) params.action = actionFilter;
      if (currency) params.currency = currency;
      if (source) params.source = source;
      if (from) params.from = from;
      if (to) params.to = to;
      if (appliedSearch.trim()) params.search = appliedSearch.trim();

      const { data } = await adminApi.getMonitorGrants(params);
      if (data?.success) {
        setRows(data.data || []);
        setTotalPages(data.pagination?.totalPages || 1);
        if (data.summary) setSummary(data.summary);
        if (Array.isArray(data.admins)) setAdmins(data.admins);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load grant monitor records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [page, adminId, actionFilter, currency, source, from, to, appliedSearch, appliedReceiver]);

  const handleApplySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(search);
    setAppliedReceiver(receiver);
  };

  const handleReset = () => {
    setAdminId('');
    setReceiver('');
    setAppliedReceiver('');
    setActionFilter('give');
    setCurrency('diamond');
    setSource('');
    setFrom('');
    setTo('');
    setSearch('');
    setAppliedSearch('');
    setPage(1);
  };

  const columns = [
    {
      key: 'createdAt',
      label: 'Date & Time',
      render: (r: any) => (
        <span className="text-xs text-dark-300 whitespace-nowrap tabular-nums">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'adminName',
      label: 'Admin',
      render: (r: any) => (
        <div className="min-w-[140px]">
          <p className="text-xs font-semibold text-dark-100">{r.adminName || 'Admin'}</p>
          <p className="text-[11px] text-dark-400 truncate max-w-[180px]">{r.adminEmail || '—'}</p>
        </div>
      ),
    },
    {
      key: 'receiverName',
      label: 'Receiver',
      render: (r: any) => (
        <div className="min-w-[130px]">
          <p className="text-xs font-semibold text-dark-100">{r.receiverName || 'User'}</p>
          <p className="text-[11px] font-mono text-dark-400">UID: {r.receiverUid || '—'}</p>
        </div>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      render: (r: any) =>
        (r.action || 'give') === 'deduct' ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-400">
            Deduct
          </span>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-400">
            Give
          </span>
        ),
    },
    {
      key: 'currency',
      label: 'Type',
      render: (r: any) =>
        r.currency === 'diamond' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cyan-500/15 text-cyan-400">
            <DiamondIcon className="w-3 h-3" />
            Diamond
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-400">
            <CoinIcon className="w-3 h-3" />
            Coin
          </span>
        ),
    },
    {
      key: 'amount',
      label: 'Amount',
      render: (r: any) => {
        const isDeduct = (r.action || 'give') === 'deduct';
        return (
          <span
            className={`font-mono font-bold text-xs tabular-nums ${
              isDeduct
                ? 'text-rose-400'
                : r.currency === 'diamond'
                ? 'text-cyan-400'
                : 'text-amber-400'
            }`}
          >
            {isDeduct ? '-' : '+'}
            {Number(r.amount || 0).toLocaleString()}
          </span>
        );
      },
    },
    {
      key: 'source',
      label: 'Source',
      render: (r: any) => (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-dark-700/70 text-dark-200 whitespace-nowrap">
          {SOURCE_LABELS[r.source] || r.source || 'Direct Grant'}
        </span>
      ),
    },
    {
      key: 'reason',
      label: 'Reason / Note',
      render: (r: any) => (
        <span className="text-xs text-dark-300 max-w-[200px] block truncate" title={r.reason || ''}>
          {r.reason || '—'}
        </span>
      ),
    },
    {
      key: 'balance',
      label: 'Balance Before → After',
      render: (r: any) =>
        typeof r.balanceBefore === 'number' && typeof r.balanceAfter === 'number' ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-dark-300 whitespace-nowrap tabular-nums">
            <span>{r.balanceBefore.toLocaleString()}</span>
            <ArrowRight className="w-3 h-3 text-dark-500" />
            <span className="font-semibold text-dark-100">{r.balanceAfter.toLocaleString()}</span>
          </span>
        ) : (
          <span className="text-xs text-dark-500">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-dark-100">Grant Monitor</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-dark-700/70 text-dark-300">
              <Lock className="w-3 h-3" />
              Append-Only
            </span>
          </div>
          <p className="text-xs sm:text-sm text-dark-400 mt-0.5">
            Real-time immutable record of every diamond and coin grant issued from the admin dashboard.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium glass-panel text-dark-200 hover:text-dark-100 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary KPI Cards for Current Filter */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-400">
              Matching Grants
            </span>
            <Activity className="w-4 h-4 text-indigo-400" strokeWidth={1.75} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-dark-100 mt-1.5 tabular-nums">
            {summary.count.toLocaleString()}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-400">
              Diamonds Granted
            </span>
            <DiamondIcon className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-cyan-400 mt-1.5 font-mono tabular-nums">
            {summary.totalDiamonds.toLocaleString()}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-400">
              Coins Granted
            </span>
            <CoinIcon className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-amber-400 mt-1.5 font-mono tabular-nums">
            {summary.totalCoins.toLocaleString()}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-400">
              Total Units (Filtered)
            </span>
            <Activity className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-emerald-400 mt-1.5 font-mono tabular-nums">
            {summary.totalAmount.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <form onSubmit={handleApplySearch} className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Admin
            </label>
            <CustomSelect
              value={adminId}
              onChange={(v) => {
                setAdminId(v);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Admins' },
                ...admins.map((a) => ({
                  value: a._id,
                  label: a.name,
                  sublabel: a.email || a.uid,
                })),
              ]}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Receiver (UID / Name)
            </label>
            <input
              type="text"
              value={receiver}
              onChange={(e) => setReceiver(e.target.value)}
              placeholder="e.g. 100245 or nickname"
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Action
            </label>
            <CustomSelect
              value={actionFilter}
              onChange={(v) => {
                setActionFilter(v);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Actions' },
                { value: 'give', label: 'Give (+)' },
                { value: 'deduct', label: 'Deduct (-)' },
              ]}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Currency Type
            </label>
            <CustomSelect
              value={currency}
              onChange={(v) => {
                setCurrency(v);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Types' },
                { value: 'diamond', label: 'Diamond' },
                { value: 'coin', label: 'Coin' },
              ]}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Grant Source
            </label>
            <CustomSelect
              value={source}
              onChange={(v) => {
                setSource(v);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Sources' },
                { value: 'direct_transfer', label: 'Direct Grant' },
                { value: 'order_confirm', label: 'Order Confirm' },
                { value: 'agent_order_confirm', label: 'Agent Order' },
                { value: 'host_bonus', label: 'Host Bonus' },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              From Date
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-dark-100 focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              To Date
            </label>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-dark-100 focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Search
            </label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-dark-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search admin, receiver, reason..."
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl pl-8 pr-3 py-2 text-xs sm:text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-4 py-2 rounded-xl text-xs font-semibold app-gradient-btn"
            >
              Apply Filters
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-dark-700/80 text-dark-300 hover:text-dark-100 hover:bg-dark-700/50"
              title="Reset all filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </form>

      {/* Error State */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs sm:text-sm p-4 rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
      />
    </div>
  );
};
