import { Request, Response, NextFunction } from 'express';
import { walletService } from '../services/wallet.service';
import { sendSuccess } from '../utils/response';

export const walletController = {
  async getWallet(_req: Request, res: Response, next: NextFunction) {
    try {
      const wallet = await walletService.getWallet();
      const history = await walletService.getWalletHistory();
      sendSuccess(res, { wallet, history });
    } catch (error) {
      next(error);
    }
  },

  async lookupUser(req: Request, res: Response, next: NextFunction) {
    try {
      const query = (req.query.query || req.query.identifier || req.params.identifier) as string;
      const user = await walletService.lookupRecipient(query);
      sendSuccess(res, user);
    } catch (error) {
      next(error);
    }
  },

  async transfer(req: Request, res: Response, next: NextFunction) {
    try {
      const { agentId, targetId, identifier, userId, currency, amount, reason, note, idempotencyKey } = req.body;
      const target = targetId || identifier || agentId || userId;
      if (!target || !currency || amount === undefined || amount === null) {
        res.status(400).json({ success: false, error: 'Target User ID/Agent ID, currency, and amount are required' });
        return;
      }
      const adminId = req.user?.userId || '';
      res.locals.auditLogged = true;
      const result = await walletService.transferCurrency(
        adminId,
        String(target),
        currency as 'diamond' | 'coin',
        Number(amount),
        req.ip,
        reason || note ? String(reason || note) : undefined,
        String(req.headers['user-agent'] || '').slice(0, 300),
        idempotencyKey ? String(idempotencyKey) : undefined
      );
      sendSuccess(res, result, 'Transfer completed successfully');
    } catch (error) {
      next(error);
    }
  },

  async deduct(req: Request, res: Response, next: NextFunction) {
    try {
      const { agentId, targetId, identifier, userId, currency, amount, reason, idempotencyKey } = req.body;
      const target = targetId || identifier || agentId || userId;
      if (!target || !currency || amount === undefined || amount === null) {
        res.status(400).json({ success: false, error: 'Target User ID/Agent ID, currency, and amount are required' });
        return;
      }
      const adminId = req.user?.userId || '';
      res.locals.auditLogged = true;
      const result = await walletService.deductCurrency(
        adminId,
        String(target),
        currency as 'diamond' | 'coin',
        Number(amount),
        reason ? String(reason) : undefined,
        req.ip,
        String(req.headers['user-agent'] || '').slice(0, 300),
        idempotencyKey ? String(idempotencyKey) : undefined
      );
      sendSuccess(res, result, 'Deduction completed successfully');
    } catch (error) {
      next(error);
    }
  },

  async transferCoins(req: Request, res: Response, next: NextFunction) {
    try {
      const senderId = req.user?.userId;
      if (!senderId) {
        res.status(401).json({ success: false, error: 'Unauthorized' });
        return;
      }

      const { recipientUid, amount } = req.body;
      if (!recipientUid || amount === undefined || amount === null) {
        res.status(400).json({ success: false, error: 'recipientUid and amount are required' });
        return;
      }

      const deviceId = (req.headers['x-device-id'] as string) || '';
      const deviceName = (req.headers['x-device-name'] as string) || 'Web Browser';
      const result = await walletService.transferCoinsToUid(
        senderId,
        String(recipientUid),
        Number(amount),
        {
          deviceId,
          deviceName,
          ip: req.ip || '',
          location: '',
        }
      );

      sendSuccess(res, result, 'Coins transferred successfully');
    } catch (error) {
      next(error);
    }
  },
};
