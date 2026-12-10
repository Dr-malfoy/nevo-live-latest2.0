import { useEffect, useState } from 'react';
import {
  Lock,
  Search,
  RotateCcw,
  RefreshCw,
  Eye,
  X,
  AlertCircle,
} from 'lucide-react';
import { adminApi } from '../api';
import { DataTable } from '../components/DataTable';
import { CustomSelect } from '../components/CustomSelect';

interface AuditMember {
  _id: string;
  uid: string;
  name: string;
  email: string;
  adminLevel: string;
  isDisabled: boolean;
}

const MODULE_OPTIONS = [
  { value: '', label: 'All Pages / Modules' },
  { value: 'auth', label: 'Authentication' },
  { value: 'settings', label: 'Settings (Roles & Staff)' },
  { value: 'users', label: 'Users' },
  { value: 'hosts', label: 'Hosts' },
  { value: 'host_applications', label: 'Host Applications' },
  { value: 'diamond_sellers', label: 'Diamond Sellers' },
  { value: 'verification', label: 'Verification' },
  { value: 'user_badges', label: 'User Badges' },
  { value: 'asset_passwords', label: 'Asset Passwords' },
  { value: 'wallet', label: 'Wallet & Transfers' },
  { value: 'orders', label: 'All Orders' },
  { value: 'agent_orders', label: 'Agent Orders' },
  { value: 'withdrawals', label: 'Withdrawals' },
  { value: 'agents', label: 'Agents & Agencies' },
  { value: 'payment_info', label: 'Payment Info' },
  { value: 'payment_config', label: 'Payment Config' },
  { value: 'streams', label: 'Live Streams' },
  { value: 'gifts', label: 'Gifts' },
  { value: 'badges', label: 'Badge Store' },
  { value: 'rewards', label: 'Daily Rewards' },
  { value: 'official_notifications', label: 'Broadcasts' },
  { value: 'complaints', label: 'Complaints' },
  { value: 'support_tickets', label: 'Support Tickets' },
  { value: 'app_releases', label: 'App Releases' },
  { value: 'general', label: 'General' },
];

const ACTION_OPTIONS = [
  { value: '', label: 'All Actions' },
  { value: 'admin_login', label: 'Admin Login' },
  { value: 'wallet_transfer', label: 'Wallet Transfer (Grant)' },
  { value: 'wallet_deduct', label: 'Wallet Deduct' },
  { value: 'badge_assign', label: 'Badge Assigned' },
  { value: 'badge_remove', label: 'Badge Removed' },
  { value: 'settings_employee_create', label: 'Employee Created' },
  { value: 'settings_employee_update', label: 'Employee Updated' },
  { value: 'settings_employee_reset_password', label: 'Employee Password Reset' },
  { value: 'settings_employee_disable', label: 'Employee Disabled' },
  { value: 'settings_employee_enable', label: 'Employee Enabled' },
  { value: 'settings_employee_delete', label: 'Employee Deleted' },
  { value: 'settings_role_create', label: 'Role Created' },
  { value: 'settings_role_update', label: 'Role Updated' },
  { value: 'settings_role_delete', label: 'Role Deleted' },
  { value: 'recharge_approve', label: 'Order Approved' },
  { value: 'recharge_reject', label: 'Order Rejected' },
  { value: 'withdrawal_approve', label: 'Withdrawal Approved' },
  { value: 'withdrawal_reject', label: 'Withdrawal Rejected' },
  { value: 'withdrawal_paid', label: 'Withdrawal Paid' },
  { value: 'agent_linked', label: 'Agent Linked' },
];

export const AuditLogs = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [members, setMembers] = useState<AuditMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  // Filters
  const [actorId, setActorId] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  // Inspect modal (read-only)
  const [selectedLog, setSelectedLog] = useState<any | null>(null);

  const loadMembers = async () => {
    try {
      const { data } = await adminApi.getAuditMembers();
      if (data?.success && Array.isArray(data.data)) {
        setMembers(data.data);
      }
    } catch {}
  };

  const loadLogs = async () => {
    setLoading(true);
    setError('');
    try {
      const params: Record<string, any> = { page, limit: 25 };
      if (actorId) params.actorId = actorId;
      if (moduleFilter) params.module = moduleFilter;
      if (action) params.action = action;
      if (from) params.from = from;
      if (to) params.to = to;
      if (appliedSearch.trim()) params.search = appliedSearch.trim();

      const { data } = await adminApi.getAuditLogs(params);
      if (data?.success) {
        setLogs(data.data || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalRecords(data.pagination?.total || 0);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, []);

  useEffect(() => {
    loadLogs();
  }, [page, actorId, moduleFilter, action, from, to, appliedSearch]);

  const handleApplySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(search);
  };

  const handleReset = () => {
    setActorId('');
    setModuleFilter('');
    setAction('');
    setFrom('');
    setTo('');
    setSearch('');
    setAppliedSearch('');
    setPage(1);
  };

  const getActorDisplay = (r: any) => {
    const actorObj = r.actorId && typeof r.actorId === 'object' ? r.actorId : null;
    const name = r.actorName || actorObj?.nickname || 'System / Admin';
    const email = r.actorEmail || actorObj?.email || actorObj?.phone || '';
    return { name, email };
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
      key: 'actorId',
      label: 'Member',
      render: (r: any) => {
        const { name, email } = getActorDisplay(r);
        return (
          <div className="min-w-[140px]">
            <p className="text-xs font-semibold text-dark-100">{name}</p>
            {email && (
              <p className="text-[11px] text-dark-400 truncate max-w-[180px]">{email}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'module',
      label: 'Module',
      render: (r: any) => (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-500/12 text-indigo-400 capitalize whitespace-nowrap">
          {(r.module || 'general').replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      render: (r: any) => (
        <span className="font-mono text-[11px] bg-dark-700/80 text-dark-100 px-2 py-0.5 rounded-md whitespace-nowrap">
          {r.action}
        </span>
      ),
    },
    {
      key: 'targetType',
      label: 'Target',
      render: (r: any) => (
        <div className="min-w-[120px]">
          <p className="text-xs text-dark-200">{r.targetType || '—'}</p>
          {r.targetId && (
            <p className="text-[11px] font-mono text-dark-400 truncate max-w-[150px]" title={r.targetId}>
              {r.targetId}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'ip',
      label: 'IP',
      render: (r: any) => (
        <span className="text-xs font-mono text-dark-400 whitespace-nowrap">{r.ip || '—'}</span>
      ),
    },
    {
      key: 'inspect',
      label: 'Details',
      render: (r: any) => (
        <button
          type="button"
          onClick={() => setSelectedLog(r)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-primary-400 hover:bg-primary-500/10 border border-primary-500/20 transition-colors"
        >
          <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Inspect</span>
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
            <h2 className="text-2xl font-bold text-dark-100">Audit Logs</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-dark-700/70 text-dark-300">
              <Lock className="w-3 h-3" />
              Append-Only
            </span>
            <span className="text-xs text-dark-400 tabular-nums">
              ({totalRecords.toLocaleString()} records)
            </span>
          </div>
          <p className="text-xs sm:text-sm text-dark-400 mt-0.5">
            Complete trail of every admin action across all dashboard modules. Select a member to inspect all their activity.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadMembers();
            loadLogs();
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium glass-panel text-dark-200 hover:text-dark-100 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Bar */}
      <form onSubmit={handleApplySearch} className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Dynamic Member Dropdown from DB */}
          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Member
            </label>
            <CustomSelect
              value={actorId}
              onChange={(v) => {
                setActorId(v);
                setPage(1);
              }}
              options={[
                { value: '', label: `All Members (${members.length})` },
                ...members.map((m) => ({
                  value: m._id,
                  label: `${m.name}${m.isDisabled ? ' (Disabled)' : ''}`,
                  sublabel: `${m.adminLevel === 'super_admin' ? 'Super Admin' : 'Employee'}${m.email ? ` • ${m.email}` : ''}`,
                })),
              ]}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Page / Module
            </label>
            <CustomSelect
              value={moduleFilter}
              onChange={(v) => {
                setModuleFilter(v);
                setPage(1);
              }}
              options={MODULE_OPTIONS}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-dark-400 uppercase tracking-wider block mb-1">
              Action Type
            </label>
            <CustomSelect
              value={action}
              onChange={(v) => {
                setAction(v);
                setPage(1);
              }}
              options={ACTION_OPTIONS}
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
                placeholder="Name, action, target ID, IP..."
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl pl-8 pr-3 py-2 text-xs sm:text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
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
        data={logs}
        loading={loading}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
      />

      {/* Read-Only Audit Record Inspector Modal */}
      {selectedLog && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="glass-panel rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-dark-700/70 shrink-0">
              <div>
                <h3 className="text-base font-bold text-dark-100">Audit Event Details</h3>
                <p className="text-xs text-dark-400 font-mono mt-0.5">{selectedLog.action}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1.5 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-dark-700/60 bg-dark-900/40 p-3">
                  <p className="text-[10px] uppercase font-semibold text-dark-400">Member</p>
                  <p className="font-semibold text-dark-100 mt-0.5">
                    {getActorDisplay(selectedLog).name}
                  </p>
                  <p className="text-dark-400">{getActorDisplay(selectedLog).email || '—'}</p>
                </div>
                <div className="rounded-xl border border-dark-700/60 bg-dark-900/40 p-3">
                  <p className="text-[10px] uppercase font-semibold text-dark-400">Timestamp</p>
                  <p className="font-mono text-dark-100 mt-0.5">
                    {new Date(selectedLog.createdAt).toLocaleString()}
                  </p>
                  <p className="text-dark-400">IP: {selectedLog.ip || '—'}</p>
                </div>
                <div className="rounded-xl border border-dark-700/60 bg-dark-900/40 p-3">
                  <p className="text-[10px] uppercase font-semibold text-dark-400">Module & Target</p>
                  <p className="text-dark-100 mt-0.5 capitalize">
                    {(selectedLog.module || 'general').replace(/_/g, ' ')}
                  </p>
                  <p className="font-mono text-dark-400 break-all">
                    {selectedLog.targetType || '—'} {selectedLog.targetId ? `• ${selectedLog.targetId}` : ''}
                  </p>
                </div>
                <div className="rounded-xl border border-dark-700/60 bg-dark-900/40 p-3">
                  <p className="text-[10px] uppercase font-semibold text-dark-400">Request</p>
                  <p className="font-mono text-dark-100 mt-0.5 break-all">
                    {selectedLog.method ? `${selectedLog.method} ` : ''}
                    {selectedLog.path || '—'}
                    {selectedLog.statusCode ? ` (${selectedLog.statusCode})` : ''}
                  </p>
                  {selectedLog.userAgent && (
                    <p className="text-[11px] text-dark-400 truncate mt-0.5" title={selectedLog.userAgent}>
                      {selectedLog.userAgent}
                    </p>
                  )}
                </div>
              </div>

              {selectedLog.before && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400 mb-1.5">
                    Before
                  </p>
                  <pre className="rounded-xl border border-dark-700/60 bg-dark-900/60 p-3 overflow-x-auto text-[11px] font-mono text-dark-200">
                    {JSON.stringify(selectedLog.before, null, 2)}
                  </pre>
                </div>
              )}

              {selectedLog.after && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 mb-1.5">
                    After
                  </p>
                  <pre className="rounded-xl border border-dark-700/60 bg-dark-900/60 p-3 overflow-x-auto text-[11px] font-mono text-dark-200">
                    {JSON.stringify(selectedLog.after, null, 2)}
                  </pre>
                </div>
              )}

              {selectedLog.details && Object.keys(selectedLog.details).length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 mb-1.5">
                    Details (Sanitized)
                  </p>
                  <pre className="rounded-xl border border-dark-700/60 bg-dark-900/60 p-3 overflow-x-auto text-[11px] font-mono text-dark-200">
                    {JSON.stringify(selectedLog.details, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-dark-700/70 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-200 border border-dark-700/70 hover:bg-dark-700/50"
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
