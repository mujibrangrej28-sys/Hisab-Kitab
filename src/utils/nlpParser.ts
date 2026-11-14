import { ParsedHinglishResult, TransactionType } from '../types';
import { parseLocalHisabText } from './localHisabAI';

/**
 * On-Device Hinglish NLP & Indian Bank SMS Parser
 * 100% Client-side. Zero external API calls.
 */

// Category keyword mappings for English and Hinglish/Hindi
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Groceries & Vegetables': [
    'sabzi', 'tarkari', 'bhaji', 'vegetable', 'vegetables', 'ration', 'kirana',
    'aata', 'chawal', 'daal', 'oil', 'masala', 'grocery', 'groceries', 'bazaar',
    'सब्जी', 'राशन', 'किराना', 'आटा', 'चावल', 'दाल', 'तेल'
  ],
  'Milk & Dairy': [
    'doodh', 'milk', 'dahi', 'curd', 'paneer', 'butter', 'ghee', 'dairy', 'amul', 'mother dairy',
    'दूध', 'दही', 'पनीर', 'घी', 'मक्खन'
  ],
  'Dining & Chai': [
    'chai', 'tea', 'coffee', 'samosa', 'nashta', 'breakfast', 'lunch', 'dinner',
    'khana', 'restaurant', 'dhaba', 'cafe', 'swiggy', 'zomato', 'pizza', 'burger', 'snacks',
    'चाय', 'नाश्ता', 'खाना', 'कॉफी', 'समोसा'
  ],
  'Fuel & Transport': [
    'petrol', 'diesel', 'cng', 'fuel', 'auto', 'rickshaw', 'cab', 'uber', 'ola',
    'metro', 'bus', 'train', 'ticket', 'toll', 'parking',
    'पेट्रोल', 'डीजल', 'ऑटो', 'किराया', 'बस', 'ट्रेन'
  ],
  'Utilities & Bills': [
    'bijli', 'electricity', 'light bill', 'water', 'paani', 'wifi', 'broadband',
    'internet', 'mobile recharge', 'recharge', 'cylinder', 'gas', 'lpg',
    'बिजली', 'बिल', 'पानी', 'गैस', 'सिलेंडर', 'रिचार्ज'
  ],
  'Medical & Healthcare': [
    'medicine', 'dawai', 'doctor', 'clinic', 'hospital', 'medical', 'chemist',
    'pharmacy', 'test', 'blood test', 'tablet',
    'दवाई', 'दवा', 'डॉक्टर', 'अस्पताल', 'मेडिकल'
  ],
  'Housing & Rent': [
    'rent', 'kiraya', 'makaan', 'society maintenance', 'maid', 'kamwali', 'bai',
    'किराया', 'मकान', 'रेंट'
  ],
  'Education': [
    'fees', 'fee', 'school', 'college', 'tuition', 'coaching', 'books', 'stationery',
    'फीस', 'स्कूल', 'किताब'
  ],
  'Shopping & Lifestyle': [
    'clothes', 'kapde', 'shoes', 'amazon', 'flipkart', 'myntra', 'meesho', 'shopping',
    'कपड़े', 'जूते', 'शॉपिंग'
  ],
  'Salary & Income': [
    'salary', 'tankhwah', 'income', 'bonus', 'freelance', 'payment received', 'interest',
    'सैलरी', 'तनख्वाह', 'आमदनी', 'वेतन'
  ]
};

// Wallet keywords mapping
const WALLET_KEYWORDS: Record<string, string[]> = {
  'Cash': ['cash', 'rokda', 'nagad', 'hath me', 'कैश', 'नकद', 'रोकड़ा'],
  'SBI Savings': ['sbi', 'state bank', 'एसबीआई'],
  'HDFC': ['hdfc', 'एचडीएफसी'],
  'ICICI Bank': ['icici'],
  'UPI / GPay': ['gpay', 'google pay', 'phonepe', 'paytm', 'upi', 'bhim', 'scan', 'जीपे', 'गूगल पे', 'पेटीएम', 'फोनपे', 'यूपीआई'],
  'Credit Card': ['credit card', 'cc', 'card', 'कार्ड']
};

// Common family member tags
const MEMBER_KEYWORDS: Record<string, string[]> = {
  'Dad': ['papa', 'pitaji', 'dad', 'father', 'bauji', 'daddy', 'पापा', 'पिताजी'],
  'Mom': ['mummy', 'mataji', 'mom', 'mother', 'ammi', 'maa', 'मम्मी', 'माँ'],
  'Bhaiya': ['bhaiya', 'bhai', 'brother', 'bro', 'भैया', 'भाई'],
  'Didi': ['didi', 'behan', 'sister', 'sis', 'दीदी', 'बहन'],
  'Self': ['maine', 'mera', 'self', 'me', 'myself', 'मैंने', 'मेरा']
};

function normalizeDevanagariDigits(str: string): string {
  return str.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
}

export function parseHinglishText(input: string): ParsedHinglishResult {
  const text = normalizeDevanagariDigits(input.trim());
  const lower = text.toLowerCase();

  let amount: number | null = null;
  let type: TransactionType = 'EXPENSE';
  let payerName: string | null = null;
  let beneficiaryName: string | null = null;
  let vendor: string | null = null;
  let categorySuggestion: string | null = null;
  let walletSuggestion: string | null = null;
  let confidence = 0.5;

  // 1. Detect Transaction Type & Settlement
  if (/\b(wapas|return|lautaya|chuka|chukta|settle|repaid)\b/i.test(lower)) {
    type = 'INCOME'; // Repayment or settlement
  } else if (/\b(udhaar|udhar|karz|borrow|lent|lend)\b/i.test(lower)) {
    if (/\b(diye|diya|dia|lent|gave)\b/i.test(lower)) {
      type = 'UDHAAR_GIVEN';
    } else if (/\b(liye|liya|lia|borrowed|got|received)\b/i.test(lower)) {
      type = 'UDHAAR_TAKEN';
    } else {
      type = 'UDHAAR_GIVEN';
    }
  } else if (/\b(transfer|bheje|bheja|sent|shift)\b/i.test(lower) && (/\b(to|ko|me|mein)\b/i.test(lower) || /\b(from|se)\b/i.test(lower))) {
    type = 'TRANSFER';
  } else if (/\b(aaye|aayi|aaya|received|credited|jama|salary|income|mile|mila|kamaye)\b/i.test(lower)) {
    type = 'INCOME';
  } else {
    type = 'EXPENSE';
  }

  // 2. Extract Amount
  // Matches: ₹ 500, Rs. 500, 500rs, 500 inr, 500 rupaye, or plain isolated numbers like 500
  const amountPatterns = [
    /(?:rs\.?|inr|₹|rupaye|rupee(?:s)?)\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)/i,
    /(\d+(?:,\d+)*(?:\.\d{1,2})?)\s*(?:rs\.?|inr|₹|rupaye|rupee(?:s)?|\/-)/i,
    /\b(\d+(?:\.\d{1,2})?)\b/
  ];

  for (const pattern of amountPatterns) {
    const match = lower.match(pattern);
    if (match) {
      const numStr = (match[1] || match[0]).replace(/,/g, '');
      const parsed = parseFloat(numStr);
      // Reasonable expense filter (avoid matching 2026 as year or random single digits if another number exists)
      if (!isNaN(parsed) && parsed > 0 && parsed !== 2026 && parsed !== 2025) {
        amount = parsed;
        confidence += 0.2;
        break;
      }
    }
  }

  // 3. Extract Family Member / Payer
  // Example: "Papa ne", "Mummy ne", "Bhaiya ne", "Maine"
  for (const [memberName, keywords] of Object.entries(MEMBER_KEYWORDS)) {
    for (const kw of keywords) {
      const payerRegex = new RegExp(`\\b${kw}\\s*(?:ne|se|dwara|paid|gave)?\\b`, 'i');
      if (payerRegex.test(lower)) {
        if (lower.includes(`${kw} ko`) || lower.includes(`for ${kw}`) || lower.includes(`${kw} ke liye`)) {
          beneficiaryName = memberName;
        } else {
          payerName = memberName;
        }
        confidence += 0.15;
        break;
      }
    }
  }

  // 4. Extract Wallet / Payment Method
  if (type === 'TRANSFER') {
    // Check which wallet is strictly before "se" or "from"
    for (const [walletName, keywords] of Object.entries(WALLET_KEYWORDS)) {
      for (const kw of keywords) {
        if (new RegExp(`\\b${kw}\\s+(?:se|from)\\b`, 'i').test(lower)) {
          walletSuggestion = walletName;
          break;
        }
      }
      if (walletSuggestion) break;
    }
  }

  // Fallback for regular transactions or if source not found
  if (!walletSuggestion) {
    for (const [walletName, keywords] of Object.entries(WALLET_KEYWORDS)) {
      for (const kw of keywords) {
        const walletRegex = new RegExp(`\\b${kw}\\b`, 'i');
        if (walletRegex.test(lower)) {
          walletSuggestion = walletName;
          confidence += 0.15;
          break;
        }
      }
      if (walletSuggestion) break;
    }
  }


  // 5. Extract Category
  for (const [catName, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      const catRegex = new RegExp(`\\b${kw}\\b`, 'i');
      if (catRegex.test(lower)) {
        categorySuggestion = catName;
        confidence += 0.2;
        break;
      }
    }
    if (categorySuggestion) break;
  }

  // 6. Extract Vendor / Beneficiary if not found
  // e.g. "Ramesh ko 500 udhaar diye", "Sharma ji ko 2000 udhaar diye", "paid to Sharma Store"
  const leadingPersonMatch = text.match(/^([A-Za-z][a-zA-Z0-9\s.&]{1,24}?)\s+(?:ko|ne|se)\s+/i);
  if (leadingPersonMatch && leadingPersonMatch[1]) {
    const candidate = leadingPersonMatch[1].trim();
    if (!['cash', 'gpay', 'phonepe', 'paytm', 'sbi', 'hdfc', 'icici', 'upi', 'papa', 'mummy', 'bhaiya', 'didi', 'maine'].includes(candidate.toLowerCase())) {
      vendor = candidate;
    }
  }

  if (!vendor) {
    const vendorMatch = text.match(/(?:to|from|se|at|ko)\s+([A-Z][a-zA-Z0-9\s&]+?)(?:\s+(?:ko|se|for|ke liye|via|by|rs|inr|₹|\d|$))/i);
    if (vendorMatch && vendorMatch[1]) {
      const candidate = vendorMatch[1].trim();
      if (!['cash', 'gpay', 'phonepe', 'sbi', 'hdfc', 'icici', 'upi'].includes(candidate.toLowerCase())) {
        vendor = candidate;
      }
    }
  }

  // Enrich with itemized quantity/unit/rate/shop extraction from localHisabAI
  // CRITICAL: When quantity + unit is present (e.g. "10 kilo shakkar"), strictly use itemized.amount
  // so the quantity number (10) is NEVER mistaken for the rupee amount!
  const itemized = parseLocalHisabText(input);
  if (itemized.quantity && itemized.unit) {
    amount = itemized.amount;
  } else if (itemized.amount && itemized.amount > 0) {
    amount = itemized.amount;
  }

  // Ensure confidence is clamped
  confidence = Math.min(Math.max(confidence, 0.2), 0.98);

  return {
    rawText: itemized.rawText || text,
    amount,
    type: itemized.type || type,
    payerName: payerName || itemized.payerName,
    beneficiaryName: beneficiaryName || itemized.beneficiaryName,
    vendor: vendor || itemized.vendor,
    shopName: itemized.shopName,
    itemName: itemized.itemName,
    quantity: itemized.quantity,
    unit: itemized.unit,
    rate: itemized.rate,
    items: itemized.items,
    paymentMode: itemized.paymentMode,
    categorySuggestion: categorySuggestion || itemized.categorySuggestion,
    walletSuggestion: walletSuggestion || itemized.walletSuggestion,
    confidence,
  };
}

/**
 * Bank SMS Parser for Indian Banks & UPI notifications
 * Examples:
 * - "Dear SBI User, your A/C ending 4821 debited by Rs 450.00 on 12-Nov-26 via UPI transfer to RELIANCE RETAIL Ref 62391283"
 * - "HDFC Bank: Rs 1,250.00 spent on Card xx9012 at STARBUCKS on 11-NOV-26. Avl bal Rs 34,200.00"
 */
export function parseBankSms(smsText: string): {
  isBankSms: boolean;
  amount: number | null;
  type: TransactionType;
  bankName: string | null;
  accountLast4: string | null;
  vendor: string | null;
  category: string | null;
} {
  const text = smsText.trim();
  const lower = text.toLowerCase();

  const isBankSms =
    /(?:debited|credited|spent|withdrawn|txn of|transfer|a\/c|bank|upi|card)/i.test(lower);

  if (!isBankSms) {
    return {
      isBankSms: false,
      amount: null,
      type: 'EXPENSE',
      bankName: null,
      accountLast4: null,
      vendor: null,
      category: null,
    };
  }

  let type: TransactionType = 'EXPENSE';
  if (/(?:credited|received|deposit|refund)/i.test(lower)) {
    type = 'INCOME';
  }

  // 1. Amount Extraction
  let amount: number | null = null;
  const amountMatch = text.match(
    /(?:rs\.?|inr|₹|debited\s+by\s+(?:rs\.?|inr|₹)?|spent\s+(?:rs\.?|inr|₹)?)\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (amountMatch && amountMatch[1]) {
    amount = parseFloat(amountMatch[1].replace(/,/g, ''));
  }

  // 2. Bank Name
  let bankName: string | null = null;
  if (/sbi|state bank/i.test(text)) bankName = 'SBI Savings';
  else if (/hdfc/i.test(text)) bankName = 'HDFC Bank';
  else if (/icici/i.test(text)) bankName = 'ICICI Bank';
  else if (/axis/i.test(text)) bankName = 'Axis Bank';
  else if (/kotak/i.test(text)) bankName = 'Kotak Bank';
  else if (/pnb|punjab national/i.test(text)) bankName = 'PNB';
  else if (/upi|paytm|phonepe|gpay/i.test(text)) bankName = 'UPI / GPay';

  // 3. Account / Card Last 4 digits
  let accountLast4: string | null = null;
  const accMatch = text.match(/(?:a\/c|acct|card|ending)\s*(?:no\.?)?\s*([xX*]*(\d{3,4}))/i);
  if (accMatch && accMatch[2]) {
    accountLast4 = accMatch[2];
  }

  // 4. Vendor / Beneficiary
  let vendor: string | null = null;
  const vendorMatch = text.match(
    /(?:to|at|vpa|info|transfer\s+to)\s+([A-Za-z0-9\s._&-]+?)(?:\s+(?:on|ref|upi|avl|bal|avail|\.))/i
  );
  if (vendorMatch && vendorMatch[1]) {
    vendor = vendorMatch[1].trim();
  }

  // 5. Category from Vendor / Text
  let category: string | null = null;
  if (vendor) {
    const vLower = vendor.toLowerCase();
    for (const [catName, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (keywords.some(k => vLower.includes(k))) {
        category = catName;
        break;
      }
    }
  }

  return {
    isBankSms: true,
    amount,
    type,
    bankName,
    accountLast4,
    vendor,
    category: category || (type === 'INCOME' ? 'Salary & Income' : 'Utilities & Bills'),
  };
}
