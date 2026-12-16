/**
 * Feature visibility toggles (`hisab_visible_features`) so the default Home screen stays
 * ultra-minimal while power features (Spaces, Wallets Split, Bank SMS, Monthly Budget,
 * Calendar, Recurring/EMI, Udhaar Khata) can be toggled ON/OFF anytime.
 */

export const HISAB_VISIBLE_FEATURES_KEY = 'hisab_visible_features';

export interface VisibleFeatures {
  spaces: boolean;
  walletsSplit: boolean;
  bankSms: boolean;
  monthlyBudget: boolean;
  calendar: boolean;
  recurring: boolean;
  udhaarTab: boolean;
}

export type VisibleFeatureKey = keyof VisibleFeatures;

export const DEFAULT_VISIBLE_FEATURES: VisibleFeatures = {
  spaces: false,
  walletsSplit: false,
  bankSms: false,
  monthlyBudget: false,
  calendar: false,
  recurring: false,
  udhaarTab: true,
};

export interface VisibleFeatureMeta {
  key: VisibleFeatureKey;
  labelEn: string;
  labelHi: string;
  descEn: string;
  descHi: string;
  emoji: string;
}

export const VISIBLE_FEATURE_ITEMS: VisibleFeatureMeta[] = [
  {
    key: 'spaces',
    labelEn: 'Spaces (Personal / Business)',
    labelHi: 'खाता स्पेस (घर / दुकान)',
    descEn: 'Switch between multiple khata spaces',
    descHi: 'घर और दुकान के अलग-अलग खाते बदलें',
    emoji: '📒',
  },
  {
    key: 'walletsSplit',
    labelEn: 'Wallet Split (Cash / Bank / UPI)',
    labelHi: 'वॉलेट विभाजन (नकद / बैंक / UPI)',
    descEn: 'Show Cash, Bank & UPI breakdown strip',
    descHi: 'नकद, बैंक और UPI बैलेंस अलग देखें',
    emoji: '👛',
  },
  {
    key: 'bankSms',
    labelEn: 'Bank SMS Reader',
    labelHi: 'बैंक SMS रीडर',
    descEn: 'Import bank/UPI SMS alerts quickly',
    descHi: 'बैंक व UPI SMS से तुरंत एंट्री करें',
    emoji: '💬',
  },
  {
    key: 'monthlyBudget',
    labelEn: 'Monthly Budget & Breakdown',
    labelHi: 'मासिक बजट व श्रेणी खर्च',
    descEn: 'Category spend chart & month selector',
    descHi: 'श्रेणी के अनुसार खर्च चार्ट और महीना चुनें',
    emoji: '📊',
  },
  {
    key: 'calendar',
    labelEn: 'Calendar View',
    labelHi: 'कैलेंडर व्यू',
    descEn: 'Day-by-day spending calendar',
    descHi: 'तारीख के हिसाब से रोज़ का खर्च देखें',
    emoji: '📅',
  },
  {
    key: 'recurring',
    labelEn: 'Recurring & EMI',
    labelHi: 'रिकरिंग व EMI बिल',
    descEn: 'Monthly rent, milk & EMI reminders',
    descHi: 'हर महीने के किराया, दूध व EMI रिमाइंडर',
    emoji: '🔁',
  },
  {
    key: 'udhaarTab',
    labelEn: 'Udhaar Khata Tab',
    labelHi: 'उधार खाता टैब',
    descEn: 'Show Udhaar tab in bottom bar',
    descHi: 'नीचे के बार में उधार खाता टैब दिखाएं',
    emoji: '🤝',
  },
];

let inMemoryVisibleFeatures: VisibleFeatures | null = null;

function sanitizeFeatures(raw: unknown): VisibleFeatures {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_VISIBLE_FEATURES };
  }
  const obj = raw as Partial<Record<VisibleFeatureKey, unknown>>;
  return {
    spaces: typeof obj.spaces === 'boolean' ? obj.spaces : DEFAULT_VISIBLE_FEATURES.spaces,
    walletsSplit:
      typeof obj.walletsSplit === 'boolean'
        ? obj.walletsSplit
        : DEFAULT_VISIBLE_FEATURES.walletsSplit,
    bankSms: typeof obj.bankSms === 'boolean' ? obj.bankSms : DEFAULT_VISIBLE_FEATURES.bankSms,
    monthlyBudget:
      typeof obj.monthlyBudget === 'boolean'
        ? obj.monthlyBudget
        : DEFAULT_VISIBLE_FEATURES.monthlyBudget,
    calendar:
      typeof obj.calendar === 'boolean' ? obj.calendar : DEFAULT_VISIBLE_FEATURES.calendar,
    recurring:
      typeof obj.recurring === 'boolean' ? obj.recurring : DEFAULT_VISIBLE_FEATURES.recurring,
    udhaarTab:
      typeof obj.udhaarTab === 'boolean' ? obj.udhaarTab : DEFAULT_VISIBLE_FEATURES.udhaarTab,
  };
}

export function getVisibleFeatures(): VisibleFeatures {
  if (inMemoryVisibleFeatures) {
    return { ...inMemoryVisibleFeatures };
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_VISIBLE_FEATURES_KEY);
      if (raw) {
        const parsed = sanitizeFeatures(JSON.parse(raw));
        inMemoryVisibleFeatures = parsed;
        return { ...parsed };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_VISIBLE_FEATURES };
}

export function saveVisibleFeatures(patch: Partial<VisibleFeatures>): VisibleFeatures {
  const current = getVisibleFeatures();
  const next = sanitizeFeatures({ ...current, ...patch });
  inMemoryVisibleFeatures = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISAB_VISIBLE_FEATURES_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  return { ...next };
}

export function resetVisibleFeaturesForTest(): void {
  inMemoryVisibleFeatures = null;
}
