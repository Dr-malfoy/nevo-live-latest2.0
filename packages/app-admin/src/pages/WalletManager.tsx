import { useEffect, useRef, useState } from 'react';
import {
  Search,
  PlusCircle,
  MinusCircle,
  X,
  ArrowRight,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { adminApi } from '../api';
import { DataTable } from '../components/DataTable';
import { DiamondIcon, CoinIcon } from '../components/CurrencyIcon';
import { useAdminAuth } from '../stores/adminAuth';

const MAX_SINGLE_AMOUNT = 1_000_000_000;

export const WalletManager = () => {
  const { hasPermission } = useAdminAuth();
  const canDeduct = hasPermission('wallet_deduct') || hasPermission('wallet');

  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const requestSeqRef = useRef(0);

  // Give / Deduct modal state
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [modalAction, setModalAction] = useState<'give' | 'deduct'>('give');
  const [modalCurrency, setModalCurrency] = useState<'diamond' | 'coin'>('diamond');
  const [modalAmount, setModalAmount] = useState('');
  const [modalReason, setModalReason] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [modalMsg, setModalMsg] = useState('');
  const [modalErr, setModalErr] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) setPage(1);
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = async (p: number, s: string) => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const params: Record<string, any> = { page: p, limit: 20 };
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
      setLoadError(err?.response?.data?.error || 'Failed to load users');
      setUsers([]);
    } finally {
      if (reqId === requestSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    load(page, debouncedSearch);
  }, [page, debouncedSearch]);

  const openModal = (user: any, action: 'give' | 'deduct') => {
    setSelectedUser(user);
    setModalAction(action);
    setModalCurrency('diamond');
    setModalAmount('');
    setModalReason('');
    setConfirmStep(false);
    setIdempotencyKey(`wm_${action}_${user._id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    setModalMsg('');
    setModalErr('');
  };

  const currentBal = selectedUser
    ? modalCurrency === 'diamond'
      ? selectedUser.diamonds ?? 0
      : selectedUser.coins ?? 0
    : 0;

  const handleReview = () => {
    if (!selectedUser) return;
    setModalErr('');
    const num = Number(modalAmount);
    if (!Number.isInteger(num) || num <= 0) {
      setModalErr('Amount must be a positive whole number');
      return;
    }
    if (num > MAX_SINGLE_AMOUNT) {
      setModalErr(`Amount cannot exceed ${MAX_SINGLE_AMOUNT.toLocaleString()}`);
      return;
    }
    if (modalAction === 'deduct' && num > currentBal) {
      setModalErr(
        `Cannot deduct more than user's current ${modalCurrency} balance (${currentBal.toLocaleString()})`
      );
      return;
    }
    if (modalReason.trim().length < 3) {
      setModalErr('Reason is required (at least 3 characters)');
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirm = async () => {
    if (!selectedUser || saving) return;
    const num = parseInt(modalAmount, 10);
    setSaving(true);
    setModalErr('');
    setModalMsg('');
    try {
      const targetId = selectedUser.uid || selectedUser._id;
      const res =
        modalAction === 'give'
          ? await adminApi.transferCurrency({
              targetId,
              currency: modalCurrency,
              amount: num,
              reason: modalReason.trim(),
              idempotencyKey,
            })
          : await adminApi.deductCurrency({
              targetId,
              currency: modalCurrency,
              amount: num,
              reason: modalReason.trim(),
              idempotencyKey,
            });

      const updated = res.data?.data?.recipient;
      if (updated) {
        setSelectedUser((prev: any) =>
          prev ? { ...prev, diamonds: updated.diamonds, coins: updated.coins } : prev
        );
      }

      setModalMsg(
        modalAction === 'give'
          ? `Successfully credited +${num.toLocaleString()} ${modalCurrency}s to ${selectedUser.nickname}.`
          : `Successfully deducted -${num.toLocaleString()} ${modalCurrency}s from ${selectedUser.nickname}.`
      );
      setModalAmount('');
      setModalReason('');
      setConfirmStep(false);
      setIdempotencyKey(
        `wm_${modalAction}_${selectedUser._id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      );
      load(page, debouncedSearch);
    } catch (e: any) {
      setModalErr(e?.response?.data?.error || 'Wallet operation failed');
      setConfirmStep(false);
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'uid',
      label: 'UID',
      render: (r: any) => <span className="font-mono text-xs text-dark-300">{r.uid || '—'}</span>,
    },
    {
      key: 'nickname',
      label: 'User',
      render: (r: any) => (
        <div className="min-w-[140px]">
          <p className="font-semibold text-dark-100 text-xs sm:text-sm truncate max-w-[190px]">
            {r.nickname || r.fullName || '—'}
          </p>
          <p className="text-[11px] text-dark-400 truncate max-w-[190px]">
            {r.email || r.phone || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'diamonds',
      label: 'Diamonds',
      render: (r: any) => (
        <span className="font-mono font-semibold text-cyan-400 inline-flex items-center gap-1 tabular-nums">
          <DiamondIcon className="w-3.5 h-3.5" />
          {(r.diamonds ?? 0).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'coins',
      label: 'Coins',
      render: (r: any) => (
        <span className="font-mono font-semibold text-amber-400 inline-flex items-center gap-1 tabular-nums">
          <CoinIcon className="w-3.5 h-3.5" />
          {(r.coins ?? 0).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (r: any) =>
        r.isBanned ? (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-400">
            Banned
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-400">
            Active
          </span>
        ),
    },
    {
      key: 'actions',
      label: 'Wallet Actions',
      render: (r: any) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openModal(r, 'give')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold app-gradient-btn"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Give</span>
          </button>
          {canDeduct && (
            <button
              type="button"
              onClick={() => openModal(r, 'deduct')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 hover:bg-rose-600/35 text-rose-400 border border-rose-500/30 transition-colors"
            >
              <MinusCircle className="w-3.5 h-3.5" />
              <span>Deduct</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-dark-100">Wallet Manager</h2>
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-dark-700/70 text-dark-300 tabular-nums">
              {totalCount.toLocaleString()} users
            </span>
          </div>
          <p className="text-xs sm:text-sm text-dark-400 mt-0.5">
            Search users and atomically give or deduct coins &amp; diamonds. Every change is logged to Grant Monitor and Audit Logs.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-100 p-0.5"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => load(page, debouncedSearch)}
            className="p-2.5 glass-panel rounded-xl text-dark-300 hover:text-dark-100 shrink-0 transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {loadError && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs sm:text-sm p-3.5 rounded-xl flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {loadError}
          </span>
          <button type="button" onClick={() => load(page, debouncedSearch)} className="text-xs font-semibold underline">
            Retry
          </button>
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

      {/* Give / Deduct Modal with 2-Step Confirmation */}
      {selectedUser && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop-enter">
          <div className="glass-panel rounded-2xl w-full max-w-md p-5 sm:p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto modal-panel-enter">
            <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
              <h3 className="font-bold text-dark-100 text-base sm:text-lg flex items-center gap-2">
                <Wallet className="w-5 h-5 text-primary-500" />
                <span>{modalAction === 'give' ? 'Give Balance' : 'Deduct Balance'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="text-dark-400 hover:text-dark-100 p-1 rounded-lg hover:bg-dark-700/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Action Toggle */}
            {!confirmStep && (
              <div className={`grid ${canDeduct ? 'grid-cols-2' : 'grid-cols-1'} gap-2 bg-dark-900/50 p-1 rounded-xl border border-dark-700/70`}>
                <button
                  type="button"
                  onClick={() => {
                    setModalAction('give');
                    setModalErr('');
                    setModalMsg('');
                    setIdempotencyKey(`wm_give_${selectedUser._id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    modalAction === 'give' ? 'app-gradient-btn' : 'text-dark-400 hover:text-dark-100'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Give (+)
                </button>
                {canDeduct && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalAction('deduct');
                      setModalErr('');
                      setModalMsg('');
                      setIdempotencyKey(`wm_deduct_${selectedUser._id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      modalAction === 'deduct'
                        ? 'bg-rose-600 text-white shadow'
                        : 'text-dark-400 hover:text-dark-100'
                    }`}
                  >
                    <MinusCircle className="w-3.5 h-3.5" /> Deduct (-)
                  </button>
                )}
              </div>
            )}

            {/* User Balance Summary */}
            <div className="bg-dark-900/60 border border-dark-700/60 rounded-xl p-3.5 flex items-center justify-between">
              <div>
                <p className="font-bold text-dark-100">{selectedUser.nickname}</p>
                <p className="text-xs text-dark-400 font-mono">UID: {selectedUser.uid}</p>
              </div>
              <div className="text-right text-xs space-y-0.5">
                <p className="text-cyan-400 font-mono flex items-center justify-end gap-1 tabular-nums">
                  <DiamondIcon className="w-3 h-3" /> {(selectedUser.diamonds ?? 0).toLocaleString()}
                </p>
                <p className="text-amber-400 font-mono flex items-center justify-end gap-1 tabular-nums">
                  <CoinIcon className="w-3 h-3" /> {(selectedUser.coins ?? 0).toLocaleString()}
                </p>
              </div>
            </div>

            {!confirmStep ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setModalCurrency('diamond')}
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
                    onClick={() => setModalCurrency('coin')}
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
                      {modalAction === 'give'
                        ? 'Amount to Give'
                        : `Amount to Deduct (Max: ${currentBal.toLocaleString()})`}
                    </label>
                    {modalAction === 'deduct' && (
                      <button
                        type="button"
                        onClick={() => setModalAmount(String(currentBal))}
                        className="text-[11px] font-bold text-rose-400 hover:underline"
                      >
                        Max
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min="1"
                    max={modalAction === 'deduct' ? currentBal : MAX_SINGLE_AMOUNT}
                    step="1"
                    value={modalAmount}
                    onChange={(e) => setModalAmount(e.target.value)}
                    placeholder="Enter whole number (e.g. 10000)"
                    className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-4 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500 font-mono"
                  />
                  {modalAction === 'give' && (
                    <div className="flex gap-1.5 mt-2 flex-wrap">
                      {[1000, 10000, 50000, 100000, 500000].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setModalAmount(String((parseInt(modalAmount, 10) || 0) + v))}
                          className="px-2 py-0.5 rounded bg-dark-700/70 hover:bg-dark-600/70 text-dark-200 text-xs font-mono transition-colors"
                        >
                          +{v / 1000}k
                        </button>
                      ))}
                    </div>
                  )}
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
                    placeholder={
                      modalAction === 'give'
                        ? 'e.g. Event prize / Manual recharge / Partner bonus'
                        : 'e.g. Accidental top-up / Chargeback reversal'
                    }
                    className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-4 py-2 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
                  />
                </div>
              </>
            ) : (
              <div
                className={`rounded-xl border p-4 space-y-2 text-xs ${
                  modalAction === 'give'
                    ? 'border-primary-500/35 bg-primary-500/10'
                    : 'border-rose-500/35 bg-rose-500/10'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm text-dark-100">
                  <ShieldAlert className="w-4 h-4 text-primary-500 shrink-0" />
                  <span>Confirm Wallet {modalAction === 'give' ? 'Grant' : 'Deduction'}</span>
                </div>
                <p className="text-dark-200">
                  {modalAction === 'give' ? 'Credit' : 'Deduct'}{' '}
                  <span
                    className={`font-mono font-bold ${
                      modalAction === 'give' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {modalAction === 'give' ? '+' : '-'}
                    {parseInt(modalAmount, 10).toLocaleString()} {modalCurrency}s
                  </span>{' '}
                  {modalAction === 'give' ? 'to' : 'from'}{' '}
                  <span className="font-semibold text-dark-100">{selectedUser.nickname}</span> (UID:{' '}
                  {selectedUser.uid}).
                </p>
                <p className="text-dark-300">
                  New {modalCurrency} balance:{' '}
                  <span className="font-mono font-semibold text-dark-100">
                    {(modalAction === 'give'
                      ? currentBal + parseInt(modalAmount, 10)
                      : currentBal - parseInt(modalAmount, 10)
                    ).toLocaleString()}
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
                  onClick={handleReview}
                  disabled={!modalAmount || parseInt(modalAmount, 10) <= 0}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 disabled:opacity-50 rounded-xl text-sm font-semibold transition-all ${
                    modalAction === 'give'
                      ? 'app-gradient-btn'
                      : 'bg-rose-600 hover:bg-rose-500 text-white'
                  }`}
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>Review {modalAction === 'give' ? 'Grant' : 'Deduction'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmStep(false)}
                    className="px-4 py-2.5 border border-dark-700 text-dark-300 hover:bg-dark-700/50 text-sm rounded-xl"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleConfirm}
                    className={`flex-1 flex items-center justify-center gap-2 py-2.5 disabled:opacity-50 rounded-xl text-sm font-semibold transition-all ${
                      modalAction === 'give'
                        ? 'app-gradient-btn'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                    }`}
                  >
                    {saving ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Processing...
                      </>
                    ) : (
                      <span>Confirm {modalAction === 'give' ? 'Give' : 'Deduct'}</span>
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
