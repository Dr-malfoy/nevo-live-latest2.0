export type PkPerspective = 'host1' | 'host2';

export interface PkPerspectiveInput<T> {
  host1: T;
  host2: T;
  perspective: PkPerspective;
}

export interface PkPerspectiveResult<T> {
  own: T;
  opponent: T;
  ownSide: 'left';
  opponentSide: 'right';
  ownColor: 'pink';
  opponentColor: 'blue';
}

export function selectPkPerspective<T>({
  host1,
  host2,
  perspective,
}: PkPerspectiveInput<T>): PkPerspectiveResult<T> {
  return {
    own: perspective === 'host1' ? host1 : host2,
    opponent: perspective === 'host1' ? host2 : host1,
    ownSide: 'left',
    opponentSide: 'right',
    ownColor: 'pink',
    opponentColor: 'blue',
  };
}

export function computePkScoreRatio(ownScore: number, opponentScore: number): number {
  const safeOwn = Math.max(0, Number(ownScore) || 0);
  const safeOpp = Math.max(0, Number(opponentScore) || 0);
  const total = safeOwn + safeOpp;
  if (total === 0) return 50;
  return Math.min(90, Math.max(10, (safeOwn / total) * 100));
}
