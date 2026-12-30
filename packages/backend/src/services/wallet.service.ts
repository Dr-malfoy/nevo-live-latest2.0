import mongoose from 'mongoose';
import { PlatformWallet, User, Transaction, CoinDiamondGrantLog } from '../models';
import { AppError } from '../middleware/errorHandler';
import { notificationService } from './notification.service';
import { auditService } from './audit.service';
import { monitorService } from './monitor.service';

export const MAX_ADMIN_WALLET_AMOUNT = 1_000_000_000;

// In-flight idempotency guard to prevent rapid concurrent double-submits
const inFlightIdempotencyKeys = new Set<string>();

export function validateAdminWalletAmount(rawAmount: unknown): number {
  const num = Number(rawAmount);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num <= 0) {
    throw new AppError('Amount must be a positive whole number', 400);
  }
  if (num > MAX_ADMIN_WALLET_AMOUNT) {
    throw new AppError(
      `Amount cannot exceed ${MAX_ADMIN_WALLET_AMOUNT.toLocaleString()} in a single operation`,
      400
    );
  }
  return num;
}

async function claimIdempotencyKey(rawKey?: string): Promise<string | undefined> {
  const key = rawKey ? String(rawKey).trim().slice(0, 120) : '';
  if (!key) return undefined;
  if (inFlightIdempotencyKeys.has(key)) {
    throw new AppError('Duplicate request already in progress', 409);
  }
  const existing = await CoinDiamondGrantLog.exists({ idempotencyKey: key });
  if (existing) {
    throw new AppError('This transaction has already been processed (duplicate submit blocked)', 409);
  }
  inFlightIdempotencyKeys.add(key);
  return key;
}

async function resolveTargetUser(identifier: string, selectFields?: string) {
  const cleanId = identifier ? String(identifier).trim() : '';
  if (!cleanId) {
    throw new AppError('User ID / UID is required', 400);
  }

  const applySelect = (q: any) => (selectFields ? q.select(selectFields) : q);

  let user: any = await applySelect(User.findOne({ uid: cleanId }));
  if (!user && mongoose.isValidObjectId(cleanId)) {
    user = await applySelect(User.findById(cleanId));
  }
  if (!user) {
    user = await applySelect(User.findOne({ phone: cleanId }));
  }
  if (!user) {
    user = await applySelect(User.findOne({ username: cleanId.toLowerCase() }));
  }
  if (!user) {
    user = await applySelect(User.findOne({ email: cleanId.toLowerCase() }));
  }
  return user;
}

export const walletService = {
  async getWallet() {
    return PlatformWallet.getWallet();
  },

  async lookupRecipient(identifier: string) {
    const user = await resolveTargetUser(
      identifier,
      'uid nickname avatar phone role level diamonds coins isAgent'
    );
    if (!user) {
      throw new AppError('User/Agent not found with given ID/UID/Phone', 404);
    }
    return user;
  },

  async transferCurrency(
    adminId: string,
    targetIdentifier: string,
    currency: 'diamond' | 'coin',
    amount: number,
    ip?: string,
    reason?: string,
    userAgent?: string,
    idempotencyKey?: string
  ) {
    const numAmount = validateAdminWalletAmount(amount);

    if (currency !== 'diamond' && currency !== 'coin') {
      throw new AppError('Currency must be diamond or coin', 400);
    }

    const claimedKey = await claimIdempotencyKey(idempotencyKey);
    try {
      let target: any = await resolveTargetUser(targetIdentifier);
      if (!target) {
        throw new AppError('Recipient user/agent not found', 404);
      }

      const balanceField = currency === 'diamond' ? 'diamonds' : 'coins';
      const balanceBefore = Number(target[balanceField] || 0);
      const cleanReason = reason ? String(reason).trim().slice(0, 500) : '';

      // Platform wallet inventory tracking
      let wallet: any = null;
      try {
        wallet = await PlatformWallet.getWallet();
        const field = currency === 'diamond' ? 'diamonds' : 'coins';
        if (wallet && wallet[field] && wallet[field] >= numAmount) {
          await PlatformWallet.findByIdAndUpdate(wallet._id, { $inc: { [field]: -numAmount } });
          wallet[field] -= numAmount;
        }
      } catch (walletErr) {
        console.warn('[WalletService] Platform wallet balance update warning:', walletErr);
      }

      // Credit target user balance atomically (Wealth Level increases on spending/gifting, not top-up)
      let updateQuery: any = {};
      if (currency === 'diamond') {
        const setObj: any = {
          hasPurchasedDiamonds: true,
          isVip: true,
        };

        if (!target.noble || !target.noble.type) {
          setObj.noble = {
            type: 'diamond',
            expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
          };
        }

        updateQuery = {
          $inc: { diamonds: numAmount },
          $set: setObj,
        };
      } else {
        updateQuery = {
          $inc: { coins: numAmount },
        };
      }

      const updated = await User.findByIdAndUpdate(target._id, updateQuery, { new: true });
      if (updated) {
        target = updated;
      }
      const balanceAfter = Number(target[balanceField] || 0);

      // Create transaction record
      let createdTxId = '';
      try {
        const tx = await Transaction.create({
          userId: target._id,
          type: 'transfer',
          amount: numAmount,
          currency,
          status: 'completed',
          description: cleanReason
            ? `Transfer from admin (${currency}): ${cleanReason}`
            : `Transfer from admin (${currency})`,
        });
        createdTxId = String(tx._id);
      } catch (txErr) {
        console.warn('[WalletService] Failed to record transaction:', txErr);
      }

      // Append-only Monitor Grant Log (recorded atomically in the same server credit flow)
      await monitorService.recordGrant({
        adminId,
        receiverId: String(target._id),
        receiverUid: target.uid,
        receiverName: target.nickname,
        action: 'give',
        currency,
        amount: numAmount,
        reason: cleanReason,
        source: 'direct_transfer',
        referenceId: createdTxId,
        idempotencyKey: claimedKey,
        balanceBefore,
        balanceAfter,
        ip,
      });

      // Audit log
      await auditService.logRichAudit({
        actorId: adminId,
        module: 'wallet',
        action: 'wallet_transfer',
        targetType: 'User',
        targetId: String(target._id),
        before: { [balanceField]: balanceBefore },
        after: { [balanceField]: balanceAfter },
        details: {
          currency,
          amount: numAmount,
          reason: cleanReason || undefined,
          targetUid: target.uid,
          targetNickname: target.nickname,
          targetRole: target.role,
        },
        method: 'POST',
        path: '/api/admin/wallet/transfer',
        statusCode: 200,
        ip,
        userAgent,
      });

      // Notification to recipient
      await notificationService.createNotification(
        String(target._id),
        'recharge',
        'Wallet credited',
        `${numAmount.toLocaleString()} ${currency} transferred to your wallet by admin`,
        { currency, amount: numAmount }
      );

      // Real-time socket balance update to recipient
      try {
        const { getIO } = await import('../socket');
        getIO()?.to(`user:${target._id}`).emit('balance:update', {
          diamonds: target.diamonds,
          coins: target.coins,
          wealthExp: target.wealthExp,
          wealthLevel: target.wealthLevel,
        });
      } catch {}

      return {
        wallet: wallet ? (typeof wallet.toObject === 'function' ? wallet.toObject() : wallet) : { diamonds: 0, coins: 0 },
        recipient: {
          _id: target._id,
          uid: target.uid,
          nickname: target.nickname,
          avatar: target.avatar,
          role: target.role,
          diamonds: target.diamonds,
          coins: target.coins,
        },
        agentBalance: { diamonds: target.diamonds, coins: target.coins },
      };
    } finally {
      if (claimedKey) inFlightIdempotencyKeys.delete(claimedKey);
    }
  },

  // Alias for backward compatibility
  async transferToAgent(adminId: string, agentId: string, currency: 'diamond' | 'coin', amount: number, ip?: string) {
    return this.transferCurrency(adminId, agentId, currency, amount, ip);
  },

  async deductCurrency(
    adminId: string,
    targetIdentifier: string,
    currency: 'diamond' | 'coin',
    amount: number,
    reason?: string,
    ip?: string,
    userAgent?: string,
    idempotencyKey?: string
  ) {
    const numAmount = validateAdminWalletAmount(amount);

    if (currency !== 'diamond' && currency !== 'coin') {
      throw new AppError('Currency must be diamond or coin', 400);
    }

    const claimedKey = await claimIdempotencyKey(idempotencyKey);
    try {
      const target: any = await resolveTargetUser(targetIdentifier);
      if (!target) {
        throw new AppError('Target user/agent not found', 404);
      }

      const field = currency === 'diamond' ? 'diamonds' : 'coins';
      const balanceBefore = Number(target[field] || 0);
      const updated = await User.findOneAndUpdate(
        { _id: target._id, [field]: { $gte: numAmount } },
        { $inc: { [field]: -numAmount } },
        { new: true }
      );

      if (!updated) {
        throw new AppError(
          `Insufficient ${currency} balance. User currently has ${balanceBefore.toLocaleString()} ${currency}s.`,
          400
        );
      }

      const balanceAfter = Number(updated[field] || 0);
      const cleanReason = reason ? String(reason).trim().slice(0, 500) : '';
      const description = cleanReason
        ? `Deducted by admin (${currency}): ${cleanReason}`
        : `Deducted by admin (${currency})`;

      let createdTxId = '';
      try {
        const tx = await Transaction.create({
          userId: updated._id,
          type: 'transfer',
          amount: -numAmount,
          currency,
          status: 'completed',
          description,
        });
        createdTxId = String(tx._id);
      } catch (txErr) {
        console.warn('[WalletService] Failed to record deduct transaction:', txErr);
      }

      // Append-only Monitor Log (action: 'deduct') recorded in the same flow as the balance change
      await monitorService.recordGrant({
        adminId,
        receiverId: String(updated._id),
        receiverUid: updated.uid,
        receiverName: updated.nickname,
        action: 'deduct',
        currency,
        amount: numAmount,
        reason: cleanReason,
        source: 'direct_transfer',
        referenceId: createdTxId,
        idempotencyKey: claimedKey,
        balanceBefore,
        balanceAfter,
        ip,
      });

      // Rich Audit Log
      await auditService.logRichAudit({
        actorId: adminId,
        module: 'wallet',
        action: 'wallet_deduct',
        targetType: 'User',
        targetId: String(updated._id),
        before: { [field]: balanceBefore },
        after: { [field]: balanceAfter },
        details: {
          currency,
          amount: numAmount,
          reason: cleanReason || undefined,
          targetUid: updated.uid,
          targetNickname: updated.nickname,
          targetRole: updated.role,
        },
        method: 'POST',
        path: '/api/admin/wallet/deduct',
        statusCode: 200,
        ip,
        userAgent,
      });

      await notificationService.createNotification(
        String(updated._id),
        'system',
        'Wallet debited',
        `${numAmount.toLocaleString()} ${currency} deducted from your wallet by admin${cleanReason ? ` (${cleanReason})` : ''}`,
        { currency, amount: numAmount, reason: cleanReason || undefined }
      );

      try {
        const { getIO } = await import('../socket');
        getIO()?.to(`user:${updated._id}`).emit('balance:update', {
          diamonds: updated.diamonds,
          coins: updated.coins,
          wealthExp: updated.wealthExp,
          wealthLevel: updated.wealthLevel,
        });
      } catch {}

      let wallet: any = null;
      try {
        wallet = await PlatformWallet.getWallet();
      } catch {}

      return {
        wallet: wallet ? (typeof wallet.toObject === 'function' ? wallet.toObject() : wallet) : { diamonds: 0, coins: 0 },
        recipient: {
          _id: updated._id,
          uid: updated.uid,
          nickname: updated.nickname,
          avatar: updated.avatar,
          role: updated.role,
          diamonds: updated.diamonds,
          coins: updated.coins,
        },
        agentBalance: { diamonds: updated.diamonds, coins: updated.coins },
      };
    } finally {
      if (claimedKey) inFlightIdempotencyKeys.delete(claimedKey);
    }
  },

  async getWalletHistory() {
    return Transaction.find({ type: 'transfer' })
      .populate('userId', 'uid nickname role avatar')
      .sort({ createdAt: -1 })
      .limit(100);
  },

  async transferCoinsToUid(
    senderId: string,
    recipientUid: string,
    amount: number,
    deviceCtx?: { deviceId: string; deviceName?: string; ip?: string; location?: string }
  ) {
    const cleanUid = String(recipientUid || '').trim();
    if (!cleanUid) {
      throw new AppError('Recipient UID is required', 400);
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount < 100000 || !Number.isInteger(numAmount)) {
      throw new AppError('Minimum coin transfer is 100,000 coins (whole number)', 400);
    }

    const sender = await User.findById(senderId);
    if (!sender) {
      throw new AppError('Sender account not found', 404);
    }

    // Enforce Trusted Device check if enabled
    const { deviceSecurityService } = await import('./deviceSecurity.service');
    await deviceSecurityService.assertTrustedDeviceForWithdrawal(sender, {
      deviceId: deviceCtx?.deviceId || '',
      deviceName: deviceCtx?.deviceName || 'Unknown Device',
      ip: deviceCtx?.ip || '',
      location: deviceCtx?.location || '',
    });

    const recipient = await User.findOne({ uid: cleanUid });
    if (!recipient) {
      throw new AppError('Recipient user not found with this UID', 404);
    }

    if (String(recipient._id) === String(sender._id)) {
      throw new AppError('Cannot transfer coins to your own UID', 400);
    }

    // Atomic deduction from sender with balance filter (prevents negative balances & race conditions)
    const updatedSender = await User.findOneAndUpdate(
      { _id: sender._id, coins: { $gte: numAmount } },
      { $inc: { coins: -numAmount } },
      { new: true }
    );

    if (!updatedSender) {
      throw new AppError('Insufficient coin balance', 400);
    }

    // Atomic credit to recipient
    const updatedRecipient = await User.findByIdAndUpdate(
      recipient._id,
      { $inc: { coins: numAmount } },
      { new: true }
    );

    if (!updatedRecipient) {
      // Rollback sender deduction if recipient update unexpectedly failed
      await User.findByIdAndUpdate(sender._id, { $inc: { coins: numAmount } });
      throw new AppError('Failed to credit recipient account', 500);
    }

    const { generateTransactionId } = await import('../models/Transaction');
    const sentTxId = generateTransactionId('coin_transfer_sent');
    const receivedTxId = generateTransactionId('coin_transfer_received');

    // Record completed transaction history entries for both users
    await Transaction.create([
      {
        txId: sentTxId,
        userId: sender._id,
        type: 'coin_transfer_sent',
        amount: numAmount,
        currency: 'coin',
        targetId: recipient._id,
        targetModel: 'User',
        status: 'completed',
        description: `Instant coin transfer to ${recipient.nickname || recipient.uid} (UID: ${recipient.uid})`,
      },
      {
        txId: receivedTxId,
        userId: recipient._id,
        type: 'coin_transfer_received',
        amount: numAmount,
        currency: 'coin',
        targetId: sender._id,
        targetModel: 'User',
        status: 'completed',
        description: `Instant coin transfer received from ${sender.nickname || sender.uid} (UID: ${sender.uid})`,
      },
    ]);

    // Real-time socket balance updates
    try {
      const { getIO } = await import('../socket');
      const io = getIO();
      io?.to(`user:${sender._id}`).emit('balance:update', {
        coins: updatedSender.coins,
        diamonds: updatedSender.diamonds,
      });
      io?.to(`user:${recipient._id}`).emit('balance:update', {
        coins: updatedRecipient.coins,
        diamonds: updatedRecipient.diamonds,
      });
    } catch {}

    // Receipt notifications in Deposit & Withdraw channel
    try {
      await Promise.all([
        notificationService.createNotification({
          userId: String(sender._id),
          type: 'withdrawal',
          title: 'Coin Transfer Sent',
          message: `You sent ${numAmount.toLocaleString()} Coins to ${recipient.nickname || recipient.uid} (UID: ${recipient.uid}).`,
          targetUrl: '/wallet',
          data: {
            txId: sentTxId,
            transactionType: 'withdraw',
            receiptTitle: 'Coin Transfer Sent',
            currency: 'coin',
            amount: numAmount,
            recipientUid: recipient.uid,
            recipientName: recipient.nickname,
          },
        }),
        notificationService.createNotification({
          userId: String(recipient._id),
          type: 'recharge',
          title: 'Coins Received',
          message: `You received ${numAmount.toLocaleString()} Coins from ${sender.nickname || sender.uid} (UID: ${sender.uid}).`,
          targetUrl: '/wallet',
          data: {
            txId: receivedTxId,
            transactionType: 'deposit',
            receiptTitle: 'Coins Received',
            currency: 'coin',
            amount: numAmount,
            senderUid: sender.uid,
            senderName: sender.nickname,
          },
        }),
      ]);
    } catch {}

    return {
      txId: sentTxId,
      amount: numAmount,
      senderBalance: updatedSender.coins,
      recipient: {
        _id: updatedRecipient._id,
        uid: updatedRecipient.uid,
        nickname: updatedRecipient.nickname,
        avatar: updatedRecipient.avatar,
      },
    };
  },
};
