import { Router } from 'express';
import { hostWageController } from '../controllers/hostWage.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/status', hostWageController.getStatus);
router.post('/claim', hostWageController.claimHour);

export default router;
