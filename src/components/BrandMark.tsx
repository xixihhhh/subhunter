import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Bespoke minimalist Crosshair-Coin / Radar SVG mark for SubHunter.
 * Swiss architectural geometry with Signal Vermilion center lock.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 28, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="21" stroke="currentColor" strokeWidth="3" />
      <circle cx="32" cy="32" r="11.5" stroke="currentColor" strokeWidth="1.75" strokeDasharray="3.5 3.5" opacity="0.65" />
      <line x1="32" y1="4" x2="32" y2="16" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />
      <line x1="32" y1="48" x2="32" y2="60" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />
      <line x1="4" y1="32" x2="16" y2="32" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />
      <line x1="48" y1="32" x2="60" y2="32" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />
      <circle cx="32" cy="32" r="5" fill="#DC2626" />
    </svg>
  );
};
