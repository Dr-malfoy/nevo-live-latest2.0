import type { Request } from 'express';

/**
 * Parses a User-Agent header into a clean, human-readable device/browser string.
 */
export function parseDeviceInfo(userAgent?: string | null): string {
  const ua = String(userAgent || '').trim();
  if (!ua) return 'Unknown Device';

  // Android device model pattern: "Android 13; SM-G991B Build/..."
  const androidMatch = ua.match(/Android\s+([\d.]+)(?:;\s*([^;)]+))?/i);
  if (androidMatch) {
    const version = androidMatch[1] || '';
    const model = (androidMatch[2] || '').replace(/\s*Build\/.*/i, '').trim();
    return model ? `Android ${version} (${model})`.trim() : `Android ${version}`.trim();
  }

  // iOS device pattern
  if (/iPhone/i.test(ua)) {
    const iosMatch = ua.match(/OS\s+([\d_]+)/i);
    const ver = iosMatch ? iosMatch[1].replace(/_/g, '.') : '';
    return ver ? `iPhone (iOS ${ver})` : 'iPhone';
  }
  if (/iPad/i.test(ua)) {
    return 'iPad';
  }

  // Desktop OS + Browser
  let os = 'Desktop';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return browser ? `${os} · ${browser}` : os;
}

/**
 * Extracts the client IP address from an Express request.
 */
export function extractClientIp(req?: Request): string {
  if (!req) return '';
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].replace(/^::ffff:/, '').trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return String(forwarded[0]).split(',')[0].replace(/^::ffff:/, '').trim();
  }
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.replace(/^::ffff:/, '').trim();
  }
  return String(req.ip || '').replace(/^::ffff:/, '').trim();
}

/**
 * Formats a clean location string from IP (or local network fallback).
 */
export function formatIpLocation(ip?: string): string {
  const clean = String(ip || '').replace(/^::ffff:/, '').trim();
  if (!clean) return 'Unknown';
  if (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean.startsWith('192.168.') ||
    clean.startsWith('10.') ||
    clean.startsWith('172.16.')
  ) {
    return 'Local Network';
  }
  return clean;
}
