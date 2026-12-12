import React from 'react';

interface KyvraLogoProps {
  size?: number;
  accentColor?: string;
  secondaryColor?: string;
  className?: string;
  showWordmark?: boolean;
  wordmarkColor?: string;
  tagline?: boolean;
}

export function KyvraLogo({
  size = 32,
  accentColor = 'var(--ws-accent, #20E4C4)',
  secondaryColor = 'var(--ws-secondary, #7138E8)',
  className = '',
  showWordmark = false,
  wordmarkColor = 'currentColor',
  tagline = false,
}: KyvraLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1.5"
          y="1.5"
          width="33"
          height="33"
          rx="9"
          fill={secondaryColor}
          fillOpacity="0.14"
          stroke={secondaryColor}
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        {/* Interlocking Key / Prism Geometry */}
        <path
          d="M11 9.5V26.5"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M24.5 10L14.5 18L24.5 26"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="25" cy="18" r="2.75" fill={accentColor} />
      </svg>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className="font-display font-extrabold tracking-tight"
            style={{ color: wordmarkColor, fontSize: Math.max(15, Math.round(size * 0.54)) }}
          >
            KYVRA
          </span>
          {tagline && (
            <span className="text-[10px] font-medium tracking-wide opacity-65 mt-0.5">
              One Key. Every Intelligence.
            </span>
          )}
        </span>
      )}
    </span>
  );
}
