import React from 'react';

interface DigitalCalculatorIconProps {
  className?: string;
}

export const DigitalCalculatorIcon: React.FC<DigitalCalculatorIconProps> = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <rect x="4" y="2" width="16" height="20" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
    <rect
      x="7.5"
      y="5.5"
      width="9"
      height="3.5"
      rx="0.8"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    <circle cx="8.5" cy="12.5" r="1.1" fill="currentColor" />
    <circle cx="12" cy="12.5" r="1.1" fill="currentColor" />
    <circle cx="15.5" cy="12.5" r="1.1" fill="currentColor" />
    <circle cx="8.5" cy="15.8" r="1.1" fill="currentColor" />
    <circle cx="12" cy="15.8" r="1.1" fill="currentColor" />
    <circle cx="8.5" cy="19" r="1.1" fill="currentColor" />
    <circle cx="12" cy="19" r="1.1" fill="currentColor" />
    <rect x="14.5" y="14.7" width="2" height="5.4" rx="1" fill="currentColor" />
  </svg>
);
