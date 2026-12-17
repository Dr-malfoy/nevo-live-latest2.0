import { create } from 'zustand';

export type ARStickerId =
  | 'none'
  | 'sunglasses.deepar'
  | 'bunny_ears.deepar'
  | 'cat_ears.deepar'
  | 'crown.deepar'
  | 'hearts.deepar';

export type BeautyEngineMode = 'idle' | 'deepar' | 'skin-ai' | 'passthrough';

interface BeautyStoreState {
  /** Face-only skin smoothing intensity (0.0 to 1.0) */
  smoothness: number;
  /** Face-only skin whitening intensity (0.0 to 1.0) */
  whitening: number;
  /** Active Messenger-style animated AR sticker */
  activeSticker: ARStickerId;
  /** Active processing engine mode */
  engineMode: BeautyEngineMode;
  setSmoothness: (val: number) => void;
  setWhitening: (val: number) => void;
  setActiveSticker: (sticker: ARStickerId) => void;
  setEngineMode: (mode: BeautyEngineMode) => void;
  resetBeauty: () => void;
}

const clamp01 = (v: number): number => {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
};

/**
 * Shared persistent beauty & AR sticker state across GoLive, Live, PK Battle, and Party Room.
 * Ensures settings applied in Live remain intact when entering or exiting PK Battle.
 */
export const useBeautyStore = create<BeautyStoreState>((set) => ({
  smoothness: 0,
  whitening: 0,
  activeSticker: 'none',
  engineMode: 'idle',
  setSmoothness: (val) => set({ smoothness: clamp01(val) }),
  setWhitening: (val) => set({ whitening: clamp01(val) }),
  setActiveSticker: (sticker) => set({ activeSticker: sticker }),
  setEngineMode: (mode) => set({ engineMode: mode }),
  resetBeauty: () => set({ smoothness: 0, whitening: 0, activeSticker: 'none' }),
}));
