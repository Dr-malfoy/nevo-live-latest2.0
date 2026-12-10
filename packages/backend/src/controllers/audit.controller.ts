import { Request, Response, NextFunction } from 'express';
import { auditService } from '../services/audit.service';
import { sendPaginated, sendSuccess } from '../utils/response';

export const auditController = {
  async getLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
      const { actorId, module, targetType, action, from, to, search } = req.query as any;
      const { data, total } = await auditService.getAuditLogs({
        actorId,
        module,
        targetType,
        action,
        from,
        to,
        search,
        page,
        limit,
      });
      sendPaginated(res, data, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  async getMembers(_req: Request, res: Response, next: NextFunction) {
    try {
      const members = await auditService.getAuditMembers();
      sendSuccess(res, members);
    } catch (error) {
      next(error);
    }
  },
};
