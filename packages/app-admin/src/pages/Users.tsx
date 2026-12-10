import { useEffect, useRef, useState } from 'react';
import {
  Search,
  MinusCircle,
  X,
  ArrowRight,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  ShieldAlert,
  Eye,
  Edit2,
  Ban,
  CheckCircle2,
  Trash2,
  KeyRound,
  MoreVertical,
  Shield,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { adminApi } from '../api';
import { DataTable } from '../components/DataTable';
import { DiamondIcon, CoinIcon } from '../components/CurrencyIcon';
import { useAdminAuth } from '../stores/adminAuth';
import { UserDetailsDrawer } from '../components/users/UserDetailsDrawer';
import { EditUserModal } from '../components/users/EditUserModal';
import { BanUserModal } from '../components/users/BanUserModal';
import { DeleteUserModal } from '../components/users/DeleteUserModal';
import { ResetPasswordModal } from '../components/users/ResetPasswordModal';

type StatusFilter = 'active' | 'banned' | 'deleted' | 'all';

const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'banned', label: 'Banned' },
  { value: 'deleted', label: 'Deleted' },
  { value: 'all', label: 'All' },
];

function isSyntheticPhone(phone?: string): boolean {
  if (!phone) return true;
  return /^(google_|fb_|email_|deleted_)/i.test(phone.trim());
}

export const Users = () => {
  const { hasPermission, user: currentAdmin } = useAdminAuth();
  const canView = hasPermission('users.view') || hasPermission('users');
  const canEdit = hasPermission('users.edit');
  const canBan = hasPermission('users.ban');
  const canDelete = hasPermission('users.delete');
  const canResetPassword = hasPermission('users.resetPassword');
  const canDeduct = hasPermission('wallet_deduct') || hasPermission('wallet');
  const canManageBadges = hasPermission('users') || hasPermission('user_badges');
  const canManageHostBadges = hasPermission('hosts');

  const isSelf = (id: string) => Boolean(currentAdmin?._id && String(currentAdmin._id) === String(id));
  const isProtectedRow = (r: any) =>
    Boolean(r?.isAdmin || r?.role === 'admin' || (r?._id && isSelf(r._id)));

  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const requestSeqRef = useRef(0);

  // Action modals / drawer state
  const [viewUserId, setViewUserId] = useState<string | null>(null);
  const [editUser, setEditUser] = useState<any | null>(null);
  const [banTarget, setBanTarget] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [resetTarget, setResetTarget] = useState<any | null>(null);

  // Overflow "..." menu state (fixed positioning to avoid clipping inside overflow-x-auto)
  const [menuState, setMenuState] = useState<{
    user: any;
    top: number;
    left: number;
  } | null>(null);

  // Deduct-only modal state (Send / Add remains exclusively in Wallet Manager)
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [modalCurrency, setModalCurrency] = useState<'diamond' | 'coin'>('diamond');
  const [modalAmount, setModalAmount] = useState('');
  const [modalReason, setModalReason] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [modalSaving, setModalSaving] = useState(false);
  const [modalMsg, setModalMsg] = useState('');
  const [modalErr, setModalErr] = useState('');

  // Close overflow menu on scroll/resize/escape
  useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuState]);

  // 300ms debounced search; resets pagination to page 1 when search term changes
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = async (p: number, s: string, st: StatusFilter) => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const params: Record<string, any> = { page: p, limit: 20, status: st };
      if (s) params.search = s;
      const { data } = await adminApi.getUsers(params);
      if (reqId !== requestSeqRef.current) return;
      if (data?.success) {
        setUsers(Array.isArray(data.data) ? data.data : []);
        setTotalPages(Math.max(1, data.pagination?.totalPages || 1));
        setTotalCount(data.pagination?.total ?? 0);
      } else {
        setLoadError(data?.error || 'Failed to load users');
      }
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setLoadError(err?.response?.data?.error || 'Failed to load users. Please try again.');
      setUsers([]);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    load(page, debouncedSearch, statusFilter);
  }, [page, debouncedSearch, statusFilter]);

  const reloadCurrent = () => load(page, debouncedSearch, statusFilter);

  const handleStatusChange = (next: StatusFilter) => {
    if (next === statusFilter) return;
    setStatusFilter(next);
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  };

  const openDeductModal = (user: any) => {
    setSelectedUser(user);
    setModalCurrency('diamond');
    setModalAmount('');
    setModalReason('');
    setConfirmStep(false);
    setIdempotencyKey(`deduct_${user._id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    setModalMsg('');
    setModalErr('');
  };

  const handlePrepareConfirm = () => {
    if (!selectedUser) return;
    setModalErr('');
    const numAmount = parseInt(modalAmount, 10);
    if (!Number.isInteger(numAmount) || numAmount <= 0) {
      setModalErr('Please enter a valid positive whole number');
      return;
    }
    const currentBal =
      modalCurrency === 'diamond' ? selectedUser.diamonds ?? 0 : selectedUser.coins ?? 0;
    if (numAmount > currentBal) {
      setModalErr(
        `Cannot deduct more than user's current ${modalCurrency} balance (${currentBal.toLocaleString()})`
      );
      return;
    }
    if (modalReason.trim().length < 3) {
      setModalErr('A reason (at least 3 characters) is required for deductions');
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmDeduct = async () => {
    if (!selectedUser || modalSaving) return;
    const numAmount = parseInt(modalAmount, 10);
    setModalSaving(true);
    setModalMsg('');
    setModalErr('');
    try {
      const targetId = selectedUser.uid || selectedUser._id;
      const res = await adminApi.deductCurrency({
        targetId,
        currency: modalCurrency,
        amount: numAmount,
        reason: modalReason.trim(),
        idempotencyKey,
      });

      const updatedRecipient = res.data?.data?.recipient;
      if (updatedRecipient) {
        setSelectedUser((prev: any) =>
          prev
            ? {
                ...prev,
                diamonds: updatedRecipient.diamonds,
                coins: updatedRecipient.coins,
              }
            : prev
        );
      }

      setModalMsg(
        `Deducted ${numAmount.toLocaleString()} ${modalCurrency}s from ${selectedUser.nickname}.`
      );
      setModalAmount('');
      setModalReason('');
      setConfirmStep(false);
      setIdempotencyKey(
        `deduct_${selectedUser._id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      );
      reloadCurrent();
    } catch (e: any) {
      setModalErr(e.response?.data?.error || 'Deduction failed');
      setConfirmStep(false);
    } finally {
      setModalSaving(false);
    }
  };

  const openActionMenu = (e: React.MouseEvent<HTMLButtonElement>, user: any) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 196;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    const estimatedHeight = 260;
    const top =
      rect.bottom + estimatedHeight > window.innerHeight
        ? Math.max(8, rect.top - estimatedHeight)
        : rect.bottom + 6;
    setMenuState((prev) =>
      prev && prev.user._id === user._id ? null : { user, top, left }
    );
  };

  const renderStatusBadge = (r: any) => {
    if (r.isDeleted) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-500/20 text-zinc-300 border border-zinc-500/30 whitespace-nowrap">
          Deleted
        </span>
      );
    }
    if (r.isBanned) {
      return (
        <span
          className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/30 whitespace-nowrap"
          title={r.banReason ? `Ban reason: ${r.banReason}` : 'Banned'}
        >
          Banned
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 whitespace-nowrap">
        Active
      </span>
    );
  };

  const renderDesktopActions = (r: any) => {
    const protectedAcc = isProtectedRow(r);
    const isDeleted = Boolean(r.isDeleted);

    return (
      <div className="flex items-center gap-1 whitespace-nowrap">
        {/* Desktop (xl+): compact icon buttons with tooltips */}
        <div className="hidden xl:flex items-center gap-1">
          {canView && (
            <button
              type="button"
              onClick={() => setViewUserId(r._id)}
              title="View user details"
              aria-label={`View ${r.nickname}`}
              className="p-1.5 rounded-lg text-dark-300 hover:text-dark-100 hover:bg-dark-700/70 transition-colors"
            >
              <Eye className="w-4 h-4" />
            </button>
          )}
          {canEdit && !isDeleted && (
            <button
              type="button"
              onClick={() => setEditUser(r)}
              title="Edit user profile"
              aria-label={`Edit ${r.nickname}`}
              className="p-1.5 rounded-lg text-sky-400 hover:bg-sky-500/15 transition-colors"
            >
              <Edit2 className="w-4 h-4" />
            </button>
          )}
          {canBan && !isDeleted && !protectedAcc && (
            <button
              type="button"
              onClick={() => setBanTarget(r)}
              title={r.isBanned ? 'Unban user' : 'Ban user'}
              aria-label={r.isBanned ? `Unban ${r.nickname}` : `Ban ${r.nickname}`}
              className={`p-1.5 rounded-lg transition-colors ${
                r.isBanned
                  ? 'text-emerald-400 hover:bg-emerald-500/15'
                  : 'text-amber-400 hover:bg-amber-500/15'
              }`}
            >
              {r.isBanned ? <CheckCircle2 className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
            </button>
          )}
          {canResetPassword && !isDeleted && !protectedAcc && (
            <button
              type="button"
              onClick={() => setResetTarget(r)}
              title="Reset password & view login info"
              aria-label={`Reset password for ${r.nickname}`}
              className="p-1.5 rounded-lg text-indigo-400 hover:bg-indigo-500/15 transition-colors"
            >
              <KeyRound className="w-4 h-4" />
            </button>
          )}
          {canDeduct && !isDeleted && (
            <button
              type="button"
              onClick={() => openDeductModal(r)}
              title="Deduct Diamonds or Coins"
              aria-label={`Deduct balance from ${r.nickname}`}
              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition-colors"
            >
              <MinusCircle className="w-4 h-4" />
            </button>
          )}
          {canDelete && !isDeleted && !protectedAcc && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              title="Delete user"
              aria-label={`Delete ${r.nickname}`}
              className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Tablet (md to xl): View + "..." dropdown menu so actions never overflow */}
        <div className="flex xl:hidden items-center gap-1">
          {canView && (
            <button
              type="button"
              onClick={() => setViewUserId(r._id)}
              title="View user details"
              className="p-1.5 rounded-lg text-dark-300 hover:text-dark-100 hover:bg-dark-700/70"
            >
              <Eye className="w-4 h-4" />
            </button>
          )}
          {!isDeleted && (
            <button
              type="button"
              onClick={(e) => openActionMenu(e, r)}
              title="More actions"
              aria-label={`Actions for ${r.nickname}`}
              className="p-1.5 rounded-lg text-dark-300 hover:text-dark-100 hover:bg-dark-700/70"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const columns = [
    {
      key: 'uid',
      label: 'UID',
      render: (r: any) => <span className="font-mono text-xs">{r.uid || '—'}</span>,
    },
    {
      key: 'nickname',
      label: 'User',
      render: (r: any) => (
        <div className="min-w-[140px]">
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-dark-100 text-xs sm:text-sm truncate max-w-[170px]">
              {r.nickname || r.fullName || '—'}
            </p>
            {(r.isAdmin || r.role === 'admin') && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/20 text-indigo-300"
                title="Protected Admin Account"
              >
                <Shield className="w-2.5 h-2.5" />
                Admin
              </span>
            )}
          </div>
          {r.email && (
            <p className="text-[11px] text-dark-400 truncate max-w-[180px]">{r.email}</p>
          )}
        </div>
      ),
    },
    {
      key: 'phone',
      label: 'Phone',
      render: (r: any) => (
        <span className="font-mono text-xs text-dark-300 whitespace-nowrap">
          {!isSyntheticPhone(r.phone) ? r.phone : '—'}
        </span>
      ),
    },
    { key: 'level', label: 'Level' },
    {
      key: 'diamonds',
      label: 'Diamonds',
      render: (r: any) => (
        <span className="font-mono text-cyan-400 flex items-center gap-1 tabular-nums whitespace-nowrap">
          <DiamondIcon className="w-3.5 h-3.5" />
          {(r.diamonds ?? 0).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'coins',
      label: 'Coins',
      render: (r: any) => (
        <span className="font-mono text-yellow-400 flex items-center gap-1 tabular-nums whitespace-nowrap">
          <CoinIcon className="w-3.5 h-3.5" />
          {(r.coins ?? 0).toLocaleString()}
        </span>
      ),
    },
    { key: 'isAgent', label: 'Agent', render: (r: any) => (r.isAgent ? '✓' : '—') },
    {
      key: 'status',
      label: 'Status',
      render: (r: any) => renderStatusBadge(r),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r: any) => renderDesktopActions(r),
    },
  ];

  const currentSelectedBalance = selectedUser
    ? modalCurrency === 'diamond'
      ? selectedUser.diamonds ?? 0
      : selectedUser.coins ?? 0
    : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-dark-100">Users</h2>
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-dark-700/70 text-dark-300 tabular-nums">
              {totalCount.toLocaleString()} total
            </span>
          </div>
          <p className="text-xs text-dark-400 mt-0.5">
            Search users by name, UID, email, or phone. View details, edit profiles, ban/unban, reset passwords, or manage badges.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-72">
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
                onClick={handleClearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-100 p-0.5"
                aria-label="Clear search"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={reloadCurrent}
            className="p-2.5 glass-panel rounded-xl text-dark-300 hover:text-dark-100 shrink-0 transition-colors"
            title="Refresh users"
            aria-label="Refresh users"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => handleStatusChange(tab.value)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                active
                  ? tab.value === 'banned'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : tab.value === 'deleted'
                    ? 'bg-zinc-500/20 text-zinc-200 border-zinc-500/40'
                    : 'bg-primary-500/20 text-primary-300 border-primary-500/40'
                  : 'glass-panel text-dark-400 hover:text-dark-100 border-transparent'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loadError && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs sm:text-sm p-3.5 rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={reloadCurrent}
            className="text-xs font-semibold underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Desktop & Tablet Table View (md+) */}
      <div className="hidden md:block">
        <DataTable
          columns={columns}
          data={users}
          loading={loading}
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      </div>

      {/* Mobile Responsive Card View (<md) — zero horizontal overflow */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="glass-panel rounded-2xl py-12 flex items-center justify-center gap-2 text-sm text-dark-400">
            <span className="w-4 h-4 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
            <span>Loading users...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="glass-panel rounded-2xl py-12 text-center text-sm text-dark-400">
            No users found
          </div>
        ) : (
          users.map((r) => {
            const isDeleted = Boolean(r.isDeleted);
            return (
              <div key={r._id} className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-bold text-dark-100 text-sm truncate max-w-[180px]">
                        {r.nickname || r.fullName || '—'}
                      </p>
                      {(r.isAdmin || r.role === 'admin') && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/20 text-indigo-300">
                          <Shield className="w-2.5 h-2.5" /> Admin
                        </span>
                      )}
                      {renderStatusBadge(r)}
                    </div>
                    <p className="text-[11px] font-mono text-dark-400 mt-0.5">
                      UID: {r.uid || '—'} · Lv.{r.level ?? 1}
                    </p>
                    {(r.email || !isSyntheticPhone(r.phone)) && (
                      <p className="text-[11px] text-dark-400 truncate mt-0.5">
                        {r.email || r.phone}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {canView && (
                      <button
                        type="button"
                        onClick={() => setViewUserId(r._id)}
                        className="p-2 rounded-lg bg-dark-700/60 text-dark-200 hover:text-dark-100"
                        title="View user details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    )}
                    {!isDeleted && (
                      <button
                        type="button"
                        onClick={(e) => openActionMenu(e, r)}
                        className="p-2 rounded-lg bg-dark-700/60 text-dark-200 hover:text-dark-100"
                        title="More actions"
                        aria-label={`Actions for ${r.nickname}`}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Balances */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-dark-900/50 rounded-xl px-3 py-2 flex items-center justify-between">
                    <span className="text-dark-400">Diamonds</span>
                    <span className="font-mono text-cyan-400 flex items-center gap-1 tabular-nums">
                      <DiamondIcon className="w-3 h-3" />
                      {(r.diamonds ?? 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="bg-dark-900/50 rounded-xl px-3 py-2 flex items-center justify-between">
                    <span className="text-dark-400">Coins</span>
                    <span className="font-mono text-yellow-400 flex items-center gap-1 tabular-nums">
                      <CoinIcon className="w-3 h-3" />
                      {(r.coins ?? 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Mobile Pagination */}
        {totalPages > 1 && (
          <div className="glass-panel rounded-xl flex items-center justify-between px-3 py-2.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-dark-700/80 text-dark-200 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <span className="text-xs text-dark-400 tabular-nums">
              Page <span className="font-semibold text-dark-100">{page}</span> / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-dark-700/80 text-dark-200 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Fixed-position Overflow "..." Action Menu */}
      {menuState && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenuState(null)}
            aria-hidden="true"
          />
          <div
            style={{ top: menuState.top, left: menuState.left }}
            className="fixed z-50 w-48 glass-panel border border-dark-700/80 rounded-xl shadow-2xl py-1.5 text-xs"
          >
            {canView && (
              <button
                type="button"
                onClick={() => {
                  const id = menuState.user._id;
                  setMenuState(null);
                  setViewUserId(id);
                }}
                className="w-full px-3 py-2 text-left text-dark-100 hover:bg-dark-700/60 flex items-center gap-2"
              >
                <Eye className="w-3.5 h-3.5 text-dark-300" /> View Details
              </button>
            )}
            {canEdit && !menuState.user.isDeleted && (
              <button
                type="button"
                onClick={() => {
                  const u = menuState.user;
                  setMenuState(null);
                  setEditUser(u);
                }}
                className="w-full px-3 py-2 text-left text-sky-400 hover:bg-dark-700/60 flex items-center gap-2"
              >
                <Edit2 className="w-3.5 h-3.5" /> Edit Profile
              </button>
            )}
            {canBan && !menuState.user.isDeleted && !isProtectedRow(menuState.user) && (
              <button
                type="button"
                onClick={() => {
                  const u = menuState.user;
                  setMenuState(null);
                  setBanTarget(u);
                }}
                className={`w-full px-3 py-2 text-left hover:bg-dark-700/60 flex items-center gap-2 ${
                  menuState.user.isBanned ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {menuState.user.isBanned ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Unban User
                  </>
                ) : (
                  <>
                    <Ban className="w-3.5 h-3.5" /> Ban User
                  </>
                )}
              </button>
            )}
            {canResetPassword && !menuState.user.isDeleted && !isProtectedRow(menuState.user) && (
              <button
                type="button"
                onClick={() => {
                  const u = menuState.user;
                  setMenuState(null);
                  setResetTarget(u);
                }}
                className="w-full px-3 py-2 text-left text-indigo-400 hover:bg-dark-700/60 flex items-center gap-2"
              >
                <KeyRound className="w-3.5 h-3.5" /> Reset Password
              </button>
            )}
            {canDeduct && !menuState.user.isDeleted && (
              <button
                type="button"
                onClick={() => {
                  const u = menuState.user;
                  setMenuState(null);
                  openDeductModal(u);
                }}
                className="w-full px-3 py-2 text-left text-rose-400 hover:bg-dark-700/60 flex items-center gap-2"
              >
                <MinusCircle className="w-3.5 h-3.5" /> Deduct Balance
              </button>
            )}
            {canDelete && !menuState.user.isDeleted && !isProtectedRow(menuState.user) && (
              <>
                <div className="my-1 border-t border-dark-700/70" />
                <button
                  type="button"
                  onClick={() => {
                    const u = menuState.user;
                    setMenuState(null);
                    setDeleteTarget(u);
                  }}
                  className="w-full px-3 py-2 text-left text-red-400 hover:bg-red-500/15 flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete User
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Details Drawer */}
      <UserDetailsDrawer
        userId={viewUserId}
        onClose={() => setViewUserId(null)}
        canEdit={canEdit}
        canBan={canBan}
        canDelete={canDelete}
        canResetPassword={canResetPassword}
        isSelf={isSelf}
        onEdit={(u) => setEditUser(u)}
        onBanToggle={(u) => setBanTarget(u)}
        onDelete={(u) => setDeleteTarget(u)}
        onResetPassword={(u) => setResetTarget(u)}
      />

      {/* Edit Modal */}
      <EditUserModal
        user={editUser}
        canManageSellerBadge={canManageBadges}
        canManageHostBadge={canManageHostBadges}
        onClose={() => setEditUser(null)}
        onSaved={reloadCurrent}
      />

      {/* Ban / Unban Modal */}
      <BanUserModal
        user={banTarget}
        onClose={() => setBanTarget(null)}
        onCompleted={reloadCurrent}
      />

      {/* Delete Confirmation Modal */}
      <DeleteUserModal
        user={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={reloadCurrent}
      />

      {/* Reset Password / Contact Reveal Modal */}
      <ResetPasswordModal
        user={resetTarget}
        onClose={() => setResetTarget(null)}
      />

      {/* Deduct-Only Modal with Confirmation Step */}
      {selectedUser && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop-enter">
          <div className="glass-panel rounded-2xl w-full max-w-md p-5 sm:p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto modal-panel-enter">
            <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
              <h3 className="font-bold text-dark-100 text-base sm:text-lg flex items-center gap-2">
                <MinusCircle className="w-5 h-5 text-rose-500" /> Deduct Balance
              </h3>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="text-dark-400 hover:text-dark-100 p-1 rounded-lg hover:bg-dark-700/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Recipient summary */}
            <div className="bg-dark-900/60 border border-dark-700/60 rounded-xl p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold text-dark-100">{selectedUser.nickname}</p>
                <p className="text-xs text-dark-400 font-mono">UID: {selectedUser.uid}</p>
              </div>
              <div className="text-right text-xs space-y-0.5">
                <p className="text-cyan-400 font-mono flex items-center justify-end gap-1 tabular-nums">
                  <DiamondIcon className="w-3 h-3" /> {(selectedUser.diamonds ?? 0).toLocaleString()}
                </p>
                <p className="text-yellow-400 font-mono flex items-center justify-end gap-1 tabular-nums">
                  <CoinIcon className="w-3 h-3" /> {(selectedUser.coins ?? 0).toLocaleString()}
                </p>
              </div>
            </div>

            {!confirmStep ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setModalCurrency('diamond');
                      setModalErr('');
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                      modalCurrency === 'diamond'
                        ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-400'
                        : 'bg-dark-900/50 border-dark-700 text-dark-400'
                    }`}
                  >
                    <DiamondIcon className="w-4 h-4 text-cyan-400" /> Diamond
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalCurrency('coin');
                      setModalErr('');
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                      modalCurrency === 'coin'
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-400'
                        : 'bg-dark-900/50 border-dark-700 text-dark-400'
                    }`}
                  >
                    <CoinIcon className="w-4 h-4 text-yellow-400" /> Coin
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold uppercase tracking-wider text-dark-400">
                      Amount to Deduct (Max: {currentSelectedBalance.toLocaleString()})
                    </label>
                    <button
                      type="button"
                      onClick={() => setModalAmount(String(currentSelectedBalance))}
                      className="text-[11px] font-bold text-rose-400 hover:underline"
                    >
                      Max
                    </button>
                  </div>
                  <input
                    type="number"
                    min="1"
                    max={currentSelectedBalance}
                    step="1"
                    value={modalAmount}
                    onChange={(e) => setModalAmount(e.target.value)}
                    placeholder="Enter whole number"
                    className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-4 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-rose-500 font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold uppercase tracking-wider text-dark-400 mb-1 block">
                    Reason (Required)
                  </label>
                  <input
                    type="text"
                    required
                    value={modalReason}
                    onChange={(e) => setModalReason(e.target.value)}
                    placeholder="e.g. Accidental top-up / Chargeback / Policy adjustment"
                    className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-4 py-2 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Confirm Balance Deduction</span>
                </div>
                <p className="text-dark-200">
                  You are about to deduct{' '}
                  <span className="font-mono font-bold text-rose-400">
                    -{parseInt(modalAmount, 10).toLocaleString()} {modalCurrency}s
                  </span>{' '}
                  from <span className="font-semibold text-dark-100">{selectedUser.nickname}</span>{' '}
                  (UID: {selectedUser.uid}).
                </p>
                <p className="text-dark-300">
                  Remaining {modalCurrency}s after deduct:{' '}
                  <span className="font-mono font-semibold text-dark-100">
                    {(currentSelectedBalance - parseInt(modalAmount, 10)).toLocaleString()}
                  </span>
                </p>
                <p className="text-dark-300">
                  Reason: <span className="text-dark-100 font-medium">{modalReason.trim()}</span>
                </p>
              </div>
            )}

            {modalErr && (
              <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-3 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalErr}</span>
              </div>
            )}
            {modalMsg && (
              <div className="bg-emerald-500/10 border border-emerald-500/35 text-emerald-400 text-xs p-3 rounded-lg flex items-center gap-2">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{modalMsg}</span>
              </div>
            )}

            <div className="flex gap-3 pt-1">
              {!confirmStep ? (
                <button
                  type="button"
                  onClick={handlePrepareConfirm}
                  disabled={!modalAmount || parseInt(modalAmount, 10) <= 0}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 disabled:opacity-50 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-sm font-semibold transition-colors"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>Review Deduction</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={modalSaving}
                    onClick={() => setConfirmStep(false)}
                    className="px-4 py-2.5 border border-dark-700 text-dark-300 hover:bg-dark-700/50 text-sm rounded-xl"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeduct}
                    disabled={modalSaving}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 disabled:opacity-50 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-sm font-semibold transition-colors"
                  >
                    {modalSaving ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Deducting...
                      </>
                    ) : (
                      <>
                        <MinusCircle className="w-4 h-4" /> Confirm Deduct
                      </>
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="px-4 py-2.5 border border-dark-700 hover:bg-dark-700/50 text-dark-300 text-sm rounded-xl"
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
