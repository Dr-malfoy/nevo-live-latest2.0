import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { giftAdminController } from '../controllers/giftAdmin.controller';
import { auditController } from '../controllers/audit.controller';
import { analyticsController } from '../controllers/analytics.controller';
import { reportController } from '../controllers/report.controller';
import { contactController } from '../controllers/contact.controller';
import { walletController } from '../controllers/wallet.controller';
import { rewardController } from '../controllers/reward.controller';
import { officialNotificationController } from '../controllers/officialNotification.controller';
import { paymentBindingService } from '../services/paymentBinding.service';
import { sendSuccess } from '../utils/response';
import { hostApplicationController } from '../controllers/hostApplication.controller';
import { diamondSellerController } from '../controllers/diamondSeller.controller';
import { appReleaseController } from '../controllers/appRelease.controller';
import { adminSettingsController } from '../controllers/adminSettings.controller';
import { monitorController } from '../controllers/monitor.controller';
import { authenticate } from '../middleware/auth';
import {
  requireActiveAdmin,
  requirePermission,
  requireSuperAdmin,
} from '../middleware/adminRbac';
import { adminAuditMiddleware } from '../middleware/adminAudit';
import { adminSensitiveRateLimiter } from '../middleware/rateLimiter';
import multer from 'multer';
import os from 'os';
import path from 'path';
import { env } from '../config/env';

const apkUploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, os.tmpdir()),
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `apk-upload-${uniqueSuffix}${path.extname(file.originalname || '.apk').toLowerCase()}`);
  },
});

const apkUpload = multer({
  storage: apkUploadStorage,
  limits: {
    fileSize: env.apkStorage.maxSizeMb * 1024 * 1024,
  },
});

const router = Router();

// Central automatic audit logging for all mutating admin endpoints
router.use(adminAuditMiddleware);

// Logged-in admin profile & live effective permissions (any active admin/employee)
router.get('/me', authenticate, requireActiveAdmin, adminSettingsController.getMe);

// ── Admin Settings: Role & Access Management (Super Admin ONLY) ──────
router.get('/settings/permissions', authenticate, requireSuperAdmin, adminSettingsController.getPermissions);
router.get('/settings/employees', authenticate, requireSuperAdmin, adminSettingsController.listEmployees);
router.post('/settings/employees', authenticate, requireSuperAdmin, adminSettingsController.createEmployee);
router.put('/settings/employees/:id', authenticate, requireSuperAdmin, adminSettingsController.updateEmployee);
router.post('/settings/employees/:id/reset-password', authenticate, requireSuperAdmin, adminSettingsController.resetEmployeePassword);
router.put('/settings/employees/:id/status', authenticate, requireSuperAdmin, adminSettingsController.setEmployeeStatus);
router.delete('/settings/employees/:id', authenticate, requireSuperAdmin, adminSettingsController.deleteEmployee);

router.get('/settings/roles', authenticate, requireSuperAdmin, adminSettingsController.listRoles);
router.post('/settings/roles', authenticate, requireSuperAdmin, adminSettingsController.createRole);
router.put('/settings/roles/:id', authenticate, requireSuperAdmin, adminSettingsController.updateRole);
router.delete('/settings/roles/:id', authenticate, requireSuperAdmin, adminSettingsController.deleteRole);

// ── Monitor (Append-only Diamond/Coin Grant History) ─────────────────
router.get('/monitor/grants', authenticate, requirePermission('monitor'), monitorController.getGrantLogs);

// ── Dashboard ────────────────────────────────────────────────────────
router.get('/dashboard', authenticate, requirePermission('dashboard'), adminController.getDashboard);

// ── Users ────────────────────────────────────────────────────────────
router.get('/users', authenticate, requirePermission(['users', 'users.view', 'wallet_manager', 'user_badges']), adminController.getUsers);
router.get('/users/:id', authenticate, requirePermission(['users', 'users.view']), adminController.getUserDetails);
router.patch('/users/:id', authenticate, requirePermission('users.edit'), adminController.updateUserProfile);
router.post('/users/:id/ban', authenticate, requirePermission('users.ban'), adminController.banUser);
router.post('/users/:id/unban', authenticate, requirePermission('users.ban'), adminController.unbanUser);
router.put('/users/:id/ban', authenticate, requirePermission('users.ban'), adminController.toggleBanUser);
router.get('/users/:id/delete-check', authenticate, requirePermission('users.delete'), adminController.getUserDeleteCheck);
router.delete('/users/:id', authenticate, requirePermission('users.delete'), adminController.deleteUser);
router.get('/users/:id/auth-info', authenticate, requirePermission('users.resetPassword'), adminController.getUserAuthInfo);
router.post('/users/:id/reveal-contact', authenticate, requirePermission('users.resetPassword'), adminSensitiveRateLimiter('reveal-contact', 20, 15 * 60 * 1000), adminController.revealUserContact);
router.post('/users/:id/reset-password', authenticate, requirePermission('users.resetPassword'), adminSensitiveRateLimiter('reset-password', 10, 15 * 60 * 1000), adminController.resetUserPassword);
router.post('/users/:id/send-reset-link', authenticate, requirePermission('users.resetPassword'), adminSensitiveRateLimiter('send-reset-link', 10, 15 * 60 * 1000), adminController.generateUserResetLink);
router.put('/users/:id/seller-type', authenticate, requirePermission(['users', 'user_badges']), adminController.setSellerType);

// ── User Badge Management (Assign & Real Removal) ────────────────────
router.get('/user-badges', authenticate, requirePermission('user_badges'), adminController.getUserBadges);
router.put('/user-badges/:id/assign', authenticate, requirePermission('user_badges'), adminController.assignUserBadge);
router.put('/user-badges/:id/remove', authenticate, requirePermission('user_badges'), adminController.removeUserBadge);

// ── Host Management & Badge System ───────────────────────────────────
router.get('/hosts', authenticate, requirePermission('hosts'), adminController.getHosts);
router.put('/hosts/:id/badge', authenticate, requirePermission('hosts'), adminController.setHostBadge);
router.post('/hosts/recalculate-badges', authenticate, requirePermission('hosts'), adminController.recalculateHostBadges);

// ── Alpha & Aurora Host Applications ─────────────────────────────────
router.get('/host-applications', authenticate, requirePermission('host_applications'), hostApplicationController.getApplications);
router.get('/host-applications/:id', authenticate, requirePermission('host_applications'), hostApplicationController.getApplicationDetail);
router.post('/host-applications/:id/review', authenticate, requirePermission('host_applications'), hostApplicationController.reviewApplication);
router.get('/host-bonuses', authenticate, requirePermission('host_applications'), hostApplicationController.getAdminHostBonuses);
router.post('/host-bonuses/:id/settle', authenticate, requirePermission('host_applications'), hostApplicationController.adminForceSettleBonus);

// ── Diamond Seller Applications ──────────────────────────────────────
router.get('/diamond-seller/applications', authenticate, requirePermission('diamond_sellers'), diamondSellerController.getApplications);
router.get('/diamond-seller/applications/:id', authenticate, requirePermission('diamond_sellers'), diamondSellerController.getApplicationDetail);
router.post('/diamond-seller/applications/:id/review', authenticate, requirePermission('diamond_sellers'), diamondSellerController.reviewApplication);

// ── Live Streams ─────────────────────────────────────────────────────
router.get('/streams', authenticate, requirePermission('streams'), adminController.getStreams);
router.put('/streams/:id/end', authenticate, requirePermission('streams'), adminController.endStream);

// ── Transactions / Purchase Ledger ───────────────────────────────────
router.get('/transactions', authenticate, requirePermission(['transactions', 'wallet']), adminController.getTransactions);

// ── Gifts & Categories & Economy ─────────────────────────────────────
router.get('/gift-categories', authenticate, requirePermission(['giftCategories.manage', 'gifts']), giftAdminController.getCategories);
router.post('/gift-categories', authenticate, requirePermission(['giftCategories.manage', 'gifts']), giftAdminController.createCategory);
router.put('/gift-categories/:id', authenticate, requirePermission(['giftCategories.manage', 'gifts']), giftAdminController.updateCategory);
router.patch('/gift-categories/reorder', authenticate, requirePermission(['giftCategories.manage', 'gifts']), giftAdminController.reorderCategories);
router.patch('/gift-categories/:id/toggle', authenticate, requirePermission(['giftCategories.manage', 'gifts']), giftAdminController.toggleCategory);

router.get('/gifts', authenticate, requirePermission(['gifts.manage', 'gifts']), giftAdminController.getGifts);
router.post('/gifts', authenticate, requirePermission(['gifts.manage', 'gifts']), giftAdminController.createGift);
router.put('/gifts/:id', authenticate, requirePermission(['gifts.manage', 'gifts']), giftAdminController.updateGift);
router.delete('/gifts/:id', authenticate, requirePermission(['gifts.manage', 'gifts']), giftAdminController.softDeleteGift);

router.get('/economy/config', authenticate, requirePermission(['gifts.manage', 'luckyConfig.manage', 'gifts']), giftAdminController.getEconomyConfig);
router.put('/economy/config', authenticate, requirePermission(['gifts.manage', 'luckyConfig.manage', 'gifts']), giftAdminController.updateEconomyConfig);

// ── Lucky Gift Engine Config & RTP Reporting ─────────────────────────
router.get('/lucky/config', authenticate, requirePermission(['luckyConfig.manage', 'gifts']), giftAdminController.getLuckyConfig);
router.put('/lucky/config', authenticate, requirePermission(['luckyConfig.manage', 'gifts']), giftAdminController.updateLuckyConfig);
router.post('/lucky/kill-switch', authenticate, requirePermission(['luckyConfig.manage', 'gifts']), giftAdminController.toggleLuckyKillSwitch);
router.put('/lucky/gifts/:giftId', authenticate, requirePermission(['luckyConfig.manage', 'gifts']), giftAdminController.upsertGiftLuckyConfig);
router.post('/lucky/simulate', authenticate, requirePermission(['luckyConfig.manage', 'gifts']), giftAdminController.simulateLuckyRtp);
router.get('/lucky/report', authenticate, requirePermission(['luckyConfig.manage', 'gifts']), giftAdminController.getLuckyReport);

// ── Badge Management (Store Badges) ──────────────────────────────────
router.get('/badges', authenticate, requirePermission('badges'), adminController.getBadges);
router.post('/badges', authenticate, requirePermission('badges'), adminController.createBadge);
router.put('/badges/:id', authenticate, requirePermission('badges'), adminController.updateBadge);
router.delete('/badges/:id', authenticate, requirePermission('badges'), adminController.deleteBadge);

// ── Agent & Agency Management ────────────────────────────────────────
router.get('/agents', authenticate, requirePermission(['agents', 'wallet']), adminController.getAgents);
router.post('/agents', authenticate, requirePermission('agents'), adminController.createAgent);
router.delete('/agents/:id', authenticate, requirePermission('agents'), adminController.deleteAgent);
router.put('/agencies/:id', authenticate, requirePermission('agents'), adminController.updateAgency);
router.delete('/agencies/:id', authenticate, requirePermission('agents'), adminController.deleteAgency);

// ── Purchase Order Management ────────────────────────────────────────
router.get('/orders', authenticate, requirePermission(['orders', 'transactions', 'wallet']), adminController.getPurchaseOrders);
router.put('/orders/:id/confirm', authenticate, requirePermission(['orders', 'transactions']), adminController.confirmOrder);
router.put('/orders/:id/reject', authenticate, requirePermission(['orders', 'transactions']), adminController.rejectOrder);
router.get('/purchase-orders', authenticate, requirePermission(['orders', 'transactions', 'wallet']), adminController.getPurchaseOrders);
router.put('/purchase-orders/:id/confirm', authenticate, requirePermission(['orders', 'transactions']), adminController.confirmOrder);
router.put('/purchase-orders/:id/reject', authenticate, requirePermission(['orders', 'transactions']), adminController.rejectOrder);

// ── Agent → Admin Orders ─────────────────────────────────────────────
router.get('/agent-orders', authenticate, requirePermission(['agent_orders', 'transactions']), adminController.getAgentPurchaseOrders);
router.put('/agent-orders/:id/confirm', authenticate, requirePermission(['agent_orders', 'transactions']), adminController.approveAgentOrder);
router.put('/agent-orders/:id/reject', authenticate, requirePermission(['agent_orders', 'transactions']), adminController.rejectAgentOrder);

// ── Withdrawal Request Management ────────────────────────────────────
router.get('/withdrawal-requests', authenticate, requirePermission(['withdrawals', 'wallet']), adminController.getWithdrawalRequests);

// ── Audit Logs (Append-only, Read-only) ──────────────────────────────
router.get('/audit-logs', authenticate, requirePermission('audit_logs'), auditController.getLogs);
router.get('/audit-logs/members', authenticate, requirePermission('audit_logs'), auditController.getMembers);

// ── Moderation Reports (Complaints) ──────────────────────────────────
router.get('/reports', authenticate, requirePermission('complaints'), reportController.getAllReports);
router.put('/reports/:id', authenticate, requirePermission('complaints'), reportController.updateReportStatus);

// ── Analytics ────────────────────────────────────────────────────────
router.get('/analytics', authenticate, requirePermission('analytics'), analyticsController.getReports);
router.get('/analytics/export', authenticate, requirePermission('analytics'), analyticsController.exportCsv);

// ── Contact Messages / Support Tickets ───────────────────────────────
router.get('/contact-messages', authenticate, requirePermission('support_tickets'), contactController.getAllMessages);
router.put('/contact-messages/:id', authenticate, requirePermission(['support_tickets', 'dashboard']), contactController.replyToMessage);

// ── Wallet / Inventory & Transfers ───────────────────────────────────
router.get('/wallet', authenticate, requirePermission('wallet'), walletController.getWallet);
router.get('/wallet/lookup', authenticate, requirePermission(['wallet', 'wallet_manager', 'users']), walletController.lookupUser);
router.post('/wallet/transfer', authenticate, requirePermission(['wallet', 'wallet_manager']), walletController.transfer);
router.post('/wallet/deduct', authenticate, requirePermission(['wallet_deduct', 'wallet']), walletController.deduct);
router.get('/wallet/transactions', authenticate, requirePermission('wallet'), adminController.getTransactions);

// ── Payment Config & Custom Methods ──────────────────────────────────
router.get('/payment-config', authenticate, requirePermission('payment_config'), adminController.getPaymentConfig);
router.put('/payment-config', authenticate, requirePermission('payment_config'), adminController.updatePaymentConfig);
router.post('/custom-methods', authenticate, requirePermission('payment_config'), adminController.createCustomMethod);
router.put('/custom-methods/:id', authenticate, requirePermission('payment_config'), adminController.updateCustomMethod);
router.delete('/custom-methods/:id', authenticate, requirePermission('payment_config'), adminController.deleteCustomMethod);

// ── Daily Reward Config ──────────────────────────────────────────────
router.get('/reward-config', authenticate, requirePermission('rewards'), rewardController.getConfig);
router.put('/reward-config', authenticate, requirePermission('rewards'), rewardController.updateConfig);

// ── Admin Payment Info ───────────────────────────────────────────────
router.get('/payment-info', authenticate, requirePermission('payment_info'), adminController.getAdminPaymentInfo);
router.put('/payment-info', authenticate, requirePermission('payment_info'), adminController.updateAdminPaymentInfo);

// ── Master Payment Method Templates & Official Bindings ──────────────
router.get('/payment-templates', authenticate, requirePermission('payment_config'), async (_req, res, next) => {
  try {
    const data = await paymentBindingService.getAllTemplates();
    sendSuccess(res, data);
  } catch (e) { next(e); }
});
router.post('/payment-templates', authenticate, requirePermission('payment_config'), async (req, res, next) => {
  try {
    const data = await paymentBindingService.createTemplate(req.body);
    sendSuccess(res, data, 'Payment method template created', 201);
  } catch (e) { next(e); }
});
router.put('/payment-templates/:id', authenticate, requirePermission('payment_config'), async (req, res, next) => {
  try {
    const data = await paymentBindingService.updateTemplate(req.params.id, req.body);
    sendSuccess(res, data, 'Payment method template updated');
  } catch (e) { next(e); }
});
router.delete('/payment-templates/:id', authenticate, requirePermission('payment_config'), async (req, res, next) => {
  try {
    const data = await paymentBindingService.deleteTemplate(req.params.id);
    sendSuccess(res, data, 'Payment method template deleted');
  } catch (e) { next(e); }
});

router.get('/official-payment-bindings', authenticate, requirePermission('payment_info'), async (_req, res, next) => {
  try {
    const data = await paymentBindingService.getOfficialBindings();
    sendSuccess(res, data);
  } catch (e) { next(e); }
});
router.post('/official-payment-bindings', authenticate, requirePermission('payment_info'), async (req, res, next) => {
  try {
    const data = await paymentBindingService.createOfficialBinding(req.body);
    sendSuccess(res, data, 'Official payment method bound', 201);
  } catch (e) { next(e); }
});
router.put('/official-payment-bindings/:id', authenticate, requirePermission('payment_info'), async (req, res, next) => {
  try {
    const data = await paymentBindingService.updateOfficialBinding(req.params.id, req.body);
    sendSuccess(res, data, 'Official payment method updated');
  } catch (e) { next(e); }
});
router.delete('/official-payment-bindings/:id', authenticate, requirePermission('payment_info'), async (req, res, next) => {
  try {
    const data = await paymentBindingService.deleteOfficialBinding(req.params.id);
    sendSuccess(res, data, 'Official payment method unbound');
  } catch (e) { next(e); }
});

// ── Official Notifications (Broadcasts) ──────────────────────────────
router.get('/official-notifications', authenticate, requirePermission('official_notifications'), officialNotificationController.getAll);
router.post('/official-notifications', authenticate, requirePermission('official_notifications'), officialNotificationController.create);
router.put('/official-notifications/:id', authenticate, requirePermission('official_notifications'), officialNotificationController.update);
router.delete('/official-notifications/:id', authenticate, requirePermission('official_notifications'), officialNotificationController.remove);

// ── Dynamic Telegram Links Configuration ─────────────────────────────
router.get('/telegram-config', authenticate, requirePermission('support_tickets'), adminController.getTelegramConfig);
router.put('/telegram-config', authenticate, requirePermission('support_tickets'), adminController.updateTelegramConfig);

// ── Asset Password Management ────────────────────────────────────────
router.get('/asset-password/lookup', authenticate, requirePermission('asset_passwords'), adminController.lookupAssetPassword);
router.post('/asset-password/reset', authenticate, requirePermission('asset_passwords'), adminController.resetUserAssetPassword);
router.post('/asset-password/unlock', authenticate, requirePermission('asset_passwords'), adminController.unlockUserAssetPassword);

// ── App Releases (APK Update System) ─────────────────────────────────
router.get('/app-releases', authenticate, requirePermission('app_releases'), appReleaseController.list);
router.post(
  '/app-releases',
  authenticate,
  requirePermission('app_releases'),
  (req, res, next) => {
    apkUpload.single('apk')(req, res, (err: any) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            success: false,
            error: `APK file exceeds ${env.apkStorage.maxSizeMb}MB limit`,
          });
        }
        return res.status(400).json({
          success: false,
          error: err.message || 'APK upload failed',
        });
      }
      next();
    });
  },
  appReleaseController.create
);
router.post('/app-releases/external', authenticate, requirePermission('app_releases'), appReleaseController.createFromUrl);
router.patch('/app-releases/:id', authenticate, requirePermission('app_releases'), appReleaseController.update);
router.delete('/app-releases/:id', authenticate, requirePermission('app_releases'), appReleaseController.remove);

export default router;
