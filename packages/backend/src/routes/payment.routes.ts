import { Router } from 'express';
import { paymentService } from '../services/payment.service';
import { paymentBindingService } from '../services/paymentBinding.service';
import { extractDeviceContext } from '../services/deviceSecurity.service';
import { authenticate, optionalAuth } from '../middleware/auth';
import { requireFaceVerified } from '../middleware/roleGuard';
import { sendSuccess, sendPaginated, sendError } from '../utils/response';

const router = Router();

// Public — get enabled payment methods + rate
router.get('/methods', async (_req, res, next) => {
  try {
    const methods = await paymentService.getPaymentMethods();
    sendSuccess(res, methods);
  } catch (e) { next(e); }
});

// Public — get custom payment methods
router.get('/custom-methods', async (_req, res, next) => {
  try {
    const methods = await paymentService.getCustomPaymentMethods();
    sendSuccess(res, methods);
  } catch (e) { next(e); }
});

// Public — get agents with payment info (for recharge)
router.get('/agents', async (_req, res, next) => {
  try {
    const agents = await paymentService.getAgentsForRecharge();
    sendSuccess(res, agents);
  } catch (e) { next(e); }
});

// Public — get admin payment info (for agents to see where to pay)
router.get('/admin-info', async (_req, res, next) => {
  try {
    const info = await paymentService.getAdminPaymentInfo();
    sendSuccess(res, info);
  } catch (e) { next(e); }
});

// Public — get active master payment method templates (synced from /payment-info)
router.get('/templates', async (_req, res, next) => {
  try {
    const templates = await paymentBindingService.getActiveTemplates();
    sendSuccess(res, templates);
  } catch (e) { next(e); }
});

// Authenticated — role-aware payment method bindings (user -> ownerType:'user', agent -> ownerType:'agent')
router.get('/my-bindings', authenticate, async (req, res, next) => {
  try {
    const result = await paymentBindingService.getMyBindings(req.user!.userId);
    sendSuccess(res, result);
  } catch (e) { next(e); }
});

router.post('/my-bindings', authenticate, async (req, res, next) => {
  try {
    const binding = await paymentBindingService.createMyBinding(req.user!.userId, req.body);
    sendSuccess(res, binding, 'Payment method bound successfully', 201);
  } catch (e) { next(e); }
});

router.put('/my-bindings/:id', authenticate, async (req, res, next) => {
  try {
    const binding = await paymentBindingService.updateMyBinding(req.user!.userId, req.params.id, req.body);
    sendSuccess(res, binding, 'Bound payment method updated');
  } catch (e) { next(e); }
});

router.delete('/my-bindings/:id', authenticate, async (req, res, next) => {
  try {
    const result = await paymentBindingService.deleteMyBinding(req.user!.userId, req.params.id);
    sendSuccess(res, result, 'Bound payment method unlinked');
  } catch (e) { next(e); }
});

// Public — get active bound payment methods for Official or a specific Agent (with Global Master Cascade)
router.get('/bound-methods', async (req, res, next) => {
  try {
    const ownerType = req.query.ownerType === 'agent' ? 'agent' : 'official';
    const ownerId = req.query.ownerId as string | undefined;
    const methods = await paymentBindingService.getActiveBoundMethodsForOwner(ownerType, ownerId);
    sendSuccess(res, methods);
  } catch (e) { next(e); }
});

// User — create a purchase order (buy diamonds/coins through an agent)
router.post('/orders', authenticate, requireFaceVerified, async (req, res, next) => {
  try {
    const { paymentMethod, boundMethodId, amountBdt, amountUsd, amount, currencyMode, screenshot, transactionId, currency, agentId, accountNumber, isOfficial } = req.body;
    if ((!paymentMethod && !boundMethodId) || (!amountBdt && !amountUsd && !amount) || !screenshot || !transactionId) {
      sendError(res, 'Missing required fields: paymentMethod, amount, screenshot, transactionId', 400);
      return;
    }
    const order = await paymentService.createOrder(req.user!.userId, {
      paymentMethod, boundMethodId, amountBdt, amountUsd, amount, currencyMode, screenshot, transactionId,
      currency: currency || 'diamond', agentId, accountNumber, isOfficial,
    });
    sendSuccess(res, order, 'Order created', 201);
  } catch (e) { next(e); }
});

// User — get own purchase orders
router.get('/orders', authenticate, async (req, res, next) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { data, total } = await paymentService.getUserOrders(req.user!.userId, page, limit);
    sendPaginated(res, data, total, page, limit);
  } catch (e) { next(e); }
});

// User — get/set own payment info (Bybit + Binance QR + address)
router.get('/user-info', authenticate, async (req, res, next) => {
  try {
    const info = await paymentService.getUserPaymentInfo(req.user!.userId);
    sendSuccess(res, info);
  } catch (e) { next(e); }
});

router.put('/user-info', authenticate, async (req, res, next) => {
  try {
    const { bybit, binance } = req.body;
    const info = await paymentService.updateUserPaymentInfo(req.user!.userId, { bybit, binance });
    sendSuccess(res, info, 'Payment info updated');
  } catch (e) { next(e); }
});

// User — create withdrawal request (through linked agent)
router.post('/withdraw', authenticate, async (req, res, next) => {
  try {
    const { currency, amount, method, accountNumber, assetPassword } = req.body;
    if (!currency || !amount || !method || !accountNumber) {
      sendError(res, 'Missing required fields: currency, amount, method, accountNumber', 400);
      return;
    }
    const deviceCtx = extractDeviceContext(req);
    const request = await paymentService.createWithdrawalRequest(
      req.user!.userId,
      { currency, amount, method, accountNumber, assetPassword },
      deviceCtx
    );
    sendSuccess(res, request, 'Withdrawal request created', 201);
  } catch (e) { next(e); }
});

// User — get own withdrawal requests
router.get('/withdrawals', authenticate, async (req, res, next) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const { data, total } = await paymentService.getWithdrawalsForUser(req.user!.userId, page, limit);
    sendPaginated(res, data, total, page, limit);
  } catch (e) { next(e); }
});

// Crypto options (#20)
router.get('/crypto-options', async (_req, res, next) => {
  try {
    const options = await paymentService.getCryptoOptions();
    sendSuccess(res, options);
  } catch (e) { next(e); }
});

// Recent recharges ticker (#20)
router.get('/recent-recharges', async (_req, res, next) => {
  try {
    const ticker = await paymentService.getRecentRecharges();
    sendSuccess(res, ticker);
  } catch (e) { next(e); }
});

// Withdraw methods catalogue & bound states (#23)
router.get('/withdraw-methods', optionalAuth, async (req, res, next) => {
  try {
    const country = req.query.country as string;
    const methods = await paymentService.getWithdrawMethods(req.user?.userId, country);
    sendSuccess(res, methods);
  } catch (e) { next(e); }
});

// Bind withdrawal method (#23)
router.post('/withdraw-methods/:key/bind', authenticate, async (req, res, next) => {
  try {
    const key = req.params.key;
    const method = await paymentService.bindWithdrawMethod(req.user!.userId, key, req.body);
    sendSuccess(res, method, 'Payment method bound successfully');
  } catch (e) { next(e); }
});

// Set preferred withdrawal method (#23)
router.post('/withdraw-methods/:key/preferred', authenticate, async (req, res, next) => {
  try {
    const key = req.params.key;
    const result = await paymentService.setPreferredWithdrawMethod(req.user!.userId, key);
    sendSuccess(res, result, 'Preferred method updated');
  } catch (e) { next(e); }
});

export default router;
