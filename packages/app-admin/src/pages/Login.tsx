import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Phone, ShieldCheck } from 'lucide-react';
import { useAdminAuth } from '../stores/adminAuth';
import { useThemeStore, applyThemeToDocument } from '../stores/themeStore';
import { ThemeToggle } from '../components/ThemeToggle';

export const AdminLogin = () => {
  const navigate = useNavigate();
  const { login, loading, error } = useAdminAuth();
  const theme = useThemeStore((s) => s.theme);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await login(phone, password);
    if (ok) {
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 relative">
      {/* Top-right Theme Toggle */}
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md page-enter">
        <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          {/* Brand Header */}
          <div className="text-center space-y-2">
            <div className="w-11 h-11 rounded-xl brand-badge-gradient flex items-center justify-center text-white shadow-sm mx-auto keep-white">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-dark-100">
              Navo Live Admin
            </h1>
            <p className="text-xs text-dark-400">
              Sign in with your admin email or ID and password
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-rose-500/15 border border-rose-500/35 text-rose-500 text-xs font-medium p-3 rounded-xl">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-dark-300 block">
                Email or Admin ID / Phone
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 text-dark-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Enter email, phone, or admin ID"
                  autoComplete="username"
                  required
                  className="w-full bg-dark-700/60 border border-dark-600/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-dark-100 placeholder-dark-400 focus:outline-none focus:ring-2 focus:ring-primary-500/40 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-dark-300 block">Password</label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-dark-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                  className="w-full bg-dark-700/60 border border-dark-600/60 rounded-xl pl-10 pr-4 py-2.5 text-sm text-dark-100 placeholder-dark-400 focus:outline-none focus:ring-2 focus:ring-primary-500/40 transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl font-bold text-sm app-gradient-btn disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign In to Console'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
