import { create } from 'zustand';

export interface PkCallRequestItem {
  battleId: string;
  roomId: string;
  hostId: string;
  userId: string;
  userName: string;
  userAvatar: string;
}

export interface ActivePkGuest {
  battleId: string;
  userId: string;
  userName: string;
  userAvatar: string;
  isMuted: boolean;
}

interface PkCallStoreState {
  pkCallStatus: 'idle' | 'pending' | 'active';
  pkCallMicMuted: boolean;
  activePkGuest: ActivePkGuest | null;
  pendingPkCallRequests: PkCallRequestItem[];
  onLeavePkCall?: () => void;
  onTogglePkCallMic?: () => void;
  onKickPkGuest?: () => void;
  onApprovePkCall?: (req: PkCallRequestItem) => void;
  onRejectPkCall?: (req: PkCallRequestItem) => void;
  setPkCallBridge: (partial: Partial<PkCallStoreState>) => void;
  resetPkCallBridge: () => void;
}

export const usePkCallStore = create<PkCallStoreState>((set) => ({
  pkCallStatus: 'idle',
  pkCallMicMuted: false,
  activePkGuest: null,
  pendingPkCallRequests: [],
  onLeavePkCall: undefined,
  onTogglePkCallMic: undefined,
  onKickPkGuest: undefined,
  onApprovePkCall: undefined,
  onRejectPkCall: undefined,
  setPkCallBridge: (partial) => set(partial),
  resetPkCallBridge: () =>
    set({
      pkCallStatus: 'idle',
      pkCallMicMuted: false,
      activePkGuest: null,
      pendingPkCallRequests: [],
      onLeavePkCall: undefined,
      onTogglePkCallMic: undefined,
      onKickPkGuest: undefined,
      onApprovePkCall: undefined,
      onRejectPkCall: undefined,
    }),
}));
