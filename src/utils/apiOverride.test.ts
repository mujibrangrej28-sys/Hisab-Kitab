import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleVersionTap,
  getRemainingUnlockMs,
  formatCountdownMmSs,
  PROVIDER_PRESETS,
  detectProviderVisionSupport,
  sanitizeApiKey,
  isAcceptableApiKey,
  saveHisabAiConfig,
  getHisabAiConfig,
  clearHisabAiConfig,
  saveHisabAiStatus,
  getHonestAiStatusDisplay,
  resetInMemoryAiCacheForTest,
  HISAB_AI_CONFIG_KEY,
  OVERRIDE_UNLOCK_DURATION_MS,
} from './apiOverride';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };
  resetInMemoryAiCacheForTest();
  return store;
}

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
  assert.equal(t4.hint, '3 more taps to open API Settings');

  const t5 = handleVersionTap(4, 1_000_000);
  assert.equal(t5.nextTapCount, 5);
  assert.equal(t5.hint, '2 more taps to open API Settings');

  const t6 = handleVersionTap(5, 1_000_000);
  assert.equal(t6.nextTapCount, 6);
  assert.equal(t6.hint, '1 more tap to open API Settings');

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
  assert.equal(PROVIDER_PRESETS.gemini.label, 'Google Gemini (Free)');
  assert.equal(
    PROVIDER_PRESETS.gemini.baseUrl,
    'https://generativelanguage.googleapis.com/v1beta'
  );
  assert.equal(PROVIDER_PRESETS.gemini.defaultModel, 'gemini-2.5-flash');

  assert.equal(PROVIDER_PRESETS.openrouter.label, 'OpenRouter (Free)');
  assert.equal(PROVIDER_PRESETS.openrouter.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(PROVIDER_PRESETS.openrouter.defaultModel, 'openrouter/free');

  assert.equal(PROVIDER_PRESETS.custom.label, 'Custom');
  assert.equal(PROVIDER_PRESETS.custom.baseUrl, '');
  assert.equal(PROVIDER_PRESETS.custom.defaultModel, '');
});

test('detectProviderVisionSupport: accurately distinguishes Vision vs Text/Chat Only', () => {
  const gem = detectProviderVisionSupport('gemini', 'gemini-2.5-flash');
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

test('hisab_ai_config: accepts AQ./AIza.../sk-or-... keys, trims whitespace, and auto-migrates gemini-4-hydrogen to gemini-2.5-flash', () => {
  const store = installMockLocalStorage();

  assert.equal(
    sanitizeApiKey('  "AQ.Ab8RN6KrZcN7SZfiV999"  '),
    'AQ.Ab8RN6KrZcN7SZfiV999'
  );
  assert.equal(isAcceptableApiKey('AQ.Ab8RN6KrZc'), true);
  assert.equal(isAcceptableApiKey('AIzaSyTest12345'), true);
  assert.equal(isAcceptableApiKey('sk-or-v1-test123'), true);
  assert.equal(isAcceptableApiKey('short'), false);

  // Auto-migration from invalid legacy gemini-4-hydrogen in hisab_ai_config
  store.set(
    HISAB_AI_CONFIG_KEY,
    JSON.stringify({
      provider: 'gemini',
      apiKey: '  AQ.Ab8RN6KrZcN7SZfiV999  ',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-4-hydrogen',
    })
  );

  const migrated = getHisabAiConfig();
  assert.equal(migrated.provider, 'gemini');
  assert.equal(migrated.model, 'gemini-2.5-flash');
  assert.equal(migrated.apiKey, 'AQ.Ab8RN6KrZcN7SZfiV999');

  const saved = saveHisabAiConfig({
    provider: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1/',
    model: 'openrouter/free',
    apiKey: '  sk-or-v1-abc12345678  ',
  });
  assert.equal(saved.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(saved.apiKey, 'sk-or-v1-abc12345678');

  clearHisabAiConfig();
});

test('getHonestAiStatusDisplay: green Active only when key > 10 chars & last test passed, else red Not Connected', () => {
  installMockLocalStorage();

  // No key configured -> red Not Connected
  const missingStatus = getHonestAiStatusDisplay();
  assert.equal(missingStatus.connected, false);
  assert.match(missingStatus.badgeText, /^Not Connected —/);

  // Key configured but untested -> still red Not Connected
  saveHisabAiConfig({
    provider: 'gemini',
    apiKey: 'AQ.Ab8RN6KrZcN7SZfiV999',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  });
  const untestedStatus = getHonestAiStatusDisplay();
  assert.equal(untestedStatus.connected, false);
  assert.match(untestedStatus.badgeText, /^Not Connected —/);

  // Test passed -> green Active
  saveHisabAiStatus({
    status: 'active',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    checkedAt: Date.now(),
  });
  const activeStatus = getHonestAiStatusDisplay();
  assert.equal(activeStatus.connected, true);
  assert.equal(activeStatus.badgeText, 'Active (Google Gemini · gemini-2.5-flash)');

  // Test failed -> red Not Connected with exact error
  saveHisabAiStatus({
    status: 'error',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    errorMessage: 'HTTP 401: API key not valid',
    checkedAt: Date.now(),
  });
  const errorStatus = getHonestAiStatusDisplay();
  assert.equal(errorStatus.connected, false);
  assert.equal(errorStatus.badgeText, 'Not Connected — HTTP 401: API key not valid');

  clearHisabAiConfig();
});
