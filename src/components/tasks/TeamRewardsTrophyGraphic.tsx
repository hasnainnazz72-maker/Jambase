import React from 'react';

interface TeamRewardsTrophyGraphicProps {
  className?: string;
  showRibbon?: boolean;
  ribbonText?: string;
}

export const TeamRewardsTrophyGraphic: React.FC<TeamRewardsTrophyGraphicProps> = ({
  className = 'w-40 h-36',
  showRibbon = true,
  ribbonText = "ABC Member G's"
}) => {
  return (
    <svg
      viewBox="0 0 220 185"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="mngTrophyGlow" cx="50%" cy="42%" r="52%">
          <stop offset="0%" stopColor="#F8E5B6" stopOpacity="0.42" />
          <stop offset="55%" stopColor="#D8B268" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#07080B" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mngGoldCup" x1="60" y1="22" x2="160" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF0C4" />
          <stop offset="28%" stopColor="#E6C374" />
          <stop offset="58%" stopColor="#B88732" />
          <stop offset="82%" stopColor="#F0D395" />
          <stop offset="100%" stopColor="#8C621F" />
        </linearGradient>
        <linearGradient id="mngGoldCupInner" x1="78" y1="22" x2="142" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D4B16" />
          <stop offset="50%" stopColor="#C99945" />
          <stop offset="100%" stopColor="#5C3D10" />
        </linearGradient>
        <linearGradient id="mngGoldRibbon" x1="20" y1="126" x2="200" y2="162" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9C7432" />
          <stop offset="22%" stopColor="#F0D395" />
          <stop offset="50%" stopColor="#FFEBB8" />
          <stop offset="78%" stopColor="#D8B268" />
          <stop offset="100%" stopColor="#8F6622" />
        </linearGradient>
        <linearGradient id="mngLaurel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F8E5B6" />
          <stop offset="55%" stopColor="#D8B268" />
          <stop offset="100%" stopColor="#9C7432" />
        </linearGradient>
      </defs>

      {/* Subtle golden aura */}
      <ellipse cx="110" cy="78" rx="96" ry="74" fill="url(#mngTrophyGlow)" />

      {/* Left Laurel Wreath */}
      <g fill="url(#mngLaurel)" opacity="0.96">
        <path d="M56 122C34 106 28 74 44 46" stroke="url(#mngLaurel)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <ellipse cx="38" cy="54" rx="8" ry="3.6" transform="rotate(-48 38 54)" />
        <ellipse cx="32" cy="69" rx="9" ry="3.8" transform="rotate(-68 32 69)" />
        <ellipse cx="31" cy="85" rx="9" ry="3.8" transform="rotate(-84 31 85)" />
        <ellipse cx="35" cy="100" rx="9" ry="3.8" transform="rotate(-108 35 100)" />
        <ellipse cx="44" cy="113" rx="8.5" ry="3.6" transform="rotate(-130 44 113)" />
        <ellipse cx="48" cy="61" rx="7.2" ry="3.2" transform="rotate(-18 48 61)" />
        <ellipse cx="44" cy="76" rx="7.5" ry="3.3" transform="rotate(-35 44 76)" />
        <ellipse cx="43" cy="91" rx="7.5" ry="3.3" transform="rotate(-50 43 91)" />
        <ellipse cx="47" cy="104" rx="7.2" ry="3.2" transform="rotate(-66 47 104)" />
      </g>

      {/* Right Laurel Wreath */}
      <g fill="url(#mngLaurel)" opacity="0.96" transform="translate(220,0) scale(-1,1)">
        <path d="M56 122C34 106 28 74 44 46" stroke="url(#mngLaurel)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <ellipse cx="38" cy="54" rx="8" ry="3.6" transform="rotate(-48 38 54)" />
        <ellipse cx="32" cy="69" rx="9" ry="3.8" transform="rotate(-68 32 69)" />
        <ellipse cx="31" cy="85" rx="9" ry="3.8" transform="rotate(-84 31 85)" />
        <ellipse cx="35" cy="100" rx="9" ry="3.8" transform="rotate(-108 35 100)" />
        <ellipse cx="44" cy="113" rx="8.5" ry="3.6" transform="rotate(-130 44 113)" />
        <ellipse cx="48" cy="61" rx="7.2" ry="3.2" transform="rotate(-18 48 61)" />
        <ellipse cx="44" cy="76" rx="7.5" ry="3.3" transform="rotate(-35 44 76)" />
        <ellipse cx="43" cy="91" rx="7.5" ry="3.3" transform="rotate(-50 43 91)" />
        <ellipse cx="47" cy="104" rx="7.2" ry="3.2" transform="rotate(-66 47 104)" />
      </g>

      {/* Trophy Handles */}
      <path
        d="M72 34C50 32 48 70 74 78"
        stroke="url(#mngGoldCup)"
        strokeWidth="7.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M148 34C170 32 172 70 146 78"
        stroke="url(#mngGoldCup)"
        strokeWidth="7.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Trophy Stem & Base */}
      <path d="M100 100H120L125 124H95L100 100Z" fill="url(#mngGoldCup)" />
      <rect x="82" y="122" width="56" height="10" rx="3" fill="url(#mngGoldCup)" />
      <rect x="74" y="130" width="72" height="11" rx="3.5" fill="url(#mngGoldCup)" stroke="#5C3D10" strokeWidth="1" />

      {/* Main Trophy Cup */}
      <path
        d="M68 24H152L144 69C141 90 128 104 110 104C92 104 79 90 76 69L68 24Z"
        fill="url(#mngGoldCup)"
        stroke="#FFF2CC"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      {/* Top Rim & Inner Depth */}
      <ellipse cx="110" cy="24" rx="42" ry="7" fill="url(#mngGoldCupInner)" stroke="#F8E5B6" strokeWidth="1.5" />
      {/* Cup Specular Highlight */}
      <path d="M81 36L86 67C88 79 93 88 101 94" stroke="#FFF6DC" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />

      {/* MNG Monogram on Cup */}
      <g transform="translate(110, 62)">
        <path
          d="M-13 9V-10L0 2L13 -10V9"
          stroke="#1B1306"
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M-9 13C-4 17 4 17 9 13" stroke="#1B1306" strokeWidth="2" strokeLinecap="round" />
        <text
          y="25"
          textAnchor="middle"
          fill="#1B1306"
          fontSize="7.2"
          fontWeight="900"
          fontFamily="Outfit, sans-serif"
          letterSpacing="0.8"
        >
          MNG
        </text>
      </g>

      {/* Elegant Champagne Gold Ribbon Banner */}
      {showRibbon && (
        <g>
          <path d="M12 134L36 126L36 156L12 162L22 147L12 134Z" fill="#9C7432" />
          <path d="M208 134L184 126L184 156L208 162L198 147L208 134Z" fill="#9C7432" />
          <path
            d="M32 128C72 142 148 142 188 128L188 160C148 174 72 174 32 160Z"
            fill="url(#mngGoldRibbon)"
            stroke="#FFF2CC"
            strokeOpacity="0.65"
            strokeWidth="1.2"
          />
          <text
            x="110"
            y="150"
            textAnchor="middle"
            fill="#140E05"
            fontSize="11.5"
            fontWeight="900"
            fontFamily="Outfit, sans-serif"
          >
            {ribbonText}
          </text>
          <text
            x="110"
            y="163"
            textAnchor="middle"
            fill="#2B1E08"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="Outfit, sans-serif"
          >
            Team Rewards
          </text>
        </g>
      )}
    </svg>
  );
};
