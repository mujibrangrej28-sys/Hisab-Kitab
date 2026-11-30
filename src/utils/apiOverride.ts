/**
 * Hidden Free API Override state, presets, 7-tap unlock & 10-minute auto-lock timer.
 * Completely decoupled pure helpers + localStorage persistence so unit tests and UI stay in sync.
 */

export type ApiOverrideProvider = 'google_gemini' | 'openrouter' | 'custom';

export interface ProviderPreset {
  id: ApiOverrideProvider;
  label: string;
  baseUrl: string;
  defaultModel: string;
  apiKeyPlaceholder: string;
  helperNote: string;
}

export interface ApiOverrideConfig {
  enabled: boolean;
  provider: ApiOverrideProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  updatedAt: number;
}

export const API_OVERRIDE_CONFIG_KEY = 'hisab_api_override_config';
export const API_OVERRIDE_EXPIRES_AT_KEY = 'hisab_api_override_expires_at';

export const OVERRIDE_UNLOCK_DURATION_MS = 600_000; // 10 minutes (600 seconds)
export const REQUIRED_VERSION_TAPS = 7;

export const PROVIDER_PRESETS: Record<ApiOverrideProvider, ProviderPreset> = {
  google_gemini: {
    id: 'google_gemini',
    label: 'Google Gemini (Free)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    apiKeyPlaceholder: 'AQ.Ab8... or AIzaSy...',
    helperNote:
      'Supports AQ. & AIza... keys with auto-fallback check against available Gemini models on your key.',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Free)',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    apiKeyPlaceholder: 'sk-or-v1-...',
    helperNote:
      'Use openrouter/free for free Ask AI chat, or pick any :free vision model (e.g. qwen/qwen2.5-vl-72b-instruct:free) for Bill Scan.',
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    baseUrl: '',
    defaultModel: '',
    apiKeyPlaceholder: 'Paste OpenAI-compatible API key...',
    helperNote:
      'Any custom OpenAI-compatible endpoint (/chat/completions). Leave fields editable to match your provider.',
  },
};

export interface VersionTapOutcome {
  nextTapCount: number;
  unlocked: boolean;
  expiresAt: number | null;
  hint: string | null;
}

/**
 * Pure 7-tap version unlock transition:
 * - Taps 1..3: increments tapCount silently (hint = null)
 * - Taps 4..6: shows subtle hint ("3 more taps to unlock API Override", etc.)
 * - Tap 7: resets tapCount = 0, unlocks panel, sets expiresAt = now + 600_000
 */
export function handleVersionTap(
  currentTapCount: number,
  now = Date.now()
): VersionTapOutcome {
  const safeCount = Number.isFinite(currentTapCount) && currentTapCount > 0 ? Math.floor(currentTapCount) : 0;
  const incremented = safeCount + 1;

  if (incremented >= REQUIRED_VERSION_TAPS) {
    return {
      nextTapCount: 0,
      unlocked: true,
      expiresAt: now + OVERRIDE_UNLOCK_DURATION_MS,
      hint: null,
    };
  }

  const remainingTaps = REQUIRED_VERSION_TAPS - incremented;
  const hint =
    incremented >= 4
      ? `${remainingTaps} more ${remainingTaps === 1 ? 'tap' : 'taps'} to unlock API Override`
      : null;

  return {
    nextTapCount: incremented,
    unlocked: false,
    expiresAt: null,
    hint,
  };
}

/**
 * Returns remaining milliseconds before auto-lock, clamped to >= 0.
 */
export function getRemainingUnlockMs(
  expiresAt: number | null | undefined,
  now = Date.now()
): number {
  if (!expiresAt || !Number.isFinite(expiresAt)) return 0;
  return Math.max(0, expiresAt - now);
}

/**
 * Formats remaining milliseconds into live MM:SS string (e.g., "10:00", "09:59", "00:00").
 */
export function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface VisionSupportInfo {
  supportsVision: boolean;
  badgeText: string;
  description: string;
}

/**
 * Determines whether the selected provider + model supports Vision (Bill Scan) or is Text/Chat Only.
 */
export function detectProviderVisionSupport(
  provider: ApiOverrideProvider,
  modelId: string
): VisionSupportInfo {
  const model = (modelId || '').trim().toLowerCase();

  if (provider === 'google_gemini') {
    const isTextOnlyEmbedding = model.includes('embedding') || model.includes('aqa');
    if (isTextOnlyEmbedding) {
      return {
        supportsVision: false,
        badgeText: 'Text/Chat Only',
        description: 'Embedding/text-only model; switch to a Gemini Flash model for Bill Scan.',
      };
    }
    return {
      supportsVision: true,
      badgeText: 'Vision (Bill Scan) + Chat',
      description: 'Supports Bill Photo OCR Scanning and Ask AI Chat.',
    };
  }

  if (provider === 'openrouter') {
    const isKnownVision =
      model.includes('vision') ||
      model.includes('-vl-') ||
      model.includes('-vl:') ||
      model.endsWith('-vl') ||
      model.includes('qwen2.5-vl') ||
      model.includes('qwen3-vl') ||
      model.includes('pixtral') ||
      model.includes('gemini') ||
      model.includes('gemma-3') ||
      model.includes('gpt-4o') ||
      model.includes('claude-3') ||
      model.includes('claude-4') ||
      model.includes('llama-4') ||
      model.includes('mistral-small-3.1') ||
      model.includes('mistral-small-3.2') ||
      model.includes('molmo');

    if (isKnownVision) {
      return {
        supportsVision: true,
        badgeText: 'Vision (Bill Scan) + Chat',
        description: 'Vision-capable OpenRouter model selected for Bill Scan & Ask AI.',
      };
    }

    return {
      supportsVision: false,
      badgeText: 'Text/Chat Only',
      description:
        model === 'openrouter/free' || !model
          ? 'openrouter/free defaults to text/chat routing. Bill Scan falls back cleanly if image input is unsupported.'
          : 'Selected OpenRouter model appears text-only; Bill Scan falls back cleanly without hanging.',
    };
  }

  // Custom OpenAI-compatible provider
  const looksVision =
    model.includes('vision') ||
    model.includes('-vl') ||
    model.includes('gemini') ||
    model.includes('gpt-4o') ||
    model.includes('gpt-4.1') ||
    model.includes('claude-3') ||
    model.includes('pixtral') ||
    model.includes('llava') ||
    model.includes('minicpm-v');

  if (looksVision) {
    return {
      supportsVision: true,
      badgeText: 'Vision (Bill Scan) + Chat',
      description: 'Model name indicates Vision + Chat support via OpenAI image_url.',
    };
  }

  return {
    supportsVision: false,
    badgeText: 'Text/Chat Only',
    description:
      'Custom OpenAI-compatible model (Text/Chat Only unless endpoint handles image_url).',
  };
}

/**
 * Strips quotes and trims whitespace cleanly without rejecting AQ. or AIza... keys.
 */
export function sanitizeApiKey(rawKey: string | null | undefined): string {
  return String(rawKey || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function getDefaultPresetConfig(
  provider: ApiOverrideProvider
): ApiOverrideConfig {
  const preset = PROVIDER_PRESETS[provider];
  return {
    enabled: false,
    provider,
    baseUrl: preset.baseUrl,
    model: preset.defaultModel,
    apiKey: '',
    updatedAt: 0,
  };
}

let inMemoryOverrideConfig: ApiOverrideConfig | null = null;

export function getApiOverrideConfig(): ApiOverrideConfig | null {
  if (inMemoryOverrideConfig) {
    return { ...inMemoryOverrideConfig };
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(API_OVERRIDE_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ApiOverrideConfig>;
        if (
          parsed &&
          (parsed.provider === 'google_gemini' ||
            parsed.provider === 'openrouter' ||
            parsed.provider === 'custom')
        ) {
          const normalized: ApiOverrideConfig = {
            enabled: Boolean(parsed.enabled),
            provider: parsed.provider,
            baseUrl: String(parsed.baseUrl ?? '').trim(),
            model: String(parsed.model ?? '').trim(),
            apiKey: sanitizeApiKey(parsed.apiKey),
            updatedAt: Number(parsed.updatedAt) || 0,
          };
          inMemoryOverrideConfig = normalized;
          return { ...normalized };
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveApiOverrideConfig(
  config: Omit<ApiOverrideConfig, 'updatedAt'>
): ApiOverrideConfig {
  const cleanConfig: ApiOverrideConfig = {
    enabled: Boolean(config.enabled),
    provider: config.provider,
    baseUrl: String(config.baseUrl || '').trim().replace(/\/+$/, ''),
    model: String(config.model || '').trim(),
    apiKey: sanitizeApiKey(config.apiKey),
    updatedAt: Date.now(),
  };

  inMemoryOverrideConfig = cleanConfig;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        API_OVERRIDE_CONFIG_KEY,
        JSON.stringify(cleanConfig)
      );

      if (cleanConfig.enabled && cleanConfig.provider === 'google_gemini' && cleanConfig.model) {
        window.localStorage.setItem('hisab_gemini_model', cleanConfig.model);
      }
    }
  } catch {
    // ignore storage errors
  }

  return { ...cleanConfig };
}

export function clearApiOverrideConfig(): void {
  inMemoryOverrideConfig = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(API_OVERRIDE_CONFIG_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredUnlockExpiresAt(): number | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(API_OVERRIDE_EXPIRES_AT_KEY);
      if (!raw) return null;
      const num = Number(raw);
      return Number.isFinite(num) && num > 0 ? num : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export function setStoredUnlockExpiresAt(expiresAt: number | null): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (expiresAt && Number.isFinite(expiresAt) && expiresAt > 0) {
        window.localStorage.setItem(
          API_OVERRIDE_EXPIRES_AT_KEY,
          String(expiresAt)
        );
      } else {
        window.localStorage.removeItem(API_OVERRIDE_EXPIRES_AT_KEY);
      }
    }
  } catch {
    // ignore
  }
}
