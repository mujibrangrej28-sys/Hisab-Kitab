/**
 * Direct Client-Side AI Router (`src/utils/geminiClient.ts`)
 * - Works identically in Web Browser and standalone Android APK (WebView) with zero `/api/...` server dependency.
 * - Routes requests directly according to `localStorage.getItem('hisab_ai_config')`:
 *   - Google Gemini: POST ${baseUrl}/models/${model}:generateContent?key=${apiKey}
 *   - OpenRouter / Custom: POST ${baseUrl}/chat/completions with Authorization: Bearer ${apiKey}
 * - Fallback key source: `import.meta.env.VITE_GEMINI_API_KEY` when `hisab_ai_config.apiKey` is empty.
 * - Never uses invalid model `gemini-4-hydrogen` (auto-migrates to `gemini-2.5-flash`).
 */

import { ItemizedLineItem, ItemUnit, Language } from '../types';
import {
  calculatePriceFromRate,
  calculateRateFromPrice,
} from './localHisabAI';
import {
  DEFAULT_GEMINI_MODEL,
  PROVIDER_PRESETS,
  getHisabAiConfig,
  saveHisabAiConfig,
  resolveEffectiveApiKey,
  isAcceptableApiKey,
  normalizeAiModel,
  saveHisabAiStatus,
  getHonestAiStatusDisplay,
  detectProviderVisionSupport,
  sanitizeApiKey,
  type HisabAiConfig,
  type ApiOverrideConfig,
  type AiProviderId,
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
  | 'gemini-2.5-flash'
  | 'gemini-2.5-flash-lite'
  | 'gemini-3.1-flash-lite';

export const GEMINI_MODEL_OPTIONS: SupportedGeminiModel[] = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
];

export function getPreferredGeminiModel(): string {
  const cfg = getHisabAiConfig();
  if (cfg.model) {
    return normalizeAiModel(cfg.provider, cfg.model);
  }
  return DEFAULT_GEMINI_MODEL;
}

export function setPreferredGeminiModel(model: string): void {
  const cfg = getHisabAiConfig();
  const clean = normalizeAiModel(cfg.provider, model);
  saveHisabAiConfig({
    ...cfg,
    model: clean,
  });
}

export async function checkServerGeminiStatus(): Promise<{
  ok: boolean;
  configured: boolean;
  defaultModel: string;
}> {
  const cfg = getHisabAiConfig();
  const status = getHonestAiStatusDisplay();
  return {
    ok: status.connected,
    configured: isAcceptableApiKey(resolveEffectiveApiKey(cfg)),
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
  timeoutMs?: number;
  signal?: AbortSignal;
  configOverride?: HisabAiConfig;
}

export interface CallGeminiResponse {
  ok: boolean;
  text: string;
  modelUsed?: string;
  endpointUsed?: string;
  error?: string;
  httpStatus?: number;
}

function buildOpenAiChatCompletionsUrl(baseUrl: string): string {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

function buildGeminiGenerateUrl(baseUrl: string, model: string, apiKey: string): string {
  const cleanBase = (
    String(baseUrl || '').trim() || PROVIDER_PRESETS.gemini.baseUrl
  ).replace(/\/+$/, '');
  const cleanModel = encodeURIComponent(
    normalizeAiModel('gemini', model).replace(/^models\//i, '')
  );
  return `${cleanBase}/models/${cleanModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

function extractGeminiResponseText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return '';
  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

function extractOpenAiResponseText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const choices = (
    data as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }>;
    }
  ).choices;
  if (!Array.isArray(choices) || choices.length === 0) return '';
  const content = choices[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function extractErrorMessage(errBody: unknown, status: number, statusText: string): string {
  if (errBody && typeof errBody === 'object') {
    const obj = errBody as { error?: { message?: string } | string; message?: string };
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return `HTTP ${status}: ${obj.error.trim()}`;
    }
    if (obj.error && typeof obj.error === 'object' && typeof obj.error.message === 'string' && obj.error.message.trim()) {
      return `HTTP ${status}: ${obj.error.message.trim()}`;
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return `HTTP ${status}: ${obj.message.trim()}`;
    }
  }
  return `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;
}

/**
 * Unified Direct Client-Side AI Router:
 * Used identically by Test AI Connection, Scan Bill, and Ask AI across Web and Android APK.
 */
export async function routeDirectAiRequest({
  prompt,
  imageBase64,
  mimeType = 'image/jpeg',
  jsonMode = false,
  systemInstruction,
  timeoutMs = 25000,
  signal: externalSignal,
  configOverride,
}: CallGeminiParams): Promise<CallGeminiResponse> {
  if (externalSignal?.aborted) {
    return {
      ok: false,
      text: '',
      error: 'Request cancelled by user.',
    };
  }

  const activeConfig = configOverride
    ? {
        provider: configOverride.provider,
        apiKey: sanitizeApiKey(configOverride.apiKey),
        baseUrl:
          String(configOverride.baseUrl || '').trim().replace(/\/+$/, '') ||
          PROVIDER_PRESETS[configOverride.provider].baseUrl,
        model: normalizeAiModel(configOverride.provider, configOverride.model),
      }
    : getHisabAiConfig();

  const provider: AiProviderId = activeConfig.provider;
  const model =
    normalizeAiModel(provider, activeConfig.model) ||
    PROVIDER_PRESETS[provider].defaultModel;
  const baseUrl =
    activeConfig.baseUrl || PROVIDER_PRESETS[provider].baseUrl;
  const apiKey = resolveEffectiveApiKey(activeConfig);

  if (!isAcceptableApiKey(apiKey)) {
    const missingMsg =
      apiKey.length > 0
        ? 'API Key invalid (must be > 10 characters).'
        : 'No API Key configured (7-tap App Version in Settings to add key).';
    saveHisabAiStatus({
      status: 'error',
      provider,
      model,
      errorMessage: missingMsg,
      checkedAt: Date.now(),
    });
    return {
      ok: false,
      text: '',
      httpStatus: 401,
      error: `HTTP 401: ${missingMsg}`,
    };
  }

  if (!baseUrl) {
    const urlMsg = 'Missing Base URL for Custom AI provider.';
    saveHisabAiStatus({
      status: 'error',
      provider,
      model,
      errorMessage: urlMsg,
      checkedAt: Date.now(),
    });
    return {
      ok: false,
      text: '',
      httpStatus: 400,
      error: `HTTP 400: ${urlMsg}`,
    };
  }

  if (!model) {
    const modelMsg = 'Missing Model ID for Custom AI provider.';
    saveHisabAiStatus({
      status: 'error',
      provider,
      model: 'custom',
      errorMessage: modelMsg,
      checkedAt: Date.now(),
    });
    return {
      ok: false,
      text: '',
      httpStatus: 400,
      error: `HTTP 400: ${modelMsg}`,
    };
  }

  const cleanBase64 = imageBase64
    ? imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64
    : undefined;

  if (cleanBase64) {
    const visionInfo = detectProviderVisionSupport(provider, model);
    if (!visionInfo.supportsVision && provider !== 'gemini') {
      // Allow call to proceed if OpenRouter/Custom model may support vision dynamically, OR warn clearly if HTTP fails
    }
  }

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

  try {
    if (provider === 'gemini') {
      const endpoint = buildGeminiGenerateUrl(baseUrl, model, apiKey);
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (cleanBase64) {
        parts.push({
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        });
      }

      const payload: Record<string, unknown> = {
        contents: [{ role: 'user', parts }],
      };
      if (systemInstruction) {
        payload.systemInstruction = { parts: [{ text: systemInstruction }] };
      }
      if (jsonMode) {
        payload.generationConfig = { responseMimeType: 'application/json' };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const errMsg = extractErrorMessage(data, res.status, res.statusText);
        saveHisabAiStatus({
          status: 'error',
          provider,
          model,
          errorMessage: errMsg,
          checkedAt: Date.now(),
        });
        return {
          ok: false,
          text: '',
          modelUsed: model,
          endpointUsed: endpoint.split('?')[0],
          httpStatus: res.status,
          error: errMsg,
        };
      }

      const text = extractGeminiResponseText(data);
      if (!text) {
        const emptyMsg = `HTTP ${res.status}: Empty response returned by ${model}.`;
        saveHisabAiStatus({
          status: 'error',
          provider,
          model,
          errorMessage: emptyMsg,
          checkedAt: Date.now(),
        });
        return {
          ok: false,
          text: '',
          modelUsed: model,
          httpStatus: res.status,
          error: emptyMsg,
        };
      }

      saveHisabAiStatus({
        status: 'active',
        provider,
        model,
        checkedAt: Date.now(),
      });
      return {
        ok: true,
        text,
        modelUsed: model,
        endpointUsed: endpoint.split('?')[0],
        httpStatus: res.status,
      };
    }

    // OpenRouter or Custom (OpenAI-compatible /chat/completions)
    const endpoint = buildOpenAiChatCompletionsUrl(baseUrl);
    const messages: Array<Record<string, unknown>> = [];
    if (systemInstruction) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    if (cleanBase64) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: { url: `data:${mimeType};base64,${cleanBase64}` },
          },
        ],
      });
    } else {
      messages.push({ role: 'user', content: prompt });
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === 'openrouter') {
      headers['X-Title'] = 'Hisab Kitab';
    }

    const body: Record<string, unknown> = {
      model,
      messages,
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg = extractErrorMessage(data, res.status, res.statusText);
      saveHisabAiStatus({
        status: 'error',
        provider,
        model,
        errorMessage: errMsg,
        checkedAt: Date.now(),
      });
      return {
        ok: false,
        text: '',
        modelUsed: model,
        endpointUsed: endpoint,
        httpStatus: res.status,
        error: errMsg,
      };
    }

    const text = extractOpenAiResponseText(data);
    if (!text) {
      const emptyMsg = `HTTP ${res.status}: Empty response returned by ${model}.`;
      saveHisabAiStatus({
        status: 'error',
        provider,
        model,
        errorMessage: emptyMsg,
        checkedAt: Date.now(),
      });
      return {
        ok: false,
        text: '',
        modelUsed: model,
        httpStatus: res.status,
        error: emptyMsg,
      };
    }

    saveHisabAiStatus({
      status: 'active',
      provider,
      model,
      checkedAt: Date.now(),
    });
    return {
      ok: true,
      text,
      modelUsed: model,
      endpointUsed: endpoint,
      httpStatus: res.status,
    };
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

export const callGeminiFast = callGeminiVisionAndChat;
export const callGeminiAI = callGeminiVisionAndChat;

export async function testDirectAiConnection(
  configToTest?: HisabAiConfig,
  lang: Language = 'hi'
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
    timeoutMs: 15000,
    configOverride: targetConfig,
  });

  const providerLabel = PROVIDER_PRESETS[targetConfig.provider].shortLabel;
  const usedModel = res.modelUsed || targetConfig.model || DEFAULT_GEMINI_MODEL;

  if (res.ok) {
    return {
      ok: true,
      modelUsed: usedModel,
      message:
        lang === 'hi'
          ? `✅ Active (${providerLabel} · ${usedModel})`
          : `✅ Active (${providerLabel} · ${usedModel})`,
    };
  }

  return {
    ok: false,
    modelUsed: usedModel,
    message: `Not Connected — ${res.error || 'Request failed'}`,
  };
}

export async function testApiOverrideConnection(
  config: ApiOverrideConfig | HisabAiConfig,
  lang: Language = 'hi'
): Promise<{
  ok: boolean;
  modelUsed?: string;
  message: string;
}> {
  return testDirectAiConnection(
    {
      provider: config.provider,
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
    },
    lang
  );
}

export async function testGeminiApiKey(
  lang: Language = 'hi',
  modelOverride?: string
): Promise<{
  ok: boolean;
  modelUsed?: string;
  message: string;
}> {
  const cfg = getHisabAiConfig();
  if (modelOverride && modelOverride.trim()) {
    saveHisabAiConfig({
      ...cfg,
      model: normalizeAiModel(cfg.provider, modelOverride),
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
 * Direct Client-Side Vision Bill Scanner:
 * Sends compressed bill image directly to the active provider in `hisab_ai_config`.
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

/**
 * Direct Client-Side Ask AI Assistant:
 * Uses `routeDirectAiRequest` so switching provider/key in Settings immediately enables Ask AI.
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
    // If model returned plain text instead of JSON (e.g., some OpenRouter free models), still display its reply cleanly!
    return {
      reply: res.text.trim(),
      action: { type: 'NONE' },
    };
  }
}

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
  options?.onError?.('Live WebSocket audio mode requires a backend relay; using local voice input.');
  return {
    sendAudioPcm16k: () => {},
    sendVideoJpeg: () => {},
    sendText: () => {},
    close: () => {},
  };
}
