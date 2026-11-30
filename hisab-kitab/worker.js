/**
 * AntiGem Manifest V3 background service worker for Hisab-Kitab plugin.
 */

const STORAGE_KEYS = {
  STATE: 'hisab_kitab_plugin_state',
};

const DEFAULT_PLUGIN_STATE = {
  version: '1.0.0',
  defaultSpace: 'Personal',
  currency: 'INR',
  wallets: [
    { id: 'w-cash', name: 'Cash / Rokda', balance: 0 },
    { id: 'w-bank', name: 'Bank Account', balance: 0 },
    { id: 'w-upi', name: 'UPI / GPay', balance: 0 },
  ],
  recentLogs: [],
};

async function ensureInitialized() {
  if (!chrome?.storage?.local) return DEFAULT_PLUGIN_STATE;
  const existing = await chrome.storage.local.get(STORAGE_KEYS.STATE);
  if (!existing || !existing[STORAGE_KEYS.STATE]) {
    await chrome.storage.local.set({ [STORAGE_KEYS.STATE]: DEFAULT_PLUGIN_STATE });
    return DEFAULT_PLUGIN_STATE;
  }
  return existing[STORAGE_KEYS.STATE];
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(() => {
    void ensureInitialized();
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'HISAB_KITAB_GET_STATE') {
      ensureInitialized()
        .then((state) => sendResponse({ ok: true, state }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (message.type === 'HISAB_KITAB_LOG_ENTRY' && message.entry) {
      ensureInitialized()
        .then(async (state) => {
          const updated = {
            ...state,
            recentLogs: [message.entry, ...(state.recentLogs || [])].slice(0, 50),
          };
          if (chrome?.storage?.local) {
            await chrome.storage.local.set({ [STORAGE_KEYS.STATE]: updated });
          }
          sendResponse({ ok: true, state: updated });
        })
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    return false;
  });
}
