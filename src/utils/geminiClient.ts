/**
 * Server-Backed Gemini Client (`src/utils/geminiClient.ts`)
 * - All Gemini SDK calls (generateContent, SSE generateContentStream, and Live API WebSocket)
 *   execute on the backend (`server.ts`) using server-managed credentials.
 * - Zero API keys or direct `generativelanguage.googleapis.com` fetches exist in the browser.
 */

import { ItemizedLineItem, ItemUnit, Language } from '../types';
import {
  calculatePriceFromRate,
  calculateRateFromPrice,
} from './localHisabAI';
import {
  getApiOverrideConfig,
  saveApiOverrideConfig,
  detectProviderVisionSupport,
  PROVIDER_PRESETS,
  type ApiOverrideConfig,
} from './apiOverride';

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
  | 'gemini-3.1-flash-lite';

export const GEMINI_MODEL_OPTIONS: SupportedGeminiModel[] = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

function isDeprecatedModelName(model: string): boolean {
  return /^(?:gemini-1\.5-|gemini-2\.0-|gemini-pro$|gemini-3\.8-flash$)/i.test(
    model.trim()
  );
}

let cachedServerConfigured = true;

export function getPreferredGeminiModel(): string {
  const override = getApiOverrideConfig();
  if (override?.enabled && override.model) {
    return override.model;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim();
      if (saved && saved.length > 0 && !isDeprecatedModelName(saved)) {
        return saved;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'gemini-4-hydrogen';
}

export function setPreferredGeminiModel(model: string): void {
  const trimmed = model.trim();
  const clean =
    trimmed && !isDeprecatedModelName(trimmed) ? trimmed : 'gemini-4-hydrogen';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
  const override = getApiOverrideConfig();
  if (override?.enabled && override.provider === 'google_gemini') {
    saveApiOverrideConfig({
      ...override,
      model: clean,
    });
  }
}

export async function checkServerGeminiStatus(): Promise<{
  ok: boolean;
  configured: boolean;
  defaultModel: string;
}> {
  try {
    const res = await fetch('/api/gemini/status', { method: 'GET' });
    const data = await res.json().catch(() => null);
    if (res.ok && data) {
      cachedServerConfigured = Boolean(data.configured);
      return {
        ok: true,
        configured: cachedServerConfigured,
        defaultModel: data.defaultModel || 'gemini-4-hydrogen',
      };
    }
  } catch {
    // ignore network status check error
  }
  return {
    ok: false,
    configured: cachedServerConfigured,
    defaultModel: 'gemini-4-hydrogen',
  };
}

export function hasGeminiApiKey(): boolean {
  const override = getApiOverrideConfig();
  if (override?.enabled && override.apiKey) {
    return true;
  }
  return cachedServerConfigured;
}

export interface CallGeminiParams {
  prompt: string;
  imageBase64?: string;
  mimeType?: string;
  jsonMode?: boolean;
  systemInstruction?: string;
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

function parseSseLine(
  line: string,
  onTextChunk?: (chunkText: string, modelUsed?: string) => void
): { chunkText: string; modelUsed?: string; error?: string } {
  const cleanLine = line.trim();
  if (!cleanLine.startsWith('data:')) return { chunkText: '' };
  const payload = cleanLine.slice(5).trim();
  if (!payload || payload === '[DONE]') return { chunkText: '' };

  try {
    const parsed = JSON.parse(payload);
    if (parsed?.error) {
      const errorStr =
        typeof parsed.error === 'string'
          ? parsed.error
          : parsed.error.message || JSON.stringify(parsed.error);
      return { chunkText: '', error: errorStr };
    }
    const modelUsed =
      typeof parsed?.modelUsed === 'string' ? parsed.modelUsed : undefined;
    let chunkText = '';
    if (typeof parsed?.text === 'string') {
      chunkText += parsed.text;
    }
    const candidateParts = parsed?.candidates?.[0]?.content?.parts;
    if (Array.isArray(candidateParts)) {
      for (const p of candidateParts) {
        if (typeof p?.text === 'string') {
          chunkText += p.text;
        }
      }
    }
    if (chunkText && onTextChunk) {
      onTextChunk(chunkText, modelUsed);
    }
    return { chunkText, modelUsed };
  } catch {
    return { chunkText: '' };
  }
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
    const res = parseSseLine(line);
    if (res.error) lastError = res.error;
    if (res.modelUsed) modelUsed = res.modelUsed;
    if (res.chunkText) combinedText += res.chunkText;
  }

  return {
    text: combinedText.trim(),
    modelUsed,
    error: lastError,
  };
}

/**
 * Streams a chat/generation response from `/api/gemini/stream` via SSE.
 */
export async function streamGeminiChat(
  params: CallGeminiParams & {
    onPartialText?: (accumulatedText: string) => void;
  }
): Promise<CallGeminiResponse> {
  const {
    prompt,
    imageBase64,
    mimeType = 'image/jpeg',
    jsonMode = false,
    systemInstruction,
    timeoutMs = 25000,
    signal: externalSignal,
    onPartialText,
  } = params;

  if (externalSignal?.aborted) {
    return {
      ok: false,
      text: '',
      error: 'Request cancelled by user.',
    };
  }

  const activeOverride = getApiOverrideConfig();
  if (
    activeOverride?.enabled &&
    (activeOverride.provider === 'openrouter' ||
      activeOverride.provider === 'custom')
  ) {
    const nonStream = await callGeminiVisionAndChat(params);
    if (nonStream.ok && nonStream.text && onPartialText) {
      onPartialText(nonStream.text);
    }
    return nonStream;
  }

  const preferredModel = getPreferredGeminiModel();
  const cleanBase64 = imageBase64
    ? imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64
    : undefined;

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const streamRes = await fetch('/api/gemini/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        imageBase64: cleanBase64,
        mimeType,
        model: preferredModel,
        jsonMode,
        systemInstruction,
      }),
      signal: controller.signal,
    });

    if (!streamRes.ok) {
      const errData = await streamRes.json().catch(() => null);
      return {
        ok: false,
        text: '',
        httpStatus: streamRes.status,
        error: errData?.error || `Server HTTP ${streamRes.status}`,
      };
    }

    if (!streamRes.body) {
      const rawText = await streamRes.text().catch(() => '');
      const parsed = parseSseBuffer(rawText);
      if (parsed.text) {
        onPartialText?.(parsed.text);
        return {
          ok: true,
          text: parsed.text,
          modelUsed: parsed.modelUsed || preferredModel,
          endpointUsed: '/api/gemini/stream',
          httpStatus: streamRes.status,
        };
      }
      return {
        ok: false,
        text: '',
        error: parsed.error || 'Empty SSE stream response.',
      };
    }

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let lineBuffer = '';
    let accumulated = '';
    let modelUsed = preferredModel;
    let streamError: string | undefined;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuffer += decoder.decode(value, { stream: true });

      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop() ?? '';

      for (const line of lines) {
        const res = parseSseLine(line, (chunk, model) => {
          accumulated += chunk;
          if (model) modelUsed = model;
          onPartialText?.(accumulated);
        });
        if (res.error) streamError = res.error;
      }
    }

    if (lineBuffer.trim()) {
      const res = parseSseLine(lineBuffer, (chunk, model) => {
        accumulated += chunk;
        if (model) modelUsed = model;
        onPartialText?.(accumulated);
      });
      if (res.error) streamError = res.error;
    }

    if (accumulated.trim()) {
      return {
        ok: true,
        text: accumulated.trim(),
        modelUsed,
        endpointUsed: '/api/gemini/stream',
        httpStatus: streamRes.status,
      };
    }

    return {
      ok: false,
      text: '',
      error: streamError || 'Gemini stream returned empty text.',
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        text: '',
        httpStatus: 408,
        error: `HTTP 408 Timeout (${Math.round(timeoutMs / 1000)}s)`,
      };
    }
    return {
      ok: false,
      text: '',
      error: err instanceof Error ? err.message : 'Streaming request failed.',
    };
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Primary server-backed Vision & Chat caller (`callGeminiVisionAndChat`):
 * Calls `/api/gemini/generate` -> `/api/gemini/stream` on the backend server.
 */
export async function callGeminiVisionAndChat({
  prompt,
  imageBase64,
  mimeType = 'image/jpeg',
  jsonMode = false,
  systemInstruction,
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
  const activeOverride = getApiOverrideConfig();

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
        error: `Status: HTTP 408 Timeout (${Math.round(
          timeoutMs / 1000
        )}s) - नेटवर्क धीमा है, कृपया "🔄 Retry Scan" दबाएं।`,
      });
    }, timeoutMs);
  });

  const executeServerFlow = async (): Promise<CallGeminiResponse> => {
    const errors: string[] = [];

    // Path 0: Optional Hidden 7-Tap Override (executed strictly via server /api/ai/override)
    if (activeOverride?.enabled) {
      const overrideBase = (
        activeOverride.baseUrl ||
        PROVIDER_PRESETS[activeOverride.provider].baseUrl
      ).trim();
      const overrideModel =
        activeOverride.model.trim() ||
        PROVIDER_PRESETS[activeOverride.provider].defaultModel;
      const overrideKey = activeOverride.apiKey.trim();

      const visionInfo = detectProviderVisionSupport(
        activeOverride.provider,
        overrideModel
      );

      if (cleanBase64 && !visionInfo.supportsVision) {
        errors.push(
          `Model "${overrideModel}" is Text/Chat Only; falling back to server Gemini Vision.`
        );
      } else if (
        activeOverride.provider === 'google_gemini' ||
        (overrideBase && overrideModel && overrideKey)
      ) {
        try {
          const overrideRes = await fetch('/api/ai/override', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: activeOverride.provider,
              baseUrl: overrideBase,
              model: overrideModel,
              apiKey: overrideKey,
              prompt,
              imageBase64: cleanBase64,
              mimeType,
              jsonMode,
            }),
            signal: controller.signal,
          });
          const overrideData = await overrideRes.json().catch(() => null);
          if (overrideRes.ok && overrideData?.ok && overrideData.text) {
            return {
              ok: true,
              text: String(overrideData.text).trim(),
              modelUsed: overrideData.modelUsed || overrideModel,
              endpointUsed: `/api/ai/override:${activeOverride.provider}`,
              httpStatus: overrideRes.status,
            };
          }
          if (overrideData?.error) {
            errors.push(String(overrideData.error));
          }
        } catch (err: unknown) {
          if (err instanceof Error && err.name !== 'AbortError') {
            errors.push(`Override: ${err.message}`);
          }
        }
      }
    }

    // Standard Server Proxy: POST /api/gemini/generate
    const requestPayload = {
      prompt,
      imageBase64: cleanBase64,
      mimeType,
      model: preferredModel,
      jsonMode,
      systemInstruction,
    };

    try {
      const genRes = await fetch('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
        signal: controller.signal,
      });

      const data = await genRes.json().catch(() => null);
      if (
        genRes.ok &&
        data?.ok &&
        typeof data.text === 'string' &&
        data.text.trim()
      ) {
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

    // Fallback to SSE stream endpoint on server
    if (!controller.signal.aborted) {
      try {
        const streamRes = await fetch('/api/gemini/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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

    return {
      ok: false,
      text: '',
      error: errors[0] || 'Server Gemini request failed.',
    };
  };

  try {
    return await Promise.race([executeServerFlow(), timeoutPromise]);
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

export async function testApiOverrideConnection(
  config: ApiOverrideConfig,
  lang: Language = 'hi'
): Promise<{
  ok: boolean;
  modelUsed?: string;
  message: string;
}> {
  const cleanBase = config.baseUrl.trim().replace(/\/+$/, '');
  const cleanModel = config.model.trim();
  const cleanKey = config.apiKey.trim();

  if (
    config.provider !== 'google_gemini' &&
    (!cleanBase || !cleanModel || !cleanKey)
  ) {
    return {
      ok: false,
      message: 'Please provide Base URL, Model, and API Key before activating.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch('/api/ai/override', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: config.provider,
        baseUrl: cleanBase,
        model: cleanModel,
        apiKey: cleanKey,
        testOnly: true,
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);

    if (res.ok && data?.ok) {
      const used = data.modelUsed || cleanModel;
      return {
        ok: true,
        modelUsed: used,
        message: `✅ Active & Ready (${used})`,
      };
    }

    return {
      ok: false,
      message: data?.error || `HTTP ${res.status} connection check failed.`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? lang === 'hi'
            ? 'HTTP 408 Timeout (12s) - नेटवर्क की जांच करें।'
            : 'HTTP 408 Timeout (12s) - Request timed out.'
          : err instanceof Error
          ? err.message
          : 'Connection test failed.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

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
          ? `✅ सफल! Server Gemini AI (${result.modelUsed}) काम कर रहा है।`
          : `✅ Connected! Server Gemini AI (${result.modelUsed}) is working.`,
    };
  }
  return {
    ok: false,
    message: result.error || 'Server Gemini connection failed.',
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

/**
 * Extracts partial `"reply"` text from a streaming JSON payload so Ask AI can render live streamed tokens cleanly.
 */
function extractStreamingReplyPreview(rawPartial: string): string {
  const match = rawPartial.match(/"reply"\s*:\s*"((?:\\.|[^"\\])*)/);
  if (!match || !match[1]) return '';
  return match[1]
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

/**
 * Server-Backed Vision Bill Scanner (`scanBillWithGeminiRace` / `scanBillImageWithGemini`):
 * Sends compressed bill image to `/api/gemini/generate` on the server.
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

  const res = await callGeminiVisionAndChat({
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
      error: res.error || 'Failed to read bill photo from server Gemini AI.',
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
          res.modelUsed || 'gemini-4-hydrogen'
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
      modelUsed: res.modelUsed || 'gemini-4-hydrogen',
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

/**
 * Sends a conversational query + live Space context via server-side Gemini SSE streaming (`/api/gemini/stream`),
 * falling back cleanly to `/api/gemini/generate` if needed.
 */
export async function askGeminiHisabAssistant(
  userQuery: string,
  spaceContextSummary: string,
  lang: Language = 'hi',
  onPartialReply?: (partialReply: string) => void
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

  let res = await streamGeminiChat({
    prompt,
    jsonMode: true,
    timeoutMs: 20000,
    onPartialText: (rawAccumulated) => {
      if (!onPartialReply) return;
      const preview = extractStreamingReplyPreview(rawAccumulated);
      if (preview) {
        onPartialReply(preview);
      }
    },
  });

  if (!res.ok || !res.text) {
    res = await callGeminiVisionAndChat({
      prompt,
      jsonMode: true,
      timeoutMs: 20000,
    });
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
    return null;
  }
}

/**
 * Connects to the server-side Gemini Live API WebSocket bridge (`/api/gemini/live`).
 * `ai.live.connect` executes strictly on the server so no API key is ever exposed to the browser.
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
      if (msg.ready) {
        options?.onReady?.(msg.model);
      }
      if (msg.interimTranscript && options?.onTranscript) {
        options.onTranscript(msg.interimTranscript, true);
      }
      if (msg.transcript && options?.onTranscript) {
        options.onTranscript(msg.transcript, false);
      }
      if (msg.outputTranscript && options?.onOutputTranscript) {
        options.onOutputTranscript(msg.outputTranscript);
      }
      if (msg.audio && options?.onAudioChunk) {
        options.onAudioChunk(msg.audio);
      }
      if (msg.turnComplete) {
        options?.onTurnComplete?.();
      }
      if (msg.interrupted) {
        options?.onInterrupted?.();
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
    sendVideoJpeg: (base64Jpeg: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            video: base64Jpeg,
            mimeType: 'image/jpeg',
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
