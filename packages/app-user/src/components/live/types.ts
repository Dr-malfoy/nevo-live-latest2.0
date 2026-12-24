import type { UserPublic, LiveStream, Gift } from '../../types';
import type { GiftBurst } from './GiftOverlay';

export interface RoomMessage {
  id?: string;
  userId: string;
  nickname: string;
  avatar?: string;
  message: string;
  gift?: Gift;
  count?: number;
  isGift?: boolean;
  kind?: 'chat' | 'join' | 'system';
  level?: number;
  mentions?: string[];
  /** True for diamond-paid highlighted (SMS) messages. */
  isHighlight?: boolean;
}

export interface RoomNotification {
  id: string;
  kind: 'join' | 'follow' | 'gift' | 'like' | 'reward';
  text: string;
  avatar?: string;
  durationMs?: number;
}

export interface LiveRoomProps {
  stream: LiveStream | null;
  streamTitle?: string;
  host: UserPublic | null;
  balance?: { coins?: number; diamonds?: number };
  user?: { _id: string; nickname: string; avatar?: string } | null;
  isHost: boolean;
  joined: boolean;
  videoEnabled: boolean;
  cameraOn: boolean;
  micOn: boolean;
  /** RTC connection error message (e.g. network lost) — rendered as a pill. */
  error?: string;
  isReconnecting?: boolean;
  reconnectCountdown?: number;
  isMinimized?: boolean;
  ended?: boolean;
  isClosing?: boolean;
  onMaximize?: () => void;
  onMinimize?: () => void;
  elapsed: string;
  isFollowing: boolean;
  followBusy?: boolean;
  messages: RoomMessage[];
  notifications: RoomNotification[];
  onDismissNotification?: (id: string) => void;
  giftBurst: GiftBurst | null;
  onLeave: () => void;
  onEnd: () => void;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onSwitchCamera: () => void;
  onFollowToggle: () => void;
  onChatSend: (message: string, mentions?: string[]) => void;
  onOpenGift: () => void;
  onOpenGiftWithPreselect?: (tabSlug?: string, preselectGiftId?: string) => void;
  socket?: any;
  onReport: () => void;
  onHostClick?: (host: UserPublic) => void;
  likeCount: number;
  onLike: () => void;
  /** Top 5 Gifter Showcase & Co-speaker seats */
  topGifters?: import('./TopGifterSeats').TopGifterItem[];
  speakers?: import('./TopGifterSeats').LiveSpeakerItem[];
  isSpeaker?: boolean;
  micRequestPending?: boolean;
  onRequestMic?: () => void;
  onMuteSpeaker?: (userId: string, isMuted: boolean) => void;
  onKickSpeaker?: (userId: string) => void;
  onInviteSpeaker?: (userId: string) => void;
  pendingMicInvite?: { streamId: string; hostId: string; hostNickname: string; hostAvatar?: string; streamTitle?: string } | null;
  onAcceptMicInvite?: () => void;
  onDeclineMicInvite?: () => void;
  levelEntry?: { id: string; nickname: string; avatar?: string; level: number } | null;
  pendingMicRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  cameraApproved?: boolean;
  cameraRequestPending?: boolean;
  onRequestCamera?: () => void;
  pendingCameraRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptCameraRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineCameraRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onToggleSpeakerCamera?: (userId: string, cameraOn: boolean) => void;
  onOpenGiftToUser?: (userId: string) => void;
  /** Host camera enhancements */
  filterCss?: string;
  activeFilterId?: string;
  onSelectFilter?: (id: string) => void;
  onApplyBeautyEffect?: (
    smoothness: number,
    whitening: number,
    sticker?: import('../../stores/beautyStore').ARStickerId
  ) => void;
  stickerState?: {
    stickers: import('../../hooks/useStickers').PlacedSticker[];
    selectedId: string | null;
    selectSticker: (id: string | null) => void;
    addSticker: (stickerId: string) => void;
    moveSticker: (id: string, x: number, y: number) => void;
    resizeSticker: (id: string, delta: number) => void;
    rotateSticker: (id: string, delta: number) => void;
    removeSticker: (id: string) => void;
    bringToFront: (id: string) => void;
  } | null;
  showFilters?: boolean;
  showStickers?: boolean;
  onToggleFilters?: () => void;
  onToggleStickers?: () => void;
  /** PK battle & interactive tools props */
  pkBattle?: any;
  pendingPkInvite?: any;
  onAcceptPkInvite?: (battleId: string) => void;
  onDeclinePkInvite?: (battleId: string) => void;
  onEndPkBattle?: (battleId: string) => void;
  onQuitPkBattle?: (battleId: string) => void;
  onSendPkGift?: (targetHostId: string, side: 'left' | 'right') => void;
  onRewardAudienceUser?: (userId: string, amount: number, note?: string, targetUserName?: string) => Promise<void>;
  socket?: any;
  currentStreamId?: string;
  localMediaStream?: MediaStream | null;
  facingMode?: 'user' | 'environment';
  onSetMirror?: (mirror: boolean) => void;
}
