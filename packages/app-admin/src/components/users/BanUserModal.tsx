import { useEffect, useState } from 'react';
import { X, Ban, CheckCircle2, RefreshCw, AlertCircle, ShieldAlert } from 'lucide-react';
import { adminApi } from '../../api';

interface BanUserModalProps {
  user: any | null;
  onClose: () => void;
  onCompleted: () => void;
}

export const BanUserModal = ({ user, onClose, onCompleted }: BanUserModalProps) => {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      setReason('');
      setError('');
    }
  }, [user]);

  if (!user) return null;

  const isUnban = Boolean(user.isBanned);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isUnban && reason.trim().length < 3) {
      setError('Please enter a ban reason (at least 3 characters)');
      return;
    }

    setSaving(true);
    try {
      if (isUnban) {
        await adminApi.unbanUser(user._id, reason.trim() || undefined);
      } else {
        await adminApi.banUser(user._id, reason.trim());
      }
      onCompleted();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || `Failed to ${isUnban ? 'unban' : 'ban'} user`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop-enter">
      <div className="glass-panel rounded-2xl w-full max-w-md p-5 sm:p-6 space-y-4 shadow-2xl modal-panel-enter">
        <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
          <h3 className="font-bold text-dark-100 text-base sm:text-lg flex items-center gap-2">
            {isUnban ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-400" /> Unban User
              </>
            ) : (
              <>
                <Ban className="w-5 h-5 text-rose-500" /> Ban User
              </>
            )}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-dark-400 hover:text-dark-100 p-1 rounded-lg hover:bg-dark-700/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-dark-900/60 border border-dark-700/60 rounded-xl p-3.5 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-bold text-dark-100 text-sm">{user.nickname}</span>
            <span className="font-mono text-dark-400">UID: {user.uid}</span>
          </div>
          {isUnban && user.banReason && (
            <p className="text-amber-300/90 pt-1">
              Previous ban reason: <span className="text-dark-200">{user.banReason}</span>
            </p>
          )}
        </div>

        {!isUnban ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Banning will disable Firebase Auth (if linked), revoke all active sessions and sockets,
              end any active live stream, and block app login immediately.
            </span>
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            Unbanning will re-enable the user in MongoDB and Firebase Auth (if linked) so they can sign in again.
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
              {isUnban ? 'Unban Note (Optional)' : 'Ban Reason (Required) *'}
            </label>
            <textarea
              rows={3}
              required={!isUnban}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isUnban
                  ? 'e.g. Appeal reviewed and approved'
                  : 'e.g. Spam / abusive behavior / policy violation'
              }
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500 resize-none"
            />
          </div>

          {error && (
            <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-3 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              disabled={saving || (!isUnban && reason.trim().length < 3)}
              className={`flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors ${
                isUnban ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>{saving ? (isUnban ? 'Unbanning...' : 'Banning...') : isUnban ? 'Confirm Unban' : 'Confirm Ban'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-dark-700 hover:bg-dark-700/50 text-dark-300 text-sm rounded-xl"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
