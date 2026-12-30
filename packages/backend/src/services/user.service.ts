import mongoose from 'mongoose';
import { User, LiveStream, Chat, ChatMessage, Notification, Moment, PurchaseOrder, WithdrawalRequest, SellRequest, AgentPurchaseOrder, Report, ContactMessage, Transaction, Agency, Room, ProfileVisit, DiamondSellerApplication } from '../models';
import { AppError } from '../middleware/errorHandler';
import { hashPassword, comparePassword } from '../utils/hash';
import { getSkip } from '../utils/pagination';
import { getFirebaseApp } from '../config/firebase';
import { uploadService } from './upload.service';
import { notificationService } from './notification.service';

import { calculateWealthLevel, calculateLiveLevel } from '../utils/userLevels';
import { getBangladeshDayBounds, getBangladeshMonthBounds } from '../utils/date';
import { getIO, isUserSocketOnline } from '../socket';
import { countryCodeToFlagEmoji, resolveCountryName } from '../utils/countryDetection';

const HEARTBEAT_STALE_MS = 180_000;

interface ActivePartySummary {
  _id: any;
  name?: string;
  isPrivate: boolean;
  viewerCount: number;
}

async function getActiveRoomStatusMap(userIds: string[]): Promise<{
  liveMap: Map<string, any>;
  partyMap: Map<string, ActivePartySummary>;
}> {
  const uniqueIds = Array.from(new Set(userIds.map((id) => String(id || '').trim()).filter(Boolean)));
  const liveMap = new Map<string, any>();
  const partyMap = new Map<string, ActivePartySummary>();

  if (uniqueIds.length === 0) {
    return { liveMap, partyMap };
  }

  const idSet = new Set(uniqueIds);
  const staleBefore = new Date(Date.now() - HEARTBEAT_STALE_MS);

  const [activeStreams, activeRooms] = await Promise.all([
    LiveStream.find({
      hostId: { $in: uniqueIds },
      status: 'live',
      $or: [{ heartbeatAt: { $gte: staleBefore } }, { heartbeatAt: { $exists: false } }],
    })
      .sort({ startedAt: -1 })
      .select('_id hostId title cover type viewerCount')
      .lean(),
    Room.find({
      status: 'active',
      $or: [
        { ownerId: { $in: uniqueIds } },
        { 'seats.userId': { $in: uniqueIds } },
      ],
    })
      .sort({ updatedAt: -1 })
      .select('_id ownerId name isPrivate viewerCount seats.userId')
      .lean(),
  ]);

  for (const s of activeStreams) {
    const hId = s.hostId ? String(s.hostId) : '';
    if (hId && !liveMap.has(hId)) {
      liveMap.set(hId, s);
    }
  }

  for (const room of activeRooms as any[]) {
    const summary: ActivePartySummary = {
      _id: room._id,
      name: room.name,
      isPrivate: Boolean(room.isPrivate),
      viewerCount: room.viewerCount || 0,
    };
    const ownerIdStr = room.ownerId ? String(room.ownerId) : '';
    if (ownerIdStr && idSet.has(ownerIdStr) && !partyMap.has(ownerIdStr)) {
      partyMap.set(ownerIdStr, summary);
    }
    if (Array.isArray(room.seats)) {
      for (const seat of room.seats) {
        const seatUid = seat?.userId ? String(seat.userId) : '';
        if (seatUid && idSet.has(seatUid) && !partyMap.has(seatUid)) {
          partyMap.set(seatUid, summary);
        }
      }
    }
  }

  // Socket.IO fallback for audience viewers inside a party room
  const unresolvedIds = uniqueIds.filter((uid) => !partyMap.has(uid));
  if (unresolvedIds.length > 0) {
    try {
      const io = getIO();
      const userToCandidateRoomIds = new Map<string, string[]>();
      const candidateRoomIdSet = new Set<string>();

      for (const uid of unresolvedIds) {
        const socketIds = io?.sockets?.adapter?.rooms?.get(`user:${uid}`);
        if (!socketIds || socketIds.size === 0) continue;

        const roomIdsForUser: string[] = [];
        for (const sid of socketIds) {
          const sock = io.sockets.sockets.get(sid);
          if (!sock) continue;
          for (const r of sock.rooms) {
            const match = /^room:([a-fA-F0-9]{24})$/.exec(r);
            if (match) {
              roomIdsForUser.push(match[1]);
              candidateRoomIdSet.add(match[1]);
            }
          }
        }
        if (roomIdsForUser.length > 0) {
          userToCandidateRoomIds.set(uid, roomIdsForUser);
        }
      }

      if (candidateRoomIdSet.size > 0) {
        const verifiedRooms = await Room.find({
          _id: { $in: Array.from(candidateRoomIdSet) },
          status: 'active',
        })
          .select('_id name isPrivate viewerCount')
          .lean();

        const verifiedRoomMap = new Map<string, ActivePartySummary>();
        for (const r of verifiedRooms as any[]) {
          verifiedRoomMap.set(String(r._id), {
            _id: r._id,
            name: r.name,
            isPrivate: Boolean(r.isPrivate),
            viewerCount: r.viewerCount || 0,
          });
        }

        for (const [uid, candidateIds] of userToCandidateRoomIds.entries()) {
          if (partyMap.has(uid)) continue;
          for (const rid of candidateIds) {
            const found = verifiedRoomMap.get(rid);
            if (found) {
              partyMap.set(uid, found);
              break;
            }
          }
        }
      }
    } catch {
      // Socket.IO may not be initialized in standalone scripts or unit tests
    }
  }

  return { liveMap, partyMap };
}

/**
 * Fields every user card / list row needs: identity, level + noble for the
 * badges above the name, role + sellerType for the tag under it, country for
 * the flag, and lastActiveAt for the online dot (requirement #3).
 */
const CARD_FIELDS =
  'uid nickname avatar cover level wealthLevel liveLevel wealthExp liveExp liveStreamSeconds liveStreamMinutes equipped equippedBadge equippedFrame isAgent isAdmin isDeveloper isDiamondSeller diamondSellerBadge noble role sellerType hostBadge hostBadgeType hostBadgeAssignedAt hostBadgeExpiresAt verification country countryCode countryName countryFlag gender genderUpdatedAt bio tags lastActiveAt diamonds coins isVip hasPurchasedDiamonds callPricePerMinute';

/** A user counts as online if they were active in the last 5 minutes. */
const ONLINE_WINDOW_MS = 5 * 60 * 1000;

const isOnline = (lastActiveAt?: Date | null, userId?: string): boolean => {
  if (userId) {
    try {
      if ((getIO()?.sockets?.adapter?.rooms?.get(`user:${userId}`)?.size ?? 0) > 0) {
        return true;
      }
    } catch {}
  }
  return !!lastActiveAt && Date.now() - new Date(lastActiveAt).getTime() < ONLINE_WINDOW_MS;
};

/** Whole years between `birthday` and today, or null when no birthday is set. */
const ageFrom = (birthday?: Date | null): number | null => {
  if (!birthday) return null;
  const dob = new Date(birthday);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const monthDiff = now.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) age -= 1;
  return age >= 0 && age < 150 ? age : null;
};

/** Attach the derived presentation fields every client needs. */
const decorate = (plain: any) => {
  const isVip = Boolean(plain?.isVip || plain?.hasPurchasedDiamonds || (plain?.wealthExp && plain.wealthExp > 0) || (plain?.diamonds && plain?.diamonds > 0) || plain?.noble);
  const wealthExp = Math.max(0, plain?.wealthExp || 0);
  const wealthLevel = calculateWealthLevel(wealthExp).level;
  const liveStreamSeconds = plain?.liveStreamSeconds || 0;
  const liveStreamMinutes = plain?.liveStreamMinutes || Math.floor(liveStreamSeconds / 60);
  const liveExp = Math.max(0, plain?.liveExp || 0);
  const liveLevel = calculateLiveLevel(liveExp).level;
  const level = Math.max(wealthLevel, liveLevel, 1);
  const isDiamondSeller = Boolean(
    plain?.isDiamondSeller ||
    plain?.diamondSellerBadge ||
    plain?.role === 'diamond_seller' ||
    plain?.sellerType === 'diamond_seller'
  );
  const resolvedCountryCode = String(plain?.countryCode || plain?.country || '').trim().toUpperCase();
  const hasValidCountry = /^[A-Z]{2}$/.test(resolvedCountryCode);
  return {
    ...plain,
    country: hasValidCountry ? resolvedCountryCode : (plain?.country || ''),
    countryCode: hasValidCountry ? resolvedCountryCode : (plain?.countryCode || ''),
    countryName: plain?.countryName || (hasValidCountry ? resolveCountryName(resolvedCountryCode) : ''),
    countryFlag: plain?.countryFlag || (hasValidCountry ? countryCodeToFlagEmoji(resolvedCountryCode) : ''),
    callPricePerMinute: typeof plain?.callPricePerMinute === 'number' ? plain.callPricePerMinute : 1000,
    wealthExp,
    liveExp,
    liveStreamSeconds,
    liveStreamMinutes,
    hostBadge: plain?.hostBadge || 'none',
    hostBadgeType: plain?.hostBadgeType || 'none',
    isDiamondSeller,
    diamondSellerBadge: isDiamondSeller,
    role: isDiamondSeller ? 'diamond_seller' : plain?.role,
    sellerType: isDiamondSeller ? 'diamond_seller' : plain?.sellerType,
    online: isOnline(plain?.lastActiveAt, plain?._id ? String(plain._id) : undefined),
    age: ageFrom(plain?.birthday),
    isVip,
    hasPurchasedDiamonds: Boolean(plain?.hasPurchasedDiamonds || isVip),
    wealthLevel,
    liveLevel,
    level,
  };
};

export const userService = {
  async getProfile(userId: string) {
    const user = await User.findById(userId);
    if (!user || (user as any).isDeleted) throw new AppError('User not found', 404);
    const obj = user.toObject();
    obj.diamonds = Math.max(0, obj.diamonds ?? 0);
    obj.coins = Math.max(0, obj.coins ?? 0);

    // Auto-heal / sync Diamond Seller role if user has an approved DiamondSellerApplication
    if (obj.role !== 'diamond_seller' || !obj.isDiamondSeller || obj.sellerType !== 'diamond_seller') {
      const hasApprovedDiamondSeller = await DiamondSellerApplication.exists({
        userId: user._id,
        status: 'approved',
      });
      if (hasApprovedDiamondSeller) {
        obj.role = 'diamond_seller';
        obj.sellerType = 'diamond_seller';
        obj.isDiamondSeller = true;
        obj.diamondSellerBadge = true;
        obj.isAgent = true;
        User.updateOne(
          { _id: user._id },
          {
            $set: {
              role: 'diamond_seller',
              sellerType: 'diamond_seller',
              isDiamondSeller: true,
              diamondSellerBadge: true,
              isAgent: true,
            },
          }
        ).catch(() => {});
      }
    }

    // One-time migration to v2 leveling rules:
    // Live Level = gifts received; Wealth Level = gifts sent + coins/diamonds spent.
    if (!obj.levelV2Synced) {
      try {
        const [giftReceivedAgg, spentAgg] = await Promise.all([
          Transaction.aggregate([
            { $match: { targetId: user._id, type: 'gift_send', status: 'completed' } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
          ]),
          Transaction.aggregate([
            {
              $match: {
                userId: user._id,
                type: { $in: ['gift_send', 'store_purchase', 'call_payment'] },
                status: 'completed',
              },
            },
            { $group: { _id: null, total: { $sum: '$amount' } } },
          ]),
        ]);
        obj.liveExp = Math.max(0, Math.round(giftReceivedAgg[0]?.total || 0));
        obj.wealthExp = Math.max(0, Math.round(spentAgg[0]?.total || 0));
        obj.liveLevel = calculateLiveLevel(obj.liveExp).level;
        obj.wealthLevel = calculateWealthLevel(obj.wealthExp).level;
        obj.level = Math.max(obj.wealthLevel, obj.liveLevel, 1);
        obj.levelV2Synced = true;
        User.updateOne(
          { _id: user._id },
          {
            $set: {
              liveExp: obj.liveExp,
              liveLevel: obj.liveLevel,
              wealthExp: obj.wealthExp,
              wealthLevel: obj.wealthLevel,
              level: obj.level,
              levelV2Synced: true,
            },
          }
        ).catch(() => {});
      } catch {}
    } else {
      obj.wealthExp = Math.max(0, obj.wealthExp || 0);
      obj.liveExp = Math.max(0, obj.liveExp || 0);
      obj.wealthLevel = calculateWealthLevel(obj.wealthExp).level;
      obj.liveLevel = calculateLiveLevel(obj.liveExp).level;
      obj.level = Math.max(obj.wealthLevel, obj.liveLevel, 1);
    }

    // Backfill historical live streaming time if missing (used for Agency/Host bonus tracking)
    if (!obj.liveStreamSeconds) {
      try {
        const streamStats = await LiveStream.aggregate([
          { $match: { hostId: user._id, status: 'ended' } },
          {
            $project: {
              duration: {
                $divide: [
                  { $subtract: [{ $ifNull: ['$endedAt', '$heartbeatAt'] }, '$startedAt'] },
                  1000,
                ],
              },
            },
          },
          { $group: { _id: null, totalSeconds: { $sum: '$duration' } } },
        ]);
        if (streamStats[0]?.totalSeconds && streamStats[0].totalSeconds > 0) {
          obj.liveStreamSeconds = Math.round(streamStats[0].totalSeconds);
          obj.liveStreamMinutes = Math.floor(obj.liveStreamSeconds / 60);
          User.updateOne(
            { _id: user._id },
            {
              $set: {
                liveStreamSeconds: obj.liveStreamSeconds,
                liveStreamMinutes: obj.liveStreamMinutes,
              },
            }
          ).catch(() => {});
        }
      } catch {}
    }

    return decorate(obj);
  },

  async getPublicProfile(userId: string, requesterId?: string) {
    let user: any = mongoose.isValidObjectId(userId)
      ? await User.findById(userId).select(`${CARD_FIELDS} birthday following followers`)
      : null;
    if (!user) {
      user = await User.findOne({ uid: userId }).select(`${CARD_FIELDS} birthday following followers`);
    }
    if (!user || (user as any).isDeleted) throw new AppError('User not found', 404);

    if (user.role !== 'diamond_seller' || !user.isDiamondSeller || user.sellerType !== 'diamond_seller') {
      const hasApprovedDiamondSeller = await DiamondSellerApplication.exists({
        userId: user._id,
        status: 'approved',
      });
      if (hasApprovedDiamondSeller) {
        user.role = 'diamond_seller';
        user.sellerType = 'diamond_seller';
        user.isDiamondSeller = true;
        user.diamondSellerBadge = true;
        user.isAgent = true;
      }
    }

    const targetUserId = user._id.toString();

    // Viewing someone else's profile is what makes you their "visitor".
    // Fire-and-forget: a failed visit write must never fail the page load.
    if (requesterId && requesterId !== targetUserId) {
      this.recordVisit(requesterId, targetUserId).catch(() => {});
    }

    const stats = await this.getProfileStats(targetUserId);

    let isFollowing = false;
    let isFollowedBy = false;
    if (requesterId && requesterId !== targetUserId) {
      const requester = await User.findById(requesterId).select('following');
      isFollowing = !!requester?.following?.some((f: any) => f.toString() === targetUserId);
      isFollowedBy = !!user.followers?.some((f: any) => f.toString() === requesterId);
    }

    const plain = user.toObject() as any;
    delete plain.following;
    delete plain.followers;

    const { liveMap, partyMap } = await getActiveRoomStatusMap([targetUserId]);
    const activeStream = liveMap.get(targetUserId) || null;
    const activeParty = partyMap.get(targetUserId) || null;
    const activeRoom = activeStream
      ? {
          isLive: true,
          roomType: 'live' as const,
          roomId: activeStream._id.toString(),
        }
      : activeParty
        ? {
            isLive: true,
            roomType: 'party' as const,
            roomId: activeParty._id.toString(),
          }
        : null;

    const decorated = decorate(plain);
    return {
      ...decorated,
      ...stats,
      // Legacy aliases — older screens still read these two names.
      followingCount: stats.following,
      followerCount: stats.followers,
      isFollowing,
      isFollowedBy,
      /** Mutual follow (requirement #2: "Friends = Mutual Follow"). */
      isFriend: isFollowing && isFollowedBy,
      isLive: Boolean(activeStream),
      liveStreamId: activeStream ? activeStream._id.toString() : null,
      liveStream: activeStream || null,
      isInParty: Boolean(activeParty),
      partyRoomId: activeParty ? activeParty._id.toString() : null,
      partyRoom: activeParty || null,
      activeRoom,
      online: Boolean(decorated.online || activeStream || activeParty),
    };
  },

  /**
   * Requirement #2 — the four profile counts.
   *   Friends   = mutual follow
   *   Following = people I follow
   *   Followers = people who follow me
   *   Visitors  = distinct profile viewers in the last 7 days
   */
  async getProfileStats(userId: string) {
    const user = await User.findById(userId).select('following followers');
    if (!user) throw new AppError('User not found', 404);

    const followingIds = (user.following || []).map((id: any) => id.toString());
    const followerIds = new Set((user.followers || []).map((id: any) => id.toString()));
    const friends = followingIds.filter((id) => followerIds.has(id)).length;

    const visitors = await ProfileVisit.countDocuments({ profileId: userId, seen: { $ne: true } });

    return {
      friends,
      following: followingIds.length,
      followers: followerIds.size,
      visitors,
    };
  },

  /**
   * Upsert a visit. Re-visiting bumps the timestamp and resets seen: false,
   * so "Visitors" counts distinct people, not page views, and marks as new.
   */
  async recordVisit(visitorId: string, profileId: string) {
    if (visitorId === profileId) return;
    await ProfileVisit.updateOne(
      { visitorId, profileId },
      { $set: { visitTime: new Date(), seen: false }, $inc: { visitCount: 1 } },
      { upsert: true }
    );
  },

  /** Clear all old visits for this profile so count is 0 and old visitors are removed. */
  async clearVisitors(userId: string) {
    await ProfileVisit.deleteMany({ profileId: userId });
  },

  /** Visitor list, most recent first, carrying `visitTime` for the "2h ago" label. */
  async getVisitors(userId: string, page: number, limit: number) {
    const filter = { profileId: userId };
    const total = await ProfileVisit.countDocuments(filter);

    const visits = await ProfileVisit.find(filter)
      .sort({ visitTime: -1 })
      .skip(getSkip(page, limit))
      .limit(limit)
      .populate('visitorId', CARD_FIELDS);

    const data = visits
      // A visitor who has since deleted their account populates to null.
      .filter((v: any) => v.visitorId)
      .map((v: any) => ({
        ...decorate(v.visitorId.toObject()),
        visitTime: v.visitTime,
        visitCount: v.visitCount,
      }));

    // Mark all existing visits as seen so the unread visitor count becomes 0
    await ProfileVisit.updateMany(
      { profileId: userId, seen: { $ne: true } },
      { $set: { seen: true } }
    ).catch(() => {});

    return { data, total };
  },

  /** Mutual follows — the "Friends" tab. */
  async getFriends(userId: string, page: number, limit: number) {
    const user = await User.findById(userId).select('following followers');
    if (!user) throw new AppError('User not found', 404);

    const followerIds = new Set((user.followers || []).map((id: any) => id.toString()));
    const friendIds = (user.following || [])
      .map((id: any) => id.toString())
      .filter((id: string) => followerIds.has(id));

    const total = friendIds.length;
    const pageIds = friendIds.slice(getSkip(page, limit), getSkip(page, limit) + limit);

    const friends = await User.find({ _id: { $in: pageIds } }).select(CARD_FIELDS);
    const { liveMap, partyMap } = await getActiveRoomStatusMap(friends.map((f) => f._id.toString()));
    const mapped = friends.map((f) => {
      const uidStr = f._id.toString();
      const activeStream = liveMap.get(uidStr) || null;
      const activeParty = partyMap.get(uidStr) || null;
      const base = decorate(f.toObject());
      const isActuallyOnline = isUserSocketOnline(uidStr);
      return {
        ...base,
        online: isActuallyOnline,
        isOnline: isActuallyOnline,
        isLive: Boolean(activeStream),
        liveStreamId: activeStream ? activeStream._id.toString() : null,
        isInParty: Boolean(activeParty),
        partyRoomId: activeParty ? activeParty._id.toString() : null,
      };
    });
    mapped.sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
    return {
      data: mapped,
      total,
    };
  },

  /** Cheap presence write — called from the auth middleware on each request. */
  async touchActivity(userId: string) {
    await User.updateOne({ _id: userId }, { $set: { lastActiveAt: new Date() } });
  },

  async searchUsers(
    query: string,
    requesterId: string,
    page: number = 1,
    limit: number = 20,
    countries?: string[],
    badge?: string
  ) {
    const q = (query || '').trim();
    const hasBadgeFilter = badge && badge !== 'all';
    if (!q && !hasBadgeFilter) return { data: [], total: 0 };

    const filter: any = {
      _id: { $ne: requesterId },
      isBanned: false,
      isDeleted: { $ne: true },
    };

    if (q.length > 0) {
      // Strip prefixes like "id:", "ID:", "#", "@" if present
      const cleanQ = q.replace(/^(id\s*:\s*|#|@)/i, '').trim();
      const term = cleanQ.length > 0 ? cleanQ : q;

      // Regex metacharacters in a user's search box must not become a pattern.
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      const orConditions: any[] = [
        { uid: { $regex: escaped, $options: 'i' } },
        { nickname: { $regex: escaped, $options: 'i' } },
        { username: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
      ];

      if (mongoose.Types.ObjectId.isValid(term) && term.length === 24) {
        orConditions.push({ _id: new mongoose.Types.ObjectId(term) });
      }

      filter.$or = orConditions;
    }

    if (hasBadgeFilter) {
      filter.hostBadge = badge;
    }

    // Requirement #1 — the country filter applies to Discover too.
    const codes = (countries || [])
      .map((c) => c.trim().toUpperCase())
      .filter((c) => /^[A-Z]{2}$/.test(c));
    if (codes.length > 0) filter.country = { $in: codes };

    const total = await User.countDocuments(filter);
    const users = await User.find(filter)
      .select(CARD_FIELDS)
      .sort({ hostBadge: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const { liveMap, partyMap } = await getActiveRoomStatusMap(users.map((u) => u._id.toString()));

    // Attach follower counts + active live/party status
    const data = await Promise.all(
      users.map(async (u) => {
        const followerCount = await User.countDocuments({ followers: u._id });
        const uidStr = u._id.toString();
        const activeStream = liveMap.get(uidStr) || null;
        const activeParty = partyMap.get(uidStr) || null;
        const base = decorate(u.toObject());
        return {
          ...base,
          online: Boolean(base.online || activeStream || activeParty),
          followerCount,
          isLive: Boolean(activeStream),
          liveStreamId: activeStream ? activeStream._id.toString() : null,
          isInParty: Boolean(activeParty),
          partyRoomId: activeParty ? activeParty._id.toString() : null,
        };
      })
    );

    return { data, total };
  },

  async updateProfile(
    userId: string,
    data: {
      nickname?: string;
      avatar?: string;
      cover?: string;
      gender?: 'male' | 'female' | 'other' | 'unspecified';
      birthday?: string;
      bio?: string;
      tags?: string[];
    }
  ) {
    const currentUser = await User.findById(userId);
    if (!currentUser) throw new AppError('User not found', 404);

    // Only copy keys that were actually sent, so an absent field is never
    // written as undefined and blanked out.
    const update: Record<string, unknown> = {};
    for (const key of ['nickname', 'avatar', 'cover', 'bio'] as const) {
      if (data[key] !== undefined) update[key] = data[key];
    }

    // Gender 60-day change limitation
    if (data.gender !== undefined && data.gender !== currentUser.gender) {
      if (currentUser.gender && currentUser.gender !== 'unspecified' && currentUser.genderUpdatedAt) {
        const sixtyDaysMs = 60 * 24 * 60 * 60 * 1000;
        const timeSince = Date.now() - new Date(currentUser.genderUpdatedAt).getTime();
        if (timeSince < sixtyDaysMs) {
          const daysLeft = Math.ceil((sixtyDaysMs - timeSince) / (24 * 60 * 60 * 1000));
          throw new AppError(
            `Gender cannot be changed within 60 days of setting it. Please wait ${daysLeft} day${daysLeft > 1 ? 's' : ''}.`,
            400
          );
        }
      }
      update.gender = data.gender;
      update.genderUpdatedAt = new Date();
    }

    if (data.birthday !== undefined) update.birthday = data.birthday ? new Date(data.birthday) : null;
    if (data.tags !== undefined) update.tags = data.tags.slice(0, 10);

    const user = await User.findByIdAndUpdate(userId, { $set: update }, { new: true });
    if (!user) throw new AppError('User not found', 404);

    return decorate(user.toObject());
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await User.findById(userId).select('+password');
    if (!user) throw new AppError('User not found', 404);
    if (!user.password) throw new AppError('No password set — use OTP login', 400);

    const valid = await comparePassword(currentPassword, user.password);
    if (!valid) throw new AppError('Current password is incorrect', 401);

    user.password = await hashPassword(newPassword);
    await user.save();
  },

  /** Legacy toggle (kept for the old POST/DELETE /:id/follow routes). */
  async followUser(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) throw new AppError('Cannot follow yourself', 400);

    const targetUser = await User.findById(targetUserId);
    if (!targetUser) throw new AppError('User not found', 404);

    const alreadyFollowing = await User.exists({
      _id: currentUserId,
      following: targetUserId,
    });

    return alreadyFollowing
      ? this.unfollow(currentUserId, targetUserId)
      : this.follow(currentUserId, targetUserId);
  },

  /** Explicit FOLLOW — idempotent, never toggles. */
  async follow(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) throw new AppError('Cannot follow yourself', 400);

    await Promise.all([
      User.updateOne(
        { _id: currentUserId },
        { $addToSet: { following: targetUserId } }
      ),
      User.updateOne(
        { _id: targetUserId },
        { $addToSet: { followers: currentUserId } }
      ),
    ]);

    // Send push + in-app notification
    try {
      const [caller, target] = await Promise.all([
        User.findById(currentUserId).select('nickname avatar uid').lean(),
        User.findById(targetUserId).select('following').lean(),
      ]);

      const isMutual = (target as any)?.following?.some((id: any) => id.toString() === currentUserId);
      if (isMutual) {
        notificationService.createNotification({
          userId: targetUserId,
          type: 'friend_request_accepted',
          title: 'Friend Request Accepted 🎉',
          message: `${(caller as any)?.nickname || 'Someone'} followed you back. You are now friends!`,
          senderId: currentUserId,
          senderInfo: {
            nickname: (caller as any)?.nickname,
            avatar: (caller as any)?.avatar,
            uid: (caller as any)?.uid,
          },
          targetUrl: `/user/${currentUserId}`,
        }).catch(() => {});
      } else {
        notificationService.createNotification({
          userId: targetUserId,
          type: 'follower',
          title: 'New Follower 🌟',
          message: `${(caller as any)?.nickname || 'Someone'} started following you`,
          senderId: currentUserId,
          senderInfo: {
            nickname: (caller as any)?.nickname,
            avatar: (caller as any)?.avatar,
            uid: (caller as any)?.uid,
          },
          targetUrl: `/user/${currentUserId}`,
        }).catch(() => {});
      }
    } catch {}

    const [followers, followingCount] = await Promise.all([
      User.countDocuments({ followers: targetUserId }),
      User.countDocuments({ following: targetUserId }),
    ]);
    return { following: true, followers, followingCount };
  },

  /** Explicit UNFOLLOW — idempotent, never toggles. */
  async unfollow(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) throw new AppError('Cannot unfollow yourself', 400);

    await Promise.all([
      User.updateOne(
        { _id: currentUserId },
        { $pull: { following: targetUserId } }
      ),
      User.updateOne(
        { _id: targetUserId },
        { $pull: { followers: currentUserId } }
      ),
    ]);

    const [followers, followingCount] = await Promise.all([
      User.countDocuments({ followers: targetUserId }),
      User.countDocuments({ following: targetUserId }),
    ]);
    return { following: false, followers, followingCount };
  },

  /** Read the real relationship state for the follow button. */
  async followStatus(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) {
      return { following: false, followers: 0, followingCount: 0 };
    }
    const targetUser = await User.findById(targetUserId);
    if (!targetUser) throw new AppError('User not found', 404);

    const isFollowing = !!(await User.exists({
      _id: currentUserId,
      following: targetUserId,
    }));

    const [followers, followingCount] = await Promise.all([
      User.countDocuments({ followers: targetUserId }),
      User.countDocuments({ following: targetUserId }),
    ]);

    return { following: isFollowing, followers, followingCount };
  },

  async getFollowers(userId: string, page: number, limit: number) {
    const counts = await User.findById(userId).select('followers');
    if (!counts) throw new AppError('User not found', 404);

    const user = await User.findById(userId).populate({
      path: 'followers',
      select: CARD_FIELDS,
      options: {
        skip: getSkip(page, limit),
        limit,
      },
    });

    const followerDocs = (user?.followers || []) as any[];
    const { liveMap, partyMap } = await getActiveRoomStatusMap(
      followerDocs.map((f: any) => String(f?._id || f?.id || ''))
    );

    const data = followerDocs.map((f: any) => {
      const obj = f.toObject ? f.toObject() : f;
      const uidStr = String(obj?._id || '');
      const activeStream = liveMap.get(uidStr) || null;
      const activeParty = partyMap.get(uidStr) || null;
      const base = decorate(obj);
      return {
        ...base,
        online: Boolean(base.online || activeStream || activeParty),
        isLive: Boolean(activeStream),
        liveStreamId: activeStream ? activeStream._id.toString() : null,
        isInParty: Boolean(activeParty),
        partyRoomId: activeParty ? activeParty._id.toString() : null,
      };
    });
    return { data, total: counts.followers.length };
  },

  async getFollowing(userId: string, page: number, limit: number) {
    const counts = await User.findById(userId).select('following');
    if (!counts) throw new AppError('User not found', 404);

    const user = await User.findById(userId).populate({
      path: 'following',
      select: CARD_FIELDS,
      options: {
        skip: getSkip(page, limit),
        limit,
      },
    });

    const followingDocs = (user?.following || []) as any[];
    const { liveMap, partyMap } = await getActiveRoomStatusMap(
      followingDocs.map((f: any) => String(f?._id || f?.id || ''))
    );

    const data = followingDocs.map((f: any) => {
      const obj = f.toObject ? f.toObject() : f;
      const uidStr = String(obj?._id || '');
      const activeStream = liveMap.get(uidStr) || null;
      const activeParty = partyMap.get(uidStr) || null;
      const base = decorate(obj);
      return {
        ...base,
        online: Boolean(base.online || activeStream || activeParty),
        isLive: Boolean(activeStream),
        liveStreamId: activeStream ? activeStream._id.toString() : null,
        isInParty: Boolean(activeParty),
        partyRoomId: activeParty ? activeParty._id.toString() : null,
      };
    });
    return { data, total: counts.following.length };
  },

  /**
   * Permanent account deletion with cascading cleanup.
   *
   * Requires re-authentication: either the account password or a fresh Firebase
   * ID token (phone OTP) proving phone ownership.
   *
   * Cascade plan (no orphaned references):
   * 1. End the user's active live streams.
   * 2. Delete user-owned moments + their Cloudinary media.
   * 3. Delete chats the user is a participant of + all messages in them.
   * 4. Delete notifications, contact messages, reports authored, purchase/withdraw/sell/agent orders.
   * 5. Remove the user from every other user's followers/following arrays.
   * 6. Anonymize transaction ledger references (kept for audit).
   * 7. Delete the Firebase Auth user (graceful if absent).
   * 8. Delete the Mongo user document.
   */
  async deleteAccount(userId: string, reauth: { password?: string; idToken?: string }) {
    const user = await User.findById(userId).select('+password');
    if (!user) throw new AppError('User not found', 404);

    // ── Re-authentication ────────────────────────────────────────
    let reauthed = false;
    if (reauth.password && user.password) {
      reauthed = await comparePassword(reauth.password, user.password);
    } else if (reauth.idToken) {
      const decoded = await getFirebaseApp()?.auth().verifyIdToken(reauth.idToken);
      if (decoded && decoded.phone_number && decoded.phone_number === user.phone) {
        reauthed = true;
      }
    }
    if (!reauthed) throw new AppError('Re-authentication required', 401);

    // ── Cascade cleanup ──────────────────────────────────────────
    // 1. End active live streams
    await LiveStream.updateMany(
      { hostId: userId, status: 'live' },
      { $set: { status: 'ended', endedAt: new Date(), viewerCount: 0 } }
    );

    // 2. Moments + media
    const moments = await Moment.find({ userId });
    for (const moment of moments) {
      for (const url of moment.media || []) {
        try {
          await uploadService.deleteFile(uploadService.getPublicIdFromUrl(url));
        } catch {
          // best-effort media cleanup
        }
      }
    }
    await Moment.deleteMany({ userId });
    await Moment.updateMany(
      { likes: userId },
      { $pull: { likes: userId } }
    );
    await Moment.updateMany(
      { 'comments.userId': userId },
      { $pull: { comments: { userId } } }
    );

    // 3. Chats + messages
    const chatIds = await Chat.find({ participants: userId }).distinct('_id');
    if (chatIds.length > 0) {
      await ChatMessage.deleteMany({ chatId: { $in: chatIds } });
      await Chat.deleteMany({ _id: { $in: chatIds } });
    }

    // 4. Owned records
    await Notification.deleteMany({ userId });
    await ContactMessage.deleteMany({ userId });
    await Report.deleteMany({ reporterId: userId });
    await Report.updateMany({ reviewedBy: userId }, { $set: { reviewedBy: null } });
    await PurchaseOrder.deleteMany({ userId });
    await WithdrawalRequest.deleteMany({ userId });
    await SellRequest.deleteMany({ userId });
    await AgentPurchaseOrder.deleteMany({ agentId: userId });
    // Agency cleanup: if the user owns an agency, detach their hosted users
    const ownedAgencies = await Agency.find({ agentId: userId }).distinct('_id');
    if (ownedAgencies.length > 0) {
      await User.updateMany(
        { agencyId: { $in: ownedAgencies } },
        { $unset: { agencyId: 1 } }
      );
      await Agency.deleteMany({ _id: { $in: ownedAgencies } });
    }
    // Rooms owned by the user
    await Room.deleteMany({ ownerId: userId });

    // 4b. Profile-visit rows, in both directions
    await ProfileVisit.deleteMany({ $or: [{ visitorId: userId }, { profileId: userId }] });

    // 5. Remove from everyone's follow arrays (no broken references)
    await User.updateMany(
      { followers: userId },
      { $pull: { followers: userId } }
    );
    await User.updateMany(
      { following: userId },
      { $pull: { following: userId } }
    );

    // 6. Anonymize the audit/ledger references — transactions stay for records
    await Transaction.updateMany(
      { userId },
      { $set: { userId: null } }
    );

    // 7. Delete Firebase Auth account (graceful — the user may be Google-only or legacy)
    try {
      const app = getFirebaseApp();
      if (app) {
        const firebaseUser = await app.auth().getUserByPhoneNumber(user.phone).catch(() => null);
        if (firebaseUser) await app.auth().deleteUser(firebaseUser.uid);
      }
    } catch (e) {
      console.warn('[DeleteAccount] Firebase cleanup skipped:', (e as Error).message);
    }

    // 8. Delete the Mongo user
    await User.deleteOne({ _id: userId });

    return { deleted: true };
  },

  /**
   * Fans Contribution Ranking for a target user/host.
   * Aggregates completed gift_send & call_payment amounts directed to `targetIdOrUid`
   * within Today, Last 7 Days, or Monthly (Bangladesh timezone).
   */
  async getContributionRanking(
    targetIdOrUid: string,
    period: 'today' | '7days' | 'monthly' | 'all' = 'today',
    viewerId?: string,
    limit: number = 50
  ) {
    let targetUser: any = null;
    if (mongoose.Types.ObjectId.isValid(targetIdOrUid)) {
      targetUser = await User.findById(targetIdOrUid)
        .select('_id uid nickname avatar isDeleted')
        .lean();
    }
    if (!targetUser) {
      targetUser = await User.findOne({ uid: targetIdOrUid })
        .select('_id uid nickname avatar isDeleted')
        .lean();
    }
    if (!targetUser || targetUser.isDeleted) {
      throw new AppError('User not found', 404);
    }

    const todayBounds = getBangladeshDayBounds();
    let start: Date | null = null;
    let end: Date | null = null;
    if (period === '7days') {
      start = new Date(todayBounds.start.getTime() - 6 * 24 * 60 * 60 * 1000);
      end = todayBounds.end;
    } else if (period === 'monthly') {
      const monthBounds = getBangladeshMonthBounds();
      start = monthBounds.start;
      end = monthBounds.end;
    } else if (period === 'today') {
      start = todayBounds.start;
      end = todayBounds.end;
    }

    const matchStage: Record<string, any> = {
      targetId: targetUser._id,
      userId: { $ne: targetUser._id },
      type: { $in: ['gift_send', 'call_payment'] },
      status: 'completed',
    };
    if (start && end) {
      matchStage.createdAt = { $gte: start, $lt: end };
    }

    const aggRows = await Transaction.aggregate([
      {
        $match: matchStage,
      },
      {
        $group: {
          _id: '$userId',
          giftAmount: {
            $sum: {
              $cond: [{ $eq: ['$type', 'gift_send'] }, '$amount', 0],
            },
          },
          callContribution: {
            $sum: {
              $cond: [{ $eq: ['$type', 'call_payment'] }, '$amount', 0],
            },
          },
          todayGiftAmount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$type', 'gift_send'] },
                    { $gte: ['$createdAt', todayBounds.start] },
                  ],
                },
                '$amount',
                0,
              ],
            },
          },
          todayCallContribution: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$type', 'call_payment'] },
                    { $gte: ['$createdAt', todayBounds.start] },
                  ],
                },
                '$amount',
                0,
              ],
            },
          },
          lastContributedAt: { $max: '$createdAt' },
        },
      },
      {
        $project: {
          contribution: {
            $multiply: [{ $add: ['$giftAmount', '$callContribution'] }, 0.7],
          },
          todayContribution: {
            $multiply: [{ $add: ['$todayGiftAmount', '$todayCallContribution'] }, 0.7],
          },
          lastContributedAt: 1,
        },
      },
      { $match: { contribution: { $gt: 0 } } },
      { $sort: { contribution: -1, lastContributedAt: 1 } },
    ]);

    const contributorIds = aggRows.map((r) => r._id).filter(Boolean);
    const activeUsers = contributorIds.length
      ? await User.find({ _id: { $in: contributorIds }, isDeleted: { $ne: true } })
          .select('_id')
          .lean()
      : [];
    const validIdSet = new Set(activeUsers.map((u: any) => String(u._id)));
    const validRows = aggRows.filter((r) => r._id && validIdSet.has(String(r._id)));

    const totalParticipants = validRows.length;
    const hasTodayContributors = validRows.some((r) => (r.todayContribution || 0) > 0);

    const me: { rank: number | null; score: number } = { rank: null, score: 0 };
    let viewerDoc: { nickname?: string; avatar?: string } | null = null;
    if (viewerId) {
      const idx = validRows.findIndex((r) => String(r._id) === String(viewerId));
      if (idx !== -1) {
        me.rank = idx + 1;
        me.score = Math.round(validRows[idx].contribution);
      }
      viewerDoc = await User.findById(viewerId).select('nickname avatar').lean();
    }

    const myContribution = {
      rank: me.rank,
      totalCoinsEarnedByHost: me.score,
      username: viewerDoc?.nickname ?? null,
      avatar: viewerDoc?.avatar ?? null,
    };

    const clampedLimit = Math.min(100, Math.max(1, limit || 50));
    const topSlice = validRows.slice(0, clampedLimit);
    const topIds = topSlice.map((r) => r._id);

    const hydratedUsers = topIds.length
      ? await User.find({ _id: { $in: topIds } })
          .select(CARD_FIELDS)
          .lean()
      : [];
    const userMap = new Map<string, any>();
    for (const u of hydratedUsers as any[]) {
      userMap.set(String(u._id), u);
    }

    const rows = topSlice
      .map((row, index) => {
        const userDoc = userMap.get(String(row._id));
        if (!userDoc) return null;
        return {
          rank: index + 1,
          score: Math.round(row.contribution),
          user: decorate(userDoc),
        };
      })
      .filter((r): r is { rank: number; score: number; user: ReturnType<typeof decorate> } => Boolean(r));

    return {
      targetUser: {
        _id: targetUser._id,
        uid: targetUser.uid,
        nickname: targetUser.nickname,
        avatar: targetUser.avatar,
      },
      period,
      totalParticipants,
      rows,
      top3: rows.slice(0, 3),
      me,
      myContribution,
      hasTodayContributors,
    };
  },
};
