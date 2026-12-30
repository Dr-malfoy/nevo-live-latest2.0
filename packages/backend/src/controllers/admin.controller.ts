import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { User, LiveStream, Transaction, Gift, Agency, PlatformWallet, WithdrawalRequest, AgentPurchaseOrder, AppConfig, StoreItem, ContactMessage, PurchaseOrder, AgencyJoinRequest, AgencyLeaveRequest, AgencyInvitation } from '../models';
import { getFormattedTxId } from '../models/Transaction';

import { paymentService } from '../services/payment.service';
import { agencyService } from '../services/agency.service';
import { hostBadgeService } from '../services/hostBadge.service';
import { adminBadgeService } from '../services/adminBadge.service';
import { adminUserService } from '../services/adminUser.service';
import { securityService } from '../services/security.service';
import { hashPassword } from '../utils/hash';
import { sendSuccess, sendPaginated } from '../utils/response';
import { AGENCY_TIERS, resolveAgencyTier, AgencyTier } from '../utils/agencyTiers';

export const adminController = {
  async getDashboard(_req: Request, res: Response, next: NextFunction) {
    try {
      const [
        userCount,
        liveStreams,
        pendingTransactions,
        agentCount,
        hostCount,
        wallet,
        pendingWithdrawals,
        pendingAgentOrders,
        pendingOrders,
        pendingOfficialOrders,
        pendingTickets,
        recentTickets,
      ] = await Promise.all([
        User.countDocuments(),
        LiveStream.countDocuments({ status: 'live' }),
        Transaction.countDocuments({ status: 'pending' }),
        User.countDocuments({ role: 'agent' }),
        User.countDocuments({ role: 'host' }),
        PlatformWallet.getWallet(),
        WithdrawalRequest.countDocuments({ status: 'pending' }),
        AgentPurchaseOrder.countDocuments({ status: 'pending' }),
        PurchaseOrder.countDocuments({ status: 'pending' }),
        PurchaseOrder.countDocuments({ status: 'pending', isOfficial: true }),
        ContactMessage.countDocuments({ status: { $in: ['pending', 'in_progress'] } }),
        ContactMessage.find()
          .populate('userId', 'uid nickname avatar phone')
          .sort({ createdAt: -1 })
          .limit(8)
          .lean(),
      ]);

      sendSuccess(res, {
        totalUsers: userCount,
        totalAgents: agentCount,
        totalHosts: hostCount,
        activeStreams: liveStreams,
        pendingTransactions,
        pendingWithdrawals,
        pendingAgentOrders,
        pendingOrders,
        pendingOfficialOrders,
        pendingTickets,
        recentTickets,
        diamondInventory: wallet?.diamonds || 0,
        coinInventory: wallet?.coins || 0,
      });
    } catch (error) {
      next(error);
    }
  },

  async getUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
      const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'active';

      const filter: any = {};
      if (rawStatus === 'deleted') {
        filter.isDeleted = true;
      } else if (rawStatus === 'banned') {
        filter.isBanned = true;
        filter.isDeleted = { $ne: true };
      } else if (rawStatus === 'all') {
        // include active, banned, and soft-deleted
      } else {
        // default ('active' or omitted): hide soft-deleted users
        filter.isDeleted = { $ne: true };
      }

      if (rawSearch) {
        const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = { $regex: escaped, $options: 'i' };
        const orClauses: any[] = [
          { nickname: regex },
          { fullName: regex },
          { username: regex },
          { uid: regex },
          { email: regex },
          { phone: regex },
        ];
        if (mongoose.isValidObjectId(rawSearch)) {
          orClauses.push({ _id: new mongoose.Types.ObjectId(rawSearch) });
        }
        filter.$or = orClauses;
      }

      const total = await User.countDocuments(filter);
      const users = await User.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-password')
        .lean();

      sendPaginated(res, users, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  async getUserDetails(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await adminUserService.getUserDetails(req.params.id);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async updateUserProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const updated = await adminUserService.updateUserProfile(actor, req.params.id, req.body || {}, meta);
      sendSuccess(res, updated, 'User profile updated successfully');
    } catch (error) {
      next(error);
    }
  },

  async banUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const io = req.app.get('io');
      const result = await adminUserService.banUser(actor, req.params.id, req.body?.reason, meta, io);
      sendSuccess(res, result, 'User banned successfully');
    } catch (error) {
      next(error);
    }
  },

  async unbanUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const result = await adminUserService.unbanUser(actor, req.params.id, req.body?.reason, meta);
      sendSuccess(res, result, 'User unbanned successfully');
    } catch (error) {
      next(error);
    }
  },

  async toggleBanUser(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await User.findById(req.params.id).select('isBanned');
      if (!user) {
        res.status(404).json({ success: false, error: 'User not found' });
        return;
      }
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      if (user.isBanned) {
        const result = await adminUserService.unbanUser(actor, req.params.id, req.body?.reason, meta);
        sendSuccess(res, { isBanned: result.isBanned }, 'User unbanned');
      } else {
        const io = req.app.get('io');
        const reason = String(req.body?.reason || '').trim();
        const result = await adminUserService.banUser(actor, req.params.id, reason, meta, io);
        sendSuccess(res, { isBanned: result.isBanned }, 'User banned');
      }
    } catch (error) {
      next(error);
    }
  },

  async getUserDeleteCheck(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await adminUserService.getDeleteCheck(req.params.id);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async deleteUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const io = req.app.get('io');
      const result = await adminUserService.softDeleteUser(
        actor,
        req.params.id,
        {
          confirmText: req.body?.confirmText,
          reason: req.body?.reason,
          forceConfirm: Boolean(req.body?.forceConfirm),
        },
        meta,
        io
      );
      sendSuccess(res, result, 'User deleted successfully');
    } catch (error) {
      next(error);
    }
  },

  async getUserAuthInfo(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await adminUserService.getAuthInfo(req.params.id);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async revealUserContact(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const result = await adminUserService.revealContact(actor, req.params.id, meta);
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async resetUserPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const io = req.app.get('io');
      const result = await adminUserService.resetPassword(
        actor,
        req.params.id,
        req.body?.newPassword,
        meta,
        io
      );
      sendSuccess(res, result, 'Password reset successfully and active sessions revoked');
    } catch (error) {
      next(error);
    }
  },

  async generateUserResetLink(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
        isSuperAdmin: req.adminContext?.isSuperAdmin,
      };
      const meta = {
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
        method: req.method,
        path: req.originalUrl || req.url,
      };
      res.locals.auditLogged = true;
      const result = await adminUserService.generateResetLink(actor, req.params.id, meta);
      sendSuccess(res, result, 'Password reset link generated');
    } catch (error) {
      next(error);
    }
  },

  /** Admin-only seller badge control — uses real badge assignment/removal across all fields & apps. */
  async setSellerType(req: Request, res: Response, next: NextFunction) {
    try {
      const { sellerType, reason } = req.body;
      if (!['none', 'official', 'paylor', 'diamond_seller'].includes(sellerType)) {
        res.status(400).json({ success: false, error: 'Invalid seller type' });
        return;
      }
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
      };
      const meta = { ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) };
      res.locals.auditLogged = true;
      if (sellerType === 'none') {
        const result = await adminBadgeService.removeBadge(
          actor,
          req.params.id,
          { category: 'seller', reason: reason || 'Removed seller badge from Users page' },
          meta
        );
        sendSuccess(res, { sellerType: result.user.sellerType, role: result.user.role }, 'Seller badge removed');
      } else {
        const result = await adminBadgeService.assignBadge(
          actor,
          req.params.id,
          { category: 'seller', value: sellerType, reason: reason || `Assigned ${sellerType} seller badge` },
          meta
        );
        sendSuccess(res, { sellerType: result.user.sellerType, role: result.user.role }, 'Seller type updated');
      }
    } catch (error) {
      next(error);
    }
  },

  async getUserBadges(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const badgeFilter = typeof req.query.badgeFilter === 'string' ? req.query.badgeFilter : 'all';
      const result = await adminBadgeService.listUsersWithBadges({ page, limit, search, badgeFilter });
      sendPaginated(res, result.data, result.total, result.page, result.limit);
    } catch (error) {
      next(error);
    }
  },

  async assignUserBadge(req: Request, res: Response, next: NextFunction) {
    try {
      const { category, value, reason } = req.body;
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
      };
      res.locals.auditLogged = true;
      const result = await adminBadgeService.assignBadge(
        actor,
        req.params.id,
        { category, value, reason },
        { ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) }
      );
      sendSuccess(res, result, 'Badge assigned successfully');
    } catch (error) {
      next(error);
    }
  },

  async removeUserBadge(req: Request, res: Response, next: NextFunction) {
    try {
      const { category, reason, endActiveStream } = req.body;
      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
      };
      res.locals.auditLogged = true;
      const result = await adminBadgeService.removeBadge(
        actor,
        req.params.id,
        { category, reason, endActiveStream: Boolean(endActiveStream) },
        { ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) }
      );
      sendSuccess(res, result, 'Badge removed successfully');
    } catch (error) {
      next(error);
    }
  },

  async getStreams(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;

      const total = await LiveStream.countDocuments();
      const streams = await LiveStream.find()
        .populate('hostId', 'uid nickname avatar')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);

      sendPaginated(res, streams, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  async endStream(req: Request, res: Response, next: NextFunction) {
    try {
      const stream = await LiveStream.findById(req.params.id);
      if (!stream) {
        res.status(404).json({ success: false, error: 'Stream not found' });
        return;
      }
      if (stream.status === 'ended') {
        res.status(400).json({ success: false, error: 'Stream already ended' });
        return;
      }
      stream.status = 'ended';
      stream.endedAt = new Date();
      await stream.save();

      // Emit socket event to notify the streamer
      const io = req.app.get('io');
      if (io) {
        io.to(`stream:${stream._id}`).emit('stream:admin-ended', { streamId: stream._id });
      }

      sendSuccess(res, stream, 'Stream ended by admin');
    } catch (error) {
      next(error);
    }
  },

  async getTransactions(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const { search, type, category, currency, status } = req.query as Record<string, string>;

      const filter: any = {};

      if (currency && (currency === 'diamond' || currency === 'coin')) {
        filter.currency = currency;
      }

      if (status && ['completed', 'pending', 'failed'].includes(status)) {
        filter.status = status;
      }

      // Filter by category or type (buy, withdraw, transfer, etc.)
      const cat = (category || type || '').toLowerCase();
      if (cat === 'buy' || cat === 'recharge') {
        filter.type = { $in: ['recharge', 'agent_recharge'] };
      } else if (cat === 'withdraw' || cat === 'withdrawal') {
        filter.type = { $in: ['withdraw', 'coin_sale'] };
      } else if (cat === 'transfer') {
        filter.type = { $in: ['transfer', 'transfer_in'] };
      } else if (cat === 'game') {
        filter.type = { $in: ['game_bet', 'game_win'] };
      } else if (cat === 'reward') {
        filter.type = {
          $in: [
            'daily_reward',
            'task_reward',
            'signin_reward',
            'activity_reward',
            'spin_reward',
            'ranking_prize',
            'creator_reward',
          ],
        };
      } else if (type && type !== 'all') {
        if (type.includes(',')) {
          filter.type = { $in: type.split(',') };
        } else {
          filter.type = type;
        }
      }

      if (search && search.trim()) {
        const q = search.trim();
        const safeQ = q.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
        const orConditions: any[] = [];

        // 1. txId field match (case-insensitive regex)
        orConditions.push({ txId: new RegExp(safeQ, 'i') });

        // 2. Exact match on _id if valid MongoDB ObjectId
        if (mongoose.Types.ObjectId.isValid(q)) {
          orConditions.push({ _id: new mongoose.Types.ObjectId(q) });
        }

        // 3. Match generated txId format numbers/hex
        const cleanDigits = q.replace(/[^0-9]/g, '');
        if (cleanDigits.length >= 4) {
          orConditions.push({ txId: new RegExp(cleanDigits, 'i') });
        }

        // 4. Find matching users by UID, nickname, phone
        const matchingUsers = await User.find({
          $or: [
            { uid: new RegExp(safeQ, 'i') },
            { nickname: new RegExp(safeQ, 'i') },
            { phone: new RegExp(safeQ, 'i') },
          ],
        }).select('_id').limit(50);

        if (matchingUsers.length > 0) {
          const userIds = matchingUsers.map((u) => u._id);
          orConditions.push({ userId: { $in: userIds } });
          orConditions.push({ targetId: { $in: userIds } });
        }

        // 5. Match gateway transactionId or orderId on PurchaseOrder
        const matchingOrders = await PurchaseOrder.find({
          $or: [
            { transactionId: new RegExp(safeQ, 'i') },
            { orderId: new RegExp(safeQ, 'i') },
          ],
        }).select('userId').limit(50);

        if (matchingOrders.length > 0) {
          const orderUserIds = matchingOrders.map((o) => o.userId);
          orConditions.push({ userId: { $in: orderUserIds } });
        }

        filter.$or = orConditions;
      }

      const total = await Transaction.countDocuments(filter);
      const rawTransactions = await Transaction.find(filter)
        .populate('userId', 'uid nickname phone avatar role')
        .populate('targetId', 'uid nickname phone avatar role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();

      // Format transactions with normalized txId, BDT valuation (130:1), and category labels
      const RATE_COINS = 130;
      const RATE_DIAMONDS = 130;

      const transactions = rawTransactions.map((tx: any) => {
        const rate = tx.currency === 'coin' ? RATE_COINS : RATE_DIAMONDS;
        const bdtValue = tx.amount ? tx.amount / rate : 0;
        const formattedTxId = tx.txId || getFormattedTxId(tx);

        let category = 'other';
        if (tx.type === 'recharge' || tx.type === 'agent_recharge') category = 'buy';
        else if (tx.type === 'withdraw' || tx.type === 'coin_sale') category = 'withdraw';
        else if (tx.type === 'transfer' || tx.type === 'transfer_in') category = 'transfer';
        else if (tx.type === 'game_bet' || tx.type === 'game_win') category = 'game';
        else if (tx.type?.includes('reward') || tx.type === 'ranking_prize') category = 'reward';

        return {
          ...tx,
          txId: formattedTxId,
          bdtValue,
          category,
        };
      });

      // Compute quick summary stats
      const [totalBuys, totalWithdraws, totalDiamondsVol, totalCoinsVol] = await Promise.all([
        Transaction.countDocuments({ type: { $in: ['recharge', 'agent_recharge'] } }),
        Transaction.countDocuments({ type: { $in: ['withdraw', 'coin_sale'] } }),
        Transaction.aggregate([
          { $match: { currency: 'diamond', status: 'completed' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
        Transaction.aggregate([
          { $match: { currency: 'coin', status: 'completed' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
      ]);

      const stats = {
        totalTransactions: await Transaction.countDocuments(),
        totalBuys,
        totalWithdraws,
        totalDiamondsVolume: totalDiamondsVol[0]?.total || 0,
        totalCoinsVolume: totalCoinsVol[0]?.total || 0,
        rateCoins: RATE_COINS,
        rateDiamonds: RATE_DIAMONDS,
      };

      res.json({
        success: true,
        data: transactions,
        stats,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  async getAgents(_req: Request, res: Response, next: NextFunction) {
    try {
      const agents = await User.find({ role: 'agent' }).select('uid nickname phone avatar level diamonds coins createdAt');
      const agencies = await Agency.find()
        .populate('agentId', 'uid nickname')
        .select('agentId name code commission tier hosts isBanned createdAt');
      sendSuccess(res, { agents, agencies, allTiers: AGENCY_TIERS });
    } catch (error) {
      next(error);
    }
  },

  async createAgent(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, password, nickname, name, tier, commission } = req.body;
      if (!phone || !password || !nickname) {
        res.status(400).json({ success: false, error: 'Phone, password, and nickname are required' });
        return;
      }

      const existing = await User.findOne({ phone });
      if (existing) {
        res.status(409).json({ success: false, error: 'Phone already registered' });
        return;
      }

      const count = await User.countDocuments();
      const uid = String(168000 + count + 1);
      const hashed = await hashPassword(password);

      const user = await User.create({
        uid,
        phone,
        password: hashed,
        nickname,
        role: 'agent',
        isAgent: true,
        avatar: '',
      });

      // Create the agency with a unique join code
      let code = agencyService.generateCode();
      for (let i = 0; i < 10; i++) {
        const exists = await Agency.exists({ code });
        if (!exists) break;
        code = agencyService.generateCode();
      }

      const assignedTier: AgencyTier = tier && AGENCY_TIERS[tier as AgencyTier] ? tier : 'starter';
      const assignedCommission = typeof commission === 'number'
        ? commission
        : AGENCY_TIERS[assignedTier].agencyPercent;

      const agency = await Agency.create({
        agentId: user._id,
        name: name || `${nickname}'s Agency`,
        code,
        tier: assignedTier,
        commission: assignedCommission,
      });

      user.agencyId = agency._id as any;
      await user.save();

      sendSuccess(res, { user: { uid: user.uid, phone: user.phone, nickname: user.nickname, _id: user._id }, agency: { _id: agency._id, name: agency.name, code: agency.code, tier: agency.tier, commission: agency.commission } }, 'Agent created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateAgency(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { tier, commission, isBanned, name } = req.body;
      const agency = await Agency.findById(id);
      if (!agency) {
        res.status(404).json({ success: false, error: 'Agency not found' });
        return;
      }

      if (name && typeof name === 'string') agency.name = name.trim();
      if (typeof isBanned === 'boolean') agency.isBanned = isBanned;
      if (tier && AGENCY_TIERS[tier as AgencyTier]) {
        agency.tier = tier as AgencyTier;
        agency.commission = AGENCY_TIERS[tier as AgencyTier].agencyPercent;
      } else if (typeof commission === 'number' && commission >= 0 && commission <= 100) {
        agency.commission = commission;
        agency.tier = resolveAgencyTier({ commission }).tier;
      }

      await agency.save();
      sendSuccess(res, agency, 'Agency updated successfully');
    } catch (error) {
      next(error);
    }
  },

  async deleteAgency(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const agency = await Agency.findById(id);
      if (!agency) {
        res.status(404).json({ success: false, error: 'Agency not found' });
        return;
      }

      const agencyId = agency._id;
      const agentId = agency.agentId;

      // 1. Unset agencyId for all users (agent and hosts) associated with this agency
      await User.updateMany(
        { agencyId },
        { $unset: { agencyId: 1 } }
      );

      // Ensure the agent owner also has agencyId unset and role reset
      if (agentId) {
        await User.updateOne(
          { _id: agentId },
          { $unset: { agencyId: 1 }, $set: { role: 'user', isAgent: false } }
        );
      }

      // 2. Clean up related join requests, leave requests, and invitations
      await AgencyJoinRequest.deleteMany({ agencyId });
      await AgencyLeaveRequest.deleteMany({ agencyId });
      await AgencyInvitation.deleteMany({ agencyId });

      // 3. Delete the agency itself
      await Agency.findByIdAndDelete(agencyId);

      sendSuccess(res, null, 'Agency deleted successfully');
    } catch (error) {
      next(error);
    }
  },

  async deleteAgent(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const agent = await User.findById(id);
      if (!agent) {
        res.status(404).json({ success: false, error: 'Agent not found' });
        return;
      }

      // Find any agencies owned by this agent and clean them up
      const agencies = await Agency.find({ agentId: agent._id });
      for (const agency of agencies) {
        await User.updateMany({ agencyId: agency._id }, { $unset: { agencyId: 1 } });
        await AgencyJoinRequest.deleteMany({ agencyId: agency._id });
        await AgencyLeaveRequest.deleteMany({ agencyId: agency._id });
        await AgencyInvitation.deleteMany({ agencyId: agency._id });
        await Agency.findByIdAndDelete(agency._id);
      }

      // Delete the agent user
      await User.findByIdAndDelete(id);

      sendSuccess(res, null, 'Agent deleted successfully');
    } catch (error) {
      next(error);
    }
  },

  async getGifts(_req: Request, res: Response, next: NextFunction) {
    try {
      const gifts = await Gift.find().sort({ priceDiamonds: -1, order: 1, createdAt: -1 });
      sendSuccess(res, gifts);
    } catch (error) {
      next(error);
    }
  },

  async createGift(req: Request, res: Response, next: NextFunction) {
    try {
      const gift = await Gift.create(req.body);
      sendSuccess(res, gift, 'Gift created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateGift(req: Request, res: Response, next: NextFunction) {
    try {
      const gift = await Gift.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
      if (!gift) {
        res.status(404).json({ success: false, error: 'Gift not found' });
        return;
      }
      sendSuccess(res, gift, 'Gift updated');
    } catch (error) {
      next(error);
    }
  },

  async deleteGift(req: Request, res: Response, next: NextFunction) {
    try {
      const gift = await Gift.findByIdAndDelete(req.params.id);
      if (!gift) {
        res.status(404).json({ success: false, error: 'Gift not found' });
        return;
      }
      sendSuccess(res, null, 'Gift deleted');
    } catch (error) {
      next(error);
    }
  },

  // ─── Badge Store Management (Admin) ──────────────────────────────
  async getBadges(req: Request, res: Response, next: NextFunction) {
    try {
      const badges = await StoreItem.find({ category: 'badge' }).sort({ order: 1, createdAt: -1 });
      sendSuccess(res, badges);
    } catch (error) {
      next(error);
    }
  },

  async createBadge(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, image, preview, priceCoins = 0, priceDiamonds = 0, durationDays = null, rarity = null, badge = null, isActive = true, order = 0, description = '' } = req.body;
      if (!name || (!image && !preview)) {
        res.status(400).json({ success: false, error: 'Badge name and image are required' });
        return;
      }
      const newBadge = await StoreItem.create({
        category: 'badge',
        name,
        description,
        image: image || preview,
        preview: preview || image,
        priceCoins: Number(priceCoins) || 0,
        priceDiamonds: Number(priceDiamonds) || 0,
        durationDays: durationDays ? Number(durationDays) : null,
        rarity: rarity || null,
        badge: badge || null,
        isActive: isActive !== false,
        order: Number(order) || 0,
      });
      sendSuccess(res, newBadge, 'Badge created successfully', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateBadge(req: Request, res: Response, next: NextFunction) {
    try {
      const badge = await StoreItem.findOneAndUpdate(
        { _id: req.params.id, category: 'badge' },
        { $set: req.body },
        { new: true }
      );
      if (!badge) {
        res.status(404).json({ success: false, error: 'Badge not found' });
        return;
      }
      sendSuccess(res, badge, 'Badge updated successfully');
    } catch (error) {
      next(error);
    }
  },

  async deleteBadge(req: Request, res: Response, next: NextFunction) {
    try {
      const badge = await StoreItem.findOneAndDelete({ _id: req.params.id, category: 'badge' });
      if (!badge) {
        res.status(404).json({ success: false, error: 'Badge not found' });
        return;
      }
      sendSuccess(res, null, 'Badge deleted successfully');
    } catch (error) {
      next(error);
    }
  },

  async getPurchaseOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const status = req.query.status as string;
      const type = req.query.type as string;
      const search = req.query.search as string;
      const { data, total, stats } = await paymentService.getAllPurchaseOrders({ status, type, search, page, limit });
      sendPaginated(res, data, total, page, limit, { stats });
    } catch (error) {
      next(error);
    }
  },

  async confirmOrder(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      const order = await paymentService.confirmOrder(req.params.id, req.user?.userId, req.ip);
      sendSuccess(res, order, 'Order confirmed — currency credited');
    } catch (error) {
      next(error);
    }
  },

  async rejectOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const { note } = req.body;
      const order = await paymentService.rejectOrder(req.params.id, note);
      sendSuccess(res, order, 'Order rejected');
    } catch (error) {
      next(error);
    }
  },

  // ─── Agent Purchase Orders (Agent → Admin) ────────────────────────

  async getAgentPurchaseOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const status = req.query.status as string;
      const search = req.query.search as string;
      const { data, total } = await paymentService.getAllAgentPurchaseOrders({ status, search, page, limit });
      sendPaginated(res, data, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  async approveAgentOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const order = await paymentService.approveAgentOrder(req.params.id, req.user?.userId, req.ip);
      sendSuccess(res, order, 'Agent order approved — currency credited');
    } catch (error) {
      next(error);
    }
  },

  async rejectAgentOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const { note } = req.body;
      const order = await paymentService.rejectAgentOrder(req.params.id, note);
      sendSuccess(res, order, 'Agent order rejected');
    } catch (error) {
      next(error);
    }
  },

  async getPaymentConfig(_req: Request, res: Response, next: NextFunction) {
    try {
      const config = await paymentService.getPaymentConfig();
      sendSuccess(res, config);
    } catch (error) {
      next(error);
    }
  },

  async updatePaymentConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const config = await paymentService.updatePaymentConfig(req.body);
      sendSuccess(res, config, 'Payment config updated');
    } catch (error) {
      next(error);
    }
  },

  // ─── Admin Payment Info ────────────────────────────────────────────

  async getAdminPaymentInfo(_req: Request, res: Response, next: NextFunction) {
    try {
      const info = await paymentService.getAdminPaymentInfo();
      sendSuccess(res, info);
    } catch (error) {
      next(error);
    }
  },

  async updateAdminPaymentInfo(req: Request, res: Response, next: NextFunction) {
    try {
      const info = await paymentService.updateAdminPaymentInfo(req.body);
      sendSuccess(res, info, 'Admin payment info updated');
    } catch (error) {
      next(error);
    }
  },

  // ─── Withdrawal Requests Management (Admin supervision) ───────────

  async getWithdrawalRequests(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const status = req.query.status as string;
      const { data, total } = await paymentService.getAllWithdrawalRequests({ status, page, limit });
      sendPaginated(res, data, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  // ─── Custom Payment Methods ────────────────────────────────────────

  async createCustomMethod(req: Request, res: Response, next: NextFunction) {
    try {
      const method = await paymentService.createCustomPaymentMethod(req.body);
      sendSuccess(res, method, 'Payment method created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateCustomMethod(req: Request, res: Response, next: NextFunction) {
    try {
      const method = await paymentService.updateCustomPaymentMethod(req.params.id, req.body);
      sendSuccess(res, method, 'Payment method updated');
    } catch (error) {
      next(error);
    }
  },

  async deleteCustomMethod(req: Request, res: Response, next: NextFunction) {
    try {
      await paymentService.deleteCustomPaymentMethod(req.params.id);
      sendSuccess(res, null, 'Payment method deleted');
    } catch (error) {
      next(error);
    }
  },

  // ─── Telegram Dynamic Config ───────────────────────────────────────

  async getTelegramConfig(_req: Request, res: Response, next: NextFunction) {
    try {
      let config = await AppConfig.findOne({ key: 'telegram' });
      if (!config) {
        config = await AppConfig.create({
          key: 'telegram',
          value: {
            channelUrl: 'https://t.me/nevolive_official',
            supportUrl: 'https://t.me/nevolive_support',
            groupUrl: 'https://t.me/nevolive_group',
          },
        });
      }
      sendSuccess(res, config.value, 'Telegram configuration');
    } catch (error) {
      next(error);
    }
  },

  async updateTelegramConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const { channelUrl, supportUrl, groupUrl } = req.body;
      const value = {
        channelUrl: channelUrl?.trim() || 'https://t.me/nevolive_official',
        supportUrl: supportUrl?.trim() || 'https://t.me/nevolive_support',
        groupUrl: groupUrl?.trim() || 'https://t.me/nevolive_group',
      };

      const config = await AppConfig.findOneAndUpdate(
        { key: 'telegram' },
        { $set: { value } },
        { new: true, upsert: true }
      );
      sendSuccess(res, config.value, 'Telegram configuration updated');
    } catch (error) {
      next(error);
    }
  },

  /**
   * Host Management — list hosts with weekly metrics, qualifications, and badges
   */
  async getHosts(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const search = req.query.search as string;
      const badge = req.query.badge as string;
      const gender = req.query.gender as string;

      const result = await hostBadgeService.getHostsWithStats({
        page,
        limit,
        search,
        badge,
        gender,
      });

      sendPaginated(res, result.data, result.total, result.page, result.limit, {
        weeklyBounds: result.weeklyBounds,
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Host Management — manual badge assignment/removal (Alpha Host / Aurora Host / None)
   */
  async setHostBadge(req: Request, res: Response, next: NextFunction) {
    try {
      const { hostBadge, reason } = req.body;
      if (!['alpha', 'aurora', 'none'].includes(hostBadge)) {
        res.status(400).json({ success: false, error: 'Invalid badge. Must be alpha, aurora, or none' });
        return;
      }

      const actor = {
        userId: req.adminContext?.userId || req.user?.userId,
        name: req.adminContext?.name,
        email: req.adminContext?.email,
      };
      const meta = { ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) };
      res.locals.auditLogged = true;

      if (hostBadge === 'none') {
        const result = await adminBadgeService.removeBadge(
          actor,
          req.params.id,
          { category: 'host', reason: reason || 'Removed host badge from Hosts page' },
          meta
        );
        sendSuccess(
          res,
          { hostBadge: result.user.hostBadge, hostBadgeType: result.user.hostBadgeType },
          'Host badge removed'
        );
      } else {
        const result = await adminBadgeService.assignBadge(
          actor,
          req.params.id,
          { category: 'host', value: hostBadge, reason: reason || `Assigned ${hostBadge} host badge` },
          meta
        );
        sendSuccess(
          res,
          { hostBadge: result.user.hostBadge, hostBadgeType: result.user.hostBadgeType },
          `Host badge updated to ${hostBadge.toUpperCase()}`
        );
      }
    } catch (error) {
      next(error);
    }
  },

  /**
   * Host Management — trigger automatic badge recalculation across all hosts
   */
  async recalculateHostBadges(_req: Request, res: Response, next: NextFunction) {
    try {
      const result = await hostBadgeService.recalculateAllHostBadges();
      sendSuccess(res, result, 'Host badges recalculated successfully');
    } catch (error) {
      next(error);
    }
  },

  /**
   * Asset Password Admin Management
   */
  async lookupAssetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const uid = (req.query.uid || req.body?.uid) as string;
      const contact = (req.query.contact || req.query.phoneOrEmail || req.query.phone || req.query.email || req.body?.contact) as string;
      const query = (req.query.q || req.query.query || req.query.search) as string;
      const result = await securityService.adminLookupAssetPassword({ uid, contact, query });
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async resetUserAssetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId, newPassword } = req.body;
      const result = await securityService.adminSetOrResetAssetPassword(userId, newPassword);
      sendSuccess(res, result, result.message);
    } catch (error) {
      next(error);
    }
  },

  async unlockUserAssetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.body;
      const result = await securityService.adminUnlockAssetPassword(userId);
      sendSuccess(res, result, result.message);
    } catch (error) {
      next(error);
    }
  },
};


