import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { streamsApi } from '../api/streams.api';
import { partyApi } from '../api/party.api';

interface UseRoomSwipeScrollOptions {
  roomType: 'live' | 'party';
  currentId: string;
  disabled?: boolean;
}

const SWIPE_THRESHOLD_PX = 60;
const SWIPE_COOLDOWN_MS = 550;

/**
 * Reels-style vertical swipe scrolling between Live streams or UNLOCKED Party rooms.
 * Strictly skips locked/private party rooms (`isPrivate === true`).
 */
export function useRoomSwipeScroll({
  roomType,
  currentId,
  disabled = false,
}: UseRoomSwipeScrollOptions) {
  const navigate = useNavigate();
  const [candidates, setCandidates] = useState<string[]>([]);
  const [dragDeltaY, setDragDeltaY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const isTransitioningRef = useRef(false);
  const dragDeltaYRef = useRef(0);

  const loadCandidates = useCallback(async () => {
    if (disabled) return;
    try {
      if (roomType === 'live') {
        const { data } = await streamsApi.getFeed({ limit: 30 });
        if (data.success && Array.isArray(data.data)) {
          const ids = data.data
            .filter((s: any) => s && s._id && s.status !== 'ended')
            .map((s: any) => String(s._id));
          if (ids.length > 0) setCandidates(ids);
        }
      } else {
        const { data } = await partyApi.listRooms({ limit: 30 });
        if (data.success && Array.isArray(data.data)) {
          // NEVER navigate into locked/private party rooms via swipe
          const ids = data.data
            .filter((r: any) => r && r._id && r.isPrivate !== true && r.status !== 'closed')
            .map((r: any) => String(r._id));
          if (ids.length > 0) setCandidates(ids);
        }
      }
    } catch {
      // Non-fatal
    }
  }, [roomType, disabled]);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates, currentId]);

  const navigateStep = useCallback(
    (direction: 1 | -1) => {
      if (disabled || isTransitioningRef.current) return;
      const list = candidates.filter((id) => id !== currentId);
      if (list.length === 0) return;
      const idx = candidates.indexOf(currentId);
      let nextId: string;
      if (idx === -1) {
        nextId = direction > 0 ? list[0] : list[list.length - 1];
      } else {
        const nextIdx = (idx + direction + candidates.length) % candidates.length;
        nextId = candidates[nextIdx];
        if (nextId === currentId && list.length > 0) nextId = list[0];
      }
      if (!nextId || nextId === currentId) return;
      isTransitioningRef.current = true;
      setTimeout(() => {
        isTransitioningRef.current = false;
      }, SWIPE_COOLDOWN_MS);
      navigate(roomType === 'party' ? `/party/${nextId}` : `/live/${nextId}`, { replace: true });
    },
    [candidates, currentId, disabled, navigate, roomType]
  );

  const shouldIgnoreTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    if (target.closest('[data-room-scrollable="true"], .overflow-y-auto, .overflow-auto')) return true;
    const tag = target.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button';
  };

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (disabled || e.touches.length !== 1 || shouldIgnoreTarget(e.target)) {
        activeRef.current = false;
        return;
      }
      startYRef.current = e.touches[0].clientY;
      startXRef.current = e.touches[0].clientX;
      activeRef.current = true;
      dragDeltaYRef.current = 0;
      setDragDeltaY(0);
    },
    [disabled]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!activeRef.current || startYRef.current === null || startXRef.current === null) return;
      const dy = e.touches[0].clientY - startYRef.current;
      const dx = e.touches[0].clientX - startXRef.current;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dy) < 20) {
        activeRef.current = false;
        setDragDeltaY(0);
        return;
      }
      const clamped = Math.max(-140, Math.min(140, dy));
      dragDeltaYRef.current = clamped;
      setDragDeltaY(clamped);
    },
    []
  );

  const onTouchEnd = useCallback(() => {
    if (!activeRef.current) {
      dragDeltaYRef.current = 0;
      setDragDeltaY(0);
      return;
    }
    const dy = dragDeltaYRef.current;
    activeRef.current = false;
    startYRef.current = null;
    startXRef.current = null;
    dragDeltaYRef.current = 0;
    setDragDeltaY(0);

    if (dy <= -SWIPE_THRESHOLD_PX) {
      navigateStep(1);
    } else if (dy >= SWIPE_THRESHOLD_PX) {
      navigateStep(-1);
    }
  }, [navigateStep]);

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (disabled || isTransitioningRef.current || shouldIgnoreTarget(e.target)) return;
      if (Math.abs(e.deltaY) < 40) return;
      if (e.deltaY > 0) navigateStep(1);
      else navigateStep(-1);
    },
    [disabled, navigateStep]
  );

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreTarget(e.target)) return;
      if (e.key === 'ArrowDown') navigateStep(1);
      else if (e.key === 'ArrowUp') navigateStep(-1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, navigateStep]);

  return {
    dragDeltaY,
    swipeHandlers: disabled
      ? {}
      : {
          onTouchStart,
          onTouchMove,
          onTouchEnd,
          onWheel,
        },
  };
}
