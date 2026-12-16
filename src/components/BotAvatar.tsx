import React from 'react';
import { BotIconId, BotAccentId, BOT_ACCENT_STYLES } from '../utils/botProfile';

interface BotIconSvgProps {
  iconId: BotIconId;
  className?: string;
}

/**
 * 4 ultra-lightweight inline SVG icons (zero external network fetches or heavy images).
 */
export const BotIconSvg: React.FC<BotIconSvgProps> = ({
  iconId,
  className = 'w-5 h-5',
}) => {
  if (iconId === 'munim') {
    // Smart Indian Munim with round glasses & tilak/cap silhouette
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M5 9.5C5 6 8 4 12 4s7 2 7 5.5" />
        <path d="M4.5 9.5h15" />
        <circle cx="9" cy="13.5" r="2.2" />
        <circle cx="15" cy="13.5" r="2.2" />
        <path d="M11.2 13.5h1.6" />
        <path d="M9.5 18c.7.9 1.6 1.3 2.5 1.3s1.8-.4 2.5-1.3" />
      </svg>
    );
  }

  if (iconId === 'bot') {
    // Sleek mini cyber bot
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M12 3v3" />
        <circle cx="12" cy="2.5" r="1" fill="currentColor" stroke="none" />
        <rect x="4" y="6" width="16" height="13" rx="4" />
        <circle cx="9.2" cy="12" r="1.3" fill="currentColor" stroke="none" />
        <circle cx="14.8" cy="12" r="1.3" fill="currentColor" stroke="none" />
        <path d="M9 15.5h6" />
      </svg>
    );
  }

  if (iconId === 'rupee') {
    // Crisp Rupee badge bot
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 8h7" />
        <path d="M8.5 11.2h7" />
        <path d="M12.2 8a3 3 0 0 1 0 6.2H9l5 4.3" />
      </svg>
    );
  }

  // Default: 'spark' (Gemini-style glowing 4-point star orb)
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 2.5L14.3 9.7L21.5 12L14.3 14.3L12 21.5L9.7 14.3L2.5 12L9.7 9.7L12 2.5Z"
        fill="currentColor"
      />
      <circle cx="18.5" cy="5.5" r="1.4" fill="currentColor" opacity="0.85" />
    </svg>
  );
};

interface BotBadgeProps {
  iconId: BotIconId;
  accentColor: BotAccentId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BotBadge: React.FC<BotBadgeProps> = ({
  iconId,
  accentColor,
  size = 'md',
  className = '',
}) => {
  const theme = BOT_ACCENT_STYLES[accentColor] || BOT_ACCENT_STYLES.emerald;
  const boxCls =
    size === 'sm'
      ? 'w-7 h-7 rounded-full'
      : size === 'lg'
      ? 'w-12 h-12 rounded-full'
      : 'w-8 h-8 rounded-xl';
  const iconCls =
    size === 'sm'
      ? 'w-3.5 h-3.5'
      : size === 'lg'
      ? 'w-5 h-5'
      : 'w-4 h-4';

  return (
    <div
      className={`${boxCls} ${theme.solidBg} ${theme.solidText} flex items-center justify-center shrink-0 shadow-xs ${className}`}
    >
      <BotIconSvg iconId={iconId} className={iconCls} />
    </div>
  );
};
