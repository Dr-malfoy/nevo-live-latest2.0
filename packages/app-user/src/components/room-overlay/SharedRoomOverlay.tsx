import { useEffect, useState, type ReactNode } from 'react';
import {
  roomOverlayApi,
  type RoomLevelState,
  type RoomWishState,
  type TopGifterItem,
} from '../../api/roomOverlay.api';
import { RoomTopBar } from './RoomTopBar';
import { WishWidget } from './WishWidget';
import { WomenHostMissionWidget } from './WomenHostMissionWidget';
import { GiftPopupStack } from './GiftPopupStack';
import { RoomChatPanel, type GlobalFeedMessage, type RoomSystemMessage } from './RoomChatPanel';
import type { RoomMessage } from '../live/types';

interface SharedRoomOverlayProps {
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  host: {
    _id: string;
    uid?: string | number;
    nickname: string;
    avatar?: string;
  };
  isHost: boolean;
  isFollowing: boolean;
  socket: any;
  messages: RoomMessage[];
  viewerCount: number;
  viewers?: any[];
  topGifters?: TopGifterItem[];
  pkAcceptedRoomIds?: string[];
  liveStartedAt?: string | Date;
  onToggleFollow?: () => void;
  onClose: () => void;
  onMinimize?: () => void;
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
  onOpenGift?: (tabSlug?: string, preselectGiftId?: string) => void;
  onOpenViewers?: () => void;
  onOpenWishModal?: () => void;
  middleSlot?: ReactNode;
  bottomSlot?: ReactNode;
}

const DEFAULT_LEVEL: RoomLevelState = {
  level: 1,
  xp: 0,
  nextLevelXp: 1000,
  progressPercent: 0,
  totalXp: 0,
};

export const SharedRoomOverlay = ({
  roomType,
  roomId,
  host,
  isHost,
  isFollowing,
  socket,
  messages,
  viewerCount,
  viewers: externalViewers,
  topGifters: externalTopGifters,
  pkAcceptedRoomIds,
  liveStartedAt,
  onToggleFollow,
  onClose,
  onMinimize,
  onUserClick,
  onOpenGift,
  onOpenViewers,
  onOpenWishModal,
  middleSlot,
  bottomSlot,
}: SharedRoomOverlayProps) => {
  const [roomLevel, setRoomLevel] = useState<RoomLevelState>(DEFAULT_LEVEL);
  const [wish, setWish] = useState<RoomWishState | null>(null);
  const [topGifters, setTopGifters] = useState<TopGifterItem[]>(externalTopGifters || []);
  const [viewers, setViewers] = useState<any[]>(externalViewers || []);
  const [totalViewers, setTotalViewers] = useState<number>(viewerCount);
  const [initialGlobalFeed, setInitialGlobalFeed] = useState<GlobalFeedMessage[]>([]);
  const [initialRoomEvents, setInitialRoomEvents] = useState<RoomSystemMessage[]>([]);

  useEffect(() => {
    setTotalViewers(viewerCount);
  }, [viewerCount]);

  useEffect(() => {
    if (externalViewers && externalViewers.length > 0) {
      setViewers((prev) => (prev === externalViewers ? prev : externalViewers));
    }
  }, [externalViewers]);

  useEffect(() => {
    if (externalTopGifters && externalTopGifters.length > 0) {
      setTopGifters((prev) => (prev === externalTopGifters ? prev : externalTopGifters));
    }
  }, [externalTopGifters]);

  // Hydrate overlay state when entering a room
  useEffect(() => {
    if (!roomId) return;
    let active = true;
    roomOverlayApi
      .getState(roomType, roomId)
      .then(({ data }) => {
        if (!active || !data.success || !data.data) return;
        const s = data.data;
        if (s.roomLevel) setRoomLevel(s.roomLevel);
        setWish(s.wish || null);
        if (s.topGifters?.length) setTopGifters(s.topGifters);
        if (s.viewers?.length) setViewers(s.viewers);
        if (typeof s.viewerCount === 'number') setTotalViewers(s.viewerCount);
        setInitialGlobalFeed(s.recentGlobalFeed || []);
        setInitialRoomEvents(s.recentRoomEvents || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [roomType, roomId]);

  // Real-time socket updates for level, wish, top gifters, and viewers
  useEffect(() => {
    if (!socket) return;

    const onLevel = (lvl: RoomLevelState) => {
      if (lvl) setRoomLevel(lvl);
    };
    const onWish = (payload: { wish: RoomWishState | null }) => {
      setWish(payload?.wish || null);
    };
    const onTopGifters = (payload: { topGifters: TopGifterItem[] }) => {
      if (Array.isArray(payload?.topGifters)) setTopGifters(payload.topGifters);
    };
    const onViewers = (payload: { viewers: any[]; total: number }) => {
      if (Array.isArray(payload?.viewers)) setViewers(payload.viewers);
      if (typeof payload?.total === 'number') setTotalViewers(payload.total);
    };

    socket.on('room:level-update', onLevel);
    socket.on('room:wish-update', onWish);
    socket.on('room:top-gifters-update', onTopGifters);
    socket.on('room:viewers-update', onViewers);

    return () => {
      socket.off('room:level-update', onLevel);
      socket.off('room:wish-update', onWish);
      socket.off('room:top-gifters-update', onTopGifters);
      socket.off('room:viewers-update', onViewers);
    };
  }, [socket]);

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between pointer-events-none safe-top safe-bottom">
      {/* Top Bar + Widgets */}
      <div className="flex flex-col gap-1.5">
        <RoomTopBar
          roomId={roomId}
          host={host}
          isHost={isHost}
          isFollowing={isFollowing}
          topGifters={topGifters}
          roomLevel={roomLevel}
          viewers={viewers}
          viewerCount={totalViewers}
          onToggleFollow={onToggleFollow}
          onUserClick={onUserClick}
          onOpenViewers={onOpenViewers}
          onMinimize={onMinimize}
          onClose={onClose}
        />

        {/* Widgets Row: Women Host Mission Circle (Pic 6) + Make A Wish Widget (Pic 2 & Pic 7) */}
        <div className="px-2.5 flex items-center gap-2 flex-wrap">
          {isHost && (
            <WomenHostMissionWidget
              socket={socket}
              liveStartedAt={liveStartedAt}
              onBeforeNavigate={onMinimize}
            />
          )}
          {roomType !== 'pk' && (
            <WishWidget
              wish={wish}
              isHost={isHost}
              onHostOpenWishModal={() => onOpenWishModal?.()}
              onViewerSendWish={(giftId) => onOpenGift?.(undefined, giftId)}
            />
          )}
        </div>

        {middleSlot && <div className="pointer-events-auto">{middleSlot}</div>}
      </div>

      {/* Gift Pop-ups + Lucky WIN Pop-ups (3s auto-remove, max 3 stacked) */}
      <GiftPopupStack socket={socket} roomId={roomId} acceptedRoomIds={pkAcceptedRoomIds} />

      {/* Bottom Area: All/Room/Chat panel + Bottom Action Bar */}
      <div className="flex flex-col gap-2 pb-1">
        <div className="px-2.5">
          <RoomChatPanel
            socket={socket}
            roomType={roomType}
            roomId={roomId}
            messages={messages}
            initialGlobalFeed={initialGlobalFeed}
            initialRoomEvents={initialRoomEvents}
            onUserClick={onUserClick}
            onOpenGiftTab={(tab, giftId) => onOpenGift?.(tab, giftId)}
            onMinimizeBeforeNavigate={onMinimize}
          />
        </div>
        {bottomSlot && <div className="pointer-events-auto">{bottomSlot}</div>}
      </div>
    </div>
  );
};
