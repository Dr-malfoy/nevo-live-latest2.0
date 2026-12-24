import React, { useState } from 'react';
import {
  PiGiftFill as Gift,
  PiLockFill as Lock,
  PiMicrophoneFill as MicOn,
  PiMicrophoneSlashFill as MicOff,
  PiArmchairFill as Armchair,
  PiHouseFill as HouseIcon,
} from 'react-icons/pi';
import type { RoomSeat } from '../../api/party.api';
import type { UserPublic } from '../../types';
import { compactNumber, initial } from '../../lib/time';
import { getMediaUrl } from '../../lib/media';

export type PartyLayoutType = '4' | '9' | 'featured' | '16';

interface SeatBoardProps {
  host?: UserPublic | null;
  seats: RoomSeat[];
  seatCount: number;
  layout?: PartyLayoutType;
  roomCover?: string;
  currentUserId?: string;
  localCameraOn?: boolean;
  localMicOn?: boolean;
  remoteVideoUids?: Set<number>;
  onSeatPress: (seat: RoomSeat) => void;
  onHostPress?: () => void;
  pendingSeatIndex?: number | null;
}

interface TileProps {
  seat: RoomSeat;
  isHostTile?: boolean;
  isCompact?: boolean;
  isMini?: boolean;
  className?: string;
  roomCover?: string;
  currentUserId?: string;
  localCameraOn?: boolean;
  localMicOn?: boolean;
  remoteVideoUids?: Set<number>;
  isPending?: boolean;
  onPress: () => void;
}

const SeatTile: React.FC<TileProps> = ({
  seat,
  isHostTile = false,
  isCompact = false,
  isMini = false,
  className = '',
  roomCover,
  currentUserId,
  localCameraOn = false,
  localMicOn = false,
  remoteVideoUids,
  isPending = false,
  onPress,
}) => {
  const occupant = seat.userId && typeof seat.userId === 'object' ? seat.userId : null;
  const occId = occupant ? String((occupant as any)._id || (occupant as any).id || '') : '';
  const isSelf = Boolean(currentUserId && occId && occId === String(currentUserId));
  const seatAgoraUid = seat.agoraUid ? Number(seat.agoraUid) : undefined;

  const isLocalVideoActive = isSelf && localCameraOn;
  const isRemoteVideoActive =
    !isSelf &&
    Boolean(seat.videoEnabled || (seatAgoraUid && remoteVideoUids?.has(seatAgoraUid)));

  const isMicMuted = isSelf ? !localMicOn || Boolean(seat.isMuted) : Boolean(seat.isMuted);
  const giftVal = seat.giftValue ?? 0;

  const rawPhoto = isHostTile
    ? roomCover || occupant?.avatar || ''
    : occupant?.avatar || '';
  const photoSrc = rawPhoto ? getMediaUrl(rawPhoto) : '';
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onPress}
      className={`relative w-full h-full overflow-hidden bg-[#1D1533] hover:bg-[#241A40] active:brightness-110 transition-all text-left select-none ${className}`}
      aria-label={
        isHostTile
          ? `Host: ${occupant?.nickname || 'Host'}`
          : occupant
          ? `Seat ${seat.index}: ${occupant.nickname}`
          : `Seat ${seat.index}`
      }
    >
      {/* ── Base Cover / Centered Circular Profile Picture Fallback ──────── */}
      {occupant ? (
        <>
          <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-[#231546] via-[#170f2e] to-[#0e081f] flex flex-col items-center justify-center overflow-hidden">
            {photoSrc && (
              <img
                src={photoSrc}
                alt=""
                className="absolute inset-0 w-full h-full object-cover blur-xl opacity-35 scale-125"
                crossOrigin="anonymous"
              />
            )}
            <div
              className={`relative z-[1] rounded-full overflow-hidden border-2 border-purple-300/60 shadow-lg bg-[#2A1C52] flex items-center justify-center ${
                isMini ? 'w-8 h-8' : isCompact ? 'w-11 h-11' : 'w-14 h-14 sm:w-16 sm:h-16'
              }`}
            >
              {photoSrc && !imgFailed ? (
                <img
                  src={photoSrc}
                  alt={occupant.nickname || ''}
                  className="w-full h-full object-cover"
                  crossOrigin="anonymous"
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <span
                  className={`font-black text-white/90 ${
                    isMini ? 'text-xs' : isCompact ? 'text-sm' : 'text-xl'
                  }`}
                >
                  {initial(occupant.nickname)}
                </span>
              )}
            </div>
          </div>

          {/* Local Live Camera Video Layer */}
          {isLocalVideoActive && currentUserId && (
            <div
              id={`party-video-local-${currentUserId}`}
              className="absolute inset-0 w-full h-full z-[2] bg-black [&>div]:!w-full [&>div]:!h-full [&_video]:!w-full [&_video]:!h-full [&_video]:!object-cover [&_video]:scale-x-[-1]"
            />
          )}

          {/* Remote Live Camera Video Layer */}
          {isRemoteVideoActive && seatAgoraUid && (
            <div
              id={`speaker-video-uid-${seatAgoraUid}`}
              className="absolute inset-0 w-full h-full z-[2] bg-black [&>div]:!w-full [&>div]:!h-full [&_video]:!w-full [&_video]:!h-full [&_video]:!object-cover"
            />
          )}

          {/* Subtle top/bottom gradient overlays for badge & nickname legibility */}
          <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-black/45 to-transparent z-[3] pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 via-black/35 to-transparent z-[3] pointer-events-none" />
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#23193E]/90">
          {isPending ? (
            <div className="flex flex-col items-center justify-center gap-0.5 animate-pulse">
              <Lock className={`${isMini ? 'w-3.5 h-3.5' : 'w-5 h-5'} text-amber-300 animate-bounce`} />
              <span className="text-[9px] font-extrabold text-amber-300 uppercase tracking-tight">
                Wait
              </span>
            </div>
          ) : seat.isLocked ? (
            <Lock className={`${isMini ? 'w-3.5 h-3.5' : isCompact ? 'w-5 h-5' : 'w-6 h-6'} text-white/30`} />
          ) : (
            <Armchair
              className={`${
                isMini ? 'w-4 h-4' : isCompact ? 'w-5 h-5' : 'w-7 h-7'
              } ${seat.index === 2 ? 'text-[#F6E2BE]' : 'text-white/25'}`}
            />
          )}
        </div>
      )}

      {/* ── Top-Left Seat Number / Host Home Badge ─────────────────────── */}
      {isHostTile ? (
        <span
          className={`absolute top-1.5 left-1.5 z-[4] rounded-full bg-gradient-to-br from-[#FF8A34] to-[#FF5722] flex items-center justify-center shadow ${
            isMini ? 'w-4 h-4' : 'w-5 h-5'
          }`}
        >
          <HouseIcon className={`${isMini ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-white`} />
        </span>
      ) : (
        <span
          className={`absolute top-1.5 left-1.5 z-[4] rounded-full flex items-center justify-center font-bold ${
            isMini ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]'
          } ${
            occupant
              ? 'bg-black/50 text-white'
              : seat.index === 2
              ? 'bg-[#F6D794] text-[#4B3105]'
              : 'bg-black/45 text-white/70'
          }`}
        >
          {seat.index}
        </span>
      )}

      {/* ── Top-Right Gift Value Pill (Occupied Tiles) ─────────────────── */}
      {occupant && !isMini && (
        <span className="absolute top-1.5 right-1.5 z-[4] px-1.5 py-0.5 rounded-full bg-black/45 backdrop-blur-sm text-[9px] font-bold text-white flex items-center gap-0.5">
          <Gift className="w-2.5 h-2.5 text-pink-400 shrink-0" />
          <span>{compactNumber(giftVal)}</span>
        </span>
      )}

      {/* ── Bottom-Left Mic Status + Nickname (Occupied Tiles) ─────────── */}
      {occupant && (
        <div className="absolute inset-x-0 bottom-0 z-[4] px-1.5 pb-1.5 pt-2 flex items-center gap-1">
          {isMicMuted ? (
            <MicOff className={`${isMini ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-red-400 shrink-0`} />
          ) : (
            <MicOn className={`${isMini ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-emerald-400 shrink-0`} />
          )}
          <span
            className={`text-white font-semibold truncate drop-shadow leading-tight ${
              isMini ? 'text-[9px]' : isCompact ? 'text-[10px]' : 'text-[11px]'
            }`}
          >
            {occupant.nickname || 'User'}
          </span>
        </div>
      )}
    </button>
  );
};

export const SeatBoard = ({
  host,
  seats,
  seatCount,
  layout,
  roomCover,
  currentUserId,
  localCameraOn = false,
  localMicOn = false,
  remoteVideoUids,
  onSeatPress,
  onHostPress,
  pendingSeatIndex,
}: SeatBoardProps) => {
  const resolvedLayout: PartyLayoutType =
    layout ||
    (seatCount <= 4 ? '4' : seatCount === 8 ? 'featured' : seatCount === 9 ? '9' : '16');

  const totalSeats =
    resolvedLayout === '4'
      ? 4
      : resolvedLayout === '9'
      ? 9
      : resolvedLayout === 'featured'
      ? 8
      : 16;

  // Build deduplicated Seat 1 (Host) + Guest Seats 2..totalSeats
  const hostId = host?._id ? String(host._id) : '';
  const seat1Raw = seats.find((s) => s.index === 1);
  const hostSeat: RoomSeat = {
    index: 1,
    userId: host || seat1Raw?.userId || null,
    isLocked: true,
    isMuted: seat1Raw?.isMuted ?? false,
    giftValue: seat1Raw?.giftValue ?? 0,
    crown: seat1Raw?.crown ?? false,
    videoEnabled: seat1Raw?.videoEnabled ?? false,
    agoraUid: seat1Raw?.agoraUid ?? null,
  };

  const seenUserIds = new Set<string>(hostId ? [hostId] : []);
  const guestSeats: RoomSeat[] = Array.from({ length: Math.max(0, totalSeats - 1) }, (_, i) => {
    const index = i + 2;
    const found = seats.find((s) => s.index === index) ?? { index, isLocked: false };
    const occId = found.userId
      ? typeof found.userId === 'object'
        ? String((found.userId as any)._id || (found.userId as any).id || '')
        : String(found.userId)
      : '';
    if (occId) {
      if (seenUserIds.has(occId)) {
        return { ...found, userId: undefined };
      }
      seenUserIds.add(occId);
    }
    return found;
  });

  if (resolvedLayout === 'featured') {
    const rightTopSeat = guestSeats[0]; // Seat 2
    const rightBottomSeats = guestSeats.slice(1, 7); // Seats 3..8

    return (
      <div className="w-full h-[44dvh] min-h-[235px] max-h-[380px] grid grid-cols-6 grid-rows-4 gap-[1.5px] bg-white/10 rounded-lg overflow-hidden shadow-2xl border border-white/10">
        {/* Seat 1 (Host) — Tall left half */}
        <SeatTile
          seat={hostSeat}
          isHostTile
          className="col-span-3 row-span-4"
          roomCover={roomCover}
          currentUserId={currentUserId}
          localCameraOn={localCameraOn}
          localMicOn={localMicOn}
          remoteVideoUids={remoteVideoUids}
          onPress={() => onHostPress?.()}
        />

        {/* Seat 2 — Top-right */}
        {rightTopSeat && (
          <SeatTile
            seat={rightTopSeat}
            isCompact
            className="col-span-3 row-span-2"
            currentUserId={currentUserId}
            localCameraOn={localCameraOn}
            localMicOn={localMicOn}
            remoteVideoUids={remoteVideoUids}
            isPending={pendingSeatIndex === rightTopSeat.index}
            onPress={() => onSeatPress(rightTopSeat)}
          />
        )}

        {/* Seats 3..8 — 3x2 bottom-right mini tiles */}
        {rightBottomSeats.map((seat) => (
          <SeatTile
            key={seat.index}
            seat={seat}
            isMini
            className="col-span-1 row-span-1"
            currentUserId={currentUserId}
            localCameraOn={localCameraOn}
            localMicOn={localMicOn}
            remoteVideoUids={remoteVideoUids}
            isPending={pendingSeatIndex === seat.index}
            onPress={() => onSeatPress(seat)}
          />
        ))}
      </div>
    );
  }

  const gridClass =
    resolvedLayout === '4'
      ? 'grid-cols-2 grid-rows-2 h-[42dvh] min-h-[225px] max-h-[360px]'
      : resolvedLayout === '9'
      ? 'grid-cols-3 grid-rows-3 h-[44dvh] min-h-[235px] max-h-[385px]'
      : 'grid-cols-4 grid-rows-4 h-[44dvh] min-h-[240px] max-h-[395px]';

  const isCompact = resolvedLayout === '9' || resolvedLayout === '16';
  const isMini = resolvedLayout === '16';

  return (
    <div
      className={`w-full grid ${gridClass} gap-[1.5px] bg-white/10 rounded-lg overflow-hidden shadow-2xl border border-white/10`}
    >
      <SeatTile
        seat={hostSeat}
        isHostTile
        isCompact={isCompact}
        isMini={isMini}
        roomCover={roomCover}
        currentUserId={currentUserId}
        localCameraOn={localCameraOn}
        localMicOn={localMicOn}
        remoteVideoUids={remoteVideoUids}
        onPress={() => onHostPress?.()}
      />
      {guestSeats.map((seat) => (
        <SeatTile
          key={seat.index}
          seat={seat}
          isCompact={isCompact}
          isMini={isMini}
          currentUserId={currentUserId}
          localCameraOn={localCameraOn}
          localMicOn={localMicOn}
          remoteVideoUids={remoteVideoUids}
          isPending={pendingSeatIndex === seat.index}
          onPress={() => onSeatPress(seat)}
        />
      ))}
    </div>
  );
};
