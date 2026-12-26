import client from './client';

export const adminApi = {
  login: (identifier: string, password: string) =>
    client.post('/auth/login', {
      phone: identifier,
      identifier,
      email: identifier.includes('@') ? identifier : undefined,
      password,
    }),
  getMe: () => client.get('/admin/me'),
  getDashboard: () => client.get('/admin/dashboard'),
  getUsers: (params?: Record<string, any>) => client.get('/admin/users', { params }),
  getUserDetails: (id: string) => client.get(`/admin/users/${id}`),
  updateUserProfile: (
    id: string,
    data: {
      nickname?: string;
      fullName?: string;
      username?: string;
      bio?: string;
      country?: string;
      gender?: 'male' | 'female' | 'other' | 'unspecified';
      birthday?: string | null;
      tags?: string[];
    }
  ) => client.patch(`/admin/users/${id}`, data),
  banUser: (id: string, reason: string) => client.post(`/admin/users/${id}/ban`, { reason }),
  unbanUser: (id: string, reason?: string) => client.post(`/admin/users/${id}/unban`, { reason }),
  toggleBan: (id: string, reason?: string) => client.put(`/admin/users/${id}/ban`, { reason }),
  getUserDeleteCheck: (id: string) => client.get(`/admin/users/${id}/delete-check`),
  deleteUser: (id: string, data: { confirmText: string; reason?: string; forceConfirm?: boolean }) =>
    client.delete(`/admin/users/${id}`, { data }),
  getUserAuthInfo: (id: string) => client.get(`/admin/users/${id}/auth-info`),
  revealUserContact: (id: string) => client.post(`/admin/users/${id}/reveal-contact`),
  resetUserPassword: (id: string, newPassword: string) =>
    client.post(`/admin/users/${id}/reset-password`, { newPassword }),
  sendUserResetLink: (id: string) => client.post(`/admin/users/${id}/send-reset-link`),
  setSellerType: (id: string, sellerType: 'none' | 'official' | 'paylor' | 'diamond_seller') =>
    client.put(`/admin/users/${id}/seller-type`, { sellerType }),
  getHosts: (params?: Record<string, any>) => client.get('/admin/hosts', { params }),
  setHostBadge: (id: string, hostBadge: 'alpha' | 'aurora' | 'none') =>
    client.put(`/admin/hosts/${id}/badge`, { hostBadge }),
  recalculateHostBadges: () => client.post('/admin/hosts/recalculate-badges'),
  getStreams: (params?: Record<string, any>) => client.get('/admin/streams', { params }),
  endStream: (id: string) => client.put(`/admin/streams/${id}/end`),
  getTransactions: (params?: Record<string, any>) => client.get('/admin/transactions', { params }),
  getAgents: () => client.get('/admin/agents'),
  getGifts: (params?: Record<string, any>) => client.get('/admin/gifts', { params }),
  createGift: (data: any) => client.post('/admin/gifts', data),
  updateGift: (id: string, data: any) => client.put(`/admin/gifts/${id}`, data),
  deleteGift: (id: string) => client.delete(`/admin/gifts/${id}`),
  getGiftCategories: () => client.get('/admin/gift-categories'),
  createGiftCategory: (data: any) => client.post('/admin/gift-categories', data),
  updateGiftCategory: (id: string, data: any) => client.put(`/admin/gift-categories/${id}`, data),
  reorderGiftCategories: (orderedIds: string[]) =>
    client.patch('/admin/gift-categories/reorder', { orderedIds }),
  toggleGiftCategory: (id: string) => client.patch(`/admin/gift-categories/${id}/toggle`),
  getEconomyConfig: () => client.get('/admin/economy/config'),
  updateEconomyConfig: (data: any) => client.put('/admin/economy/config', data),
  getLuckyConfig: () => client.get('/admin/lucky/config'),
  updateLuckyConfig: (data: any) => client.put('/admin/lucky/config', data),
  toggleLuckyKillSwitch: (killSwitch?: boolean) =>
    client.post('/admin/lucky/kill-switch', killSwitch !== undefined ? { killSwitch } : {}),
  upsertGiftLuckyConfig: (giftId: string, data: any) =>
    client.put(`/admin/lucky/gifts/${giftId}`, data),
  simulateLuckyRtp: (data: any) => client.post('/admin/lucky/simulate', data),
  getLuckyReport: (params?: { from?: string; to?: string; giftId?: string }) =>
    client.get('/admin/lucky/report', { params }),
  uploadFile: (file: File, folder = 'gifts') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    return client.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  getBadges: () => client.get('/admin/badges'),
  createBadge: (data: any) => client.post('/admin/badges', data),
  updateBadge: (id: string, data: any) => client.put(`/admin/badges/${id}`, data),
  deleteBadge: (id: string) => client.delete(`/admin/badges/${id}`),
  getOrders: (params?: Record<string, any>) => client.get('/admin/orders', { params }),
  getPurchaseOrders: (params?: Record<string, any>) => client.get('/admin/orders', { params }),
  confirmOrder: (id: string) => client.put(`/admin/orders/${id}/confirm`),
  rejectOrder: (id: string, note?: string) => client.put(`/admin/orders/${id}/reject`, { note }),
  getPaymentConfig: () => client.get('/admin/payment-config'),
  updatePaymentConfig: (data: any) => client.put('/admin/payment-config', data),
  getCustomMethods: () => client.get('/payment/custom-methods'),
  createCustomMethod: (data: any) => client.post('/admin/custom-methods', data),
  updateCustomMethod: (id: string, data: any) => client.put(`/admin/custom-methods/${id}`, data),
  deleteCustomMethod: (id: string) => client.delete(`/admin/custom-methods/${id}`),

  // Daily reward config (tiers + gift split)
  getRewardConfig: () => client.get('/admin/reward-config'),
  updateRewardConfig: (data: any) => client.put('/admin/reward-config', data),
  createAgent: (data: { phone: string; password: string; nickname: string; name?: string; tier?: string; commission?: number }) =>
    client.post('/admin/agents', data),
  deleteAgent: (id: string) => client.delete(`/admin/agents/${id}`),
  updateAgency: (id: string, data: { tier?: string; commission?: number; isBanned?: boolean; name?: string }) =>
    client.put(`/admin/agencies/${id}`, data),
  deleteAgency: (id: string) => client.delete(`/admin/agencies/${id}`),

  // Admin payment info (QR/wallet)
  getAdminPaymentInfo: () => client.get('/admin/payment-info'),
  updateAdminPaymentInfo: (data: any) => client.put('/admin/payment-info', data),
  getPaymentTemplates: () => client.get('/admin/payment-templates'),
  createPaymentTemplate: (data: { name: string; logoUrl?: string; isActive?: boolean }) =>
    client.post('/admin/payment-templates', data),
  updatePaymentTemplate: (id: string, data: { name?: string; logoUrl?: string; isActive?: boolean }) =>
    client.put(`/admin/payment-templates/${id}`, data),
  deletePaymentTemplate: (id: string) => client.delete(`/admin/payment-templates/${id}`),
  getOfficialPaymentBindings: () => client.get('/admin/official-payment-bindings'),
  createOfficialPaymentBinding: (data: {
    templateId: string;
    accountNumber: string;
    accountType?: string;
    instructions?: string;
    isActive?: boolean;
  }) => client.post('/admin/official-payment-bindings', data),
  updateOfficialPaymentBinding: (
    id: string,
    data: {
      templateId?: string;
      accountNumber?: string;
      accountType?: string;
      instructions?: string;
      isActive?: boolean;
    }
  ) => client.put(`/admin/official-payment-bindings/${id}`, data),
  deleteOfficialPaymentBinding: (id: string) => client.delete(`/admin/official-payment-bindings/${id}`),

  // Agent → Admin orders (fix: previously missing)
  getAgentOrders: (params?: Record<string, any>) => client.get('/admin/agent-orders', { params }),
  confirmAgentOrder: (id: string) => client.put(`/admin/agent-orders/${id}/confirm`),
  rejectAgentOrder: (id: string, note?: string) => client.put(`/admin/agent-orders/${id}/reject`, { note }),

  // Withdrawal requests (admin supervision)
  getWithdrawalRequests: (params?: Record<string, any>) => client.get('/admin/withdrawal-requests', { params }),

  // Audit logs
  getAuditLogs: (params?: Record<string, any>) => client.get('/admin/audit-logs', { params }),
  getAuditMembers: () => client.get('/admin/audit-logs/members'),

  // User Badge Management (Assign & Real Removal)
  getUserBadges: (params?: Record<string, any>) => client.get('/admin/user-badges', { params }),
  assignUserBadge: (
    id: string,
    data: { category: 'seller' | 'host'; value: string; reason: string }
  ) => client.put(`/admin/user-badges/${id}/assign`, data),
  removeUserBadge: (
    id: string,
    data: { category: 'seller' | 'host' | 'equipped'; reason: string; endActiveStream?: boolean }
  ) => client.put(`/admin/user-badges/${id}/remove`, data),

  // Monitor (Diamond & Coin Grant Logs)
  getMonitorGrants: (params?: Record<string, any>) => client.get('/admin/monitor/grants', { params }),

  // Settings — Role & Access Management (Super Admin only)
  getSettingsPermissions: () => client.get('/admin/settings/permissions'),
  getEmployees: () => client.get('/admin/settings/employees'),
  createEmployee: (data: {
    name: string;
    email: string;
    password: string;
    roleId?: string | null;
    permissions?: string[];
  }) => client.post('/admin/settings/employees', data),
  updateEmployee: (
    id: string,
    data: {
      name?: string;
      email?: string;
      roleId?: string | null;
      permissions?: string[];
    }
  ) => client.put(`/admin/settings/employees/${id}`, data),
  resetEmployeePassword: (id: string, password: string) =>
    client.post(`/admin/settings/employees/${id}/reset-password`, { password }),
  setEmployeeStatus: (id: string, disabled: boolean) =>
    client.put(`/admin/settings/employees/${id}/status`, { disabled }),
  deleteEmployee: (id: string) => client.delete(`/admin/settings/employees/${id}`),
  getRoles: () => client.get('/admin/settings/roles'),
  createRole: (data: { name: string; description?: string; permissions: string[] }) =>
    client.post('/admin/settings/roles', data),
  updateRole: (id: string, data: { name: string; description?: string; permissions: string[] }) =>
    client.put(`/admin/settings/roles/${id}`, data),
  deleteRole: (id: string) => client.delete(`/admin/settings/roles/${id}`),

  // Moderation reports (user-reported content)
  getModerationReports: (params?: Record<string, any>) => client.get('/admin/reports', { params }),
  updateModerationReport: (id: string, data: { status: string; adminNote?: string }) =>
    client.put(`/admin/reports/${id}`, data),

  // Contact messages from users / support tickets
  getContactMessages: (params?: Record<string, any>) => client.get('/admin/contact-messages', { params }),
  replyContactMessage: (id: string, data: { reply?: string; status?: string }) =>
    client.put(`/admin/contact-messages/${id}`, data),

  // Telegram dynamic configuration
  getTelegramConfig: () => client.get('/admin/telegram-config'),
  updateTelegramConfig: (data: { channelUrl?: string; supportUrl?: string; groupUrl?: string }) =>
    client.put('/admin/telegram-config', data),


  // Analytics
  getAnalytics: (params?: Record<string, any>) => client.get('/admin/analytics', { params }),
  exportAnalytics: (params?: Record<string, any>) => client.get('/admin/analytics/export', { params, responseType: 'blob' }),

  // Admin wallet / inventory & transfers
  getWallet: () => client.get('/admin/wallet'),
  lookupUser: (query: string) => client.get('/admin/wallet/lookup', { params: { query } }),
  transferCurrency: (data: {
    targetId: string;
    currency: 'diamond' | 'coin';
    amount: number;
    reason?: string;
    idempotencyKey?: string;
  }) => client.post('/admin/wallet/transfer', data),
  deductCurrency: (data: {
    targetId: string;
    currency: 'diamond' | 'coin';
    amount: number;
    reason?: string;
    idempotencyKey?: string;
  }) => client.post('/admin/wallet/deduct', data),
  transferToAgent: (data: { agentId?: string; targetId?: string; currency: 'diamond' | 'coin'; amount: number }) =>
    client.post('/admin/wallet/transfer', data),

  // Game stats
  getTeenPattiStats: () => client.get('/teenpatti/stats'),
  getRouletteStats: () => client.get('/roulette/stats'),
  getAviatorStats: () => client.get('/aviator/stats'),

  // Official notifications (Mic icon broadcast)
  getOfficialNotifications: (params?: Record<string, any>) => client.get('/admin/official-notifications', { params }),
  createOfficialNotification: (data: { title: string; message: string; icon?: string }) =>
    client.post('/admin/official-notifications', data),
  updateOfficialNotification: (id: string, data: any) =>
    client.put(`/admin/official-notifications/${id}`, data),
  deleteOfficialNotification: (id: string) =>
    client.delete(`/admin/official-notifications/${id}`),

  // Account verification (Host/Agency OLAID/NID review)
  getVerifications: (params?: Record<string, any>) => client.get('/verification', { params }),
  approveVerification: (id: string) => client.put(`/verification/${id}/approve`),
  rejectVerification: (id: string, reason?: string) => client.put(`/verification/${id}/reject`, { reason }),

  // Asset password management
  lookupAssetPassword: (params: { uid?: string; contact?: string; query?: string } | string) => {
    const queryParams = typeof params === 'string' ? { query: params } : params;
    return client.get('/admin/asset-password/lookup', { params: queryParams });
  },
  resetUserAssetPassword: (data: { userId: string; newPassword: string }) => client.post('/admin/asset-password/reset', data),
  unlockUserAssetPassword: (data: { userId: string }) => client.post('/admin/asset-password/unlock', data),

  // Alpha & Aurora Host Applications & Weekly Bonuses
  getHostApplications: (params?: Record<string, any>) => client.get('/admin/host-applications', { params }),
  getHostApplicationDetail: (id: string) => client.get(`/admin/host-applications/${id}`),
  reviewHostApplication: (id: string, action: 'approve' | 'reject', reason?: string) =>
    client.post(`/admin/host-applications/${id}/review`, { action, reason }),
  getHostBonuses: (params?: Record<string, any>) => client.get('/admin/host-bonuses', { params }),
  settleHostBonus: (cycleId: string) => client.post(`/admin/host-bonuses/${cycleId}/settle`),

  // Diamond Seller Applications (5M+ Diamonds required)
  getDiamondSellerApplications: (params?: Record<string, any>) =>
    client.get('/admin/diamond-seller/applications', { params }),
  getDiamondSellerApplicationDetail: (id: string) =>
    client.get(`/admin/diamond-seller/applications/${id}`),
  reviewDiamondSellerApplication: (id: string, action: 'approve' | 'reject', reason?: string) =>
    client.post(`/admin/diamond-seller/applications/${id}/review`, { action, reason }),

  // App Releases (APK Update System)
  getAppReleases: (params?: { page?: number; limit?: number }) =>
    client.get('/admin/app-releases', { params }),
  uploadAppRelease: (formData: FormData, onUploadProgress?: (percent: number) => void) =>
    client.post('/admin/app-releases', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (event) => {
        if (onUploadProgress && event.total) {
          onUploadProgress(Math.min(100, Math.round((event.loaded * 100) / event.total)));
        }
      },
    }),
  createExternalAppRelease: (data: {
    versionCode: number;
    versionName: string;
    apkUrl: string;
    sha256?: string;
    fileSize?: number;
    changelog?: string;
    forceUpdate?: boolean;
    minSupportedVersionCode?: number;
    isActive?: boolean;
    sendNotification?: boolean;
  }) => client.post('/admin/app-releases/external', data),
  updateAppRelease: (
    id: string,
    data: {
      apkUrl?: string;
      sha256?: string;
      changelog?: string;
      forceUpdate?: boolean;
      minSupportedVersionCode?: number;
      isActive?: boolean;
    }
  ) => client.patch(`/admin/app-releases/${id}`, data),
  deleteAppRelease: (id: string) => client.delete(`/admin/app-releases/${id}`),
};
