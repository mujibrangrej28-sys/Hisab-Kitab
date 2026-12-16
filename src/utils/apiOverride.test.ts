import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_APK_GEMINI_MODEL,
  BUILT_IN_DEFAULT_AI_CONFIG,
  HISAB_AI_CONFIG_KEY,
  HISAB_OVERRIDE_EXPIRES_AT_KEY,
  LEGACY_API_OVERRIDE_CONFIG_KEY,
  OVERRIDE_UNLOCK_DURATION_MS,
  PROVIDER_PRESETS,
  normalizeAiModel,
  getHisabAiConfig,
  saveHisabAiConfig,
  resetHisabAiToDefault,
  saveHisabAiStatus,
  setServerGeminiConfigured,
  getHonestAiStatusDisplay,
  handleVersionTap,
  getRemainingUnlockMs,
  formatCountdownMmSs,
  detectProviderVisionSupport,
  setNativePlatformForTest,
  resetInMemoryAiCacheForTest,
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

test('hisab_ai_config: defaults to gemini-4-hydrogen on Web Preview, gemini-3.5-flash-lite on Capacitor Native, and migrates deprecated models', () => {
  const store = installMockLocalStorage();

  // Web Preview default
  setNativePlatformForTest(false);
  const fallback = getHisabAiConfig();
  assert.equal(fallback.provider, BUILT_IN_DEFAULT_AI_CONFIG.provider);
  assert.equal(fallback.baseUrl, PROVIDER_PRESETS.gemini.baseUrl);
  assert.equal(fallback.model, DEFAULT_GEMINI_MODEL);
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-4-hydrogen');
  assert.equal('apiKey' in fallback, false);

  // Capacitor Native APK default
  setNativePlatformForTest(true);
  const nativeFallback = getHisabAiConfig();
  assert.equal(nativeFallback.provider, 'gemini');
  assert.equal(nativeFallback.model, DEFAULT_APK_GEMINI_MODEL);
  assert.equal(DEFAULT_APK_GEMINI_MODEL, 'gemini-3.5-flash-lite');

  setNativePlatformForTest(false);

  // Normalization strips models/ prefix and upgrades legacy deprecated models
  assert.equal(normalizeAiModel('gemini', 'models/gemini-3.5-flash-lite'), 'gemini-3.5-flash-lite');
  assert.equal(normalizeAiModel('gemini', 'gemini-1.5-flash'), 'gemini-4-hydrogen');
  assert.equal(normalizeAiModel('gemini', 'gemini-2.0-flash'), 'gemini-4-hydrogen');
  assert.equal(normalizeAiModel('gemini', 'gemini-pro'), 'gemini-4-hydrogen');

  // Legacy override config record is cleaned up and model is auto-migrated
  store.set(LEGACY_API_OVERRIDE_CONFIG_KEY, JSON.stringify({ model: 'old-model' }));
  store.set(HISAB_OVERRIDE_EXPIRES_AT_KEY, String(Date.now() + 60000));
  store.set(
    HISAB_AI_CONFIG_KEY,
    JSON.stringify({
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.0-flash',
    })
  );

  const migrated = getHisabAiConfig();
  assert.equal(migrated.provider, 'gemini');
  assert.equal(migrated.baseUrl, PROVIDER_PRESETS.gemini.baseUrl);
  assert.equal(migrated.model, 'gemini-4-hydrogen');
  assert.equal(store.has(LEGACY_API_OVERRIDE_CONFIG_KEY), false);

  // Save OpenRouter preset & reset back to default
  const savedOr = saveHisabAiConfig({
    provider: 'openrouter',
    baseUrl: PROVIDER_PRESETS.openrouter.baseUrl,
    model: 'google/gemini-2.5-flash',
  });
  assert.equal(savedOr.provider, 'openrouter');
  assert.equal(savedOr.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(savedOr.model, 'google/gemini-2.5-flash');

  const restored = resetHisabAiToDefault();
  assert.equal(restored.provider, 'gemini');
  assert.equal(restored.model, 'gemini-4-hydrogen');
});

test('7-tap secret unlock, 10-minute countdown timer, and provider capability detection', () => {
  const t0 = 1_700_000_000_000;
  let count = 0;

  // Taps 1-3: silent
  for (let i = 0; i < 3; i++) {
    const out = handleVersionTap(count, t0);
    assert.equal(out.unlocked, false);
    assert.equal(out.hint, null);
    count = out.nextTapCount;
  }

  // Taps 4-6: hint shown
  for (let i = 0; i < 3; i++) {
    const out = handleVersionTap(count, t0);
    assert.equal(out.unlocked, false);
    assert.ok(out.hint?.includes('more tap'));
    count = out.nextTapCount;
  }

  // Tap 7: unlocks for 10 minutes & resets tap counter
  const seventh = handleVersionTap(count, t0);
  assert.equal(seventh.unlocked, true);
  assert.equal(seventh.nextTapCount, 0);
  assert.equal(seventh.expiresAt, t0 + OVERRIDE_UNLOCK_DURATION_MS);

  const remStart = getRemainingUnlockMs(seventh.expiresAt, t0);
  assert.equal(formatCountdownMmSs(remStart), '10:00');
  const remExpired = getRemainingUnlockMs(seventh.expiresAt, t0 + OVERRIDE_UNLOCK_DURATION_MS + 1);
  assert.equal(remExpired, 0);
  assert.equal(formatCountdownMmSs(remExpired), '00:00');

  assert.equal(detectProviderVisionSupport('gemini', 'gemini-3.5-flash-lite').supportsVision, true);
  assert.equal(detectProviderVisionSupport('openrouter', 'qwen/qwen2.5-vl-72b').supportsVision, true);
  assert.equal(detectProviderVisionSupport('custom', 'llama-3.1-8b-instant').supportsVision, false);
});

test('getHonestAiStatusDisplay: turns green Ready/Active whenever either Server route OR Direct client route succeeds', () => {
  installMockLocalStorage();
  setNativePlatformForTest(false);

  // Default ready state
  const readyStatus = getHonestAiStatusDisplay();
  assert.equal(readyStatus.connected, true);
  assert.equal(readyStatus.badgeText, 'Ready (Server Gemini · gemini-4-hydrogen)');

  // Server missing GEMINI_API_KEY and no active test -> Not Connected
  setServerGeminiConfigured(false);
  const missingServerStatus = getHonestAiStatusDisplay();
  assert.equal(missingServerStatus.connected, false);
  assert.match(missingServerStatus.badgeText, /^Not Connected — Server GEMINI_API_KEY not configured/);

  // Direct client route succeeded (even if server is unavailable/unconfigured) -> Green Active
  saveHisabAiConfig({ model: 'gemini-3.5-flash-lite' });
  saveHisabAiStatus({
    status: 'active',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    checkedAt: Date.now(),
    routeMode: 'direct',
  });
  const directActive = getHonestAiStatusDisplay();
  assert.equal(directActive.connected, true);
  assert.equal(directActive.badgeText, 'Active (Google Gemini · gemini-3.5-flash-lite)');

  // Server configured + test passed -> Green Active
  setServerGeminiConfigured(true);
  saveHisabAiStatus({
    status: 'active',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    checkedAt: Date.now(),
    routeMode: 'server',
  });
  const activeStatus = getHonestAiStatusDisplay();
  assert.equal(activeStatus.connected, true);
  assert.equal(activeStatus.badgeText, 'Active (Server Gemini · gemini-3.5-flash-lite)');

  // Test failed -> Not Connected with error message
  saveHisabAiStatus({
    status: 'error',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    errorMessage: 'HTTP 503: Upstream unavailable',
    checkedAt: Date.now(),
  });
  const errorStatus = getHonestAiStatusDisplay();
  assert.equal(errorStatus.connected, false);
  assert.equal(errorStatus.badgeText, 'Not Connected — HTTP 503: Upstream unavailable');

  resetHisabAiToDefault();
});
