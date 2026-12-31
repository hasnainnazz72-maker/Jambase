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

export const DEFAULT_CBE_ACCOUNT_NUMBER = '1000707299577';
export const DEFAULT_CBE_ACCOUNT_HOLDER = 'Riyad Yasin Adem';
export const DEFAULT_TELEBIRR_ACCOUNT_NUMBER = '0980298413';
export const DEFAULT_TELEBIRR_ACCOUNT_HOLDER = 'Riyad Yasin Adem';

/**
 * Reads ETB CBE bank deposit details from environment variables, falling back to
 * the verified official MNG MUSIC account details when env values are unset or placeholders.
 */
export function getPublicBankConfig(minDeposit: number = 2000): PublicBankConfig {
  const bankName = (process.env.CBE_BANK_NAME || '').trim() || 'Commercial Bank of Ethiopia (CBE)';
  const rawAccountNumber = (process.env.CBE_ACCOUNT_NUMBER || '').trim();
  const rawAccountHolder = (process.env.CBE_ACCOUNT_HOLDER || '').trim();
  const hasEnvAccountNumber = !isPlaceholderBankValue(rawAccountNumber);
  const hasEnvAccountHolder = !isPlaceholderBankValue(rawAccountHolder);

  return {
    bankName,
    accountNumber: hasEnvAccountNumber ? rawAccountNumber : DEFAULT_CBE_ACCOUNT_NUMBER,
    accountHolder: hasEnvAccountHolder ? rawAccountHolder : DEFAULT_CBE_ACCOUNT_HOLDER,
    minDeposit,
    isConfigured: true
  };
}

/**
 * Reads ETB Telebirr deposit details from environment variables, falling back to
 * the verified official MNG MUSIC Telebirr account details when env values are unset or placeholders.
 */
export function getPublicTelebirrConfig(minDeposit: number = 2000): PublicBankConfig {
  const rawAccountNumber = (process.env.TELEBIRR_ACCOUNT_NUMBER || '').trim();
  const rawAccountHolder = (process.env.TELEBIRR_ACCOUNT_HOLDER || '').trim();
  const hasEnvAccountNumber = !isPlaceholderBankValue(rawAccountNumber);
  const hasEnvAccountHolder = !isPlaceholderBankValue(rawAccountHolder);

  return {
    bankName: 'Telebirr',
    accountNumber: hasEnvAccountNumber ? rawAccountNumber : DEFAULT_TELEBIRR_ACCOUNT_NUMBER,
    accountHolder: hasEnvAccountHolder ? rawAccountHolder : DEFAULT_TELEBIRR_ACCOUNT_HOLDER,
    minDeposit,
    isConfigured: true
  };
}

export const DEFAULT_TELEGRAM_SUPPORT_USERNAME = '@Daniel5589';
export const DEFAULT_TELEGRAM_SUPPORT_LINK = 'https://t.me/Daniel5589';

export function getEnvTelegramConfig(): { username: string; link: string } {
  const rawUsername = (process.env.TELEGRAM_SUPPORT_USERNAME || '').trim();
  const rawLink = (process.env.TELEGRAM_SUPPORT_LINK || '').trim();
  const username = rawUsername
    ? (rawUsername.startsWith('@') ? rawUsername : `@${rawUsername}`)
    : DEFAULT_TELEGRAM_SUPPORT_USERNAME;
  const link = rawLink || `https://t.me/${username.replace(/^@/, '')}` || DEFAULT_TELEGRAM_SUPPORT_LINK;
  return { username, link };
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

