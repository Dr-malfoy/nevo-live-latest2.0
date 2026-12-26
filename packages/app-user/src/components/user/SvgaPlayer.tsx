import React, { useEffect, useRef } from 'react';
import SVGA from 'svgaplayerweb';

interface SvgaPlayerProps {
  src: string;
  contentMode?: 'AspectFit' | 'AspectFill' | 'Fill';
  loops?: number;
  className?: string;
}

export const SvgaPlayer: React.FC<SvgaPlayerProps> = ({
  src,
  contentMode = 'AspectFit',
  loops = 0,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !src) return;

    let cancelled = false;
    let player: SVGA.Player | null = null;

    try {
      player = new SVGA.Player(container);
      player.loops = loops;
      player.clearsAfterStop = false;
      player.setContentMode(contentMode);

      const parser = new SVGA.Parser();
      parser.load(
        src,
        (videoItem) => {
          if (cancelled || !player) return;
          player.setVideoItem(videoItem);
          player.startAnimation();
        },
        () => {
          // Ignore SVGA load errors gracefully
        }
      );
    } catch {
      // Ignore SVGA initialization errors gracefully
    }

    return () => {
      cancelled = true;
      if (player) {
        try {
          player.stopAnimation();
          player.clear();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [src, contentMode, loops]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    />
  );
};
