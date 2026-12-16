import React from 'react';
import {
  BOT_ACCENT_STYLES,
  type BotProfile,
  type RobotExpressionState,
} from '../utils/botProfile';

interface RobotFaceProps {
  profile: BotProfile;
  state?: RobotExpressionState;
  size?: 'bubble' | 'header' | 'preview';
  className?: string;
}

/**
 * Living, cute, purely digital/robotic inline SVG face with 4 animated states
 * (`idle`, `listening`, `thinking`, `speaking`) and live customizable traits.
 */
export const RobotFace: React.FC<RobotFaceProps> = ({
  profile,
  state = 'idle',
  size = 'bubble',
  className = '',
}) => {
  const theme = BOT_ACCENT_STYLES[profile.colorTheme || profile.accentColor] || BOT_ACCENT_STYLES.emerald;
  const dimCls =
    size === 'preview'
      ? 'w-14 h-14'
      : size === 'header'
      ? 'w-9 h-9'
      : 'w-10 h-10';

  const isListening = state === 'listening';
  const isThinking = state === 'thinking';
  const isSpeaking = state === 'speaking';

  const renderAccessory = () => {
    if (profile.accessory === 'none') return null;

    if (profile.accessory === 'dual') {
      return (
        <g>
          <line
            x1="18"
            y1="18"
            x2="13"
            y2="9"
            stroke={theme.chassisDarkHex}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle
            cx="12.5"
            cy="8"
            r="2.6"
            fill={isListening || isThinking ? '#fbbf24' : theme.glowHex}
            stroke="#fff"
            strokeWidth="1"
          />
          <line
            x1="46"
            y1="18"
            x2="51"
            y2="9"
            stroke={theme.chassisDarkHex}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle
            cx="51.5"
            cy="8"
            r="2.6"
            fill={isListening || isThinking ? '#fbbf24' : theme.glowHex}
            stroke="#fff"
            strokeWidth="1"
          />
        </g>
      );
    }

    if (profile.accessory === 'headset') {
      return (
        <g>
          <path
            d="M11 35 C11 18, 53 18, 53 35"
            fill="none"
            stroke="#334155"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <rect
            x="6.5"
            y="29"
            width="6"
            height="14"
            rx="3"
            fill={theme.chassisDarkHex}
            stroke="#fff"
            strokeWidth="1"
          />
          <rect
            x="51.5"
            y="29"
            width="6"
            height="14"
            rx="3"
            fill={theme.chassisDarkHex}
            stroke="#fff"
            strokeWidth="1"
          />
          <path
            d="M53 41 Q52 50 40 50"
            fill="none"
            stroke="#334155"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle
            cx="39"
            cy="50"
            r="2.2"
            fill={isSpeaking || isListening ? '#34d399' : '#94a3b8'}
          />
        </g>
      );
    }

    // Default: 'single' center antenna
    return (
      <g>
        <line
          x1="32"
          y1="14"
          x2="32"
          y2="6.5"
          stroke={theme.chassisDarkHex}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle
          cx="32"
          cy="5.5"
          r="3"
          fill={isListening ? '#f43f5e' : isThinking ? '#fbbf24' : theme.glowHex}
          stroke="#ffffff"
          strokeWidth="1.1"
          className={isListening || isThinking ? 'robot-halo-pulse' : ''}
        />
      </g>
    );
  };

  const renderHeadShell = () => {
    switch (profile.headShape) {
      case 'visor':
        return (
          <g>
            <rect
              x="9"
              y="16"
              width="46"
              height="38"
              rx="19"
              fill={theme.chassisHex}
              stroke={theme.chassisDarkHex}
              strokeWidth="2.2"
            />
            <rect
              x="14"
              y="22"
              width="36"
              height="26"
              rx="13"
              fill="#0f172a"
            />
          </g>
        );
      case 'square':
        return (
          <g>
            <rect
              x="10"
              y="15"
              width="44"
              height="40"
              rx="9"
              fill={theme.chassisHex}
              stroke={theme.chassisDarkHex}
              strokeWidth="2.2"
            />
            <rect
              x="15"
              y="21"
              width="34"
              height="28"
              rx="5"
              fill="#0f172a"
            />
          </g>
        );
      case 'hex':
        return (
          <g>
            <polygon
              points="32,12 54,23 54,45 32,56 10,45 10,23"
              fill={theme.chassisHex}
              stroke={theme.chassisDarkHex}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <polygon
              points="32,18 48,26 48,42 32,50 16,42 16,26"
              fill="#0f172a"
              strokeLinejoin="round"
            />
          </g>
        );
      case 'round':
      default:
        return (
          <g>
            {/* Side robot ear bolts */}
            <circle cx="9.5" cy="35" r="3.2" fill={theme.chassisDarkHex} />
            <circle cx="54.5" cy="35" r="3.2" fill={theme.chassisDarkHex} />
            <rect
              x="11"
              y="14"
              width="42"
              height="41"
              rx="20.5"
              fill={theme.chassisHex}
              stroke={theme.chassisDarkHex}
              strokeWidth="2.2"
            />
            <rect
              x="16"
              y="21"
              width="32"
              height="27"
              rx="12"
              fill="#0f172a"
            />
          </g>
        );
    }
  };

  const renderEyes = () => {
    if (isThinking) {
      return (
        <g className="robot-think-scan">
          <circle cx="24" cy="30" r="2.2" fill={theme.eyeHex} />
          <circle cx="32" cy="30" r="2.2" fill="#ffffff" opacity="0.9" />
          <circle cx="40" cy="30" r="2.2" fill={theme.eyeHex} />
        </g>
      );
    }

    const eyeColor = isListening ? '#fde047' : theme.eyeHex;

    switch (profile.eyeStyle) {
      case 'arcs':
        return (
          <g className="robot-eye-blink">
            <path
              d="M21 31 Q24.5 26 28 31"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M36 31 Q39.5 26 43 31"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        );
      case 'led':
        return (
          <g className="robot-eye-blink">
            <rect x="20.5" y="27.5" width="7.5" height="4.5" rx="2" fill={eyeColor} />
            <rect x="36" y="27.5" width="7.5" height="4.5" rx="2" fill={eyeColor} />
          </g>
        );
      case 'visor':
        return (
          <g className="robot-eye-blink">
            <rect
              x="20"
              y="27"
              width="24"
              height="5"
              rx="2.5"
              fill={eyeColor}
              opacity="0.9"
            />
            <rect x="23" y="28.5" width="5" height="2" rx="1" fill="#ffffff" />
            <rect x="36" y="28.5" width="5" height="2" rx="1" fill="#ffffff" />
          </g>
        );
      case 'dots':
      default:
        return (
          <g className="robot-eye-blink">
            <circle cx="24.5" cy="30" r={isSpeaking ? 3.2 : 2.9} fill={eyeColor} />
            <circle cx="39.5" cy="30" r={isSpeaking ? 3.2 : 2.9} fill={eyeColor} />
            <circle cx="25.4" cy="29" r="0.9" fill="#ffffff" />
            <circle cx="40.4" cy="29" r="0.9" fill="#ffffff" />
          </g>
        );
    }
  };

  const renderMouth = () => {
    const mouthColor = isSpeaking
      ? '#34d399'
      : isListening
      ? '#fbbf24'
      : theme.glowHex;

    if (isThinking) {
      return (
        <line
          x1="26"
          y1="40"
          x2="38"
          y2="40"
          stroke="#94a3b8"
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    }

    switch (profile.mouthStyle) {
      case 'smile':
        return isSpeaking ? (
          <g>
            <path
              d="M24 38 Q32 45 40 38 Z"
              fill={mouthColor}
              className="robot-eq-bar"
            />
          </g>
        ) : (
          <path
            d="M24 38 Q32 43.5 40 38"
            fill="none"
            stroke={mouthColor}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        );
      case 'wave':
        return isSpeaking ? (
          <path
            d="M21 40 Q24 35 27 40 T33 40 T39 40 T43 40"
            fill="none"
            stroke={mouthColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            className="robot-eq-bar"
          />
        ) : (
          <path
            d="M23 40 Q27.5 38 32 40 T41 40"
            fill="none"
            stroke={mouthColor}
            strokeWidth="2"
            strokeLinecap="round"
          />
        );
      case 'pixel':
        return isSpeaking ? (
          <g>
            <rect x="23" y="37.5" width="3.5" height="5" rx="0.8" fill={mouthColor} className="robot-eq-bar" />
            <rect x="28" y="36.5" width="3.5" height="7" rx="0.8" fill={mouthColor} className="robot-eq-bar robot-eq-bar-delay-1" />
            <rect x="33" y="36.5" width="3.5" height="7" rx="0.8" fill={mouthColor} className="robot-eq-bar robot-eq-bar-delay-2" />
            <rect x="38" y="37.5" width="3.5" height="5" rx="0.8" fill={mouthColor} className="robot-eq-bar robot-eq-bar-delay-3" />
          </g>
        ) : (
          <g>
            <rect x="24" y="39" width="3" height="2.4" rx="0.6" fill={mouthColor} />
            <rect x="28.5" y="40" width="3" height="2.4" rx="0.6" fill={mouthColor} />
            <rect x="33" y="40" width="3" height="2.4" rx="0.6" fill={mouthColor} />
            <rect x="37.5" y="39" width="3" height="2.4" rx="0.6" fill={mouthColor} />
          </g>
        );
      case 'eq':
      default:
        return isSpeaking ? (
          <g>
            <rect x="23" y="36.5" width="2.8" height="7" rx="1.4" fill={mouthColor} className="robot-eq-bar" />
            <rect x="27.5" y="35.5" width="2.8" height="9" rx="1.4" fill={mouthColor} className="robot-eq-bar robot-eq-bar-delay-1" />
            <rect x="32" y="36" width="2.8" height="8" rx="1.4" fill={mouthColor} className="robot-eq-bar robot-eq-bar-delay-2" />
            <rect x="36.5" y="35.5" width="2.8" height="9" rx="1.4" fill={mouthColor} className="robot-eq-bar robot-eq-bar-delay-3" />
            <rect x="41" y="37" width="2.8" height="6" rx="1.4" fill={mouthColor} className="robot-eq-bar" />
          </g>
        ) : (
          <g>
            <rect x="24" y="38.5" width="2.5" height="3" rx="1.2" fill={mouthColor} />
            <rect x="28.2" y="37.8" width="2.5" height="4.4" rx="1.2" fill={mouthColor} />
            <rect x="32.4" y="38.5" width="2.5" height="3" rx="1.2" fill={mouthColor} />
            <rect x="36.6" y="37.8" width="2.5" height="4.4" rx="1.2" fill={mouthColor} />
          </g>
        );
    }
  };

  return (
    <div
      data-testid="robot-face"
      data-robot-state={state}
      data-head-shape={profile.headShape}
      data-eye-style={profile.eyeStyle}
      data-mouth-style={profile.mouthStyle}
      data-accessory={profile.accessory}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${dimCls} ${
        state === 'idle' ? 'robot-bob' : ''
      } ${className}`}
    >
      {/* Pulsing Halo when Listening or Speaking */}
      {(isListening || isSpeaking) && (
        <span
          className="absolute inset-0 rounded-full robot-halo-pulse pointer-events-none"
          style={{
            border: `2px solid ${isListening ? '#fbbf24' : theme.glowHex}`,
          }}
        />
      )}

      <svg
        viewBox="0 0 64 64"
        className="w-full h-full drop-shadow-xs overflow-visible"
        aria-hidden="true"
      >
        {renderAccessory()}
        {renderHeadShell()}
        {/* Subtle glass reflection on screen */}
        <path
          d="M19 23.5 H31"
          stroke="#ffffff"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.18"
        />
        {renderEyes()}
        {renderMouth()}
      </svg>
    </div>
  );
};
