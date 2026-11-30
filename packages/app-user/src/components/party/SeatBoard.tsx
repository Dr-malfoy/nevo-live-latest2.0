import { PiCrownFill as Crown, PiGiftFill as Gift, PiLockFill as Lock, PiMicrophoneSlashFill as MicOff, PiPlusBold as Plus, PiArmchairFill as Armchair } from 'react-icons/pi';
import type { RoomSeat } from '../../api/party.api';
import type { UserPublic } from '../../types';
import { compactNumber, initial } from '../../lib/time';

interface SeatBoardProps {
  host?: UserPublic | null;
  seats: RoomSeat[];
  seatCount: number;
  onSeatPress: (seat: RoomSeat) => void;
  onHostPress?: () => void;
  pendingSeatIndex?: number | null;
}

const ROWS = [2, 3, 5, 5];

const SeatSlot = ({
  seat,
  onPress,
  isPending,
}: {
  seat: RoomSeat;
  onPress: () => void;
  isPending?: boolean;
}) => {
  const occupant = seat.userId && typeof seat.userId === 'object' ? seat.userId : null;
  const giftVal = seat.giftValue ?? 0;

  return (
    <button
      onClick={onPress}
      className="flex flex-col items-center gap-1 w-[56px] shrink-0"
      aria-label={occupant ? `Seat ${seat.index}: ${occupant.nickname}` : `Seat ${seat.index}`}
    >
      <span className="relative">
        <span
          className={`w-[48px] h-[48px] rounded-full flex items-center justify-center overflow-hidden transition-all active:scale-95 ${
            occupant
              ? 'bg-white/10 ring-2 ring-purple-400/60 shadow-md'
              : isPending
              ? 'bg-amber-500/20 ring-2 ring-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.6)] animate-pulse'
              : 'bg-white/10 border border-white/20'
          }`}
        >
          {occupant ? (
            occupant.avatar ? (
              <img src={occupant.avatar} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-white text-sm font-bold">
                {initial(occupant.nickname)}
              </span>
            )
          ) : isPending ? (
            <div className="flex flex-col items-center justify-center">
              <Lock className="w-3.5 h-3.5 text-amber-300 animate-bounce" />
              <span className="text-[8px] font-black text-amber-300 uppercase tracking-tighter">Wait</span>
            </div>
          ) : seat.isLocked ? (
            <Lock className="w-4 h-4 text-white/40" />
          ) : (
            <div className="flex flex-col items-center justify-center gap-0.5">
              <Armchair className="w-4 h-4 text-white/40" />
              <span className="text-[9px] font-bold text-white/60">{seat.index}</span>
            </div>
          )}
        </span>

        {!occupant && isPending && (
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 flex items-center justify-center shadow">
            <span className="w-2 h-2 rounded-full bg-white animate-ping" />
          </span>
        )}
        {!occupant && !seat.isLocked && !isPending && (
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-pink-500 flex items-center justify-center shadow">
            <Plus className="w-2.5 h-2.5 text-white" strokeWidth={3} />
          </span>
        )}
        {occupant && (
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-black/60 border border-white/30 flex items-center justify-center">
            {seat.isMuted ? (
              <MicOff className="w-2.5 h-2.5 text-red-400" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </span>
        )}
      </span>

      <span className="text-[10px] text-white/90 font-medium truncate w-full text-center leading-tight">
        {occupant ? (
          occupant.nickname
        ) : isPending ? (
          <span className="text-amber-300 font-bold">Waiting...</span>
        ) : (
          `Seat ${seat.index}`
        )}
      </span>

      <span className="text-[9px] text-pink-300 font-bold flex items-center gap-0.5 leading-none">
        <Gift className="w-2.5 h-2.5 text-pink-400 shrink-0" />
        {compactNumber(giftVal)}
      </span>
    </button>
  );
};

export const SeatBoard = ({
  host,
  seats,
  seatCount,
  onSeatPress,
  onHostPress,
  pendingSeatIndex,
}: SeatBoardProps) => {
  const is8Seats = seatCount <= 8;

  // Fill gaps so the board renders the exact seatCount requested.
  // Seat 1 is the host's centre circle, so there are (seatCount - 1) guest seats.
  // Deduplicate so neither the host nor any user ever appears twice on the board.
  const hostId = host?._id ? String(host._id) : '';
  const seenUserIds = new Set<string>(hostId ? [hostId] : []);
  const filled: RoomSeat[] = Array.from({ length: Math.max(0, seatCount - 1) }, (_, i) => {
    const index = i + 2; // seat 1 is the host's centre circle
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

  // For 8 seats:
  // Row 1: Seat 2, Host (centre), Seat 3 (2 guest seats + 1 host = 3 seats)
  // Row 2: Seats 4, 5, 6, 7, 8 (5 guest seats)
  // Total = 1 Host + 7 guest seats = 8 seats!
  //
  // For 16 seats:
  // Row 1: Seat 2, Host (centre), Seat 3 (2 guest seats + 1 host = 3 seats)
  // Row 2: Seats 4, 5, 6 (3 guest seats)
  // Row 3: Seats 7, 8, 9, 10, 11 (5 guest seats)
  // Row 4: Seats 12, 13, 14, 15, 16 (5 guest seats)
  // Total = 1 Host + 15 guest seats = 16 seats!
  const row1Seats = filled.slice(0, 2);
  const row2Seats = is8Seats ? filled.slice(2, 7) : filled.slice(2, 5);
  const row3Seats = is8Seats ? [] : filled.slice(5, 10);
  const row4Seats = is8Seats ? [] : filled.slice(10, 15);

  return (
    <div
      className="relative rounded-3xl px-2 py-4 border border-white/10 shadow-2xl overflow-hidden"
      style={{
        background:
          'radial-gradient(80% 60% at 50% 0%, rgba(168,85,247,0.3) 0%, transparent 80%), linear-gradient(180deg,#1c0d3d 0%,#12082b 100%)',
      }}
    >
      {/* Row 1 — Left Seat, Host (centre), Right Seat */}
      <div className="flex justify-center items-center gap-4 mb-4">
        {row1Seats[0] && (
          <SeatSlot
            seat={row1Seats[0]}
            isPending={pendingSeatIndex === row1Seats[0].index}
            onPress={() => onSeatPress(row1Seats[0])}
          />
        )}

        {/* Host — centre, large */}
        <div className="flex flex-col items-center gap-1">
          <button onClick={onHostPress} className="relative" aria-label="Host">
            <span className="w-[68px] h-[68px] rounded-full overflow-hidden bg-white/10 flex items-center justify-center ring-2 ring-yellow-400 shadow-[0_0_20px_rgba(250,204,21,0.4)]">
              {host?.avatar ? (
                <img src={host.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-white text-xl font-bold">
                  {initial(host?.nickname)}
                </span>
              )}
            </span>
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 h-4 px-2 rounded-full bg-gradient-to-r from-yellow-400 to-amber-500 text-black text-[9px] font-black tracking-wider flex items-center shadow">
              HOST
            </span>
          </button>
          <span className="text-xs text-white font-bold truncate max-w-[100px] mt-1">
            {host?.nickname ?? 'Host'}
          </span>
        </div>

        {row1Seats[1] && (
          <SeatSlot
            seat={row1Seats[1]}
            isPending={pendingSeatIndex === row1Seats[1].index}
            onPress={() => onSeatPress(row1Seats[1])}
          />
        )}
      </div>

      {/* Row 2 */}
      {row2Seats.length > 0 && (
        <div className={`flex justify-center ${is8Seats ? 'gap-1.5' : 'gap-3'} ${row3Seats.length > 0 ? 'mb-4' : ''}`}>
          {row2Seats.map((seat) => (
            <SeatSlot
              key={seat.index}
              seat={seat}
              isPending={pendingSeatIndex === seat.index}
              onPress={() => onSeatPress(seat)}
            />
          ))}
        </div>
      )}

      {/* Row 3 (5 seats) */}
      {row3Seats.length > 0 && (
        <div className="flex justify-center gap-1.5 mb-4">
          {row3Seats.map((seat) => (
            <SeatSlot
              key={seat.index}
              seat={seat}
              isPending={pendingSeatIndex === seat.index}
              onPress={() => onSeatPress(seat)}
            />
          ))}
        </div>
      )}

      {/* Row 4 (5 seats) */}
      {row4Seats.length > 0 && (
        <div className="flex justify-center gap-1.5">
          {row4Seats.map((seat) => (
            <SeatSlot
              key={seat.index}
              seat={seat}
              isPending={pendingSeatIndex === seat.index}
              onPress={() => onSeatPress(seat)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
