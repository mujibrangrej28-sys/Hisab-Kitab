---
name: hisab-kitab-enterprise-developer
description: Complete Enterprise Developer Handover Skill, Architecture Blueprint, Source Code Map, and Troubleshooting Guide (क्या-क्या एरर आए और क्या करें) for the "Hisab Kitab" (हिसाब किताब) Offline-First Family & Kirana Ledger Web + Capacitor Android App.
---

# Hisab Kitab (हिसाब किताब) — Enterprise Developer Skill & Troubleshooting Guide

Use this skill whenever inspecting, deploying, debugging, or extending the **Hisab Kitab** application in Google Cloud / Google Enterprise / Vertex AI, Web (Express + Vite React SPA), or Capacitor Android APK environments.

---

## 1. Architecture & Complete Source Code Map (पूरा सोर्स कोड स्ट्रक्चर)

```text
hisab-kitab/
├── package.json                         # Scripts ("dev": "tsx server.ts", "build": "vite build", "start": "node server.ts")
├── vite.config.ts                       # Vite + React + Tailwind v4 + VitePWA configuration
├── capacitor.config.json                # Capacitor Android config (appId: com.hisabkitab.app, webDir: dist)
├── server.ts                            # Express + WebSocket server (/api/gemini/generate, /api/gemini/stream, /api/gemini/live, /api/developer/source-bundle)
├── index.html                           # HTML entry point
├── .env.example                         # Environment variable template (GEMINI_API_KEY, VITE_GEMINI_API_KEY)
├── .github/workflows/build-apk.yml      # GitHub Actions CI/CD workflow for building signed/debug Android APK
├── SKILL.md                             # This Enterprise Developer Skill & Troubleshooting Guide
└── src/
    ├── main.tsx                         # React DOM root mount
    ├── App.tsx                          # Master state controller (Simple vs Professional Mode, Spaces, Wallets, Modals)
    ├── index.css                        # Tailwind CSS v4 (@import "tailwindcss";)
    ├── types/
    │   └── index.ts                     # TypeScript interfaces (Transaction, ItemizedLineItem, ItemUnit, Wallet, Category, Workspace)
    ├── db/
    │   ├── storage.ts                   # Offline-first LocalStorageDB with ₹0 initial wallets & multi-space isolation
    │   └── storage.test.ts              # Unit tests for storage, spaces, and ₹0 reset
    ├── utils/
    │   ├── geminiClient.ts              # Multi-endpoint Gemini Vision & Chat client (OpenAI-compat + SSE + REST + Server Proxy)
    │   ├── localHisabAI.ts              # Offline Hindi/Hinglish NLP parser, receipt text parser & gm/ml vs kg/ltr rate math
    │   ├── localHisabAI.test.ts         # Unit tests for NLP & gram/kilogram rate math
    │   ├── imageCompressor.ts           # HTML5 Canvas receipt compressor (960px @ 0.78 JPEG quality for sharp handwriting OCR)
    │   ├── mathEval.ts                  # Safe inline calculator expression evaluator (e.g. 50+120+30)
    │   ├── nlpParser.ts                 # Indian Bank / UPI SMS regex parser & Hinglish fallback parser
    │   ├── voiceInput.ts                # Hybrid Voice Recognition (Capacitor Native Speech -> Web Speech API)
    │   ├── googleDriveSync.ts           # Google Drive AppData OAuth 2.0 backup & restore engine
    │   ├── archiveManager.ts            # .zip & .bak encrypted snapshot export/import using JSZip
    │   └── formatters.ts                # Indian numbering system (₹1,23,456) & date formatters
    └── components/
        ├── OcrReceiptModal.tsx          # Smart AI Bill Scanner & Editable Itemized Review Modal
        ├── SimpleModeView.tsx           # Simple Mode (सरल मोड) 2-tab interface (🏠 हिसाब & 🤝 उधार खाता)
        ├── SyncBackupModal.tsx          # Settings, AI Model Test, Google Drive Sync, PIN Lock & Source Code ZIP Export
        ├── Header.tsx                   # Top navigation bar with Book & Pen logo, Language toggle, Report & Settings
        ├── BrandLogo.tsx                # Custom SVG Book & Pen (बही-खाता और कलम) brand logo
        ├── AskAiChatModal.tsx           # Conversational Hisab AI Assistant
        ├── VoiceAiOverlay.tsx           # Voice command overlay for spoken Hindi/Hinglish entries
        ├── UdhaarKhataView.tsx          # Lending/Borrowing (उधार लेना/देना) ledger with WhatsApp reminder links
        ├── FamilyKhataView.tsx          # Family member spending breakdown
        ├── ReportModal.tsx              # Shop-wise (दुकान अनुसार) & Item-wise (सामान अनुसार) spending summary
        ├── BiometricModal.tsx           # Fingerprint / Face / 4-digit PIN lock screen
        └── ...                          # Supporting modals (QuickAddModal, BankSmsModal, ManageSpacesModal, etc.)
```

---

## 2. All Errors Encountered & Exact Fixes (क्या-क्या एरर आए और उन्हें कैसे ठीक किया गया)

When migrating or maintaining this app in Google Enterprise, Cloud Run, or Android APK builds, watch out for these **7 critical issues and their exact solutions**:

### Error 1: `models/gemini-2.5-flash is no longer available` OR Model Not Found (`HTTP 404`)
- **क्या समस्या आई (Cause):**
  Different Google environments support different model aliases. Standard consumer API keys (`AIza...`) support `gemini-2.5-flash` and `gemini-2.0-flash`, whereas Google AI Studio / Enterprise internal proxy environments may require `gemini-3.1-flash-lite`, `gemini-3-flash-preview`, or `gemini-4-hydrogen`.
- **क्या समाधान किया गया (Fix in `src/utils/geminiClient.ts` & `server.ts`):**
  - Never hardcode a single model ID.
  - On the **Server (`server.ts`)**, `getServerModelsToTry()` iterates through `['gemini-3.1-flash-lite', 'gemini-3-flash-preview', 'gemini-4-hydrogen']`.
  - On the **Client/APK (`src/utils/geminiClient.ts`)**, when a user's `AIza...` key is present, it tries `['gemini-2.5-flash', 'gemini-2.0-flash']` across OpenAI-compatible, SSE, and REST endpoints, then falls back to the server endpoints (`/api/gemini/generate` and `/api/gemini/stream`).

---

### Error 2: `HTTP 400 (INVALID_ARGUMENT): PROXY_GENERATION_DISABLED: generateContent is not supported` & `HTTP 403: ACCESS_TOKEN_SCOPE_INSUFFICIENT`
- **क्या समस्या आई (Cause):**
  1. In browser preview environments, a Service Worker or fetch proxy intercepts URLs containing `:generateContent` and blocks them with `PROXY_GENERATION_DISABLED`.
  2. If `process.env.GEMINI_API_KEY` (an internal proxy token) is prioritized ahead of the user's real `AIzaSy...` key in browser code, direct REST calls fail.
- **क्या समाधान किया गया (Fix in `src/utils/geminiClient.ts` & `server.ts`):**
  - All server-managed `@google/genai` SDK calls run inside `server.ts` on the backend (`/api/gemini/generate`, `/api/gemini/stream`, `/api/gemini/live`) with `httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }`.
  - For direct client/APK calls using an `AIza...` key, `callGeminiVisionAndChat` calls Google's official **OpenAI-compatible endpoint** (`https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` with `Authorization: Bearer ${apiKey}`) FIRST, followed by SSE streaming (`:streamGenerateContent?alt=sse`), bypassing any `:generateContent` URL blocker.

---

### Error 3: `HTTP 408: Request Timed Out` / Infinite Loading Spinner in Bill Scanner
- **क्या समस्या आई (Cause):**
  1. Uploading raw 4 MB – 8 MB camera photos over mobile networks caused requests to hang for >30 seconds.
  2. Running `fetch` or `XMLHttpRequest` inside an inline `Blob` Web Worker (`blob:https://...`) failed inside sandboxed iframes because the Service Worker could not intercept `blob:` origins, causing `HTTP 408: Worker XHR timed out`.
  3. Firing `Promise.any` with 4 concurrent vision models on the server caused proxy rate-limiting/queuing delays (~17 seconds).
- **क्या समाधान किया गया (Fix):**
  - **Deleted the Blob Web Worker completely**; all `fetch` calls run on the main thread with an `AbortController` and a clean **1-Tap `✕ Cancel Scan` (`रोकें`)** button.
  - **Client-side Canvas Compression (`src/utils/imageCompressor.ts`):** Resizes bill photos to **`960px` max dimension at `0.78` JPEG quality (~50–65 KB)** before upload—fast enough to upload in under 1 second while keeping handwritten strokes crisp.
  - **Sequential Model Execution on Server (`server.ts`):** Calls `gemini-3.1-flash-lite` first without concurrent model contention so vision scans complete in **~1.5 to 2.5 seconds**.

---

### Error 4: Hardcoded Fallback Cheat & Prompt Contamination (`500` vs `400`, `10` vs `90`, `₹830`)
- **क्या समस्या आई (Cause):**
  Previously, the OCR prompt included specific example items (`शक्कर 300`, `नमकीन 500`, `चीज 20`, `चाय बजाज 10`). When a real handwritten bill with those item names but different prices (`300`, `400`, `20`, `90` = `₹810`) was uploaded, the vision model copied `500` and `10` from the prompt examples instead of reading `400` and `90` from the image pixels!
- **क्या समाधान किया गया (Fix in `src/utils/geminiClient.ts`):**
  - **Strictly Zero Hardcoded Examples:** Never put specific grocery item names or example prices inside the vision prompt or fallback code.
  - **Handwritten Digit Rules in Prompt:** Explicitly instructs the model to:
    1. Treat left-column boxed/bracketed numbers before `|` as the line's **Total Price (`amount` in ₹)**.
    2. Distinguish handwritten **`90`** (closed top loop on `9`) from **`10`** (straight vertical stroke `1`), and **`400`** (open/crossed `4`) from **`500`** in both English and Devanagari (`०-९`) numerals.
    3. Parse handwritten mixed fractions (`2 ½ kg`, `2 1/2 kg`, `2 2/2 kg` $\rightarrow$ `quantity: 2.5, unit: "kg"`, and `500g` $\rightarrow$ `quantity: 500, unit: "gm"`).

---

### Error 5: Broken Gram (`gm`) & Milliliter (`ml`) vs Kilogram (`kg`) Rate Math
- **क्या समस्या आई (Cause):**
  When an item had `Qty: 500`, `Unit: gm`, and `Price: ₹400`, naive math (`price / qty` or `rate = price`) either showed `Rate = ₹0.8` or `Rate = ₹400`, and editing `Rate` multiplied `500 * 400 = ₹2,00,000`!
- **क्या समाधान किया गया (Fix in `src/utils/localHisabAI.ts` & `src/components/OcrReceiptModal.tsx`):**
  - Implemented `getEffectiveQuantity(qty, unit)`:
    - Returns `qty / 1000` when `unit === 'gm' || unit === 'ml'` (`500 gm = 0.5 kg`, `250 gm = 0.25 kg`).
    - Returns `qty` for `'kg' | 'ltr' | 'pcs' | 'bag'`.
  - `calculateRateFromPrice(price, qty, unit)` $\rightarrow$ `+(price / effectiveQty).toFixed(2)` (so `500 gm` costing `₹400` automatically shows **`Rate (₹/kg) = 800`**).
  - `calculatePriceFromRate(rate, qty, unit)` $\rightarrow$ `Math.round(rate * effectiveQty)` (so `500 gm` at **`Rate (₹/kg) = 800`** automatically calculates **`Price (₹) = 400`**).
  - Dynamic column header (`getRateColumnLabel`): displays **`Rate (₹/kg)`** for `kg`/`gm`, **`Rate (₹/Ltr)`** for `ltr`/`ml`, and **`Rate (₹/Pc)`** otherwise.

---

### Error 6: Android WebView Camera vs Gallery Picker Bug (`capture="environment"`)
- **क्या समस्या आई (Cause):**
  In Android WebView / Capacitor, adding `capture="environment"` to a single `<input type="file" accept="image/*" />` forces the rear camera open and prevents the user from choosing an existing bill photo from the Gallery.
- **क्या समाधान किया गया (Fix in `OcrReceiptModal.tsx` & `SimpleModeView.tsx`):**
  - Created **two separate hidden `<input type="file">` elements** wired to two separate side-by-side buttons:
    1. **📷 Take Photo (`कैमरे से फोटो लें`):** `<input ref={cameraInputRef} type="file" accept="image/*" capture="environment" />`
    2. **🖼️ Choose Gallery (`गैलरी से चुनें`):** `<input ref={galleryInputRef} type="file" accept="image/*" />` (strictly WITHOUT `capture`).
  - Always reset `e.target.value = ''` immediately inside `onChange` so selecting the same photo twice always fires the handler.

---

### Error 7: GitHub Actions Android APK Secret Injection (`.github/workflows/build-apk.yml`)
- **क्या समस्या आई (Cause):**
  Vite strips environment variables that do not start with `VITE_` during `npm run build`, so `GEMINI_API_KEY` stored in GitHub Actions Secrets was missing inside the compiled Android APK.
- **क्या समाधान किया गया (Fix in `.github/workflows/build-apk.yml`):**
  - Before `npm run build`, write `.env.production` containing both `GEMINI_API_KEY` and `VITE_GEMINI_API_KEY` from `${{ secrets.GEMINI_API_KEY }}` so Vite embeds `import.meta.env.VITE_GEMINI_API_KEY` into the APK bundle.

---

## 3. How to Run, Test & Build (डेवलपर कमांड्स)

1. **Install Dependencies:**
   ```bash
   npm install
   ```
2. **Configure Environment (`.env`):**
   ```env
   GEMINI_API_KEY=AIzaSyYourRealKeyHere
   VITE_GEMINI_API_KEY=AIzaSyYourRealKeyHere
   ```
3. **Run Full-Stack Development Server (Port 3000):**
   ```bash
   npm run dev
   ```
4. **Run Unit Tests (22 Tests for Storage, NLP & Gram/Kg Math):**
   ```bash
   npx tsx --test src/utils/localHisabAI.test.ts src/utils/nlpParser.test.ts src/utils/mathEval.test.ts src/db/storage.test.ts
   ```
5. **Type-Check & Production Build:**
   ```bash
   npm run lint
   npm run build
   ```
6. **Build Capacitor Android APK:**
   ```bash
   npm run build
   npx cap sync android
   cd android && ./gradlew assembleDebug
   ```
