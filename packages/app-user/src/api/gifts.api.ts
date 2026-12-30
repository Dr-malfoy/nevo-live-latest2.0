import client from './client';
import type { ApiResponse, Gift } from '../types';

export interface GiftCategoryItem {
  _id: string;
  slug: string;
  name: string;
  icon?: string;
  bannerText?: string;
  isLuckyCategory: boolean;
  isSystem: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface CatalogGiftItem extends Gift {
  categoryId?: { _id: string; slug: string; name: string; isLuckyCategory?: boolean } | string | null;
  isLucky?: boolean;
  isNew?: boolean;
  newUntil?: string | null;
  isHot?: boolean;
  tags?: string[];
  comboEnabled?: boolean;
}

export interface GiftCatalogResponse {
  categories: GiftCategoryItem[];
  gifts: CatalogGiftItem[];
  quantityPresets: number[];
  maxComboBurst: number;
  luckyEnabled: boolean;
}

export interface SendGiftOptions {
  idempotencyKey?: string;
  roomType?: 'live' | 'party' | 'pk' | 'other';
  roomId?: string;
  pkBattleId?: string;
  comboCount?: number;
}

export interface SendGiftResult {
  senderBalance?: number;
  senderCoins?: number;
  senderDiamonds?: number;
  receiverEarned?: number;
  receiverDiamonds?: number;
  receiverCoins?: number;
  totalCost: number;
  luckyWin?: {
    drops: number[];
    totalPayout: number;
    currency: 'diamond' | 'coin';
    isBigWin: boolean;
    jackpotHit?: boolean;
    maxSingleWin?: number;
  } | null;
}

export const giftsApi = {
  list: () => client.get<ApiResponse<Gift[]>>('/gifts'),

  getCatalog: () => client.get<ApiResponse<GiftCatalogResponse>>('/gifts/catalog'),

  send: (
    receiverId: string,
    giftId: string,
    quantity = 1,
    sourceType: 'live' | 'party' | 'call' | 'other' = 'live',
    options?: SendGiftOptions
  ) =>
    client.post<ApiResponse<SendGiftResult>>('/gifts/send', {
      receiverId,
      giftId,
      quantity,
      sourceType,
      ...(options || {}),
    }),
};
