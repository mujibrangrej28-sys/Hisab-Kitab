/**
 * Hybrid AI Router (`src/utils/geminiClient.ts`)
 * Supports BOTH AI Studio Web Preview (server-backed `/api/gemini/*`) and
 * standalone Android APKs / Custom & OpenRouter providers:
 * 1. If `provider` is `'openrouter'` or `'custom'`: calls `${baseUrl}/chat/completions` directly.
 * 2. If running in Web Preview (`!isNativeAndroidApp()`) and `provider === 'gemini'`:
 *    calls AI Studio backend routes (`/api/gemini/generate`, `/api/gemini/stream`, `/api/gemini/live`) FIRST.
 * 3. If running inside Capacitor Android APK (`Capacitor.isNativePlatform() === true`) OR when
 *    `/api/gemini/*` returns 404/network error: falls back to direct Gemini client endpoints
 *    (defaulting to `gemini-3.5-flash-lite` for direct REST/OpenAI-compat).
 */

import { ItemizedLineItem, ItemUnit, Language } from '../types';
import {
  calculatePriceFromRate,
  calculateRateFromPrice,
} from './localHisabAI';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_APK_GEMINI_MODEL,
  PROVIDER_PRESETS,
  getHisabAiConfig,
  saveHisabAiConfig,
  normalizeAiModel,
  normalizeBaseUrl,
  saveHisabAiStatus,
  getHonestAiStatusDisplay,
  setServerGeminiConfigured,
  isNativeAndroidApp,
  resolveDirectClientApiKey,
  sanitizeApiKey,
  type AiProviderId,
  type HisabAiConfig,
} from './apiOverride';
import { stripCmdTagForDisplay } from './fastBotRouter';

function normalizeIndicNumerals(str: string): string {
  const devanagariDigits: Record<string, string> = {
    '०': '0',
    '१': '1',
    '२': '2',
    '३': '3',
    '४': '4',
    '५': '5',
    '६': '6',
    '७': '7',
    '८': '8',
    '९': '9',
  };
  return str.replace(/[०-९]/g, (ch) => devanagariDigits[ch] ?? ch);
}

export const GEMINI_MODEL_STORAGE_KEY = 'hisab_gemini_model';

export type SupportedGeminiModel =
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.1-flash-lite'
  | 'gemini-2.5-flash-lite';

export const GEMINI_MODEL_OPTIONS: SupportedGeminiModel[] = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
];

export function getPreferredGeminiModel(): string {
  const cfg = getHisabAiConfig();
  return normalizeAiModel(cfg.provider, cfg.model || DEFAULT_GEMINI_MODEL);
}

export function setPreferredGeminiModel(model: string): void {
  const cfg = getHisabAiConfig();
  saveHisabAiConfig({
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: normalizeAiModel(cfg.provider, model),
  });
}

export async function checkServerGeminiStatus(): Promise<{
  ok: boolean;
  configured: boolean;
  defaultModel: string;
}> {
  const cfg = getHisabAiConfig();
  if (isNativeAndroidApp() || cfg.provider !== 'gemini') {
    const status = getHonestAiStatusDisplay();
    return {
      ok: status.connected,
      configured: status.connected,
      defaultModel: cfg.model || DEFAULT_APK_GEMINI_MODEL,
    };
  }

  try {
    const res = await fetch('/api/gemini/status', { method: 'GET' });
    if (res.status === 404 || res.status === 405) {
      // Standalone static build without Express server
      setServerGeminiConfigured(null);
      const status = getHonestAiStatusDisplay();
      return {
        ok: status.connected,
        configured: status.connected,
        defaultModel: cfg.model || DEFAULT_APK_GEMINI_MODEL,
      };
    }
    const data = await res.json().catch(() => null);
    if (res.ok && data) {
      const configured = Boolean(data.configured);
      setServerGeminiConfigured(configured);
      return {
        ok: Boolean(data.ok),
        configured,
        defaultModel:
          typeof data.defaultModel === 'string' && data.defaultModel
            ? data.defaultModel
            : cfg.model || DEFAULT_GEMINI_MODEL,
      };
    }
  } catch {
    // Ignore transient network error during background probe
  }
  const status = getHonestAiStatusDisplay();
  return {
    ok: status.connected,
    configured: status.connected,
    defaultModel: cfg.model || DEFAULT_GEMINI_MODEL,
  };
}

export function hasGeminiApiKey(): boolean {
  const status = getHonestAiStatusDisplay();
  return status.connected;
}

export interface CallGeminiParams {
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
  jsonMode?: boolean;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  configOverride?: Partial<HisabAiConfig>;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
}

export interface CallGeminiResponse {
  ok: boolean;
  text: string;
  modelUsed?: string;
  endpointUsed?: string;
  error?: string;
  httpStatus?: number;
}

function extractErrorMessage(
  errBody: unknown,
  status: number,
  statusText: string
): string {
  if (errBody && typeof errBody === 'object') {
    const obj = errBody as { error?: { message?: string } | string; message?: string };
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error.trim();
    }
    if (
      obj.error &&
      typeof obj.error === 'object' &&
      typeof obj.error.message === 'string' &&
      obj.error.message.trim()
    ) {
      return obj.error.message.trim();
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
  }
  return `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;
}

function resolveDirectGeminiModel(requestedModel?: string): string {
  const clean = String(requestedModel || '').trim().replace(/^models\//i, '');
  if (!clean || clean === 'gemini-4-hydrogen') {
    return DEFAULT_APK_GEMINI_MODEL;
  }
  return clean;
}

function buildOpenAiMessages(params: CallGeminiParams) {
  const messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content:
      | string
      | Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        >;
  }> = [];

  if (params.systemInstruction) {
    messages.push({ role: 'system', content: params.systemInstruction });
  }
  if (params.history && params.history.length > 0) {
    for (const h of params.history) {
      if (!h.text?.trim()) continue;
      messages.push({
        role: h.role === 'model' ? 'assistant' : 'user',
        content: h.text,
      });
    }
  }

  if (params.imageBase64) {
    const cleanBase64 = params.imageBase64.includes(',')
      ? params.imageBase64.split(',')[1]
      : params.imageBase64;
    const dataUrl = `data:${params.mimeType || 'image/jpeg'};base64,${cleanBase64}`;
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: params.prompt },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: params.prompt });
  }

  return messages;
}

async function callOpenAiCompatibleEndpoint(params: {
  provider: AiProviderId;
  baseUrl: string;
  model: string;
  apiKey: string;
  callParams: CallGeminiParams;
  signal: AbortSignal;
}): Promise<CallGeminiResponse> {
  const cleanBase = params.baseUrl.replace(/\/+$/, '');
  const endpointUrl =
    params.provider === 'gemini' && !cleanBase.endsWith('/openai')
      ? `${cleanBase}/openai/chat/completions`
      : cleanBase.endsWith('/chat/completions')
      ? cleanBase
      : `${cleanBase}/chat/completions`;

  if (!cleanBase) {
    return {
      ok: false,
      text: '',
      modelUsed: params.model,
      error: 'Base URL is required for OpenRouter / Custom provider.',
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey) {
    headers.Authorization = `Bearer ${params.apiKey}`;
  }
  if (params.provider === 'openrouter') {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://hisabkitab.app';
    headers['X-Title'] = 'Hisab Kitab';
  }

  const body: Record<string, unknown> = {
    model: params.model,
    messages: buildOpenAiMessages(params.callParams),
  };
  if (typeof params.callParams.temperature === 'number') {
    body.temperature = params.callParams.temperature;
  }
  if (typeof params.callParams.maxOutputTokens === 'number') {
    body.max_tokens = params.callParams.maxOutputTokens;
  }
  if (params.callParams.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: params.signal,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return {
      ok: false,
      text: '',
      modelUsed: params.model,
      endpointUsed: endpointUrl,
      httpStatus: res.status,
      error: extractErrorMessage(data, res.status, res.statusText),
    };
  }

  const content = data?.choices?.[0]?.message?.content;
  const text =
    typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
      ? content
          .map((p: { text?: string }) => p?.text || '')
          .join('')
          .trim()
      : '';

  if (!text) {
    return {
      ok: false,
      text: '',
      modelUsed: params.model,
      endpointUsed: endpointUrl,
      httpStatus: res.status,
      error: `Empty response returned by ${params.model}.`,
    };
  }

  return {
    ok: true,
    text,
    modelUsed: params.model,
    endpointUsed: endpointUrl,
    httpStatus: res.status,
  };
}

async function callDirectGeminiRestEndpoint(params: {
  baseUrl: string;
  model: string;
  apiKey: string;
  callParams: CallGeminiParams;
  signal: AbortSignal;
}): Promise<CallGeminiResponse> {
  const cleanBase = (params.baseUrl || PROVIDER_PRESETS.gemini.baseUrl).replace(
    /\/+$/,
    ''
  );
  const endpointUrl = `${cleanBase}/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const contents: Array<{
    role: 'user' | 'model';
    parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    >;
  }> = [];

  if (params.callParams.history && params.callParams.history.length > 0) {
    for (const h of params.callParams.history) {
      if (!h.text?.trim()) continue;
      contents.push({
        role: h.role === 'model' ? 'model' : 'user',
        parts: [{ text: h.text }],
      });
    }
  }

  const userParts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: params.callParams.prompt }];
  if (params.callParams.imageBase64) {
    const cleanBase64 = params.callParams.imageBase64.includes(',')
      ? params.callParams.imageBase64.split(',')[1]
      : params.callParams.imageBase64;
    userParts.push({
      inlineData: {
        mimeType: params.callParams.mimeType || 'image/jpeg',
        data: cleanBase64,
      },
    });
  }
  contents.push({ role: 'user', parts: userParts });

  const generationConfig: Record<string, unknown> = {};
  if (typeof params.callParams.temperature === 'number') {
    generationConfig.temperature = params.callParams.temperature;
  }
  if (typeof params.callParams.maxOutputTokens === 'number') {
    generationConfig.maxOutputTokens = params.callParams.maxOutputTokens;
  }
  if (params.callParams.jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  const body: Record<string, unknown> = { contents };
  if (params.callParams.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: params.callParams.systemInstruction }],
    };
  }
  if (Object.keys(generationConfig).length > 0) {
    body.generationConfig = generationConfig;
  }

  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: params.signal,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return {
      ok: false,
      text: '',
      modelUsed: params.model,
      endpointUsed: endpointUrl,
      httpStatus: res.status,
      error: extractErrorMessage(data, res.status, res.statusText),
    };
  }

  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .map((p: { text?: string }) => p?.text || '')
        .join('')
        .trim()
    : '';

  if (!text) {
    return {
      ok: false,
      text: '',
      modelUsed: params.model,
      endpointUsed: endpointUrl,
      httpStatus: res.status,
      error: `Empty response returned by ${params.model}.`,
    };
  }

  return {
    ok: true,
    text,
    modelUsed: params.model,
    endpointUsed: endpointUrl,
    httpStatus: res.status,
  };
}

async function callDirectGeminiFallback(params: {
  baseUrl: string;
  model: string;
  apiKey: string;
  callParams: CallGeminiParams;
  signal: AbortSignal;
}): Promise<CallGeminiResponse> {
  if (!params.apiKey) {
    return {
      ok: false,
      text: '',
      modelUsed: params.model,
      error:
        'Direct Gemini fallback requires an API key in native runtime config, or configure a server / custom endpoint.',
    };
  }

  // Try standard Google Gemini REST :generateContent?key=... FIRST
  const restRes = await callDirectGeminiRestEndpoint({
    baseUrl: params.baseUrl,
    model: params.model,
    apiKey: params.apiKey,
    callParams: params.callParams,
    signal: params.signal,
  });
  if (restRes.ok || params.signal.aborted) {
    return restRes;
  }

  // Preserve real Gemini auth/validation errors (400/401/403) without masking them
  if (
    restRes.httpStatus &&
    restRes.httpStatus >= 400 &&
    restRes.httpStatus < 500 &&
    restRes.httpStatus !== 404
  ) {
    return restRes;
  }

  const openAiRes = await callOpenAiCompatibleEndpoint({
    provider: 'gemini',
    baseUrl: params.baseUrl,
    model: params.model,
    apiKey: params.apiKey,
    callParams: params.callParams,
    signal: params.signal,
  });
  return openAiRes.ok ? openAiRes : restRes.error ? restRes : openAiRes;
}

/**
 * Unified Hybrid AI Router (`routeDirectAiRequest`):
 * 1. If provider is `'openrouter'` or `'custom'`: calls `${baseUrl}/chat/completions` directly.
 * 2. If Web Preview (`!isNativeAndroidApp()`) and `provider === 'gemini'`:
 *    routes through AI Studio backend `POST /api/gemini/generate` FIRST.
 * 3. If Capacitor Native APK (`isNativeAndroidApp()`) OR server returns 404/network error:
 *    routes directly to Google Gemini using `gemini-3.5-flash-lite` fallback.
 */
export async function routeDirectAiRequest(
  params: CallGeminiParams
): Promise<CallGeminiResponse> {
  const {
    prompt,
    imageBase64,
    mimeType = 'image/jpeg',
    jsonMode = false,
    systemInstruction,
    temperature,
    maxOutputTokens,
    timeoutMs = 25000,
    signal: externalSignal,
    configOverride,
    history,
  } = params;

  if (externalSignal?.aborted) {
    return {
      ok: false,
      text: '',
      error: 'Request cancelled by user.',
    };
  }

  const stored = getHisabAiConfig();
  const provider: AiProviderId =
    configOverride?.provider === 'openrouter' ||
    configOverride?.provider === 'custom' ||
    configOverride?.provider === 'gemini'
      ? configOverride.provider
      : stored.provider;
  const baseUrl = normalizeBaseUrl(
    provider,
    configOverride?.baseUrl !== undefined ? configOverride.baseUrl : stored.baseUrl
  );
  const model = normalizeAiModel(
    provider,
    configOverride?.model !== undefined ? configOverride.model : stored.model
  );
  const clientKey = resolveDirectClientApiKey(configOverride);

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const saveOutcome = (res: CallGeminiResponse, routeMode: 'server' | 'direct') => {
    if (res.ok) {
      if (routeMode === 'server') setServerGeminiConfigured(true);
      saveHisabAiStatus({
        status: 'active',
        provider,
        model: res.modelUsed || model,
        checkedAt: Date.now(),
        routeMode,
      });
    } else if (!externalSignal?.aborted) {
      saveHisabAiStatus({
        status: 'error',
        provider,
        model: res.modelUsed || model,
        errorMessage: res.error || 'Request failed.',
        checkedAt: Date.now(),
        routeMode,
      });
    }
    return res;
  };

  try {
    // Route 1: OpenRouter or Custom -> always call direct /chat/completions
    if (provider === 'openrouter' || provider === 'custom') {
      const directRes = await callOpenAiCompatibleEndpoint({
        provider,
        baseUrl,
        model,
        apiKey: clientKey,
        callParams: params,
        signal: controller.signal,
      });
      return saveOutcome(directRes, 'direct');
    }

    // Route 2: Standalone Android APK OR user-entered custom Gemini key -> call direct Google Gemini REST immediately
    const directGeminiModel = resolveDirectGeminiModel(
      configOverride?.model !== undefined ? configOverride.model : stored.model
    );
    const explicitUserKey = sanitizeApiKey(
      configOverride?.apiKey !== undefined ? configOverride.apiKey : stored.apiKey
    );
    if (isNativeAndroidApp() || Boolean(explicitUserKey)) {
      const nativeRes = await callDirectGeminiFallback({
        baseUrl,
        model: directGeminiModel,
        apiKey: clientKey,
        callParams: params,
        signal: controller.signal,
      });
      return saveOutcome(nativeRes, 'direct');
    }

    // Route 3: Web Preview (`provider === 'gemini'` with no custom key entered) -> AI Studio server route FIRST
    const cleanBase64 = imageBase64
      ? imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64
      : undefined;

    let serverNotAvailable = false;
    try {
      const res = await fetch('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          ...(cleanBase64 ? { imageBase64: cleanBase64, mimeType } : {}),
          model,
          ...(systemInstruction ? { systemInstruction } : {}),
          jsonMode: Boolean(jsonMode),
          ...(typeof temperature === 'number' ? { temperature } : {}),
          ...(typeof maxOutputTokens === 'number' ? { maxOutputTokens } : {}),
          ...(history && history.length > 0 ? { history } : {}),
        }),
        signal: controller.signal,
      });

      if (res.status === 404 || res.status === 405) {
        serverNotAvailable = true;
      } else {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          const errMsg = extractErrorMessage(data, res.status, res.statusText);
          if (errMsg.includes('GEMINI_API_KEY')) {
            setServerGeminiConfigured(false);
          }
          return saveOutcome(
            {
              ok: false,
              text: '',
              modelUsed: model,
              endpointUsed: '/api/gemini/generate',
              httpStatus: res.status,
              error: errMsg,
            },
            'server'
          );
        }

        const text = typeof data.text === 'string' ? data.text.trim() : '';
        const modelUsed =
          typeof data.modelUsed === 'string' && data.modelUsed
            ? data.modelUsed
            : model;

        if (!text) {
          return saveOutcome(
            {
              ok: false,
              text: '',
              modelUsed,
              endpointUsed: '/api/gemini/generate',
              httpStatus: res.status,
              error: `Empty response returned by ${modelUsed}.`,
            },
            'server'
          );
        }

        return saveOutcome(
          {
            ok: true,
            text,
            modelUsed,
            endpointUsed: '/api/gemini/generate',
            httpStatus: res.status,
          },
          'server'
        );
      }
    } catch (fetchErr: unknown) {
      if (controller.signal.aborted || timedOut || externalSignal?.aborted) {
        throw fetchErr;
      }
      // Network failure reaching /api/gemini/generate -> fall back to direct client if available
      serverNotAvailable = true;
    }

    if (serverNotAvailable) {
      const fallbackRes = await callDirectGeminiFallback({
        baseUrl,
        model: directGeminiModel,
        apiKey: clientKey,
        callParams: params,
        signal: controller.signal,
      });
      return saveOutcome(fallbackRes, 'direct');
    }

    return saveOutcome(
      {
        ok: false,
        text: '',
        modelUsed: model,
        endpointUsed: '/api/gemini/generate',
        error:
          'Server /api/gemini/generate is unreachable and no direct client API key is configured.',
      },
      'server'
    );
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = isAbort
      ? timedOut
        ? `HTTP 408 Timeout (${Math.round(timeoutMs / 1000)}s)`
        : 'Request cancelled by user.'
      : err instanceof Error && err.message
      ? err.message
      : 'Network connection failed.';

    if (!isAbort || timedOut) {
      saveHisabAiStatus({
        status: 'error',
        provider,
        model,
        errorMessage: msg,
        checkedAt: Date.now(),
      });
    }

    return {
      ok: false,
      text: '',
      modelUsed: model,
      httpStatus: timedOut ? 408 : undefined,
      error: msg,
    };
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function callGeminiVisionAndChat(
  params: CallGeminiParams
): Promise<CallGeminiResponse> {
  return routeDirectAiRequest(params);
}

export async function streamGeminiChat(
  params: CallGeminiParams & {
    onPartialText?: (accumulatedText: string) => void;
  }
): Promise<CallGeminiResponse> {
  const res = await routeDirectAiRequest(params);
  if (res.ok && res.text && params.onPartialText) {
    params.onPartialText(res.text);
  }
  return res;
}

export interface StreamFastBotParams {
  systemPrompt: string;
  contextText: string;
  userMessage: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  onChunk?: (visibleText: string, rawText: string) => void;
  timeoutMs?: number;
  signal?: AbortSignal;
  configOverride?: Partial<HisabAiConfig>;
}

/**
 * Layer 2 Ultra-Fast Hybrid SSE Streaming (`streamFastHisabAi`):
 * 1. `'openrouter'` or `'custom'`: direct OpenAI SSE `/chat/completions`.
 * 2. Web Preview (`provider === 'gemini'`, not native): `POST /api/gemini/stream` FIRST.
 * 3. Capacitor Native APK or server 404/network fallback:
 *    direct Gemini SSE `:streamGenerateContent?alt=sse` (`gemini-3.5-flash-lite`).
 */
export async function streamFastHisabAi({
  systemPrompt,
  contextText,
  userMessage,
  history = [],
  onChunk,
  timeoutMs = 20000,
  signal: externalSignal,
  configOverride,
}: StreamFastBotParams): Promise<CallGeminiResponse> {
  if (externalSignal?.aborted) {
    return { ok: false, text: '', error: 'Request cancelled by user.' };
  }

  const stored = getHisabAiConfig();
  const provider: AiProviderId =
    configOverride?.provider === 'openrouter' ||
    configOverride?.provider === 'custom' ||
    configOverride?.provider === 'gemini'
      ? configOverride.provider
      : stored.provider;
  const baseUrl = normalizeBaseUrl(
    provider,
    configOverride?.baseUrl !== undefined ? configOverride.baseUrl : stored.baseUrl
  );
  const model = normalizeAiModel(
    provider,
    configOverride?.model !== undefined ? configOverride.model : stored.model
  );
  const clientKey = resolveDirectClientApiKey(configOverride);

  const trimmedHistory = history.slice(-4);
  const fullUserPrompt = `LIVE KHATA:\n${contextText}\n\nUSER: ${userMessage}`;

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let accumulatedRaw = '';
  let lastModelUsed = model;

  const fallbackNonStreaming = async (): Promise<CallGeminiResponse> => {
    const res = await routeDirectAiRequest({
      prompt: fullUserPrompt,
      history: trimmedHistory,
      systemInstruction: systemPrompt,
      temperature: 0.2,
      maxOutputTokens: 180,
      timeoutMs,
      signal: externalSignal,
      configOverride: { provider, baseUrl, model, ...(clientKey ? { apiKey: clientKey } : {}) },
    });
    if (res.ok && res.text && onChunk) {
      onChunk(stripCmdTagForDisplay(res.text), res.text);
    }
    return res;
  };

  const streamDirectGeminiSse = async (): Promise<CallGeminiResponse> => {
    const directModel = resolveDirectGeminiModel(model);
    lastModelUsed = directModel;
    if (!clientKey) {
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    const endpointUrl = `${baseUrl}/models/${encodeURIComponent(
      directModel
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(clientKey)}`;

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const h of trimmedHistory) {
      if (!h.text?.trim()) continue;
      contents.push({
        role: h.role === 'model' ? 'model' : 'user',
        parts: [{ text: h.text }],
      });
    }
    contents.push({ role: 'user', parts: [{ text: fullUserPrompt }] });

    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 180,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok || !res.body || typeof res.body.getReader !== 'function') {
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let lineBuffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuffer += decoder.decode(value, { stream: true });

      let newlineIdx: number;
      while ((newlineIdx = lineBuffer.indexOf('\n')) !== -1) {
        const line = lineBuffer.slice(0, newlineIdx).trim();
        lineBuffer = lineBuffer.slice(newlineIdx + 1);
        if (!line || line.startsWith(':') || !line.startsWith('data:')) continue;
        const payloadStr = line.slice(5).trim();
        if (!payloadStr || payloadStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payloadStr) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const parts = parsed?.candidates?.[0]?.content?.parts;
          const deltaText = Array.isArray(parts)
            ? parts.map((p) => p?.text || '').join('')
            : '';
          if (deltaText) {
            accumulatedRaw += deltaText;
            if (onChunk) {
              onChunk(stripCmdTagForDisplay(accumulatedRaw), accumulatedRaw);
            }
          }
        } catch {
          // ignore partial SSE JSON
        }
      }
    }

    if (!accumulatedRaw.trim()) {
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    saveHisabAiStatus({
      status: 'active',
      provider: 'gemini',
      model: directModel,
      checkedAt: Date.now(),
      routeMode: 'direct',
    });

    return {
      ok: true,
      text: accumulatedRaw.trim(),
      modelUsed: directModel,
      endpointUsed: endpointUrl,
      httpStatus: res.status,
    };
  };

  try {
    // Route 1: OpenRouter or Custom -> non-streaming or OpenAI-compat direct route
    if (provider === 'openrouter' || provider === 'custom') {
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    // Route 2: Standalone Android APK OR user-entered custom Gemini key -> direct Gemini SSE immediately
    const explicitUserKey = sanitizeApiKey(
      configOverride?.apiKey !== undefined ? configOverride.apiKey : stored.apiKey
    );
    if (isNativeAndroidApp() || Boolean(explicitUserKey)) {
      return await streamDirectGeminiSse();
    }

    // Route 3: Web Preview (`provider === 'gemini'` with no custom key entered) -> Server `/api/gemini/stream` FIRST
    let res: Response | null = null;
    let serverUnreachable = false;
    try {
      res = await fetch('/api/gemini/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: fullUserPrompt,
          history: trimmedHistory,
          systemInstruction: systemPrompt,
          model,
          temperature: 0.2,
          maxOutputTokens: 180,
        }),
        signal: controller.signal,
      });
    } catch (fetchErr: unknown) {
      if (controller.signal.aborted || timedOut || externalSignal?.aborted) {
        throw fetchErr;
      }
      serverUnreachable = true;
    }

    if (serverUnreachable || (res && (res.status === 404 || res.status === 405))) {
      if (clientKey) {
        return await streamDirectGeminiSse();
      }
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    if (!res || !res.ok) {
      const errData = res ? await res.json().catch(() => null) : null;
      const errMsg = extractErrorMessage(
        errData,
        res?.status || 500,
        res?.statusText || 'Error'
      );
      if (errMsg.includes('GEMINI_API_KEY')) {
        setServerGeminiConfigured(false);
      }
      saveHisabAiStatus({
        status: 'error',
        provider: 'gemini',
        model,
        errorMessage: errMsg,
        checkedAt: Date.now(),
        routeMode: 'server',
      });
      return {
        ok: false,
        text: '',
        modelUsed: model,
        endpointUsed: '/api/gemini/stream',
        httpStatus: res?.status,
        error: errMsg,
      };
    }

    if (!res.body || typeof res.body.getReader !== 'function') {
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let lineBuffer = '';
    let streamError = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuffer += decoder.decode(value, { stream: true });

      let newlineIdx: number;
      while ((newlineIdx = lineBuffer.indexOf('\n')) !== -1) {
        const line = lineBuffer.slice(0, newlineIdx).trim();
        lineBuffer = lineBuffer.slice(newlineIdx + 1);

        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;

        const payloadStr = line.slice(5).trim();
        if (!payloadStr || payloadStr === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payloadStr) as {
            text?: string;
            modelUsed?: string;
            error?: string;
          };
          if (parsed.error) {
            streamError = parsed.error;
          }
          if (parsed.modelUsed) {
            lastModelUsed = parsed.modelUsed;
          }
          if (parsed.text) {
            accumulatedRaw += parsed.text;
            if (onChunk) {
              onChunk(stripCmdTagForDisplay(accumulatedRaw), accumulatedRaw);
            }
          }
        } catch {
          // ignore partial JSON SSE frames
        }
      }
    }

    if (!accumulatedRaw.trim()) {
      if (streamError) {
        saveHisabAiStatus({
          status: 'error',
          provider: 'gemini',
          model: lastModelUsed,
          errorMessage: streamError,
          checkedAt: Date.now(),
          routeMode: 'server',
        });
        return {
          ok: false,
          text: '',
          modelUsed: lastModelUsed,
          endpointUsed: '/api/gemini/stream',
          error: streamError,
        };
      }
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }

    setServerGeminiConfigured(true);
    saveHisabAiStatus({
      status: 'active',
      provider: 'gemini',
      model: lastModelUsed,
      checkedAt: Date.now(),
      routeMode: 'server',
    });

    return {
      ok: true,
      text: accumulatedRaw.trim(),
      modelUsed: lastModelUsed,
      endpointUsed: '/api/gemini/stream',
      httpStatus: res.status,
    };
  } catch (err: unknown) {
    if (accumulatedRaw.trim()) {
      saveHisabAiStatus({
        status: 'active',
        provider,
        model: lastModelUsed,
        checkedAt: Date.now(),
      });
      return {
        ok: true,
        text: accumulatedRaw.trim(),
        modelUsed: lastModelUsed,
        endpointUsed: '/api/gemini/stream',
      };
    }
    if (!timedOut && !externalSignal?.aborted) {
      clearTimeout(timeoutId);
      return await fallbackNonStreaming();
    }
    const msg = timedOut
      ? `HTTP 408 Timeout (${Math.round(timeoutMs / 1000)}s)`
      : externalSignal?.aborted
      ? 'Request cancelled by user.'
      : err instanceof Error
      ? err.message
      : 'Streaming failed.';
    saveHisabAiStatus({
      status: 'error',
      provider,
      model: lastModelUsed,
      errorMessage: msg,
      checkedAt: Date.now(),
    });
    return {
      ok: false,
      text: '',
      modelUsed: lastModelUsed,
      endpointUsed: '/api/gemini/stream',
      httpStatus: timedOut ? 408 : undefined,
      error: msg,
    };
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export const callGeminiFast = callGeminiVisionAndChat;
export const callGeminiAI = callGeminiVisionAndChat;

export async function testDirectAiConnection(
  configToTest?: Partial<HisabAiConfig>,
  _lang: Language = 'hi'
): Promise<{
  ok: boolean;
  modelUsed?: string;
  message: string;
}> {
  const targetConfig = configToTest
    ? saveHisabAiConfig(configToTest)
    : getHisabAiConfig();

  const res = await routeDirectAiRequest({
    prompt: 'Reply with only the single word: OK',
    timeoutMs: 18000,
    configOverride: targetConfig,
  });

  const usedModel = res.modelUsed || targetConfig.model || DEFAULT_GEMINI_MODEL;
  const label =
    targetConfig.provider === 'openrouter'
      ? 'OpenRouter'
      : targetConfig.provider === 'custom'
      ? 'Custom AI'
      : res.endpointUsed?.startsWith('/api/')
      ? 'Server Gemini'
      : 'Google Gemini';

  if (res.ok) {
    return {
      ok: true,
      modelUsed: usedModel,
      message: `✅ Active (${label} · ${usedModel})`,
    };
  }

  return {
    ok: false,
    modelUsed: usedModel,
    message: `Not Connected — ${res.error || 'Request failed'}`,
  };
}

export async function testGeminiApiKey(
  lang: Language = 'hi',
  modelOverride?: string
): Promise<{
  ok: boolean;
  modelUsed?: string;
  message: string;
}> {
  const current = getHisabAiConfig();
  if (modelOverride && modelOverride.trim()) {
    saveHisabAiConfig({
      provider: current.provider,
      baseUrl: current.baseUrl,
      model: normalizeAiModel(current.provider, modelOverride),
    });
  }
  return testDirectAiConnection(getHisabAiConfig(), lang);
}

export interface GeminiScannedBillResult {
  shopName: string;
  dateStr: string;
  paymentMode: 'CASH' | 'UPI';
  categoryName: string;
  items: ItemizedLineItem[];
  totalAmount: number;
}

export interface ScanBillOutcome {
  data: GeminiScannedBillResult | null;
  error?: string;
  modelUsed?: string;
}

function normalizeUnit(rawUnit: unknown): ItemUnit {
  const u = String(rawUnit || '')
    .trim()
    .toLowerCase();
  if (
    u === 'kg' ||
    u === 'kilo' ||
    u === 'kilogram' ||
    u === 'किलो' ||
    u === 'किग्रा' ||
    u === 'कि.ग्रा.'
  ) {
    return 'kg';
  }
  if (
    u === 'gm' ||
    u === 'g' ||
    u === 'gram' ||
    u === 'grams' ||
    u === 'ग्राम'
  ) {
    return 'gm';
  }
  if (u === 'ml' || u === 'milliliter' || u === 'millilitre' || u === 'मिली') {
    return 'ml';
  }
  if (
    u === 'ltr' ||
    u === 'l' ||
    u === 'liter' ||
    u === 'litre' ||
    u === 'लीटर'
  ) {
    return 'ltr';
  }
  if (
    u === 'bag' ||
    u === 'bori' ||
    u === 'katta' ||
    u === 'बोरी' ||
    u === 'कट्टा' ||
    u === 'box' ||
    u === 'पेटी'
  ) {
    return 'bag';
  }
  return 'pcs';
}

function parseNumericField(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return fallback;

  let str = normalizeIndicNumerals(val).trim();
  str = str
    .replace(/(\d+)\s*½/g, '$1.5')
    .replace(/(\d+)\s+1\/2/g, '$1.5')
    .replace(/(\d+)\s+2\/2/g, '$1.5')
    .replace(/½/g, '0.5')
    .replace(/¼/g, '0.25')
    .replace(/¾/g, '0.75')
    .replace(/[₹,\s]/g, '');

  const num = parseFloat(str);
  return Number.isFinite(num) ? num : fallback;
}

function cleanJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function extractStreamingReplyPreview(rawPartial: string): string {
  const match = rawPartial.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)/);
  if (!match || !match[1]) return '';
  return match[1]
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

/**
 * Hybrid Vision Bill Scanner:
 */
export async function scanBillWithGeminiRace(
  base64Image: string,
  mimeType = 'image/jpeg',
  _lang: Language = 'hi',
  signal?: AbortSignal
): Promise<ScanBillOutcome> {
  const prompt = `Read this Indian bill/receipt image and return ONLY raw JSON (no markdown):
{"shopName":"","items":[{"itemName":"string","quantity":1,"unit":"kg|gm|ltr|ml|pcs|bag","rate":0,"amount":0}]}
Rules:
1. Read ONLY actual visible text/digits. Left-column boxed/bracketed numbers before "|" are the Total Price ("amount" in ₹) for that line.
2. Inspect handwritten digits carefully: distinguish "90" (top closed loop on 9) vs "10" (straight line 1), and "400" (crossed/open 4) vs "500" in both English & Devanagari (०-९).
3. Parse "2 ½ kg", "2 1/2 kg", or "2 2/2 kg" as quantity: 2.5, unit: "kg". Parse "500g" or "500 gm" as quantity: 500, unit: "gm". If no quantity is written, set quantity: 1, unit: "pcs".
4. Keep Hindi item names in Devanagari. Leave "shopName": "" if no shop header is written.`;

  const res = await routeDirectAiRequest({
    prompt,
    imageBase64: base64Image,
    mimeType,
    jsonMode: true,
    timeoutMs: 25000,
    signal,
  });

  if (!res.ok || !res.text) {
    return {
      data: null,
      error: res.error || 'Bill scan request failed.',
    };
  }

  try {
    const cleaned = cleanJsonString(res.text);
    const parsed = JSON.parse(cleaned);
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

    const items: ItemizedLineItem[] = rawItems
      .map((it: Record<string, unknown>, idx: number) => {
        const rawName = String(it.itemName || it.name || '').trim();
        const unit = normalizeUnit(it.unit);
        const rawQty = parseNumericField(it.quantity, 1);
        const qty = rawQty > 0 ? rawQty : 1;
        const rawAmt = parseNumericField(it.amount ?? it.price ?? it.total, 0);
        const rawRate = parseNumericField(it.rate, 0);

        let amount = Math.round(rawAmt);
        let rate = rawRate;

        if (amount > 0) {
          rate = calculateRateFromPrice(amount, qty, unit);
        } else if (rate > 0) {
          amount = calculatePriceFromRate(rate, qty, unit);
        }

        return {
          id: `gemini-item-${Date.now()}-${idx}`,
          itemName: rawName,
          quantity: qty,
          unit,
          rate: Number.isFinite(rate) && rate >= 0 ? rate : 0,
          amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
        };
      })
      .filter((it: ItemizedLineItem) => it.itemName.length > 0 || it.amount > 0);

    if (items.length === 0) {
      return {
        data: null,
        error: `Model (${
          res.modelUsed || DEFAULT_GEMINI_MODEL
        }) returned 0 items for this image. Please retake a clearer photo or enter items below.`,
      };
    }

    const computedSum = items.reduce((s, i) => s + i.amount, 0);
    const todayIso = new Date().toISOString().split('T')[0];
    const dateStr =
      typeof parsed.dateStr === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.dateStr)
        ? parsed.dateStr
        : todayIso;

    const rawShop =
      typeof parsed.shopName === 'string' ? parsed.shopName.trim() : '';
    const isHallucinatedPlaceholder =
      /^(unknown|null|n\/a|none|shop name|kirana store|sharma kirana store)$/i.test(
        rawShop
      );

    return {
      modelUsed: res.modelUsed || DEFAULT_GEMINI_MODEL,
      data: {
        shopName: isHallucinatedPlaceholder ? '' : rawShop,
        dateStr,
        paymentMode: parsed.paymentMode === 'UPI' ? 'UPI' : 'CASH',
        categoryName:
          typeof parsed.categoryName === 'string' && parsed.categoryName.trim()
            ? parsed.categoryName.trim()
            : 'Groceries & Vegetables',
        items,
        totalAmount: computedSum,
      },
    };
  } catch (err: unknown) {
    return {
      data: null,
      error: `JSON Parse Error (${
        err instanceof Error ? err.message : 'invalid JSON'
      })`,
    };
  }
}

export const scanBillImageWithGemini = scanBillWithGeminiRace;

export interface GeminiChatAction {
  type: 'NONE' | 'ADD_TRANSACTION';
  txType?: 'EXPENSE' | 'INCOME' | 'UDHAAR_GIVEN' | 'UDHAAR_TAKEN';
  amount?: number;
  itemName?: string;
  quantity?: number;
  unit?: ItemUnit;
  rate?: number;
  shopName?: string;
  vendor?: string;
  paymentMode?: 'CASH' | 'UPI';
}

export interface GeminiAssistantResponse {
  reply: string;
  action?: GeminiChatAction;
}

export async function askGeminiHisabAssistant(
  userQuery: string,
  spaceContextSummary: string,
  lang: Language = 'hi',
  onPartialReply?: (partialReply: string) => void
): Promise<GeminiAssistantResponse | null> {
  const prompt = `You are "Hisab Kitab Smart AI Assistant" for an Indian household & shop ledger app.
Respond in ${
    lang === 'hi'
      ? 'clean, natural Devanagari Hindi only (write loanwords in Devanagari like रिकॉर्ड, बैलेंस, कैश, स्कैन, एंट्री; never mix Roman Hinglish inside Hindi replies) with ₹ formatting'
      : 'helpful Indian English with ₹ formatting'
  }. Keep sentences short and conversational for natural speech.

LIVE USER KHATA DATA:
${spaceContextSummary}

USER MESSAGE:
"${userQuery}"

Return ONLY raw JSON (no markdown):
{
  "reply": "Direct, accurate, friendly answer based on the live khata data above (max 3 short sentences).",
  "action": {
    "type": "NONE" | "ADD_TRANSACTION",
    "txType": "EXPENSE" | "INCOME" | "UDHAAR_GIVEN" | "UDHAAR_TAKEN",
    "amount": number,
    "itemName": "string",
    "quantity": number,
    "unit": "kg" | "gm" | "ltr" | "ml" | "pcs" | "bag",
    "rate": number,
    "shopName": "string",
    "vendor": "string",
    "paymentMode": "CASH" | "UPI"
  }
}
Only set action.type = "ADD_TRANSACTION" if the user is explicitly commanding to record/add/write a new entry with a positive amount. If the user is asking a question, set action.type = "NONE".`;

  const res = await routeDirectAiRequest({
    prompt,
    jsonMode: true,
    timeoutMs: 20000,
  });

  if (res.ok && res.text && onPartialReply) {
    const preview = extractStreamingReplyPreview(res.text);
    if (preview) onPartialReply(preview);
  }

  if (!res.ok || !res.text) return null;

  try {
    const parsed = JSON.parse(cleanJsonString(res.text));
    if (!parsed || typeof parsed.reply !== 'string') return null;

    const actionRaw = parsed.action;
    let action: GeminiChatAction | undefined;
    if (
      actionRaw &&
      actionRaw.type === 'ADD_TRANSACTION' &&
      Number(actionRaw.amount) > 0
    ) {
      action = {
        type: 'ADD_TRANSACTION',
        txType:
          actionRaw.txType === 'INCOME' ||
          actionRaw.txType === 'UDHAAR_GIVEN' ||
          actionRaw.txType === 'UDHAAR_TAKEN'
            ? actionRaw.txType
            : 'EXPENSE',
        amount: Math.round(Number(actionRaw.amount)),
        itemName: String(actionRaw.itemName || actionRaw.vendor || '').trim(),
        quantity:
          Number(actionRaw.quantity) > 0 ? Number(actionRaw.quantity) : 1,
        unit: normalizeUnit(actionRaw.unit),
        rate: Number(actionRaw.rate) > 0 ? Number(actionRaw.rate) : undefined,
        shopName: String(actionRaw.shopName || '').trim() || undefined,
        vendor: String(actionRaw.vendor || actionRaw.itemName || '').trim(),
        paymentMode: actionRaw.paymentMode === 'UPI' ? 'UPI' : 'CASH',
      };
    }

    return {
      reply: parsed.reply,
      action,
    };
  } catch {
    return {
      reply: res.text.trim(),
      action: { type: 'NONE' },
    };
  }
}

/**
 * Server-Backed Gemini Live API WebSocket Bridge (`ws(s)://<host>/api/gemini/live`):
 */
export function connectGeminiLiveSession(options?: {
  mode?: 'transcribe' | 'audio';
  onReady?: (model?: string) => void;
  onTranscript?: (text: string, isInterim: boolean) => void;
  onOutputTranscript?: (text: string) => void;
  onAudioChunk?: (base64Pcm24k: string) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onError?: (err: string) => void;
}): {
  sendAudioPcm16k: (base64Pcm: string) => void;
  sendVideoJpeg: (base64Jpeg: string) => void;
  sendText: (text: string) => void;
  close: () => void;
} {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    options?.onError?.('WebSocket is unavailable in this environment.');
    return {
      sendAudioPcm16k: () => {},
      sendVideoJpeg: () => {},
      sendText: () => {},
      close: () => {},
    };
  }

  const mode = options?.mode === 'audio' ? 'audio' : 'transcribe';
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProto}//${window.location.host}/api/gemini/live?mode=${encodeURIComponent(mode)}`;
  const ws = new WebSocket(wsUrl);
  let closedByCaller = false;
  let sessionReady = false;
  const pendingFrames: string[] = [];

  const sendJson = (payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(payload);
    if (ws.readyState === WebSocket.OPEN && sessionReady) {
      ws.send(serialized);
    } else if (!closedByCaller && ws.readyState === WebSocket.CONNECTING) {
      pendingFrames.push(serialized);
    }
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(String(event.data || '{}')) as {
        ready?: boolean;
        model?: string;
        interimTranscript?: string;
        transcript?: string;
        outputTranscript?: string;
        audio?: string;
        text?: string;
        turnComplete?: boolean;
        interrupted?: boolean;
        error?: string;
      };

      if (msg.error) {
        options?.onError?.(msg.error);
        return;
      }
      if (msg.ready) {
        sessionReady = true;
        options?.onReady?.(msg.model);
        while (pendingFrames.length > 0 && ws.readyState === WebSocket.OPEN) {
          const next = pendingFrames.shift();
          if (next) ws.send(next);
        }
        return;
      }
      if (msg.interimTranscript) {
        options?.onTranscript?.(msg.interimTranscript, true);
      }
      if (msg.transcript) {
        options?.onTranscript?.(msg.transcript, false);
      }
      if (msg.outputTranscript) {
        options?.onOutputTranscript?.(msg.outputTranscript);
      }
      if (msg.audio) {
        options?.onAudioChunk?.(msg.audio);
      }
      if (msg.turnComplete) {
        options?.onTurnComplete?.();
      }
      if (msg.interrupted) {
        options?.onInterrupted?.();
      }
    } catch {
      // ignore malformed frames
    }
  };

  ws.onerror = () => {
    if (!closedByCaller) {
      options?.onError?.('Live WebSocket connection error.');
    }
  };

  return {
    sendAudioPcm16k: (base64Pcm: string) =>
      sendJson({ audio: base64Pcm, mimeType: 'audio/pcm;rate=16000' }),
    sendVideoJpeg: (base64Jpeg: string) =>
      sendJson({ video: base64Jpeg, mimeType: 'image/jpeg' }),
    sendText: (text: string) => sendJson({ text }),
    close: () => {
      closedByCaller = true;
      try {
        if (
          ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING
        ) {
          ws.close();
        }
      } catch {
        // ignore close errors
      }
    },
  };
}
