import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiHeartFill as Heart,
  PiGiftFill as GiftIcon,
  PiCameraRotateFill as CameraRotate,
  PiSquaresFourFill as Grid,
  PiGameControllerFill as GameController,
  PiVideoCameraFill as VideoOn,
  PiVideoCameraSlashFill as VideoOff,
  PiChatCircleDotsFill as ChatIcon,
} from 'react-icons/pi';
import { BsGrid } from 'react-icons/bs';
import { MouthIcon, MouthOffIcon } from './MouthIcons';
import { MessageInput, type MentionUser } from './MessageInput';

interface BottomToolbarProps {
  isHost: boolean;
  videoEnabled: boolean;
  cameraOn: boolean;
  micOn: boolean;
  isSpeaker?: boolean;
  micRequestPending?: boolean;
  cameraApproved?: boolean;
  cameraRequestPending?: boolean;
  onRequestCamera?: () => void;
  isFollowing: boolean;
  likeCount: number;
  onLike: () => void;
  onReact?: (emoji: string) => void;
  onOpenGift: () => void;
  onShare: () => void;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onRequestMic?: () => void;
  onSwitchCamera: () => void;
  onToggleFilters: () => void;
  onLeave: () => void;
  onEnd: () => void;
  onChatSend: (message: string, mentions?: string[]) => void;
  mentionUsers?: MentionUser[];
  socket?: any;
  roomType?: 'live' | 'party' | 'pk';
  roomId?: string;
  onOpenMenu?: () => void;
  onOpenPK?: () => void;
  onOpenGames?: () => void;
  elapsed?: string;
}

interface RoundBtnProps {
  label: string;
  onClick: () => void;
  active?: boolean;
  activeClass?: string;
  children: React.ReactNode;
}

const RoundBtn = ({ label, onClick, active, activeClass, children }: RoundBtnProps) => (
  <motion.button
    whileTap={{ scale: 0.88 }}
    aria-label={label}
    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full glass-chip flex items-center justify-center hover:bg-white/20 transition-colors shrink-0 ${
      active ? activeClass || 'text-pink-400' : ''
    }`}
    onClick={onClick}
  >
    {children}
  </motion.button>
);

/**
 * Love button — fires on tap with heart burst.
 * Placed beside the Gift button.
 */
const LoveBtn = ({ onTap }: { onTap: () => void }) => {
  const [sent, setSent] = useState(false);
  const [pop, setPop] = useState(false);
  const cooldown = useRef(false);

  const handlePress = () => {
    if (cooldown.current) return;
    cooldown.current = true;
    setSent(true);
    setPop(true);
    onTap();
    setTimeout(() => setPop(false), 420);
    setTimeout(() => {
      cooldown.current = false;
    }, 1200);
  };

  return (
    <div className="relative flex items-center justify-center shrink-0">
      <motion.button
        aria-label="Send Love"
        onClick={handlePress}
        whileTap={{ scale: 0.82 }}
        animate={pop ? { scale: [1, 1.35, 0.92, 1] } : { scale: 1 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ${
          sent
            ? 'bg-gradient-to-tr from-pink-500 to-rose-500 shadow-[0_0_14px_rgba(244,63,94,0.55)] border border-pink-300/40'
            : 'bg-white/15 hover:bg-white/25 border border-white/20'
        }`}
      >
        <Heart
          className={`w-4 h-4 sm:w-5 sm:h-5 transition-colors duration-300 ${
            sent ? 'text-white' : 'text-pink-300'
          }`}
        />
      </motion.button>

      {/* Floating ❤️ mini burst on tap */}
      <AnimatePresence>
        {pop && (
          <motion.span
            key="lovepop"
            initial={{ opacity: 1, y: 0, scale: 0.9 }}
            animate={{ opacity: 0, y: -36, scale: 1.25 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="absolute -top-9 text-lg pointer-events-none select-none"
          >
            ❤️
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
};

export const BottomToolbar = ({
  isHost,
  videoEnabled,
  cameraOn,
  micOn,
  isSpeaker = false,
  micRequestPending = false,
  cameraApproved = false,
  cameraRequestPending = false,
  onRequestCamera,
  isFollowing,
  likeCount,
  onLike,
  onReact,
  onOpenGift,
  onShare,
  onToggleCamera,
  onToggleMic,
  onRequestMic,
  onSwitchCamera,
  onToggleFilters,
  onLeave,
  onEnd,
  onChatSend,
  mentionUsers,
  socket,
  roomType = 'live',
  roomId,
  onOpenMenu,
  onOpenPK,
  onOpenGames,
  elapsed,
}: BottomToolbarProps) => {
  const [chatOpen, setChatOpen] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut', delay: 0.1 }}
      className="relative z-30 w-full px-2.5 sm:px-4 pt-1 pb-1 pointer-events-none shrink-0"
    >
      {chatOpen ? (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/25 pointer-events-auto"
            onClick={() => setChatOpen(false)}
          />
          <div className="relative z-40 w-full pointer-events-auto">
            <MessageInput
              onSend={onChatSend}
              autoFocus
              onClose={() => setChatOpen(false)}
              mentionUsers={mentionUsers}
              socket={socket}
              roomType={roomType}
              roomId={roomId}
            />
          </div>
        </>
      ) : (
        /* ── Responsive Single Bottom Row: Chat Button | Controls | PK | Game | Gift ── */
        <div className="flex items-center justify-between gap-2 pointer-events-auto w-full max-w-full">
          {/* Left: Compact Chat Button + Mic */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => setChatOpen(true)}
              aria-label="Open chat"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/45 border border-white/15 backdrop-blur-md flex items-center justify-center text-white/90 hover:bg-black/65 transition-all shadow-md shrink-0"
            >
              <ChatIcon className="w-5 h-5" />
            </motion.button>

            {/* Mic toggle / request */}
            {isHost || isSpeaker ? (
              <motion.button
                whileTap={{ scale: 0.9 }}
                aria-label={micOn ? 'Mute' : 'Unmute'}
                onClick={() => onToggleMic()}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/30 border border-white/15 backdrop-blur-md flex items-center justify-center shrink-0"
              >
                <img
                  src="/assest/logos/mic_button_logo.png"
                  alt="Mic"
                  className={`w-5 h-5 object-contain brightness-0 invert ${!micOn ? 'opacity-50' : ''}`}
                />
              </motion.button>
            ) : (
              <motion.button
                whileTap={{ scale: 0.9 }}
                aria-label={micRequestPending ? 'Requested' : 'Request Mic'}
                onClick={() => {
                  if (onRequestMic) onRequestMic();
                }}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/30 border border-white/15 backdrop-blur-md flex items-center justify-center shrink-0 ${micRequestPending ? 'animate-pulse' : ''}`}
              >
                <img
                  src="/assest/logos/mic_button_logo.png"
                  alt="Request Mic"
                  className="w-5 h-5 object-contain brightness-0 invert"
                />
              </motion.button>
            )}
          </div>

          {/* Right: icon buttons in a responsive row */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Menu (Live Tools — Camera Switch, Beauty, etc.) */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              aria-label="Menu"
              onClick={onOpenMenu || (() => {})}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/30 border border-white/15 backdrop-blur-md flex items-center justify-center shrink-0"
            >
              <BsGrid className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </motion.button>

            {/* Camera toggle / request for seated co-speakers */}
            {!isHost && isSpeaker && videoEnabled && (
              cameraApproved ? (
                <RoundBtn
                  label={cameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
                  onClick={() => onToggleCamera()}
                  active={cameraOn}
                  activeClass="text-cyan-400"
                >
                  {cameraOn ? (
                    <VideoOn className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
                  ) : (
                    <VideoOff className="w-4 h-4 sm:w-5 sm:h-5 text-white/90" />
                  )}
                </RoundBtn>
              ) : (
                <RoundBtn
                  label={cameraRequestPending ? 'Camera Requested' : 'Request Camera'}
                  onClick={() => {
                    if (onRequestCamera) onRequestCamera();
                  }}
                  active={cameraRequestPending}
                  activeClass="text-amber-400 animate-pulse border-amber-400"
                >
                  <VideoOn
                    className={`w-4 h-4 sm:w-5 sm:h-5 ${cameraRequestPending ? 'text-amber-400' : 'text-white/90'}`}
                  />
                </RoundBtn>
              )
            )}

            {/* PK Battle button (Host only) */}
            {isHost && onOpenPK && (
              <motion.button
                whileTap={{ scale: 0.88 }}
                aria-label="PK Battle"
                onClick={onOpenPK}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-transparent flex items-center justify-center shrink-0 active:scale-90 transition-transform"
              >
                <img
                  src="/assest/logos/pk_logo.png"
                  alt="PK"
                  className="w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
                />
              </motion.button>
            )}

            {/* Teen Patti Gold shortcut button (placed beside gift) */}
            {onOpenGames && (
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={onOpenGames}
                aria-label="Play Teen Patti Gold"
                title="Teen Patti Gold"
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-transparent flex items-center justify-center shrink-0"
              >
                <img
                  src="/assest/game_cover/teen_patti_shortcut.png"
                  alt="Teen Patti Gold"
                  className="w-full h-full object-contain"
                />
              </motion.button>
            )}

            {/* 🎁 Gift button */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={onOpenGift}
              aria-label="Gift"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-transparent flex items-center justify-center shrink-0"
            >
              <img
                src="/assest/logos/gift_logo.png"
                alt="Gift"
                className="w-full h-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
              />
            </motion.button>
          </div>
        </div>
      )}
    </motion.div>
  );
};
