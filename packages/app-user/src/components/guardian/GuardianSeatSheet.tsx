import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  PiQuestionBold as HelpIcon,
  PiXBold as CloseIcon,
  PiShieldCheckFill as ShieldIcon,
  PiClockFill as ClockIcon,
} from 'react-icons/pi';
import type { UserGuardiansResponse } from '../../api/guardian.api';
import { GUARDIAN_THEMES } from '../../lib/guardianConfig';
import { GuardianFrameWidget } from './GuardianFrameWidget';
import { Avatar } from '../user/Avatar';

interface GuardianSeatSheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: {
    _id: string;
    uid?: string;
    nickname: string;
    avatar?: string;
  };
  guardianData: UserGuardiansResponse | null;
  isSelf?: boolean;
}

export const GuardianSeatSheet: React.FC<GuardianSeatSheetProps> = ({
  isOpen,
  onClose,
  targetUser,
  guardianData,
  isSelf = false,
}) => {
  const navigate = useNavigate();
  const [showHelp, setShowHelp] = useState(false);

  const primary = guardianData?.primaryGuardian || null;
  const alternates = guardianData?.alternateMembers || [];
  const activeTier = primary?.tier || null;
  const tierTheme = activeTier ? GUARDIAN_THEMES[activeTier] : null;

  const handleOpenGuardian = () => {
    onClose();
    if (isSelf) {
      navigate('/guardian');
    } else {
      navigate(`/guardian?targetUserId=${encodeURIComponent(targetUser._id)}`);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-[2px] flex items-end justify-center"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 310 }}
            className="w-full max-w-md rounded-t-[28px] overflow-hidden relative text-white shadow-2xl border-t border-white/15"
            style={{
              background:
                'radial-gradient(120% 75% at 50% 0%, #4C1D95 0%, #240D4E 42%, #110524 100%)',
              minHeight: '58vh',
              maxHeight: '82vh',
            }}
          >
            {/* Subtle diagonal speed rays at top like reference */}
            <div
              className="absolute inset-x-0 top-0 h-56 opacity-25 pointer-events-none"
              style={{
                background:
                  'repeating-linear-gradient(135deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 2px, transparent 2px, transparent 14px)',
                maskImage: 'linear-gradient(180deg, black 10%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(180deg, black 10%, transparent 100%)',
              }}
            />

            {/* Drag Handle & Top Help Button */}
            <div className="relative z-10 flex items-center justify-between px-4 pt-3">
              <div className="w-8" />
              <div className="w-10 h-1 rounded-full bg-white/25" />
              <button
                type="button"
                onClick={() => setShowHelp((prev) => !prev)}
                aria-label="Guardian rules"
                className="w-8 h-8 rounded-full border border-white/30 bg-white/10 flex items-center justify-center text-white/90 active:scale-95 transition-transform"
              >
                {showHelp ? <CloseIcon className="w-4 h-4" /> : <HelpIcon className="w-4 h-4" />}
              </button>
            </div>

            {/* Optional Help Overlay */}
            <AnimatePresence>
              {showHelp && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="mx-4 mt-2 p-3.5 rounded-2xl bg-black/50 border border-white/15 text-xs text-white/85 space-y-1.5 backdrop-blur-md relative z-20"
                >
                  <p className="font-bold text-amber-300 flex items-center gap-1.5">
                    <ShieldIcon className="w-4 h-4" />
                    How Guardian Works
                  </p>
                  <p>
                    • Become a user&apos;s <span className="font-semibold text-white">Silver</span>,{' '}
                    <span className="font-semibold text-amber-300">Gold</span>, or{' '}
                    <span className="font-semibold text-fuchsia-300">Diamond</span> Guardian using Diamonds.
                  </p>
                  <p>
                    • The highest-tier active Guardian holds the main Guardian Seat and displays their tier frame on the user&apos;s profile.
                  </p>
                  <p>
                    • Other active Guardians appear in Alternate Members and enjoy full room perks.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Body */}
            <div className="relative z-10 px-5 pt-2 pb-6 flex flex-col justify-between min-h-[52vh]">
              {/* Primary Guardian Seat Showcase */}
              <div className="flex flex-col items-center text-center">
                <div className="relative">
                  <GuardianFrameWidget
                    tier={primary ? primary.tier : 'silver'}
                    avatar={primary?.guardianUser?.avatar}
                    nickname={primary?.guardianUser?.nickname}
                    size="xl"
                    showEmptySeatWhenNone={!primary}
                    onClick={
                      primary?.guardianUser?._id
                        ? () => {
                            onClose();
                            navigate(`/user/${primary.guardianUser!._id}`);
                          }
                        : undefined
                    }
                  />
                </div>

                {primary && primary.guardianUser ? (
                  <div className="mt-1 space-y-1.5">
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/user/${primary.guardianUser!._id}`);
                        }}
                        className="text-base font-extrabold text-white tracking-tight hover:underline active:opacity-80"
                      >
                        {primary.guardianUser.nickname}
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-slate-950 bg-gradient-to-r ${
                          tierTheme?.badgeGradient || 'from-slate-200 to-sky-300'
                        }`}
                      >
                        {primary.tierName}
                      </span>
                    </div>
                    <p className="text-xs text-white/65 flex items-center justify-center gap-1.5">
                      <ClockIcon className="w-3.5 h-3.5 text-amber-300" />
                      <span>
                        {primary.remainingDays > 0
                          ? `${primary.remainingDays} day${primary.remainingDays === 1 ? '' : 's'} remaining`
                          : 'Expires soon'}
                      </span>
                      <span className="text-white/30">•</span>
                      <span>Guarding {targetUser.nickname}</span>
                    </p>
                  </div>
                ) : (
                  <div className="mt-1">
                    <p className="text-base font-bold text-white/95">Empty seat</p>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      Be the first Guardian for {targetUser.nickname}
                    </p>
                  </div>
                )}
              </div>

              {/* Alternate Member Section */}
              <div className="my-5">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex-1 h-px bg-white/10" />
                  <span className="text-xs font-medium text-white/45">Alternate member</span>
                  <div className="flex-1 h-px bg-white/10" />
                </div>

                {alternates.length === 0 ? (
                  <p className="text-center text-xs text-white/30 py-6">
                    No alternate member...
                  </p>
                ) : (
                  <div className="flex items-center justify-center gap-3 flex-wrap py-2">
                    {alternates.slice(0, 6).map((alt) => (
                      <button
                        key={alt._id}
                        type="button"
                        onClick={() => {
                          if (alt.guardianUser?._id) {
                            onClose();
                            navigate(`/user/${alt.guardianUser._id}`);
                          }
                        }}
                        className="flex flex-col items-center gap-1 group"
                      >
                        <div className="relative">
                          <Avatar
                            src={alt.guardianUser?.avatar}
                            nickname={alt.guardianUser?.nickname || 'G'}
                            size="md"
                            ringed
                          />
                          <span
                            className={`absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-full text-[8px] font-black uppercase text-slate-950 bg-gradient-to-r ${
                              GUARDIAN_THEMES[alt.tier].badgeGradient
                            }`}
                          >
                            {alt.tier}
                          </span>
                        </div>
                        <span className="text-[10px] text-white/75 max-w-[60px] truncate mt-1">
                          {alt.guardianUser?.nickname}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom "Open Guardian" CTA Pill Button */}
              <div className="pt-2 pb-safe">
                <button
                  type="button"
                  onClick={handleOpenGuardian}
                  className="w-full h-12 rounded-full font-extrabold text-[15px] text-[#3A1E08] shadow-[0_8px_24px_rgba(251,191,36,0.35)] active:scale-[0.98] transition-transform"
                  style={{
                    background: 'linear-gradient(90deg, #FFF3E0 0%, #FED7AA 50%, #FDBA74 100%)',
                  }}
                >
                  Open Guardian
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
