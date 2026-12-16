export type BotIconId = 'spark' | 'munim' | 'bot' | 'rupee';
export type RobotHeadShape = 'round' | 'visor' | 'square' | 'hex';
export type RobotEyeStyle = 'dots' | 'arcs' | 'led' | 'visor';
export type RobotMouthStyle = 'eq' | 'smile' | 'wave' | 'pixel';
export type RobotAccessory = 'single' | 'dual' | 'headset' | 'none';
export type BotAccentId = 'emerald' | 'indigo' | 'violet' | 'amber' | 'rose';
export type RobotExpressionState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface BotProfile {
  name: string;
  headShape: RobotHeadShape;
  eyeStyle: RobotEyeStyle;
  mouthStyle: RobotMouthStyle;
  accessory: RobotAccessory;
  colorTheme: BotAccentId;
  // Backwards compatibility aliases
  accentColor: BotAccentId;
  iconId: BotIconId;
}

export const HISAB_BOT_PROFILE_KEY = 'hisab_bot_profile';
export const HISAB_BOT_AUTOSPEAK_KEY = 'hisab_bot_autospeak';

export const DEFAULT_BOT_PROFILE: BotProfile = {
  name: 'Hisab AI',
  headShape: 'round',
  eyeStyle: 'dots',
  mouthStyle: 'eq',
  accessory: 'single',
  colorTheme: 'emerald',
  accentColor: 'emerald',
  iconId: 'spark',
};

export interface BotAccentTheme {
  id: BotAccentId;
  label: string;
  solidBg: string;
  solidHoverBg: string;
  solidText: string;
  softBg: string;
  softText: string;
  softBorder: string;
  dotColor: string;
  ringFocus: string;
  chassisHex: string;
  chassisDarkHex: string;
  glowHex: string;
  eyeHex: string;
}

export const BOT_ACCENT_STYLES: Record<BotAccentId, BotAccentTheme> = {
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    solidBg: 'bg-emerald-600',
    solidHoverBg: 'hover:bg-emerald-700',
    solidText: 'text-white',
    softBg: 'bg-emerald-50',
    softText: 'text-emerald-700',
    softBorder: 'border-emerald-300',
    dotColor: 'bg-emerald-500',
    ringFocus: 'focus:ring-emerald-500/20 focus:border-emerald-600',
    chassisHex: '#10b981',
    chassisDarkHex: '#047857',
    glowHex: '#34d399',
    eyeHex: '#5eead4',
  },
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    solidBg: 'bg-indigo-600',
    solidHoverBg: 'hover:bg-indigo-700',
    solidText: 'text-white',
    softBg: 'bg-indigo-50',
    softText: 'text-indigo-700',
    softBorder: 'border-indigo-300',
    dotColor: 'bg-indigo-500',
    ringFocus: 'focus:ring-indigo-500/20 focus:border-indigo-600',
    chassisHex: '#6366f1',
    chassisDarkHex: '#4338ca',
    glowHex: '#818cf8',
    eyeHex: '#93c5fd',
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    solidBg: 'bg-violet-600',
    solidHoverBg: 'hover:bg-violet-700',
    solidText: 'text-white',
    softBg: 'bg-violet-50',
    softText: 'text-violet-700',
    softBorder: 'border-violet-300',
    dotColor: 'bg-violet-500',
    ringFocus: 'focus:ring-violet-500/20 focus:border-violet-600',
    chassisHex: '#8b5cf6',
    chassisDarkHex: '#6d28d9',
    glowHex: '#a78bfa',
    eyeHex: '#d8b4fe',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    solidBg: 'bg-amber-600',
    solidHoverBg: 'hover:bg-amber-700',
    solidText: 'text-white',
    softBg: 'bg-amber-50',
    softText: 'text-amber-800',
    softBorder: 'border-amber-300',
    dotColor: 'bg-amber-500',
    ringFocus: 'focus:ring-amber-500/20 focus:border-amber-600',
    chassisHex: '#f59e0b',
    chassisDarkHex: '#b45309',
    glowHex: '#fbbf24',
    eyeHex: '#fde68a',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    solidBg: 'bg-rose-600',
    solidHoverBg: 'hover:bg-rose-700',
    solidText: 'text-white',
    softBg: 'bg-rose-50',
    softText: 'text-rose-700',
    softBorder: 'border-rose-300',
    dotColor: 'bg-rose-500',
    ringFocus: 'focus:ring-rose-500/20 focus:border-rose-600',
    chassisHex: '#f43f5e',
    chassisDarkHex: '#be123c',
    glowHex: '#fb7185',
    eyeHex: '#fda4af',
  },
};

export const ROBOT_HEAD_OPTIONS: { id: RobotHeadShape; label: string }[] = [
  { id: 'round', label: 'Round Pod' },
  { id: 'visor', label: 'Sleek Visor' },
  { id: 'square', label: 'Square Retro' },
  { id: 'hex', label: 'Hexagon Core' },
];

export const ROBOT_EYE_OPTIONS: { id: RobotEyeStyle; label: string }[] = [
  { id: 'dots', label: 'Glowing Dots' },
  { id: 'arcs', label: 'Happy Arcs' },
  { id: 'led', label: 'Digital LED' },
  { id: 'visor', label: 'Cyber Visor' },
];

export const ROBOT_MOUTH_OPTIONS: { id: RobotMouthStyle; label: string }[] = [
  { id: 'eq', label: 'EQ Bars' },
  { id: 'smile', label: 'Digital Smile' },
  { id: 'wave', label: 'LED Wave' },
  { id: 'pixel', label: 'Pixel Talk' },
];

export const ROBOT_ACCESSORY_OPTIONS: { id: RobotAccessory; label: string }[] = [
  { id: 'single', label: 'Single Antenna' },
  { id: 'dual', label: 'Dual Antennas' },
  { id: 'headset', label: 'Headset Mic' },
  { id: 'none', label: 'None' },
];

export const BOT_ICON_OPTIONS: { id: BotIconId; label: string }[] = [
  { id: 'spark', label: 'Spark' },
  { id: 'munim', label: 'Munim' },
  { id: 'bot', label: 'Cyber Bot' },
  { id: 'rupee', label: 'Rupee' },
];

let inMemoryBotProfile: BotProfile | null = null;
let inMemoryAutoSpeak: boolean | null = null;

function isValidHeadShape(v: unknown): v is RobotHeadShape {
  return v === 'round' || v === 'visor' || v === 'square' || v === 'hex';
}

function isValidEyeStyle(v: unknown): v is RobotEyeStyle {
  return v === 'dots' || v === 'arcs' || v === 'led' || v === 'visor';
}

function isValidMouthStyle(v: unknown): v is RobotMouthStyle {
  return v === 'eq' || v === 'smile' || v === 'wave' || v === 'pixel';
}

function isValidAccessory(v: unknown): v is RobotAccessory {
  return v === 'single' || v === 'dual' || v === 'headset' || v === 'none';
}

function isValidIcon(icon: unknown): icon is BotIconId {
  return icon === 'spark' || icon === 'munim' || icon === 'bot' || icon === 'rupee';
}

function isValidAccent(color: unknown): color is BotAccentId {
  return (
    color === 'emerald' ||
    color === 'indigo' ||
    color === 'violet' ||
    color === 'amber' ||
    color === 'rose'
  );
}

export function getBotProfile(): BotProfile {
  if (inMemoryBotProfile) {
    return { ...inMemoryBotProfile };
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_BOT_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BotProfile>;
        const resolvedColor = isValidAccent(parsed.colorTheme)
          ? parsed.colorTheme
          : isValidAccent(parsed.accentColor)
          ? parsed.accentColor
          : DEFAULT_BOT_PROFILE.colorTheme;
        const profile: BotProfile = {
          name:
            typeof parsed.name === 'string' && parsed.name.trim()
              ? parsed.name.trim().slice(0, 24)
              : DEFAULT_BOT_PROFILE.name,
          headShape: isValidHeadShape(parsed.headShape)
            ? parsed.headShape
            : parsed.iconId === 'bot'
            ? 'square'
            : DEFAULT_BOT_PROFILE.headShape,
          eyeStyle: isValidEyeStyle(parsed.eyeStyle)
            ? parsed.eyeStyle
            : DEFAULT_BOT_PROFILE.eyeStyle,
          mouthStyle: isValidMouthStyle(parsed.mouthStyle)
            ? parsed.mouthStyle
            : DEFAULT_BOT_PROFILE.mouthStyle,
          accessory: isValidAccessory(parsed.accessory)
            ? parsed.accessory
            : DEFAULT_BOT_PROFILE.accessory,
          colorTheme: resolvedColor,
          accentColor: resolvedColor,
          iconId: isValidIcon(parsed.iconId) ? parsed.iconId : DEFAULT_BOT_PROFILE.iconId,
        };
        inMemoryBotProfile = profile;
        return { ...profile };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_BOT_PROFILE };
}

export function saveBotProfile(next: Partial<BotProfile>): BotProfile {
  const current = getBotProfile();
  const nextColor = isValidAccent(next.colorTheme)
    ? next.colorTheme
    : isValidAccent(next.accentColor)
    ? next.accentColor
    : current.colorTheme;

  const clean: BotProfile = {
    name:
      typeof next.name === 'string' && next.name.trim()
        ? next.name.trim().slice(0, 24)
        : next.name === ''
        ? DEFAULT_BOT_PROFILE.name
        : current.name,
    headShape: isValidHeadShape(next.headShape) ? next.headShape : current.headShape,
    eyeStyle: isValidEyeStyle(next.eyeStyle) ? next.eyeStyle : current.eyeStyle,
    mouthStyle: isValidMouthStyle(next.mouthStyle) ? next.mouthStyle : current.mouthStyle,
    accessory: isValidAccessory(next.accessory) ? next.accessory : current.accessory,
    colorTheme: nextColor,
    accentColor: nextColor,
    iconId: isValidIcon(next.iconId) ? next.iconId : current.iconId,
  };
  inMemoryBotProfile = clean;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISAB_BOT_PROFILE_KEY, JSON.stringify(clean));
    }
  } catch {
    // ignore storage errors
  }
  return { ...clean };
}

export function getBotAutoSpeak(): boolean {
  if (inMemoryAutoSpeak !== null) {
    return inMemoryAutoSpeak;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_BOT_AUTOSPEAK_KEY);
      if (raw !== null) {
        const val = raw !== 'false';
        inMemoryAutoSpeak = val;
        return val;
      }
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

export function saveBotAutoSpeak(enabled: boolean): boolean {
  inMemoryAutoSpeak = Boolean(enabled);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        HISAB_BOT_AUTOSPEAK_KEY,
        enabled ? 'true' : 'false'
      );
    }
  } catch {
    // ignore storage errors
  }
  return inMemoryAutoSpeak;
}

export function resetBotProfileForTest(): void {
  inMemoryBotProfile = null;
  inMemoryAutoSpeak = null;
}
