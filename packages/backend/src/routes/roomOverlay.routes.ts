import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth';
import { sendSuccess } from '../utils/response';
import { roomOverlayService } from '../services/roomOverlay.service';

const router = Router();

function parseRoomType(raw: string): 'live' | 'party' | 'pk' {
  if (raw === 'party') return 'party';
  if (raw === 'pk') return 'pk';
  return 'live';
}

router.get('/:roomType/:roomId/state', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const roomType = parseRoomType(req.params.roomType);
    const state = await roomOverlayService.getOverlayState(roomType, req.params.roomId);
    sendSuccess(res, state);
  } catch (error) {
    next(error);
  }
});

router.put('/:roomType/:roomId/wish', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const roomType = req.params.roomType === 'party' ? 'party' : 'live';
    const wish = await roomOverlayService.setWish({
      roomType,
      roomId: req.params.roomId,
      hostId: req.user!.userId,
      giftId: req.body.giftId,
      targetCount: Number(req.body.targetCount) || 1,
    });
    sendSuccess(res, wish, 'Wish updated');
  } catch (error) {
    next(error);
  }
});

router.delete('/:roomType/:roomId/wish', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const roomType = req.params.roomType === 'party' ? 'party' : 'live';
    const result = await roomOverlayService.clearWish(roomType, req.params.roomId, req.user!.userId);
    sendSuccess(res, result, 'Wish cleared');
  } catch (error) {
    next(error);
  }
});

router.get('/:roomType/:roomId/viewers', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const roomType = parseRoomType(req.params.roomType);
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const result = await roomOverlayService.getPaginatedViewers(roomType, req.params.roomId, page, limit);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
});

export default router;
