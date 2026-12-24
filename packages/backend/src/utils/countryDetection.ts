import type { Request } from 'express';
import { extractClientIp } from './requestInfo';

export interface DetectedCountry {
  countryCode: string;
  countryName: string;
  countryFlag: string;
}

const DEFAULT_COUNTRY_CODE = (process.env.DEFAULT_COUNTRY || 'BD').trim().toUpperCase() || 'BD';

const FALLBACK_COUNTRY_NAMES: Record<string, string> = {
  AE: 'United Arab Emirates',
  AF: 'Afghanistan',
  AU: 'Australia',
  BD: 'Bangladesh',
  BH: 'Bahrain',
  BR: 'Brazil',
  BT: 'Bhutan',
  CA: 'Canada',
  CN: 'China',
  DE: 'Germany',
  EG: 'Egypt',
  ES: 'Spain',
  FR: 'France',
  GB: 'United Kingdom',
  ID: 'Indonesia',
  IN: 'India',
  IQ: 'Iraq',
  IR: 'Iran',
  IT: 'Italy',
  JO: 'Jordan',
  JP: 'Japan',
  KE: 'Kenya',
  KR: 'South Korea',
  KW: 'Kuwait',
  LK: 'Sri Lanka',
  MA: 'Morocco',
  MM: 'Myanmar',
  MV: 'Maldives',
  MX: 'Mexico',
  MY: 'Malaysia',
  NG: 'Nigeria',
  NL: 'Netherlands',
  NP: 'Nepal',
  OM: 'Oman',
  PH: 'Philippines',
  PK: 'Pakistan',
  QA: 'Qatar',
  RU: 'Russia',
  SA: 'Saudi Arabia',
  SG: 'Singapore',
  TH: 'Thailand',
  TR: 'Turkey',
  TW: 'Taiwan',
  UA: 'Ukraine',
  US: 'United States',
  UZ: 'Uzbekistan',
  VN: 'Vietnam',
  ZA: 'South Africa',
};

let regionDisplayNames: Intl.DisplayNames | null = null;
try {
  regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  regionDisplayNames = null;
}

/**
 * Converts an ISO 3166-1 alpha-2 country code (e.g. "BD") into a flag emoji (e.g. "🇧🇩").
 */
export function countryCodeToFlagEmoji(code?: string | null): string {
  const upper = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return '🌍';
  return String.fromCodePoint(...[...upper].map((char) => 0x1f1a5 + char.charCodeAt(0)));
}

/**
 * Resolves a human-readable English country name from an ISO 3166-1 alpha-2 code.
 */
export function resolveCountryName(code: string, apiFallbackName?: string): string {
  const upper = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return 'Unknown';
  if (FALLBACK_COUNTRY_NAMES[upper]) return FALLBACK_COUNTRY_NAMES[upper];
  try {
    const intlName = regionDisplayNames?.of(upper);
    if (intlName && intlName.toUpperCase() !== upper) {
      return intlName;
    }
  } catch {
    // ignore Intl error
  }
  return apiFallbackName?.trim() || upper;
}

/**
 * Builds a complete DetectedCountry object from an ISO alpha-2 code.
 */
export function buildCountryInfo(code: string, apiFallbackName?: string): DetectedCountry {
  const upper = /^[A-Z]{2}$/.test(code.trim().toUpperCase())
    ? code.trim().toUpperCase()
    : DEFAULT_COUNTRY_CODE;
  return {
    countryCode: upper,
    countryName: resolveCountryName(upper, apiFallbackName),
    countryFlag: countryCodeToFlagEmoji(upper),
  };
}

function isLocalOrPrivateIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/, '').trim().toLowerCase();
  if (!clean) return true;
  if (clean === '127.0.0.1' || clean === '::1' || clean === 'localhost' || clean === '0.0.0.0') {
    return true;
  }
  if (
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)
  ) {
    return true;
  }
  if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) {
    return true;
  }
  return false;
}

async function lookupIpCountry(ip: string): Promise<{ code: string; name?: string } | null> {
  const timeoutMs = 2500;

  // Primary free lookup: ipwho.is (HTTPS, no API key)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { success?: boolean; country_code?: string; country?: string };
      if (data?.success !== false && data?.country_code && /^[A-Za-z]{2}$/.test(data.country_code)) {
        return { code: data.country_code.toUpperCase(), name: data.country };
      }
    }
  } catch {
    // Fall through to secondary lookup
  }

  // Secondary free lookup: ip-api.com
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,country`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { status?: string; countryCode?: string; country?: string };
      if (data?.status === 'success' && data?.countryCode && /^[A-Za-z]{2}$/.test(data.countryCode)) {
        return { code: data.countryCode.toUpperCase(), name: data.country };
      }
    }
  } catch {
    // Fall through to default
  }

  return null;
}

/**
 * Detects the client's country from Cloudflare's `cf-ipcountry` header first,
 * falling back to IP geolocation on the real client IP, and defaulting cleanly
 * for localhost/private IPs or offline environments.
 */
export async function detectCountryFromRequest(req?: Request): Promise<DetectedCountry> {
  if (req) {
    const cfCountryRaw = req.headers?.['cf-ipcountry'];
    const cfCountry = (Array.isArray(cfCountryRaw) ? cfCountryRaw[0] : cfCountryRaw || '')
      .trim()
      .toUpperCase();

    // Cloudflare uses 'XX' for unknown and 'T1' for Tor exit nodes
    if (/^[A-Z]{2}$/.test(cfCountry) && cfCountry !== 'XX' && cfCountry !== 'T1') {
      return buildCountryInfo(cfCountry);
    }

    const ip = extractClientIp(req);
    if (ip && !isLocalOrPrivateIp(ip)) {
      const lookedUp = await lookupIpCountry(ip);
      if (lookedUp) {
        return buildCountryInfo(lookedUp.code, lookedUp.name);
      }
    }
  }

  return buildCountryInfo(DEFAULT_COUNTRY_CODE);
}
