export interface AdminPermissionDef {
  key: string;
  label: string;
  section: string;
  description: string;
}

/**
 * Canonical per-page permission catalog for the Admin Dashboard.
 * 'settings' is strictly Super Admin only and is never assignable to employees.
 */
export const ADMIN_PERMISSIONS: AdminPermissionDef[] = [
  // Overview
  { key: 'dashboard', label: 'Dashboard', section: 'Overview', description: 'View platform overview metrics and game stats' },
  { key: 'analytics', label: 'Analytics', section: 'Overview', description: 'View analytics reports and export CSV' },

  // Users & Creators
  { key: 'users', label: 'Users', section: 'Users & Creators', description: 'Access Users page, search users, and manage user seller badges' },
  { key: 'users.view', label: 'Users: View Details', section: 'Users & Creators', description: 'Open full user profile details drawer and inspect user status/balances' },
  { key: 'users.edit', label: 'Users: Edit Profile', section: 'Users & Creators', description: 'Edit safe user profile fields (name, bio, country, gender, birthday, tags)' },
  { key: 'users.ban', label: 'Users: Ban / Unban', section: 'Users & Creators', description: 'Ban or unban users with reason and disconnect active sessions' },
  { key: 'users.delete', label: 'Users: Delete (Sensitive)', section: 'Users & Creators', description: 'Soft-delete users and remove Firebase Auth accounts (Super Admin only by default)' },
  { key: 'users.resetPassword', label: 'Users: Reset Password & Reveal Contact (Sensitive)', section: 'Users & Creators', description: 'Reveal masked login email/phone and reset user passwords (Super Admin only by default)' },
  { key: 'hosts', label: 'Hosts', section: 'Users & Creators', description: 'Manage hosts and host badges' },
  { key: 'host_applications', label: 'Host Applications', section: 'Users & Creators', description: 'Review host applications and manage host bonuses' },
  { key: 'diamond_sellers', label: 'Diamond Sellers', section: 'Users & Creators', description: 'Review Diamond Seller applications' },
  { key: 'verification', label: 'Verification', section: 'Users & Creators', description: 'Review and approve/reject NID & face verification requests' },
  { key: 'user_badges', label: 'User Badges', section: 'Users & Creators', description: 'View, assign, and remove user seller, host, and equipped badges' },
  { key: 'asset_passwords', label: 'Asset Passwords', section: 'Users & Creators', description: 'Look up, reset, and unlock user asset passwords' },

  // Finance & Economy
  { key: 'wallet', label: 'Wallet & Transfers', section: 'Finance & Economy', description: 'View platform wallet, issue/deduct diamonds & coins, view wallet ledger' },
  { key: 'wallet_manager', label: 'Wallet Manager', section: 'Finance & Economy', description: 'Search users and give/deduct coins & diamonds from Wallet Manager' },
  { key: 'wallet_deduct', label: 'Wallet Deduct', section: 'Finance & Economy', description: 'Deduct coins & diamonds from user balances (Users & Wallet Manager)' },
  { key: 'orders', label: 'All Orders', section: 'Finance & Economy', description: 'View and confirm/reject user purchase orders' },
  { key: 'transactions', label: 'Purchase Ledger', section: 'Finance & Economy', description: 'View transaction ledger and orders' },
  { key: 'withdrawals', label: 'Withdrawals', section: 'Finance & Economy', description: 'View withdrawal requests' },
  { key: 'agents', label: 'Agents & Agencies', section: 'Finance & Economy', description: 'Create/delete agents and manage agencies & tiers' },
  { key: 'agent_orders', label: 'Agent Orders', section: 'Finance & Economy', description: 'View and confirm/reject agent purchase orders' },
  { key: 'payment_info', label: 'Payment Info', section: 'Finance & Economy', description: 'View and update official Nova Agent payment info' },
  { key: 'payment_config', label: 'Payment Config', section: 'Finance & Economy', description: 'Configure payment rates and custom payment methods' },
  { key: 'monitor', label: 'Monitor', section: 'Finance & Economy', description: 'View append-only log of all admin diamond & coin grants' },
  { key: 'gifts.manage', label: 'Gifts Management', section: 'Finance & Economy', description: 'Create, edit, and soft-disable gifts and revenue split config' },
  { key: 'giftCategories.manage', label: 'Gift Categories', section: 'Finance & Economy', description: 'Create, edit, reorder, and toggle gift categories' },
  { key: 'luckyConfig.manage', label: 'Lucky Gift Config & Reports', section: 'Finance & Economy', description: 'Configure Lucky gift RTP, prize tables, kill switch, and view RTP reports' },

  // Content & Engagement
  { key: 'streams', label: 'Live Streams', section: 'Content & Engagement', description: 'Monitor live streams and end active streams' },
  { key: 'gifts', label: 'Gifts', section: 'Content & Engagement', description: 'Create, edit, and delete platform gifts' },
  { key: 'badges', label: 'Badge Store', section: 'Content & Engagement', description: 'Create, edit, and delete store badges' },
  { key: 'rewards', label: 'Daily Rewards', section: 'Content & Engagement', description: 'Configure daily reward tiers and gift split' },
  { key: 'official_notifications', label: 'Broadcasts', section: 'Content & Engagement', description: 'Publish, edit, and delete official notifications' },

  // Safety & System
  { key: 'complaints', label: 'Complaints', section: 'Safety & System', description: 'Review and action user moderation reports' },
  { key: 'support_tickets', label: 'Support Tickets', section: 'Safety & System', description: 'View and reply to support tickets and Telegram config' },
  { key: 'audit_logs', label: 'Audit Logs', section: 'Safety & System', description: 'View append-only admin audit logs' },
  { key: 'app_releases', label: 'App Releases', section: 'Safety & System', description: 'Manage APK releases and app update settings' },
];

export const ASSIGNABLE_PERMISSION_KEYS: string[] = ADMIN_PERMISSIONS.map((p) => p.key);
export const ASSIGNABLE_PERMISSION_SET = new Set<string>(ASSIGNABLE_PERMISSION_KEYS);

export type AdminPermissionKey = (typeof ADMIN_PERMISSIONS)[number]['key'] | 'settings';

/**
 * Filters a raw permission list to only valid, assignable page keys.
 * Strictly strips 'settings' and any unknown keys.
 */
export function sanitizeAssignablePermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string') {
      const key = item.trim();
      if (key !== 'settings' && ASSIGNABLE_PERMISSION_SET.has(key)) {
        unique.add(key);
      }
    }
  }
  return Array.from(unique);
}
