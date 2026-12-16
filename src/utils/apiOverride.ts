/**
 * Hybrid AI Configuration & Honest Status Display (`hisab_ai_config` & `hisab_ai_status`).
 * - Web Preview (`provider === 'gemini'`): uses AI Studio server endpoints (`/api/gemini/*`) first.
 * - OpenRouter / Custom providers: routes directly to `${baseUrl}/chat/completions`.
 * - Standalone Capacitor Android APK or unreachable server: falls back to direct Gemini routing
 *   using `DEFAULT_APK_GEMINI_MODEL` (`gemini-3.5-flash-lite`) and runtime config.
 * Note: Never hardcodes literal API keys or stores server secrets in client code.
 */
import { Capacitor } from '@capacitor/core';

export type AiProviderId = 'gemini' | 'openrouter' | 'custom';

export interface HisabAiConfig {
  provider: AiProviderId;
  baseUrl: string;
  model: string;
  apiKey?: string;
}

export interface HisabAiTestStatus {
  status: 'active' | 'error' | 'untested';
  provider: AiProviderId;
  model: string;
  errorMessage?: string;
  checkedAt: number;
  routeMode?: 'server' | 'direct';
}

export interface ProviderPreset {
  id: AiProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  helperNote: string;
}

export const HISAB_AI_CONFIG_KEY = 'hisab_ai_config';
export const HISAB_AI_STATUS_KEY = 'hisab_ai_status';
export const LEGACY_GEMINI_MODEL_KEY = 'hisab_gemini_model';
export const HISAB_OVERRIDE_EXPIRES_AT_KEY = 'hisab_api_override_expires_at';
export const LEGACY_API_OVERRIDE_CONFIG_KEY = 'hisab_api_override_config';

export const OVERRIDE_UNLOCK_DURATION_MS = 10 * 60 * 1000;

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_APK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const PROVIDER_PRESETS: Record<AiProviderId, ProviderPreset> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: DEFAULT_GEMINI_MODEL,
    helperNote:
      'Uses AI Studio server route on Web Preview and direct Gemini fallback on standalone Android APK.',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    helperNote:
      'Routes directly to OpenRouter /chat/completions from client.',
  },
  custom: {
    id: 'custom',
    label: 'Custom',
    baseUrl: '',
    defaultModel: '',
    helperNote:
      'Routes directly to any OpenAI-compatible /chat/completions Base URL.',
  },
};

export const BUILT_IN_DEFAULT_AI_CONFIG: HisabAiConfig = {
  provider: 'gemini',
  baseUrl: PROVIDER_PRESETS.gemini.baseUrl,
  model: DEFAULT_GEMINI_MODEL,
};

let inMemoryAiConfig: HisabAiConfig | null = null;
let inMemoryAiStatus: HisabAiTestStatus | null = null;
let inMemoryServerConfigured: boolean | null = null;
let inMemoryNativeOverrideForTest: boolean | null = null;
let inMemoryEnvKeyOverrideForTest: string | null | undefined = undefined;

export function setNativePlatformForTest(isNative: boolean | null): void {
  inMemoryNativeOverrideForTest = isNative;
}

export function setEnvGeminiApiKeyForTest(key: string | null | undefined): void {
  inMemoryEnvKeyOverrideForTest = key;
}

export function isNativeAndroidApp(): boolean {
  if (inMemoryNativeOverrideForTest !== null) {
    return inMemoryNativeOverrideForTest;
  }
  try {
    return (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

export function sanitizeApiKey(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '');
}

export function isAcceptableApiKey(raw: string | null | undefined): boolean {
  const clean = sanitizeApiKey(raw);
  return clean.length > 10;
}

export function isInvalidOrDeprecatedModel(model: string): boolean {
  return /^(?:gemini-1\.5-|gemini-2\.0-|gemini-pro$|gemini-3\.8-flash$)/i.test(
    String(model || '').trim()
  );
}

export function normalizeBaseUrl(
  provider: AiProviderId | string,
  rawBaseUrl: string | null | undefined
): string {
  const trimmed = String(rawBaseUrl || '').trim().replace(/\/+$/, '');
  if (trimmed) return trimmed;
  if (provider === 'openrouter') return PROVIDER_PRESETS.openrouter.baseUrl;
  if (provider === 'gemini') return PROVIDER_PRESETS.gemini.baseUrl;
  return '';
}

export function normalizeAiModel(
  provider: AiProviderId | string,
  rawModel: string | null | undefined
): string {
  const trimmed = String(rawModel || '').trim().replace(/^models\//i, '');
  if (provider === 'gemini') {
    if (!trimmed || isInvalidOrDeprecatedModel(trimmed)) {
      return isNativeAndroidApp() ? DEFAULT_APK_GEMINI_MODEL : DEFAULT_GEMINI_MODEL;
    }
    if (isNativeAndroidApp() && trimmed === DEFAULT_GEMINI_MODEL) {
      return DEFAULT_APK_GEMINI_MODEL;
    }
    return trimmed;
  }
  if (!trimmed) {
    return provider === 'openrouter' ? PROVIDER_PRESETS.openrouter.defaultModel : '';
  }
  return trimmed;
}

export function getHisabAiConfig(): HisabAiConfig {
  if (inMemoryAiConfig) {
    return { ...inMemoryAiConfig };
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_API_OVERRIDE_CONFIG_KEY);

      const legacyModel = window.localStorage.getItem(LEGACY_GEMINI_MODEL_KEY);
      const raw = window.localStorage.getItem(HISAB_AI_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HisabAiConfig>;
        const provider: AiProviderId =
          parsed?.provider === 'openrouter' || parsed?.provider === 'custom'
            ? parsed.provider
            : 'gemini';
        const normalizedModel = normalizeAiModel(
          provider,
          parsed?.model || (provider === 'gemini' ? legacyModel : '')
        );
        const normalizedBaseUrl = normalizeBaseUrl(provider, parsed?.baseUrl);
        const cleanKey = parsed?.apiKey ? sanitizeApiKey(parsed.apiKey) : undefined;
        const clean: HisabAiConfig = {
          provider,
          baseUrl: normalizedBaseUrl,
          model: normalizedModel,
          ...(cleanKey ? { apiKey: cleanKey } : {}),
        };
        inMemoryAiConfig = clean;
        if (parsed?.model !== normalizedModel || parsed?.baseUrl !== normalizedBaseUrl) {
          window.localStorage.setItem(HISAB_AI_CONFIG_KEY, JSON.stringify(clean));
        }
        return { ...clean };
      }

      if (legacyModel) {
        const clean: HisabAiConfig = {
          provider: 'gemini',
          baseUrl: PROVIDER_PRESETS.gemini.baseUrl,
          model: normalizeAiModel('gemini', legacyModel),
        };
        inMemoryAiConfig = clean;
        return { ...clean };
      }
    }
  } catch {
    // ignore storage errors
  }

  return {
    provider: 'gemini',
    baseUrl: PROVIDER_PRESETS.gemini.baseUrl,
    model: isNativeAndroidApp() ? DEFAULT_APK_GEMINI_MODEL : DEFAULT_GEMINI_MODEL,
  };
}

export function saveHisabAiConfig(config: Partial<HisabAiConfig>): HisabAiConfig {
  const current = getHisabAiConfig();
  const provider: AiProviderId =
    config.provider === 'openrouter' ||
    config.provider === 'custom' ||
    config.provider === 'gemini'
      ? config.provider
      : current.provider;

  const cleanKey =
    config.apiKey !== undefined
      ? sanitizeApiKey(config.apiKey)
      : current.apiKey;

  const rawBaseUrl =
    config.baseUrl !== undefined
      ? config.baseUrl
      : provider !== current.provider
      ? PROVIDER_PRESETS[provider].baseUrl
      : current.baseUrl;

  const cleanConfig: HisabAiConfig = {
    provider,
    baseUrl: normalizeBaseUrl(provider, rawBaseUrl),
    model: normalizeAiModel(
      provider,
      config.model !== undefined ? config.model : current.model
    ),
    ...(cleanKey ? { apiKey: cleanKey } : {}),
  };

  inMemoryAiConfig = cleanConfig;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISAB_AI_CONFIG_KEY, JSON.stringify(cleanConfig));
      if (provider === 'gemini' && cleanConfig.model) {
        window.localStorage.setItem(LEGACY_GEMINI_MODEL_KEY, cleanConfig.model);
      }
    }
  } catch {
    // ignore storage errors
  }

  return { ...cleanConfig };
}

export function resetHisabAiToDefault(): HisabAiConfig {
  inMemoryAiConfig = null;
  inMemoryAiStatus = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(HISAB_AI_CONFIG_KEY);
      window.localStorage.removeItem(HISAB_AI_STATUS_KEY);
      window.localStorage.removeItem(LEGACY_GEMINI_MODEL_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return getHisabAiConfig();
}

export function clearHisabAiConfig(): void {
  resetHisabAiToDefault();
}

export function getBuildTimeViteGeminiApiKey(): string {
  if (inMemoryEnvKeyOverrideForTest !== undefined) {
    return sanitizeApiKey(inMemoryEnvKeyOverrideForTest);
  }
  try {
    if (typeof import.meta !== 'undefined') {
      const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env;
      if (metaEnv && typeof metaEnv.VITE_GEMINI_API_KEY === 'string') {
        return sanitizeApiKey(metaEnv.VITE_GEMINI_API_KEY);
      }
    }
  } catch {
    // ignore in non-Vite runtimes
  }
  return '';
}

export function resolveDirectClientApiKey(configOverride?: Partial<HisabAiConfig>): string {
  const overrideKey = sanitizeApiKey(configOverride?.apiKey);
  if (overrideKey) return overrideKey;

  // 1. User-saved hisab_ai_config.apiKey from localStorage (trimmed)
  const storedKey = sanitizeApiKey(getHisabAiConfig().apiKey);
  if (storedKey) return storedKey;

  // 2. Build-time environment variable import.meta.env.VITE_GEMINI_API_KEY (trimmed)
  const viteEnvKey = getBuildTimeViteGeminiApiKey();
  if (viteEnvKey) return viteEnvKey;

  // 3. Optional Android native bridge fallback if provided
  try {
    if (typeof window !== 'undefined') {
      const bridge = (
        window as unknown as {
          HisabAndroidBridge?: { getGeminiApiKey?: () => string };
        }
      ).HisabAndroidBridge;
      const bridgeKey = sanitizeApiKey(bridge?.getGeminiApiKey?.());
      if (bridgeKey) return bridgeKey;
    }
  } catch {
    // ignore
  }

  return '';
}

export function setServerGeminiConfigured(configured: boolean | null): void {
  inMemoryServerConfigured = configured;
}

export function getServerGeminiConfigured(): boolean | null {
  return inMemoryServerConfigured;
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
        const provider: AiProviderId =
          parsed?.provider === 'openrouter' || parsed?.provider === 'custom'
            ? parsed.provider
            : 'gemini';
        if (
          parsed &&
          (parsed.status === 'active' ||
            parsed.status === 'error' ||
            parsed.status === 'untested')
        ) {
          const normalized: HisabAiTestStatus = {
            status: parsed.status,
            provider,
            model: normalizeAiModel(provider, parsed.model),
            errorMessage: parsed.errorMessage ? String(parsed.errorMessage) : undefined,
            checkedAt: Number(parsed.checkedAt) || 0,
            routeMode: parsed.routeMode === 'direct' ? 'direct' : 'server',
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
  const provider: AiProviderId =
    statusObj.provider === 'openrouter' || statusObj.provider === 'custom'
      ? statusObj.provider
      : 'gemini';
  const normalized: HisabAiTestStatus = {
    status: statusObj.status,
    provider,
    model: normalizeAiModel(provider, statusObj.model),
    errorMessage: statusObj.errorMessage ? String(statusObj.errorMessage) : undefined,
    checkedAt: statusObj.checkedAt || Date.now(),
    routeMode: statusObj.routeMode,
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
  inMemoryServerConfigured = null;
  inMemoryNativeOverrideForTest = null;
  inMemoryEnvKeyOverrideForTest = undefined;
}

export interface VersionTapOutcome {
  nextTapCount: number;
  unlocked: boolean;
  expiresAt: number | null;
  hint: string | null;
}

export function handleVersionTap(
  currentTapCount: number,
  nowMs: number = Date.now()
): VersionTapOutcome {
  const next = currentTapCount + 1;
  if (next >= 7) {
    return {
      nextTapCount: 0,
      unlocked: true,
      expiresAt: nowMs + OVERRIDE_UNLOCK_DURATION_MS,
      hint: null,
    };
  }
  if (next >= 4) {
    const remaining = 7 - next;
    return {
      nextTapCount: next,
      unlocked: false,
      expiresAt: null,
      hint: `${remaining} more ${remaining === 1 ? 'tap' : 'taps'} to open API Settings`,
    };
  }
  return {
    nextTapCount: next,
    unlocked: false,
    expiresAt: null,
    hint: null,
  };
}

export function getRemainingUnlockMs(
  expiresAt: number | null,
  nowMs: number = Date.now()
): number {
  if (!expiresAt || !Number.isFinite(expiresAt)) return 0;
  return Math.max(0, expiresAt - nowMs);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getStoredUnlockExpiresAt(): number | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_OVERRIDE_EXPIRES_AT_KEY);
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
      if (expiresAt && expiresAt > 0) {
        window.localStorage.setItem(HISAB_OVERRIDE_EXPIRES_AT_KEY, String(expiresAt));
      } else {
        window.localStorage.removeItem(HISAB_OVERRIDE_EXPIRES_AT_KEY);
      }
    }
  } catch {
    // ignore
  }
}

export interface ProviderCapabilityInfo {
  supportsVision: boolean;
  badgeText: string;
  description: string;
}

export function detectProviderVisionSupport(
  provider: AiProviderId,
  model: string
): ProviderCapabilityInfo {
  const m = String(model || '').toLowerCase();
  if (provider === 'gemini') {
    return {
      supportsVision: true,
      badgeText: 'Vision + Text/Chat',
      description: 'Supports Bill Photo Scanning, Streaming Chat, and Live Voice.',
    };
  }
  const hasVisionHints =
    /(vl|vision|gpt-4o|gpt-4\.1|claude-3|claude-4|gemini|pixtral|llava|internvl|qwen2\.5-vl|qwen-vl)/i.test(
      m
    );
  if (hasVisionHints) {
    return {
      supportsVision: true,
      badgeText: 'Vision + Text/Chat',
      description: 'Selected model supports both Bill Image Scanning and Chat.',
    };
  }
  return {
    supportsVision: false,
    badgeText: 'Text/Chat Only',
    description:
      'Text-only model selected — Ask AI works; Bill Scan requires a vision-capable model.',
  };
}

export interface HonestAiStatusDisplay {
  connected: boolean;
  badgeText: string;
  providerLabel: string;
  model: string;
  errorMessage?: string;
}

/**
 * Honest Hybrid AI Status Badge Logic:
 * - Updates to green `Ready` / `Active` as soon as EITHER the AI Studio server route
 *   OR the direct client route succeeds.
 */
export function getHonestAiStatusDisplay(): HonestAiStatusDisplay {
  const config = getHisabAiConfig();
  const isNative = isNativeAndroidApp();
  const model =
    config.model || (isNative ? DEFAULT_APK_GEMINI_MODEL : DEFAULT_GEMINI_MODEL);
  const storedStatus = getHisabAiStatus();

  const hasCustomUserKey = Boolean(sanitizeApiKey(config.apiKey));

  const baseProviderLabel =
    config.provider === 'openrouter'
      ? 'OpenRouter'
      : config.provider === 'custom'
      ? 'Custom AI'
      : storedStatus?.routeMode === 'direct' || isNative || hasCustomUserKey
      ? 'Google Gemini'
      : 'Server Gemini';

  const statusModelMatches =
    storedStatus?.model === model ||
    (config.provider === 'gemini' &&
      model === DEFAULT_GEMINI_MODEL &&
      storedStatus?.model === DEFAULT_APK_GEMINI_MODEL);

  // If either the server route or a direct client route succeeded for the active provider/model -> Green Active/Ready
  if (
    storedStatus &&
    storedStatus.status === 'active' &&
    storedStatus.provider === config.provider &&
    statusModelMatches
  ) {
    const displayModel = storedStatus.model || model;
    return {
      connected: true,
      badgeText: `Active (${baseProviderLabel} · ${displayModel})`,
      providerLabel: baseProviderLabel,
      model: displayModel,
    };
  }

  // OpenRouter or Custom provider: check Base URL & last status
  if (config.provider === 'openrouter' || config.provider === 'custom') {
    if (!config.baseUrl) {
      const errMsg = 'Base URL required for Custom provider';
      return {
        connected: false,
        badgeText: `Not Connected — ${errMsg}`,
        providerLabel: baseProviderLabel,
        model,
        errorMessage: errMsg,
      };
    }
    if (storedStatus && storedStatus.status === 'error' && storedStatus.errorMessage) {
      return {
        connected: false,
        badgeText: `Not Connected — ${storedStatus.errorMessage}`,
        providerLabel: baseProviderLabel,
        model,
        errorMessage: storedStatus.errorMessage,
      };
    }
    return {
      connected: true,
      badgeText: `Ready (${baseProviderLabel} · ${model || 'custom'})`,
      providerLabel: baseProviderLabel,
      model,
    };
  }

  // Gemini on Web Preview vs Standalone Android APK
  if (storedStatus && storedStatus.status === 'error' && storedStatus.errorMessage) {
    return {
      connected: false,
      badgeText: `Not Connected — ${storedStatus.errorMessage}`,
      providerLabel: baseProviderLabel,
      model,
      errorMessage: storedStatus.errorMessage,
    };
  }

  if (!isNative && !hasCustomUserKey && inMemoryServerConfigured === false) {
    const errMsg = 'Server GEMINI_API_KEY not configured (check Settings > Secrets)';
    return {
      connected: false,
      badgeText: `Not Connected — ${errMsg}`,
      providerLabel: 'Server Gemini',
      model,
      errorMessage: errMsg,
    };
  }

  return {
    connected: true,
    badgeText: `Ready (${baseProviderLabel} · ${model})`,
    providerLabel: baseProviderLabel,
    model,
  };
}
