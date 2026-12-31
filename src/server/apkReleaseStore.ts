import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { APK_PACKAGE_NAME, getApkDir, getApkManifestPath } from './dbPaths';
import type { AppReleaseInfo } from '../types';

export const APK_MIME_TYPE = 'application/vnd.android.package-archive';
export const MAX_APK_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB hard limit
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

interface StoredApkManifest {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  releaseDate: string;
  releaseNotes: string[];
  minAndroidVersion: string;
  signed: boolean;
  downloadCount: number;
  uploadedAt: string;
  uploadedBy: string;
}

function ensureApkDir(): string {
  const dir = getApkDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function sanitizeVersionName(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/^v/i, '');
  if (!/^\d+\.\d+(\.\d+)?([+-][A-Za-z0-9.-]+)?$/.test(cleaned)) {
    throw new Error('Version must follow semantic format such as 1.0.0 or 1.2.3');
  }
  return cleaned;
}

export function sanitizeApkFileName(versionName: string): string {
  const safeVersion = sanitizeVersionName(versionName).replace(/[^A-Za-z0-9._-]/g, '-');
  return `MNG-MUSIC-v${safeVersion}.apk`;
}

function resolveSafeApkPath(fileName: string): string | null {
  const base = path.basename(fileName || '');
  if (!base || !/^[A-Za-z0-9._-]+\.apk$/i.test(base)) return null;
  const apkDir = path.resolve(getApkDir());
  const fullPath = path.resolve(apkDir, base);
  if (!fullPath.startsWith(apkDir + path.sep)) return null;
  return fullPath;
}

function readStoredManifest(): StoredApkManifest | null {
  try {
    const manifestPath = getApkManifestPath();
    if (!fs.existsSync(manifestPath)) return null;
    const raw = fs.readFileSync(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.fileName) return null;
    return parsed as StoredApkManifest;
  } catch {
    return null;
  }
}

function writeStoredManifest(manifest: StoredApkManifest): void {
  ensureApkDir();
  const manifestPath = getApkManifestPath();
  const tmpPath = `${manifestPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
  fs.renameSync(tmpPath, manifestPath);
}

const DEFAULT_CANONICAL_APP_URL = 'https://mngmusic.uk';

function isLocalhostUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '::1';
  } catch {
    return true;
  }
}

function buildAbsoluteDownloadUrl(originHint?: string): string {
  const configured = (process.env.APP_URL || process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured && !isLocalhostUrl(configured)) {
    return `${configured}/api/app/download`;
  }
  const hint = (originHint || '').trim().replace(/\/+$/, '');
  if (hint && !isLocalhostUrl(hint)) {
    return `${hint}/api/app/download`;
  }
  return `${DEFAULT_CANONICAL_APP_URL}/api/app/download`;
}

export function isValidApkBufferHeader(header: Buffer): boolean {
  if (!header || header.length < 4) return false;
  return header.subarray(0, 4).equals(ZIP_MAGIC);
}

export function getPublicApkRelease(originHint?: string): AppReleaseInfo {
  const manifest = readStoredManifest();
  if (!manifest) {
    return {
      available: false,
      status: 'awaiting_signed_apk',
      appName: 'MNG MUSIC',
      packageName: APK_PACKAGE_NAME,
      versionName: '1.0.0',
      versionCode: 0,
      fileName: null,
      fileSizeBytes: 0,
      sha256: null,
      releaseDate: null,
      releaseNotes: [
        'ETB-only wallet, local Ethiopian bank deposits & withdrawals',
        'Daily ETB VIP Grab compound profit system',
        'Direct referral milestone rewards & team task commissions',
        'Installable web app available immediately while signed APK is pending upload'
      ],
      minAndroidVersion: 'Android 8.0+',
      signed: false,
      downloadCount: 0,
      downloadUrl: null,
      absoluteDownloadUrl: null,
      uploadedAt: null,
      uploadedBy: null,
      message: 'No signed Android APK has been uploaded to this server yet.'
    };
  }

  const apkPath = resolveSafeApkPath(manifest.fileName);
  if (!apkPath || !fs.existsSync(apkPath)) {
    return {
      available: false,
      status: 'awaiting_signed_apk',
      appName: manifest.appName || 'MNG MUSIC',
      packageName: APK_PACKAGE_NAME,
      versionName: manifest.versionName || '1.0.0',
      versionCode: manifest.versionCode || 0,
      fileName: null,
      fileSizeBytes: 0,
      sha256: null,
      releaseDate: manifest.releaseDate || null,
      releaseNotes: Array.isArray(manifest.releaseNotes) ? manifest.releaseNotes : [],
      minAndroidVersion: manifest.minAndroidVersion || 'Android 8.0+',
      signed: false,
      downloadCount: Number(manifest.downloadCount) || 0,
      downloadUrl: null,
      absoluteDownloadUrl: null,
      uploadedAt: manifest.uploadedAt || null,
      uploadedBy: manifest.uploadedBy || null,
      message: 'Release metadata exists, but the signed APK file is missing from server storage.'
    };
  }

  const stat = fs.statSync(apkPath);
  return {
    available: stat.size > 0,
    status: stat.size > 0 ? 'ready' : 'awaiting_signed_apk',
    appName: manifest.appName || 'MNG MUSIC',
    packageName: APK_PACKAGE_NAME,
    versionName: manifest.versionName,
    versionCode: manifest.versionCode,
    fileName: manifest.fileName,
    fileSizeBytes: stat.size,
    sha256: manifest.sha256,
    releaseDate: manifest.releaseDate,
    releaseNotes: Array.isArray(manifest.releaseNotes) ? manifest.releaseNotes : [],
    minAndroidVersion: manifest.minAndroidVersion || 'Android 8.0+',
    signed: Boolean(manifest.signed),
    downloadCount: Number(manifest.downloadCount) || 0,
    downloadUrl: stat.size > 0 ? '/api/app/download' : null,
    absoluteDownloadUrl: stat.size > 0 ? buildAbsoluteDownloadUrl(originHint) : null,
    uploadedAt: manifest.uploadedAt,
    uploadedBy: manifest.uploadedBy
  };
}

export function getActiveApkFile(): { filePath: string; manifest: StoredApkManifest; fileSizeBytes: number } | null {
  const manifest = readStoredManifest();
  if (!manifest) return null;
  const filePath = resolveSafeApkPath(manifest.fileName);
  if (!filePath || !fs.existsSync(filePath)) return null;
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size <= 0) return null;
  return { filePath, manifest, fileSizeBytes: stat.size };
}

export function incrementApkDownloadCount(): void {
  try {
    const manifest = readStoredManifest();
    if (!manifest) return;
    manifest.downloadCount = (Number(manifest.downloadCount) || 0) + 1;
    writeStoredManifest(manifest);
  } catch {
    // Non-fatal counter update
  }
}

export interface SaveApkOptions {
  buffer: Buffer;
  versionName: string;
  versionCode: number;
  releaseNotes?: string[];
  minAndroidVersion?: string;
  releaseDate?: string;
  uploadedBy: string;
  originHint?: string;
  signed?: boolean;
}

export function saveApkReleaseFromBuffer(opts: SaveApkOptions): AppReleaseInfo {
  const buffer = opts.buffer;
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    throw new Error('Uploaded APK file is empty or invalid.');
  }
  if (buffer.length > MAX_APK_SIZE_BYTES) {
    throw new Error(`APK file exceeds maximum allowed size (${Math.round(MAX_APK_SIZE_BYTES / (1024 * 1024))} MB).`);
  }
  if (!isValidApkBufferHeader(buffer)) {
    throw new Error('Invalid APK file signature. Upload a real signed Android .apk archive (ZIP format).');
  }

  const versionName = sanitizeVersionName(opts.versionName);
  const versionCode = Number(opts.versionCode);
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 999999) {
    throw new Error('versionCode must be a positive integer (e.g., 1, 2, 3).');
  }

  const dir = ensureApkDir();
  const previousManifest = readStoredManifest();
  const fileName = sanitizeApkFileName(versionName);
  const targetPath = resolveSafeApkPath(fileName);
  if (!targetPath) {
    throw new Error('Invalid target APK filename.');
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const tmpPath = path.join(dir, `.upload-${process.pid}-${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, targetPath);

  const notes = (opts.releaseNotes || [])
    .map(n => String(n || '').trim())
    .filter(Boolean)
    .slice(0, 20);

  const releaseDate = (opts.releaseDate || '').trim() || new Date().toISOString().slice(0, 10);
  const manifest: StoredApkManifest = {
    appName: 'MNG MUSIC',
    packageName: APK_PACKAGE_NAME,
    versionName,
    versionCode,
    fileName,
    fileSizeBytes: buffer.length,
    sha256,
    releaseDate,
    releaseNotes: notes.length > 0 ? notes : [`MNG MUSIC v${versionName} release`],
    minAndroidVersion: String(opts.minAndroidVersion || 'Android 8.0+').trim().slice(0, 40),
    signed: opts.signed !== false,
    downloadCount: previousManifest?.versionName === versionName ? (Number(previousManifest.downloadCount) || 0) : 0,
    uploadedAt: new Date().toISOString(),
    uploadedBy: String(opts.uploadedBy || 'admin')
  };

  writeStoredManifest(manifest);

  // Remove old APK only after the new release is atomically committed
  if (previousManifest && previousManifest.fileName && previousManifest.fileName !== fileName) {
    const oldPath = resolveSafeApkPath(previousManifest.fileName);
    if (oldPath && oldPath !== targetPath && fs.existsSync(oldPath)) {
      try {
        fs.unlinkSync(oldPath);
      } catch {}
    }
  }

  return getPublicApkRelease(opts.originHint);
}

export function deleteCurrentApkRelease(): void {
  const manifest = readStoredManifest();
  if (manifest?.fileName) {
    const oldPath = resolveSafeApkPath(manifest.fileName);
    if (oldPath && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }
  const manifestPath = getApkManifestPath();
  if (fs.existsSync(manifestPath)) {
    fs.unlinkSync(manifestPath);
  }
}
