import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen, ChevronRight, Bell } from 'lucide-react';
import { useAdminAuth } from './stores/adminAuth';
import { useThemeStore, applyThemeToDocument } from './stores/themeStore';
import { Sidebar, NAV_SECTIONS, getRouteMeta } from './components/Sidebar';
import { ThemeToggle } from './components/ThemeToggle';
import { adminApi } from './api';
import {
  AdminLogin,
  Dashboard,
  Users,
  Hosts,
  Streams,
  Transactions,
  Gifts,
  GiftCategories,
  LuckyConfig,
  Badges,
  Agents,
  PurchaseOrders,
  Orders,
  PaymentConfig,
  AdminPaymentInfo,
  AgentOrders,
  WithdrawalRequests,
  AuditLogs,
  Reports,
  ModerationReports,
  ContactMessages,
  AdminWallet,
  RewardConfig,
  OfficialNotifications,
  Verification,
  AssetPasswords,
  HostApplications,
  DiamondSellerApplications,
  AppReleases,
  Settings,
  Monitor,
  NoAccess,
  WalletManager,
  UserBadges,
} from './pages';

const PermissionRoute = ({
  permission,
  allowIndexRedirect = false,
  children,
}: {
  permission: string | string[];
  allowIndexRedirect?: boolean;
  children: React.ReactNode;
}) => {
  const { hasPermission, profileLoaded, isSuperAdmin } = useAdminAuth();

  const permList = Array.isArray(permission) ? permission : [permission];
  if (permList.some((p) => hasPermission(p))) {
    return <>{children}</>;
  }

  // Wait briefly for live permissions on first load before showing NoAccess
  if (!profileLoaded && !isSuperAdmin) {
    return (
      <div className="min-h-[45vh] flex items-center justify-center text-sm text-dark-400">
        <div className="inline-flex items-center gap-2">
          <span className="w-4 h-4 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
          <span>Verifying access...</span>
        </div>
      </div>
    );
  }

  if (allowIndexRedirect) {
    for (const sec of NAV_SECTIONS) {
      for (const item of sec.items) {
        if (item.permission !== permission && hasPermission(item.permission)) {
          return <Navigate to={item.to} replace />;
        }
      }
    }
  }

  return <NoAccess />;
};

const AdminLayout = () => {
  const { logout, user, isSuperAdmin, permissions, hasPermission, refreshProfile } = useAdminAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const [complaintsCount, setComplaintsCount] = useState(0);
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [pendingTickets, setPendingTickets] = useState(0);
  const [pendingHostApplications, setPendingHostApplications] = useState(0);
  const [pendingDiamondSellers, setPendingDiamondSellers] = useState(0);
  const [pendingOrders, setPendingOrders] = useState(0);

  // Sync live permissions & active status so admin changes take effect immediately
  useEffect(() => {
    refreshProfile();
    const onFocus = () => refreshProfile();
    window.addEventListener('focus', onFocus);
    const profileTimer = setInterval(() => refreshProfile(), 30000);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(profileTimer);
    };
  }, [refreshProfile]);

  useEffect(() => {
    const load = () => {
      if (hasPermission('orders')) {
        adminApi.getOrders({ status: 'pending', limit: 1 }).then(({ data }) => {
          if (data.success) setPendingOrders(data.pagination?.total || data.stats?.pendingCount || 0);
        }).catch(() => {});
      } else {
        setPendingOrders(0);
      }
      if (hasPermission('complaints')) {
        adminApi.getModerationReports({ status: 'pending', limit: 1 }).then(({ data }) => {
          if (data.success) setComplaintsCount(data.pagination?.total || 0);
        }).catch(() => {});
      } else {
        setComplaintsCount(0);
      }
      if (hasPermission('verification')) {
        adminApi.getVerifications({ status: 'pending', limit: 1 }).then(({ data }) => {
          if (data.success) setPendingVerifications(data.pagination?.total || 0);
        }).catch(() => {});
      } else {
        setPendingVerifications(0);
      }
      if (hasPermission('support_tickets')) {
        adminApi.getContactMessages({ status: 'pending', limit: 1 }).then(({ data }) => {
          if (data.success) setPendingTickets(data.pagination?.total || 0);
        }).catch(() => {});
      } else {
        setPendingTickets(0);
      }
      if (hasPermission('host_applications')) {
        adminApi.getHostApplications({ status: 'pending', limit: 1 }).then(({ data }) => {
          if (data.success) setPendingHostApplications(data.pagination?.total || 0);
        }).catch(() => {});
      } else {
        setPendingHostApplications(0);
      }
      if (hasPermission('diamond_sellers')) {
        adminApi.getDiamondSellerApplications({ status: 'pending', limit: 1 }).then(({ data }) => {
          if (data.success) setPendingDiamondSellers(data.pagination?.total || 0);
        }).catch(() => {});
      } else {
        setPendingDiamondSellers(0);
      }
    };
    load();
    const interval = setInterval(load, 20000);
    return () => clearInterval(interval);
  }, [isSuperAdmin, permissions, hasPermission]);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  const routeMeta = getRouteMeta(location.pathname);
  const totalPendingAlerts =
    pendingOrders + pendingTickets + pendingVerifications + pendingHostApplications + pendingDiamondSellers + complaintsCount;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden">
      <Sidebar
        onLogout={logout}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        desktopCollapsed={desktopCollapsed}
        complaintsCount={complaintsCount}
        pendingVerifications={pendingVerifications}
        pendingTickets={pendingTickets}
        pendingHostApplications={pendingHostApplications}
        pendingDiamondSellers={pendingDiamondSellers}
        pendingOrders={pendingOrders}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Locked Glass Top Navbar — never scrolls away */}
        <header className="shrink-0 z-20 glass-header px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-dark-300 hover:text-dark-100 hover:bg-dark-700/50 transition-colors"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" strokeWidth={1.75} />
            </button>

            {/* Desktop Collapse Trigger */}
            <button
              type="button"
              onClick={() => setDesktopCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-2 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50 transition-colors"
              aria-label={desktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={desktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {desktopCollapsed ? (
                <PanelLeftOpen className="w-[18px] h-[18px]" strokeWidth={1.75} />
              ) : (
                <PanelLeftClose className="w-[18px] h-[18px]" strokeWidth={1.75} />
              )}
            </button>

            {/* Minimal Breadcrumb */}
            <div className="flex items-center gap-1.5 min-w-0 text-sm">
              <span className="hidden sm:inline text-dark-400 font-medium truncate">
                {routeMeta.section}
              </span>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-dark-500 shrink-0" strokeWidth={1.75} />
              <h2 className="font-semibold tracking-tight truncate text-dark-100">
                {routeMeta.title}
              </h2>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Clean Pending Counter Pill */}
            {totalPendingAlerts > 0 && (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    pendingOrders > 0
                      ? '/orders'
                      : pendingTickets > 0
                      ? '/contact-messages'
                      : pendingVerifications > 0
                      ? '/verification'
                      : pendingHostApplications > 0
                      ? '/host-applications'
                      : pendingDiamondSellers > 0
                      ? '/diamond-seller-applications'
                      : '/moderation-reports'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-dark-200 hover:bg-dark-700/60 border border-dark-700/80 transition-colors"
                title={`${totalPendingAlerts} pending item(s) requiring attention`}
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-primary-500 opacity-75 animate-ping" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary-500" />
                </span>
                <Bell className="w-3.5 h-3.5 text-dark-400" strokeWidth={1.75} />
                <span className="tabular-nums font-semibold">{totalPendingAlerts}</span>
              </button>
            )}

            {/* Smooth Dew White / Obsidian Black Toggle */}
            <ThemeToggle />

            {/* Minimal Admin Profile Chip */}
            <div className="hidden sm:flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full border border-dark-700/80 bg-dark-800/60">
              <div className="w-6 h-6 rounded-full brand-badge-gradient flex items-center justify-center text-[11px] font-bold text-white keep-white">
                {user?.nickname?.charAt(0)?.toUpperCase() || 'A'}
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-medium text-dark-200 max-w-[96px] truncate">
                  {user?.nickname || 'Admin'}
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                    isSuperAdmin
                      ? 'bg-primary-500/15 text-primary-400'
                      : 'bg-dark-700 text-dark-300'
                  }`}
                >
                  {isSuperAdmin ? 'Super' : 'Staff'}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Content Region */}
        <main
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7"
        >
          <div key={location.pathname} className="page-enter max-w-[1440px] mx-auto pb-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const isAuth = useAdminAuth((s) => s.isAuth);
  if (!isAuth) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export default function App() {
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AdminLogin />} />
        <Route element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
          <Route index element={<PermissionRoute permission="dashboard" allowIndexRedirect><Dashboard /></PermissionRoute>} />
          <Route path="dashboard" element={<PermissionRoute permission="dashboard"><Dashboard /></PermissionRoute>} />
          <Route path="users" element={<PermissionRoute permission={['users', 'users.view']}><Users /></PermissionRoute>} />
          <Route path="hosts" element={<PermissionRoute permission="hosts"><Hosts /></PermissionRoute>} />
          <Route path="host-applications" element={<PermissionRoute permission="host_applications"><HostApplications /></PermissionRoute>} />
          <Route path="diamond-seller-applications" element={<PermissionRoute permission="diamond_sellers"><DiamondSellerApplications /></PermissionRoute>} />
          <Route path="streams" element={<PermissionRoute permission="streams"><Streams /></PermissionRoute>} />
          <Route path="transactions" element={<PermissionRoute permission="transactions"><Transactions /></PermissionRoute>} />
          <Route path="gift-categories" element={<PermissionRoute permission={['giftCategories.manage', 'gifts']}><GiftCategories /></PermissionRoute>} />
          <Route path="gifts" element={<PermissionRoute permission={['gifts.manage', 'gifts']}><Gifts /></PermissionRoute>} />
          <Route path="lucky-config" element={<PermissionRoute permission={['luckyConfig.manage', 'gifts']}><LuckyConfig /></PermissionRoute>} />
          <Route path="badges" element={<PermissionRoute permission="badges"><Badges /></PermissionRoute>} />
          <Route path="agents" element={<PermissionRoute permission="agents"><Agents /></PermissionRoute>} />
          <Route path="orders" element={<PermissionRoute permission="orders"><Orders /></PermissionRoute>} />
          <Route path="purchase-orders" element={<PermissionRoute permission="orders"><Orders /></PermissionRoute>} />
          <Route path="payment-config" element={<PermissionRoute permission="payment_config"><PaymentConfig /></PermissionRoute>} />
          <Route path="reward-config" element={<PermissionRoute permission="rewards"><RewardConfig /></PermissionRoute>} />
          <Route path="payment-info" element={<PermissionRoute permission="payment_info"><AdminPaymentInfo /></PermissionRoute>} />
          <Route path="agent-orders" element={<PermissionRoute permission="agent_orders"><AgentOrders /></PermissionRoute>} />
          <Route path="withdrawal-requests" element={<PermissionRoute permission="withdrawals"><WithdrawalRequests /></PermissionRoute>} />
          <Route path="audit-logs" element={<PermissionRoute permission="audit_logs"><AuditLogs /></PermissionRoute>} />
          <Route path="reports" element={<PermissionRoute permission="analytics"><Reports /></PermissionRoute>} />
          <Route path="moderation-reports" element={<PermissionRoute permission="complaints"><ModerationReports /></PermissionRoute>} />
          <Route path="contact-messages" element={<PermissionRoute permission="support_tickets"><ContactMessages /></PermissionRoute>} />
          <Route path="support-tickets" element={<PermissionRoute permission="support_tickets"><ContactMessages /></PermissionRoute>} />
          <Route path="tickets" element={<PermissionRoute permission="support_tickets"><ContactMessages /></PermissionRoute>} />
          <Route path="wallet" element={<PermissionRoute permission="wallet"><AdminWallet /></PermissionRoute>} />
          <Route path="wallet-transactions" element={<PermissionRoute permission="wallet"><AdminWallet /></PermissionRoute>} />
          <Route path="wallet-manager" element={<PermissionRoute permission="wallet_manager"><WalletManager /></PermissionRoute>} />
          <Route path="monitor" element={<PermissionRoute permission="monitor"><Monitor /></PermissionRoute>} />
          <Route path="official-notifications" element={<PermissionRoute permission="official_notifications"><OfficialNotifications /></PermissionRoute>} />
          <Route path="verification" element={<PermissionRoute permission="verification"><Verification /></PermissionRoute>} />
          <Route path="user-badges" element={<PermissionRoute permission="user_badges"><UserBadges /></PermissionRoute>} />
          <Route path="asset-passwords" element={<PermissionRoute permission="asset_passwords"><AssetPasswords /></PermissionRoute>} />
          <Route path="app-releases" element={<PermissionRoute permission="app_releases"><AppReleases /></PermissionRoute>} />
          <Route path="settings" element={<PermissionRoute permission="settings"><Settings /></PermissionRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
