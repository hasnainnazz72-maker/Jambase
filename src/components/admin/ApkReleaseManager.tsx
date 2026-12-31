import React, { useState, useEffect, useCallback } from 'react';
import {
  Smartphone,
  Upload,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  ShieldCheck
} from 'lucide-react';
import { api } from '../../services/api';
import { AppReleaseInfo } from '../../types';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ApkReleaseManager: React.FC = () => {
  const [release, setRelease] = useState<AppReleaseInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [versionName, setVersionName] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState('1');
  const [minAndroidVersion, setMinAndroidVersion] = useState('Android 8.0+');
  const [releaseNotesText, setReleaseNotesText] = useState(
    'ETB-only wallet, deposits & withdrawals\nDaily ETB VIP Grab profit engine\nDirect referral milestone rewards & team task commissions'
  );

  const loadRelease = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAppRelease();
      setRelease(data);
      if (data.available && data.versionCode > 0) {
        setVersionCode(String(data.versionCode + 1));
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Failed to load APK release status.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRelease();
  }, [loadRelease]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!selectedFile) {
      setStatusMsg({ type: 'error', text: 'Please select a signed .apk file first.' });
      return;
    }
    if (!selectedFile.name.toLowerCase().endsWith('.apk')) {
      setStatusMsg({ type: 'error', text: 'Selected file must have a .apk extension.' });
      return;
    }
    const parsedCode = Number.parseInt(versionCode, 10);
    if (!Number.isInteger(parsedCode) || parsedCode < 1) {
      setStatusMsg({ type: 'error', text: 'Version code must be a positive integer (e.g., 1, 2, 3).' });
      return;
    }

    setUploading(true);
    try {
      const notes = releaseNotesText
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);

      const res = await api.uploadAdminApkRelease({
        file: selectedFile,
        versionName: versionName.trim(),
        versionCode: parsedCode,
        minAndroidVersion: minAndroidVersion.trim(),
        releaseNotes: notes
      });
      setRelease(res.release);
      setSelectedFile(null);
      setVersionCode(String(parsedCode + 1));
      setStatusMsg({ type: 'success', text: res.message });
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'APK upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    setStatusMsg(null);
    try {
      const res = await api.deleteAdminApkRelease();
      setRelease(res.release);
      setStatusMsg({ type: 'success', text: res.message });
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Failed to delete APK release.' });
    }
  };

  const downloadUrlDisplay =
    release?.absoluteDownloadUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/api/app/download` : '/api/app/download');

  return (
    <div className="space-y-5">
      {/* Live Status Card */}
      <div className="p-5 rounded-2xl bg-[#11131a] border border-neutral-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300">
              <Smartphone size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Android APK Distribution Center</h3>
              <p className="text-xs text-neutral-400">
                Package ID locked to <span className="font-mono text-amber-300">com.mngmusic.app</span> so updates
                preserve user data.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadRelease}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-neutral-900 border border-neutral-700 hover:border-neutral-500 text-xs font-semibold text-neutral-200 flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
              statusMsg.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-red-950/40 border-red-500/40 text-red-200'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
            ) : (
              <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-400" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
            <div className="text-neutral-400">Hosting Status</div>
            <div
              className={`font-bold mt-1 flex items-center gap-1.5 ${
                release?.available ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {release?.available ? (
                <>
                  <ShieldCheck size={14} /> Active Signed APK
                </>
              ) : (
                <>
                  <AlertCircle size={14} /> Awaiting Signed APK
                </>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
            <div className="text-neutral-400">Version &amp; Size</div>
            <div className="font-mono font-bold text-white mt-1">
              {release?.available
                ? `v${release.versionName} (${release.versionCode}) · ${formatBytes(release.fileSizeBytes)}`
                : 'No APK uploaded'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
            <div className="text-neutral-400">Downloads</div>
            <div className="font-mono font-bold text-white mt-1">
              {(release?.downloadCount || 0).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="text-[11px] text-neutral-400">Direct Chrome Download Endpoint</div>
            <div className="font-mono text-emerald-300 truncate">{downloadUrlDisplay}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(downloadUrlDisplay);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2000);
              }}
              className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center gap-1"
            >
              {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
              {copiedUrl ? 'Copied' : 'Copy URL'}
            </button>
            {release?.available && (
              <button
                type="button"
                onClick={handleDelete}
                className="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-red-200 font-semibold flex items-center gap-1"
              >
                <Trash2 size={13} /> Remove
              </button>
            )}
          </div>
        </div>

        {release?.sha256 && (
          <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px]">
            <div className="text-neutral-400 mb-1">Active APK SHA-256 Checksum</div>
            <div className="font-mono text-emerald-300 break-all">{release.sha256}</div>
          </div>
        )}
      </div>

      {/* Upload Signed APK Form */}
      <form onSubmit={handleUpload} className="p-5 rounded-2xl bg-[#11131a] border border-neutral-800 space-y-4">
        <div className="flex items-center gap-2">
          <Upload size={16} className="text-amber-300" />
          <h4 className="text-sm font-bold text-white">Upload Signed Android APK Release</h4>
        </div>
        <p className="text-xs text-neutral-400">
          Upload a production-signed <span className="font-mono">.apk</span> built with your release keystore (up to
          100 MB). The server verifies the ZIP/APK signature header, computes SHA-256 automatically, and publishes it
          to <span className="font-mono text-amber-300">/download</span> immediately.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-semibold">Version Name</span>
            <input
              type="text"
              required
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder="1.0.0"
              className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-700 text-white font-mono focus:outline-none focus:border-amber-400"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-semibold">Version Code (integer)</span>
            <input
              type="number"
              required
              min={1}
              value={versionCode}
              onChange={(e) => setVersionCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-700 text-white font-mono focus:outline-none focus:border-amber-400"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-semibold">Min Android Version</span>
            <input
              type="text"
              value={minAndroidVersion}
              onChange={(e) => setMinAndroidVersion(e.target.value)}
              placeholder="Android 8.0+"
              className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-700 text-white focus:outline-none focus:border-amber-400"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-neutral-300 font-semibold">Release Notes (one bullet per line)</span>
          <textarea
            rows={3}
            value={releaseNotesText}
            onChange={(e) => setReleaseNotesText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-700 text-white focus:outline-none focus:border-amber-400"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-neutral-300 font-semibold">Signed APK File (.apk)</span>
          <input
            type="file"
            accept=".apk,application/vnd.android.package-archive"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="w-full px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-700 text-neutral-200 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-amber-500 file:text-slate-950 file:font-bold file:text-xs"
          />
          {selectedFile && (
            <span className="text-[11px] text-emerald-300 font-mono">
              Selected: {selectedFile.name} ({formatBytes(selectedFile.size)})
            </span>
          )}
        </label>

        <button
          type="submit"
          disabled={uploading || !selectedFile}
          className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-2 transition-colors"
        >
          <Upload size={14} />
          {uploading ? 'Uploading & Computing SHA-256...' : 'Publish Signed APK Release'}
        </button>
      </form>
    </div>
  );
};
