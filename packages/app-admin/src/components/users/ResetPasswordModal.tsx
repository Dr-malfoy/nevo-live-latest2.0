import { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  Wand2,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Lock,
  Mail,
  Phone,
  Link2,
  ShieldAlert,
} from 'lucide-react';
import { adminApi } from '../../api';

interface ResetPasswordModalProps {
  user: any | null;
  onClose: () => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  'google.com': 'Google',
  'facebook.com': 'Facebook',
  password: 'Email/Password (Firebase)',
  phone: 'Phone (Firebase)',
  app_password: 'App Password (MongoDB)',
};

function generateStrongPassword(length = 14): string {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#$%^&*_-+=';
  const all = lower + upper + digits + symbols;

  const pick = (chars: string) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return chars[arr[0] % chars.length];
  };

  const required = [pick(lower), pick(upper), pick(digits), pick(symbols)];
  const rest: string[] = [];
  for (let i = required.length; i < length; i++) {
    rest.push(pick(all));
  }
  const combined = [...required, ...rest];
  // Fisher-Yates shuffle
  for (let i = combined.length - 1; i > 0; i--) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const j = arr[0] % (i + 1);
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }
  return combined.join('');
}

export const ResetPasswordModal = ({ user, onClose }: ResetPasswordModalProps) => {
  const [loading, setLoading] = useState(false);
  const [authInfo, setAuthInfo] = useState<any>(null);
  const [loadErr, setLoadErr] = useState('');

  // Reveal contact state (audited)
  const [revealing, setRevealing] = useState(false);
  const [revealed, setRevealed] = useState<{ email: string; phone: string } | null>(null);
  const [revealErr, setRevealErr] = useState('');

  // New password form state (never stored/persisted outside local state)
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Optional reset link
  const [generatingLink, setGeneratingLink] = useState(false);
  const [resetLink, setResetLink] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!user) return;
    setAuthInfo(null);
    setLoadErr('');
    setRevealed(null);
    setRevealErr('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPw(false);
    setError('');
    setSuccess('');
    setResetLink('');

    const fetchInfo = async () => {
      setLoading(true);
      try {
        const { data } = await adminApi.getUserAuthInfo(user._id);
        if (data?.success) setAuthInfo(data.data);
        else setLoadErr(data?.error || 'Failed to load Firebase Auth info');
      } catch (err: any) {
        setLoadErr(err?.response?.data?.error || 'Failed to load Firebase Auth info');
      } finally {
        setLoading(false);
      }
    };
    fetchInfo();
  }, [user]);

  if (!user) return null;

  const rules = [
    { label: 'At least 8 characters', ok: newPassword.length >= 8 },
    { label: 'Uppercase letter (A-Z)', ok: /[A-Z]/.test(newPassword) },
    { label: 'Lowercase letter (a-z)', ok: /[a-z]/.test(newPassword) },
    { label: 'Number (0-9)', ok: /[0-9]/.test(newPassword) },
    { label: 'Special character (!@#$...)', ok: /[^A-Za-z0-9]/.test(newPassword) },
  ];
  const allRulesPass = rules.every((r) => r.ok);
  const matchesConfirm = newPassword.length > 0 && newPassword === confirmPassword;

  const handleReveal = async () => {
    if (revealed) {
      setRevealed(null);
      return;
    }
    setRevealing(true);
    setRevealErr('');
    try {
      const { data } = await adminApi.revealUserContact(user._id);
      if (data?.success && data.data) {
        setRevealed({ email: data.data.email || '', phone: data.data.phone || '' });
      } else {
        setRevealErr(data?.error || 'Failed to reveal contact details');
      }
    } catch (err: any) {
      setRevealErr(err?.response?.data?.error || 'Failed to reveal contact details');
    } finally {
      setRevealing(false);
    }
  };

  const handleGeneratePassword = () => {
    const pw = generateStrongPassword(14);
    setNewPassword(pw);
    setConfirmPassword(pw);
    setShowPw(true);
    setError('');
    setSuccess('');
  };

  const handleCopyPassword = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 2000);
    } catch {}
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!allRulesPass) {
      setError('Password does not meet all strength requirements');
      return;
    }
    if (!matchesConfirm) {
      setError('Passwords do not match');
      return;
    }
    setSaving(true);
    try {
      const { data } = await adminApi.resetUserPassword(user._id, newPassword);
      if (data?.success) {
        setSuccess(
          'Password updated and all active user sessions have been revoked. Copy the password from your input above before closing if you need to share it securely.'
        );
      } else {
        setError(data?.error || 'Failed to reset password');
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to reset password');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateResetLink = async () => {
    setGeneratingLink(true);
    setError('');
    setResetLink('');
    try {
      const { data } = await adminApi.sendUserResetLink(user._id);
      if (data?.success && data.data?.resetLink) {
        setResetLink(data.data.resetLink);
      } else {
        setError(data?.error || 'Failed to generate reset link');
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to generate reset link');
    } finally {
      setGeneratingLink(false);
    }
  };

  const copyText = async (txt: string, onDone?: () => void) => {
    try {
      await navigator.clipboard.writeText(txt);
      onDone?.();
    } catch {}
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop-enter">
      <div className="glass-panel rounded-2xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto modal-panel-enter">
        <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
          <h3 className="font-bold text-dark-100 text-base sm:text-lg flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-indigo-400" /> Password & Login Info
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-dark-400 hover:text-dark-100 p-1 rounded-lg hover:bg-dark-700/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* User banner */}
        <div className="bg-dark-900/60 border border-dark-700/60 rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between">
          <span className="font-bold text-dark-100">{user.nickname}</span>
          <span className="font-mono text-dark-400">UID: {user.uid}</span>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-dark-400">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
            <span>Fetching live Firebase Auth & login details...</span>
          </div>
        ) : loadErr ? (
          <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-3.5 rounded-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadErr}</span>
          </div>
        ) : authInfo ? (
          <>
            {/* Live Contact & Providers Card */}
            <div className="bg-dark-900/50 border border-dark-700/60 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-dark-400">
                  Live Contact Details
                </span>
                {(authInfo.hasEmail || authInfo.hasPhone) && (
                  <button
                    type="button"
                    disabled={revealing}
                    onClick={handleReveal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 transition-colors"
                    title="Revealing unmasked contact details is recorded in the Audit Log"
                  >
                    {revealing ? (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    ) : revealed ? (
                      <EyeOff className="w-3 h-3" />
                    ) : (
                      <Eye className="w-3 h-3" />
                    )}
                    <span>{revealed ? 'Hide' : 'Reveal (Audited)'}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="w-3.5 h-3.5 text-dark-400 shrink-0" />
                    <span className="font-mono text-dark-100 truncate">
                      {revealed ? revealed.email || '—' : authInfo.maskedEmail || '—'}
                    </span>
                  </div>
                  {revealed?.email && (
                    <button
                      type="button"
                      onClick={() => copyText(revealed.email)}
                      className="text-dark-400 hover:text-dark-100 p-1"
                      title="Copy email"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Phone className="w-3.5 h-3.5 text-dark-400 shrink-0" />
                    <span className="font-mono text-dark-100 truncate">
                      {revealed ? revealed.phone || '—' : authInfo.maskedPhone || '—'}
                    </span>
                  </div>
                  {revealed?.phone && (
                    <button
                      type="button"
                      onClick={() => copyText(revealed.phone)}
                      className="text-dark-400 hover:text-dark-100 p-1"
                      title="Copy phone"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {revealErr && (
                <p className="text-rose-400 text-[11px]">{revealErr}</p>
              )}

              <div className="pt-2 border-t border-dark-700/50">
                <p className="text-[11px] text-dark-400 mb-1.5">Sign-in Providers</p>
                <div className="flex flex-wrap gap-1.5">
                  {(authInfo.providers || []).length > 0 ? (
                    authInfo.providers.map((p: string) => (
                      <span
                        key={p}
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-dark-700/80 text-dark-200 border border-dark-600/60"
                      >
                        {PROVIDER_LABELS[p] || p}
                      </span>
                    ))
                  ) : (
                    <span className="text-dark-500">None</span>
                  )}
                </div>
              </div>
            </div>

            {/* Security Notice: Existing password can never be shown */}
            <div className="rounded-xl border border-dark-700/80 bg-dark-900/40 p-3 text-[11px] text-dark-300 flex items-start gap-2">
              <Lock className="w-4 h-4 text-dark-400 shrink-0 mt-0.5" />
              <span>
                Existing passwords are stored as one-way cryptographic hashes and can{' '}
                <strong className="text-dark-100">never</strong> be viewed or retrieved. You can only
                set a new password, which will immediately end all active user sessions.
              </span>
            </div>

            {!authInfo.canResetPassword ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-300">Password Reset Not Applicable</p>
                  <p>{authInfo.resetBlockedReason}</p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResetSubmit} className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400">
                      New Password *
                    </label>
                    <button
                      type="button"
                      onClick={handleGeneratePassword}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-400 hover:text-indigo-300"
                    >
                      <Wand2 className="w-3 h-3" /> Generate Strong Password
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter strong password"
                      autoComplete="new-password"
                      className="w-full bg-dark-900/60 border border-dark-700 rounded-xl pl-3 pr-20 py-2 text-sm text-dark-100 font-mono focus:outline-none focus:border-indigo-500"
                    />
                    <div className="absolute right-2 flex items-center gap-1">
                      {newPassword && (
                        <button
                          type="button"
                          onClick={handleCopyPassword}
                          className="p-1.5 text-dark-400 hover:text-dark-100"
                          title="Copy password"
                        >
                          {copiedPw ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowPw((s) => !s)}
                        className="p-1.5 text-dark-400 hover:text-dark-100"
                        title={showPw ? 'Hide password' : 'Show password'}
                      >
                        {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                    Confirm New Password *
                  </label>
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 font-mono focus:outline-none focus:border-indigo-500"
                  />
                  {confirmPassword && !matchesConfirm && (
                    <p className="text-[11px] text-rose-400 mt-1">Passwords do not match</p>
                  )}
                </div>

                {/* Strength checklist */}
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  {rules.map((r) => (
                    <div
                      key={r.label}
                      className={`flex items-center gap-1.5 ${
                        r.ok ? 'text-emerald-400' : 'text-dark-400'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${r.ok ? 'bg-emerald-400' : 'bg-dark-600'}`} />
                      <span>{r.label}</span>
                    </div>
                  ))}
                </div>

                {error && (
                  <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-3 rounded-lg flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                {success && (
                  <div className="bg-emerald-500/10 border border-emerald-500/35 text-emerald-400 text-xs p-3 rounded-lg flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{success}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving || !allRulesPass || !matchesConfirm}
                    className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-45 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
                    <span>{saving ? 'Resetting...' : 'Reset Password & Revoke Sessions'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 border border-dark-700 hover:bg-dark-700/50 text-dark-300 text-sm rounded-xl"
                  >
                    Close
                  </button>
                </div>
              </form>
            )}

            {/* Optional Firebase Reset Email Link */}
            {authInfo.canSendResetEmail && (
              <div className="pt-3 border-t border-dark-700/60 space-y-2">
                <button
                  type="button"
                  disabled={generatingLink}
                  onClick={handleGenerateResetLink}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:text-indigo-200"
                >
                  {generatingLink ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>Generate Firebase Password Reset Link</span>
                </button>
                {resetLink && (
                  <div className="bg-dark-900/70 border border-dark-700 rounded-xl p-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-dark-200 truncate">{resetLink}</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(resetLink, () => {
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 2000);
                        })
                      }
                      className="px-2 py-1 rounded-md bg-indigo-500/20 text-indigo-300 shrink-0 inline-flex items-center gap-1"
                    >
                      {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};
