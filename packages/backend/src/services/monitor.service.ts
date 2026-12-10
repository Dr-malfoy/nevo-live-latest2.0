import mongoose from 'mongoose';
import { CoinDiamondGrantLog, GrantSource, Transaction, User } from '../models';

let backfillPromise: Promise<void> | null = null;

async function backfillHistoricalGrants(): Promise<void> {
  try {
    const txs = await Transaction.find({
      status: 'completed',
      $or: [
        { type: 'transfer', description: /^(Transfer from admin|Deducted by admin)/i },
        { type: 'recharge', amount: { $gt: 0 } },
        { type: 'agent_recharge', amount: { $gt: 0 } },
        { type: 'host_bonus', amount: { $gt: 0 } },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    if (txs.length === 0) return;

    const candidateKeys = txs.map((t: any) => `backfill:tx:${String(t._id)}`);
    const [existingKeyDocs, recentLiveLogs] = await Promise.all([
      CoinDiamondGrantLog.find({ idempotencyKey: { $in: candidateKeys } })
        .select('idempotencyKey')
        .lean(),
      CoinDiamondGrantLog.find({
        idempotencyKey: { $not: /^backfill:tx:/ },
      })
        .select('receiverId currency amount createdAt')
        .lean(),
    ]);
    const existingKeys = new Set(existingKeyDocs.map((d: any) => d.idempotencyKey));

    const isAlreadyLoggedLive = (tx: any, absAmount: number, currency: string) => {
      const txTime = new Date(tx.createdAt || 0).getTime();
      const rxId = String(tx.userId);
      return recentLiveLogs.some(
        (l: any) =>
          String(l.receiverId) === rxId &&
          l.currency === currency &&
          Number(l.amount) === absAmount &&
          Math.abs(new Date(l.createdAt || 0).getTime() - txTime) <= 15_000
      );
    };

    const missing = txs.filter((t: any) => {
      if (existingKeys.has(`backfill:tx:${String(t._id)}`)) return false;
      const absAmount = Math.floor(Math.abs(Number(t.amount || 0)));
      const currency = t.currency === 'coin' ? 'coin' : 'diamond';
      return !isAlreadyLoggedLive(t, absAmount, currency);
    });
    if (missing.length === 0) return;

    const receiverIds = Array.from(
      new Set(missing.map((t: any) => String(t.userId)).filter((id) => mongoose.isValidObjectId(id)))
    );
    const [receivers, defaultAdmin] = await Promise.all([
      User.find({ _id: { $in: receiverIds } })
        .select('uid nickname fullName')
        .lean(),
      User.findOne({ $or: [{ isAdmin: true }, { role: 'admin' }] })
        .sort({ createdAt: 1 })
        .select('uid nickname fullName email phone')
        .lean(),
    ]);

    const receiverMap = new Map<string, any>();
    for (const r of receivers) {
      receiverMap.set(String(r._id), r);
    }

    const adminId = defaultAdmin?._id;
    const adminName = defaultAdmin?.nickname || defaultAdmin?.fullName || 'Admin';
    const adminEmail = defaultAdmin?.email || defaultAdmin?.phone || '';

    const docs: any[] = [];
    for (const tx of missing as any[]) {
      const absAmount = Math.floor(Math.abs(Number(tx.amount || 0)));
      if (!absAmount || absAmount <= 0) continue;

      const receiver = receiverMap.get(String(tx.userId));
      const desc = String(tx.description || '').trim();

      let source: GrantSource = 'direct_transfer';
      let action: 'give' | 'deduct' = 'give';

      if (tx.type === 'recharge') {
        source = 'order_confirm';
        action = 'give';
      } else if (tx.type === 'agent_recharge') {
        source = 'agent_order_confirm';
        action = 'give';
      } else if (tx.type === 'host_bonus') {
        source = 'host_bonus';
        action = 'give';
      } else {
        source = 'direct_transfer';
        action = Number(tx.amount) < 0 || /^deducted by admin/i.test(desc) ? 'deduct' : 'give';
      }

      docs.push({
        ...(adminId && { adminId }),
        adminName,
        adminEmail,
        receiverId: tx.userId,
        receiverUid: receiver?.uid || '',
        receiverName: receiver?.nickname || receiver?.fullName || 'User',
        action,
        currency: tx.currency === 'coin' ? 'coin' : 'diamond',
        amount: absAmount,
        reason: desc.slice(0, 500),
        source,
        referenceId: tx.txId || String(tx._id),
        idempotencyKey: `backfill:tx:${String(tx._id)}`,
        createdAt: tx.createdAt || new Date(),
      });
    }

    if (docs.length > 0) {
      await CoinDiamondGrantLog.insertMany(docs, { ordered: false }).catch((err: any) => {
        // Ignore duplicate key errors from concurrent backfills
        if (err?.code !== 11000 && err?.writeErrors?.every?.((e: any) => e.code === 11000) !== true) {
          console.error('[MonitorService] Historical backfill error:', err);
        }
      });
    }
  } catch (err) {
    console.error('[MonitorService] Failed to backfill historical grants:', err);
    backfillPromise = null;
  }
}

function ensureHistoricalGrantsBackfilled(): Promise<void> {
  if (!backfillPromise) {
    backfillPromise = backfillHistoricalGrants();
  }
  return backfillPromise;
}

export interface RecordGrantInput {
  adminId?: string;
  adminName?: string;
  adminEmail?: string;
  receiverId: string;
  receiverUid?: string;
  receiverName?: string;
  action?: 'give' | 'deduct';
  currency: 'diamond' | 'coin';
  amount: number;
  reason?: string;
  source?: GrantSource;
  referenceId?: string;
  idempotencyKey?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  ip?: string;
}

export const monitorService = {
  /**
   * Append-only server-side record written inside every admin coin/diamond credit flow.
   */
  async recordGrant(input: RecordGrantInput) {
    try {
      if (!input.amount || input.amount <= 0) return null;

      let adminName = input.adminName || '';
      let adminEmail = input.adminEmail || '';
      const validAdminId =
        input.adminId && mongoose.isValidObjectId(input.adminId) ? input.adminId : undefined;

      if (validAdminId && (!adminName || !adminEmail)) {
        const admin = await User.findById(validAdminId)
          .select('nickname fullName email phone')
          .lean();
        if (admin) {
          adminName = adminName || admin.nickname || admin.fullName || 'Admin';
          adminEmail = adminEmail || admin.email || admin.phone || '';
        }
      }

      let receiverUid = input.receiverUid || '';
      let receiverName = input.receiverName || '';
      if (mongoose.isValidObjectId(input.receiverId) && (!receiverUid || !receiverName)) {
        const receiver = await User.findById(input.receiverId)
          .select('uid nickname fullName')
          .lean();
        if (receiver) {
          receiverUid = receiverUid || receiver.uid || '';
          receiverName = receiverName || receiver.nickname || receiver.fullName || 'User';
        }
      }

      return await CoinDiamondGrantLog.create({
        ...(validAdminId && { adminId: validAdminId }),
        adminName: adminName || 'Admin',
        adminEmail,
        receiverId: new mongoose.Types.ObjectId(input.receiverId),
        receiverUid,
        receiverName: receiverName || 'User',
        action: input.action || 'give',
        currency: input.currency,
        amount: Math.floor(Number(input.amount)),
        reason: (input.reason || '').trim().slice(0, 500),
        source: input.source || 'direct_transfer',
        referenceId: input.referenceId || '',
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        balanceBefore: input.balanceBefore,
        balanceAfter: input.balanceAfter,
        ip: input.ip || '',
      });
    } catch (err) {
      console.error('[MonitorService] Failed to record CoinDiamondGrantLog:', err);
      return null;
    }
  },

  async getGrantLogs(query: {
    adminId?: string;
    receiver?: string;
    action?: string;
    currency?: string;
    source?: string;
    from?: string;
    to?: string;
    search?: string;
    page: number;
    limit: number;
  }) {
    await ensureHistoricalGrantsBackfilled();
    const filter: any = {};

    if (query.adminId && mongoose.isValidObjectId(query.adminId)) {
      filter.adminId = new mongoose.Types.ObjectId(query.adminId);
    }

    if (query.currency === 'diamond' || query.currency === 'coin') {
      filter.currency = query.currency;
    }

    if (
      query.source &&
      ['direct_transfer', 'order_confirm', 'agent_order_confirm', 'host_bonus'].includes(
        query.source
      )
    ) {
      filter.source = query.source;
    }

    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) {
        const end = new Date(query.to);
        if (query.to.length <= 10) end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    const andConditions: any[] = [];

    // Old records without `action` are treated as 'give'
    if (query.action === 'give') {
      andConditions.push({
        $or: [{ action: 'give' }, { action: { $exists: false } }, { action: null }],
      });
    } else if (query.action === 'deduct') {
      andConditions.push({ action: 'deduct' });
    }

    if (query.receiver && query.receiver.trim()) {
      const raw = query.receiver.trim();
      const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const conds: any[] = [{ receiverUid: regex }, { receiverName: regex }];
      if (mongoose.isValidObjectId(raw)) {
        conds.push({ receiverId: new mongoose.Types.ObjectId(raw) });
      }
      andConditions.push({ $or: conds });
    }

    if (query.search && query.search.trim()) {
      const raw = query.search.trim();
      const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      andConditions.push({
        $or: [
          { adminName: regex },
          { adminEmail: regex },
          { receiverName: regex },
          { receiverUid: regex },
          { reason: regex },
          { referenceId: regex },
        ],
      });
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const [total, logs, summaryAgg, admins] = await Promise.all([
      CoinDiamondGrantLog.countDocuments(filter),
      CoinDiamondGrantLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean(),
      CoinDiamondGrantLog.aggregate([
        { $match: filter },
        {
          $group: {
            _id: {
              currency: '$currency',
              action: { $ifNull: ['$action', 'give'] },
            },
            totalAmount: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),
      User.find({ $or: [{ isAdmin: true }, { role: 'admin' }] })
        .select('uid nickname fullName email phone adminLevel')
        .sort({ nickname: 1 })
        .lean(),
    ]);

    let totalDiamonds = 0;
    let totalCoins = 0;
    let totalDeductedDiamonds = 0;
    let totalDeductedCoins = 0;
    let totalCount = 0;
    for (const row of summaryAgg) {
      const act = row._id?.action || 'give';
      const cur = row._id?.currency;
      if (act === 'deduct') {
        if (cur === 'diamond') totalDeductedDiamonds += row.totalAmount || 0;
        if (cur === 'coin') totalDeductedCoins += row.totalAmount || 0;
      } else {
        if (cur === 'diamond') totalDiamonds += row.totalAmount || 0;
        if (cur === 'coin') totalCoins += row.totalAmount || 0;
      }
      totalCount += row.count || 0;
    }

    return {
      data: logs.map((l: any) => ({ ...l, action: l.action || 'give' })),
      total,
      summary: {
        totalAmount: totalDiamonds + totalCoins,
        totalDiamonds,
        totalCoins,
        totalDeductedDiamonds,
        totalDeductedCoins,
        count: totalCount,
      },
      admins: admins.map((a: any) => ({
        _id: String(a._id),
        name: a.nickname || a.fullName || 'Admin',
        email: a.email || a.phone || '',
        uid: a.uid || '',
        adminLevel: a.adminLevel || 'super_admin',
      })),
    };
  },
};
