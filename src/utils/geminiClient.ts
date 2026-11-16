/**
 * Smart Multi-Endpoint Gemini 3.8 Flash Vision & Chat Caller (`callGeminiVisionAndChat`)
 * - Primary Model: `gemini-3.8-flash`
 * - Smart Automatic Fallback Chain:
 *   1. Standard REST `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`
 *      (works natively inside the installed Capacitor Android APK without CORS or proxy issues).
 *   2. If `PROXY_GENERATION_DISABLED` occurs in web preview, falls back to
 *      `POST https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` (`model: "gemini-3.8-flash"`)
 *      and SSE streaming (`:streamGenerateContent?alt=sse`).
 *   3. If a model error occurs, queries `GET https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
 *      picks the first available `gemini-*-flash*` model supporting `generateContent`, and retries automatically.
 *   4. In web preview environments without a local `AIza...` key, also supports `/api/gemini/generate` & `/api/gemini/stream`.
 * - Reports exact diagnostic errors (`Key Detected: ... | Status: HTTP ... - ...`).
 */

import { ItemizedLineItem, ItemUnit, Language } from '../types';
import {
  calculatePriceFromRate,
  calculateRateFromPrice,
} from './localHisabAI';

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
export const GEMINI_KEY_STORAGE_KEY = 'hisab_gemini_api_key';

export type SupportedGeminiModel =
  | 'gemini-3.8-flash'
  | 'gemini-3.1-flash-lite'
  | 'gemini-2.5-flash'
  | 'gemini-2.0-flash';

export const GEMINI_MODEL_OPTIONS: SupportedGeminiModel[] = [
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

export const FALLBACK_MODELS: SupportedGeminiModel[] = [
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

export function getPreferredGeminiModel(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim();
      if (
        saved &&
        saved.length > 0 &&
        !['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro', 'gemini-2.5-flash'].includes(
          saved
        )
      ) {
        return saved;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'gemini-3.8-flash';
}

export function setPreferredGeminiModel(model: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const clean = model.trim() || 'gemini-3.8-flash';
      window.localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Saves the user's Gemini API key into localStorage so the installed APK or browser can use it immediately.
 */
export function setGeminiApiKey(rawKey: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const clean = rawKey.replace(/^["']|["']$/g, '').trim();
      if (clean) {
        window.localStorage.setItem(GEMINI_KEY_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function isValidNonPlaceholderKey(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .replace(/^["']+|["']+$/g, '')
    .trim();
  if (cleaned.length <= 10) return '';
  const lower = cleaned.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower.includes('your_api_key') ||
    lower.includes('your_gemini_api_key') ||
    lower.includes('placeholder') ||
    lower.includes('insert_your')
  ) {
    return '';
  }
  return cleaned;
}

/**
 * Resolves the user's Gemini API key (`AQ....` or `AIza...`) in exact priority order:
 * 1. localStorage.getItem('hisab_gemini_api_key')?.trim()
 * 2. import.meta.env.VITE_GEMINI_API_KEY?.trim()
 * 3. process.env.GEMINI_API_KEY?.trim()
 */
export function getGeminiApiKey(): string {
  // 1. Check localStorage first
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const localCandidates = [
        window.localStorage.getItem('hisab_gemini_api_key'),
        window.localStorage.getItem('gemini_api_key'),
        window.localStorage.getItem('GEMINI_API_KEY'),
      ];
      for (const candidate of localCandidates) {
        const valid = isValidNonPlaceholderKey(candidate);
        if (valid) return valid;
      }
    }
  } catch {
    // ignore storage errors
  }

  // 2. Check import.meta.env.VITE_GEMINI_API_KEY
  try {
    const viteKey = isValidNonPlaceholderKey(
      import.meta.env?.VITE_GEMINI_API_KEY
    );
    if (viteKey) return viteKey;
  } catch {
    // ignore env errors
  }

  // 3. Check process.env.GEMINI_API_KEY
  try {
    if (typeof process !== 'undefined' && process.env) {
      const procKey = isValidNonPlaceholderKey(process.env.GEMINI_API_KEY);
      if (procKey) return procKey;
    }
  } catch {
    // ignore process env errors
  }

  return '';
}

export function hasClientGeminiApiKey(): boolean {
  return getGeminiApiKey().length > 10;
}

export function hasGeminiApiKey(): boolean {
  return true;
}

export function getMaskedGeminiKeyPreview(): string {
  const key = getGeminiApiKey();
  if (key && key.length > 10) {
    return `${key.slice(0, 6)}...${key.slice(-4)}`;
  }
  return 'Missing (No API Key)';
}

export interface CallGeminiParams {
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
  jsonMode?: boolean;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface CallGeminiResponse {
  ok: boolean;
  text: string;
  modelUsed?: string;
  endpointUsed?: string;
  error?: string;
  httpStatus?: number;
}

function parseSseBuffer(rawBody: string): {
  text: string;
  modelUsed?: string;
  error?: string;
} {
  const lines = rawBody.split(/\r?\n/);
  let combinedText = '';
  let modelUsed: string | undefined;
  let lastError: string | undefined;

  for (const line of lines) {
    const cleanLine = line.trim();
    if (!cleanLine.startsWith('data:')) continue;
    const payload = cleanLine.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload);
      if (parsed?.error) {
        lastError =
          typeof parsed.error === 'string'
            ? parsed.error
            : parsed.error.message || JSON.stringify(parsed.error);
      }
      if (typeof parsed?.modelUsed === 'string') {
        modelUsed = parsed.modelUsed;
      }
      if (typeof parsed?.text === 'string') {
        combinedText += parsed.text;
      }
      const candidateParts = parsed?.candidates?.[0]?.content?.parts;
      if (Array.isArray(candidateParts)) {
        for (const p of candidateParts) {
          if (typeof p?.text === 'string') {
            combinedText += p.text;
          }
        }
      }
    } catch {
      // ignore partial chunk
    }
  }

  return {
    text: combinedText.trim(),
    modelUsed,
    error: lastError,
  };
}

/**
 * Queries `GET https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
 * passing `x-goog-api-key: ${apiKey}` as well, and picks the first available `gemini-*-flash*` model
 * that supports `generateContent`.
 */
async function discoverAvailableFlashModel(
  apiKey: string,
  signal?: AbortSignal
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
        },
        signal,
      }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const list: Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }> = Array.isArray(data?.models) ? data.models : [];

    const flashModels = list
      .filter((m) => {
        const name = String(m.name || '').toLowerCase();
        const methods = Array.isArray(m.supportedGenerationMethods)
          ? m.supportedGenerationMethods
          : [];
        return (
          name.includes('gemini-') &&
          name.includes('flash') &&
          !name.includes('8b') &&
          !name.includes('tts') &&
          !name.includes('image') &&
          methods.includes('generateContent')
        );
      })
      .map((m) => String(m.name || '').replace(/^models\//, ''));

    // Prioritize gemini-3.8-flash if listed, otherwise first available flash model
    if (flashModels.includes('gemini-3.8-flash')) {
      return 'gemini-3.8-flash';
    }
    return flashModels[0] || null;
  } catch {
    return null;
  }
}

/**
 * Helper to call standard REST `:generateContent` for a given modelId.
 * Passes the key in both `?key=${encodeURIComponent(apiKey)}` AND `x-goog-api-key: ${apiKey}`
 * so keys starting with `AQ.` (containing dots) as well as `AIza` work cleanly.
 */
async function tryStandardGenerateContent(
  modelId: string,
  apiKey: string,
  prompt: string,
  cleanBase64: string | undefined,
  mimeType: string,
  temperature: number,
  signal: AbortSignal
): Promise<{
  ok: boolean;
  text: string;
  httpStatus: number;
  errorMsg?: string;
  isProxyDisabled?: boolean;
}> {
  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (cleanBase64) {
    parts.push({
      inlineData: {
        mimeType,
        data: cleanBase64,
      },
    });
  }

  const bodyPayload = {
    contents: [{ parts }],
    generationConfig: {
      temperature,
    },
  };

  const cleanModel = modelId.replace(/^models\//, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(bodyPayload),
    signal,
  });

  const data = await res.json().catch(() => null);
  const candidateText =
    data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || '')
      .join('') || '';

  if (res.ok && candidateText.trim()) {
    return {
      ok: true,
      text: candidateText.trim(),
      httpStatus: res.status,
    };
  }

  const errMsg =
    data?.error?.message ||
    (typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`);
  const isProxyDisabled =
    String(errMsg).includes('PROXY_GENERATION_DISABLED') ||
    String(errMsg).includes('generateContent is not supported');

  return {
    ok: false,
    text: '',
    httpStatus: res.status,
    errorMsg: `HTTP ${res.status} (${cleanModel}): ${errMsg}`,
    isProxyDisabled,
  };
}

/**
 * Helper to call Google's OpenAI-compatible endpoint `/v1beta/openai/chat/completions`
 */
async function tryOpenAiCompatibleEndpoint(
  modelId: string,
  apiKey: string,
  prompt: string,
  cleanBase64: string | undefined,
  mimeType: string,
  temperature: number,
  signal: AbortSignal
): Promise<{
  ok: boolean;
  text: string;
  httpStatus: number;
  errorMsg?: string;
}> {
  const cleanModel = modelId.replace(/^models\//, '');
  const userContent = cleanBase64
    ? [
        { type: 'text', text: prompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${mimeType};base64,${cleanBase64}`,
          },
        },
      ]
    : prompt;

  const oaRes = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: cleanModel,
        temperature,
        messages: [{ role: 'user', content: userContent }],
      }),
      signal,
    }
  );

  const oaData = await oaRes.json().catch(() => null);
  const oaText = oaData?.choices?.[0]?.message?.content;
  if (oaRes.ok && typeof oaText === 'string' && oaText.trim()) {
    return {
      ok: true,
      text: oaText.trim(),
      httpStatus: oaRes.status,
    };
  }

  const errMsg =
    oaData?.error?.message ||
    (typeof oaData?.error === 'string' ? oaData.error : `HTTP ${oaRes.status}`);

  return {
    ok: false,
    text: '',
    httpStatus: oaRes.status,
    errorMsg: `HTTP ${oaRes.status} (OpenAI ${cleanModel}): ${errMsg}`,
  };
}

/**
 * Multi-endpoint live caller (`callGeminiVisionAndChat`):
 * 1. Primary Model: `gemini-3.8-flash` via standard REST `:generateContent` (works natively in Android APK).
 * 2. Fallback 2: If `PROXY_GENERATION_DISABLED` or error, tries `/v1beta/openai/chat/completions` with `gemini-3.8-flash`.
 * 3. Fallback 3: Queries `GET /v1beta/models?key=${apiKey}`, picks the first available `gemini-*-flash*` model, and retries automatically.
 * 4. Fallback 4: Server proxy `/api/gemini/generate` (when running in web preview).
 */
export async function callGeminiVisionAndChat({
  prompt,
  imageBase64,
  mimeType = 'image/jpeg',
  jsonMode = false,
  temperature = 0.1,
  timeoutMs = 25000,
  signal: externalSignal,
}: CallGeminiParams): Promise<CallGeminiResponse> {
  if (externalSignal?.aborted) {
    return {
      ok: false,
      text: '',
      error: 'स्कैन रद्द किया गया (Scan cancelled by user).',
    };
  }

  const cleanBase64 = imageBase64
    ? imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64
    : undefined;

  const preferredModel = getPreferredGeminiModel();
  const userApiKey = getGeminiApiKey();
  const maskedKey = getMaskedGeminiKeyPreview();

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<CallGeminiResponse>((resolve) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      resolve({
        ok: false,
        text: '',
        httpStatus: 408,
        error: `Key Detected: ${maskedKey} | Status: HTTP 408 Timeout (${Math.round(
          timeoutMs / 1000
        )}s) - नेटवर्क धीमा है, कृपया "🔄 Retry Scan" दबाएं।`,
      });
    }, timeoutMs);
  });

  const executeLiveFlow = async (): Promise<CallGeminiResponse> => {
    const errors: string[] = [];

    // =========================================================================
    // PATH A: Direct Call with User's AIza... API Key (Primary in Android APK)
    // =========================================================================
    if (userApiKey) {
      const primaryModel = preferredModel || 'gemini-3.8-flash';

      // Step 1: Standard REST POST .../v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}
      try {
        const restRes = await tryStandardGenerateContent(
          primaryModel,
          userApiKey,
          prompt,
          cleanBase64,
          mimeType,
          temperature,
          controller.signal
        );
        if (restRes.ok) {
          return {
            ok: true,
            text: restRes.text,
            modelUsed: primaryModel,
            endpointUsed: 'generateContent',
            httpStatus: restRes.httpStatus,
          };
        }
        if (restRes.errorMsg) {
          errors.push(restRes.errorMsg);
        }
      } catch (e: unknown) {
        if (e instanceof Error && e.name !== 'AbortError') {
          errors.push(`REST (${primaryModel}): ${e.message}`);
        }
      }

      // Step 2: OpenAI-compatible POST .../v1beta/openai/chat/completions (bypasses PROXY_GENERATION_DISABLED)
      if (!controller.signal.aborted) {
        try {
          const oaRes = await tryOpenAiCompatibleEndpoint(
            primaryModel,
            userApiKey,
            prompt,
            cleanBase64,
            mimeType,
            temperature,
            controller.signal
          );
          if (oaRes.ok) {
            return {
              ok: true,
              text: oaRes.text,
              modelUsed: primaryModel,
              endpointUsed: 'openai-compat',
              httpStatus: oaRes.httpStatus,
            };
          }
          if (oaRes.errorMsg) {
            errors.push(oaRes.errorMsg);
          }
        } catch (e: unknown) {
          if (e instanceof Error && e.name !== 'AbortError') {
            errors.push(`OpenAI (${primaryModel}): ${e.message}`);
          }
        }
      }

      // Step 3: Auto-Discover available `gemini-*-flash*` model via GET /v1beta/models?key=${apiKey} and retry!
      if (!controller.signal.aborted) {
        const discoveredModel = await discoverAvailableFlashModel(
          userApiKey,
          controller.signal
        );
        const fallbackCandidates = Array.from(
          new Set(
            [
              discoveredModel,
              'gemini-3.8-flash',
              'gemini-3.1-flash-lite',
              'gemini-2.0-flash',
            ].filter((m): m is string => Boolean(m && m !== primaryModel))
          )
        );

        for (const fallbackModel of fallbackCandidates) {
          if (controller.signal.aborted) break;
          try {
            const retryRest = await tryStandardGenerateContent(
              fallbackModel,
              userApiKey,
              prompt,
              cleanBase64,
              mimeType,
              temperature,
              controller.signal
            );
            if (retryRest.ok) {
              setPreferredGeminiModel(fallbackModel);
              return {
                ok: true,
                text: retryRest.text,
                modelUsed: fallbackModel,
                endpointUsed: 'generateContent-autodiscovered',
                httpStatus: retryRest.httpStatus,
              };
            }
            if (retryRest.isProxyDisabled && !controller.signal.aborted) {
              const retryOa = await tryOpenAiCompatibleEndpoint(
                fallbackModel,
                userApiKey,
                prompt,
                cleanBase64,
                mimeType,
                temperature,
                controller.signal
              );
              if (retryOa.ok) {
                setPreferredGeminiModel(fallbackModel);
                return {
                  ok: true,
                  text: retryOa.text,
                  modelUsed: fallbackModel,
                  endpointUsed: 'openai-autodiscovered',
                  httpStatus: retryOa.httpStatus,
                };
              }
            }
            if (retryRest.errorMsg) {
              errors.push(retryRest.errorMsg);
            }
          } catch (e: unknown) {
            if (e instanceof Error && e.name !== 'AbortError') {
              errors.push(`AutoFallback (${fallbackModel}): ${e.message}`);
            }
          }
        }
      }
    }

    // =========================================================================
    // PATH B: Server Proxy (/api/gemini/generate -> /api/gemini/stream)
    // Used when running inside web preview or Cloud Run server
    // =========================================================================
    const isCapacitorFileOrigin =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'capacitor:' ||
        window.location.protocol === 'file:' ||
        window.location.hostname === 'localhost' && !window.location.port);

    if (!isCapacitorFileOrigin && !controller.signal.aborted) {
      const requestPayload = {
        prompt,
        imageBase64: cleanBase64,
        mimeType,
        model: preferredModel,
        jsonMode,
      };

      try {
        const genRes = await fetch('/api/gemini/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestPayload),
          signal: controller.signal,
        });

        const data = await genRes.json().catch(() => null);
        if (genRes.ok && data?.ok && typeof data.text === 'string' && data.text.trim()) {
          return {
            ok: true,
            text: data.text.trim(),
            modelUsed: data.modelUsed || preferredModel,
            endpointUsed: '/api/gemini/generate',
            httpStatus: genRes.status,
          };
        }

        if (data?.error) {
          errors.push(`Server HTTP ${genRes.status}: ${String(data.error)}`);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'AbortError') {
          errors.push(`Server: ${err.message}`);
        }
      }

      if (!controller.signal.aborted) {
        try {
          const streamRes = await fetch('/api/gemini/stream', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestPayload),
            signal: controller.signal,
          });

          const rawText = await streamRes.text().catch(() => '');
          if (streamRes.ok && rawText.includes('data:')) {
            const parsedSse = parseSseBuffer(rawText);
            if (parsedSse.text) {
              return {
                ok: true,
                text: parsedSse.text,
                modelUsed: parsedSse.modelUsed || preferredModel,
                endpointUsed: '/api/gemini/stream',
                httpStatus: streamRes.status,
              };
            }
            if (parsedSse.error) {
              errors.push(`Stream: ${parsedSse.error}`);
            }
          }
        } catch {
          // ignore stream fallback error
        }
      }
    }

    const detailedReason =
      errors.length > 0
        ? errors[0]
        : !userApiKey
        ? 'No Gemini API Key (AQ... or AIza...) found in APK or localStorage. Please paste your API key below.'
        : 'Network request failed.';

    return {
      ok: false,
      text: '',
      error: `Key Detected: ${maskedKey} | Status: ${detailedReason}`,
    };
  };

  try {
    return await Promise.race([executeLiveFlow(), timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
    controller.abort();
  }
}

export const callGeminiFast = callGeminiVisionAndChat;
export const callGeminiAI = callGeminiVisionAndChat;

export async function testGeminiApiKey(
  lang: Language = 'hi',
  modelOverride?: string
): Promise<{
  ok: boolean;
  modelUsed?: string;
  message: string;
}> {
  if (modelOverride && modelOverride.trim()) {
    setPreferredGeminiModel(modelOverride.trim());
  }
  const result = await callGeminiVisionAndChat({
    prompt: 'Reply with only the single word: OK',
    timeoutMs: 15000,
  });

  if (result.ok) {
    return {
      ok: true,
      modelUsed: result.modelUsed,
      message:
        lang === 'hi'
          ? `✅ सफल! Gemini AI (${result.modelUsed}) काम कर रहा है। (Key: ${getMaskedGeminiKeyPreview()})`
          : `✅ Connected! Gemini AI (${result.modelUsed}) is working. (Key: ${getMaskedGeminiKeyPreview()})`,
    };
  }
  return {
    ok: false,
    message: result.error || `Key Detected: ${getMaskedGeminiKeyPreview()} | Status: Connection failed`,
  };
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
  if (u === 'ltr' || u === 'l' || u === 'liter' || u === 'litre' || u === 'लीटर') {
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

/**
 * Live Vision Bill Scanner (`scanBillWithGeminiRace` / `scanBillImageWithGemini`):
 * Reads the actual uploaded image pixels and extracts handwritten Hindi/English items,
 * quantities, units, per-unit rates (₹/kg, ₹/Ltr, ₹/Pc), and line total amounts.
 */
export async function scanBillWithGeminiRace(
  base64Image: string,
  mimeType = 'image/jpeg',
  lang: Language = 'hi',
  signal?: AbortSignal
): Promise<ScanBillOutcome> {
  const prompt = `Read this Indian bill/receipt image and return ONLY raw JSON (no markdown):
{"shopName":"","items":[{"itemName":"string","quantity":1,"unit":"kg|gm|ltr|ml|pcs|bag","rate":0,"amount":0}]}
Rules:
1. Read ONLY actual visible text/digits. Left-column boxed/bracketed numbers before "|" are the Total Price ("amount" in ₹) for that line.
2. Inspect handwritten digits carefully: distinguish "90" (top closed loop on 9) vs "10" (straight line 1), and "400" (crossed/open 4) vs "500" in both English & Devanagari (०-९).
3. Parse "2 ½ kg", "2 1/2 kg", or "2 2/2 kg" as quantity: 2.5, unit: "kg". Parse "500g" or "500 gm" as quantity: 500, unit: "gm". If no quantity is written, set quantity: 1, unit: "pcs".
4. Keep Hindi item names in Devanagari. Leave "shopName": "" if no shop header is written.`;

  const res = await callGeminiVisionAndChat({
    prompt,
    imageBase64: base64Image,
    mimeType,
    jsonMode: true,
    temperature: 0.1,
    timeoutMs: 25000,
    signal,
  });

  if (!res.ok || !res.text) {
    return {
      data: null,
      error:
        res.error ||
        `Key Detected: ${getMaskedGeminiKeyPreview()} | Status: Failed to read bill photo`,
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
        error: `Key Detected: ${getMaskedGeminiKeyPreview()} | Status: Model (${
          res.modelUsed || 'gemini-3.8-flash'
        }) returned 0 items for this image. Please retake a clearer photo or enter items below.`,
      };
    }

    const computedSum = items.reduce((s, i) => s + i.amount, 0);
    const todayIso = new Date().toISOString().split('T')[0];
    const dateStr =
      typeof parsed.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dateStr)
        ? parsed.dateStr
        : todayIso;

    const rawShop =
      typeof parsed.shopName === 'string' ? parsed.shopName.trim() : '';
    const isHallucinatedPlaceholder =
      /^(unknown|null|n\/a|none|shop name|kirana store|sharma kirana store)$/i.test(
        rawShop
      );

    return {
      modelUsed: res.modelUsed || 'gemini-3.8-flash',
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
      error: `Key Detected: ${getMaskedGeminiKeyPreview()} | Status: JSON Parse Error (${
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

/**
 * Sends a conversational query + live Space context via Gemini AI (`gemini-3.8-flash` primary).
 */
export async function askGeminiHisabAssistant(
  userQuery: string,
  spaceContextSummary: string,
  lang: Language = 'hi'
): Promise<GeminiAssistantResponse | null> {
  const prompt = `You are "Hisab Kitab Smart AI Assistant" for an Indian household & shop ledger app.
Respond in ${
    lang === 'hi'
      ? 'natural, polite Hindi (Devanagari script) with ₹ formatting'
      : 'helpful Indian English / Hinglish with ₹ formatting'
  }.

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

  const res = await callGeminiVisionAndChat({
    prompt,
    jsonMode: true,
    timeoutMs: 20000,
  });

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
        quantity: Number(actionRaw.quantity) > 0 ? Number(actionRaw.quantity) : 1,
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
    return null;
  }
}

/**
 * Connects to the server-side Gemini Live API WebSocket bridge (`/api/gemini/live`).
 */
export function connectGeminiLiveSession(options?: {
  mode?: 'transcribe' | 'audio';
  onTranscript?: (text: string, isInterim: boolean) => void;
  onAudioChunk?: (base64Pcm24k: string) => void;
  onError?: (err: string) => void;
}): {
  sendAudioPcm16k: (base64Pcm: string) => void;
  sendText: (text: string) => void;
  close: () => void;
} {
  const protocol =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? 'wss:'
      : 'ws:';
  const host =
    typeof window !== 'undefined' ? window.location.host : 'localhost:3000';
  const mode = options?.mode || 'transcribe';
  const ws = new WebSocket(`${protocol}//${host}/api/gemini/live?mode=${mode}`);

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(String(event.data));
      if (msg.interimTranscript && options?.onTranscript) {
        options.onTranscript(msg.interimTranscript, true);
      }
      if (msg.transcript && options?.onTranscript) {
        options.onTranscript(msg.transcript, false);
      }
      if (msg.audio && options?.onAudioChunk) {
        options.onAudioChunk(msg.audio);
      }
      if (msg.error && options?.onError) {
        options.onError(msg.error);
      }
    } catch {
      // ignore non-json message
    }
  };

  ws.onerror = () => {
    options?.onError?.('Live WebSocket connection error.');
  };

  return {
    sendAudioPcm16k: (base64Pcm: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            audio: base64Pcm,
            mimeType: 'audio/pcm;rate=16000',
          })
        );
      }
    },
    sendText: (text: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ text }));
      }
    },
    close: () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
  };
}
