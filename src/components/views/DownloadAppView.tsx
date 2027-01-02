import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft,
  Download,
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  HardDrive,
  Calendar,
  Package,
  Sparkles,
  ExternalLink
} from 'lucide-react';
import { api } from '../../services/api';
import { AppReleaseInfo } from '../../types';
import { MNG_MEDIA } from '../../data/mngMedia';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { formatUtcDate } from '../../utils/utcTime';

interface DownloadAppViewProps {
  onBack: () => void;
}

const STORED_VERSION_CODE_KEY = 'mng_music_downloaded_apk_version_code';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Pending upload';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DownloadAppView: React.FC<DownloadAppViewProps> = ({ onBack }) => {
  const [release, setRelease] = useState<AppReleaseInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadedBytes, setDownloadedBytes] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number>(0);
  const [downloadComplete, setDownloadComplete] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [copiedSha, setCopiedSha] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [pwaFeedback, setPwaFeedback] = useState<string | null>(null);

  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();

  const loadRelease = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAppRelease();
      setRelease(data);
      const savedCode = Number.parseInt(localStorage.getItem(STORED_VERSION_CODE_KEY) || '0', 10) || 0;
      if (data.available && savedCode > 0 && data.versionCode > savedCode) {
        setUpdateAvailable(true);
      } else {
        setUpdateAvailable(false);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to check Android app release info right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRelease();
  }, [loadRelease]);

  const handleCheckForUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const savedCode = Number.parseInt(localStorage.getItem(STORED_VERSION_CODE_KEY) || '0', 10) || 0;
      const res = await api.checkAppUpdate(savedCode);
      setRelease(res.latestRelease);
      setUpdateAvailable(res.updateAvailable);
    } catch (err: any) {
      setError(err?.message || 'Update check failed.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleDownloadApk = async () => {
    if (!release?.available || !release.downloadUrl || downloading) return;
    setDownloading(true);
    setDownloadComplete(false);
    setDownloadError(null);
    setDownloadProgress(0);
    setDownloadedBytes(0);
    setTotalBytes(release.fileSizeBytes || 0);

    try {
      const response = await fetch(release.downloadUrl, { cache: 'no-store' });
      if (!response.ok) {
        const msg = await response
          .json()
          .then((j) => j.error)
          .catch(() => `Download failed (HTTP ${response.status})`);
        throw new Error(msg);
      }

      const contentLengthHeader = response.headers.get('Content-Length');
      const expectedTotal = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : release.fileSizeBytes || 0;
      if (expectedTotal > 0) setTotalBytes(expectedTotal);

      let blob: Blob;
      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks: BlobPart[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            setDownloadedBytes(received);
            if (expectedTotal > 0) {
              setDownloadProgress(Math.min(100, Math.round((received / expectedTotal) * 100)));
            }
          }
        }
        blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
      } else {
        blob = await response.blob();
        setDownloadedBytes(blob.size);
        setDownloadProgress(100);
      }

      const fileName = release.fileName || `MNG-MUSIC-v${release.versionName}.apk`;
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);

      try {
        localStorage.setItem(STORED_VERSION_CODE_KEY, String(release.versionCode));
      } catch {}
      setDownloadProgress(100);
      setDownloadComplete(true);
      setUpdateAvailable(false);
    } catch (err: any) {
      setDownloadError(err?.message || 'Download interrupted. Please check your connection and try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopySha = () => {
    if (!release?.sha256) return;
    navigator.clipboard?.writeText(release.sha256).then(() => {
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 2000);
    });
  };

  const handleInstallPwa = async () => {
    setPwaFeedback(null);
    const result = await promptInstall();
    if (result === 'accepted') {
      setPwaFeedback('MNG MUSIC has been added to your home screen.');
    } else if (result === 'unavailable') {
      setPwaFeedback('Open Chrome menu (⋮) and tap "Install app" or "Add to Home screen".');
    }
  };

  const isApkReady = Boolean(release?.available && release?.downloadUrl);

  return (
    <div className="min-h-screen bg-[#050609] text-[#F7F3EA] flex justify-center">
      <div className="w-full max-w-md min-h-screen bg-[#080a0f] border-x border-white/[0.06] flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#080a0f]/95 backdrop-blur-xl border-b border-white/[0.07] px-4 py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-[#121622] border border-white/[0.08] hover:border-[#D8B268]/45 flex items-center justify-center text-[#F7F3EA] transition-colors"
            aria-label="Back to MNG MUSIC"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="text-center">
            <h1 className="font-display text-sm font-bold tracking-wide text-[#F7F3EA]">
              Download Android App
            </h1>
            <p className="text-[10px] text-[#9BA3B4]">Official MNG MUSIC Release Center</p>
          </div>
          <button
            type="button"
            onClick={handleCheckForUpdate}
            disabled={checkingUpdate}
            className="w-9 h-9 rounded-xl bg-[#121622] border border-white/[0.08] hover:border-[#D8B268]/45 flex items-center justify-center text-[#D8B268] disabled:opacity-50"
            title="Check for updates"
            aria-label="Check for updates"
          >
            <RefreshCw size={15} className={checkingUpdate ? 'animate-spin' : ''} />
          </button>
        </header>

        <main className="flex-1 px-4 py-5 space-y-4 pb-12">
          {/* Update Available Banner */}
          {updateAvailable && isApkReady && (
            <div className="rounded-2xl bg-emerald-950/50 border border-emerald-500/45 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Sparkles size={16} className="text-emerald-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-200">
                    New Update Available (v{release?.versionName})
                  </div>
                  <p className="text-[11px] text-emerald-300/80 mt-0.5">
                    Install over your existing app to keep all ETB account data intact.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadApk}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#050a07] font-bold text-[11px] shrink-0"
              >
                Update App
              </button>
            </div>
          )}

          {/* Hero Card */}
          <section className="rounded-3xl bg-gradient-to-b from-[#131826] via-[#0e111a] to-[#0a0c12] border border-[#D8B268]/30 p-5 text-center space-y-4 shadow-[0_18px_48px_rgba(0,0,0,0.65)]">
            <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border-2 border-[#D8B268]/60 bg-[#07080b] shadow-[0_12px_32px_rgba(0,0,0,0.75)]">
              <img
                src={MNG_MEDIA.logo}
                alt="MNG MUSIC Official App Icon"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-2xl font-extrabold tracking-[0.06em] text-[#F7F3EA]">
                MNG <span className="mng-gold-text">MUSIC</span>
              </h2>
              <p className="text-xs text-[#9BA3B4]">
                ETB Wallet · VIP Grab · Direct Referral Milestones · Live Concerts
              </p>
            </div>

            {loading ? (
              <div className="py-4 text-xs text-[#9BA3B4] flex items-center justify-center gap-2">
                <RefreshCw size={14} className="animate-spin text-[#D8B268]" />
                <span>Checking server for signed Android APK...</span>
              </div>
            ) : error ? (
              <div className="rounded-2xl bg-red-950/40 border border-red-500/35 p-3 text-xs text-red-200 flex items-start gap-2 text-left">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-400" />
                <span>{error}</span>
              </div>
            ) : isApkReady ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleDownloadApk}
                  disabled={downloading}
                  className="w-full py-3.5 px-4 rounded-2xl mng-gold-surface font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(216,178,104,0.28)] active:scale-[0.98] transition-transform disabled:opacity-75"
                >
                  <Download size={17} />
                  <span>
                    {downloading
                      ? `Downloading ${downloadProgress}%...`
                      : `Download for Android (v${release?.versionName})`}
                  </span>
                </button>

                {/* Live Download Progress */}
                {downloading && (
                  <div className="space-y-1.5 text-left">
                    <div className="w-full h-2.5 rounded-full bg-[#1a2030] overflow-hidden border border-white/[0.06]">
                      <div
                        className="h-full bg-gradient-to-r from-[#D8B268] to-emerald-400 transition-all duration-150"
                        style={{ width: `${downloadProgress}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#9BA3B4]">
                      <span>{formatBytes(downloadedBytes)}</span>
                      <span>{totalBytes > 0 ? formatBytes(totalBytes) : '...'}</span>
                    </div>
                  </div>
                )}

                {downloadComplete && (
                  <div className="rounded-2xl bg-emerald-950/45 border border-emerald-500/40 p-3 text-xs text-emerald-200 flex items-start gap-2 text-left">
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
                    <div>
                      <div className="font-bold">Download complete</div>
                      <p className="text-[11px] text-emerald-300/90 mt-0.5">
                        Open <strong>{release?.fileName}</strong> from your Chrome Downloads bar to install MNG MUSIC.
                      </p>
                    </div>
                  </div>
                )}

                {downloadError && (
                  <div className="rounded-2xl bg-red-950/40 border border-red-500/40 p-3 text-xs text-red-200 flex items-start gap-2 text-left">
                    <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-400" />
                    <span>{downloadError}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl bg-amber-950/35 border border-amber-500/35 p-3.5 text-left space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                    <AlertCircle size={15} className="text-amber-400 shrink-0" />
                    <span>Signed Android APK Pending Upload</span>
                  </div>
                  <p className="text-[11px] text-amber-100/80 leading-relaxed">
                    Direct APK hosting and verification are live on this server, but no signed{' '}
                    <span className="font-mono">.apk</span> file has been uploaded yet. Upload your signed release in
                    the Admin Console to activate direct downloads here.
                  </p>
                </div>

                {/* Disabled honest state (no fake link) */}
                <button
                  type="button"
                  disabled
                  className="w-full py-3 px-4 rounded-2xl bg-[#181d2b] border border-white/[0.08] text-[#7e8799] font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  <Download size={15} />
                  <span>Direct APK Not Uploaded Yet</span>
                </button>
              </div>
            )}

            {/* Instant Installable Web App (PWA) Option */}
            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              {isInstalled ? (
                <div className="text-[11px] text-emerald-300 flex items-center justify-center gap-1.5 font-medium">
                  <CheckCircle2 size={13} />
                  <span>MNG MUSIC is installed on this device</span>
                </div>
              ) : canInstall ? (
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Smartphone size={15} />
                  <span>Install Web App Instantly (No APK Needed)</span>
                </button>
              ) : isIOS ? (
                <p className="text-[11px] text-[#9BA3B4]">
                  On iPhone/iPad: tap <strong className="text-[#F7F3EA]">Share</strong> then{' '}
                  <strong className="text-[#F7F3EA]">Add to Home Screen</strong>.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#151a28] hover:bg-[#1c2336] border border-emerald-500/35 text-emerald-300 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Smartphone size={14} />
                  <span>Add MNG MUSIC to Android Home Screen</span>
                </button>
              )}
              {pwaFeedback && <p className="text-[11px] text-[#E5C178]">{pwaFeedback}</p>}
            </div>
          </section>

          {/* Release Metadata Grid */}
          <section className="rounded-3xl mng-card p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#F7F3EA]">Release Details</h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-[#0a0d14] border border-white/[0.06] space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-[#9BA3B4]">
                  <Package size={12} className="text-[#D8B268]" />
                  <span>Latest Version</span>
                </div>
                <div className="font-mono font-bold text-[#F7F3EA]">
                  {isApkReady ? `v${release?.versionName} (${release?.versionCode})` : 'Awaiting v1.0.0'}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#0a0d14] border border-white/[0.06] space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-[#9BA3B4]">
                  <HardDrive size={12} className="text-[#D8B268]" />
                  <span>APK File Size</span>
                </div>
                <div className="font-mono font-bold text-[#F7F3EA]">
                  {isApkReady ? formatBytes(release?.fileSizeBytes || 0) : 'Pending upload'}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#0a0d14] border border-white/[0.06] space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-[#9BA3B4]">
                  <Calendar size={12} className="text-[#D8B268]" />
                  <span>Release Date</span>
                </div>
                <div className="font-mono font-bold text-[#F7F3EA]">
                  {release?.releaseDate ? formatUtcDate(release.releaseDate, release.releaseDate) : 'Not published'}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#0a0d14] border border-white/[0.06] space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-[#9BA3B4]">
                  <Smartphone size={12} className="text-[#D8B268]" />
                  <span>Requirement</span>
                </div>
                <div className="font-semibold text-[#F7F3EA]">
                  {release?.minAndroidVersion || 'Android 8.0+'}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#0a0d14] border border-white/[0.06] space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between text-[#9BA3B4]">
                <span>Package ID (locked for updates)</span>
                <span className="font-mono text-[#E5C178] font-semibold">
                  {release?.packageName || 'com.mngmusic.app'}
                </span>
              </div>
              {isApkReady && (
                <div className="flex items-center justify-between text-[#9BA3B4]">
                  <span>Total Downloads</span>
                  <span className="font-mono text-[#F7F3EA] font-semibold">
                    {(release?.downloadCount || 0).toLocaleString()}
                  </span>
                </div>
              )}
              {release?.sha256 && (
                <div className="pt-1.5 border-t border-white/[0.06] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9BA3B4] flex items-center gap-1">
                      <ShieldCheck size={12} className="text-emerald-400" />
                      SHA-256 Checksum
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySha}
                      className="inline-flex items-center gap-1 text-[#D8B268] hover:text-[#F0D395] font-semibold"
                    >
                      {copiedSha ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedSha ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="font-mono text-[10px] text-emerald-300/90 break-all bg-[#07090e] p-2 rounded-lg border border-white/[0.05]">
                    {release.sha256}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Release Notes */}
          <section className="rounded-3xl mng-card p-4 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-[#F7F3EA]">What&apos;s Included</h3>
            <ul className="space-y-2 text-xs text-[#c9d0dc]">
              {(release?.releaseNotes || []).map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Chrome Android Installation Steps */}
          <section className="rounded-3xl mng-card p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#F7F3EA]">
              Android Chrome Installation Guide
            </h3>
            <ol className="space-y-2.5 text-xs text-[#c9d0dc]">
              {[
                {
                  title: 'Download the APK in Google Chrome',
                  desc: 'Tap "Download for Android" above and wait for the progress bar to reach 100%.'
                },
                {
                  title: 'Open the downloaded file',
                  desc: 'Tap the Chrome download notification or open Chrome Menu (⋮) → Downloads → MNG-MUSIC APK.'
                },
                {
                  title: 'Allow Chrome to install apps',
                  desc: 'If prompted, tap Settings and enable "Allow from this source" for Google Chrome.'
                },
                {
                  title: 'Install & sign in',
                  desc: 'Tap Install. Future updates use the same com.mngmusic.app package and signing key so your login and data stay intact.'
                }
              ].map((step, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#1a2030] border border-[#D8B268]/40 text-[#F0D395] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <div>
                    <div className="font-semibold text-[#F7F3EA]">{step.title}</div>
                    <p className="text-[11px] text-[#9BA3B4] mt-0.5 leading-relaxed">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>

            <button
              type="button"
              onClick={onBack}
              className="w-full py-2.5 rounded-xl bg-[#141925] hover:bg-[#1a2132] border border-white/[0.08] text-xs font-semibold text-[#E5C178] flex items-center justify-center gap-1.5 transition-colors"
            >
              <ExternalLink size={13} />
              <span>Open MNG MUSIC Web Platform</span>
            </button>
          </section>
        </main>
      </div>
    </div>
  );
};
