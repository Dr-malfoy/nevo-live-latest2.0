import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAdminAuth } from '../stores/adminAuth';
import { NAV_SECTIONS } from '../components/Sidebar';

export const NoAccess = () => {
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();

  const firstAllowed = (() => {
    for (const sec of NAV_SECTIONS) {
      for (const item of sec.items) {
        if (hasPermission(item.permission)) {
          return item.to;
        }
      }
    }
    return null;
  })();

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="glass-panel rounded-2xl p-8 max-w-md w-full text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 mx-auto">
          <ShieldAlert className="w-6 h-6" strokeWidth={1.75} />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-dark-100">Access Restricted</h2>
          <p className="text-xs sm:text-sm text-dark-400">
            You do not have permission to view this page. Contact your Super Admin if you need access.
          </p>
        </div>
        {firstAllowed && (
          <button
            type="button"
            onClick={() => navigate(firstAllowed, { replace: true })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold app-gradient-btn"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Go to Allowed Page</span>
          </button>
        )}
      </div>
    </div>
  );
};
