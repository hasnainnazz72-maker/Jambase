import React, { useState } from 'react';
import { MNG_MEDIA } from '../data/mngMedia';

interface MngBrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<MngBrandMarkProps['size']>, string> = {
  xs: 'w-7 h-7 rounded-lg',
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-11 h-11 rounded-2xl',
  lg: 'w-16 h-16 rounded-2xl'
};

export const MngBrandMark: React.FC<MngBrandMarkProps> = ({
  size = 'sm',
  showWordmark = true,
  className = ''
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} relative overflow-hidden shrink-0 border border-[#D8B268]/45 bg-[#0A0B0F] shadow-[0_6px_22px_rgba(0,0,0,0.65)]`}
      >
        {!imgFailed ? (
          <img
            src={MNG_MEDIA.logo}
            alt="MNG MUSIC Emblem"
            className="w-full h-full object-cover scale-105"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <svg
            viewBox="0 0 40 40"
            className="w-full h-full p-1.5 text-[#E8C882]"
            fill="none"
            aria-hidden="true"
          >
            <path d="M7 29V11L20 22L33 11V29" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M13 31C17.2 33.4 22.8 33.4 27 31" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        )}
      </div>

      {showWordmark && (
        <span className="font-display font-bold tracking-[0.06em] whitespace-nowrap shrink-0 text-[#F7F3EA]">
          MNG <span className="text-[#E5C178]">MUSIC</span>
        </span>
      )}
    </div>
  );
};
