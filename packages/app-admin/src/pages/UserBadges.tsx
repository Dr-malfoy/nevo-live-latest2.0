import { useEffect, useRef, useState } from 'react';
import {
  Search,
  Award,
  Gem,
  Sparkles,
  Trash2,
  PlusCircle,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import { adminApi } from '../api';
import { DataTable } from '../components/DataTable';
import { CustomSelect } from '../components/CustomSelect';

export const UserBadges = () => {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [badgeFilter, setBadgeFilter] = useState<'all' | 'any' | 'seller' | 'host' | 'equipped'>('any');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const reqSeq = useRef(0);

  // Remove Modal
  const [removeTarget, setRemoveTarget] = useState<{
    user: any;
    category: 'seller' | 'host' | 'equipped';
    label: string;
  } | null>(null);
  const [removeReason, setRemoveReason] = useState('');
  const [endActiveStream, setEndActiveStream] = useState(false);
  const [removeSaving, setRemoveSaving] = useState(false);
  const [removeErr, setRemoveErr] = useState('');

  // Assign Modal
  const [assignTarget, setAssignTarget] = useState<any | null>(null);
  const [assignCategory, setAssignCategory] = useState<'seller' | 'host'>('seller');
  const [assignValue, setAssignValue] = useState('diamond_seller');
  const [assignReason, setAssignReason] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);
  const [assignErr, setAssignErr] = useState('');

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  useEffect(() => {
    const t = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) setPage(1);
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = async (p: number, s: string, f: string) => {
    const id = ++reqSeq.current;
    setLoading(true);
    setError('');
    try {
      const params: Record<string, any> = { page: p, limit: 20, badgeFilter: f };
      if (s) params.search = s;
      const { data } = await adminApi.getUserBadges(params);
      if (id !== reqSeq.current) return;
      if (data?.success) {
        setUsers(Array.isArray(data.data) ? data.data : []);
        setTotalPages(Math.max(1, data.pagination?.totalPages || 1));
        setTotalCount(data.pagination?.total ?? 0);
      } else {
        setError(data?.error || 'Failed to load user badges');
      }
    } catch (err: any) {
      if (id !== reqSeq.current) return;
      setError(err?.response?.data?.error || 'Failed to load user badges');
      setUsers([]);
    } finally {
      if (id === reqSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    load(page, debouncedSearch, badgeFilter);
  }, [page, debouncedSearch, badgeFilter]);

  const openRemove = (user: any, category: 'seller' | 'host' | 'equipped', label: string) => {
    setRemoveTarget({ user, category, label });
    setRemoveReason('');
    setEndActiveStream(false);
    setRemoveErr('');
  };

  const handleConfirmRemove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!removeTarget || removeSaving) return;
    if (removeReason.trim().length < 3) {
      setRemoveErr('A reason (at least 3 characters) is required');
      return;
    }
    setRemoveSaving(true);
    setRemoveErr('');
    try {
      const { data } = await adminApi.removeUserBadge(removeTarget.user._id, {
        category: removeTarget.category,
        reason: removeReason.trim(),
        endActiveStream: removeTarget.category === 'host' ? endActiveStream : false,
      });
      if (data?.success) {
        showBanner(
          'success',
          `Removed ${removeTarget.label} from ${removeTarget.user.nickname}. Database and app status updated.`
        );
        setRemoveTarget(null);
        load(page, debouncedSearch, badgeFilter);
      }
    } catch (err: any) {
      setRemoveErr(err?.response?.data?.error || 'Failed to remove badge');
    } finally {
      setRemoveSaving(false);
    }
  };

  const openAssign = (user: any) => {
    setAssignTarget(user);
    setAssignCategory('seller');
    setAssignValue('diamond_seller');
    setAssignReason('');
    setAssignErr('');
  };

  const handleConfirmAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || assignSaving) return;
    if (assignReason.trim().length < 3) {
      setAssignErr('A reason (at least 3 characters) is required');
      return;
    }
    setAssignSaving(true);
    setAssignErr('');
    try {
      const { data } = await adminApi.assignUserBadge(assignTarget._id, {
        category: assignCategory,
        value: assignValue,
        reason: assignReason.trim(),
      });
      if (data?.success) {
        showBanner(
          'success',
          `Assigned ${assignValue.replace('_', ' ')} (${assignCategory}) badge to ${assignTarget.nickname}.`
        );
        setAssignTarget(null);
        load(page, debouncedSearch, badgeFilter);
      }
    } catch (err: any) {
      setAssignErr(err?.response?.data?.error || 'Failed to assign badge');
    } finally {
      setAssignSaving(false);
    }
  };

  const columns = [
    {
      key: 'user',
      label: 'User',
      render: (r: any) => (
        <div className="min-w-[150px]">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-dark-100 text-xs sm:text-sm truncate max-w-[160px]">
              {r.nickname || r.fullName || '—'}
            </span>
            {r.isLive && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-400">
                <Radio className="w-2.5 h-2.5 animate-pulse" /> LIVE
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono text-dark-400">UID: {r.uid || '—'}</p>
          {r.email && <p className="text-[11px] text-dark-400 truncate max-w-[180px]">{r.email}</p>}
        </div>
      ),
    },
    {
      key: 'sellerBadge',
      label: 'Seller Badge',
      render: (r: any) => {
        const hasDiamond =
          r.sellerType === 'diamond_seller' || r.isDiamondSeller || r.diamondSellerBadge || r.role === 'diamond_seller';
        const sellerLabel = hasDiamond
          ? 'Diamond Seller'
          : r.sellerType === 'official'
          ? 'Official Seller'
          : r.sellerType === 'paylor'
          ? 'Paylor Seller'
          : null;

        if (!sellerLabel) return <span className="text-xs text-dark-500">None</span>;
        return (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cyan-500/15 text-cyan-400 whitespace-nowrap">
              <Gem className="w-3 h-3" />
              {sellerLabel}
            </span>
            <button
              type="button"
              onClick={() => openRemove(r, 'seller', sellerLabel)}
              className="p-1 rounded-md text-rose-400 hover:bg-rose-500/15 transition-colors"
              title={`Remove ${sellerLabel}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
    {
      key: 'hostBadge',
      label: 'Host Badge',
      render: (r: any) => {
        if (!r.hostBadge || r.hostBadge === 'none') {
          return <span className="text-xs text-dark-500">None</span>;
        }
        const label = r.hostBadge === 'alpha' ? 'Alpha Host' : 'Aurora Host';
        return (
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                r.hostBadge === 'alpha'
                  ? 'bg-amber-500/15 text-amber-400'
                  : 'bg-pink-500/15 text-pink-400'
              }`}
            >
              <Award className="w-3 h-3" />
              {label}
            </span>
            <button
              type="button"
              onClick={() => openRemove(r, 'host', label)}
              className="p-1 rounded-md text-rose-400 hover:bg-rose-500/15 transition-colors"
              title={`Remove ${label}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
    {
      key: 'equippedBadge',
      label: 'Equipped Store Badge',
      render: (r: any) => {
        if (!r.equippedBadge?.name) return <span className="text-xs text-dark-500">None</span>;
        return (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-primary-500/15 text-primary-400 whitespace-nowrap">
              <Sparkles className="w-3 h-3" />
              {r.equippedBadge.name}
            </span>
            <button
              type="button"
              onClick={() => openRemove(r, 'equipped', `Equipped Badge (${r.equippedBadge.name})`)}
              className="p-1 rounded-md text-rose-400 hover:bg-rose-500/15 transition-colors"
              title="Unequip store badge"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Assign',
      render: (r: any) => (
        <button
          type="button"
          onClick={() => openAssign(r)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold app-gradient-btn"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Assign Badge</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-dark-100">User Badges</h2>
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-dark-700/70 text-dark-300 tabular-nums">
              {totalCount.toLocaleString()} matching
            </span>
          </div>
          <p className="text-xs sm:text-sm text-dark-400 mt-0.5">
            View, assign, and permanently remove Seller, Host, and Equipped badges in the database. All changes are audited.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-dark-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, UID, email, phone..."
              className="w-full glass-panel rounded-xl pl-9 pr-8 py-2 text-sm text-dark-100 placeholder-dark-400 focus:outline-none focus:ring-2 focus:ring-primary-500/40"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-100"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => load(page, debouncedSearch, badgeFilter)}
            className="p-2.5 glass-panel rounded-xl text-dark-300 hover:text-dark-100 shrink-0"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { key: 'any', label: 'Users with Badges' },
          { key: 'seller', label: 'Seller Badges' },
          { key: 'host', label: 'Host Badges' },
          { key: 'equipped', label: 'Equipped Store Badges' },
          { key: 'all', label: 'All Users' },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => {
              setBadgeFilter(f.key as any);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
              badgeFilter === f.key
                ? 'app-gradient-btn'
                : 'glass-panel text-dark-300 hover:text-dark-100'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm flex items-center justify-between border ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs sm:text-sm p-3.5 rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <DataTable
        columns={columns}
        data={users}
        loading={loading}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
      />

      {/* Remove Badge Confirmation Modal */}
      {removeTarget && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 modal-backdrop-enter">
          <form
            onSubmit={handleConfirmRemove}
            className="glass-panel rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl modal-panel-enter"
          >
            <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
              <h3 className="text-base font-bold text-dark-100 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-500" /> Remove Badge
              </h3>
              <button type="button" onClick={() => setRemoveTarget(null)} className="text-dark-400 hover:text-dark-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs sm:text-sm text-dark-300 space-y-2">
              <p>
                Remove <span className="font-bold text-rose-400">{removeTarget.label}</span> from{' '}
                <span className="font-semibold text-dark-100">{removeTarget.user.nickname}</span> (UID:{' '}
                {removeTarget.user.uid})?
              </p>
              <p className="text-xs text-dark-400">
                The badge and associated role flags will be cleared in MongoDB immediately so it disappears in the main app. User earnings, orders, and history are preserved.
              </p>
            </div>

            {removeTarget.category === 'host' && removeTarget.user.isLive && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  This user is currently live!
                </p>
                <p className="text-[11px] text-dark-300">
                  By default, removing the host badge will NOT abruptly end their current stream.
                </p>
                <label className="flex items-center gap-2 text-xs text-dark-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={endActiveStream}
                    onChange={(e) => setEndActiveStream(e.target.checked)}
                    className="rounded accent-rose-500"
                  />
                  <span>Also end active live stream now</span>
                </label>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-dark-300 block mb-1">
                Reason (Required)
              </label>
              <input
                type="text"
                required
                value={removeReason}
                onChange={(e) => setRemoveReason(e.target.value)}
                placeholder="e.g. Policy violation / Seller contract ended"
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3.5 py-2 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            {removeErr && (
              <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-2.5 rounded-lg">
                {removeErr}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 border border-dark-700/70 hover:bg-dark-700/50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={removeSaving}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
              >
                {removeSaving ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign Badge Modal */}
      {assignTarget && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 modal-backdrop-enter">
          <form
            onSubmit={handleConfirmAssign}
            className="glass-panel rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl modal-panel-enter"
          >
            <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
              <h3 className="text-base font-bold text-dark-100">
                Assign Badge — {assignTarget.nickname}
              </h3>
              <button type="button" onClick={() => setAssignTarget(null)} className="text-dark-400 hover:text-dark-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAssignCategory('seller');
                  setAssignValue('diamond_seller');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                  assignCategory === 'seller'
                    ? 'border-primary-500/60 bg-primary-500/15 text-primary-400'
                    : 'border-dark-700 text-dark-400'
                }`}
              >
                Seller Badge
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignCategory('host');
                  setAssignValue('alpha');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                  assignCategory === 'host'
                    ? 'border-primary-500/60 bg-primary-500/15 text-primary-400'
                    : 'border-dark-700 text-dark-400'
                }`}
              >
                Host Badge
              </button>
            </div>

            <div>
              <label className="text-xs font-semibold text-dark-300 block mb-1">Badge Type</label>
              <CustomSelect
                value={assignValue}
                onChange={setAssignValue}
                options={
                  assignCategory === 'seller'
                    ? [
                        { value: 'diamond_seller', label: 'Diamond Seller' },
                        { value: 'official', label: 'Official Seller' },
                        { value: 'paylor', label: 'Paylor Seller' },
                      ]
                    : [
                        { value: 'alpha', label: 'Alpha Host' },
                        { value: 'aurora', label: 'Aurora Host' },
                      ]
                }
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-dark-300 block mb-1">
                Reason (Required)
              </label>
              <input
                type="text"
                required
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="e.g. Approved seller verification / Official host"
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3.5 py-2 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
              />
            </div>

            {assignErr && (
              <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-2.5 rounded-lg">
                {assignErr}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 border border-dark-700/70 hover:bg-dark-700/50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assignSaving}
                className="px-4 py-2 rounded-xl text-xs font-semibold app-gradient-btn disabled:opacity-50"
              >
                {assignSaving ? 'Assigning...' : 'Confirm Assign'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
