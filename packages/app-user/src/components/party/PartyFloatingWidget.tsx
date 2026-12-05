import React, { useRef, useState } from 'react';
import {
  PiXBold as X,
  PiMicrophoneFill as Mic,
  PiMicrophoneSlashFill as MicOff,
  PiArrowsOutSimpleBold as MaximizeIcon,
} from 'react-icons/pi';
import { initial } from '../../lib/time';

export interface PartyFloatingWidgetProps {
  roomName?: string;
  host?: {
    _id?: string;
    nickname?: string;
    avatar?: string;
  } | null;
  viewerCount?: number;
  micOn?: boolean;
  canSpeak?: boolean;
  onToggleMic?: () => void;
  onMaximize: () => void;
  onClose: () => void;
}

const WIDGET_SIZE = 64; // Compact 64px round bubble

/**
 * Dedicated Round Floating Minimized Party Window.
 *
 * - Completely ROUND circular widget (64px) with smooth pointer-based drag & drop.
 * - Displays the Party Host's profile picture / avatar.
 * - Displays animated voice soundwave ripples and pulsing audio equalizer.
 * - Allows quick mic toggle and close directly from the mini bubble.
 * - Tapping (without dragging) maximizes back to the full party room.
 */
export const PartyFloatingWidget = ({
  roomName,
  host,
  micOn = false,
  canSpeak = false,
  onToggleMic,
  onMaximize,
  onClose,
}: PartyFloatingWidgetProps) => {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 280, y: 500 };
    return {
      x: Math.max(12, window.innerWidth - WIDGET_SIZE - 16),
      y: Math.max(80, window.innerHeight - WIDGET_SIZE - 110),
    };
  });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore drag if user pressed a child button (close / mic / maximize)
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    const maxX = typeof window !== 'undefined' ? window.innerWidth - WIDGET_SIZE - 8 : 300;
    const maxY = typeof window !== 'undefined' ? window.innerHeight - WIDGET_SIZE - 8 : 600;
    const nextX = Math.min(Math.max(8, dragRef.current.origX + dx), maxX);
    const nextY = Math.min(Math.max(8, dragRef.current.origY + dy), maxY);
    setPos({ x: nextX, y: nextY });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (!wasMoved) {
      onMaximize();
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      aria-label="Party Minimized Floating Window"
      className="fixed z-50 select-none touch-none cursor-grab active:cursor-grabbing flex flex-col items-center justify-center"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `${WIDGET_SIZE}px`,
        height: `${WIDGET_SIZE}px`,
      }}
    >
      {/* ── Outer Voice Ripple Waves (Pulsing concentric circles) ── */}
      <span
        className="absolute -inset-2 rounded-full border-2 border-pink-500/40 pointer-events-none animate-ping"
        style={{ animationDuration: '2.4s' }}
      />
      <span
        className="absolute -inset-1 rounded-full border-2 border-purple-400/50 pointer-events-none animate-pulse shadow-[0_0_16px_rgba(236,72,153,0.55)]"
      />

      {/* ── Round Bubble Body ── */}
      <div className="relative w-full h-full rounded-full overflow-hidden p-[2.5px] bg-gradient-to-tr from-purple-600 via-pink-500 to-amber-400 shadow-[0_8px_24px_rgba(0,0,0,0.85)] border border-white/20">
        {/* Host Profile Picture */}
        <div className="w-full h-full rounded-full overflow-hidden bg-[#180B35] relative flex items-center justify-center">
          {host?.avatar ? (
            <img
              src={host.avatar}
              alt={host.nickname || 'Host'}
              className="w-full h-full object-cover pointer-events-none"
              draggable={false}
            />
          ) : (
            <span className="w-full h-full flex items-center justify-center text-base font-black text-white bg-gradient-to-br from-purple-700 to-indigo-900">
              {initial(host?.nickname || roomName || 'P')}
            </span>
          )}

          {/* Semi-transparent dark vignette at bottom for equalizer contrast */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 pointer-events-none" />

          {/* ── Voice Soundwave Animation (Equalizer bars) ── */}
          <div className="absolute bottom-1 inset-x-0 flex items-center justify-center gap-0.5 pointer-events-none">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-gradient-to-t from-pink-400 via-purple-300 to-white animate-pulse shadow-sm"
                style={{
                  height: `${5 + (i % 3) * 4}px`,
                  animationDuration: `${0.45 + (i % 3) * 0.2}s`,
                  animationDelay: `${i * 100}ms`,
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* ── Top Floating "PARTY" Tag Badge ── */}
      <div className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-[7px] font-black text-white shadow-md uppercase tracking-wider border border-white/30 flex items-center gap-1 pointer-events-none z-20 whitespace-nowrap">
        <span className="w-1 h-1 rounded-full bg-emerald-400 animate-ping" />
        <span>PARTY</span>
      </div>

      {/* ── Top-Right Close Button (✕) ── */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close Party"
        title="Leave Party"
        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#1C1038]/95 border border-white/30 text-white/90 hover:text-white hover:bg-red-500 flex items-center justify-center shadow-lg active:scale-90 transition-all z-20"
      >
        <X className="w-2.5 h-2.5" />
      </button>

      {/* ── Bottom-Left Quick Mic Toggle (only if user can speak) ── */}
      {canSpeak && onToggleMic && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMic();
          }}
          aria-label={micOn ? 'Mute Mic' : 'Unmute Mic'}
          title={micOn ? 'Mute Mic' : 'Unmute Mic'}
          className={`absolute -bottom-1 -left-1 w-6 h-6 rounded-full border border-white/30 flex items-center justify-center shadow-lg active:scale-90 transition-all z-20 ${
            micOn
              ? 'bg-emerald-500 text-white'
              : 'bg-red-500/95 text-white'
          }`}
        >
          {micOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
        </button>
      )}

      {/* ── Bottom-Right Maximize Hint Icon ── */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onMaximize();
        }}
        aria-label="Maximize Party"
        title="Return to Party Room"
        className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-purple-600/95 border border-white/30 text-white flex items-center justify-center shadow-lg active:scale-90 transition-all z-20"
      >
        <MaximizeIcon className="w-2.5 h-2.5" />
      </button>
    </div>
  );
};
