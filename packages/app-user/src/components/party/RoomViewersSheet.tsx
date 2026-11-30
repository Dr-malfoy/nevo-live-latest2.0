import React from 'react';
import {
  PiUsersFill as UsersIcon,
  PiXBold as CloseIcon,
  PiChairFill as SeatIcon,
} from 'react-icons/pi';
import { Avatar } from '../user';

export interface RoomViewerItem {
  _id: string;
  uid?: string;
  nickname: string;
  avatar?: string;
  level?: number;
}

interface RoomViewersSheetProps {
  isOpen: boolean;
  onClose: () => void;
  viewers: RoomViewerItem[];
  loading?: boolean;
  isHost: boolean;
  hostId?: string;
  seatedUserIds: Set<string>;
  onSelectUser: (userId: string) => void;
  onInviteToSeat: (viewer: RoomViewerItem) => void;
}

export const RoomViewersSheet: React.FC<RoomViewersSheetProps> = ({
  isOpen,
  onClose,
  viewers,
  loading = false,
  isHost,
  hostId,
  seatedUserIds,
  onSelectUser,
  onInviteToSeat,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[70vh] flex flex-col bg-[#1F133D] border-t border-white/15 rounded-t-3xl p-5 pb-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <UsersIcon className="w-5 h-5 text-purple-400" />
            <h3 className="text-base font-bold text-white">
              Party Viewers ({viewers.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white active:scale-95 transition"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 overflow-y-auto space-y-2 pr-1">
          {loading ? (
            <p className="text-center text-xs text-white/50 py-8">Loading viewers…</p>
          ) : viewers.length === 0 ? (
            <p className="text-center text-xs text-white/50 py-8">No viewers in the room yet</p>
          ) : (
            viewers.map((v) => {
              const vId = String(v._id);
              const isViewerHost = hostId && vId === String(hostId);
              const isViewerSeated = isViewerHost || seatedUserIds.has(vId);

              return (
                <div
                  key={vId}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectUser(vId);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <Avatar src={v.avatar} name={v.nickname} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {v.nickname}
                      </p>
                      <p className="text-[10px] text-white/50">
                        {isViewerHost ? 'Host' : isViewerSeated ? 'On Seat' : 'Audience'}
                      </p>
                    </div>
                  </button>

                  {isHost && !isViewerSeated && (
                    <button
                      type="button"
                      onClick={() => onInviteToSeat(v)}
                      className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 text-white text-xs font-bold shadow active:scale-95 transition"
                    >
                      <SeatIcon className="w-3.5 h-3.5" />
                      <span>Invite</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
