import { ItemUnit, ItemizedLineItem, Language } from '../types';
import { matchUnitToken, ScannedReceiptReviewData } from './localHisabAI';

/**
 * Resolves the Gemini API key from environment or local configuration without exposing any key UI.
 * Checks:
 * 1. localStorage.getItem('hisab_gemini_api_key')
 * 2. import.meta.env.VITE_GEMINI_API_KEY
 * 3. process.env.GEMINI_API_KEY
 */
export function getGeminiApiKey(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem('hisab_gemini_api_key')?.trim();
      if (stored) return stored;
    }
  } catch {
    // ignore storage errors
  }

  try {
    const viteKey = (import.meta as any)?.env?.VITE_GEMINI_API_KEY;
    if (typeof viteKey === 'string' && viteKey.trim()) {
      return viteKey.trim();
    }
  } catch {
    // ignore
  }

  try {
    const procKey = (globalThis as any)?.process?.env?.GEMINI_API_KEY;
    if (typeof procKey === 'string' && procKey.trim()) {
      return procKey.trim();
    }
  } catch {
    // ignore
  }

  return '';
}

/**
 * Calls Gemini 2.5 Flash Vision REST API with responseMimeType: "application/json"
 * to extract { shopName, date, items: [{ itemName, quantity, unit, rate, amount }], grandTotal }
 * from printed or handwritten Hindi (Devanagari), English, or Hinglish receipts.
 */
export async function scanBillImageWithGemini(
  base64Image: string,
  mimeType = 'image/jpeg',
  lang: Language = 'hi'
): Promise<ScannedReceiptReviewData | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey || !base64Image) {
    return null;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const prompt =
    lang === 'hi'
      ? `इस भारतीय दुकान के बिल/पर्चे (हिंदी देवनागरी, हिंग्लिश या अंग्रेजी) को ध्यान से पढ़ें। मोबाइल नंबर (10 अंक), GST नंबर और पिनकोड को रकम न मानें। JSON फॉर्मेट में लौटाएं:
{"shopName": "दुकान का नाम", "date": "YYYY-MM-DD", "paymentMode": "CASH या UPI", "items": [{"itemName": "सामान का नाम", "quantity": 1, "unit": "kg|gm|ltr|pcs|bag", "rate": 0, "amount": 0}], "grandTotal": 0}`
      : `Carefully read this Indian shop receipt/bill (printed or handwritten Hindi Devanagari, Hinglish, or English). Ignore 10-digit phone numbers, GSTIN, and dates when extracting prices. Return strict JSON:
{"shopName": "Shop Name", "date": "YYYY-MM-DD", "paymentMode": "CASH or UPI", "items": [{"itemName": "Item Name", "quantity": 1, "unit": "kg|gm|ltr|pcs|bag", "rate": 0, "amount": 0}], "grandTotal": 0}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Image,
                },
              },
              {
                text: prompt,
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    const rawText: string | undefined =
      data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText);
    const rawItems: any[] = Array.isArray(parsed?.items) ? parsed.items : [];

    const normalizedItems: ItemizedLineItem[] = rawItems
      .map((it, idx) => {
        const qty = Number(it?.quantity) > 0 ? Number(it.quantity) : 1;
        const amt = Number(it?.amount) > 0 ? Number(it.amount) : 0;
        const rateVal =
          Number(it?.rate) > 0
            ? Number(it.rate)
            : qty > 0 && amt > 0
            ? Number((amt / qty).toFixed(2))
            : amt;
        const unitCandidate = String(it?.unit || 'pcs').toLowerCase();
        const resolvedUnit: ItemUnit =
          matchUnitToken(unitCandidate) ||
          (['kg', 'gm', 'ltr', 'pcs', 'bag'].includes(unitCandidate)
            ? (unitCandidate as ItemUnit)
            : 'pcs');

        return {
          id: `gemini-ocr-${Date.now()}-${idx + 1}`,
          itemName: String(it?.itemName || '').trim() || (lang === 'hi' ? `सामान ${idx + 1}` : `Item ${idx + 1}`),
          quantity: qty,
          unit: resolvedUnit,
          rate: rateVal,
          amount: amt > 0 ? amt : Number((qty * rateVal).toFixed(2)),
        };
      })
      .filter((it) => it.amount > 0);

    if (normalizedItems.length === 0 && (!parsed?.grandTotal || Number(parsed.grandTotal) <= 0)) {
      return null;
    }

    const sumItems = normalizedItems.reduce((s, i) => s + i.amount, 0);
    const totalAmount = sumItems > 0 ? sumItems : Number(parsed?.grandTotal) || 0;

    if (normalizedItems.length === 0 && totalAmount > 0) {
      normalizedItems.push({
        id: `gemini-ocr-${Date.now()}-1`,
        itemName: String(parsed?.shopName || (lang === 'hi' ? 'दुकान बिल' : 'Bill Item')),
        quantity: 1,
        unit: 'pcs',
        rate: totalAmount,
        amount: totalAmount,
      });
    }

    const todayIso = new Date().toISOString().split('T')[0];
    const dateCandidate = String(parsed?.date || '').trim();
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dateCandidate) ? dateCandidate : todayIso;

    return {
      shopName:
        String(parsed?.shopName || '').trim() ||
        (lang === 'hi' ? 'शर्मा किराना स्टोर' : 'Sharma Kirana Store'),
      dateStr: validDate,
      paymentMode: String(parsed?.paymentMode || '').toUpperCase() === 'UPI' ? 'UPI' : 'CASH',
      categoryName: 'Groceries & Vegetables',
      items: normalizedItems,
      totalAmount,
    };
  } catch {
    return null;
  }
}

/**
 * Optional online Gemini 2.5 Flash assistant answer when a key is available and online;
 * returns null so the caller can fall back to the fast on-device analytics/command engine.
 */
export async function askGeminiHisabAssistant(
  question: string,
  contextSummary: string,
  lang: Language
): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const sysPrompt =
    lang === 'hi'
      ? `आप "हिसाब किताब" ऐप के स्मार्ट वित्तीय सहायक हैं। नीचे दिए गए खाते के डेटा के आधार पर संक्षिप्त और सटीक हिंदी में उत्तर दें:\n${contextSummary}`
      : `You are the smart financial assistant for "Hisab Kitab". Answer concisely and accurately based on this active Space ledger summary:\n${contextSummary}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: `${sysPrompt}\n\nUser Question: ${question}` }],
          },
        ],
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return reply || null;
  } catch {
    return null;
  }
}
