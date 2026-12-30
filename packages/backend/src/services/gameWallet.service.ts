import { User, Transaction, PlinkoRoundHistory } from '../models';
import { AppError } from '../middleware/errorHandler';
import { hostGameRewardService } from './hostGameReward.service';
import { getIO } from '../socket';

const GAME_CONFIG: Record<string, { name: string; minBet: number; maxBet: number; maxWin: number }> = {
  'fortune-royal': { name: 'Fortune Royal', minBet: 1, maxBet: 100000, maxWin: 5000000 },
  'plinko': { name: 'Plinko', minBet: 1, maxBet: 100000, maxWin: 5000000 },
  'lucky-99': { name: 'Lucky 99', minBet: 1, maxBet: 100000, maxWin: 5000000 },
  'roulette': { name: 'Roulette', minBet: 1, maxBet: 100000, maxWin: 5000000 },
  'ace-master': { name: 'Ace Master', minBet: 1, maxBet: 100000, maxWin: 5000000 },
  'teen-patti-gold': { name: 'Teen Patti Gold', minBet: 1, maxBet: 100000, maxWin: 5000000 },
};

export const gameWalletService = {
  async placeBet(userId: string, gameKey: string, betAmount: number, roundId: string) {
    const cfg = GAME_CONFIG[gameKey];
    if (!cfg) throw new AppError('Invalid game key', 400);

    const amount = Math.floor(Number(betAmount));
    if (!Number.isFinite(amount) || amount < cfg.minBet || amount > cfg.maxBet) {
      throw new AppError(`Bet must be between ${cfg.minBet} and ${cfg.maxBet} diamonds`, 400);
    }
    if (!roundId || typeof roundId !== 'string' || roundId.length > 100) {
      throw new AppError('Invalid roundId', 400);
    }

    const idempotencyKey = `game:${gameKey}:${userId}:${roundId}:bet`;
    const existingTx = await Transaction.findOne({ idempotencyKey }).lean();
    if (existingTx) {
      const user = await User.findById(userId).select('diamonds').lean();
      return { balance: Math.floor(user?.diamonds ?? 0), duplicate: true };
    }

    const updatedUser = await User.findOneAndUpdate(
      { _id: userId, diamonds: { $gte: amount } },
      { $inc: { diamonds: -amount } },
      { new: true, select: 'diamonds' }
    ).lean();

    if (!updatedUser) {
      throw new AppError('Insufficient diamond balance', 400);
    }

    await Transaction.create({
      userId,
      type: 'game_bet',
      amount,
      currency: 'diamond',
      sourceType: 'other',
      status: 'completed',
      description: `${cfg.name} bet (round ${roundId})`,
      idempotencyKey,
    });

    return { balance: Math.floor(updatedUser.diamonds ?? 0), duplicate: false };
  },

  async settleRound(userId: string, gameKey: string, winAmount: number, roundId: string) {
    const cfg = GAME_CONFIG[gameKey];
    if (!cfg) throw new AppError('Invalid game key', 400);

    const payout = Math.floor(Number(winAmount));
    if (!Number.isFinite(payout) || payout < 0 || payout > cfg.maxWin) {
      throw new AppError('Invalid win amount', 400);
    }
    if (!roundId || typeof roundId !== 'string' || roundId.length > 100) {
      throw new AppError('Invalid roundId', 400);
    }

    const betKey = `game:${gameKey}:${userId}:${roundId}:bet`;
    const betTx = await Transaction.findOne({ idempotencyKey: betKey }).lean();
    if (!betTx) {
      throw new AppError('No matching bet found for this round', 400);
    }

    const winKey = `game:${gameKey}:${userId}:${roundId}:win`;
    const existingWin = await Transaction.findOne({ idempotencyKey: winKey }).lean();
    if (existingWin) {
      const user = await User.findById(userId).select('diamonds').lean();
      return { balance: Math.floor(user?.diamonds ?? 0), winAmount: existingWin.amount, duplicate: true };
    }

    if (payout === 0) {
      await hostGameRewardService
        .rewardHostForCompletedRound({ playerId: userId, gameKey, roundId })
        .catch((err) => console.error('[GameWallet] host reward error:', err));
      const user = await User.findById(userId).select('diamonds nickname').lean();
      try {
        getIO().emit('game:feed', {
          gameKey,
          userId,
          nickname: user?.nickname || 'Player',
          multiplier: 0,
          winAmount: 0,
          betAmount: betTx.amount,
          timestamp: Date.now(),
        });
      } catch {}
      return { balance: Math.floor(user?.diamonds ?? 0), winAmount: 0, duplicate: false };
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $inc: { diamonds: payout } },
      { new: true, select: 'diamonds nickname avatar' }
    ).lean();

    if (!updatedUser) {
      throw new AppError('User not found', 404);
    }

    await Transaction.create({
      userId,
      type: 'game_win',
      amount: payout,
      currency: 'diamond',
      sourceType: 'other',
      status: 'completed',
      description: `${cfg.name} win (round ${roundId})`,
      idempotencyKey: winKey,
    });

    await hostGameRewardService
      .rewardHostForCompletedRound({ playerId: userId, gameKey, roundId })
      .catch((err) => console.error('[GameWallet] host reward error:', err));

    try {
      const mult = betTx.amount > 0 ? Math.round((payout / betTx.amount) * 100) / 100 : 0;
      const username = updatedUser.nickname || 'Player';
      if (gameKey === 'plinko') {
        const doc = await PlinkoRoundHistory.create({
          userId,
          username,
          avatar: (updatedUser as any).avatar,
          betAmount: betTx.amount,
          multiplier: mult,
          winAmount: payout,
        });
        getIO().emit('plinko:global_drop', {
          _id: String(doc._id),
          userId,
          username,
          avatar: (updatedUser as any).avatar,
          betAmount: betTx.amount,
          multiplier: mult,
          winAmount: payout,
          createdAt: doc.createdAt,
        });
      }
      getIO().emit('game:feed', {
        gameKey,
        userId,
        nickname: username,
        multiplier: mult,
        winAmount: payout,
        betAmount: betTx.amount,
        timestamp: Date.now(),
      });
    } catch {}

    return { balance: Math.floor(updatedUser.diamonds ?? 0), winAmount: payout, duplicate: false };
  },

  async getGameWinners(gameKey: string) {
    const cfg = GAME_CONFIG[gameKey];
    if (!cfg) throw new AppError('Invalid game key', 400);

    const escaped = cfg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const txs = await Transaction.find({
      type: 'game_win',
      currency: 'diamond',
      status: 'completed',
      description: new RegExp(`^${escaped} win`, 'i'),
    })
      .sort({ amount: -1, createdAt: -1 })
      .limit(10)
      .populate('userId', 'nickname avatar')
      .lean();

    return txs.map((tx: any) => ({
      nickname: tx.userId?.nickname || 'Player',
      avatar: tx.userId?.avatar || '',
      amount: Math.floor(Number(tx.amount) || 0),
    }));
  },
};
