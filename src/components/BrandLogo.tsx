import React from 'react';

interface BrandLogoProps {
  className?: string;
  size?: 'sm' | 'compact' | 'md' | 'lg';
}

/**
 * Custom Open Ledger Book & Pen SVG Logo for Hisab Kitab
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ className = '', size = 'md' }) => {
  const dimensions =
    size === 'sm'
      ? 'w-6 h-6 rounded-md'
      : size === 'compact'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : 'w-10 h-10 rounded-xl';

  return (
    <div
      className={`${dimensions} bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center shadow-sm shrink-0 ${className}`}
      aria-label="Hisab Kitab Ledger Logo"
    >
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[72%] h-[72%]"
      >
        {/* Open Ledger Book Left & Right Pages */}
        <path
          d="M5.5 9.5C5.5 8.39543 6.39543 7.5 7.5 7.5H15.5C16.8807 7.5 18 8.61929 18 10V27.5C18 26.3954 17.1046 25.5 16 25.5H7.5C6.39543 25.5 5.5 24.6046 5.5 23.5V9.5Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        <path
          d="M30.5 9.5C30.5 8.39543 29.6046 7.5 28.5 7.5H20.5C19.1193 7.5 18 8.61929 18 10V27.5C18 26.3954 18.8954 25.5 20 25.5H28.5C29.6046 25.5 30.5 24.6046 30.5 23.5V9.5Z"
          fill="#ECFDF5"
          fillOpacity="0.95"
        />
        {/* Book Cover Outer Spine / Base */}
        <path
          d="M4 11V24.5C4 26.1569 5.34315 27.5 7 27.5H15.2C16.5 27.5 17.4 28.1 18 29C18.6 28.1 19.5 27.5 20.8 27.5H29C30.6569 27.5 32 26.1569 32 24.5V11"
          stroke="#A7F3D0"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Ledger Lines on Left Page */}
        <path
          d="M8.5 12H15M8.5 15.5H15M8.5 19H14M8.5 22.2H13"
          stroke="#059669"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        {/* Ledger Lines on Right Page */}
        <path
          d="M21 12H26.5M21 15.5H25"
          stroke="#0D9488"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeOpacity="0.65"
        />
        {/* Pen angled across the right page */}
        <g transform="translate(19.5, 13.5) rotate(-32)">
          {/* Pen Body */}
          <rect x="0" y="3" width="4.4" height="12.5" rx="1.4" fill="#F59E0B" stroke="#064E3B" strokeWidth="1" />
          {/* Pen Clip / Cap Top */}
          <rect x="0.4" y="1" width="3.6" height="2.6" rx="0.8" fill="#FDE68A" />
          {/* Pen Nib */}
          <path d="M0.3 15.5L2.2 19.4L4.1 15.5H0.3Z" fill="#064E3B" />
        </g>
      </svg>
    </div>
  );
};
