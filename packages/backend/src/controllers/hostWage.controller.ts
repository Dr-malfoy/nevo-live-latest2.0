import { Request, Response, NextFunction } from 'express';
import { hostWageService } from '../services/hostWage.service';
import { sendSuccess } from '../utils/response';

export const hostWageController = {
  async getStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const status = await hostWageService.getStatus(req.user!.userId);
      sendSuccess(res, status);
    } catch (error) {
      next(error);
    }
  },

  async claimHour(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await hostWageService.claimHour(req.user!.userId);
      sendSuccess(res, result, 'Hourly wage reward claimed');
    } catch (error) {
      next(error);
    }
  },
};
