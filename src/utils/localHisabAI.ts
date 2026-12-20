import {
  ItemUnit,
  ItemizedLineItem,
  Language,
  ParsedHinglishResult,
  Transaction,
  TransactionType,
} from '../types';

/**
 * 100% Offline Lightweight Hinglish, Hindi (Devanagari) & English NLP + Receipt Parser
 * Zero external API keys or internet required.
 */

export const UNIT_OPTIONS: {
  value: ItemUnit;
  labelHi: string;
  labelEn: string;
  shortHi: string;
  shortEn: string;
}[] = [
  { value: 'kg', labelHi: 'किलो', labelEn: 'kg (Kilo)', shortHi: 'किलो', shortEn: 'kg' },
  { value: 'gm', labelHi: 'ग्राम', labelEn: 'gm (Gram)', shortHi: 'ग्राम', shortEn: 'gm' },
  { value: 'ltr', labelHi: 'लीटर', labelEn: 'Ltr (Litre)', shortHi: 'लीटर', shortEn: 'Ltr' },
  { value: 'ml', labelHi: 'मिली', labelEn: 'ml (Millilitre)', shortHi: 'मिली', shortEn: 'ml' },
  {
    value: 'pcs',
    labelHi: 'नग / पीस',
    labelEn: 'Pcs (Piece)',
    shortHi: 'नग',
    shortEn: 'Pcs',
  },
  {
    value: 'pkt',
    labelHi: 'पैकेट',
    labelEn: 'Pkt / पैकेट',
    shortHi: 'पैकेट',
    shortEn: 'pkt',
  },
  {
    value: 'bag',
    labelHi: 'बोरी / दर्जन',
    labelEn: 'Bag / Dozen',
    shortHi: 'बोरी',
    shortEn: 'Bag',
  },
];

export function formatUnitShort(unit: ItemUnit | undefined, lang: Language): string {
  const found = UNIT_OPTIONS.find((u) => u.value === (unit || 'pcs'));
  if (!found) return lang === 'hi' ? 'नग' : 'Pcs';
  return lang === 'hi' ? found.shortHi : found.shortEn;
}

/**
 * Converts quantity to base unit (kg / Ltr) when unit is 'gm' or 'ml':
 * - 500 gm -> 0.5 kg
 * - 250 gm -> 0.25 kg
 * - 500 ml -> 0.5 Ltr
 * - All other units ('kg', 'ltr', 'pcs', 'bag') -> qty as-is
 */
export function getEffectiveQuantity(qty: number, unit: ItemUnit): number {
  const cleanQty = Number(qty);
  if (!Number.isFinite(cleanQty) || cleanQty <= 0) return 0;
  if (unit === 'gm' || unit === 'ml') {
    return cleanQty / 1000;
  }
  return cleanQty;
}

/**
 * Calculates per-kg / per-Ltr / per-piece Rate (₹) from Total Line Price (₹) and Quantity + Unit:
 * - e.g. 500 gm costing ₹400 -> 400 / 0.5 = ₹800/kg
 * - e.g. 500 gm costing ₹500 -> 500 / 0.5 = ₹1000/kg
 * - e.g. 2.5 kg costing ₹300 -> 300 / 2.5 = ₹120/kg
 */
export function calculateRateFromPrice(
  price: number,
  qty: number,
  unit: ItemUnit
): number {
  const cleanPrice = Number(price);
  const effQty = getEffectiveQuantity(qty, unit);
  if (!Number.isFinite(cleanPrice) || cleanPrice <= 0 || effQty <= 0) return 0;
  return +(cleanPrice / effQty).toFixed(2);
}

/**
 * Calculates Total Line Price (₹) from per-kg / per-Ltr / per-piece Rate (₹) and Quantity + Unit:
 * - e.g. 500 gm at Rate ₹800/kg -> Math.round(800 * 0.5) = ₹400
 * - e.g. 2.5 kg at Rate ₹120/kg -> Math.round(120 * 2.5) = ₹300
 */
export function calculatePriceFromRate(
  rate: number,
  qty: number,
  unit: ItemUnit
): number {
  const cleanRate = Number(rate);
  const effQty = getEffectiveQuantity(qty, unit);
  if (!Number.isFinite(cleanRate) || cleanRate <= 0 || effQty <= 0) return 0;
  return Math.round(cleanRate * effQty);
}

/**
 * Dynamic label for the Rate input column based on unit:
 * - 'kg' or 'gm' -> 'Rate (₹/kg)'
 * - 'ltr' or 'ml' -> 'Rate (₹/Ltr)'
 * - 'pcs' or 'bag' -> 'Rate (₹/Pc)'
 */
export function getRateColumnLabel(unit: ItemUnit, _lang: Language = 'en'): string {
  if (unit === 'kg' || unit === 'gm') return 'Rate (₹/kg)';
  if (unit === 'ltr' || unit === 'ml') return 'Rate (₹/Ltr)';
  if (unit === 'pkt') return 'Rate (₹/Pkt)';
  return 'Rate (₹/Pc)';
}

export function normalizeDevanagariDigits(str: string): string {
  return str.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
}

/**
 * Converts Hindi & Hinglish spoken number words and fractional idioms into digits before parsing:
 * - "पाव भर" / "एक पाव" / "pao bhar" -> "250 gm"
 * - "आधा किलो" / "aadha kilo" / "adha kilo" -> "0.5 kg"
 * - "डेढ़ किलो" / "dedh kilo" -> "1.5 kg"
 * - "ढाई किलो" / "dhai kilo" -> "2.5 kg"
 * - "सवा सौ" -> "125", "डेढ़ सौ" -> "150", "ढाई सौ" -> "250", "पांच सौ" -> "500", "हजार" -> "1000"
 * - "एक"=1 ... "सौ"=100
 */
export function convertHindiSpokenNumbersToDigits(input: string): string {
  let s = normalizeDevanagariDigits(input);

  // 1. Fractional weight/volume idioms (must run before standalone number words)
  const fractionalIdioms: [RegExp, string][] = [
    [/(?:एक\s+पाव|पाव\s+भर|ek\s+pao|pao\s+bhar|pav\s+bhar)/gi, '250 gm'],
    [/(?:आधा\s+किलो|aadha\s+kilo|adha\s+kilo|aadha\s+kg|adha\s+kg)/gi, '0.5 kg'],
    [/(?:आधा\s+लीटर|aadha\s+lit(?:er|re)|adha\s+lit(?:er|re)|aadha\s+ltr)/gi, '0.5 ltr'],
    [/(?:सवा\s+किलो|sawa\s+kilo|sava\s+kilo|sawa\s+kg)/gi, '1.25 kg'],
    [/(?:डेढ़\s+किलो|dedh\s+kilo|dedh\s+kg)/gi, '1.5 kg'],
    [/(?:डेढ़\s+लीटर|dedh\s+lit(?:er|re)|dedh\s+ltr)/gi, '1.5 ltr'],
    [/(?:ढाई\s+किलो|dhai\s+kilo|dhaai\s+kilo|dhai\s+kg)/gi, '2.5 kg'],
    [/(?:ढाई\s+लीटर|dhai\s+lit(?:er|re)|dhai\s+ltr)/gi, '2.5 ltr'],
    [/(?:साढ़े\s+तीन\s+किलो|sadhe\s+teen\s+kilo)/gi, '3.5 kg'],
  ];

  for (const [pattern, replacement] of fractionalIdioms) {
    s = s.replace(pattern, replacement);
  }

  // 2. Compound rupee / hundred / thousand idioms
  const compoundAmounts: [RegExp, string][] = [
    [/(?:सवा\s+सौ|sawa\s+sau|sava\s+sau)/gi, '125'],
    [/(?:डेढ़\s+सौ|dedh\s+sau)/gi, '150'],
    [/(?:ढाई\s+सौ|dhai\s+sau|dhaai\s+sau)/gi, '250'],
    [/(?:साढ़े\s+तीन\s+सौ|sadhe\s+teen\s+sau)/gi, '350'],
    [/(?:साढ़े\s+चार\s+सौ|sadhe\s+char\s+sau)/gi, '450'],
    [/(?:डेढ़\s+हजार|डेढ़\s+हज़ार|dedh\s+hazar|dedh\s+hazaar)/gi, '1500'],
    [/(?:ढाई\s+हजार|ढाई\s+हज़ार|dhai\s+hazar|dhai\s+hazaar)/gi, '2500'],
  ];

  for (const [pattern, replacement] of compoundAmounts) {
    s = s.replace(pattern, replacement);
  }

  // 3. Map single Hindi/Hinglish number words to numeric values
  const wordToNum: Record<string, number> = {
    एक: 1,
    ek: 1,
    दो: 2,
    do: 2,
    तीन: 3,
    teen: 3,
    चार: 4,
    char: 4,
    chaar: 4,
    पांच: 5,
    पाँच: 5,
    panch: 5,
    paanch: 5,
    छह: 6,
    छः: 6,
    chhah: 6,
    cheh: 6,
    सात: 7,
    saat: 7,
    sat: 7,
    आठ: 8,
    aath: 8,
    नौ: 9,
    nau: 9,
    दस: 10,
    das: 10,
    dus: 10,
    ग्यारह: 11,
    gyarah: 11,
    बारह: 12,
    barah: 12,
    तेरह: 13,
    terah: 13,
    चौदह: 14,
    chaudah: 14,
    पंद्रह: 15,
    पन्द्रह: 15,
    pandrah: 15,
    सोलह: 16,
    solah: 16,
    सत्रह: 17,
    satrah: 17,
    अठारह: 18,
    atharah: 18,
    उन्नीस: 19,
    unnis: 19,
    बीस: 20,
    bees: 20,
    इक्कीस: 21,
    बाईस: 22,
    तेईस: 23,
    चौबीस: 24,
    पच्चीस: 25,
    pachchis: 25,
    pachees: 25,
    तीस: 30,
    tees: 30,
    पैंतीस: 35,
    चालीस: 40,
    chalis: 40,
    chaalees: 40,
    पैंतालीस: 45,
    पचास: 50,
    pachas: 50,
    pachaas: 50,
    साठ: 60,
    saath: 60,
    सत्तर: 70,
    sattar: 70,
    अस्सी: 80,
    assi: 80,
    नब्बे: 90,
    nabbe: 90,
  };

  // Replace individual number words token-by-token
  const tokens = s.split(/(\s+)/);
  const mappedTokens = tokens.map((tok) => {
    const cleanTok = tok.replace(/[.,;:!?]/g, '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(wordToNum, cleanTok)) {
      return String(wordToNum[cleanTok]);
    }
    return tok;
  });
  s = mappedTokens.join('');

  // Combine "<number> सौ / sau" -> number * 100 (e.g., "5 सौ" -> "500", "18 सौ" -> "1800")
  s = s.replace(
    /(\d+)\s*(?:सौ|sau)(?=\s|[.,;!?]|$)/gi,
    (_, d) => String(parseInt(d, 10) * 100)
  );

  // Combine "<number> हजार / hazar" -> number * 1000 (e.g., "2 हजार" -> "2000")
  s = s.replace(
    /(\d+)\s*(?:हजार|हज़ार|hazar|hazaar)(?=\s|[.,;!?]|$)/gi,
    (_, d) => String(parseInt(d, 10) * 1000)
  );

  // Standalone "सौ" / "sau" or "हजार" / "hazar"
  s = s.replace(/(?:^|\s)(?:सौ|sau)(?=\s|[.,;!?]|$)/gi, ' 100');
  s = s.replace(/(?:^|\s)(?:हजार|हज़ार|hazar|hazaar)(?=\s|[.,;!?]|$)/gi, ' 1000');

  return s.replace(/\s+/g, ' ').trim();
}

const UNIT_PATTERNS: { unit: ItemUnit; regex: RegExp }[] = [
  {
    unit: 'kg',
    regex: /^(?:kilo|kilogram|kg|kgs|k\.g\.|किलो|किग्रा|केजी|कीलो)$/i,
  },
  {
    unit: 'gm',
    regex: /^(?:gram|grams|gm|gms|g|pao|पाव|ग्राम)$/i,
  },
  {
    unit: 'ltr',
    regex: /^(?:liter|litre|liters|litres|ltr|ltrs|l|लीटर|लिटर)$/i,
  },
  {
    unit: 'ml',
    regex: /^(?:ml|milliliter|millilitre|मिली)$/i,
  },
  {
    unit: 'bag',
    regex: /^(?:bori|katta|bag|bags|dozen|darjan|doz|peti|crate|बोरी|कट्टा|दर्जन|पेटी)$/i,
  },
  {
    unit: 'pkt',
    regex: /^(?:packet|packets|pkt|pkts|pack|packs|पैकेट|पैकिट|पैक)$/i,
  },
  {
    unit: 'pcs',
    regex: /^(?:nag|piece|pieces|pcs|pc|pouch|bottle|box|dabba|नग|पीस|बोतल|डिब्बा|पाउच)$/i,
  },
];

export function matchUnitToken(token: string): ItemUnit | null {
  const clean = token.trim().replace(/[.,;:]/g, '');
  for (const entry of UNIT_PATTERNS) {
    if (entry.regex.test(clean)) {
      return entry.unit;
    }
  }
  return null;
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Groceries & Vegetables': [
    'sabzi',
    'tarkari',
    'bhaji',
    'vegetable',
    'vegetables',
    'ration',
    'kirana',
    'aata',
    'atta',
    'chawal',
    'rice',
    'daal',
    'dal',
    'shakkar',
    'cheeni',
    'sugar',
    'namak',
    'salt',
    'oil',
    'tel',
    'masala',
    'grocery',
    'groceries',
    'bazaar',
    'aloo',
    'pyaz',
    'tamatar',
    'सब्जी',
    'राशन',
    'किराना',
    'आटा',
    'चावल',
    'दाल',
    'शक्कर',
    'चीनी',
    'तेल',
    'मसाला',
    'आलू',
    'प्याज',
  ],
  'Milk & Dairy': [
    'doodh',
    'milk',
    'dahi',
    'curd',
    'paneer',
    'butter',
    'ghee',
    'dairy',
    'amul',
    'mother dairy',
    'chaach',
    'दूध',
    'दही',
    'पनीर',
    'घी',
    'मक्खन',
    'डेयरी',
  ],
  'Dining & Chai': [
    'chai',
    'tea',
    'coffee',
    'samosa',
    'nashta',
    'breakfast',
    'lunch',
    'dinner',
    'khana',
    'restaurant',
    'dhaba',
    'cafe',
    'swiggy',
    'zomato',
    'pizza',
    'burger',
    'snacks',
    'biscuit',
    'चाय',
    'नाश्ता',
    'खाना',
    'कॉफी',
    'समोसा',
    'बिस्किट',
  ],
  'Fuel & Transport': [
    'petrol',
    'diesel',
    'cng',
    'fuel',
    'auto',
    'rickshaw',
    'cab',
    'uber',
    'ola',
    'metro',
    'bus',
    'train',
    'ticket',
    'toll',
    'parking',
    'पेट्रोल',
    'डीजल',
    'ऑटो',
    'किराया',
    'बस',
    'ट्रेन',
  ],
  'Utilities & Bills': [
    'bijli',
    'electricity',
    'light bill',
    'water',
    'paani',
    'wifi',
    'broadband',
    'internet',
    'mobile recharge',
    'recharge',
    'cylinder',
    'gas',
    'lpg',
    'बिजली',
    'बिल',
    'पानी',
    'गैस',
    'सिलेंडर',
    'रिचार्ज',
  ],
  'Medical & Healthcare': [
    'medicine',
    'dawai',
    'doctor',
    'clinic',
    'hospital',
    'medical',
    'chemist',
    'pharmacy',
    'test',
    'blood test',
    'tablet',
    'दवाई',
    'दवा',
    'डॉक्टर',
    'अस्पताल',
    'मेडिकल',
  ],
  'Housing & Rent': [
    'rent',
    'kiraya',
    'makaan',
    'society maintenance',
    'maid',
    'kamwali',
    'bai',
    'किराया',
    'मकान',
    'रेंट',
  ],
  Education: [
    'fees',
    'fee',
    'school',
    'college',
    'tuition',
    'coaching',
    'books',
    'stationery',
    'फीस',
    'स्कूल',
    'किताब',
  ],
  'Shopping & Lifestyle': [
    'clothes',
    'kapde',
    'shoes',
    'amazon',
    'flipkart',
    'myntra',
    'meesho',
    'shopping',
    'कपड़े',
    'जूते',
    'शॉपिंग',
  ],
  'Salary & Income': [
    'salary',
    'tankhwah',
    'income',
    'bonus',
    'freelance',
    'payment received',
    'interest',
    'सैलरी',
    'तनख्वाह',
    'आमदनी',
    'वेतन',
  ],
};

const WALLET_KEYWORDS: Record<string, string[]> = {
  Cash: ['cash', 'rokda', 'nagad', 'hath me', 'कैश', 'नकद', 'रोकड़ा'],
  'SBI Savings': ['sbi', 'state bank', 'एसबीआई'],
  HDFC: ['hdfc', 'एचडीएफसी'],
  'ICICI Bank': ['icici'],
  'UPI / GPay': [
    'gpay',
    'google pay',
    'phonepe',
    'paytm',
    'upi',
    'bhim',
    'online',
    'scan',
    'जीपे',
    'गूगल पे',
    'पेटीएम',
    'फोनपे',
    'यूपीआई',
    'ऑनलाइन',
  ],
  'Credit Card': ['credit card', 'cc', 'card', 'कार्ड'],
};

const MEMBER_KEYWORDS: Record<string, string[]> = {
  Dad: ['papa', 'pitaji', 'dad', 'father', 'bauji', 'daddy', 'पापा', 'पिताजी'],
  Mom: ['mummy', 'mataji', 'mom', 'mother', 'ammi', 'maa', 'मम्मी', 'माँ'],
  Bhaiya: ['bhaiya', 'bhai', 'brother', 'bro', 'भैया', 'भाई'],
  Didi: ['didi', 'behan', 'sister', 'sis', 'दीदी', 'बहन'],
  Self: ['maine', 'mera', 'self', 'me', 'myself', 'मैंने', 'मेरा'],
};

const STOP_WORDS = new Set([
  'se',
  'me',
  'mein',
  'mai',
  'ko',
  'ka',
  'ki',
  'ke',
  'liye',
  'ne',
  'par',
  'pe',
  'aur',
  'va',
  'laye',
  'laya',
  'layi',
  'kharida',
  'kharide',
  'kharidi',
  'liya',
  'liye',
  'diya',
  'diye',
  'paid',
  'spent',
  'bought',
  'from',
  'at',
  'in',
  'for',
  'with',
  'via',
  'by',
  'rupaye',
  'rupaya',
  'rupees',
  'rupee',
  'rs',
  'rs.',
  'inr',
  '₹',
  'cash',
  'nagad',
  'rokda',
  'online',
  'upi',
  'gpay',
  'phonepe',
  'paytm',
  'bhav',
  'rate',
  'hisab',
  'likho',
  'likh',
  'add',
  'karo',
  'से',
  'में',
  'को',
  'का',
  'की',
  'के',
  'लिए',
  'ने',
  'पर',
  'और',
  'लाए',
  'लाया',
  'खरीदा',
  'लिया',
  'लिए',
  'दिया',
  'दिए',
  'रुपये',
  'रुपए',
  'रु',
  'नकद',
  'कैश',
  'ऑनलाइन',
  'भाव',
  'रेट',
  'हिसाब',
  'लिखो',
]);

const PAYMENT_WORDS = new Set([
  'cash',
  'nagad',
  'rokda',
  'upi',
  'gpay',
  'phonepe',
  'paytm',
  'online',
  'sbi',
  'hdfc',
  'icici',
  'bank',
  'card',
  'नकद',
  'कैश',
  'रोकड़ा',
  'ऑनलाइन',
  'यूपीआई',
  'जीपे',
  'फोनपे',
  'पेटीएम',
]);

/**
 * Parses a natural Hindi, Hinglish, or English voice/text phrase into structured
 * Item Name, Quantity, Unit, Rate, Total Amount, Shop Name, Payment Mode, and Transaction Type.
 *
 * Strictly separates Quantity+Unit numbers from Rupee Amounts so "10 kilo shakkar"
 * sets quantity=10, unit='kg', and NEVER puts 10 into amount!
 */
export function parseLocalHisabText(input: string): ParsedHinglishResult {
  const normalized = convertHindiSpokenNumbersToDigits(input.trim());
  const lower = normalized.toLowerCase();

  let type: TransactionType = 'EXPENSE';
  let payerName: string | null = null;
  let beneficiaryName: string | null = null;
  let vendor: string | null = null;
  let shopName: string | null = null;
  let itemName: string | null = null;
  let quantity: number | null = null;
  let unit: ItemUnit | null = null;
  let rate: number | null = null;
  let amount: number | null = null;
  let categorySuggestion: string | null = null;
  let walletSuggestion: string | null = null;
  let paymentMode: 'CASH' | 'UPI' = 'CASH';
  let confidence = 0.55;

  // 1. Detect Transaction Type
  if (/\b(wapas|return|lautaya|chuka|chukta|settle|repaid|वापस|लौटाया|चुकता)\b/i.test(lower)) {
    type = 'INCOME';
  } else if (/\b(udhaar|udhar|karz|borrow|lent|lend|उधार|कर्ज)\b/i.test(lower)) {
    if (/\b(diye|diya|dia|lent|gave|दिए|दिया)\b/i.test(lower)) {
      type = 'UDHAAR_GIVEN';
    } else if (/\b(liye|liya|lia|borrowed|got|received|लिए|लिया)\b/i.test(lower)) {
      type = 'UDHAAR_TAKEN';
    } else {
      type = 'UDHAAR_GIVEN';
    }
  } else if (
    /\b(transfer|bheje|bheja|sent|shift|ट्रांसफर|भेजे)\b/i.test(lower) &&
    (/\b(to|ko|me|mein|में|को)\b/i.test(lower) || /\b(from|se|से)\b/i.test(lower))
  ) {
    type = 'TRANSFER';
  } else if (
    /\b(aaye|aayi|aaya|received|credited|jama|salary|tankhwah|income|mile|mila|kamaye|आए|आया|आयी|सैलरी|तनख्वाह|मिले|मिला)\b/i.test(
      lower
    )
  ) {
    type = 'INCOME';
  } else {
    type = 'EXPENSE';
  }

  // 2. Detect Wallet & Payment Mode (Cash vs UPI)
  if (type === 'TRANSFER') {
    for (const [walletName, keywords] of Object.entries(WALLET_KEYWORDS)) {
      for (const kw of keywords) {
        if (new RegExp(`(?:^|\\s)${kw}\\s+(?:se|from|से)(?:\\s|$)`, 'i').test(lower)) {
          walletSuggestion = walletName;
          break;
        }
      }
      if (walletSuggestion) break;
    }
  }

  if (!walletSuggestion) {
    for (const [walletName, keywords] of Object.entries(WALLET_KEYWORDS)) {
      for (const kw of keywords) {
        const regex = new RegExp(`(?:^|\\s|[.,])${kw}(?:\\s|[.,]|$)`, 'i');
        if (regex.test(lower)) {
          walletSuggestion = walletName;
          confidence += 0.12;
          break;
        }
      }
      if (walletSuggestion) break;
    }
  }

  if (walletSuggestion && walletSuggestion !== 'Cash') {
    paymentMode = 'UPI';
  } else {
    paymentMode = 'CASH';
  }

  // 3. Extract Shop Name / Source before "se" or "से"
  const seMatch = normalized.match(/^(.+?)\s+(?:se|से)\s+(.+)$/i);
  let remainderAfterShop = normalized;

  if (seMatch && seMatch[1] && seMatch[2]) {
    const candidateShop = seMatch[1].trim();
    const candidateLower = candidateShop.toLowerCase();
    const isPaymentPrefix =
      PAYMENT_WORDS.has(candidateLower) ||
      Object.values(WALLET_KEYWORDS).some((kws) =>
        kws.some((k) => k.toLowerCase() === candidateLower)
      );
    const isMemberPrefix = Object.values(MEMBER_KEYWORDS).some((kws) =>
      kws.some((k) => k.toLowerCase() === candidateLower)
    );

    if (!isPaymentPrefix && !isMemberPrefix && candidateShop.length <= 36) {
      shopName = candidateShop;
      vendor = candidateShop;
      remainderAfterShop = seMatch[2].trim();
      confidence += 0.15;
    } else if (isPaymentPrefix) {
      remainderAfterShop = seMatch[2].trim();
    }
  }

  if (!shopName) {
    const shopPattern = normalized.match(
      /([A-Za-z\u0900-\u097F0-9\s]{2,25}?(?:dukan|dookan|store|mart|mandi|dairy|bakery|medical|kirana|दुकान|स्टोर|मंडी|डेयरी|किराना))\s*(?:se|par|pe|में|से|पर)?/i
    );
    if (shopPattern && shopPattern[1]) {
      shopName = shopPattern[1].trim();
      vendor = shopName;
    }
  }

  // 4. Extract Spoken Rate first (e.g. "44 rupaye kilo", "44 ke bhav se", "@ 44", "44 रुपये किलो")
  const unitRegexStr =
    '(?:kilo|kilogram|kg|kgs|gram|grams|gm|gms|liter|litre|liters|litres|ltr|ltrs|packet|packets|pkt|pkts|nag|piece|pieces|pcs|pc|pouch|bottle|box|bori|katta|bag|bags|dozen|darjan|peti|किलो|किग्रा|केजी|कीलो|ग्राम|पाव|लीटर|लिटर|नग|पैकेट|पीस|बोतल|डिब्बा|पाउच|बोरी|कट्टा|दर्जन|पेटी)';

  const ratePattern = new RegExp(
    `(?:@\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)\\s*(?:rs\\.?|rupaye|rupee(?:s)?|₹|रुपये|रुपए|रु)\\s*(?:prati\\s*|per\\s*)?(?:${unitRegexStr}|ke\\s+bhav|bhav|rate|के\\s+भाव|भाव|प्रति)|(\\d+(?:\\.\\d+)?)\\s*(?:ke\\s+bhav|के\\s+भाव|bhav\\s+se|भाव\\s+से))`,
    'i'
  );

  let textAfterRateRemoved = remainderAfterShop;
  const rateMatch = remainderAfterShop.match(ratePattern);
  if (rateMatch) {
    const rVal = parseFloat(rateMatch[1] || rateMatch[2] || rateMatch[3]);
    if (!isNaN(rVal) && rVal > 0) {
      rate = rVal;
      textAfterRateRemoved = remainderAfterShop.replace(rateMatch[0], ' ');
    }
  }

  // 5. Extract Quantity + Unit + Item Name (Strictly never allowing Quantity+Unit to become Rupee Amount!)
  const qtyUnitRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(${unitRegexStr})(?:\\s+([A-Za-z\\u0900-\\u097F]+(?:\\s+[A-Za-z\\u0900-\\u097F]+)?))?`,
    'i'
  );

  let textWithoutQtyAndRate = textAfterRateRemoved;
  const qtyMatch = textAfterRateRemoved.match(qtyUnitRegex);
  if (qtyMatch) {
    const parsedQty = parseFloat(qtyMatch[1]);
    const matchedUnit = matchUnitToken(qtyMatch[2]);
    if (!isNaN(parsedQty) && parsedQty > 0 && matchedUnit) {
      quantity = parsedQty;
      unit = matchedUnit;
      confidence += 0.15;

      // Remove "<qty> <unit>" from textWithoutQtyAndRate so it can NEVER be parsed as rupee amount
      textWithoutQtyAndRate = textAfterRateRemoved.replace(
        new RegExp(`\\b${String(qtyMatch[1]).replace('.', '\\.')}\\s*${qtyMatch[2]}`, 'i'),
        ' '
      );

      if (qtyMatch[3]) {
        const words = qtyMatch[3]
          .split(/\s+/)
          .filter((w) => !STOP_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w));
        if (words.length > 0) {
          itemName = words.join(' ').trim();
        }
      }
    }
  }

  if (quantity && unit && !itemName) {
    const beforeQtyRegex = new RegExp(
      `([A-Za-z\\u0900-\\u097F]+)\\s+${quantity}\\s*${unitRegexStr}`,
      'i'
    );
    const beforeMatch = remainderAfterShop.match(beforeQtyRegex);
    if (beforeMatch && beforeMatch[1] && !STOP_WORDS.has(beforeMatch[1].toLowerCase())) {
      itemName = beforeMatch[1].trim();
    }
  }

  // 6. Extract Rupee Amount strictly from textWithoutQtyAndRate
  const explicitCurrencyMatch = textWithoutQtyAndRate.match(
    /(?:(?:rs\.?|inr|₹|rupaye|rupee(?:s)?|रुपये|रुपए|रु)\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)|(\d+(?:,\d+)*(?:\.\d{1,2})?)\s*(?:rs\.?|inr|₹|rupaye|rupee(?:s)?|\/-|रुपये|रुपए|रु|में|me|mein|का|की|के))/i
  );

  if (explicitCurrencyMatch) {
    const numStr = (explicitCurrencyMatch[1] || explicitCurrencyMatch[2]).replace(/,/g, '');
    const parsedAmt = parseFloat(numStr);
    if (!isNaN(parsedAmt) && parsedAmt > 0) {
      amount = parsedAmt;
      confidence += 0.15;
    }
  }

  if (amount === null) {
    // Look for remaining standalone numbers in textWithoutQtyAndRate (excluding quantity and rate!)
    const allNums = Array.from(textWithoutQtyAndRate.matchAll(/(\d+(?:,\d+)*(?:\.\d{1,2})?)/g))
      .map((m) => parseFloat(m[1].replace(/,/g, '')))
      .filter((n) => !isNaN(n) && n > 0 && n !== 2026 && n !== 2025);

    if (allNums.length > 0) {
      amount = allNums[allNums.length - 1];
      confidence += 0.1;
    } else if (rate !== null && quantity !== null) {
      // e.g. "20 kilo shakkar 44 rupaye kilo" -> auto-calculate 20 * 44 = 880
      amount = Number((quantity * rate).toFixed(2));
      confidence += 0.15;
    }
  }

  // Compute Rate if we have Quantity and Total Amount, or compute Total Amount if we have Quantity and Rate
  if (quantity && quantity > 0 && amount && amount > 0 && !rate) {
    rate = Number((amount / quantity).toFixed(2));
  } else if (quantity && quantity > 0 && rate && rate > 0 && !amount) {
    amount = Number((quantity * rate).toFixed(2));
  }

  // 7. Extract Family Member / Payer / Beneficiary
  for (const [memberName, keywords] of Object.entries(MEMBER_KEYWORDS)) {
    for (const kw of keywords) {
      const payerRegex = new RegExp(`(?:^|\\s)${kw}\\s*(?:ne|se|dwara|paid|gave|ने|से)?(?:\\s|$)`, 'i');
      if (payerRegex.test(lower)) {
        if (
          lower.includes(`${kw} ko`) ||
          lower.includes(`for ${kw}`) ||
          lower.includes(`${kw} ke liye`) ||
          lower.includes(`${kw} को`) ||
          lower.includes(`${kw} के लिए`)
        ) {
          beneficiaryName = memberName;
        } else {
          payerName = memberName;
        }
        break;
      }
    }
  }

  // 8. Extract Category
  for (const [catName, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      const catRegex = new RegExp(`(?:^|\\s|[.,])${kw}(?:\\s|[.,]|$)`, 'i');
      if (catRegex.test(lower)) {
        categorySuggestion = catName;
        if (!itemName && type === 'EXPENSE') {
          itemName = kw;
        }
        confidence += 0.1;
        break;
      }
    }
    if (categorySuggestion) break;
  }

  // 9. Fallback Item Name or Vendor extraction when no unit was given
  if (!vendor && (type === 'UDHAAR_GIVEN' || type === 'UDHAAR_TAKEN')) {
    const udhaarPersonMatch = normalized.match(
      /^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F0-9\s.&]{1,24}?)\s+(?:ko|ne|se|को|ने|से)\s+/i
    );
    if (udhaarPersonMatch && udhaarPersonMatch[1]) {
      vendor = udhaarPersonMatch[1].trim();
    }
  }

  if (!itemName && type === 'EXPENSE') {
    const cleanedTokens = textWithoutQtyAndRate
      .replace(/(\d+(?:,\d+)*(?:\.\d+)?)/g, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/[.,;:!?'"()]/g, '').trim())
      .filter(
        (t) =>
          t.length >= 2 &&
          !STOP_WORDS.has(t.toLowerCase()) &&
          !PAYMENT_WORDS.has(t.toLowerCase()) &&
          !matchUnitToken(t)
      );
    if (cleanedTokens.length > 0) {
      itemName = cleanedTokens.slice(0, 3).join(' ');
    }
  }

  if (!vendor) {
    if (shopName && itemName) {
      vendor = `${itemName} (${shopName})`;
    } else if (itemName) {
      vendor = itemName;
    } else if (shopName) {
      vendor = shopName;
    }
  } else if (shopName && itemName && vendor === shopName) {
    vendor = itemName;
  }

  const items: ItemizedLineItem[] = [];
  if (itemName && amount && amount > 0) {
    const finalQty = quantity && quantity > 0 ? quantity : 1;
    const finalUnit: ItemUnit = unit || 'pcs';
    const finalRate = rate && rate > 0 ? rate : Number((amount / finalQty).toFixed(2));
    items.push({
      id: `item-nlp-1`,
      itemName,
      quantity: finalQty,
      unit: finalUnit,
      rate: finalRate,
      amount,
    });
  }

  confidence = Math.min(Math.max(confidence, 0.25), 0.99);

  return {
    rawText: normalized,
    amount,
    type,
    payerName,
    beneficiaryName,
    vendor,
    shopName,
    itemName,
    quantity: quantity ?? (itemName && amount ? 1 : null),
    unit: unit ?? (itemName && amount ? 'pcs' : null),
    rate: rate ?? (itemName && amount ? amount : null),
    items: items.length > 0 ? items : undefined,
    paymentMode,
    categorySuggestion,
    walletSuggestion: walletSuggestion || (paymentMode === 'UPI' ? 'UPI / GPay' : 'Cash'),
    confidence,
  };
}

export interface ScannedReceiptReviewData {
  shopName: string;
  dateStr: string;
  paymentMode: 'CASH' | 'UPI';
  categoryName: string;
  items: ItemizedLineItem[];
  totalAmount: number;
}

/**
 * Parses raw multilingual receipt lines (Hindi Devanagari, Hinglish, or English)
 * into structured Shop Name, Date, and editable ItemizedLineItem rows.
 * Explicitly ignores 10-digit phone numbers, GSTIN numbers, pin codes, and dates.
 */
export function parseMultilingualReceiptText(rawReceiptText: string): ScannedReceiptReviewData {
  const normalized = normalizeDevanagariDigits(rawReceiptText.trim())
    .replace(/2\s*1\/2|2½/g, '2.5')
    .replace(/1\s*1\/2|1½/g, '1.5')
    .replace(/1\/2|½/g, '0.5')
    .replace(/1\/4|¼/g, '0.25')
    .replace(/ढाई\s*किलो/gi, '2.5 kg')
    .replace(/डेढ़\s*किलो/gi, '1.5 kg')
    .replace(/आधा\s*किलो/gi, '0.5 kg');

  const lines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let shopName = '';
  let dateStr = new Date().toISOString().split('T')[0];
  let paymentMode: 'CASH' | 'UPI' = 'CASH';
  let categoryName = 'Groceries & Vegetables';
  const items: ItemizedLineItem[] = [];
  let explicitFooterTotal: number | null = null;

  if (/\b(upi|gpay|phonepe|paytm|online|यूपीआई|ऑनलाइन)\b/i.test(normalized)) {
    paymentMode = 'UPI';
  }

  for (let i = 0; i < lines.length; i++) {
    // Strip 10-digit mobile numbers and GSTIN patterns from line before item matching
    const rawLine = lines[i];
    if (
      /\b(?:gst|gstin|mob|mobile|ph|phone|tel|मोबाइल|फोन)\b/i.test(rawLine) &&
      !/\b(?:kg|gm|g|ltr|pcs|किलो|ग्राम)\b/i.test(rawLine)
    ) {
      continue;
    }

    const line = rawLine
      .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}\b/gi, '')
      .replace(/(?:\+91[\-\s]?)?\b[6-9]\d{9}\b/g, '')
      .trim();

    if (!line) continue;

    // Check date line
    const dateMatch = line.match(/(\d{4}-\d{2}-\d{2})|(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
    if (dateMatch && /date|तारीख|दिनांक/i.test(line)) {
      if (dateMatch[1]) {
        dateStr = dateMatch[1];
      }
      continue;
    }

    // Capture footer total if present, then skip adding it as a line item
    const totalMatch = line.match(
      /^(?:total|grand\s*total|net\s*total|sub\s*total|कुल|योग|टोटल|कुल\s*रकम)\s*[:\-=]?\s*(?:₹|rs\.?)?\s*(\d+(?:,\d+)*(?:\.\d+)?)/i
    );
    if (totalMatch) {
      const parsedTotal = parseFloat(totalMatch[1].replace(/,/g, ''));
      if (!isNaN(parsedTotal) && parsedTotal > 0) {
        explicitFooterTotal = parsedTotal;
      }
      continue;
    }

    if (/^(?:total|grand total|sub\s*total|कुल|योग|टोटल)\b/i.test(line)) {
      continue;
    }

    // 1. Check Indian kirana slip format where price is on the LEFT side inside bracket/pipe/box
    const leftPriceMatch = line.match(
      /^(?:₹|rs\.?)?\s*[\[(]?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(?:[\])|\/\-:]|\s+\|\s*)\s*(.+)$/i
    );
    if (leftPriceMatch) {
      const amt = parseFloat(leftPriceMatch[1].replace(/,/g, '')) || 0;
      const rightSide = leftPriceMatch[2].trim();
      if (amt > 0 && amt < 1000000 && rightSide) {
        const rightQtyMatch = rightSide.match(
          /^(.+?)\s+(\d+(?:\.\d+)?)\s*(kg|kilo|gm|gram|g|ltr|litre|liter|ml|pcs|pkt|packet|nag|bag|bori|dozen|किलो|ग्राम|लीटर|मिली|नग|पैकेट|बोरी|दर्जन)\b/i
        );
        if (rightQtyMatch) {
          const cleanItemName = rightQtyMatch[1].replace(/[-–:|]+$/, '').trim();
          const q = parseFloat(rightQtyMatch[2]) || 1;
          const uRaw = rightQtyMatch[3].toLowerCase();
          const u: ItemUnit =
            uRaw === 'g'
              ? 'gm'
              : uRaw === 'ml' || uRaw === 'मिली'
              ? 'ml'
              : matchUnitToken(uRaw) || 'pcs';
          items.push({
            id: `ocr-item-${items.length + 1}-${Date.now()}`,
            itemName: cleanItemName,
            quantity: q,
            unit: u,
            rate: calculateRateFromPrice(amt, q, u),
            amount: amt,
          });
          continue;
        } else {
          items.push({
            id: `ocr-item-${items.length + 1}-${Date.now()}`,
            itemName: rightSide,
            quantity: 1,
            unit: 'pcs',
            rate: amt,
            amount: amt,
          });
          continue;
        }
      }
    }

    // Check first line for shop header ONLY if it has no price digits at start or end
    if (
      i === 0 &&
      !/^\s*(?:₹|rs\.?)?\s*\d+/i.test(line) &&
      !/\d+\s*(?:\/-|₹|rs|kg|gm|g|ltr|ml|pcs|किलो|ग्राम)?$/i.test(line)
    ) {
      shopName = line.replace(/^(?:bill|receipt|store|दुकान|बिल)\s*[:\-]?\s*/i, '').trim();
      continue;
    }

    // 2. Match item lines where price is on the right:
    // "Atta 5kg - ₹240"
    const itemLineMatch = line.match(
      /^(.+?)\s*[:\-–]?\s*(\d+(?:\.\d+)?)\s*(kg|kilo|gm|gram|g|ltr|litre|liter|ml|pcs|pkt|packet|nag|bag|bori|dozen|किलो|ग्राम|लीटर|मिली|नग|पैकेट|बोरी|दर्जन)?(?:\s*[@x×]\s*₹?\s*(\d+(?:\.\d+)?))?\s*(?:=|-|–|\s)\s*(?:₹|rs\.?)?\s*(\d+(?:,\d+)*(?:\.\d+)?)/i
    );

    if (itemLineMatch) {
      const rawName = itemLineMatch[1].replace(/[-–:]+$/, '').trim();
      const qty = parseFloat(itemLineMatch[2]) || 1;
      const uRaw = itemLineMatch[3] ? itemLineMatch[3].toLowerCase() : '';
      const unitToken: ItemUnit =
        uRaw === 'g'
          ? 'gm'
          : uRaw === 'ml' || uRaw === 'मिली'
          ? 'ml'
          : uRaw
          ? matchUnitToken(uRaw) || 'pcs'
          : 'pcs';
      const amt = parseFloat(itemLineMatch[5].replace(/,/g, '')) || 0;
      const explicitRate = itemLineMatch[4] ? parseFloat(itemLineMatch[4]) : null;
      const computedRate =
        explicitRate && explicitRate > 0
          ? explicitRate
          : calculateRateFromPrice(amt, qty, unitToken);

      if (rawName && amt > 0 && amt < 1000000) {
        items.push({
          id: `ocr-item-${items.length + 1}-${Date.now()}`,
          itemName: rawName,
          quantity: qty,
          unit: unitToken,
          rate: computedRate,
          amount: amt,
        });
        continue;
      }
    }

    // 3. Simpler line: "Amul Butter - ₹58"
    const simpleMatch = line.match(
      /^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F0-9\s()\/.\-]{1,35}?)\s*[-–:]?\s*(?:₹|rs\.?)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(?:\/-)?$/i
    );
    if (simpleMatch) {
      const namePart = simpleMatch[1].trim();
      const amt = parseFloat(simpleMatch[2].replace(/,/g, '')) || 0;
      if (
        amt > 0 &&
        amt < 1000000 &&
        !/^(?:total|कुल|योग|gst|tax|discount|छूट|bill\s*no|invoice)$/i.test(namePart)
      ) {
        const embeddedQty = namePart.match(
          /^(.+?)\s+(\d+(?:\.\d+)?)\s*(kg|kilo|gm|gram|g|ltr|litre|ml|pcs|pkt|packet|nag|bag|bori|किलो|ग्राम|लीटर|मिली|नग|पैकेट|बोरी)$/i
        );
        if (embeddedQty) {
          const cleanItem = embeddedQty[1].trim();
          const q = parseFloat(embeddedQty[2]) || 1;
          const uRaw = embeddedQty[3].toLowerCase();
          const u: ItemUnit =
            uRaw === 'g'
              ? 'gm'
              : uRaw === 'ml' || uRaw === 'मिली'
              ? 'ml'
              : matchUnitToken(uRaw) || 'pcs';
          items.push({
            id: `ocr-item-${items.length + 1}-${Date.now()}`,
            itemName: cleanItem,
            quantity: q,
            unit: u,
            rate: calculateRateFromPrice(amt, q, u),
            amount: amt,
          });
        } else {
          items.push({
            id: `ocr-item-${items.length + 1}-${Date.now()}`,
            itemName: namePart,
            quantity: 1,
            unit: 'pcs',
            rate: amt,
            amount: amt,
          });
        }
      }
    }
  }

  const itemsSum = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
  const totalAmount = itemsSum > 0 ? itemsSum : explicitFooterTotal || 0;

  if (/med|pharma|apollo|chemist|दवाई|मेडिकल/i.test(shopName)) {
    categoryName = 'Medical & Healthcare';
  } else if (/petrol|fuel|hpcl|indian oil|पेट्रोल/i.test(shopName)) {
    categoryName = 'Fuel & Transport';
  }

  return {
    shopName,
    dateStr,
    paymentMode,
    categoryName,
    items,
    totalAmount,
  };
}

/**
 * Extracts unique Item Names and Shop Names from transaction history + common defaults
 * for instant auto-complete pills and datalist suggestions.
 */
export function getItemAndShopSuggestions(
  transactions: Transaction[],
  lang: Language
): {
  itemSuggestions: string[];
  shopSuggestions: string[];
} {
  const defaultItemsHi = [
    'शक्कर',
    'दूध',
    'आटा',
    'चावल',
    'चाय पत्ती',
    'तेल',
    'सब्जी',
    'दाल',
    'नमकीन',
    'दवाई',
  ];
  const defaultItemsEn = [
    'Sugar (शक्कर)',
    'Milk (दूध)',
    'Atta (आटा)',
    'Rice (चावल)',
    'Tea (चाय)',
    'Cooking Oil',
    'Vegetables',
    'Dal',
    'Namkeen',
    'Medicine',
  ];

  const defaultShopsHi = [
    'किराना स्टोर',
    'डेयरी बूथ',
    'सब्जी मंडी',
    'जनरल स्टोर',
    'मेडिकल स्टोर',
  ];
  const defaultShopsEn = [
    'Kirana Store',
    'Dairy Booth',
    'Subzi Mandi',
    'General Store',
    'Medical Store',
  ];

  const itemSet = new Set<string>();
  const shopSet = new Set<string>();

  for (const tx of transactions) {
    if (tx.itemName && tx.itemName.trim()) {
      itemSet.add(tx.itemName.trim());
    }
    if (tx.items && Array.isArray(tx.items)) {
      tx.items.forEach((it) => {
        if (it.itemName && it.itemName.trim()) {
          itemSet.add(it.itemName.trim());
        }
      });
    }
    if (tx.shopName && tx.shopName.trim()) {
      shopSet.add(tx.shopName.trim());
    } else if (tx.vendor && tx.vendor.trim() && tx.type === 'EXPENSE') {
      shopSet.add(tx.vendor.trim());
    }
  }

  const defaultsItems = lang === 'hi' ? defaultItemsHi : defaultItemsEn;
  const defaultsShops = lang === 'hi' ? defaultShopsHi : defaultShopsEn;

  defaultsItems.forEach((i) => itemSet.add(i));
  defaultsShops.forEach((s) => shopSet.add(s));

  return {
    itemSuggestions: Array.from(itemSet).slice(0, 12),
    shopSuggestions: Array.from(shopSet).slice(0, 10),
  };
}

export interface PreviousItemRateHint {
  itemName: string;
  rate: number;
  unit: ItemUnit;
  amount: number;
  timestamp: number;
  dateLabel: string;
}

/**
 * Finds the most recent historical purchase rate for an item name in the active Space
 * so the UI can show: "💡 पिछला भाव: ₹120/kg (14 Nov)"
 */
export function findPreviousItemRate(
  queryItemName: string,
  transactions: Transaction[]
): PreviousItemRateHint | null {
  const cleanQuery = queryItemName.trim().toLowerCase();
  if (!cleanQuery) return null;

  const sorted = [...transactions].sort((a, b) => b.timestamp - a.timestamp);

  for (const tx of sorted) {
    if (tx.type !== 'EXPENSE') continue;

    if (tx.items && tx.items.length > 0) {
      for (const it of tx.items) {
        const nameLower = (it.itemName || '').trim().toLowerCase();
        if (
          nameLower &&
          (nameLower === cleanQuery ||
            nameLower.includes(cleanQuery) ||
            cleanQuery.includes(nameLower)) &&
          it.amount > 0
        ) {
          const r =
            it.rate && it.rate > 0
              ? it.rate
              : calculateRateFromPrice(it.amount, it.quantity || 1, it.unit || 'kg');
          const dLabel = new Date(tx.timestamp).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
          });
          return {
            itemName: it.itemName,
            rate: r,
            unit: it.unit || 'kg',
            amount: it.amount,
            timestamp: tx.timestamp,
            dateLabel: dLabel,
          };
        }
      }
    }

    const singleName = (tx.itemName || tx.vendor || '').trim();
    const singleLower = singleName.toLowerCase();
    if (
      singleLower &&
      (singleLower === cleanQuery ||
        singleLower.includes(cleanQuery) ||
        cleanQuery.includes(singleLower)) &&
      tx.amount > 0
    ) {
      const q = tx.quantity && tx.quantity > 0 ? tx.quantity : 1;
      const u = tx.unit || 'kg';
      const r =
        tx.rate && tx.rate > 0
          ? tx.rate
          : calculateRateFromPrice(tx.amount, q, u);
      const dLabel = new Date(tx.timestamp).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      });
      return {
        itemName: singleName,
        rate: r,
        unit: u,
        amount: tx.amount,
        timestamp: tx.timestamp,
        dateLabel: dLabel,
      };
    }
  }

  return null;
}

export interface ShopSummaryRow {
  shopName: string;
  totalAmount: number;
  txCount: number;
}

export interface ItemSummaryRow {
  itemName: string;
  totalAmount: number;
  totalQty: number;
  unit: ItemUnit;
  count: number;
}

/**
 * Computes Shop-Wise (किस दुकान पर कितना खर्च) and Item-Wise (किस सामान पर कितना खर्च)
 * spending breakdown for the active Space.
 */
export function computeShopAndItemSummary(
  transactions: Transaction[],
  lang: Language = 'hi'
): {
  shopSummary: ShopSummaryRow[];
  itemSummary: ItemSummaryRow[];
} {
  const shopMap = new Map<string, { totalAmount: number; txCount: number }>();
  const itemMap = new Map<
    string,
    { itemName: string; totalAmount: number; totalQty: number; unit: ItemUnit; count: number }
  >();

  for (const tx of transactions) {
    if (tx.type !== 'EXPENSE' || tx.amount <= 0) continue;

    const shopLabel =
      (tx.shopName || '').trim() ||
      (lang === 'hi' ? 'अन्य / बिना दुकान नाम' : 'General / Unspecified Shop');
    const prevShop = shopMap.get(shopLabel) || { totalAmount: 0, txCount: 0 };
    shopMap.set(shopLabel, {
      totalAmount: prevShop.totalAmount + tx.amount,
      txCount: prevShop.txCount + 1,
    });

    if (tx.items && tx.items.length > 0) {
      for (const it of tx.items) {
        if (!it.amount || it.amount <= 0) continue;
        const cleanItem = (it.itemName || (lang === 'hi' ? 'सामान' : 'Item')).trim();
        const key = cleanItem.toLowerCase();
        const prev = itemMap.get(key);
        if (prev) {
          prev.totalAmount += it.amount;
          prev.totalQty = Number((prev.totalQty + (Number(it.quantity) || 1)).toFixed(2));
          prev.count += 1;
        } else {
          itemMap.set(key, {
            itemName: cleanItem,
            totalAmount: it.amount,
            totalQty: Number(it.quantity) || 1,
            unit: it.unit || 'pcs',
            count: 1,
          });
        }
      }
    } else {
      const cleanItem = (tx.itemName || tx.vendor || tx.note || (lang === 'hi' ? 'खर्च' : 'Expense')).trim();
      const key = cleanItem.toLowerCase();
      const prev = itemMap.get(key);
      if (prev) {
        prev.totalAmount += tx.amount;
        prev.totalQty = Number((prev.totalQty + (Number(tx.quantity) || 1)).toFixed(2));
        prev.count += 1;
      } else {
        itemMap.set(key, {
          itemName: cleanItem,
          totalAmount: tx.amount,
          totalQty: Number(tx.quantity) || 1,
          unit: tx.unit || 'pcs',
          count: 1,
        });
      }
    }
  }

  const shopSummary: ShopSummaryRow[] = Array.from(shopMap.entries())
    .map(([shopName, val]) => ({
      shopName,
      totalAmount: val.totalAmount,
      txCount: val.txCount,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const itemSummary: ItemSummaryRow[] = Array.from(itemMap.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount
  );

  return { shopSummary, itemSummary };
}

