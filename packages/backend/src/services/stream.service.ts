import { LiveStream, User, WatchHistory, Agency } from '../models';
import { AppError } from '../middleware/errorHandler';
import { generateAgoraToken, generateChannelName } from '../config/agora';
import { getSkip } from '../utils/pagination';
import { notificationService } from './notification.service';
import crypto from 'crypto';
import mongoose from 'mongoose';

import { calculateWealthLevel, calculateLiveLevel } from '../utils/userLevels';

const HEARTBEAT_STALE_MS = 180_000; // 3 minutes grace window prevents premature reaping of active streams
const REAP_INTERVAL_MS = 30_000;

let reaperStarted = false;

/**
 * End any live sessions whose host app has gone silent (no heartbeat)
 * past the stale window. This is the self-healing guard that prevents
 * "still live after leaving" (#22) and duplicate cards (#23) when a host's
 * client dies without calling endStream.
 */
async function reapStaleStreams(filter: any = {}): Promise<void> {
  const staleBefore = new Date(Date.now() - HEARTBEAT_STALE_MS);

  // Exempt hosts/streams actively participating in a PK Battle so switching to shared PK channel never triggers stale reaping
  let activePkStreamIds: mongoose.Types.ObjectId[] = [];
  let activePkHostIds: mongoose.Types.ObjectId[] = [];
  try {
    const { PkBattle } = await import('../models');
    const activeBattles: any[] = await PkBattle.find({
      status: { $in: ['pending', 'active'] },
    })
      .select('streamIdA streamIdB teamA teamB participants.userId participants.streamId')
      .lean();
    const sSet = new Set<string>();
    const hSet = new Set<string>();
    for (const b of activeBattles) {
      if (b.streamIdA) sSet.add(b.streamIdA.toString());
      if (b.streamIdB) sSet.add(b.streamIdB.toString());
      for (const uid of b.teamA || []) if (uid) hSet.add(uid.toString());
      for (const uid of b.teamB || []) if (uid) hSet.add(uid.toString());
      for (const p of b.participants || []) {
        if (p?.userId) hSet.add(p.userId.toString());
        if (p?.streamId && mongoose.Types.ObjectId.isValid(p.streamId)) sSet.add(p.streamId.toString());
      }
    }
    activePkStreamIds = Array.from(sSet)
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    activePkHostIds = Array.from(hSet)
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
  } catch {}

  const pkExclusion: any = {};
  if (activePkStreamIds.length > 0) {
    pkExclusion._id = { $nin: activePkStreamIds };
  }
  if (activePkHostIds.length > 0) {
    pkExclusion.hostId = { $nin: activePkHostIds };
  }

  const res = await LiveStream.updateMany(
    { ...filter, ...pkExclusion, status: 'live', heartbeatAt: { $lt: staleBefore } },
    { $set: { status: 'ended', endedAt: new Date(), viewerCount: 0, viewers: [] } }
  );
  if (res.modifiedCount > 0) {
    console.log(`[stream] ended ${res.modifiedCount} stale live session(s)`);
  }
}

/** Bound stale-session cleanup even when no feed is being fetched. */
export function startStreamReaper(): void {
  if (reaperStarted) return;
  reaperStarted = true;
  setInterval(() => {
    reapStaleStreams().catch((err) => console.error('[stream] reaper error:', err?.message));
  }, REAP_INTERVAL_MS);
}

const staleBeforeDate = () => new Date(Date.now() - HEARTBEAT_STALE_MS);

/** Host fields every stream card needs, incl. country flag + presence dot + premium badges. */
const HOST_FIELDS =
  'uid nickname avatar level isAgent isDiamondSeller diamondSellerBadge role sellerType coins diamonds wealthExp liveExp liveStreamSeconds liveStreamMinutes equippedBadge equippedFrame verification country lastActiveAt wealthLevel liveLevel isVip hasPurchasedDiamonds hostBadge hostBadgeType hostBadgeAssignedAt gender';

/**
 * Requirement #1 — country filter.
 *
 * `undefined` / empty / ['ALL'] means "All countries" and adds no constraint.
 * Codes are normalised to uppercase ISO alpha-2 and deduped, so
 * `?country=bd,IN,bd` filters on BD and IN.
 */
function buildCountryFilter(countries?: string[]): Record<string, unknown> {
  if (!countries || countries.length === 0) return {};
  const codes = [
    ...new Set(
      countries
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^[A-Z]{2}$/.test(c))
    ),
  ];
  if (codes.length === 0) return {};
  return { country: { $in: codes } };
}

/**
 * Map a populated LiveStream doc into a client-safe DTO:
 * - `thumbnail`: cover, else the host's avatar (so cards never render bare).
 * - `viewerCount`: clamped ≥ 0 (legacy negatives are never served).
 * - omits the `viewers` tracking array.
 */
const toStreamDTO = (doc: any) => {
  const host = doc.hostId && typeof doc.hostId === 'object' ? doc.hostId : null;
  const dto = doc.toObject ? doc.toObject() : { ...doc };
  if (host) {
    const rawHost = typeof host.toObject === 'function' ? host.toObject() : host;
    const wealthExp = Math.max(0, rawHost?.wealthExp || 0);
    const wealthLevel = calculateWealthLevel(wealthExp).level;
    const liveStreamSeconds = rawHost?.liveStreamSeconds || 0;
    const liveStreamMinutes = rawHost?.liveStreamMinutes || Math.floor(liveStreamSeconds / 60);
    const liveExp = Math.max(0, rawHost?.liveExp || 0);
    const liveLevel = calculateLiveLevel(liveExp).level;
    const level = Math.max(wealthLevel, liveLevel, 1);

    dto.hostId = {
      ...rawHost,
      wealthLevel,
      liveLevel,
      liveStreamSeconds,
      liveStreamMinutes,
      level,
      hostBadge: rawHost.hostBadge || 'none',
      hostBadgeType: rawHost.hostBadgeType || 'none',
      isVip: Boolean(rawHost.isVip || rawHost.hasPurchasedDiamonds || (rawHost.diamonds && rawHost.diamonds > 0)),
    };
    dto.host = dto.hostId;
  }
  dto.thumbnail = dto.cover || host?.avatar || '';
  dto.viewerCount = Math.max(0, dto.viewerCount ?? 0);
  delete dto.viewers;
  return dto;
};

export const streamService = {
  async getFeed(
    tab: string = 'newest',
    type?: string,
    category?: string,
    page: number = 1,
    limit: number = 20,
    countries?: string[],
    hostBadge?: string
  ) {
    const countryFilter = buildCountryFilter(countries);

    const filter: any = { status: 'live', heartbeatAt: { $gte: staleBeforeDate() }, ...countryFilter };

    if (type) filter.type = type;
    if (category) filter.category = category;

    // Safety layer: one active session per host — keep only the most recent per hostId.
    const match: any = { status: 'live', heartbeatAt: { $gte: staleBeforeDate() }, ...countryFilter };
    if (type) match.type = type;
    if (category) match.category = category;

    // End sessions whose host went silent (crashed / closed without ending) so
    // they no longer appear as "live".
    await reapStaleStreams(match);

    const dedupedIds = await LiveStream.aggregate([
      { $match: match },
      { $sort: { startedAt: -1 } },
      { $group: { _id: '$hostId', latest: { $first: '$_id' } } },
      { $project: { _id: 0, latest: 1 } },
    ]);
    const idSet = new Set(dedupedIds.map((d) => d.latest.toString()));

    let sort: any = { startedAt: -1 };
    if (tab === 'popular' || tab === 'explore' || tab === 'foryou') sort = { viewerCount: -1, startedAt: -1 };

    // Fetch all active live streams to allow badge filtering & priority sorting
    const all = await LiveStream.find({ _id: { $in: [...idSet] }, ...filter })
      .populate('hostId', HOST_FIELDS)
      .sort(sort);

    // Filter by hostBadge if requested (e.g. 'alpha' or 'aurora')
    const filtered = (hostBadge && hostBadge !== 'all')
      ? all.filter((s: any) => {
          const hBadge = (s.hostId as any)?.hostBadge;
          return hBadge === hostBadge;
        })
      : all;

    // Premium search / feed priority: Alpha and Aurora hosts get a priority score
    const getPriorityScore = (s: any): number => {
      const badge = (s.hostId as any)?.hostBadge;
      if (badge === 'alpha' || badge === 'aurora') return 2;
      return 0;
    };

    const sorted = filtered.sort((a: any, b: any) => {
      const pDiff = getPriorityScore(b) - getPriorityScore(a);
      if (pDiff !== 0 && !hostBadge) return pDiff; // Boost premium hosts to the top
      if (tab === 'foryou') {
        const scoreA = Math.max(0, a.viewerCount) * 2 + Math.max(0, (a as any).likes || 0);
        const scoreB = Math.max(0, b.viewerCount) * 2 + Math.max(0, (b as any).likes || 0);
        return (scoreB - scoreA) || (b.startedAt.getTime() - a.startedAt.getTime());
      }
      if (tab === 'popular' || tab === 'explore') {
        return (Math.max(0, b.viewerCount) - Math.max(0, a.viewerCount)) || (b.startedAt.getTime() - a.startedAt.getTime());
      }
      return b.startedAt.getTime() - a.startedAt.getTime();
    });

    const total = sorted.length;
    const data = sorted.slice(getSkip(page, limit), getSkip(page, limit) + limit).map(toStreamDTO);

    return { data, total };
  },

  /**
   * Distinct countries with a live host right now, each with its stream count,
   * ordered busiest first — so the filter bar only ever offers chips that
   * return results.
   */
  async getLiveCountries() {
    try {
      const rows = await LiveStream.aggregate([
        { $match: { status: 'live', heartbeatAt: { $gte: staleBeforeDate() }, country: { $nin: ['', null] } } },
        { $group: { _id: '$country', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]);
      return rows.map((r) => ({ code: r._id as string, count: r.count as number }));
    } catch (err) {
      console.error('[stream] getLiveCountries error:', err);
      return [];
    }
  },

  async getFollowFeed(userId: string, page: number, limit: number, countries?: string[]) {
    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    const match: any = {
      status: 'live',
      heartbeatAt: { $gte: staleBeforeDate() },
      hostId: { $in: user.following },
      ...buildCountryFilter(countries),
    };

    // End stale followed streams so they drop out of the feed.
    await reapStaleStreams(match);

    // Dedupe by host — one card per followed host, keep the most recent live.
    const deduped = await LiveStream.aggregate([
      { $match: match },
      { $sort: { startedAt: -1 } },
      { $group: { _id: '$hostId', latest: { $first: '$_id' } } },
      { $project: { _id: 0, latest: 1 } },
    ]);
    const idSet = deduped.map((d) => d.latest.toString());

    const total = idSet.length;

    const streams = await LiveStream.find({
      _id: { $in: idSet },
      status: 'live',
      heartbeatAt: { $gte: staleBeforeDate() },
      ...buildCountryFilter(countries),
    })
      .populate('hostId', HOST_FIELDS)
      .sort({ startedAt: -1 })
      .skip(getSkip(page, limit))
      .limit(limit);

    return { data: streams.map(toStreamDTO), total };
  },

  /** The current user's active live session (if any) — for the FAB/Go Live guard. */
  async getMyActiveStream(hostId: string) {
    const stream = await LiveStream.findOne({ hostId, status: 'live' }).populate('hostId', HOST_FIELDS);
    return stream ? toStreamDTO(stream) : null;
  },

  /** Check if any specific user currently has an active live stream. */
  async getUserActiveStream(hostId: string) {
    const stream = await LiveStream.findOne({ hostId, status: 'live' }).populate('hostId', HOST_FIELDS);
    return stream ? toStreamDTO(stream) : null;
  },

  async createStream(hostId: string, data: { title: string; cover?: string; type: 'video' | 'voice' | 'game'; category: string }) {
    // One host = one live session. End any previous live stream for this host
    // and credit any completed streaming duration.
    try {
      const prevStreams = await LiveStream.find({ hostId, status: 'live' });
      for (const prev of prevStreams) {
        const endedAt = new Date();
        prev.status = 'ended';
        prev.endedAt = endedAt;
        prev.viewerCount = 0;
        prev.viewers = [];
        await prev.save();
        const durationSec = Math.max(0, Math.floor((endedAt.getTime() - new Date(prev.startedAt).getTime()) / 1000));
        if (durationSec > 0) {
          const hostDoc = await User.findById(hostId);
          if (hostDoc) {
            const newSec = (hostDoc.liveStreamSeconds || 0) + durationSec;
            const newMin = Math.floor(newSec / 60);
            hostDoc.liveStreamSeconds = newSec;
            hostDoc.liveStreamMinutes = newMin;
            await hostDoc.save();
          }
        }
      }
    } catch {}

    const agoraChannel = generateChannelName(hostId);
    // Wildcard publisher token (uid 0) — valid for whatever uid the host's client joins with.
    const agoraToken = generateAgoraToken(agoraChannel, 0, 'publisher');

    // Denormalise the host's country so the feed filter stays a single
    // indexed match instead of a per-request join.
    const host = await User.findById(hostId).select('country gender');
    if (!host) throw new AppError('Host not found', 404);
    if (!host.gender || host.gender === 'unspecified') {
      throw new AppError('Gender selection is mandatory before going live. Please select your gender in profile.', 400);
    }

    const stream = await LiveStream.create({
      hostId,
      title: data.title,
      cover: data.cover || '',
      type: data.type,
      category: data.category || 'talk',
      country: host?.country || '',
      sessionId: crypto.randomUUID(),
      agoraChannel,
      agoraToken,
      heartbeatAt: new Date(),
    });

    const populated = await stream.populate('hostId', HOST_FIELDS);

    // Notify followers and agency members about the new live stream
    try {
      User.findById(hostId)
        .select('followers nickname avatar agencyId')
        .lean()
        .then(async (hostDoc: any) => {
          if (!hostDoc) return;
          const notifiedUserIds = new Set<string>();

          // 1. Notify followers
          if (hostDoc.followers && hostDoc.followers.length > 0) {
            for (const followerId of hostDoc.followers) {
              const fIdStr = followerId.toString();
              if (fIdStr === hostId) continue;
              notifiedUserIds.add(fIdStr);
              notificationService
                .createNotification({
                  userId: fIdStr,
                  type: 'live_started',
                  title: '🔴 Live Stream Started',
                  message: `${hostDoc.nickname || 'Someone you follow'} is now live: "${data.title}"`,
                  senderId: hostId,
                  senderInfo: {
                    nickname: hostDoc.nickname,
                    avatar: hostDoc.avatar,
                  },
                  targetUrl: `/stream/${stream._id}`,
                  data: { streamId: stream._id.toString() },
                })
                .catch(() => {});
            }
          }

          // 2. Notify Agency members & Agent
          if (hostDoc.agencyId) {
            try {
              const agency = await Agency.findById(hostDoc.agencyId).select('agentId hosts name').lean();
              if (agency) {
                const agencyTargetIds = new Set<string>();
                if (agency.agentId) agencyTargetIds.add(agency.agentId.toString());
                if (Array.isArray(agency.hosts)) {
                  agency.hosts.forEach((h: any) => agencyTargetIds.add(h.toString()));
                }
                for (const targetId of agencyTargetIds) {
                  if (targetId === hostId || notifiedUserIds.has(targetId)) continue;
                  notifiedUserIds.add(targetId);
                  notificationService
                    .createNotification({
                      userId: targetId,
                      type: 'live_started',
                      title: `🏢 Agency Live: ${hostDoc.nickname || 'Host'}`,
                      message: `${hostDoc.nickname || 'Host'} from your agency has started a live stream: "${data.title}"`,
                      senderId: hostId,
                      senderInfo: {
                        nickname: hostDoc.nickname,
                        avatar: hostDoc.avatar,
                      },
                      targetUrl: `/stream/${stream._id}`,
                      data: { streamId: stream._id.toString(), isAgency: 'true' },
                    })
                    .catch(() => {});
                }
              }
            } catch {}
          }
        })
        .catch(() => {});
    } catch {}

    try {
      const { getIO } = await import('../socket');
      getIO().emit('user:live-status', {
        userId: hostId,
        isLive: true,
        streamId: stream._id.toString(),
        liveStream: {
          _id: stream._id.toString(),
          title: stream.title,
          cover: stream.cover,
          viewerCount: stream.viewerCount,
        },
      });
    } catch {}

    return toStreamDTO(populated);
  },

  /** Host heartbeat — keeps the session fresh while the host app is alive. */
  async heartbeat(streamId: string, userId: string) {
    const stream = await LiveStream.findOne({ _id: streamId, hostId: userId, status: 'live' });
    if (!stream) throw new AppError('Stream not found or not authorized', 404);
    stream.heartbeatAt = new Date();
    await stream.save();
    return stream;
  },

  async getStream(streamId: string) {
    const stream = await LiveStream.findById(streamId)
      .populate('hostId', HOST_FIELDS);
    if (!stream) throw new AppError('Stream not found', 404);
    return toStreamDTO(stream);
  },

  async getViewers(streamId: string) {
    const stream = await LiveStream.findById(streamId)
      .populate('viewers', 'uid nickname avatar level wealthLevel liveLevel wealthExp liveExp liveStreamSeconds liveStreamMinutes equippedBadge equippedFrame isVip hasPurchasedDiamonds noble diamonds coins exp')
      .lean();
    if (!stream) throw new AppError('Stream not found', 404);
    return (stream.viewers || []).map((v: any) => {
      const isVip = Boolean(v.isVip || v.hasPurchasedDiamonds || v.noble || (v.diamonds && v.diamonds > 0));
      const wealthExp = Math.max(0, v.wealthExp || 0);
      const wealthLevel = calculateWealthLevel(wealthExp).level;
      const liveStreamSeconds = v.liveStreamSeconds || 0;
      const liveStreamMinutes = v.liveStreamMinutes || Math.floor(liveStreamSeconds / 60);
      const liveExp = Math.max(0, v.liveExp || 0);
      const liveLevel = calculateLiveLevel(liveExp).level;
      const level = Math.max(wealthLevel, liveLevel, 1);
      return {
        userId: v._id?.toString() || v.uid,
        nickname: v.nickname || 'Viewer',
        avatar: v.avatar || '',
        level,
        wealthLevel,
        liveLevel,
        liveStreamSeconds,
        liveStreamMinutes,
        isVip,
        noble: v.noble,
        equippedBadge: v.equippedBadge,
        equippedFrame: v.equippedFrame,
        diamonds: v.diamonds || 0,
        coins: v.coins || 0,
      };
    });
  },

  async joinStream(streamId: string, userId: string) {
    const stream = await LiveStream.findById(streamId);
    if (!stream) throw new AppError('Stream not found', 404);

    const isHost = stream.hostId.toString() === userId;

    // Self-heal / Reconnect for the host:
    // If the host is returning to their own stream, revive or refresh it so browser refresh /
    // transient network drop or reaper does not lock them out with "Stream has ended".
    if (isHost) {
      const now = Date.now();
      const lastActive = Math.max(
        stream.heartbeatAt ? new Date(stream.heartbeatAt).getTime() : 0,
        stream.endedAt ? new Date(stream.endedAt).getTime() : 0,
        stream.startedAt ? new Date(stream.startedAt).getTime() : 0
      );
      const RECOVERY_WINDOW_MS = 15 * 60 * 1000; // 15 minutes grace window

      if (stream.status !== 'live' && (now - lastActive < RECOVERY_WINDOW_MS)) {
        stream.status = 'live';
        stream.endedAt = undefined as any;
        stream.heartbeatAt = new Date();
        await stream.save();
      } else if (stream.status === 'live') {
        stream.heartbeatAt = new Date();
        await stream.save();
      }
    }

    if (stream.status !== 'live') throw new AppError('Stream has ended', 400);

    // Don't count host as a viewer when joining their own stream
    if (!isHost) {
      // Idempotent: a viewer is counted only once (re-joins / retries don't inflate).
      await LiveStream.updateOne(
        { _id: streamId, viewers: { $ne: userId } },
        { $addToSet: { viewers: userId }, $inc: { viewerCount: 1, totalViewers: 1 } }
      );

      // Record in WatchHistory
      WatchHistory.findOneAndUpdate(
        {
          userId: new mongoose.Types.ObjectId(userId),
          type: 'live',
          targetId: stream._id,
        },
        {
          $set: {
            title: stream.title || 'Live Stream',
            cover: stream.cover || '',
            hostId: stream.hostId,
            watchedAt: new Date(),
          },
        },
        { upsert: true, new: true }
      ).catch(() => {});
    }

    // Partition Agora UIDs cleanly so PK cross-channel subscribers can subscribe ONLY to the
    // opponent host (100k..999k) and isolate opponent co-speaker guests (2M..9.99M) to their own side.
    const uid = isHost
      ? Math.floor(Math.random() * 900000) + 100000
      : Math.floor(Math.random() * 8000000) + 2000000;
    const token = generateAgoraToken(stream.agoraChannel, uid, 'publisher');
    const updated = await LiveStream.findById(streamId).select('viewerCount');
    const viewerCount = Math.max(0, updated?.viewerCount ?? 0);

    try {
      const { getIO } = await import('../socket');
      getIO()?.to(`stream:${streamId}`).emit('stream:viewer-count', { count: viewerCount });
    } catch {}

    return { token, channel: stream.agoraChannel, isHost, uid, viewerCount };
  },

  async leaveStream(streamId: string, userId?: string) {
    if (userId) {
      // Idempotent per-viewer decrement — remove from the set and decrement
      // only when the user is actually in `viewers` (prevents duplicate usersLeft on double disconnect).
      await LiveStream.updateOne(
        { _id: streamId, viewers: userId, viewerCount: { $gt: 0 } },
        { $pull: { viewers: userId }, $inc: { viewerCount: -1, usersLeft: 1 } }
      );
    } else {
      // Legacy path (no viewer id) — guarded decrement.
      await LiveStream.updateOne(
        { _id: streamId, viewerCount: { $gt: 0 } },
        { $inc: { viewerCount: -1, usersLeft: 1 } }
      );
    }

    try {
      const currentStream = await LiveStream.findById(streamId).select('viewerCount usersLeft').lean();
      const count = Math.max(0, currentStream?.viewerCount ?? 0);
      const { getIO } = await import('../socket');
      getIO()?.to(`stream:${streamId}`).emit('stream:viewer-count', {
        count,
        usersLeft: currentStream?.usersLeft ?? 0,
      });
    } catch {}
  },

  async endStream(streamId: string, hostId: string) {
    const stream = await LiveStream.findOne({ _id: streamId, hostId });
    if (!stream) throw new AppError('Stream not found or not authorized', 404);

    const endedAt = new Date();
    stream.status = 'ended';
    stream.endedAt = endedAt;
    stream.viewerCount = 0;
    stream.viewers = [];
    await stream.save();

    // Calculate duration in seconds and credit to host (for Agency/Bonus metrics; Live Level is gift-based)
    const durationSeconds = Math.max(0, Math.floor((endedAt.getTime() - new Date(stream.startedAt).getTime()) / 1000));
    if (durationSeconds > 0) {
      try {
        const host = await User.findById(hostId);
        if (host) {
          const newSeconds = (host.liveStreamSeconds || 0) + durationSeconds;
          const newMinutes = Math.floor(newSeconds / 60);
          host.liveStreamSeconds = newSeconds;
          host.liveStreamMinutes = newMinutes;
          await host.save();

          // Credit live hours and live count to Agency (if host is in an agency or is an agency owner/agent)
          try {
            const { Agency } = await import('../models/Agency');
            let targetAgency: any = null;
            if (host.agencyId) {
              targetAgency = await Agency.findById(host.agencyId);
            }
            if (!targetAgency) {
              targetAgency = await Agency.findOne({ agentId: host._id });
            }
            if (targetAgency) {
              const durHours = durationSeconds / 3600;
              await Agency.updateOne(
                { _id: targetAgency._id },
                {
                  $inc: {
                    totalLiveHours: Math.round(durHours * 100) / 100,
                    totalLiveStreams: 1,
                  },
                }
              );
            }
          } catch (agencyErr) {
            console.error('[stream] Error updating agency live stream stats:', agencyErr);
          }
        }
      } catch (err) {
        console.error('[stream] Error updating host live stream duration:', err);
      }
    }

    try {
      const { getIO } = await import('../socket');
      // Broadcast stream:ended directly to all viewers in the room so minimized & full players close immediately
      getIO().to(`stream:${streamId}`).emit('stream:ended', {
        streamId,
        endedAt,
      });
      getIO().emit('user:live-status', {
        userId: hostId,
        isLive: false,
        streamId,
      });
    } catch {}

    return toStreamDTO(stream);
  },

  /** §4.11 — host earnings for a specific stream session */
  async getHostEarning(streamId: string, hostId: string) {
    const stream = await LiveStream.findById(streamId).lean();
    if (!stream) throw new AppError('Stream not found', 404);
    if ((stream.hostId as any).toString() !== hostId) {
      throw new AppError('Not authorised', 403);
    }

    // Pull all gift transactions credited to this host during the session window
    const { Transaction } = await import('../models');
    const start = stream.startedAt;
    const end = stream.endedAt || new Date();

    const txns = await (Transaction as any).find({
      userId: hostId,
      type: 'credit',
      sourceType: 'live',
      createdAt: { $gte: start, $lte: end },
    }).lean();

    const totalDiamonds = txns.reduce((s: number, t: any) => s + (t.amount || 0), 0);

    return {
      streamId,
      totalViewers: stream.totalViewers,
      totalDiamonds,
      transactions: txns,
      startedAt: stream.startedAt,
      endedAt: stream.endedAt,
    };
  },
};
