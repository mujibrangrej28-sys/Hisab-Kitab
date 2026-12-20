export type NormalizerLang = 'hi' | 'en';

interface DictEntry {
  hi: string;
  en?: string; // Present ONLY for pure English words so EN mode keeps clean Title Case English
}

// Multi-word phrases (matched longest-first before token-level normalization)
const PHRASE_ENTRIES: Array<[string, DictEntry]> = [
  // Oils & Ghee
  ['sarson ka tel', { hi: 'सरसों तेल' }],
  ['sarso ka tel', { hi: 'सरसों तेल' }],
  ['sarson tel', { hi: 'सरसों तेल' }],
  ['sarso tel', { hi: 'सरसों तेल' }],
  ['mustard oil', { hi: 'सरसों तेल', en: 'Mustard Oil' }],
  ['mungfali ka tel', { hi: 'मूंगफली तेल' }],
  ['moongfali ka tel', { hi: 'मूंगफली तेल' }],
  ['mungfali tel', { hi: 'मूंगफली तेल' }],
  ['moongfali tel', { hi: 'मूंगफली तेल' }],
  ['groundnut oil', { hi: 'मूंगफली तेल', en: 'Groundnut Oil' }],
  ['soyabean oil', { hi: 'सोयाबीन तेल', en: 'Soybean Oil' }],
  ['soybean oil', { hi: 'सोयाबीन तेल', en: 'Soybean Oil' }],
  ['refined oil', { hi: 'रिफाइंड तेल', en: 'Refined Oil' }],
  ['coconut oil', { hi: 'नारियल तेल', en: 'Coconut Oil' }],
  ['nariyal tel', { hi: 'नारियल तेल' }],
  ['til ka tel', { hi: 'तिल तेल' }],
  ['deshi ghee', { hi: 'देसी घी' }],
  ['desi ghee', { hi: 'देसी घी' }],
  ['desi ghi', { hi: 'देसी घी' }],
  ['cow ghee', { hi: 'गाय घी', en: 'Cow Ghee' }],
  ['gaye ka ghee', { hi: 'गाय घी' }],

  // Spices
  ['kali mirch', { hi: 'काली मिर्च' }],
  ['kaali mirch', { hi: 'काली मिर्च' }],
  ['black pepper', { hi: 'काली मिर्च', en: 'Black Pepper' }],
  ['lal mirch', { hi: 'लाल मिर्च' }],
  ['laal mirch', { hi: 'लाल मिर्च' }],
  ['red chilli', { hi: 'लाल मिर्च', en: 'Red Chilli' }],
  ['red chili', { hi: 'लाल मिर्च', en: 'Red Chilli' }],
  ['hari mirch', { hi: 'हरी मिर्च' }],
  ['green chilli', { hi: 'हरी मिर्च', en: 'Green Chilli' }],
  ['green chili', { hi: 'हरी मिर्च', en: 'Green Chilli' }],
  ['garam masala', { hi: 'गरम मसाला' }],
  ['garm masala', { hi: 'गरम मसाला' }],
  ['dhaniya powder', { hi: 'धनिया पाउडर' }],
  ['dhania powder', { hi: 'धनिया पाउडर' }],
  ['coriander powder', { hi: 'धनिया पाउडर', en: 'Coriander Powder' }],
  ['haldi powder', { hi: 'हल्दी पाउडर' }],
  ['turmeric powder', { hi: 'हल्दी पाउडर', en: 'Turmeric Powder' }],
  ['mirchi powder', { hi: 'मिर्च पाउडर' }],
  ['mirch powder', { hi: 'मिर्च पाउडर' }],
  ['chilli powder', { hi: 'मिर्च पाउडर', en: 'Chilli Powder' }],
  ['jeera powder', { hi: 'जीरा पाउडर' }],
  ['chaat masala', { hi: 'चाट मसाला' }],
  ['sabji masala', { hi: 'सब्ज़ी मसाला' }],
  ['sabzi masala', { hi: 'सब्ज़ी मसाला' }],

  // Pulses & Staples
  ['chana dal', { hi: 'चना दाल' }],
  ['chana daal', { hi: 'चना दाल' }],
  ['chane ki dal', { hi: 'चना दाल' }],
  ['moong dal', { hi: 'मूंग दाल' }],
  ['mung dal', { hi: 'मूंग दाल' }],
  ['moong daal', { hi: 'मूंग दाल' }],
  ['toor dal', { hi: 'तूर दाल' }],
  ['arhar dal', { hi: 'तूर दाल' }],
  ['tuvar dal', { hi: 'तूर दाल' }],
  ['masoor dal', { hi: 'मसूर दाल' }],
  ['masur dal', { hi: 'मसूर दाल' }],
  ['urad dal', { hi: 'उड़द दाल' }],
  ['udad dal', { hi: 'उड़द दाल' }],
  ['chai patti', { hi: 'चाय पत्ती' }],
  ['chay patti', { hi: 'चाय पत्ती' }],
  ['chaay patti', { hi: 'चाय पत्ती' }],
  ['tea powder', { hi: 'चाय पत्ती', en: 'Tea Powder' }],
  ['tea leaves', { hi: 'चाय पत्ती', en: 'Tea Leaves' }],
  ['basmati chawal', { hi: 'बासमती चावल' }],
  ['basmati rice', { hi: 'बासमती चावल', en: 'Basmati Rice' }],
  ['gehu ka aata', { hi: 'गेहूं आटा' }],
  ['wheat flour', { hi: 'गेहूं आटा', en: 'Wheat Flour' }],
  ['gram flour', { hi: 'बेसन', en: 'Gram Flour' }],

  // Dairy & Beverages
  ['doodh packet', { hi: 'दूध पैकेट' }],
  ['dudh packet', { hi: 'दूध पैकेट' }],
  ['milk packet', { hi: 'दूध पैकेट', en: 'Milk Packet' }],
  ['doodh ka bill', { hi: 'दूध का बिल' }],
  ['dudh ka bill', { hi: 'दूध का बिल' }],
  ['milk bill', { hi: 'दूध का बिल', en: 'Milk Bill' }],
  ['cold drink', { hi: 'कोल्ड ड्रिंक', en: 'Cold Drink' }],

  // Vegetables
  ['patta gobhi', { hi: 'पत्ता गोभी' }],
  ['band gobhi', { hi: 'पत्ता गोभी' }],
  ['phool gobhi', { hi: 'फूल गोभी' }],
  ['ful gobhi', { hi: 'फूल गोभी' }],
  ['shimla mirch', { hi: 'शिमला मिर्च' }],
  ['simla mirch', { hi: 'शिमला मिर्च' }],
  ['hara dhaniya', { hi: 'हरा धनिया' }],
  ['hare matar', { hi: 'हरी मटर' }],
  ['green peas', { hi: 'हरी मटर', en: 'Green Peas' }],
  ['paav bhaji', { hi: 'पाव भाजी' }],
  ['pav bhaji', { hi: 'पाव भाजी' }],

  // Household & Soaps
  ['kapde dhone ka sabun', { hi: 'कपड़े धोने का साबुन' }],
  ['kapda sabun', { hi: 'कपड़े धोने का साबुन' }],
  ['washing soap', { hi: 'कपड़े धोने का साबुन', en: 'Washing Soap' }],
  ['nahane ka sabun', { hi: 'नहाने का साबुन' }],
  ['bath soap', { hi: 'नहाने का साबुन', en: 'Bath Soap' }],
  ['bartan sabun', { hi: 'बर्तन साबुन' }],
  ['dish soap', { hi: 'बर्तन साबुन', en: 'Dish Soap' }],
  ['washing powder', { hi: 'वॉशिंग पाउडर', en: 'Washing Powder' }],
  ['hair oil', { hi: 'हेयर ऑयल', en: 'Hair Oil' }],
  ['tooth paste', { hi: 'टूथपेस्ट', en: 'Toothpaste' }],
  ['tooth brush', { hi: 'टूथब्रश', en: 'Toothbrush' }],

  // Bills & Utilities
  ['gas cylinder', { hi: 'गैस सिलेंडर', en: 'Gas Cylinder' }],
  ['gas tanki', { hi: 'गैस सिलेंडर' }],
  ['bijli bill', { hi: 'बिजली बिल' }],
  ['bijli ka bill', { hi: 'बिजली बिल' }],
  ['electricity bill', { hi: 'बिजली बिल', en: 'Electricity Bill' }],
  ['mobile recharge', { hi: 'मोबाइल रिचार्ज', en: 'Mobile Recharge' }],
  ['phone recharge', { hi: 'मोबाइल रिचार्ज', en: 'Phone Recharge' }],
  ['pani ka bill', { hi: 'पानी का बिल' }],
  ['pani bill', { hi: 'पानी का बिल' }],
  ['water bill', { hi: 'पानी का बिल', en: 'Water Bill' }],
  ['internet bill', { hi: 'इंटरनेट बिल', en: 'Internet Bill' }],
  ['wifi bill', { hi: 'वाईफाई बिल', en: 'WiFi Bill' }],
  ['school fees', { hi: 'स्कूल फीस', en: 'School Fees' }],
  ['auto kiraya', { hi: 'ऑटो किराया' }],
  ['bus kiraya', { hi: 'बस किराया' }],
  ['train ticket', { hi: 'ट्रेन टिकट', en: 'Train Ticket' }],

  // Devanagari multi-word typo fixes
  ['चायपती', { hi: 'चाय पत्ती' }],
  ['चाय पति', { hi: 'चाय पत्ती' }],
  ['सरसो तेल', { hi: 'सरसों तेल' }],
  ['सरसों का तेल', { hi: 'सरसों तेल' }],
  ['देशी घी', { hi: 'देसी घी' }],
  ['तास के पत्ते', { hi: 'ताश के पत्ते' }],
  ['ताश के पत्ते', { hi: 'ताश के पत्ते' }],
];

// Single-word dictionary (Hinglish + Marwari -> always Hindi; Pure English -> HI in hi mode, Title Case EN in en mode)
const WORD_ENTRIES: Record<string, DictEntry> = {
  // === Staples & Sweeteners ===
  sakar: { hi: 'शक्कर' },
  shakar: { hi: 'शक्कर' },
  shakkar: { hi: 'शक्कर' },
  shkar: { hi: 'शक्कर' },
  sakkar: { hi: 'शक्कर' },
  sakkr: { hi: 'शक्कर' },
  shakr: { hi: 'शक्कर' },
  shakkr: { hi: 'शक्कर' },
  chini: { hi: 'शक्कर' },
  cheeni: { hi: 'शक्कर' },
  cheene: { hi: 'शक्कर' },
  sugar: { hi: 'शक्कर', en: 'Sugar' },
  suger: { hi: 'शक्कर', en: 'Sugar' },
  gud: { hi: 'गुड़' },
  gur: { hi: 'गुड़' },
  jaggery: { hi: 'गुड़', en: 'Jaggery' },
  shahad: { hi: 'शहद' },
  sahad: { hi: 'शहद' },
  honey: { hi: 'शहद', en: 'Honey' },
  mishri: { hi: 'मिश्री' },

  // === Flour & Grains ===
  aata: { hi: 'आटा' },
  atta: { hi: 'आटा' },
  ata: { hi: 'आटा' },
  flour: { hi: 'आटा', en: 'Flour' },
  maida: { hi: 'मैदा' },
  meda: { hi: 'मैदा' },
  besan: { hi: 'बेसन' },
  besn: { hi: 'बेसन' },
  suji: { hi: 'सूजी' },
  sooji: { hi: 'सूजी' },
  rava: { hi: 'सूजी' },
  semolina: { hi: 'सूजी', en: 'Semolina' },
  chawal: { hi: 'चावल' },
  chaval: { hi: 'चावल' },
  chawl: { hi: 'चावल' },
  rice: { hi: 'चावल', en: 'Rice' },
  poha: { hi: 'पोहा' },
  pohe: { hi: 'पोहा' },
  daliya: { hi: 'दलिया' },
  dalia: { hi: 'दलिया' },
  gehu: { hi: 'गेहूं' },
  gehun: { hi: 'गेहूं' },
  gehoon: { hi: 'गेहूं' },
  wheat: { hi: 'गेहूं', en: 'Wheat' },
  bajra: { hi: 'बाजरा' },
  bajri: { hi: 'बाजरा' },
  jowar: { hi: 'ज्वार' },
  jwar: { hi: 'ज्वार' },
  makka: { hi: 'मक्का' },
  makki: { hi: 'मक्का' },
  corn: { hi: 'मक्का', en: 'Corn' },
  sabudana: { hi: 'साबूदाना' },
  oats: { hi: 'ओट्स', en: 'Oats' },
  dal: { hi: 'दाल' },
  daal: { hi: 'दाल' },
  pulse: { hi: 'दाल', en: 'Pulse' },
  pulses: { hi: 'दाल', en: 'Pulses' },
  chana: { hi: 'चना' },
  chane: { hi: 'चना' },
  rajma: { hi: 'राजमा' },
  chole: { hi: 'छोले' },
  chhole: { hi: 'छोले' },
  moong: { hi: 'मूंग' },
  mung: { hi: 'मूंग' },
  urad: { hi: 'उड़द' },
  masoor: { hi: 'मसूर' },
  toor: { hi: 'तूर' },
  arhar: { hi: 'अरहर' },
  moth: { hi: 'मोठ' },
  matar: { hi: 'मटर' },
  mutter: { hi: 'मटर' },
  peas: { hi: 'मटर', en: 'Peas' },

  // === Dairy & Oils ===
  dudh: { hi: 'दूध' },
  doodh: { hi: 'दूध' },
  dood: { hi: 'दूध' },
  milk: { hi: 'दूध', en: 'Milk' },
  dahi: { hi: 'दही' },
  dahee: { hi: 'दही' },
  curd: { hi: 'दही', en: 'Curd' },
  yogurt: { hi: 'दही', en: 'Yogurt' },
  chach: { hi: 'छाछ' },
  chaach: { hi: 'छाछ' },
  chhachh: { hi: 'छाछ' },
  buttermilk: { hi: 'छाछ', en: 'Buttermilk' },
  lassi: { hi: 'लस्सी' },
  paneer: { hi: 'पनीर' },
  panir: { hi: 'पनीर' },
  cheese: { hi: 'चीज़', en: 'Cheese' },
  ghee: { hi: 'घी' },
  ghi: { hi: 'घी' },
  makkhan: { hi: 'मक्खन' },
  makhan: { hi: 'मक्खन' },
  butter: { hi: 'मक्खन', en: 'Butter' },
  cream: { hi: 'क्रीम', en: 'Cream' },
  mawa: { hi: 'मावा' },
  khoya: { hi: 'खोया' },
  tel: { hi: 'तेल' },
  tail: { hi: 'तेल' },
  oil: { hi: 'तेल', en: 'Oil' },
  sarso: { hi: 'सरसों' },
  sarson: { hi: 'सरसों' },

  // === Vegetables ===
  sabji: { hi: 'सब्ज़ी' },
  sabzi: { hi: 'सब्ज़ी' },
  subji: { hi: 'सब्ज़ी' },
  vegetable: { hi: 'सब्ज़ी', en: 'Vegetable' },
  vegetables: { hi: 'सब्ज़ी', en: 'Vegetables' },
  aalu: { hi: 'आलू' },
  alu: { hi: 'आलू' },
  aloo: { hi: 'आलू' },
  batata: { hi: 'आलू' },
  potato: { hi: 'आलू', en: 'Potato' },
  poteto: { hi: 'आलू', en: 'Potato' },
  pyaj: { hi: 'प्याज' },
  pyaz: { hi: 'प्याज' },
  piyaj: { hi: 'प्याज' },
  kanda: { hi: 'प्याज' },
  onion: { hi: 'प्याज', en: 'Onion' },
  onien: { hi: 'प्याज', en: 'Onion' },
  tamatar: { hi: 'टमाटर' },
  tamater: { hi: 'टमाटर' },
  tmatar: { hi: 'टमाटर' },
  tomato: { hi: 'टमाटर', en: 'Tomato' },
  tomatto: { hi: 'टमाटर', en: 'Tomato' },
  gobhi: { hi: 'गोभी' },
  gobi: { hi: 'गोभी' },
  cabbage: { hi: 'पत्ता गोभी', en: 'Cabbage' },
  cauliflower: { hi: 'फूल गोभी', en: 'Cauliflower' },
  bhindi: { hi: 'भिंडी' },
  bhendi: { hi: 'भिंडी' },
  bhindii: { hi: 'भिंडी' },
  okra: { hi: 'भिंडी', en: 'Okra' },
  baingan: { hi: 'बैंगन' },
  bengan: { hi: 'बैंगन' },
  brinjal: { hi: 'बैंगन', en: 'Brinjal' },
  lauki: { hi: 'लौकी' },
  loki: { hi: 'लौकी' },
  ghiya: { hi: 'लौकी' },
  tinde: { hi: 'टिंडा' },
  tinda: { hi: 'टिंडा' },
  karela: { hi: 'करेला' },
  palak: { hi: 'पालक' },
  spinach: { hi: 'पालक', en: 'Spinach' },
  gajar: { hi: 'गाजर' },
  gaajar: { hi: 'गाजर' },
  carrot: { hi: 'गाजर', en: 'Carrot' },
  mooli: { hi: 'मूली' },
  muli: { hi: 'मूली' },
  radish: { hi: 'मूली', en: 'Radish' },
  kheera: { hi: 'खीरा' },
  khira: { hi: 'खीरा' },
  kakdi: { hi: 'खीरा' },
  cucumber: { hi: 'खीरा', en: 'Cucumber' },
  lahsun: { hi: 'लहसुन' },
  lasan: { hi: 'लहसुन' },
  lehsun: { hi: 'लहसुन' },
  garlic: { hi: 'लहसुन', en: 'Garlic' },
  adrak: { hi: 'अदरक' },
  adrakh: { hi: 'अदरक' },
  ginger: { hi: 'अदरक', en: 'Ginger' },
  nimbu: { hi: 'नींबू' },
  neebu: { hi: 'नींबू' },
  nimboo: { hi: 'नींबू' },
  lemon: { hi: 'नींबू', en: 'Lemon' },
  torai: { hi: 'तोरई' },
  turai: { hi: 'तोरई' },
  gawar: { hi: 'ग्वार' },
  guar: { hi: 'ग्वार' },
  kaddu: { hi: 'कद्दू' },
  arbi: { hi: 'अरबी' },
  capsicum: { hi: 'शिमला मिर्च', en: 'Capsicum' },

  // === Spices ===
  namak: { hi: 'नमक' },
  namk: { hi: 'नमक' },
  loon: { hi: 'नमक' },
  salt: { hi: 'नमक', en: 'Salt' },
  mirch: { hi: 'मिर्च' },
  mirchi: { hi: 'मिर्च' },
  mirchee: { hi: 'मिर्च' },
  chilli: { hi: 'मिर्च', en: 'Chilli' },
  chili: { hi: 'मिर्च', en: 'Chilli' },
  pepper: { hi: 'काली मिर्च', en: 'Pepper' },
  haldi: { hi: 'हल्दी' },
  haldee: { hi: 'हल्दी' },
  turmeric: { hi: 'हल्दी', en: 'Turmeric' },
  dhaniya: { hi: 'धनिया' },
  dhania: { hi: 'धनिया' },
  coriander: { hi: 'धनिया', en: 'Coriander' },
  jeera: { hi: 'जीरा' },
  jira: { hi: 'जीरा' },
  cumin: { hi: 'जीरा', en: 'Cumin' },
  ajwain: { hi: 'अजवाइन' },
  saunf: { hi: 'सौंफ' },
  sonf: { hi: 'सौंफ' },
  hing: { hi: 'हींग' },
  heeng: { hi: 'हींग' },
  rai: { hi: 'राई' },
  raai: { hi: 'राई' },
  methi: { hi: 'मेथी' },
  laung: { hi: 'लौंग' },
  long: { hi: 'लौंग' },
  elaichi: { hi: 'इलायची' },
  ilaychi: { hi: 'इलायची' },
  cardamom: { hi: 'इलायची', en: 'Cardamom' },
  masala: { hi: 'मसाला' },
  dalchini: { hi: 'दालचीनी' },
  tejpatta: { hi: 'तेजपत्ता' },
  imli: { hi: 'इमली' },
  amchur: { hi: 'अमचूर' },
  kasuri: { hi: 'कसूरी' },
  kesar: { hi: 'केसर' },

  // === Beverages ===
  chai: { hi: 'चाय' },
  chay: { hi: 'चाय' },
  chaay: { hi: 'चाय' },
  tea: { hi: 'चाय', en: 'Tea' },
  coffee: { hi: 'कॉफी', en: 'Coffee' },
  kafi: { hi: 'कॉफी' },
  juice: { hi: 'जूस', en: 'Juice' },
  sharbat: { hi: 'शरबत' },
  pani: { hi: 'पानी' },
  paani: { hi: 'पानी' },
  water: { hi: 'पानी', en: 'Water' },

  // === Fruits ===
  kela: { hi: 'केला' },
  kele: { hi: 'केला' },
  banana: { hi: 'केला', en: 'Banana' },
  seb: { hi: 'सेब' },
  sev: { hi: 'सेब' },
  apple: { hi: 'सेब', en: 'Apple' },
  aam: { hi: 'आम' },
  mango: { hi: 'आम', en: 'Mango' },
  angoor: { hi: 'अंगूर' },
  angur: { hi: 'अंगूर' },
  grapes: { hi: 'अंगूर', en: 'Grapes' },
  santara: { hi: 'संतरा' },
  santra: { hi: 'संतरा' },
  orange: { hi: 'संतरा', en: 'Orange' },
  anar: { hi: 'अनार' },
  anaar: { hi: 'अनार' },
  pomegranate: { hi: 'अनार', en: 'Pomegranate' },
  papita: { hi: 'पपीता' },
  papaya: { hi: 'पपीता', en: 'Papaya' },
  amrood: { hi: 'अमरूद' },
  guava: { hi: 'अमरूद', en: 'Guava' },
  tarbooj: { hi: 'तरबूज' },
  watermelon: { hi: 'तरबूज', en: 'Watermelon' },
  kharbooja: { hi: 'खरबूजा' },
  chikoo: { hi: 'चीकू' },
  litchi: { hi: 'लीची' },
  nariyal: { hi: 'नारियल' },
  coconut: { hi: 'नारियल', en: 'Coconut' },

  // === Dry Fruits ===
  kaju: { hi: 'काजू' },
  kajoo: { hi: 'काजू' },
  cashew: { hi: 'काजू', en: 'Cashew' },
  badam: { hi: 'बादाम' },
  badaam: { hi: 'बादाम' },
  almond: { hi: 'बादाम', en: 'Almond' },
  kishmish: { hi: 'किशमिश' },
  kismis: { hi: 'किशमिश' },
  raisin: { hi: 'किशमिश', en: 'Raisin' },
  akhrot: { hi: 'अखरोट' },
  walnut: { hi: 'अखरोट', en: 'Walnut' },
  pista: { hi: 'पिस्ता' },
  anjeer: { hi: 'अंजीर' },
  moongfali: { hi: 'मूंगफली' },
  mungfali: { hi: 'मूंगफली' },
  peanut: { hi: 'मूंगफली', en: 'Peanut' },
  peanuts: { hi: 'मूंगफली', en: 'Peanuts' },
  khajoor: { hi: 'खजूर' },
  makhana: { hi: 'मखाना' },

  // === Snacks & Bakery ===
  biscuit: { hi: 'बिस्किट', en: 'Biscuit' },
  biscuits: { hi: 'बिस्किट', en: 'Biscuits' },
  biskut: { hi: 'बिस्किट' },
  biskit: { hi: 'बिस्किट' },
  namkeen: { hi: 'नमकीन' },
  namkin: { hi: 'नमकीन' },
  bread: { hi: 'ब्रेड', en: 'Bread' },
  bred: { hi: 'ब्रेड', en: 'Bread' },
  rusk: { hi: 'रस्क', en: 'Rusk' },
  tost: { hi: 'टोस्ट' },
  toss: { hi: 'टोस्ट' },
  toast: { hi: 'टोस्ट', en: 'Toast' },
  maggi: { hi: 'मैगी' },
  maggie: { hi: 'मैगी' },
  noodles: { hi: 'मैगी', en: 'Noodles' },
  samosa: { hi: 'समोसा' },
  kachori: { hi: 'कचौरी' },
  jalebi: { hi: 'जलेबी' },
  mithai: { hi: 'मिठाई' },
  mithayi: { hi: 'मिठाई' },
  sweets: { hi: 'मिठाई', en: 'Sweets' },
  chips: { hi: 'चिप्स', en: 'Chips' },
  chocolate: { hi: 'चॉकलेट', en: 'Chocolate' },
  cake: { hi: 'केक', en: 'Cake' },
  bhujia: { hi: 'भुजिया' },
  papad: { hi: 'पापड़' },
  achar: { hi: 'अचार' },
  sauce: { hi: 'सॉस', en: 'Sauce' },
  ketchup: { hi: 'केचप', en: 'Ketchup' },
  roti: { hi: 'रोटी' },
  paratha: { hi: 'पराठा' },
  poha_mix: { hi: 'पोहा' },
  nashta: { hi: 'नाश्ता' },
  khana: { hi: 'खाना' },
  egg: { hi: 'अंडा', en: 'Egg' },
  eggs: { hi: 'अंडे', en: 'Eggs' },
  anda: { hi: 'अंडा' },
  ande: { hi: 'अंडे' },

  // === Household, Personal Care & Medicine ===
  sabun: { hi: 'साबुन' },
  saboon: { hi: 'साबुन' },
  soap: { hi: 'साबुन', en: 'Soap' },
  surf: { hi: 'सर्फ़' },
  sarf: { hi: 'सर्फ़' },
  detergent: { hi: 'सर्फ़', en: 'Detergent' },
  shampoo: { hi: 'शैम्पू', en: 'Shampoo' },
  shampu: { hi: 'शैम्पू' },
  toothpaste: { hi: 'टूथपेस्ट', en: 'Toothpaste' },
  colgate: { hi: 'टूथपेस्ट' },
  manjan: { hi: 'मंजन' },
  agarbatti: { hi: 'अगरबत्ती' },
  dhoop: { hi: 'धूप' },
  incense: { hi: 'अगरबत्ती', en: 'Incense' },
  machis: { hi: 'माचिस' },
  maachis: { hi: 'माचिस' },
  matchbox: { hi: 'माचिस', en: 'Matchbox' },
  jhadu: { hi: 'झाड़ू' },
  pocha: { hi: 'पोछा' },
  harpic: { hi: 'हार्पिक' },
  phenyl: { hi: 'फिनाइल' },
  tissue: { hi: 'टिशू', en: 'Tissue' },
  diaper: { hi: 'डायपर', en: 'Diaper' },
  dawai: { hi: 'दवाई' },
  dawa: { hi: 'दवाई' },
  dava: { hi: 'दवाई' },
  davai: { hi: 'दवाई' },
  medicine: { hi: 'दवाई', en: 'Medicine' },
  tablet: { hi: 'गोली', en: 'Tablet' },
  tablets: { hi: 'गोली', en: 'Tablets' },
  cylinder: { hi: 'गैस सिलेंडर', en: 'Gas Cylinder' },

  // === Fuel, Travel & Utilities ===
  petrol: { hi: 'पेट्रोल', en: 'Petrol' },
  patrol: { hi: 'पेट्रोल', en: 'Petrol' },
  diesel: { hi: 'डीज़ल', en: 'Diesel' },
  dizal: { hi: 'डीज़ल' },
  kiraya: { hi: 'किराया' },
  bhada: { hi: 'किराया' },
  rent: { hi: 'किराया', en: 'Rent' },
  fare: { hi: 'किराया', en: 'Fare' },
  recharge: { hi: 'रिचार्ज', en: 'Recharge' },
  ticket: { hi: 'टिकट', en: 'Ticket' },
  parking: { hi: 'पार्किंग', en: 'Parking' },
  toll: { hi: 'टोल', en: 'Toll' },
  bijli: { hi: 'बिजली' },
  gas: { hi: 'गैस', en: 'Gas' },

  // === Devanagari Common Typo & Hindi/Rajasthani STT Fixes ===
  'तास': { hi: 'टोस्ट' },
  'ताश': { hi: 'टोस्ट' },
  'टॉस': { hi: 'टोस्ट' },
  'टोस': { hi: 'टोस्ट' },
  'टोस्ट': { hi: 'टोस्ट' },
  'टौस्ट': { hi: 'टोस्ट' },
  'छास': { hi: 'छाछ' },
  'छाच': { hi: 'छाछ' },
  'लसण': { hi: 'लहसुन' },
  'लसन': { hi: 'लहसुन' },
  'धणिया': { hi: 'धनिया' },
  'लूण': { hi: 'नमक' },
  'लुण': { hi: 'नमक' },
  'कचोरी': { hi: 'कचौरी' },
  'कचौड़ी': { hi: 'कचौरी' },
  'समोशा': { hi: 'समोसा' },
  'सर्फ': { hi: 'सर्फ़' },
  'सरफ': { hi: 'सर्फ़' },
  'माचीस': { hi: 'माचिस' },
  'माचिश': { hi: 'माचिस' },
  'अगरबती': { hi: 'अगरबत्ती' },
  'मोमबती': { hi: 'मोमबत्ती' },
  'विस्कीट': { hi: 'बिस्किट' },
  'बरेड': { hi: 'ब्रेड' },
  'ब्रैड': { hi: 'ब्रेड' },
  'डलिया': { hi: 'दलिया' },
  'पोवा': { hi: 'पोहा' },
  'बेशन': { hi: 'बेसन' },
  'सुजी': { hi: 'सूजी' },
  'पनिर': { hi: 'पनीर' },
  'जिरा': { hi: 'जीरा' },
  'सक्कर': { hi: 'शक्कर' },
  'सकर': { hi: 'शक्कर' },
  'शकर': { hi: 'शक्कर' },
  'शकर्र': { hi: 'शक्कर' },
  'गुड': { hi: 'गुड़' },
  'अटा': { hi: 'आटा' },
  'आट्टा': { hi: 'आटा' },
  'मेदा': { hi: 'मैदा' },
  'मेगी': { hi: 'मैगी' },
  'मॅगी': { hi: 'मैगी' },
  'नमकिन': { hi: 'नमकीन' },
  'जलेबि': { hi: 'जलेबी' },
  'आलु': { hi: 'आलू' },
  'दुध': { hi: 'दूध' },
  'टमातर': { hi: 'टमाटर' },
  'पिआज': { hi: 'प्याज' },
  'प्याज़': { hi: 'प्याज' },
  'प्याज़': { hi: 'प्याज' },
  'चवल': { hi: 'चावल' },
  'नमख': { hi: 'नमक' },
  'दहि': { hi: 'दही' },
  'घीं': { hi: 'घी' },
  'सब्जी': { hi: 'सब्ज़ी' },
  'सब्ज़ी': { hi: 'सब्ज़ी' },
  'पनीर्': { hi: 'पनीर' },
  'लहसून': { hi: 'लहसुन' },
  'अदरख': { hi: 'अदरक' },
  'निंबू': { hi: 'नींबू' },
  'केले': { hi: 'केला' },
  'धनीया': { hi: 'धनिया' },
  'जीर': { hi: 'जीरा' },
  'मिरच': { hi: 'मिर्च' },
  'मीर्च': { hi: 'मिर्च' },
  'हल्दि': { hi: 'हल्दी' },
  'बिस्कुट': { hi: 'बिस्किट' },
  'चायपत्ती': { hi: 'चाय पत्ती' },
};

// Sort phrases longest-first so multi-word phrases always win over single words
const SORTED_PHRASES = [...PHRASE_ENTRIES].sort((a, b) => b[0].length - a[0].length);

// ASCII keys eligible for bounded fuzzy spell correction (length >= 5)
const FUZZY_KEYS = Object.keys(WORD_ENTRIES).filter(
  (k) => /^[a-z]+$/.test(k) && k.length >= 5
);

// Common non-grocery / person / accounting words that must NEVER be fuzzy-rewritten
const PROTECTED_WORDS = new Set([
  'chanda', 'udhaar', 'udhar', 'kharcha', 'kharch', 'salary', 'fees', 'bonus',
  'income', 'ramesh', 'suresh', 'meera', 'sharma', 'verma', 'mahesh', 'rajesh',
  'mukesh', 'naresh', 'dinesh', 'rakesh', 'ganesh', 'lokesh', 'sunita', 'anita',
  'kavita', 'savita', 'babita', 'mamta', 'pooja', 'priya', 'kiran', 'seema',
  'geeta', 'reeta', 'radha', 'kamla', 'vimla', 'rekha', 'deepak', 'ashok',
  'vijay', 'sanjay', 'manoj', 'sunil', 'vinod', 'pramod', 'kamal', 'karan',
  'arjun', 'rohan', 'mohan', 'sohan', 'gopal', 'govind', 'kishan', 'milan',
  'nikhil', 'rahul', 'rohit', 'sumit', 'ankit', 'mohit', 'lalit', 'sachin',
  'vipin', 'nitin', 'jatin', 'tarun', 'varun', 'harish', 'girish', 'manish',
  'satish', 'ashish', 'pankaj', 'neeraj', 'dheeraj', 'suraj', 'bharat', 'bhabhi',
  'chacha', 'chachi', 'mummy', 'bhaiya', 'doctor', 'master', 'driver', 'mistri',
  'labour', 'majdur', 'mazdur', 'worker', 'staff', 'kirana', 'store', 'market',
  'hotel', 'school', 'office', 'general', 'personal', 'family', 'hisab', 'total',
  'balance', 'expense', 'amount', 'profit', 'other', 'bill', 'rani', 'raju',
]);

function resolveEntry(entry: DictEntry, appLang: NormalizerLang): string {
  if (appLang === 'en' && entry.en) {
    return entry.en;
  }
  return entry.hi;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function findFuzzyMatchKey(lowerWord: string): string | null {
  if (!/^[a-z]+$/.test(lowerWord)) return null;
  if (lowerWord.length < 5) return null;
  if (PROTECTED_WORDS.has(lowerWord)) return null;

  const maxDist = lowerWord.length >= 8 ? 2 : 1;
  const firstChar = lowerWord[0];

  let bestKey: string | null = null;
  let bestDist = maxDist + 1;
  let tied = false;

  for (const key of FUZZY_KEYS) {
    if (key[0] !== firstChar) continue;
    if (Math.abs(lowerWord.length - key.length) > 1) continue;
    const dist = levenshtein(lowerWord, key);
    if (dist <= maxDist) {
      if (dist < bestDist) {
        bestDist = dist;
        bestKey = key;
        tied = false;
      } else if (dist === bestDist && bestKey) {
        // Tie-break strictly on exact same length; otherwise refuse to guess
        const curDiff = Math.abs(key.length - lowerWord.length);
        const bestDiff = Math.abs(bestKey.length - lowerWord.length);
        if (curDiff < bestDiff) {
          bestKey = key;
          tied = false;
        } else if (curDiff === bestDiff && WORD_ENTRIES[key].hi !== WORD_ENTRIES[bestKey].hi) {
          tied = true;
        }
      }
    }
  }

  return tied ? null : bestKey;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const EDGE_POSTPOSITIONS = new Set([
  'के', 'का', 'की', 'को', 'में', 'से', 'पर', 'वाला', 'वाली', 'वाले', 'लिए',
]);

const TOAST_STT_WORDS = new Set([
  'तास', 'ताश', 'टॉस', 'टोस', 'टोस्ट', 'टौस्ट', 'tost', 'toss', 'toast',
]);

/**
 * Trims ONLY leading and trailing standalone Hindi postpositions using Unicode-safe whitespace boundaries.
 * Preserves middle phrases like "दूध का बिल" and "ताश के पत्ते" untouched.
 */
export function stripEdgePostpositions(rawText: string): string {
  const tokens = String(rawText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  while (tokens.length > 0 && EDGE_POSTPOSITIONS.has(tokens[0])) {
    tokens.shift();
  }
  while (tokens.length > 0 && EDGE_POSTPOSITIONS.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  return tokens.join(' ');
}

const PURE_NAME_CURRENCY_WORDS =
  '(?:रुपये|रुपए|रूपये|रुपीस|रुपीज़|रुपीज|रुपया|रु\\.?|ruppes|rupes|rupis|rupaye|rupaiye|rupay|rupees?|rupee|inr|rs\\.?|₹)';
const PURE_NAME_PKT_WORDS =
  '(?:पैकेट|पैकिट|पैक|packets?|pkts?|pkt|packs?)';
const PURE_NAME_UNIT_WORDS =
  '(?:किलोग्राम|किलो|किग्रा|ग्राम|ग्रा\\.?|लीटर|लिटर|मिलीलीटर|मिली|पैकेट|पैकिट|पैक|पीस|नग|बोरी|कट्टा|दर्जन|kgs?|kilos?|gms?|grams?|litres?|liters?|ltrs?|ml|packets?|pkts?|pkt|packs?|pieces?|pcs?|pc|bags?|dozen|doz)';
const PURE_NAME_COUNT_WORDS =
  '(?:वन|टू|थ्री|फोर|फ़ोर|फाइव|फ़ाइव|सिक्स|सेवन|एट|नाइन|टेन)';

/**
 * Strips leaked prices, currency symbols/words, per-unit rate phrases, standalone
 * Hindi-script English count words, orphaned extracted unit words, and edge postpositions.
 * Preserves legitimate phrases like "दूध पैकेट" (when extractedUnit !== 'pkt'),
 * "वनस्पति घी", "ताश के पत्ते", and "दूध का बिल".
 */
export function sanitizePureItemName(
  rawName: string,
  options?: { extractedUnit?: string }
): string {
  let s = String(rawName || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';

  // Remove rate expressions like "@ 25", "₹25 पर पैकेट", "25 प्रति किलो", "पर रुपीस", "के भाव"
  s = s
    .replace(new RegExp(`(?:^|\\s)@\\s*\\d+(?:\\.\\d+)?(?=$|\\s)`, 'gi'), ' ')
    .replace(
      new RegExp(
        `(?:^|(?<=\\s))(?:₹|rs\\.?|inr)\\s*\\d+(?:\\.\\d+)?\\s*(?:प्रति|पर|per|each|\\/)?\\s*(?:${PURE_NAME_UNIT_WORDS}|${PURE_NAME_CURRENCY_WORDS})?(?=$|[\\s,.;:!?])`,
        'gi'
      ),
      ' '
    )
    .replace(
      new RegExp(
        `(?:^|(?<=\\s))\\d+(?:\\.\\d+)?\\s*${PURE_NAME_CURRENCY_WORDS}\\s*(?:प्रति|पर|per|each|\\/)?\\s*(?:${PURE_NAME_UNIT_WORDS}|${PURE_NAME_CURRENCY_WORDS})?(?=$|[\\s,.;:!?])`,
        'gi'
      ),
      ' '
    )
    .replace(
      new RegExp(
        `(?:^|(?<=\\s))\\d+(?:\\.\\d+)?\\s*(?:के\\s*भाव|भाव\\s*से|प्रति\\s*${PURE_NAME_UNIT_WORDS}|पर\\s*${PURE_NAME_UNIT_WORDS}|per\\s*${PURE_NAME_UNIT_WORDS}|\\/${PURE_NAME_UNIT_WORDS})(?=$|[\\s,.;:!?])`,
        'gi'
      ),
      ' '
    )
    .replace(
      new RegExp(
        `(?:^|(?<=\\s))(?:प्रति|पर|per|each)\\s+${PURE_NAME_CURRENCY_WORDS}(?=$|[\\s,.;:!?])`,
        'gi'
      ),
      ' '
    )
    .replace(
      new RegExp(
        `(?:^|(?<=\\s))\\d+(?:\\.\\d+)?\\s*${PURE_NAME_UNIT_WORDS}(?=$|[\\s,.;:!?])`,
        'gi'
      ),
      ' '
    )
    .replace(
      new RegExp(
        `(?:^|(?<=\\s))(?:के\\s*भाव|भाव\\s*से|लिखो|लिख\\s*दो|जोड़ो|जोड़\\s*दो|डालो|ऐड\\s*करो|बनाओ)(?=$|[\\s,.;:!?])`,
        'gi'
      ),
      ' '
    );

  // Remove any remaining standalone currency words/symbols & lone numbers
  s = s
    .replace(
      new RegExp(`(?:^|(?<=\\s))${PURE_NAME_CURRENCY_WORDS}(?=$|[\\s,.;:!?])`, 'gi'),
      ' '
    )
    .replace(/(?:^|(?<=\s))₹(?=$|\s)/g, ' ')
    .replace(/₹\s*\d+(?:\.\d+)?/g, ' ')
    .replace(/(?:^|(?<=\s))\/-(?=$|\s)/g, ' ')
    .replace(/(?:^|(?<=\s))\d+(?:\.\d+)?(?=$|\s)/g, ' ')
    .replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${PURE_NAME_COUNT_WORDS}(?![\\p{L}\\p{N}])`, 'gu'),
      ' '
    );

  // Remove orphaned unit words ONLY when matching the already-extracted unit (e.g. pkt)
  // so legitimate item names like "दूध पैकेट" (when unit is not 'pkt') stay intact.
  const extUnit = (options?.extractedUnit || '').trim().toLowerCase();
  if (extUnit === 'pkt' || extUnit === 'packet' || extUnit === 'packets') {
    s = s.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${PURE_NAME_PKT_WORDS}(?![\\p{L}\\p{N}])`, 'giu'),
      ' '
    );
  } else if (extUnit === 'kg' || extUnit === 'gm') {
    s = s.replace(
      /(?<![\p{L}\p{N}])(?:किलोग्राम|किलो|किग्रा|ग्राम|ग्रा\.?|kgs?|kilos?|gms?|grams?)(?![\p{L}\p{N}])/giu,
      ' '
    );
  } else if (extUnit === 'ltr' || extUnit === 'ml') {
    s = s.replace(
      /(?<![\p{L}\p{N}])(?:लीटर|लिटर|मिलीलीटर|मिली|litres?|liters?|ltrs?|ml)(?![\p{L}\p{N}])/giu,
      ' '
    );
  }

  s = s
    .replace(/[₹,.:;!?/|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return stripEdgePostpositions(s);
}

/**
 * Deterministic, 100% offline grocery item name normalizer & Hinglish-to-Hindi converter.
 * - Hinglish & Marwari words -> ALWAYS clean Hindi Devanagari (`sakar` -> `शक्कर`, `aalu` -> `आलू`).
 * - Pure English grocery words -> Hindi Devanagari in `'hi'` mode, Title Case English in `'en'` mode.
 * - Already-Devanagari typos & STT mishearings -> clean Hindi Devanagari (`तास/ताश/टॉस` -> `टोस्ट`).
 * - Guard: preserves playing cards (`ताश के पत्ते` / `पत्ते` / `पत्ता` / `cards`) untouched.
 * - Trims ONLY edge postpositions (`के तास` -> `टोस्ट`), preserving middle postpositions (`दूध का बिल`).
 */
export function normalizeItemName(
  rawName: string,
  appLang: NormalizerLang = 'hi'
): string {
  const trimmed = stripEdgePostpositions(String(rawName || '').replace(/\s+/g, ' ').trim());
  if (!trimmed) return '';

  const isPlayingCardsPhrase = /(?:पत्ते|पत्ता|\bcards?\b)/i.test(trimmed);

  // Fast exact full-string lookup first (handles multi-word phrases & exact single words)
  const fullLower = trimmed.toLowerCase();
  if (!(isPlayingCardsPhrase && TOAST_STT_WORDS.has(fullLower))) {
    const directWord = WORD_ENTRIES[fullLower];
    if (directWord) {
      return resolveEntry(directWord, appLang);
    }
  }
  for (const [phrase, entry] of SORTED_PHRASES) {
    if (fullLower === phrase) {
      return resolveEntry(entry, appLang);
    }
  }

  // Step 1: Replace longest matching multi-word phrases safely with placeholders
  let working = trimmed;
  const placeholders: string[] = [];

  for (const [phrase, entry] of SORTED_PHRASES) {
    const isAscii = /^[a-z0-9\s]+$/.test(phrase);
    const pattern = isAscii
      ? new RegExp(`(?:^|(?<=[\\s,/\\-]))${escapeRegex(phrase)}(?=$|[\\s,/\\-])`, 'gi')
      : new RegExp(`(?:^|(?<=[\\s,/\\-]))${escapeRegex(phrase)}(?=$|[\\s,/\\-])`, 'g');
    if (pattern.test(working)) {
      const replacement = resolveEntry(entry, appLang);
      working = working.replace(pattern, () => {
        const idx = placeholders.push(replacement) - 1;
        return `\uE000${idx}\uE001`;
      });
    }
  }

  // Step 2: Normalize remaining individual tokens (exact lookup first, then guarded fuzzy)
  const tokens = working.split(' ').map((tok) => {
    if (!tok) return tok;
    if (tok.startsWith('\uE000') && tok.endsWith('\uE001')) return tok;

    const lower = tok.toLowerCase();
    if (isPlayingCardsPhrase && TOAST_STT_WORDS.has(lower)) {
      return tok;
    }
    const exact = WORD_ENTRIES[lower];
    if (exact) {
      return resolveEntry(exact, appLang);
    }

    const fuzzyKey = findFuzzyMatchKey(lower);
    if (fuzzyKey && WORD_ENTRIES[fuzzyKey]) {
      return resolveEntry(WORD_ENTRIES[fuzzyKey], appLang);
    }

    return tok;
  });

  // Step 3: Restore phrase placeholders, trim any remaining edge postpositions, and clean whitespace
  return stripEdgePostpositions(
    tokens
      .join(' ')
      .replace(/\uE000(\d+)\uE001/g, (_m, idxStr: string) => placeholders[Number(idxStr)] ?? '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
