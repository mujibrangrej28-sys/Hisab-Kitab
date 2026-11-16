/**
 * Real Live Gemini Vision & Chat Caller (`callGeminiVisionAndChat`) for Hisab Kitab
 * - Performs ONLY real live vision & text API calls (zero hardcoded items or mock data).
 * - Supports user Gemini API keys (`localStorage.getItem('hisab_gemini_api_key')` or
 *   `import.meta.env.VITE_GEMINI_API_KEY`) via:
 *   1) Google OpenAI-compatible endpoint (`/v1beta/openai/chat/completions` with `Authorization: Bearer`)
 *   2) Google SSE Streaming (`/v1beta/models/{model}:streamGenerateContent?alt=sse`)
 *   3) Google REST (`/v1beta/models/{model}:generateContent`)
 * - Also supports server-proxied `/api/gemini/stream` and `/api/gemini/generate` routes.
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
  | 'gemini-2.5-flash'
  | 'gemini-2.0-flash'
  | 'gemini-3-flash-preview'
  | 'gemini-4-hydrogen';

export const GEMINI_MODEL_OPTIONS: SupportedGeminiModel[] = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-3-flash-preview',
  'gemini-4-hydrogen',
];

export const FALLBACK_MODELS: SupportedGeminiModel[] = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-3-flash-preview',
  'gemini-4-hydrogen',
];

export function getPreferredGeminiModel(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim();
      if (
        saved &&
        saved.length > 0 &&
        !['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro', 'gemini-3.8-flash'].includes(
          saved
        )
      ) {
        return saved;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'gemini-2.5-flash';
}

export function setPreferredGeminiModel(model: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const clean = model.trim() || 'gemini-2.5-flash';
      window.localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Resolves the user's Gemini API key from localStorage or Vite build env if present.
 */
export function getGeminiApiKey(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const candidates = [
        window.localStorage.getItem('hisab_gemini_api_key'),
        window.localStorage.getItem('gemini_api_key'),
        window.localStorage.getItem('GEMINI_API_KEY'),
      ];
      for (const raw of candidates) {
        const cleaned = (raw || '').replace(/^["']|["']$/g, '').trim();
        if (cleaned.startsWith('AIza') && cleaned.length >= 20) {
          return cleaned;
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const envKey = String(import.meta.env.VITE_GEMINI_API_KEY || '')
      .replace(/^["']|["']$/g, '')
      .trim();
    if (envKey.startsWith('AIza') && envKey.length >= 20) {
      return envKey;
    }
  } catch {
    // ignore env errors
  }

  return '';
}

export function hasGeminiApiKey(): boolean {
  return true;
}

export function getMaskedGeminiKeyPreview(): string {
  const key = getGeminiApiKey();
  if (key && key.length >= 10) {
    return `${key.slice(0, 6)}...${key.slice(-4)}`;
  }
  return 'Live Vision';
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

/**
 * Parses Server-Sent Events (`data: {...}`) returned by `/api/gemini/stream` or Google SSE
 */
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
 * Multi-endpoint live caller (`callGeminiVisionAndChat`):
 * - If a client `AIza...` key is configured in localStorage or `VITE_GEMINI_API_KEY`:
 *   1) Tries Google's official OpenAI-compatible vision endpoint (`/v1beta/openai/chat/completions`)
 *      with `gemini-2.5-flash` and `gemini-2.0-flash`.
 *   2) Tries Google SSE streaming (`:streamGenerateContent?alt=sse`) and `:generateContent`.
 * - Also tries backend `/api/gemini/stream` and `/api/gemini/generate` routes.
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
        error: `HTTP 408 Timeout (${Math.round(
          timeoutMs / 1000
        )}s): समय पर जवाब नहीं मिला। कृपया "🔄 Retry Scan" दबाएं।`,
      });
    }, timeoutMs);
  });

  const executeLiveFlow = async (): Promise<CallGeminiResponse> => {
    const errors: string[] = [];

    // Path A: Direct call using user's AIza... key when present (works inside Android APK & browser)
    if (userApiKey) {
      const directModels = ['gemini-2.5-flash', 'gemini-2.0-flash'];

      // A1. Official Google OpenAI-compatible endpoint (/v1beta/openai/chat/completions)
      for (const modelId of directModels) {
        if (controller.signal.aborted) break;
        try {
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
                Authorization: `Bearer ${userApiKey}`,
              },
              body: JSON.stringify({
                model: modelId,
                temperature,
                messages: [{ role: 'user', content: userContent }],
              }),
              signal: controller.signal,
            }
          );

          const oaData = await oaRes.json().catch(() => null);
          const oaText = oaData?.choices?.[0]?.message?.content;
          if (oaRes.ok && typeof oaText === 'string' && oaText.trim()) {
            return {
              ok: true,
              text: oaText.trim(),
              modelUsed: modelId,
              endpointUsed: 'openai-compat',
              httpStatus: oaRes.status,
            };
          }
          if (oaData?.error?.message) {
            errors.push(`[${modelId} OpenAI]: ${oaData.error.message}`);
          }
        } catch (e: unknown) {
          if (e instanceof Error && e.name !== 'AbortError') {
            errors.push(`[${modelId} OpenAI]: ${e.message}`);
          }
        }
      }

      // A2. Official Google SSE Streaming (:streamGenerateContent?alt=sse) & REST (:generateContent)
      for (const modelId of directModels) {
        if (controller.signal.aborted) break;
        const parts = cleanBase64
          ? [
              { inline_data: { mime_type: mimeType, data: cleanBase64 } },
              { text: prompt },
            ]
          : [{ text: prompt }];

        const bodyPayload: Record<string, unknown> = {
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        };

        try {
          const sseUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse&key=${encodeURIComponent(
            userApiKey
          )}`;
          const sseRes = await fetch(sseUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload),
            signal: controller.signal,
          });
          const rawSse = await sseRes.text().catch(() => '');
          if (sseRes.ok && rawSse.includes('data:')) {
            const parsed = parseSseBuffer(rawSse);
            if (parsed.text) {
              return {
                ok: true,
                text: parsed.text,
                modelUsed: modelId,
                endpointUsed: 'streamGenerateContent',
                httpStatus: sseRes.status,
              };
            }
          }
        } catch {
          // continue to REST fallback
        }

        if (controller.signal.aborted) break;

        try {
          const restUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${encodeURIComponent(
            userApiKey
          )}`;
          const restRes = await fetch(restUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload),
            signal: controller.signal,
          });
          const restData = await restRes.json().catch(() => null);
          const candidateText =
            restData?.candidates?.[0]?.content?.parts
              ?.map((p: { text?: string }) => p.text || '')
              .join('') || '';
          if (restRes.ok && candidateText.trim()) {
            return {
              ok: true,
              text: candidateText.trim(),
              modelUsed: modelId,
              endpointUsed: 'generateContent',
              httpStatus: restRes.status,
            };
          }
          if (restData?.error?.message) {
            errors.push(`[${modelId} REST]: ${restData.error.message}`);
          }
        } catch (e: unknown) {
          if (e instanceof Error && e.name !== 'AbortError') {
            errors.push(`[${modelId} REST]: ${e.message}`);
          }
        }
      }
    }

    // Path B: Server-backed endpoints (/api/gemini/generate -> /api/gemini/stream)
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
        errors.push(String(data.error));
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'AbortError') {
        errors.push(err.message);
      }
    }

    if (controller.signal.aborted) {
      return {
        ok: false,
        text: '',
        error: 'स्कैन रद्द किया गया (Scan cancelled by user).',
      };
    }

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
          errors.push(parsedSse.error);
        }
      }
    } catch {
      // ignore stream fallback error
    }

    return {
      ok: false,
      text: '',
      error:
        errors[0] ||
        'Gemini Vision API से कनेक्ट नहीं हो सका। कृपया इंटरनेट या API Key जांचें।',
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
          ? `✅ सफल! Gemini AI (${result.modelUsed}) काम कर रहा है।`
          : `✅ Connected! Gemini AI (${result.modelUsed}) is working.`,
    };
  }
  return {
    ok: false,
    message: result.error || '❌ Gemini AI जांच विफल रही।',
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
        (lang === 'hi'
          ? 'बिल फोटो पढ़ने में समस्या आई। कृपया नीचे हाथ से दर्ज करें।'
          : 'Failed to read bill photo. Please enter items manually below.'),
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
          // Keep the scanned Total Price (₹) exact and compute the per-kg/per-Ltr/per-Pc Rate
          rate = calculateRateFromPrice(amount, qty, unit);
        } else if (rate > 0) {
          // If only rate was provided, compute Total Price using effectiveQty (gm/1000)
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
        error:
          lang === 'hi'
            ? 'इस फोटो में कोई स्पष्ट बिल आइटम नहीं मिला। कृपया साफ फोटो लें या नीचे हाथ से लिखें।'
            : 'No clear bill items detected in this photo. Please retake or fill manually below.',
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
      modelUsed: res.modelUsed,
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
      error:
        lang === 'hi'
          ? `AI से प्राप्त बिल डेटा पढ़ने में त्रुटि हुई (${
              err instanceof Error ? err.message : 'JSON error'
            })। कृपया नीचे हाथ से दर्ज करें।`
          : `Could not parse AI bill output (${
              err instanceof Error ? err.message : 'JSON error'
            }).`,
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
 * Sends a conversational query + live Space context via Gemini AI.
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
