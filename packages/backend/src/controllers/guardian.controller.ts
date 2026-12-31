import { Request, Response, NextFunction } from 'express';
import { guardianService } from '../services/guardian.service';
import { sendSuccess } from '../utils/response';

export const guardianController = {
  async getConfig(_req: Request, res: Response, next: NextFunction) {
    try {
      const config = await guardianService.getConfig();
      sendSuccess(res, config);
    } catch (error) {
      next(error);
    }
  },

  async getUserGuardians(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await guardianService.getUserGuardians(req.params.targetUserId);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  },

  async getMyGuarding(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await guardianService.getMyGuarding(req.user!.userId);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  },

  async getGuardMe(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await guardianService.getGuardMe(req.user!.userId);
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  },

  async getPickerUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const q = (req.query.q as string) || '';
      const users = await guardianService.getPickerUsers(req.user!.userId, q);
      sendSuccess(res, users);
    } catch (error) {
      next(error);
    }
  },

  async activate(req: Request, res: Response, next: NextFunction) {
    try {
      const { targetUserId, tier, durationMonths, idempotencyKey } = req.body || {};
      const result = await guardianService.activateGuardian({
        guardianUserId: req.user!.userId,
        targetUserId,
        tier,
        durationMonths,
        idempotencyKey,
      });
      sendSuccess(res, result, 'Guardian activated successfully');
    } catch (error) {
      next(error);
    }
  },
};
