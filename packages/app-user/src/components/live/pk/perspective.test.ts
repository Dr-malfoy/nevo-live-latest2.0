import { selectPkPerspective, computePkScoreRatio } from './perspective';

const host1 = { id: 'host1', color: 'pink' };
const host2 = { id: 'host2', color: 'blue' };

const host1View = selectPkPerspective({ host1, host2, perspective: 'host1' });
if (host1View.own !== host1 || host1View.opponent !== host2) throw new Error('host1 mapping failed');
if (host1View.ownSide !== 'left' || host1View.opponentSide !== 'right') throw new Error('host1 sides failed');

const host2View = selectPkPerspective({ host1, host2, perspective: 'host2' });
if (host2View.own !== host2 || host2View.opponent !== host1) throw new Error('host2 mapping failed');
if (host2View.ownColor !== 'pink' || host2View.opponentColor !== 'blue') throw new Error('host2 colors failed');

if (computePkScoreRatio(0, 0) !== 50) throw new Error('0/0 ratio failed');
if (computePkScoreRatio(1000, 0) !== 90) throw new Error('clamp max failed');
if (computePkScoreRatio(0, 1000) !== 10) throw new Error('clamp min failed');
