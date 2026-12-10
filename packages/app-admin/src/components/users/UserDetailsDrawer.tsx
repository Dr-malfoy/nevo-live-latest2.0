import { useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  AlertCircle,
  Shield,
  Ban,
  Trash2,
  KeyRound,
  Edit2,
  Radio,
  BadgeCheck,
  Clock,
  Globe,
  Mail,
  Phone,
  Lock,
} from 'lucide-react';
import { adminApi } from '../../api';
import { DiamondIcon, CoinIcon } from '../CurrencyIcon';

interface UserDetailsDrawerProps {
  userId: string | null;
  onClose: () => void;
  canEdit: boolean;
  canBan: boolean;
  canDelete: boolean;
  canResetPassword: boolean;
  isSelf: (id: string) => boolean;
  onEdit: (user: any) => void;
  onBanToggle: (user: any) => void;
  onDelete: (user: any) => void;
  onResetPassword: (user: any) => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  'google.com': 'Google',
  'facebook.com': 'Facebook',
  password: 'Email/Password (Firebase)',
  phone: 'Phone (Firebase)',
  app_password: 'App Password (MongoDB)',
};

export const UserDetailsDrawer = ({
  userId,
  onClose,
  canEdit,
  canBan,
  canDelete,
  canResetPassword,
  isSelf,
  onEdit,
  onBanToggle,
  onDelete,
  onResetPassword,
}: UserDetailsDrawerProps) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [details, setDetails] = useState<any>(null);

  const loadDetails = async (id: string) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminApi.getUserDetails(id);
      if (data?.success) {
        setDetails(data.data);
      } else {
        setError(data?.error || 'Failed to load user details');
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to load user details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (userId) {
      loadDetails(userId);
    } else {
      setDetails(null);
      setError('');
    }
  }, [userId]);

  if (!userId) return null;

  const user = details?.user;
  const fb = details?.firebase;
  const live = details?.live;
  const financial = details?.financial;
  const isProtected = Boolean(user?.isProtectedAdmin || (user?._id && isSelf(user._id)));
  const isDeleted = Boolean(user?.isDeleted);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm modal-backdrop-enter">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg h-full glass-panel border-l border-dark-700/70 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-dark-700/70 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-dark-100">User Details</h3>
            {user && (
              <p className="text-xs text-dark-400 font-mono">UID: {user.uid || '—'}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => userId && loadDetails(userId)}
              className="p-2 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50"
              title="Refresh details"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50"
              aria-label="Close drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading && !details ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-dark-400 text-sm">
              <RefreshCw className="w-5 h-5 animate-spin text-primary-400" />
              <span>Loading user details & Firebase metadata...</span>
            </div>
          ) : error ? (
            <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs sm:text-sm p-4 rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : user ? (
            <>
              {/* Identity header */}
              <div className="bg-dark-900/60 border border-dark-700/60 rounded-2xl p-4 flex items-start gap-3.5">
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.nickname}
                    className="w-14 h-14 rounded-2xl object-cover border border-dark-700 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-primary-500/20 border border-primary-500/30 flex items-center justify-center text-primary-300 font-bold text-lg shrink-0">
                    {(user.nickname || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="font-bold text-dark-100 text-base truncate">{user.nickname || '—'}</h4>
                    {user.isProtectedAdmin && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        <Shield className="w-3 h-3" /> Admin
                      </span>
                    )}
                    {isDeleted ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-500/20 text-zinc-300 border border-zinc-500/30">
                        Deleted
                      </span>
                    ) : user.isBanned ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                        Banned
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        Active
                      </span>
                    )}
                    {live?.isLive && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-red-500/20 text-red-400 border border-red-500/30">
                        <Radio className="w-3 h-3 animate-pulse" /> Live Now
                      </span>
                    )}
                  </div>
                  {user.fullName && (
                    <p className="text-xs text-dark-300">Full name: {user.fullName}</p>
                  )}
                  <div className="flex flex-wrap gap-2 text-[11px] text-dark-400">
                    {user.username && <span className="font-mono">@{user.username}</span>}
                    <span className="capitalize">Role: {user.role || 'user'}</span>
                    <span>Level {user.level ?? 1}</span>
                  </div>
                </div>
              </div>

              {/* Ban / Delete Notice */}
              {user.isBanned && !isDeleted && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-1 text-xs">
                  <p className="font-semibold text-rose-400 flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5" /> Account Banned
                  </p>
                  <p className="text-dark-200">Reason: {user.banReason || 'No reason recorded'}</p>
                  {user.bannedAt && (
                    <p className="text-dark-400">
                      Banned at: {new Date(user.bannedAt).toLocaleString()}
                      {user.bannedBy?.nickname ? ` by ${user.bannedBy.nickname}` : ''}
                    </p>
                  )}
                </div>
              )}

              {isDeleted && (
                <div className="rounded-xl border border-zinc-500/35 bg-zinc-500/10 p-3.5 space-y-1 text-xs">
                  <p className="font-semibold text-zinc-300 flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" /> Soft-Deleted Account
                  </p>
                  <p className="text-dark-300">Reason: {user.deleteReason || 'Deleted by admin'}</p>
                  {user.deletedAt && (
                    <p className="text-dark-400">
                      Deleted at: {new Date(user.deletedAt).toLocaleString()}
                      {user.deletedBy?.nickname ? ` by ${user.deletedBy.nickname}` : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Balances */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-dark-900/50 border border-dark-700/60 rounded-xl p-3">
                  <p className="text-[10px] uppercase tracking-wider text-dark-400">Diamonds</p>
                  <p className="font-mono font-bold text-cyan-400 text-sm mt-1 flex items-center gap-1 tabular-nums">
                    <DiamondIcon className="w-3.5 h-3.5" />
                    {(user.diamonds ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-dark-900/50 border border-dark-700/60 rounded-xl p-3">
                  <p className="text-[10px] uppercase tracking-wider text-dark-400">Coins</p>
                  <p className="font-mono font-bold text-amber-400 text-sm mt-1 flex items-center gap-1 tabular-nums">
                    <CoinIcon className="w-3.5 h-3.5" />
                    {(user.coins ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-dark-900/50 border border-dark-700/60 rounded-xl p-3">
                  <p className="text-[10px] uppercase tracking-wider text-dark-400">Pending W/D</p>
                  <p className="font-mono font-bold text-dark-100 text-sm mt-1 tabular-nums">
                    {financial?.pendingWithdrawals ?? 0}
                  </p>
                </div>
              </div>

              {/* Contact & Login Providers (Masked by default) */}
              <div className="bg-dark-900/50 border border-dark-700/60 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-dark-400">
                    Auth & Contact (Masked)
                  </h5>
                  <span className="text-[10px] text-dark-400 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    {fb?.linked ? 'Firebase Linked' : 'No Firebase Record'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="flex items-center gap-2 text-dark-200">
                    <Mail className="w-3.5 h-3.5 text-dark-400 shrink-0" />
                    <span className="font-mono truncate">{user.email || '—'}</span>
                  </div>
                  <div className="flex items-center gap-2 text-dark-200">
                    <Phone className="w-3.5 h-3.5 text-dark-400 shrink-0" />
                    <span className="font-mono truncate">{user.phone || '—'}</span>
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-dark-400 mb-1.5">Sign-in Providers</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(fb?.providers || []).length > 0 ? (
                      fb.providers.map((p: string) => (
                        <span
                          key={p}
                          className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-dark-700/80 text-dark-200 border border-dark-600/60"
                        >
                          {PROVIDER_LABELS[p] || p}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-dark-500">None detected</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-dark-700/50 text-[11px] text-dark-400">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Created: {user.createdAt ? new Date(user.createdAt).toLocaleString() : '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Last Login:{' '}
                      {fb?.lastSignInTime
                        ? new Date(fb.lastSignInTime).toLocaleString()
                        : user.lastActiveAt
                        ? new Date(user.lastActiveAt).toLocaleString()
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Badges & Profile Metadata */}
              <div className="bg-dark-900/50 border border-dark-700/60 rounded-2xl p-4 space-y-2.5 text-xs">
                <h5 className="text-xs font-semibold uppercase tracking-wider text-dark-400">
                  Badges & Profile
                </h5>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-dark-400">Seller Badge: </span>
                    <span className="text-dark-100 font-medium capitalize">{user.sellerType || 'none'}</span>
                  </div>
                  <div>
                    <span className="text-dark-400">Host Badge: </span>
                    <span className="text-dark-100 font-medium capitalize">{user.hostBadge || 'none'}</span>
                  </div>
                  <div>
                    <span className="text-dark-400">Agent: </span>
                    <span className="text-dark-100 font-medium">{user.isAgent ? 'Yes' : 'No'}</span>
                  </div>
                  <div>
                    <span className="text-dark-400">Verification: </span>
                    <span className="text-dark-100 font-medium inline-flex items-center gap-1">
                      {user.verification?.verified && <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" />}
                      {user.verification?.status || 'NOT_SUBMITTED'}
                    </span>
                  </div>
                  <div>
                    <span className="text-dark-400">Country: </span>
                    <span className="text-dark-100 font-medium inline-flex items-center gap-1">
                      <Globe className="w-3 h-3 text-dark-400" />
                      {user.country || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-dark-400">Gender: </span>
                    <span className="text-dark-100 font-medium capitalize">{user.gender || 'unspecified'}</span>
                  </div>
                  <div>
                    <span className="text-dark-400">Birthday: </span>
                    <span className="text-dark-100 font-medium">
                      {user.birthday ? new Date(user.birthday).toLocaleDateString() : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-dark-400">Agency: </span>
                    <span className="text-dark-100 font-medium">{user.agencyId?.name || '—'}</span>
                  </div>
                </div>
                {user.bio && (
                  <div className="pt-2 border-t border-dark-700/50">
                    <p className="text-dark-400 mb-0.5">Bio</p>
                    <p className="text-dark-200 whitespace-pre-wrap">{user.bio}</p>
                  </div>
                )}
                {Array.isArray(user.tags) && user.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {user.tags.map((t: string) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full text-[11px] bg-primary-500/15 text-primary-300"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer Quick Actions */}
        {user && !isDeleted && (
          <div className="px-5 py-3.5 border-t border-dark-700/70 flex flex-wrap items-center gap-2 shrink-0">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(user);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-dark-700/80 hover:bg-dark-700 text-dark-100"
              >
                <Edit2 className="w-3.5 h-3.5" /> Edit
              </button>
            )}
            {canBan && !isProtected && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBanToggle(user);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                  user.isBanned
                    ? 'bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-500/30'
                    : 'bg-amber-600/20 text-amber-400 hover:bg-amber-600/30 border border-amber-500/30'
                }`}
              >
                <Ban className="w-3.5 h-3.5" /> {user.isBanned ? 'Unban' : 'Ban'}
              </button>
            )}
            {canResetPassword && !isProtected && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onResetPassword(user);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30 border border-indigo-500/30"
              >
                <KeyRound className="w-3.5 h-3.5" /> Reset Password
              </button>
            )}
            {canDelete && !isProtected && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete(user);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600/20 text-rose-400 hover:bg-rose-600/30 border border-rose-500/30 ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
