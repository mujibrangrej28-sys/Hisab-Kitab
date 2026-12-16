/**
 * Direct Client-Side AI Configuration (`hisab_ai_config`), Honest Status Tracking (`hisab_ai_status`),
 * 7-Tap Version Unlock & 10-Minute Auto-Lock Timer.
 */

export type AiProviderId = 'gemini' | 'openrouter' | 'custom';
export type ApiOverrideProvider = AiProviderId;

export interface HisabAiConfig {
  provider: AiProviderId;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface ApiOverrideConfig extends HisabAiConfig {
  enabled: boolean;
  updatedAt: number;
}

export interface HisabAiTestStatus {
  status: 'active' | 'error' | 'untested';
  provider: AiProviderId;
  model: string;
  errorMessage?: string;
  checkedAt: number;
}

export interface ProviderPreset {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  baseUrl: string;
  defaultModel: string;
  apiKeyPlaceholder: string;
  helperNote: string;
}

export const HISAB_AI_CONFIG_KEY = 'hisab_ai_config';
export const HISAB_AI_STATUS_KEY = 'hisab_ai_status';
export const API_OVERRIDE_CONFIG_KEY = 'hisab_api_override_config';
export const API_OVERRIDE_EXPIRES_AT_KEY = 'hisab_api_override_expires_at';
export const LEGACY_GEMINI_MODEL_KEY = 'hisab_gemini_model';

export const OVERRIDE_UNLOCK_DURATION_MS = 10 * 60 * 1000; // 10 minutes (600 seconds)
export const REQUIRED_VERSION_TAPS = 7;
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export const PROVIDER_PRESETS: Record<AiProviderId, ProviderPreset> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini (Free)',
    shortLabel: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: DEFAULT_GEMINI_MODEL,
    apiKeyPlaceholder: 'AQ.Ab8... or AIzaSy...',
    helperNote:
      'Calls generativelanguage.googleapis.com directly from browser/WebView. Supports AQ. & AIza... keys (>10 chars).',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Free)',
    shortLabel: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    apiKeyPlaceholder: 'sk-or-v1-...',
    helperNote:
      'Calls OpenRouter /chat/completions directly. Use openrouter/free for Ask AI or a :free vision model for Bill Scan.',
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    shortLabel: 'Custom',
    baseUrl: '',
    defaultModel: '',
    apiKeyPlaceholder: 'Paste OpenAI-compatible API key...',
    helperNote:
      'Any custom OpenAI-compatible endpoint (/chat/completions) with Authorization Bearer token.',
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
 * - Taps 4..6: shows subtle hint ("3 more taps to open API Settings", etc.)
 * - Tap 7: resets tapCount = 0, unlocks panel, sets expiresAt = now + 10 * 60 * 1000
 */
export function handleVersionTap(
  currentTapCount: number,
  now = Date.now()
): VersionTapOutcome {
  const safeCount =
    Number.isFinite(currentTapCount) && currentTapCount > 0
      ? Math.floor(currentTapCount)
      : 0;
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
      ? `${remainingTaps} more ${remainingTaps === 1 ? 'tap' : 'taps'} to open API Settings`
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
  provider: AiProviderId | 'google_gemini',
  modelId: string
): VisionSupportInfo {
  const normalizedProv = normalizeProviderId(provider);
  const model = (modelId || '').trim().toLowerCase();

  if (normalizedProv === 'gemini') {
    const isTextOnlyEmbedding =
      model.includes('embedding') || model.includes('aqa');
    if (isTextOnlyEmbedding) {
      return {
        supportsVision: false,
        badgeText: 'Text/Chat Only',
        description:
          'Embedding/text-only model; switch to gemini-2.5-flash for Bill Scan.',
      };
    }
    return {
      supportsVision: true,
      badgeText: 'Vision (Bill Scan) + Chat',
      description: 'Supports Bill Photo OCR Scanning and Ask AI Chat.',
    };
  }

  if (normalizedProv === 'openrouter') {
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
        description:
          'Vision-capable OpenRouter model selected for Bill Scan & Ask AI.',
      };
    }

    return {
      supportsVision: false,
      badgeText: 'Text/Chat Only',
      description:
        model === 'openrouter/free' || !model
          ? 'openrouter/free defaults to text/chat routing. Set a :free vision model if scanning bill images.'
          : 'Selected OpenRouter model appears text-only unless endpoint supports image_url.',
    };
  }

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
      description:
        'Model name indicates Vision + Chat support via OpenAI image_url.',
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
 * Strips quotes and trims whitespace cleanly without rejecting AQ., AIza..., or sk-or-... keys.
 */
export function sanitizeApiKey(rawKey: string | null | undefined): string {
  return String(rawKey || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function isAcceptableApiKey(rawKey: string | null | undefined): boolean {
  return sanitizeApiKey(rawKey).length > 10;
}

export function normalizeProviderId(
  rawProvider: string | null | undefined
): AiProviderId {
  if (rawProvider === 'openrouter') return 'openrouter';
  if (rawProvider === 'custom') return 'custom';
  return 'gemini';
}

export function isInvalidOrDeprecatedModel(model: string): boolean {
  return /^(?:gemini-4-hydrogen|gemini-1\.5-|gemini-2\.0-|gemini-pro$|gemini-3\.8-flash$)/i.test(
    String(model || '').trim()
  );
}

export function normalizeAiModel(
  provider: AiProviderId,
  rawModel: string | null | undefined
): string {
  const trimmed = String(rawModel || '').trim();
  if (provider === 'gemini') {
    if (!trimmed || isInvalidOrDeprecatedModel(trimmed)) {
      return DEFAULT_GEMINI_MODEL;
    }
    return trimmed;
  }
  if (provider === 'openrouter') {
    return trimmed && trimmed !== 'gemini-4-hydrogen'
      ? trimmed
      : PROVIDER_PRESETS.openrouter.defaultModel;
  }
  return trimmed === 'gemini-4-hydrogen' ? '' : trimmed;
}

export function getEnvGeminiApiKey(): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    if (metaEnv?.VITE_GEMINI_API_KEY) {
      return sanitizeApiKey(metaEnv.VITE_GEMINI_API_KEY);
    }
  } catch {
    // ignore outside Vite
  }
  return '';
}

export function getDefaultHisabAiConfig(
  provider: AiProviderId = 'gemini'
): HisabAiConfig {
  const preset = PROVIDER_PRESETS[provider];
  return {
    provider,
    apiKey: '',
    baseUrl: preset.baseUrl,
    model: preset.defaultModel,
  };
}

export function getDefaultPresetConfig(
  provider: AiProviderId
): ApiOverrideConfig {
  const base = getDefaultHisabAiConfig(provider);
  return {
    ...base,
    enabled: false,
    updatedAt: 0,
  };
}

let inMemoryAiConfig: HisabAiConfig | null = null;
let inMemoryAiStatus: HisabAiTestStatus | null = null;

/**
 * Reads active AI config from localStorage (`hisab_ai_config`),
 * automatically migrating legacy `gemini-4-hydrogen` -> `gemini-2.5-flash`
 * or legacy `hisab_api_override_config`.
 */
export function getHisabAiConfig(): HisabAiConfig {
  if (inMemoryAiConfig) {
    const safeModel = normalizeAiModel(
      inMemoryAiConfig.provider,
      inMemoryAiConfig.model
    );
    if (safeModel !== inMemoryAiConfig.model) {
      inMemoryAiConfig = { ...inMemoryAiConfig, model: safeModel };
    }
    return { ...inMemoryAiConfig };
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      // Clean up legacy invalid model in hisab_gemini_model immediately
      const legacyModel = window.localStorage.getItem(LEGACY_GEMINI_MODEL_KEY);
      if (legacyModel && isInvalidOrDeprecatedModel(legacyModel)) {
        window.localStorage.setItem(LEGACY_GEMINI_MODEL_KEY, DEFAULT_GEMINI_MODEL);
      }

      const raw = window.localStorage.getItem(HISAB_AI_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HisabAiConfig> & { provider?: string };
        const provider = normalizeProviderId(parsed?.provider);
        const preset = PROVIDER_PRESETS[provider];
        const normalizedModel = normalizeAiModel(provider, parsed?.model);
        const normalizedBaseUrl =
          String(parsed?.baseUrl ?? '').trim().replace(/\/+$/, '') ||
          preset.baseUrl;
        const normalized: HisabAiConfig = {
          provider,
          apiKey: sanitizeApiKey(parsed?.apiKey),
          baseUrl: normalizedBaseUrl,
          model: normalizedModel,
        };
        inMemoryAiConfig = normalized;
        // Persist migrated model back if gemini-4-hydrogen was stored
        if (parsed?.model !== normalizedModel) {
          window.localStorage.setItem(
            HISAB_AI_CONFIG_KEY,
            JSON.stringify(normalized)
          );
        }
        return { ...normalized };
      }

      // Migrate legacy hisab_api_override_config if present
      const legacyOverrideRaw = window.localStorage.getItem(API_OVERRIDE_CONFIG_KEY);
      if (legacyOverrideRaw) {
        const legacyParsed = JSON.parse(legacyOverrideRaw) as Partial<ApiOverrideConfig> & {
          provider?: string;
        };
        if (legacyParsed?.enabled) {
          const provider = normalizeProviderId(legacyParsed.provider);
          const preset = PROVIDER_PRESETS[provider];
          const migrated: HisabAiConfig = {
            provider,
            apiKey: sanitizeApiKey(legacyParsed.apiKey),
            baseUrl:
              String(legacyParsed.baseUrl || '').trim().replace(/\/+$/, '') ||
              preset.baseUrl,
            model: normalizeAiModel(provider, legacyParsed.model),
          };
          inMemoryAiConfig = migrated;
          window.localStorage.setItem(HISAB_AI_CONFIG_KEY, JSON.stringify(migrated));
          return { ...migrated };
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  return getDefaultHisabAiConfig('gemini');
}

export function saveHisabAiConfig(config: HisabAiConfig): HisabAiConfig {
  const provider = normalizeProviderId(config.provider);
  const preset = PROVIDER_PRESETS[provider];
  const cleanConfig: HisabAiConfig = {
    provider,
    apiKey: sanitizeApiKey(config.apiKey),
    baseUrl:
      String(config.baseUrl ?? '').trim().replace(/\/+$/, '') ||
      (provider === 'custom' ? '' : preset.baseUrl),
    model: normalizeAiModel(provider, config.model),
  };

  inMemoryAiConfig = cleanConfig;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        HISAB_AI_CONFIG_KEY,
        JSON.stringify(cleanConfig)
      );
      if (provider === 'gemini' && cleanConfig.model) {
        window.localStorage.setItem(LEGACY_GEMINI_MODEL_KEY, cleanConfig.model);
      }
    }
  } catch {
    // ignore storage errors
  }

  return { ...cleanConfig };
}

export function clearHisabAiConfig(): void {
  inMemoryAiConfig = null;
  inMemoryAiStatus = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(HISAB_AI_CONFIG_KEY);
      window.localStorage.removeItem(HISAB_AI_STATUS_KEY);
      window.localStorage.removeItem(API_OVERRIDE_CONFIG_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function resolveEffectiveApiKey(config?: HisabAiConfig): string {
  const active = config || getHisabAiConfig();
  const explicitKey = sanitizeApiKey(active.apiKey);
  if (explicitKey) return explicitKey;
  if (active.provider === 'gemini') {
    return getEnvGeminiApiKey();
  }
  return '';
}

export function getHisabAiStatus(): HisabAiTestStatus | null {
  if (inMemoryAiStatus) {
    return { ...inMemoryAiStatus };
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_AI_STATUS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HisabAiTestStatus>;
        if (parsed && (parsed.status === 'active' || parsed.status === 'error' || parsed.status === 'untested')) {
          const prov = normalizeProviderId(parsed.provider);
          const normalized: HisabAiTestStatus = {
            status: parsed.status,
            provider: prov,
            model: normalizeAiModel(prov, parsed.model),
            errorMessage: parsed.errorMessage ? String(parsed.errorMessage) : undefined,
            checkedAt: Number(parsed.checkedAt) || 0,
          };
          inMemoryAiStatus = normalized;
          return { ...normalized };
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveHisabAiStatus(statusObj: HisabAiTestStatus): HisabAiTestStatus {
  const normalized: HisabAiTestStatus = {
    status: statusObj.status,
    provider: normalizeProviderId(statusObj.provider),
    model: normalizeAiModel(normalizeProviderId(statusObj.provider), statusObj.model),
    errorMessage: statusObj.errorMessage ? String(statusObj.errorMessage) : undefined,
    checkedAt: statusObj.checkedAt || Date.now(),
  };
  inMemoryAiStatus = normalized;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISAB_AI_STATUS_KEY, JSON.stringify(normalized));
    }
  } catch {
    // ignore
  }
  return { ...normalized };
}

export function resetInMemoryAiCacheForTest(): void {
  inMemoryAiConfig = null;
  inMemoryAiStatus = null;
}

export interface HonestAiStatusDisplay {
  connected: boolean;
  badgeText: string;
  providerLabel: string;
  model: string;
  errorMessage?: string;
}

/**
 * Honest Status Badge Logic:
 * - Green "Active (Provider · Model)" ONLY when a key exists (> 10 chars) AND the last test passed for this provider/model.
 * - Red "Not Connected — [Exact HTTP Status / Error Message]" when missing key, untested failure, or last test failed.
 */
export function getHonestAiStatusDisplay(): HonestAiStatusDisplay {
  const config = getHisabAiConfig();
  const providerLabel = PROVIDER_PRESETS[config.provider].shortLabel;
  const model = config.model || PROVIDER_PRESETS[config.provider].defaultModel || 'custom';
  const effectiveKey = resolveEffectiveApiKey(config);
  const storedStatus = getHisabAiStatus();

  if (!isAcceptableApiKey(effectiveKey)) {
    const errMsg =
      effectiveKey.length > 0
        ? 'API Key invalid (too short)'
        : 'No API Key configured (7-tap App Version to set)';
    return {
      connected: false,
      badgeText: `Not Connected — ${errMsg}`,
      providerLabel,
      model,
      errorMessage: errMsg,
    };
  }

  if (
    storedStatus &&
    storedStatus.status === 'active' &&
    storedStatus.provider === config.provider &&
    storedStatus.model === model
  ) {
    return {
      connected: true,
      badgeText: `Active (${providerLabel} · ${model})`,
      providerLabel,
      model,
    };
  }

  if (
    storedStatus &&
    storedStatus.status === 'error' &&
    storedStatus.errorMessage
  ) {
    return {
      connected: false,
      badgeText: `Not Connected — ${storedStatus.errorMessage}`,
      providerLabel,
      model,
      errorMessage: storedStatus.errorMessage,
    };
  }

  const untestedReason = 'Not tested yet — tap Test AI Connection';
  return {
    connected: false,
    badgeText: `Not Connected — ${untestedReason}`,
    providerLabel,
    model,
    errorMessage: untestedReason,
  };
}

// Backwards-compatible wrappers
export function getApiOverrideConfig(): ApiOverrideConfig | null {
  const cfg = getHisabAiConfig();
  return {
    ...cfg,
    enabled: isAcceptableApiKey(resolveEffectiveApiKey(cfg)),
    updatedAt: Date.now(),
  };
}

export function saveApiOverrideConfig(
  config: Omit<ApiOverrideConfig, 'updatedAt'>
): ApiOverrideConfig {
  const saved = saveHisabAiConfig({
    provider: normalizeProviderId(config.provider),
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    model: config.model,
  });
  return {
    ...saved,
    enabled: Boolean(config.enabled) && isAcceptableApiKey(saved.apiKey),
    updatedAt: Date.now(),
  };
}

export function clearApiOverrideConfig(): void {
  clearHisabAiConfig();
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
