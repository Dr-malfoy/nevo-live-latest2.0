import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';

const APK_DOWNLOAD_URL = 'https://navoapp.shop/download.php';

/**
 * Returns true when running inside an installed Android APK, Capacitor/Cordova
 * shell, React Native WebView, custom WebView, or standalone PWA display mode.
 */
export function isInAppOrWebView(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    if (Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'web') {
      return true;
    }
  } catch {
    // Ignore if Capacitor bridge is unavailable
  }

  const win = window as unknown as Record<string, any>;

  if (win.ReactNativeWebView) return true;
  if (win.Android || win.AndroidInterface) return true;
  if (win.cordova || win.PhoneGap) return true;

  if (win.Capacitor) {
    if (typeof win.Capacitor.isNativePlatform === 'function' && win.Capacitor.isNativePlatform()) {
      return true;
    }
    if (typeof win.Capacitor.getPlatform === 'function' && win.Capacitor.getPlatform() !== 'web') {
      return true;
    }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/\bwv\b|webview|capacitor|cordova/i.test(ua)) {
    return true;
  }

  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  ) {
    return true;
  }

  if ((navigator as unknown as { standalone?: boolean })?.standalone === true) {
    return true;
  }

  if (typeof document !== 'undefined' && document.referrer?.startsWith('android-app://')) {
    return true;
  }

  return false;
}

export const ApkDownloadPopup: React.FC = () => {
  const [isOpen, setIsOpen] = useState<boolean>(() => !isInAppOrWebView());

  if (!isOpen) return null;

  const handleClose = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-[9998] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Download the APK"
    >
      <a
        href={APK_DOWNLOAD_URL}
        className="w-full max-w-[330px] rounded-2xl overflow-hidden bg-gradient-to-b from-[#1572D3] via-[#1162B8] to-[#0B478C] text-white shadow-2xl relative flex flex-col items-center text-center border-2 border-white/25 cursor-pointer active:scale-[0.98] transition-transform select-none no-underline"
      >
        {/* Top-Right Close Button */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close APK download banner"
          className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 flex items-center justify-center text-white text-sm font-bold cursor-pointer transition-colors"
        >
          ✕
        </button>

        {/* Subtle Ambient Poster Glow & Rays */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-cyan-300/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-14 w-52 h-52 rounded-full bg-sky-400/15 blur-2xl"
        />

        {/* Poster Artwork Area */}
        <div className="relative w-full pt-8 pb-4 px-6 flex flex-col items-center">
          {/* Custom SVG Illustration: Glowing Smartphone / App Badge with Sparkles & Download Arrow */}
          <svg
            viewBox="0 0 220 156"
            className="w-52 h-36 drop-shadow-[0_10px_22px_rgba(0,0,0,0.28)]"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="apkGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.65" />
                <stop offset="65%" stopColor="#38BDF8" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="phoneBody" x1="68" y1="18" x2="152" y2="142" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <linearGradient id="phoneScreen" x1="76" y1="26" x2="144" y2="134" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
              <linearGradient id="badgeGrad" x1="88" y1="48" x2="132" y2="96" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#E0F2FE" />
              </linearGradient>
              <linearGradient id="arrowGrad" x1="110" y1="54" x2="110" y2="90" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0284C7" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
            </defs>

            {/* Ambient Halo */}
            <circle cx="110" cy="78" r="68" fill="url(#apkGlow)" />

            {/* Sparkles & Stars */}
            <path d="M44 46L46.8 53.2L54 56L46.8 58.8L44 66L41.2 58.8L34 56L41.2 53.2L44 46Z" fill="#FDE047" />
            <path d="M178 36L180.2 41.8L186 44L180.2 46.2L178 52L175.8 46.2L170 44L175.8 41.8L178 36Z" fill="#FFFFFF" fillOpacity="0.95" />
            <path d="M172 104L173.8 108.2L178 110L173.8 111.8L172 116L170.2 111.8L166 110L170.2 108.2L172 104Z" fill="#FDE047" />
            <circle cx="52" cy="108" r="3.5" fill="#BAE6FD" fillOpacity="0.85" />
            <circle cx="162" cy="68" r="2.5" fill="#FDE047" fillOpacity="0.9" />
            <circle cx="62" cy="30" r="2.5" fill="#FFFFFF" fillOpacity="0.8" />

            {/* Smartphone Outer Frame */}
            <rect x="68" y="14" width="84" height="128" rx="16" fill="url(#phoneBody)" stroke="#93C5FD" strokeOpacity="0.55" strokeWidth="2" />
            {/* Smartphone Screen */}
            <rect x="74" y="22" width="72" height="112" rx="11" fill="url(#phoneScreen)" />
            {/* Top Speaker Notch */}
            <rect x="98" y="26" width="24" height="3.5" rx="1.75" fill="#0F172A" fillOpacity="0.45" />

            {/* Subtle App UI Header Lines */}
            <rect x="84" y="106" width="52" height="6" rx="3" fill="#FFFFFF" fillOpacity="0.3" />
            <rect x="94" y="116" width="32" height="4.5" rx="2.25" fill="#FFFFFF" fillOpacity="0.2" />

            {/* Glowing App Badge */}
            <rect x="84" y="42" width="52" height="52" rx="15" fill="url(#badgeGrad)" stroke="#7DD3FC" strokeWidth="2.5" />

            {/* Download Arrow Inside Badge */}
            <path
              d="M110 53V75M110 75L100.5 65.5M110 75L119.5 65.5"
              stroke="url(#arrowGrad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M97 82H123"
              stroke="url(#arrowGrad)"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
          </svg>

          {/* Decorative White Ornamental Divider Line */}
          <div className="w-full flex items-center justify-center gap-2.5 my-3 px-6" aria-hidden="true">
            <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-white/70 to-white/90" />
            <span className="w-2 h-2 rotate-45 bg-white/90 shadow-sm" />
            <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-white/70 to-white/90" />
          </div>

          {/* Poster Headline */}
          <h2 className="text-2xl font-extrabold tracking-tight drop-shadow-sm leading-tight">
            Download the APK
          </h2>

          {/* Integrated Graphic Subtitle */}
          <div className="mt-2.5 mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold tracking-wide text-sky-50">
            <svg
              viewBox="0 0 24 24"
              className="w-3.5 h-3.5 text-emerald-300 shrink-0"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.43 11.43 0 00-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85l1.84 3.18C4.83 10.75 3.65 12.66 3.5 14.84h17c-.15-2.18-1.33-4.09-2.9-5.36zM8.5 12.5a.9.9 0 110-1.8.9.9 0 010 1.8zm7 0a.9.9 0 110-1.8.9.9 0 010 1.8z" />
            </svg>
            <span>Android App • Tap Anywhere to Get APK</span>
          </div>
        </div>
      </a>
    </div>
  );
};
