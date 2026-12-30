import { Router } from 'express';
import { gamesHubController } from '../controllers/gamesHub.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// GET /api/games -> list
router.get('/', gamesHubController.getGames);
// GET /api/games/home -> home
router.get('/home', gamesHubController.getHome);
// GET /api/games/winners -> winners
router.get('/winners', gamesHubController.getWinners);
router.get('/lucky-99/state', gamesHubController.getLucky99State);
router.get('/plinko/history', gamesHubController.getPlinkoHistory);
router.get('/roulette/state', gamesHubController.getRouletteState);

// GET /api/games/:gameKey/winners -> top real winners for a game
router.get('/:gameKey/winners', gamesHubController.getGameWinners);
// POST /api/games/:gameKey/bet -> atomic diamond deduction
router.post('/:gameKey/bet', authenticate, gamesHubController.placeGameBet);
// POST /api/games/:gameKey/settle -> atomic diamond win credit
router.post('/:gameKey/settle', authenticate, gamesHubController.settleGameRound);

export default router;
