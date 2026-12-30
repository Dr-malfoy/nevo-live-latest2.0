import { Request, Response, NextFunction } from 'express';
import { gamesHubService } from '../services/gamesHub.service';
import { gameWalletService } from '../services/gameWallet.service';
import { lucky99Service } from '../services/lucky99.service';
import { rouletteService } from '../services/roulette.service';
import { PlinkoRoundHistory } from '../models';
import { sendSuccess } from '../utils/response';

export const gamesHubController = {
  async getGames(_req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.getGames());
    } catch (error) { next(error); }
  },

  async getHome(_req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.getHome());
    } catch (error) { next(error); }
  },

  async getWinners(_req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.getWinners());
    } catch (error) { next(error); }
  },

  async placeGameBet(req: Request, res: Response, next: NextFunction) {
    try {
      const { gameKey } = req.params;
      const { betAmount, roundId } = req.body;
      const result = await gameWalletService.placeBet(req.user!.userId, gameKey, betAmount, roundId);
      sendSuccess(res, result, 'Bet placed');
    } catch (error) { next(error); }
  },

  async settleGameRound(req: Request, res: Response, next: NextFunction) {
    try {
      const { gameKey } = req.params;
      const { winAmount, roundId } = req.body;
      const result = await gameWalletService.settleRound(req.user!.userId, gameKey, winAmount, roundId);
      sendSuccess(res, result, 'Round settled');
    } catch (error) { next(error); }
  },

  async getGameWinners(req: Request, res: Response, next: NextFunction) {
    try {
      const { gameKey } = req.params;
      const list = await gameWalletService.getGameWinners(gameKey);
      sendSuccess(res, list);
    } catch (error) { next(error); }
  },

  // ── Lucky Spin ─────────────────────────────────────────────────────────────

  async getSpinStatus(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.getSpinStatus(req.user!.userId));
    } catch (error) { next(error); }
  },

  async executeSpin(req: Request, res: Response, next: NextFunction) {
    try {
      const paid = req.body?.paid === true;
      sendSuccess(res, await gamesHubService.executeSpin(req.user!.userId, paid), 'Spin executed', 201);
    } catch (error) { next(error); }
  },

  // ── Sign-in Calendar ───────────────────────────────────────────────────────

  async getSignInCalendar(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.getSignInCalendar(req.user!.userId));
    } catch (error) { next(error); }
  },

  async signIn(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.signIn(req.user!.userId), 'Signed in', 201);
    } catch (error) { next(error); }
  },

  // ── Activities ─────────────────────────────────────────────────────────────

  async getActivities(req: Request, res: Response, next: NextFunction) {
    try {
      const { status } = req.query as { status?: string };
      const userId = req.user?.userId;
      sendSuccess(res, await gamesHubService.getActivities(status, userId));
    } catch (error) { next(error); }
  },

  async getActivity(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.userId;
      sendSuccess(res, await gamesHubService.getActivity(req.params.key, userId));
    } catch (error) { next(error); }
  },

  async claimActivityTask(req: Request, res: Response, next: NextFunction) {
    try {
      const { key, taskKey } = req.params;
      const result = await gamesHubService.claimActivityTask(req.user!.userId, key, taskKey);
      sendSuccess(res, result, 'Activity coins collected successfully!');
    } catch (error) { next(error); }
  },

  async claimAllActivityTasks(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await gamesHubService.claimAllActivityTasks(req.user!.userId);
      sendSuccess(res, result, 'All ready activity coins collected successfully!');
    } catch (error) { next(error); }
  },

  async getActivityRewards(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await gamesHubService.getActivityRewards(req.user!.userId));
    } catch (error) { next(error); }
  },

  async recordLiveProgress(req: Request, res: Response, next: NextFunction) {
    try {
      const { metric, increment } = req.body;
      await gamesHubService.recordLiveActivity(req.user!.userId, metric || 'live_watch_minutes', Number(increment) || 1);
      sendSuccess(res, { recorded: true });
    } catch (error) { next(error); }
  },
  async getLucky99State(_req: Request, res: Response, next: NextFunction) {
    try {
      const data = await lucky99Service.getState();
      sendSuccess(res, data);
    } catch (error) {
      next(error);
    }
  },
  async getPlinkoHistory(_req: Request, res: Response, next: NextFunction) {
    try {
      const history = await PlinkoRoundHistory.find()
        .sort({ createdAt: -1 })
        .limit(25)
        .select('userId username avatar betAmount multiplier winAmount createdAt')
        .lean();
      sendSuccess(res, history);
    } catch (error) {
      next(error);
    }
  },
  async getRouletteState(_req: Request, res: Response, next: NextFunction) {
    try {
      const history = await rouletteService.getHistoryNumbers();
      sendSuccess(res, { ...rouletteService.getState(), history });
    } catch (error) {
      next(error);
    }
  },
};
