import { useEffect, useState } from 'react';
import { X, Edit2, RefreshCw, AlertCircle, CheckCircle } from 'lucide-react';
import { adminApi } from '../../api';

const SELLER_TYPES = [
  { value: 'none', label: 'None' },
  { value: 'official', label: 'Official' },
  { value: 'paylor', label: 'Paylor' },
  { value: 'diamond_seller', label: '💎 Diamond Seller' },
] as const;

const HOST_BADGES = [
  { value: 'none', label: 'None' },
  { value: 'alpha', label: 'Alpha Host' },
  { value: 'aurora', label: 'Aurora Host' },
] as const;

interface EditUserModalProps {
  user: any | null;
  canManageSellerBadge?: boolean;
  canManageHostBadge?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export const EditUserModal = ({
  user,
  canManageSellerBadge = false,
  canManageHostBadge = false,
  onClose,
  onSaved,
}: EditUserModalProps) => {
  const [nickname, setNickname] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other' | 'unspecified'>('unspecified');
  const [birthday, setBirthday] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [sellerType, setSellerType] = useState<'none' | 'official' | 'paylor' | 'diamond_seller'>('none');
  const [hostBadge, setHostBadge] = useState<'none' | 'alpha' | 'aurora'>('none');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (user) {
      setNickname(user.nickname || '');
      setFullName(user.fullName || '');
      setUsername(user.username || '');
      setBio(user.bio || '');
      setCountry(user.country || '');
      setGender((user.gender as any) || 'unspecified');
      setBirthday(user.birthday ? new Date(user.birthday).toISOString().slice(0, 10) : '');
      setTagsText(Array.isArray(user.tags) ? user.tags.join(', ') : '');
      setSellerType((user.sellerType as any) || 'none');
      setHostBadge((user.hostBadge as any) || 'none');
      setError('');
      setSuccess('');
    }
  }, [user]);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanNick = nickname.trim();
    if (!cleanNick) {
      setError('Nickname is required');
      return;
    }
    const cleanCountry = country.trim().toUpperCase();
    if (cleanCountry && !/^[A-Z]{2}$/.test(cleanCountry)) {
      setError('Country must be a 2-letter ISO code (e.g. BD, US, IN)');
      return;
    }

    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    setSaving(true);
    try {
      const { data } = await adminApi.updateUserProfile(user._id, {
        nickname: cleanNick,
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
        country: cleanCountry,
        gender,
        birthday: birthday || null,
        tags,
      });

      if (!data?.success) {
        setError(data?.error || 'Failed to update profile');
        return;
      }

      const prevSeller = (user.sellerType || 'none') as string;
      if (canManageSellerBadge && sellerType !== prevSeller) {
        await adminApi.setSellerType(user._id, sellerType);
      }

      const prevHostBadge = (user.hostBadge || 'none') as string;
      if (canManageHostBadge && hostBadge !== prevHostBadge) {
        await adminApi.setHostBadge(user._id, hostBadge);
      }

      setSuccess('User profile & badges updated');
      onSaved();
      setTimeout(() => onClose(), 500);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to update user');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 modal-backdrop-enter">
      <div className="glass-panel rounded-2xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto modal-panel-enter">
        <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
          <h3 className="font-bold text-dark-100 text-base sm:text-lg flex items-center gap-2">
            <Edit2 className="w-4 h-4 text-primary-400" /> Edit User Profile
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-dark-400 hover:text-dark-100 p-1 rounded-lg hover:bg-dark-700/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-dark-900/50 border border-dark-700/60 rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between">
          <span className="font-semibold text-dark-100">{user.nickname}</span>
          <span className="font-mono text-dark-400">UID: {user.uid}</span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                Nickname *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                Full Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                Username
              </label>
              <input
                type="text"
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. john_doe"
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 font-mono focus:outline-none focus:border-primary-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                Country (2-letter ISO)
              </label>
              <input
                type="text"
                maxLength={2}
                value={country}
                onChange={(e) => setCountry(e.target.value.toUpperCase())}
                placeholder="BD"
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 uppercase font-mono focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as any)}
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
              >
                <option value="unspecified">Unspecified</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                Birthday
              </label>
              <input
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
              Bio (max 200 chars)
            </label>
            <textarea
              rows={3}
              maxLength={200}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500 resize-none"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
              Tags (comma separated, max 10)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Singer, Friendly, Gamer"
              className="w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
            />
          </div>

          {(canManageSellerBadge || canManageHostBadge) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-dark-700/60">
              {canManageSellerBadge && (
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                    Seller Badge
                  </label>
                  <select
                    value={sellerType}
                    onChange={(e) => setSellerType(e.target.value as any)}
                    className={`w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary-500 ${
                      sellerType === 'official'
                        ? 'text-sky-400'
                        : sellerType === 'paylor'
                        ? 'text-amber-400'
                        : sellerType === 'diamond_seller'
                        ? 'text-cyan-400 font-semibold'
                        : 'text-dark-200'
                    }`}
                  >
                    {SELLER_TYPES.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canManageHostBadge && (
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-dark-400 block mb-1">
                    Host Badge
                  </label>
                  <select
                    value={hostBadge}
                    onChange={(e) => setHostBadge(e.target.value as any)}
                    className={`w-full bg-dark-900/60 border border-dark-700 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-primary-500 ${
                      hostBadge === 'alpha'
                        ? 'text-yellow-300'
                        : hostBadge === 'aurora'
                        ? 'text-pink-300'
                        : 'text-dark-200'
                    }`}
                  >
                    {HOST_BADGES.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="bg-rose-500/10 border border-rose-500/35 text-rose-400 text-xs p-3 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="bg-emerald-500/10 border border-emerald-500/35 text-emerald-400 text-xs p-3 rounded-lg flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold app-gradient-btn disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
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
