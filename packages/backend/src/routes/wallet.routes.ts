import { Router } from 'express';
import { walletController } from '../controllers/wallet.controller';
import { authenticate } from '../middleware/auth';
import { paymentService } from '../services/payment.service';
import { extractDeviceContext } from '../services/deviceSecurity.service';
import { sendSuccess, sendError } from '../utils/response';

const router = Router();

router.use(authenticate);

router.post('/transfer-coins', walletController.transferCoins);

router.post('/withdraw', async (req, res, next) => {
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
  } catch (e) {
    next(e);
  }
});

export default router;
