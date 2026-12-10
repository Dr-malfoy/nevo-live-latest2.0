import { useEffect, useState } from 'react';
import { X, Trash2, AlertTriangle, RefreshCw, AlertCircle } from 'lucide-react';
import { adminApi } from '../../api';

interface DeleteUserModalProps {
  user: any | null;
  onClose: () => void;
  onDeleted: () => void;
}

export const DeleteUserModal = ({ user, onClose, onDeleted }: DeleteUserModalProps) => {
  const [checking, setChecking] = useState(false);
  const [checkData, setCheckData] = useState<any>(null);
  const [checkErr, setCheckErr] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [forceConfirm, setForceConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    setConfirmText('');
    setReason('');
    setForceConfirm(false);
    setError('');
    setCheckErr('');
    setCheckData(null);

    const runCheck = async () => {
      setChecking(true);
      try {
        const { data } = await adminApi.getUserDeleteCheck(user._id);
        if (data?.success) setCheckData(data.data);
      } catch (err: any) {
        setCheckErr(err?.response?.data?.error || 'Could not inspect pending user records');
      } finally {
        setChecking(false);
      }
    };
    runCheck();
  }, [user]);

  if (!user) return null;

  const trimmedConfirm = confirmText.trim().toLowerCase();
  const isConfirmedMatch =
    trimmedConfirm.length > 0 &&
    (trimmedConfirm === String(user.uid || '').trim().toLowerCase() ||
      trimmedConfirm === String(user.nickname || '').trim().toLowerCase());

  const hasBlockers = Boolean(checkData?.hasFinancialBlockers);
  const canSubmit = isConfirmedMatch && (!hasBlockers || forceConfirm) && !deleting && !checking;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError('');
    setDeleting(true);
    try {
      await adminApi.deleteUser(user._id, {
        confirmText: confirmText.trim(),
        reason: reason.trim() || undefined,
        forceConfirm,
      });
      onDeleted();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop-enter">
      <div className="glass-panel rounded-2xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto modal-panel-enter">
        <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
          <h3 className="font-bold text-rose-400 text-base sm:text-lg flex items-center gap-2">
            <Trash2 className="w-5 h-5" /> Delete User Account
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
          <p className="text-dark-400">
            Soft delete anonymizes the public profile, removes the Firebase Auth login, ends active
            streams/sessions, and hides the user from the app while preserving financial/transaction
            history for accounting.
          </p>
        </div>

        {checking ? (
          <div className="py-4 flex items-center justify-center gap-2 text-xs text-dark-400">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Checking pending withdrawals, orders, and balances...</span>
          </div>
        ) : checkErr ? (
          <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-3 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{checkErr}</span>
          </div>
        ) : checkData?.warnings?.length > 0 ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2 text-xs">
            <p className="font-bold text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> Attention: Active Financial / Account Records Found
            </p>
            <ul className="list-disc pl-5 space-y-1 text-amber-100/90">
              {checkData.warnings.map((w: string, i: number) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
            {hasBlockers && (
              <label className="flex items-start gap-2 pt-2 border-t border-amber-500/25 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={forceConfirm}
                  onChange={(e) => setForceConfirm(e.target.checked)}
                  className="mt-0.5 rounded border-amber-500/50 bg-dark-900 text-rose-500 focus:ring-rose-500"
                />
                <span className="text-amber-200 font-medium">
                  I have reviewed these pending withdrawals / non-zero balances and explicitly confirm deleting this user anyway.
                </span>
              </label>
            )}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
              Type UID (<span className="font-mono text-dark-200">{user.uid}</span>) or Name (
              <span className="text-dark-200">{user.nickname}</span>) to confirm *
            </label>
            <input
              type="text"
              required
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={`Enter ${user.uid} or ${user.nickname}`}
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
              Reason (Optional)
            </label>
            <input
              type="text"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. User requested deletion / Fraudulent account"
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-rose-500"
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
              disabled={!canSubmit}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-45 inline-flex items-center justify-center gap-2 transition-colors"
            >
              {deleting && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>{deleting ? 'Deleting...' : 'Confirm Soft Delete'}</span>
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
