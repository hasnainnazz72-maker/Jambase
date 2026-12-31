import path from 'path';

/**
 * Resolves the active database storage directory.
 * Defaults to `data_fresh` so the legacy `data/` archive remains completely untouched during development.
 * Set DATABASE_DIR in `.env` when deploying to a new hosting server.
 */
export function getDataDir(): string {
  const configured = (process.env.DATABASE_DIR || '').trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), 'data_fresh');
}

export function getBackupsDir(): string {
  return path.join(getDataDir(), 'backups');
}

export function getDbFilePath(): string {
  return path.join(getDataDir(), 'database.json');
}

export function getManifestFilePath(): string {
  return path.join(getDataDir(), 'pre_deployment_manifest.json');
}

export function getVerificationFilePath(): string {
  return path.join(getDataDir(), 'post_deployment_verification.json');
}

export interface PublicBankConfig {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  minDeposit: number;
  isConfigured: boolean;
}

function isPlaceholderBankValue(value: string): boolean {
  const normalized = (value || '').trim().toUpperCase();
  if (!normalized) return true;
  if (
    normalized.includes('REPLACE_WITH_') ||
    normalized.includes('CONFIGURE_IN_ENV') ||
    normalized.includes('YOUR_CBE_') ||
    normalized.includes('PLACEHOLDER') ||
    normalized === 'TBD' ||
    normalized === 'TODO' ||
    normalized === 'N/A'
  ) {
    return true;
  }
  return false;
}

/**
 * Reads ETB bank deposit details from environment variables.
 * Never invents real bank credentials and returns isConfigured=false for empty or placeholder values.
 */
export function getPublicBankConfig(minDeposit: number = 2000): PublicBankConfig {
  const bankName = (process.env.CBE_BANK_NAME || '').trim() || 'Commercial Bank of Ethiopia (CBE)';
  const rawAccountNumber = (process.env.CBE_ACCOUNT_NUMBER || '').trim();
  const rawAccountHolder = (process.env.CBE_ACCOUNT_HOLDER || '').trim();
  const hasRealAccountNumber = !isPlaceholderBankValue(rawAccountNumber);
  const hasRealAccountHolder = !isPlaceholderBankValue(rawAccountHolder);
  const isConfigured = hasRealAccountNumber && hasRealAccountHolder;

  return {
    bankName,
    accountNumber: hasRealAccountNumber ? rawAccountNumber : 'CONFIGURE_IN_ENV',
    accountHolder: hasRealAccountHolder ? rawAccountHolder : 'CONFIGURE_IN_ENV',
    minDeposit,
    isConfigured
  };
}

export function getEnvTelegramConfig(): { username: string; link: string } {
  const username = (process.env.TELEGRAM_SUPPORT_USERNAME || '').trim();
  const link = (process.env.TELEGRAM_SUPPORT_LINK || '').trim();
  return {
    username: username || '',
    link: link || (username ? `https://t.me/${username.replace(/^@/, '')}` : '')
  };
}

export const APK_PACKAGE_NAME = 'com.mngmusic.app';

/**
 * Resolves the dedicated Android APK release storage directory.
 * Defaults to `apk_releases` (separate from the database directory).
 * Set APK_DIR in `.env` on production hosting to point to a persistent volume.
 */
export function getApkDir(): string {
  const configured = (process.env.APK_DIR || '').trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), 'apk_releases');
}

export function getApkManifestPath(): string {
  return path.join(getApkDir(), 'release.json');
}

