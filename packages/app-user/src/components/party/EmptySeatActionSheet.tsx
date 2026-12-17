import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PiLockKeyFill as LockIcon, PiLockKeyOpenFill as UnlockIcon, PiUserPlusFill as InviteIcon, PiXBold as CloseIcon } from 'react-icons/pi';
import { getMediaUrl } from '../../lib/media';

interface EmptySeatActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  seatIndex: number;
  isLocked: boolean;
  roomId: string;
  socket: any;
  hostId?: string;
  onToggleLock: (seatIndex: number, locked: boolean) => void;
  onInviteUser: (targetUserId: string, seatIndex: number) => void;
}

export const EmptySeatActionSheet = ({
  isOpen,
  onClose,
  seatIndex,
  isLocked,
  roomId,
  socket,
  hostId,
  onToggleLock,
  onInviteUser,
}: EmptySeatActionSheetProps) => {
  const [viewers, setViewers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !socket || !roomId) return;
    setLoading(true);
    const onList = (payload: { viewers?: any[] }) => {
      setViewers((payload?.viewers || []).filter((v) => String(v._id) !== String(hostId)));
      setLoading(false);
    };
    socket.on('room:viewers:list', onList);
    socket.emit('room:viewers', { roomId });
    return () => {
      socket.off('room:viewers:list', onList);
    };
  }, [isOpen, socket, roomId, hostId]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center">
          <div className="absolute inset-0 bg-black/55" onClick={onClose} />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative w-full max-w-md bg-[#181629] border-t border-white/10 rounded-t-3xl p-4 text-white space-y-4 max-h-[65vh] flex flex-col safe-bottom"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Seat #{seatIndex} Controls</h3>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onToggleLock(seatIndex, !isLocked);
                onClose();
              }}
              className={`w-full py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-xs font-bold ${
                isLocked
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
              }`}
            >
              {isLocked ? <UnlockIcon className="w-4 h-4" /> : <LockIcon className="w-4 h-4" />}
              {isLocked ? `Unlock Seat #${seatIndex}` : `Lock Seat #${seatIndex}`}
            </button>

            <div className="flex-1 min-h-0 flex flex-col">
              <div className="text-xs font-semibold text-white/60 mb-2">Invite Viewer to Seat #{seatIndex}</div>
              {loading ? (
                <div className="py-6 text-center text-xs text-white/50">Loading viewers...</div>
              ) : viewers.length === 0 ? (
                <div className="py-6 text-center text-xs text-white/50">No viewers available to invite</div>
              ) : (
                <div className="overflow-y-auto space-y-2 pr-1">
                  {viewers.map((v) => (
                    <div
                      key={v._id}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center text-xs font-bold">
                          {v.avatar ? (
                            <img src={getMediaUrl(v.avatar)} alt={v.nickname} className="w-full h-full object-cover" />
                          ) : (
                            (v.nickname || 'V').charAt(0).toUpperCase()
                          )}
                        </div>
                        <span className="text-xs font-semibold truncate">{v.nickname || 'Viewer'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onInviteUser(v._id, seatIndex);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <InviteIcon className="w-3.5 h-3.5" /> Invite
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
