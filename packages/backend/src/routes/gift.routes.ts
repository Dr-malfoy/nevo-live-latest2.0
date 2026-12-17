import { Router } from 'express';
import { giftController } from '../controllers/gift.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { giftSendLimiter } from '../middleware/rateLimiter';
import { sendGiftSchema } from '@bogolive/shared';

const router = Router();

router.get('/', giftController.listGifts);
router.get('/catalog', giftController.getCatalog);
router.post('/send', authenticate, giftSendLimiter(), validate(sendGiftSchema), giftController.sendGift);

export default router;
