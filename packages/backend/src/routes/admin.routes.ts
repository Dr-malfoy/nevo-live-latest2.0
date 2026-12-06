import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { auditController } from '../controllers/audit.controller';
import { analyticsController } from '../controllers/analytics.controller';
import { reportController } from '../controllers/report.controller';
import { contactController } from '../controllers/contact.controller';
import { walletController } from '../controllers/wallet.controller';
import { rewardController } from '../controllers/reward.controller';
import { officialNotificationController } from '../controllers/officialNotification.controller';
import { hostApplicationController } from '../controllers/hostApplication.controller';
import { diamondSellerController } from '../controllers/diamondSeller.controller';
import { appReleaseController } from '../controllers/appRelease.controller';
import { authenticate } from '../middleware/auth';
import { requireAdmin } from '../middleware/roleGuard';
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

router.get('/dashboard', authenticate, requireAdmin, adminController.getDashboard);
router.get('/users', authenticate, requireAdmin, adminController.getUsers);
router.put('/users/:id/ban', authenticate, requireAdmin, adminController.toggleBanUser);
router.put('/users/:id/seller-type', authenticate, requireAdmin, adminController.setSellerType);

// Host Management & Badge System
router.get('/hosts', authenticate, requireAdmin, adminController.getHosts);
router.put('/hosts/:id/badge', authenticate, requireAdmin, adminController.setHostBadge);
router.post('/hosts/recalculate-badges', authenticate, requireAdmin, adminController.recalculateHostBadges);

// Alpha & Aurora Host Applications
router.get('/host-applications', authenticate, requireAdmin, hostApplicationController.getApplications);
router.get('/host-applications/:id', authenticate, requireAdmin, hostApplicationController.getApplicationDetail);
router.post('/host-applications/:id/review', authenticate, requireAdmin, hostApplicationController.reviewApplication);
router.get('/host-bonuses', authenticate, requireAdmin, hostApplicationController.getAdminHostBonuses);
router.post('/host-bonuses/:id/settle', authenticate, requireAdmin, hostApplicationController.adminForceSettleBonus);

// Diamond Seller Applications
router.get('/diamond-seller/applications', authenticate, requireAdmin, diamondSellerController.getApplications);
router.get('/diamond-seller/applications/:id', authenticate, requireAdmin, diamondSellerController.getApplicationDetail);
router.post('/diamond-seller/applications/:id/review', authenticate, requireAdmin, diamondSellerController.reviewApplication);

router.get('/streams', authenticate, requireAdmin, adminController.getStreams);
router.get('/transactions', authenticate, requireAdmin, adminController.getTransactions);
router.put('/streams/:id/end', authenticate, requireAdmin, adminController.endStream);
router.get('/gifts', authenticate, requireAdmin, adminController.getGifts);
router.post('/gifts', authenticate, requireAdmin, adminController.createGift);
router.put('/gifts/:id', authenticate, requireAdmin, adminController.updateGift);
router.delete('/gifts/:id', authenticate, requireAdmin, adminController.deleteGift);

// Badge Management (Store Badges)
router.get('/badges', authenticate, requireAdmin, adminController.getBadges);
router.post('/badges', authenticate, requireAdmin, adminController.createBadge);
router.put('/badges/:id', authenticate, requireAdmin, adminController.updateBadge);
router.delete('/badges/:id', authenticate, requireAdmin, adminController.deleteBadge);

// Agent & Agency management
router.get('/agents', authenticate, requireAdmin, adminController.getAgents);
router.post('/agents', authenticate, requireAdmin, adminController.createAgent);
router.delete('/agents/:id', authenticate, requireAdmin, adminController.deleteAgent);
router.put('/agencies/:id', authenticate, requireAdmin, adminController.updateAgency);
router.delete('/agencies/:id', authenticate, requireAdmin, adminController.deleteAgency);

// Purchase order management (supervision & direct official orders)
router.get('/orders', authenticate, requireAdmin, adminController.getPurchaseOrders);
router.put('/orders/:id/confirm', authenticate, requireAdmin, adminController.confirmOrder);
router.put('/orders/:id/reject', authenticate, requireAdmin, adminController.rejectOrder);
router.get('/purchase-orders', authenticate, requireAdmin, adminController.getPurchaseOrders);
router.put('/purchase-orders/:id/confirm', authenticate, requireAdmin, adminController.confirmOrder);
router.put('/purchase-orders/:id/reject', authenticate, requireAdmin, adminController.rejectOrder);

// Agent → Admin orders
router.get('/agent-orders', authenticate, requireAdmin, adminController.getAgentPurchaseOrders);
router.put('/agent-orders/:id/confirm', authenticate, requireAdmin, adminController.approveAgentOrder);
router.put('/agent-orders/:id/reject', authenticate, requireAdmin, adminController.rejectAgentOrder);

// Withdrawal request management (admin supervision)
router.get('/withdrawal-requests', authenticate, requireAdmin, adminController.getWithdrawalRequests);

// Audit logs
router.get('/audit-logs', authenticate, requireAdmin, auditController.getLogs);

// Reports (user/agent reported content — moderation)
router.get('/reports', authenticate, requireAdmin, reportController.getAllReports);
router.put('/reports/:id', authenticate, requireAdmin, reportController.updateReportStatus);

// Analytics
router.get('/analytics', authenticate, requireAdmin, analyticsController.getReports);
router.get('/analytics/export', authenticate, requireAdmin, analyticsController.exportCsv);

// Contact messages from users
router.get('/contact-messages', authenticate, requireAdmin, contactController.getAllMessages);
router.put('/contact-messages/:id', authenticate, requireAdmin, contactController.replyToMessage);

// Wallet / inventory & transfers
router.get('/wallet', authenticate, requireAdmin, walletController.getWallet);
router.get('/wallet/lookup', authenticate, requireAdmin, walletController.lookupUser);
router.post('/wallet/transfer', authenticate, requireAdmin, walletController.transfer);
router.post('/wallet/deduct', authenticate, requireAdmin, walletController.deduct);
router.get('/wallet/transactions', authenticate, requireAdmin, adminController.getTransactions);

// Payment config
router.get('/payment-config', authenticate, requireAdmin, adminController.getPaymentConfig);
router.put('/payment-config', authenticate, requireAdmin, adminController.updatePaymentConfig);

// Custom Payment Methods
router.post('/custom-methods', authenticate, requireAdmin, adminController.createCustomMethod);
router.put('/custom-methods/:id', authenticate, requireAdmin, adminController.updateCustomMethod);
router.delete('/custom-methods/:id', authenticate, requireAdmin, adminController.deleteCustomMethod);

// Daily reward config (tiers + gift split)
router.get('/reward-config', authenticate, requireAdmin, rewardController.getConfig);
router.put('/reward-config', authenticate, requireAdmin, rewardController.updateConfig);

// Admin payment info
router.get('/payment-info', authenticate, requireAdmin, adminController.getAdminPaymentInfo);
router.put('/payment-info', authenticate, requireAdmin, adminController.updateAdminPaymentInfo);

// Official notifications (Mic icon broadcast)
router.get('/official-notifications', authenticate, requireAdmin, officialNotificationController.getAll);
router.post('/official-notifications', authenticate, requireAdmin, officialNotificationController.create);
router.put('/official-notifications/:id', authenticate, requireAdmin, officialNotificationController.update);
router.delete('/official-notifications/:id', authenticate, requireAdmin, officialNotificationController.remove);

// Dynamic Telegram links configuration
router.get('/telegram-config', authenticate, requireAdmin, adminController.getTelegramConfig);
router.put('/telegram-config', authenticate, requireAdmin, adminController.updateTelegramConfig);

// Asset password management
router.get('/asset-password/lookup', authenticate, requireAdmin, adminController.lookupAssetPassword);
router.post('/asset-password/reset', authenticate, requireAdmin, adminController.resetUserAssetPassword);
router.post('/asset-password/unlock', authenticate, requireAdmin, adminController.unlockUserAssetPassword);

// App Releases (APK Update System)
router.get('/app-releases', authenticate, requireAdmin, appReleaseController.list);
router.post(
  '/app-releases',
  authenticate,
  requireAdmin,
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
router.post('/app-releases/external', authenticate, requireAdmin, appReleaseController.createFromUrl);
router.patch('/app-releases/:id', authenticate, requireAdmin, appReleaseController.update);
router.delete('/app-releases/:id', authenticate, requireAdmin, appReleaseController.remove);

export default router;

