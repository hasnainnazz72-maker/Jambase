import React, { useRef, useState, useEffect } from 'react';
import { Play, Pause, X, Music } from 'lucide-react';
import { Ticket } from '../types';
import { resolveTicketImage } from '../data/mngMedia';

interface AudioPlayerBarProps {
  currentTrack: Ticket | null;
  onClose: () => void;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({ currentTrack, onClose }) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (currentTrack) {
      setIsPlaying(true);
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {
          setIsPlaying(false);
        });
      }
    }
  }, [currentTrack]);

  if (!currentTrack) return null;

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play();
      setIsPlaying(true);
    }
  };

  return (
    <div
      id="floating-audio-player"
      className="fixed bottom-20 left-4 right-4 max-w-md mx-auto z-40 bg-[#10141f]/95 backdrop-blur-xl border border-[#D8B268]/35 rounded-2xl p-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.8)] flex items-center justify-between gap-3"
    >
      <audio
        ref={audioRef}
        src={currentTrack.audioPreviewUrl || 'https://cdn.freesound.org/previews/573/573539_11861866-lq.mp3'}
        onEnded={() => setIsPlaying(false)}
      />

      <div className="flex items-center gap-3 min-w-0">
        <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-[#D8B268]/30">
          <img
            src={resolveTicketImage(currentTrack)}
            alt={currentTrack.name}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          {isPlaying && (
            <div className="absolute inset-0 bg-black/45 flex items-center justify-center gap-0.5">
              <span className="w-1 bg-[#F0D395] h-3 animate-pulse" />
              <span className="w-1 bg-[#D8B268] h-5 animate-pulse delay-75" />
              <span className="w-1 bg-[#F0D395] h-2 animate-pulse delay-150" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-[10px] text-[#D8B268] font-semibold flex items-center gap-1">
            <Music size={10} /> MNG Preview
          </div>
          <h4 className="font-display text-sm font-semibold text-[#F7F3EA] truncate">
            {currentTrack.name}
          </h4>
          <p className="text-[11px] text-[#9BA3B4] truncate">{currentTrack.artist}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={togglePlay}
          className="w-9 h-9 rounded-full mng-gold-surface flex items-center justify-center shadow-md transition-transform active:scale-95"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-[#1a2030] hover:bg-[#232b40] text-[#9BA3B4] hover:text-[#F7F3EA] flex items-center justify-center transition-colors"
          aria-label="Close Player"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
