import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Download,
  RefreshCw,
  AlertCircle
} from 'lucide-react';

export interface SlipPreviewData {
  url: string;
  requestId: string;
  username?: string;
  amountLabel?: string;
  referenceNumber?: string;
}

interface PaymentSlipLightboxProps {
  slip: SlipPreviewData | null;
  onClose: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

function isSafeImageUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpe?g|webp|gif|bmp|avif);base64,/i.test(trimmed)) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getFileExtension(url: string): string {
  const dataMatch = /^data:image\/([a-zA-Z0-9+.-]+);base64,/i.exec(url);
  if (dataMatch) {
    const sub = dataMatch[1].toLowerCase();
    if (sub === 'jpeg') return 'jpg';
    if (sub === 'svg+xml') return 'svg';
    return sub.replace(/[^a-z0-9]/g, '') || 'jpg';
  }
  const cleanPath = url.split('?')[0].split('#')[0];
  const extMatch = /\.([a-zA-Z0-9]{2,5})$/.exec(cleanPath);
  return extMatch ? extMatch[1].toLowerCase() : 'jpg';
}

function sanitizeFileSegment(raw: string): string {
  return (raw || 'slip').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'slip';
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = /^data:([^;]+)/i.exec(header);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export const PaymentSlipLightbox: React.FC<PaymentSlipLightboxProps> = ({ slip, onClose }) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  // Reset viewer state whenever a new slip opens
  useEffect(() => {
    if (!slip) return;
    setZoom(1);
    setRotation(0);
    setIsLoading(true);
    setLoadError(false);
    setDownloading(false);
    setDownloadFeedback(null);
    setNaturalSize(null);
  }, [slip?.url, slip?.requestId]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const flashFeedback = useCallback((msg: string) => {
    setDownloadFeedback(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setDownloadFeedback(null), 3000);
  }, []);

  const clampZoom = (val: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(val.toFixed(2))));

  const handleZoomIn = useCallback(() => setZoom((z) => clampZoom(z + ZOOM_STEP)), []);
  const handleZoomOut = useCallback(() => setZoom((z) => clampZoom(z - ZOOM_STEP)), []);
  const handleResetView = useCallback(() => {
    setZoom(1);
    setRotation(0);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }
  }, []);
  const handleRotate = useCallback(() => setRotation((r) => (r + 90) % 360), []);

  // Keyboard shortcuts (Escape closes ONLY this lightbox, +/- zoom, r rotate, 0 reset)
  useEffect(() => {
    if (!slip) return;

    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'contain';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetView();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRotate();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [slip, onClose, handleZoomIn, handleZoomOut, handleResetView, handleRotate]);

  const handleDownload = async () => {
    if (!slip || downloading || !isSafeImageUrl(slip.url)) return;
    setDownloading(true);
    try {
      const ext = getFileExtension(slip.url);
      const filename = `mng-recharge-slip-${sanitizeFileSegment(slip.requestId)}.${ext}`;
      let blob: Blob | null = null;

      if (slip.url.startsWith('data:')) {
        blob = dataUrlToBlob(slip.url);
      } else {
        const res = await fetch(slip.url, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        blob = await res.blob();
      }

      if (!blob) throw new Error('Unable to prepare image file');

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      flashFeedback('Original receipt downloaded');
    } catch {
      flashFeedback('Download failed. Long-press or right-click image to save.');
    } finally {
      setDownloading(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      setZoom((z) => clampZoom(z + delta));
    }
  };

  const getTouchDistance = (touches: React.TouchList): number => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchRef.current = { dist: getTouchDistance(e.touches), startZoom: zoom };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current && pinchRef.current.dist > 0) {
      e.preventDefault();
      const ratio = getTouchDistance(e.touches) / pinchRef.current.dist;
      setZoom(clampZoom(pinchRef.current.startZoom * ratio));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  if (!slip || typeof document === 'undefined') return null;

  const safeUrl = isSafeImageUrl(slip.url);
  const zoomPercent = Math.round(zoom * 100);
  const isSideways = rotation % 180 !== 0;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Payment slip preview for ${slip.requestId}`}
      className="fixed inset-0 z-[10050] bg-black/95 backdrop-blur-sm flex flex-col text-white select-none"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3 bg-[#0c0f16]/95 border-b border-white/10 shrink-0"
      >
        <div className="min-w-0 flex-1 pr-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-white truncate">
            <span className="truncate">
              {slip.username ? `${slip.username} · ` : ''}Payment Slip
            </span>
            {slip.amountLabel && (
              <span className="font-mono text-emerald-400 shrink-0">{slip.amountLabel}</span>
            )}
          </div>
          <div className="text-[10px] sm:text-[11px] font-mono text-neutral-400 truncate">
            ID: {slip.requestId}
            {slip.referenceNumber ? ` · Ref: ${slip.referenceNumber}` : ''}
            {naturalSize ? ` · ${naturalSize.w}×${naturalSize.h}px` : ''}
          </div>
        </div>

        {/* Desktop & Mobile Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM || !safeUrl || loadError}
            aria-label="Zoom out"
            title="Zoom out (-)"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer touch-manipulation"
          >
            <ZoomOut size={16} />
          </button>

          <button
            type="button"
            onClick={handleResetView}
            aria-label="Reset zoom"
            title="Reset view (0)"
            className="min-w-[52px] h-9 px-2 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-mono font-bold text-[#f0d395] flex items-center justify-center transition-colors cursor-pointer touch-manipulation"
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM || !safeUrl || loadError}
            aria-label="Zoom in"
            title="Zoom in (+)"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer touch-manipulation"
          >
            <ZoomIn size={16} />
          </button>

          <button
            type="button"
            onClick={handleRotate}
            disabled={!safeUrl || loadError}
            aria-label="Rotate image 90 degrees"
            title="Rotate (R)"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer touch-manipulation"
          >
            <RotateCw size={15} />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!safeUrl || downloading}
            aria-label="Download original payment slip"
            title="Download original image"
            className="h-9 px-2.5 sm:px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-extrabold text-[11px] flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
          >
            {downloading ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
            <span className="hidden sm:inline">Download</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment slip preview"
            title="Close (Esc)"
            className="w-9 h-9 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-500/40 text-red-200 flex items-center justify-center transition-colors cursor-pointer touch-manipulation ml-0.5"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {downloadFeedback && (
        <div
          role="status"
          onClick={(e) => e.stopPropagation()}
          className="fixed top-20 left-1/2 -translate-x-1/2 z-[10060] px-3.5 py-2 rounded-xl bg-[#0c0f16] border border-[#d8b268]/50 text-[#f0d395] text-xs font-semibold shadow-2xl whitespace-nowrap"
        >
          {downloadFeedback}
        </div>
      )}

      {/* Scrollable Full-Screen Image Stage */}
      <div
        ref={viewportRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-3 sm:p-6"
      >
        {!safeUrl ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="p-6 rounded-2xl bg-[#0c0f16] border border-red-500/40 text-center max-w-sm space-y-2"
          >
            <AlertCircle size={28} className="text-red-400 mx-auto" />
            <div className="text-sm font-bold text-white">Invalid payment slip format</div>
            <p className="text-xs text-neutral-400">
              This attachment URL could not be safely displayed.
            </p>
          </div>
        ) : loadError ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="p-6 rounded-2xl bg-[#0c0f16] border border-red-500/40 text-center max-w-sm space-y-3"
          >
            <AlertCircle size={28} className="text-red-400 mx-auto" />
            <div className="text-sm font-bold text-white">Unable to preview payment slip</div>
            <p className="text-xs text-neutral-400">
              The image could not be decoded in this browser. Try downloading the original file below.
            </p>
            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={14} />
              <span>Download Original</span>
            </button>
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex items-center justify-center m-auto"
          >
            {isLoading && (
              <div className="flex flex-col items-center gap-2 text-neutral-300 text-xs py-12">
                <RefreshCw size={24} className="animate-spin text-[#d8b268]" />
                <span>Loading full-resolution receipt...</span>
              </div>
            )}
            <img
              src={slip.url}
              alt={`Payment slip receipt for ${slip.requestId}`}
              draggable={false}
              onLoad={(e) => {
                setIsLoading(false);
                setLoadError(false);
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
              onError={() => {
                setIsLoading(false);
                setLoadError(true);
              }}
              onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
              style={{
                width: zoom === 1 ? undefined : `${Math.round(zoom * 100)}%`,
                maxWidth: zoom === 1 ? (isSideways ? '78vh' : '94vw') : 'none',
                maxHeight: zoom === 1 ? (isSideways ? '90vw' : '82vh') : 'none',
                transform: `rotate(${rotation}deg)`,
                transformOrigin: 'center center',
                display: isLoading ? 'none' : 'block'
              }}
              className="object-contain rounded-lg shadow-2xl border border-white/10 transition-transform duration-150 cursor-zoom-in"
            />
          </div>
        )}
      </div>

      {/* Bottom Hint Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-[#0c0f16]/90 border-t border-white/10 text-center text-[10px] sm:text-[11px] text-neutral-400 shrink-0"
      >
        Tap outside or press Esc to close · Use +/-, pinch, or double-tap to zoom · Scroll to inspect full image
      </div>
    </div>,
    document.body
  );
};
