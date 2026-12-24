import { Router } from 'express';
import { pkController } from '../controllers/pk.controller';
import { authenticate, optionalAuth } from '../middleware/auth';

const router = Router();

router.get('/types', pkController.getPkTypes);
router.get('/rank', optionalAuth, pkController.getPkRank);
router.get('/daily-rank', optionalAuth, pkController.getDailyPkRank);
router.get('/live-opponents', authenticate, pkController.getLiveOpponents);
router.get('/search-host', authenticate, pkController.searchHostByUid);
router.post('/live-invite', authenticate, pkController.inviteLivePk);
router.post('/team-matchmaking', authenticate, pkController.startTeamMatchmaking);
router.post('/send-player-invite', authenticate, pkController.sendPlayerPkInvite);
router.post('/:battleId/join-player', authenticate, pkController.joinPlayerPk);
router.post('/live-respond', authenticate, pkController.respondLivePk);
router.post('/live-score', authenticate, pkController.addLivePkScore);
router.get('/:battleId/live-snapshot', authenticate, pkController.getLivePkSnapshot);
router.put('/:battleId/wish', authenticate, pkController.updatePkWish);
router.put('/:battleId/guests', authenticate, pkController.updatePkGuests);
router.post('/:battleId/reward/claim', authenticate, pkController.claimPkReward);
router.post('/invite', authenticate, pkController.invitePk);
router.post('/match', authenticate, pkController.matchPk);
router.post('/:battleId/match', authenticate, pkController.matchPk);
router.post('/team', authenticate, pkController.teamPk);
router.post('/:battleId/team', authenticate, pkController.teamPk);
router.get('/history', authenticate, pkController.getPkHistory);
router.post('/:battleId/end', authenticate, pkController.endPk);

export default router;
