export interface IGiftCategory {
  _id: string;
  slug: string;
  name: string;
  icon?: string;
  bannerText?: string;
  isLuckyCategory: boolean;
  isSystem: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt?: Date | string;
}

export interface IGift {
  _id: string;
  giftId: string;
  name: string;
  icon: string;
  priceDiamonds: number;
  animation?: string;
  animationUrl?: string;
  animationTier?: 'corner' | 'medium' | 'fullscreen';
  soundUrl?: string;
  categoryId?: string | IGiftCategory | null;
  isLucky?: boolean;
  isNew?: boolean;
  newUntil?: Date | string | null;
  isHot?: boolean;
  tags?: string[];
  comboEnabled?: boolean;
  deletedAt?: Date | string | null;
  isActive: boolean;
  order: number;
  createdAt: Date;
}

export interface CreateGiftInput {
  giftId: string;
  name: string;
  icon: string;
  priceDiamonds: number;
  animation?: string;
  animationUrl?: string;
  animationTier?: 'corner' | 'medium' | 'fullscreen';
  soundUrl?: string;
  categoryId?: string | null;
  isLucky?: boolean;
  isNew?: boolean;
  newUntil?: Date | string | null;
  isHot?: boolean;
  tags?: string[];
  comboEnabled?: boolean;
  order?: number;
}

export interface IGiftRevenueSplit {
  grossAmount: number;
  hostShare: number;
  agencyShare: number;
  platformShare: number;
  hostPercent: number;
  agencyPercent: number;
  platformPercent: number;
  agencyId?: string;
}

export interface ILuckyPrizeTier {
  multiplier: number;
  weight: number;
}

export interface ILuckyGiftConfig {
  _id?: string;
  scope: 'global' | 'gift';
  giftId?: string | null;
  enabled: boolean;
  killSwitch: boolean;
  rtpPercent: number;
  minMultiplier: number;
  maxMultiplier: number;
  dropCountMin: number;
  dropCountMax: number;
  bigWinThreshold: number;
  prizeTiers: ILuckyPrizeTier[];
  streakBoostEnabled: boolean;
}

export interface IRoomLevel {
  level: number;
  xp: number;
  nextLevelXp: number;
  progressPercent: number;
  totalXp: number;
  leveledUp?: boolean;
}

export interface IRoomWish {
  _id: string;
  roomType: 'live' | 'party';
  roomId: string;
  hostId: string;
  giftId: string;
  gift?: {
    _id: string;
    giftId: string;
    name: string;
    icon: string;
    priceDiamonds: number;
  };
  targetCount: number;
  receivedCount: number;
  status: 'active' | 'completed' | 'cleared';
}

export interface IGiftPopupEvent {
  id: string;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  sender: {
    _id: string;
    nickname: string;
    avatar?: string;
    level?: number;
  };
  receiver: {
    _id: string;
    nickname: string;
  };
  gift: {
    _id: string;
    giftId: string;
    name: string;
    icon: string;
    priceDiamonds: number;
    isLucky?: boolean;
  };
  quantity: number;
  comboCount: number;
  totalCost: number;
  timestamp: number;
}

export interface ILuckyWinEvent {
  id: string;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  sender: {
    _id: string;
    nickname: string;
    avatar?: string;
  };
  gift: {
    _id: string;
    name: string;
    icon: string;
  };
  drops: number[];
  totalWin: number;
  currency: 'coin';
  isBigWin: boolean;
  timestamp: number;
}

export interface IGlobalFeedEvent {
  id: string;
  source: 'lucky_gift' | 'lucky_spin' | 'aviator' | 'roulette' | 'teenpatti' | 'host_milestone' | 'system';
  message: string;
  highlightName?: string;
  amount?: number;
  ctaLabel?: string;
  ctaTarget?: string;
  roomType?: 'live' | 'party' | 'pk';
  roomId?: string;
  giftId?: string;
  timestamp: number;
}
