import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiXBold as X,
  PiMagicWandFill as WandIcon,
  PiSparkleFill as Sparkle,
  PiArrowsLeftRightBold as FlipIcon,
  PiWaveformBold as NoiseIcon,
  PiArrowCounterClockwiseBold as ResetIcon,
  PiSmileyStickerFill as StickerIcon,
} from 'react-icons/pi';
import { AR_STICKER_OPTIONS } from '../../services/deepArBeautyPipeline';
import type { ARStickerId, BeautyEngineMode } from '../../stores/beautyStore';

interface BeautyModalProps {
  open?: boolean;
  isOpen?: boolean;
  onClose: () => void;
  smoothness: number;
  onSmoothnessChange: (val: number) => void;
  whitening: number;
  onWhiteningChange: (val: number) => void;
  activeSticker?: ARStickerId;
  onStickerChange?: (sticker: ARStickerId) => void;
  engineMode?: BeautyEngineMode;
  isMirrored?: boolean;
  mirrorOn?: boolean;
  onToggleMirror?: () => void;
  noiseReduction?: boolean;
  noiseReductionOn?: boolean;
  onToggleNoiseReduction?: () => void;
  onReset?: () => void;
}

export const BeautyModal: React.FC<BeautyModalProps> = ({
  open,
  isOpen,
  onClose,
  smoothness,
  onSmoothnessChange,
  whitening,
  onWhiteningChange,
  activeSticker = 'none',
  onStickerChange,
  engineMode,
  isMirrored,
  mirrorOn,
  onToggleMirror,
  noiseReduction,
  noiseReductionOn,
  onToggleNoiseReduction,
  onReset,
}) => {
  const [activeTab, setActiveTab] = useState<'beauty' | 'stickers'>('beauty');
  const isModalOpen = Boolean(isOpen ?? open);
  const mirrored = Boolean(mirrorOn ?? isMirrored);
  const noiseActive = Boolean(noiseReductionOn ?? noiseReduction);

  if (!isModalOpen) return null;

  const handleReset = () => {
    onSmoothnessChange(0);
    onWhiteningChange(0);
    onStickerChange?.('none');
    onReset?.();
  };

  const showHardwareToggles = Boolean(onToggleMirror || onToggleNoiseReduction);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[85] flex items-end justify-center pointer-events-none">
        {/* Transparent Backdrop (NO blur) so the host can clearly see their live face and effects in real-time */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/20 pointer-events-auto"
        />

        {/* Modal Bottom Sheet — compact bottom controller */}
        <motion.div
          initial={{ opacity: 0, y: '100%' }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="pointer-events-auto relative w-full max-w-lg bg-[#141224]/95 border-t border-pink-500/30 rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.7)] p-5 text-white z-10 flex flex-col gap-4"
          style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-pink-500 via-rose-500 to-purple-600 flex items-center justify-center text-white shadow-[0_0_12px_rgba(244,63,94,0.5)]">
                <WandIcon className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white tracking-wide">Beauty &amp; AR Stickers</h3>
                  {engineMode === 'deepar' && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-[9px] font-black text-emerald-300 uppercase">
                      DeepAR
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-pink-300/80 font-medium">
                  Face Skin Only · Background Untouched
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                title="Reset to default"
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 transition-all text-xs text-white/70 hover:text-white flex items-center gap-1"
              >
                <ResetIcon className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition-all flex items-center justify-center text-white/70 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Mode Tabs */}
          {onStickerChange && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-white/5 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('beauty')}
                className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'beauty'
                    ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-md'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <Sparkle className="w-3.5 h-3.5" />
                <span>Face Beauty</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('stickers')}
                className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'stickers'
                    ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-md'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                <StickerIcon className="w-3.5 h-3.5" />
                <span>AR Stickers</span>
                {activeSticker !== 'none' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                )}
              </button>
            </div>
          )}

          {/* Tab 1: Face-Only Beauty Sliders */}
          {activeTab === 'beauty' && (
            <div className="space-y-4">
              {/* Smooth Filter Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold flex items-center gap-1.5 text-white">
                    <Sparkle className="w-4 h-4 text-pink-400" />
                    Face Smoothing
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 font-bold tabular-nums">
                    {smoothness}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={smoothness}
                  onChange={(e) => onSmoothnessChange(Number(e.target.value))}
                  onInput={(e: any) => onSmoothnessChange(Number(e.target.value))}
                  className="w-full h-2 bg-white/15 rounded-lg appearance-none cursor-pointer accent-pink-500 focus:outline-none"
                />
                <div className="flex justify-between text-[10px] text-white/40">
                  <span>Natural</span>
                  <span>Porcelain Smooth</span>
                </div>
              </div>

              {/* Whitening Filter Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold flex items-center gap-1.5 text-white">
                    <WandIcon className="w-4 h-4 text-purple-400" />
                    Face Whitening
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-bold tabular-nums">
                    {whitening}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={whitening}
                  onChange={(e) => onWhiteningChange(Number(e.target.value))}
                  onInput={(e: any) => onWhiteningChange(Number(e.target.value))}
                  className="w-full h-2 bg-white/15 rounded-lg appearance-none cursor-pointer accent-purple-500 focus:outline-none"
                />
                <div className="flex justify-between text-[10px] text-white/40">
                  <span>Natural</span>
                  <span>Radiant Glow</span>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Messenger-Style Animated AR Stickers */}
          {activeTab === 'stickers' && onStickerChange && (
            <div className="grid grid-cols-3 gap-2.5">
              {AR_STICKER_OPTIONS.map((item) => {
                const isSelected = activeSticker === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onStickerChange(item.id)}
                    className={`p-3 rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 ${
                      isSelected
                        ? 'bg-gradient-to-br from-pink-500/25 to-purple-600/25 border-pink-400 shadow-[0_0_14px_rgba(236,72,153,0.35)] text-white'
                        : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-2xl leading-none">{item.emoji}</span>
                    <span className="text-[11px] font-bold truncate max-w-full">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick Hardware Toggles: Mirror & Noise Reduction (when provided) */}
          {showHardwareToggles && (
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
              {onToggleMirror && (
                <button
                  type="button"
                  onClick={onToggleMirror}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                    mirrored
                      ? 'bg-purple-600/25 border-purple-500/50 text-white'
                      : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FlipIcon className="w-4 h-4 text-purple-400 shrink-0" />
                    <span className="text-xs font-bold truncate">Mirror Camera</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[9px] font-black tracking-wide ${
                      mirrored ? 'bg-purple-500 text-white shadow-xs' : 'bg-white/10 text-white/50'
                    }`}
                  >
                    {mirrored ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {onToggleNoiseReduction && (
                <button
                  type="button"
                  onClick={onToggleNoiseReduction}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                    noiseActive
                      ? 'bg-emerald-600/25 border-emerald-500/50 text-white'
                      : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <NoiseIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold truncate">Noise Reduce</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[9px] font-black tracking-wide ${
                      noiseActive ? 'bg-emerald-500 text-white shadow-xs' : 'bg-white/10 text-white/50'
                    }`}
                  >
                    {noiseActive ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
