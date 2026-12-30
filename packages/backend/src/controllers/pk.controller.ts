import { Request, Response, NextFunction } from 'express';
import { pkService } from '../services/pk.service';
import { sendSuccess, sendPaginated } from '../utils/response';

export const pkController = {
  async getPkTypes(_req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await pkService.getPkTypes());
    } catch (error) { next(error); }
  },

  async getPkRank(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await pkService.getPkRank(req.user?.userId));
    } catch (error) { next(error); }
  },

  async invitePk(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { type, targetUserId, pkType, invitees } = req.body;
      const chosenType = (type || pkType || 'friend') as 'friend' | 'random' | 'team';
      const result = await pkService.invitePk(userId, targetUserId, invitees, chosenType);
      sendSuccess(res, result, 'PK invitation sent', 201);
    } catch (error) { next(error); }
  },

  async matchPk(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { type } = req.body;
      const { battleId } = req.params;
      const result = await pkService.matchPk(userId, type || 'random', battleId);
      sendSuccess(res, result);
    } catch (error) { next(error); }
  },

  async teamPk(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { memberIds, team } = req.body;
      const { battleId } = req.params;
      const result = await pkService.teamPk(userId, memberIds, battleId, team || 'A');
      sendSuccess(res, result);
    } catch (error) { next(error); }
  },

  async getPkHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const result = await pkService.getPkHistory(req.user!.userId, page, limit);
      sendPaginated(res, result.data, result.total, page, limit);
    } catch (error) { next(error); }
  },

  async endPk(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await pkService.endPk(req.params.battleId));
    } catch (error) { next(error); }
  },

  async getDailyPkRank(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await pkService.getDailyPkRank(req.user?.userId));
    } catch (error) { next(error); }
  },

  async getLiveOpponents(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const roomType = typeof req.query.roomType === 'string' ? req.query.roomType : undefined;
      sendSuccess(res, await pkService.getLiveOpponents(userId, roomType));
    } catch (error) { next(error); }
  },

  async searchHostByUid(req: Request, res: Response, next: NextFunction) {
    try {
      const uid = req.query.uid as string;
      sendSuccess(res, await pkService.searchHostByUid(uid));
    } catch (error) { next(error); }
  },

  async inviteLivePk(req: Request, res: Response, next: NextFunction) {
    try {
      const inviterId = req.user!.userId;
      const { inviterStreamId, targetHostId, targetStreamId, durationMinutes, durationSeconds, isUnlimitedTime, pkMode, maxParticipants, roomType, partyRoomId, battleId } = req.body;
      const result = await pkService.inviteLivePk({
        inviterId,
        inviterStreamId,
        targetHostId,
        targetStreamId,
        durationMinutes: Number(durationMinutes) || 3,
        durationSeconds: durationSeconds === null ? null : durationSeconds !== undefined ? Number(durationSeconds) : undefined,
        isUnlimitedTime: Boolean(isUnlimitedTime),
        pkMode,
        maxParticipants: maxParticipants ? Number(maxParticipants) : undefined,
        roomType,
        partyRoomId,
        battleId,
      });
      sendSuccess(res, result, 'Live PK invitation sent', 201);
    } catch (error) { next(error); }
  },

  async startTeamMatchmaking(req: Request, res: Response, next: NextFunction) {
    try {
      const inviterId = req.user!.userId;
      const { inviterStreamId, durationMinutes, durationSeconds, isUnlimitedTime, pkMode, maxParticipants, roomType, partyRoomId, targetHostIds } = req.body;
      const result = await pkService.startTeamMatchmaking({
        inviterId,
        inviterStreamId,
        durationMinutes: Number(durationMinutes) || 3,
        durationSeconds: durationSeconds === null ? null : durationSeconds !== undefined ? Number(durationSeconds) : undefined,
        isUnlimitedTime: Boolean(isUnlimitedTime),
        pkMode,
        maxParticipants: maxParticipants ? Number(maxParticipants) : undefined,
        roomType,
        partyRoomId,
        targetHostIds: Array.isArray(targetHostIds) ? targetHostIds : undefined,
      });
      sendSuccess(res, result, 'Team PK matchmaking started', 201);
    } catch (error) { next(error); }
  },

  async sendPlayerPkInvite(req: Request, res: Response, next: NextFunction) {
    try {
      const inviterId = req.user!.userId;
      const { targetUserId, roomId, roomType, pkMode, maxParticipants, durationMinutes, durationSeconds, isUnlimitedTime, battleId } = req.body;
      const result = await pkService.sendPlayerPkInvite({
        inviterId,
        targetUserId,
        roomId,
        roomType,
        pkMode,
        maxParticipants: maxParticipants ? Number(maxParticipants) : undefined,
        durationMinutes: Number(durationMinutes) || 3,
        durationSeconds: durationSeconds === null ? null : durationSeconds !== undefined ? Number(durationSeconds) : undefined,
        isUnlimitedTime: Boolean(isUnlimitedTime),
        battleId,
      });
      sendSuccess(res, result, 'PK challenge sent to Messenger', 201);
    } catch (error) { next(error); }
  },

  async joinPlayerPk(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.userId;
      const { battleId } = req.params;
      const { streamId } = req.body || {};
      const result = await pkService.joinPlayerPk({
        battleId,
        userId,
        streamId,
      });
      sendSuccess(res, result, 'Joined PK battle as player');
    } catch (error) { next(error); }
  },

  async respondLivePk(req: Request, res: Response, next: NextFunction) {
    try {
      const responderId = req.user!.userId;
      const { battleId, accept } = req.body;
      const result = await pkService.respondLivePk({
        battleId,
        responderId,
        accept: Boolean(accept),
      });
      sendSuccess(res, result);
    } catch (error) { next(error); }
  },

  async updatePkWish(req: Request, res: Response, next: NextFunction) {
    try { sendSuccess(res, await pkService.updatePkWish(req.params.battleId, req.user!.userId, req.body.wish || null)); } catch (error) { next(error); }
  },
  async updatePkGuests(req: Request, res: Response, next: NextFunction) {
    try { sendSuccess(res, await pkService.updatePkGuests(req.params.battleId, req.user!.userId, Array.isArray(req.body.coGuests) ? req.body.coGuests : [])); } catch (error) { next(error); }
  },
  async claimPkReward(req: Request, res: Response, next: NextFunction) {
    try { sendSuccess(res, await pkService.claimPkReward(req.params.battleId, req.user!.userId)); } catch (error) { next(error); }
  },
  async getLivePkSnapshot(req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, await pkService.getLivePkSnapshot(req.params.battleId));
    } catch (error) { next(error); }
  },
  async addLivePkScore(req: Request, res: Response, next: NextFunction) {
    try {
      const { battleId, targetSide, amount, senderName, senderAvatar, giftName, giftIcon } = req.body;
      const result = await pkService.addLivePkScore({
        battleId,
        targetSide,
        amount: Number(amount) || 0,
        senderName,
        senderAvatar,
        giftName,
        giftIcon,
      });
      sendSuccess(res, result);
    } catch (error) { next(error); }
  },
};
