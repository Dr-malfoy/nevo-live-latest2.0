import { Router } from 'express';
import { guardianController } from '../controllers/guardian.controller';
import { authenticate, optionalAuth } from '../middleware/auth';

const router = Router();

router.get('/config', guardianController.getConfig);
router.get('/my', authenticate, guardianController.getMyGuarding);
router.get('/guard-me', authenticate, guardianController.getGuardMe);
router.get('/users', authenticate, guardianController.getPickerUsers);
router.get('/user/:targetUserId', optionalAuth, guardianController.getUserGuardians);
router.post('/activate', authenticate, guardianController.activate);

export default router;
