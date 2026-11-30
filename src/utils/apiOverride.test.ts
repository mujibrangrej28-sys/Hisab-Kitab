import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleVersionTap,
  getRemainingUnlockMs,
  formatCountdownMmSs,
  PROVIDER_PRESETS,
  detectProviderVisionSupport,
  sanitizeApiKey,
  saveApiOverrideConfig,
  getApiOverrideConfig,
  clearApiOverrideConfig,
  OVERRIDE_UNLOCK_DURATION_MS,
} from './apiOverride';

test('handleVersionTap: silent for taps 1-3, hint from tap 4, unlocks & resets on tap 7', () => {
  const t1 = handleVersionTap(0, 1_000_000);
  assert.equal(t1.nextTapCount, 1);
  assert.equal(t1.unlocked, false);
  assert.equal(t1.hint, null);

  const t3 = handleVersionTap(2, 1_000_000);
  assert.equal(t3.nextTapCount, 3);
  assert.equal(t3.unlocked, false);
  assert.equal(t3.hint, null);

  const t4 = handleVersionTap(3, 1_000_000);
  assert.equal(t4.nextTapCount, 4);
  assert.equal(t4.unlocked, false);
  assert.equal(t4.hint, '3 more taps to unlock API Override');

  const t5 = handleVersionTap(4, 1_000_000);
  assert.equal(t5.nextTapCount, 5);
  assert.equal(t5.hint, '2 more taps to unlock API Override');

  const t6 = handleVersionTap(5, 1_000_000);
  assert.equal(t6.nextTapCount, 6);
  assert.equal(t6.hint, '1 more tap to unlock API Override');

  const t7 = handleVersionTap(6, 1_000_000);
  assert.equal(t7.nextTapCount, 0);
  assert.equal(t7.unlocked, true);
  assert.equal(t7.expiresAt, 1_000_000 + OVERRIDE_UNLOCK_DURATION_MS);
  assert.equal(t7.hint, null);
});

test('10-minute timer countdown and auto-lock expiry math', () => {
  const start = 5_000_000;
  const expiresAt = start + 600_000;

  assert.equal(getRemainingUnlockMs(expiresAt, start), 600_000);
  assert.equal(formatCountdownMmSs(600_000), '10:00');
  assert.equal(formatCountdownMmSs(599_000), '09:59');
  assert.equal(formatCountdownMmSs(61_000), '01:01');
  assert.equal(formatCountdownMmSs(500), '00:01');
  assert.equal(formatCountdownMmSs(0), '00:00');

  assert.equal(getRemainingUnlockMs(expiresAt, expiresAt), 0);
  assert.equal(getRemainingUnlockMs(expiresAt, expiresAt + 5000), 0);
  assert.equal(getRemainingUnlockMs(null, start), 0);
});

test('PROVIDER_PRESETS: Google Gemini Free, OpenRouter Free, and Custom defaults match specification', () => {
  assert.equal(PROVIDER_PRESETS.google_gemini.label, 'Google Gemini (Free)');
  assert.equal(
    PROVIDER_PRESETS.google_gemini.baseUrl,
    'https://generativelanguage.googleapis.com/v1beta'
  );
  assert.equal(PROVIDER_PRESETS.google_gemini.defaultModel, 'gemini-2.5-flash');

  assert.equal(PROVIDER_PRESETS.openrouter.label, 'OpenRouter (Free)');
  assert.equal(PROVIDER_PRESETS.openrouter.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(PROVIDER_PRESETS.openrouter.defaultModel, 'openrouter/free');

  assert.equal(PROVIDER_PRESETS.custom.label, 'Custom');
  assert.equal(PROVIDER_PRESETS.custom.baseUrl, '');
  assert.equal(PROVIDER_PRESETS.custom.defaultModel, '');
});

test('detectProviderVisionSupport: accurately distinguishes Vision vs Text/Chat Only', () => {
  const gem = detectProviderVisionSupport('google_gemini', 'gemini-2.5-flash');
  assert.equal(gem.supportsVision, true);
  assert.match(gem.badgeText, /Vision/i);

  const orFree = detectProviderVisionSupport('openrouter', 'openrouter/free');
  assert.equal(orFree.supportsVision, false);
  assert.match(orFree.badgeText, /Text\/Chat Only/i);

  const orVision = detectProviderVisionSupport(
    'openrouter',
    'qwen/qwen2.5-vl-72b-instruct:free'
  );
  assert.equal(orVision.supportsVision, true);
  assert.match(orVision.badgeText, /Vision/i);

  const customText = detectProviderVisionSupport('custom', 'llama-3.3-70b');
  assert.equal(customText.supportsVision, false);

  const customVision = detectProviderVisionSupport('custom', 'gpt-4o-mini');
  assert.equal(customVision.supportsVision, true);
});

test('sanitizeApiKey & saveApiOverrideConfig: preserves AQ. and AIza... keys and trims whitespace', () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };

  assert.equal(
    sanitizeApiKey('  "AQ.Ab8RN6KrZcN7SZfiV999"  '),
    'AQ.Ab8RN6KrZcN7SZfiV999'
  );

  const saved = saveApiOverrideConfig({
    enabled: true,
    provider: 'google_gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/',
    model: 'gemini-2.5-flash',
    apiKey: '  AQ.Ab8RN6KrZcN7SZfiV999  ',
  });

  assert.equal(saved.enabled, true);
  assert.equal(saved.baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
  assert.equal(saved.model, 'gemini-2.5-flash');
  assert.equal(saved.apiKey, 'AQ.Ab8RN6KrZcN7SZfiV999');
  assert.equal(store.get('hisab_gemini_model'), 'gemini-2.5-flash');

  const loaded = getApiOverrideConfig();
  assert.ok(loaded);
  assert.equal(loaded.apiKey, 'AQ.Ab8RN6KrZcN7SZfiV999');

  clearApiOverrideConfig();
});
