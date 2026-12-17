import { useState, useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  Users,
  Award,
  Radio,
  ArrowLeftRight,
  Gift,
  Building2,
  ShoppingBag,
  Settings,
  Wallet,
  Receipt,
  ArrowUpRight,
  FileText,
  BarChart2,
  Flag,
  LifeBuoy,
  LogOut,
  Megaphone,
  BadgeCheck,
  KeyRound,
  Crown,
  Gem,
  Smartphone,
  ChevronDown,
  Search,
  X,
  CreditCard,
  Sparkles,
  Activity,
  ShieldCheck,
  Coins,
  Tag,
} from 'lucide-react';
import { useAdminAuth } from '../stores/adminAuth';

export interface SidebarCounts {
  complaintsCount?: number;
  pendingVerifications?: number;
  pendingTickets?: number;
  pendingHostApplications?: number;
  pendingDiamondSellers?: number;
  pendingOrders?: number;
}

export interface NavItem {
  to: string;
  icon: any;
  label: string;
  permission: string;
  anyPermissions?: string[];
  end?: boolean;
  badgeKey?: keyof SidebarCounts;
}

export interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'overview',
    title: 'Overview',
    items: [
      { to: '/', icon: LayoutGrid, label: 'Dashboard', permission: 'dashboard', end: true },
      { to: '/reports', icon: BarChart2, label: 'Analytics', permission: 'analytics' },
    ],
  },
  {
    id: 'users',
    title: 'Users & Creators',
    items: [
      { to: '/users', icon: Users, label: 'Users', permission: 'users' },
      { to: '/hosts', icon: Award, label: 'Hosts', permission: 'hosts' },
      { to: '/host-applications', icon: Crown, label: 'Host Applications', permission: 'host_applications', badgeKey: 'pendingHostApplications' },
      { to: '/diamond-seller-applications', icon: Gem, label: 'Diamond Sellers', permission: 'diamond_sellers', badgeKey: 'pendingDiamondSellers' },
      { to: '/verification', icon: BadgeCheck, label: 'Verification', permission: 'verification', badgeKey: 'pendingVerifications' },
      { to: '/user-badges', icon: Award, label: 'User Badges', permission: 'user_badges' },
      { to: '/asset-passwords', icon: KeyRound, label: 'Asset Passwords', permission: 'asset_passwords' },
    ],
  },
  {
    id: 'finance',
    title: 'Finance & Economy',
    items: [
      { to: '/wallet', icon: Wallet, label: 'Wallet & Transfers', permission: 'wallet' },
      { to: '/wallet-manager', icon: Coins, label: 'Wallet Manager', permission: 'wallet_manager' },
      { to: '/monitor', icon: Activity, label: 'Grant Monitor', permission: 'monitor' },
      { to: '/orders', icon: Receipt, label: 'All Orders', permission: 'orders', badgeKey: 'pendingOrders' },
      { to: '/transactions', icon: ArrowLeftRight, label: 'Purchase Ledger', permission: 'transactions' },
      { to: '/withdrawal-requests', icon: ArrowUpRight, label: 'Withdrawals', permission: 'withdrawals' },
      { to: '/agents', icon: Building2, label: 'Agents & Agencies', permission: 'agents' },
      { to: '/agent-orders', icon: ShoppingBag, label: 'Agent Orders', permission: 'agent_orders' },
      { to: '/payment-info', icon: CreditCard, label: 'Payment Info', permission: 'payment_info' },
      { to: '/payment-config', icon: Settings, label: 'Payment Config', permission: 'payment_config' },
      { to: '/gift-categories', icon: Tag, label: 'Gift Categories', permission: 'giftCategories.manage', anyPermissions: ['giftCategories.manage', 'gifts'] },
      { to: '/gifts', icon: Gift, label: 'Gifts', permission: 'gifts.manage', anyPermissions: ['gifts.manage', 'gifts'] },
      { to: '/lucky-config', icon: Sparkles, label: 'Lucky & Split Config', permission: 'luckyConfig.manage', anyPermissions: ['luckyConfig.manage', 'gifts'] },
    ],
  },
  {
    id: 'content',
    title: 'Content & Engagement',
    items: [
      { to: '/streams', icon: Radio, label: 'Live Streams', permission: 'streams' },
      { to: '/badges', icon: Sparkles, label: 'Badge Store', permission: 'badges' },
      { to: '/reward-config', icon: Award, label: 'Daily Rewards', permission: 'rewards' },
      { to: '/official-notifications', icon: Megaphone, label: 'Broadcasts', permission: 'official_notifications' },
    ],
  },
  {
    id: 'safety',
    title: 'Safety & System',
    items: [
      { to: '/moderation-reports', icon: Flag, label: 'Complaints', permission: 'complaints', badgeKey: 'complaintsCount' },
      { to: '/contact-messages', icon: LifeBuoy, label: 'Support Tickets', permission: 'support_tickets', badgeKey: 'pendingTickets' },
      { to: '/audit-logs', icon: FileText, label: 'Audit Logs', permission: 'audit_logs' },
      { to: '/app-releases', icon: Smartphone, label: 'App Releases', permission: 'app_releases' },
      { to: '/settings', icon: ShieldCheck, label: 'Settings', permission: 'settings' },
    ],
  },
];

export function getRouteMeta(pathname: string): { title: string; section: string } {
  for (const sec of NAV_SECTIONS) {
    for (const item of sec.items) {
      if (item.to === '/' && (pathname === '/' || pathname === '/dashboard')) {
        return { title: item.label, section: sec.title };
      }
      if (item.to !== '/' && pathname.startsWith(item.to)) {
        return { title: item.label, section: sec.title };
      }
    }
  }
  if (pathname.startsWith('/purchase-orders')) return { title: 'All Orders', section: 'Finance & Economy' };
  if (pathname.startsWith('/support-tickets') || pathname.startsWith('/tickets'))
    return { title: 'Support Tickets', section: 'Safety & System' };
  if (pathname.startsWith('/wallet-transactions')) return { title: 'Wallet & Transfers', section: 'Finance & Economy' };
  return { title: 'Dashboard', section: 'Overview' };
}

interface SidebarProps extends SidebarCounts {
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  desktopCollapsed: boolean;
}

export const Sidebar = ({
  onLogout,
  mobileOpen,
  onCloseMobile,
  desktopCollapsed,
  complaintsCount = 0,
  pendingVerifications = 0,
  pendingTickets = 0,
  pendingHostApplications = 0,
  pendingDiamondSellers = 0,
  pendingOrders = 0,
}: SidebarProps) => {
  const location = useLocation();
  const { isSuperAdmin, permissions, hasPermission } = useAdminAuth();
  const [menuQuery, setMenuQuery] = useState('');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    overview: true,
    users: true,
    finance: true,
    content: true,
    safety: true,
  });

  const counts: SidebarCounts = {
    complaintsCount,
    pendingVerifications,
    pendingTickets,
    pendingHostApplications,
    pendingDiamondSellers,
    pendingOrders,
  };

  const toggleSection = (id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredSections = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    return NAV_SECTIONS.map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => {
        const permitted =
          hasPermission(item.permission) ||
          (item.anyPermissions ? item.anyPermissions.some((p) => hasPermission(p)) : false) ||
          (item.permission === 'users' && hasPermission('users.view'));
        if (!permitted) return false;
        if (!q) return true;
        return item.label.toLowerCase().includes(q) || sec.title.toLowerCase().includes(q);
      }),
    })).filter((sec) => sec.items.length > 0);
  }, [menuQuery, isSuperAdmin, permissions, hasPermission]);

  const sidebarContent = (
    <div className="flex flex-col h-full glass-header border-b-0 border-r border-dark-700/70">
      {/* Brand Header */}
      <div className="h-14 sm:h-16 px-4 border-b border-dark-700/60 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg brand-badge-gradient flex items-center justify-center text-white font-bold text-sm shadow-sm shrink-0 keep-white">
            N
          </div>
          {!desktopCollapsed && (
            <div className="min-w-0 leading-tight">
              <h1 className="text-sm font-bold tracking-tight text-dark-100 truncate">
                Navo Live
              </h1>
              <p className="text-[11px] text-dark-400 truncate">Admin Portal</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50 transition-colors"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Minimal Search */}
      {!desktopCollapsed && (
        <div className="px-3 pt-3 pb-1 shrink-0">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-dark-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={menuQuery}
              onChange={(e) => setMenuQuery(e.target.value)}
              placeholder="Search pages..."
              className="w-full bg-dark-700/45 border border-dark-700/80 rounded-lg pl-8 pr-7 py-1.5 text-xs text-dark-100 placeholder-dark-400 focus:outline-none focus:border-primary-500/50 transition-colors"
            />
            {menuQuery && (
              <button
                type="button"
                onClick={() => setMenuQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-dark-400 hover:text-dark-100"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Section-Wise Navigation with Smooth Accordion Dropdowns */}
      <nav className="flex-1 px-2.5 py-3 space-y-2.5 overflow-y-auto scroll-smooth sidebar-scroll">
        {filteredSections.map((section) => {
          const isOpen = desktopCollapsed || menuQuery.trim().length > 0 || openSections[section.id];
          const sectionPending = section.items.reduce(
            (sum, item) => sum + (item.badgeKey ? counts[item.badgeKey] || 0 : 0),
            0
          );
          const hasActiveChild = section.items.some((item) =>
            item.to === '/'
              ? location.pathname === '/' || location.pathname === '/dashboard'
              : location.pathname.startsWith(item.to)
          );

          return (
            <div
              key={section.id}
              className={`rounded-xl transition-colors duration-200 ${
                !desktopCollapsed && isOpen
                  ? 'bg-dark-700/20 border border-dark-700/45 p-1.5'
                  : !desktopCollapsed
                  ? 'p-0.5'
                  : ''
              }`}
            >
              {!desktopCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isOpen}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold tracking-wider uppercase transition-all duration-150 ${
                    hasActiveChild
                      ? 'text-primary-600 dark:text-primary-300 bg-primary-500/10'
                      : 'text-dark-400 hover:text-dark-100 hover:bg-dark-700/40'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                        hasActiveChild ? 'bg-primary-500' : 'bg-dark-500/60'
                      }`}
                    />
                    <span className="truncate">{section.title}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!isOpen && sectionPending > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-primary-500/15 text-primary-500 tabular-nums">
                        {sectionPending > 99 ? '99+' : sectionPending}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ease-out ${
                        isOpen ? 'rotate-0 text-primary-500' : '-rotate-90 text-dark-400'
                      }`}
                      strokeWidth={2}
                    />
                  </span>
                </button>
              ) : (
                <div className="h-px bg-dark-700/60 mx-2 my-2" />
              )}

              <div
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div
                    className={`space-y-0.5 ${
                      !desktopCollapsed ? 'pt-1.5 pl-1.5 ml-1.5 border-l border-dark-700/60' : 'pt-0.5'
                    }`}
                  >
                    {section.items.map(({ to, icon: Icon, label, end, badgeKey }) => {
                      const count = badgeKey ? counts[badgeKey] || 0 : 0;
                      const activeOverride =
                        to === '/' && location.pathname === '/dashboard';

                      return (
                        <NavLink
                          key={to}
                          to={to}
                          end={end}
                          onClick={onCloseMobile}
                          title={desktopCollapsed ? label : undefined}
                          className={({ isActive }) => {
                            const active = isActive || activeOverride;
                            return `relative group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-all duration-150 ${
                              active
                                ? 'bg-primary-500/15 text-primary-600 dark:text-primary-300 font-semibold shadow-sm'
                                : 'text-dark-300 hover:text-dark-100 hover:bg-dark-700/50 hover:translate-x-0.5 font-medium'
                            } ${desktopCollapsed ? 'justify-center px-2 hover:translate-x-0' : ''}`;
                          }}
                        >
                          {({ isActive }) => {
                            const active = isActive || activeOverride;
                            return (
                              <>
                                {active && !desktopCollapsed && (
                                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full brand-badge-gradient transition-all duration-200" />
                                )}
                                <Icon
                                  className={`w-4 h-4 shrink-0 transition-colors ${
                                    active
                                      ? 'text-primary-600 dark:text-primary-400'
                                      : 'text-dark-400 group-hover:text-primary-500'
                                  }`}
                                  strokeWidth={active ? 2 : 1.75}
                                />
                                {!desktopCollapsed && (
                                  <span className="flex-1 truncate">{label}</span>
                                )}
                                {!desktopCollapsed && count > 0 && (
                                  <span
                                    className={`min-w-[20px] h-5 px-1.5 text-[11px] font-semibold rounded-md flex items-center justify-center tabular-nums ${
                                      active
                                        ? 'bg-primary-500/20 text-primary-600 dark:text-primary-300'
                                        : 'bg-dark-700/80 text-dark-200'
                                    }`}
                                  >
                                    {count > 99 ? '99+' : count}
                                  </span>
                                )}
                              </>
                            );
                          }}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Sign Out Footer */}
      <div className="p-2.5 border-t border-dark-700/60 shrink-0">
        <button
          type="button"
          onClick={onLogout}
          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-dark-400 hover:text-rose-500 hover:bg-rose-500/10 w-full transition-colors ${
            desktopCollapsed ? 'justify-center px-2' : ''
          }`}
          title={desktopCollapsed ? 'Sign Out' : undefined}
        >
          <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          {!desktopCollapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Locked Sidebar */}
      <aside
        className={`hidden lg:block h-full shrink-0 transition-[width] duration-200 ease-out z-30 ${
          desktopCollapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop */}
      <div
        onClick={onCloseMobile}
        className={`lg:hidden fixed inset-0 z-40 bg-black/45 backdrop-blur-xs transition-opacity duration-200 ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Mobile Drawer */}
      <aside
        className={`lg:hidden fixed inset-y-0 left-0 z-50 w-[264px] max-w-[84vw] transition-transform duration-200 ease-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>
    </>
  );
};
