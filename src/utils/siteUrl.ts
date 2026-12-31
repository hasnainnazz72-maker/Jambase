export const CANONICAL_SITE_URL = 'https://mngmusic.uk';

function isInvalidOrLocalOrigin(url: string): boolean {
  const normalized = (url || '').trim();
  if (!normalized) return true;
  if (normalized.toUpperCase().includes('YOUR_NEW_DOMAIN') || normalized.toUpperCase().includes('REPLACE_WITH_')) {
    return true;
  }
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1';
  } catch {
    return true;
  }
}

/**
 * Resolves the canonical public MNG MUSIC origin for referral invite links and download URLs.
 * Always prioritizes VITE_APP_URL when configured, otherwise falls back to https://mngmusic.uk.
 */
export function getCanonicalSiteUrl(): string {
  const envUrl = (((import.meta as any).env?.VITE_APP_URL as string) || '').trim().replace(/\/+$/, '');
  if (!isInvalidOrLocalOrigin(envUrl)) {
    return envUrl;
  }
  return CANONICAL_SITE_URL;
}
