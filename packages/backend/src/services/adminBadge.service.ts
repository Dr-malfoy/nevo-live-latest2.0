import mongoose from 'mongoose';
import { User, Agency, DiamondSellerApplication, LiveStream } from '../models';
import { AppError } from '../middleware/errorHandler';
import { auditService } from './audit.service';

export type BadgeCategory = 'seller' | 'host' | 'equipped';

export interface BadgeActor {
  userId?: string;
  name?: string;
  email?: string;
}

export interface BadgeRequestMeta {
  ip?: string;
  userAgent?: string;
}

function badgeSnapshot(user: any) {
  return {
    role: user.role,
    sellerType: user.sellerType || 'none',
    isDiamondSeller: Boolean(user.isDiamondSeller),
    diamondSellerBadge: Boolean(user.diamondSellerBadge),
    isAgent: Boolean(user.isAgent),
    hostBadge: user.hostBadge || 'none',
    hostBadgeType: user.hostBadgeType || 'none',
    equippedBadge: user.equippedBadge?.name || null,
  };
}

async function emitBadgesUpdated(user: any) {
  try {
    const { getIO } = await import('../socket');
    getIO()?.to(`user:${user._id}`).emit('user:badgesUpdated', {
      role: user.role,
      sellerType: user.sellerType || 'none',
      isDiamondSeller: Boolean(user.isDiamondSeller),
      diamondSellerBadge: Boolean(user.diamondSellerBadge),
      isAgent: Boolean(user.isAgent),
      hostBadge: user.hostBadge || 'none',
      hostBadgeType: user.hostBadgeType || 'none',
      equippedBadge: user.equippedBadge || null,
    });
  } catch {}
}

export const adminBadgeService = {
  async listUsersWithBadges(query: {
    page?: number;
    limit?: number;
    search?: string;
    badgeFilter?: string;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const rawSearch = typeof query.search === 'string' ? query.search.trim() : '';
    const badgeFilter = query.badgeFilter || 'all';

    const andClauses: any[] = [];

    if (badgeFilter === 'any') {
      andClauses.push({
        $or: [
          { sellerType: { $in: ['official', 'paylor', 'diamond_seller'] } },
          { isDiamondSeller: true },
          { diamondSellerBadge: true },
          { role: 'diamond_seller' },
          { hostBadge: { $in: ['alpha', 'aurora'] } },
          { 'equippedBadge.name': { $exists: true, $nin: ['', null] } },
        ],
      });
    } else if (badgeFilter === 'seller') {
      andClauses.push({
        $or: [
          { sellerType: { $in: ['official', 'paylor', 'diamond_seller'] } },
          { isDiamondSeller: true },
          { diamondSellerBadge: true },
          { role: 'diamond_seller' },
        ],
      });
    } else if (badgeFilter === 'host') {
      andClauses.push({ hostBadge: { $in: ['alpha', 'aurora'] } });
    } else if (badgeFilter === 'equipped') {
      andClauses.push({ 'equippedBadge.name': { $exists: true, $nin: ['', null] } });
    }

    if (rawSearch) {
      const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      const searchOr: any[] = [
        { nickname: regex },
        { fullName: regex },
        { username: regex },
        { uid: regex },
        { email: regex },
        { phone: regex },
      ];
      if (mongoose.isValidObjectId(rawSearch)) {
        searchOr.push({ _id: new mongoose.Types.ObjectId(rawSearch) });
      }
      andClauses.push({ $or: searchOr });
    }

    const filter = andClauses.length > 0 ? { $and: andClauses } : {};

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(
          'uid nickname fullName email phone avatar role isAgent isAdmin isBanned sellerType isDiamondSeller diamondSellerBadge hostBadge hostBadgeType hostBadgeAssignedAt equippedBadge createdAt'
        )
        .lean(),
    ]);

    const userIds = users.map((u: any) => u._id);
    const activeStreams = userIds.length
      ? await LiveStream.find({ hostId: { $in: userIds }, status: 'live' })
          .select('hostId')
          .lean()
      : [];
    const liveSet = new Set(activeStreams.map((s: any) => String(s.hostId)));

    const data = users.map((u: any) => ({
      ...u,
      isLive: liveSet.has(String(u._id)),
    }));

    return { data, total, page, limit };
  },

  async assignBadge(
    actor: BadgeActor,
    userId: string,
    payload: { category: 'seller' | 'host'; value: string; reason: string },
    meta: BadgeRequestMeta = {}
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }
    const cleanReason = String(payload.reason || '').trim();
    if (cleanReason.length < 3) {
      throw new AppError('A reason (at least 3 characters) is required', 400);
    }

    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    const before = badgeSnapshot(user);

    if (payload.category === 'seller') {
      if (!['official', 'paylor', 'diamond_seller'].includes(payload.value)) {
        throw new AppError('Invalid seller badge value', 400);
      }
      user.sellerType = payload.value as any;
      if (payload.value === 'diamond_seller') {
        if (!user.isAdmin) user.role = 'diamond_seller';
        user.isDiamondSeller = true;
        user.diamondSellerBadge = true;
        user.isAgent = true;
      } else {
        user.isDiamondSeller = false;
        user.diamondSellerBadge = false;
        if (user.role === 'diamond_seller') user.role = 'user';
        await DiamondSellerApplication.updateMany(
          { userId: user._id, status: 'approved' },
          {
            $set: {
              status: 'revoked',
              rejectionReason: `Changed to ${payload.value}: ${cleanReason}`,
              reviewedAt: new Date(),
              ...(actor.userId && mongoose.isValidObjectId(actor.userId)
                ? { reviewedBy: new mongoose.Types.ObjectId(actor.userId) }
                : {}),
            },
          }
        );
      }
    } else if (payload.category === 'host') {
      if (!['alpha', 'aurora'].includes(payload.value)) {
        throw new AppError('Invalid host badge value (must be alpha or aurora)', 400);
      }
      user.hostBadge = payload.value as any;
      user.hostBadgeType = 'manual';
      user.hostBadgeAssignedAt = new Date();
      user.hostBadgeExpiresAt = undefined;
    } else {
      throw new AppError('Unsupported badge category for assignment', 400);
    }

    await user.save();
    const after = badgeSnapshot(user);

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'user_badges',
      action: 'badge_assign',
      targetType: 'User',
      targetId: String(user._id),
      before,
      after,
      details: {
        category: payload.category,
        value: payload.value,
        reason: cleanReason,
        targetUid: user.uid,
        targetNickname: user.nickname,
      },
      method: 'PUT',
      path: `/api/admin/user-badges/${userId}/assign`,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    await emitBadgesUpdated(user);

    return { user: after };
  },

  async removeBadge(
    actor: BadgeActor,
    userId: string,
    payload: { category: BadgeCategory; reason: string; endActiveStream?: boolean },
    meta: BadgeRequestMeta = {}
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }
    const cleanReason = String(payload.reason || '').trim();
    if (cleanReason.length < 3) {
      throw new AppError('A reason (at least 3 characters) is required', 400);
    }

    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    const before = badgeSnapshot(user);
    let endedActiveStream = false;

    if (payload.category === 'seller') {
      // Clear all seller/diamond_seller flags consistently across User + DiamondSellerApplication
      const ownsAgency = await Agency.exists({ ownerId: user._id });
      user.sellerType = 'none';
      user.isDiamondSeller = false;
      user.diamondSellerBadge = false;
      if (user.role === 'diamond_seller') {
        user.role = ownsAgency ? 'agent' : 'user';
      }
      if (!ownsAgency && user.role !== 'agent') {
        user.isAgent = false;
      }

      // Mark any approved DiamondSellerApplication as 'revoked' so user.service.ts never auto-restores it
      await DiamondSellerApplication.updateMany(
        { userId: user._id, status: 'approved' },
        {
          $set: {
            status: 'revoked',
            rejectionReason: cleanReason,
            reviewedAt: new Date(),
            ...(actor.userId && mongoose.isValidObjectId(actor.userId)
              ? { reviewedBy: new mongoose.Types.ObjectId(actor.userId) }
              : {}),
          },
        }
      );
    } else if (payload.category === 'host') {
      user.hostBadge = 'none';
      // Mark as 'manual' so weekly auto-recalculation does not silently re-assign the revoked badge
      user.hostBadgeType = 'manual';
      user.hostBadgeAssignedAt = undefined;
      user.hostBadgeExpiresAt = undefined;

      // Safe default: do NOT interrupt an active live unless admin explicitly opted in
      if (payload.endActiveStream === true) {
        const res = await LiveStream.updateMany(
          { hostId: user._id, status: 'live' },
          { $set: { status: 'ended', endedAt: new Date(), viewerCount: 0, viewers: [] } }
        );
        endedActiveStream = res.modifiedCount > 0;
      }
    } else if (payload.category === 'equipped') {
      user.equippedBadge = undefined;
      if (user.equipped && typeof user.equipped === 'object') {
        const nextEquipped = { ...user.equipped };
        delete nextEquipped.badge;
        user.equipped = nextEquipped;
        user.markModified('equipped');
      }
    } else {
      throw new AppError('Invalid badge category (must be seller, host, or equipped)', 400);
    }

    await user.save();
    const after = badgeSnapshot(user);

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'user_badges',
      action: 'badge_remove',
      targetType: 'User',
      targetId: String(user._id),
      before,
      after,
      details: {
        category: payload.category,
        reason: cleanReason,
        endedActiveStream,
        targetUid: user.uid,
        targetNickname: user.nickname,
      },
      method: 'PUT',
      path: `/api/admin/user-badges/${userId}/remove`,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    await emitBadgesUpdated(user);

    return { user: after, endedActiveStream };
  },
};
