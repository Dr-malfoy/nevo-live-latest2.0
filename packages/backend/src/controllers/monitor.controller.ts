import { Request, Response, NextFunction } from 'express';
import { monitorService } from '../services/monitor.service';

export const monitorController = {
  async getGrantLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
      const { adminId, receiver, action, currency, source, from, to, search } = req.query as any;

      const result = await monitorService.getGrantLogs({
        adminId,
        receiver,
        action,
        currency,
        source,
        from,
        to,
        search,
        page,
        limit,
      });

      res.json({
        success: true,
        data: result.data,
        summary: result.summary,
        admins: result.admins,
        pagination: {
          page,
          limit,
          total: result.total,
          totalPages: Math.max(1, Math.ceil(result.total / limit)),
        },
      });
    } catch (error) {
      next(error);
    }
  },
};
