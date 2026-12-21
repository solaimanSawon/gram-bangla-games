export * from './penFightLobby.js';
export * from './ludo/index.js';
export * from './ludoOnline.js';
export * from './boardOnline.js';
export * from './carromOnline.js';
export * from './snakesLaddersOnline.js';

export type GameStatus = 'featured' | 'coming_soon';

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
}

export interface GameSummary {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  subtitleBn: string;
  descriptionBn: string;
  status: GameStatus;
  playersLabelBn: string;
  durationLabelBn: string;
  categoryBn: string;
  accent: 'terracotta' | 'paddy' | 'marigold' | 'river' | 'bamboo';
  featured?: boolean;
}

export const APP_META = {
  brandEn: 'GramBangla Games',
  brandBn: 'গ্রামবাংলা গেমস',
  taglineBn: 'শৈশবের গ্রামীণ খেলা, এখন আপনার ব্রাউজারে',
  version: '0.1.0',
} as const;

export const GAMES_CATALOG: readonly GameSummary[] = [
  {
    id: 'seven-stones',
    slug: 'seven-stones',
    nameEn: 'Seven Stones (Sat Chara)',
    nameBn: 'সাতচাড়া',
    subtitleBn: 'নিশানা, দৌড় আর দলীয় কৌশলের চিরচেনা খেলা',
    descriptionBn:
      'মাটির সাতটি চাড়া সাজিয়ে বল ছুড়ে ভেঙে ফেলা আর প্রতিপক্ষের বল এড়িয়ে আবার চাড়াগুলো সাজানোর রোমাঞ্চকর গ্রামীণ খেলা।',
    status: 'featured',
    playersLabelBn: '২–৮ জন খেলোয়াড়',
    durationLabelBn: '৫–১০ মিনিট',
    categoryBn: 'দলীয় মাঠের খেলা',
    accent: 'terracotta',
    featured: true,
  },
  {
    id: 'pen-fight',
    slug: 'pen-fight',
    nameEn: 'Pen Fight',
    nameBn: 'কলম টোক্কা',
    subtitleBn: 'স্কুল বেঞ্চের কৌশল, স্পিন আর শেষ মুহূর্তের সেভ',
    descriptionBn:
      'কাঠের ডেস্কে কলম টেনে টোক্কা দিয়ে প্রতিপক্ষের কলম ফেলে দেওয়ার ক্লাসিক স্কুল-জীবনের খেলা — এআই বনাম অথবা এক ডিভাইসে ২ জন।',
    status: 'featured',
    playersLabelBn: '১–২ জন (এআই / ২ জন)',
    durationLabelBn: '৩–৫ মিনিট',
    categoryBn: 'স্কুল বেঞ্চের খেলা',
    accent: 'marigold',
    featured: true,
  },
  {
    id: 'sholo-guti',
    slug: 'sholo-guti',
    nameEn: 'Sholo Guti (Sixteen Soldiers)',
    nameBn: '১৬ গুটি',
    subtitleBn: '৩৭ ঘরের ঐতিহ্যবাহী বোর্ডে বুদ্ধি ও চেইন-ক্যাপচারের লড়াই',
    descriptionBn:
      'মাটির উঠোনে চক-আঁকা ৩৭ ঘরের বোর্ডে ১৬ বনাম ১৬ গুটির চিরচেনা কৌশলগত খেলা — এআই (৩ লেভেল) অথবা এক ডিভাইসে ২ জন।',
    status: 'featured',
    playersLabelBn: '১–২ জন (এআই / ২ জন)',
    durationLabelBn: '৫–১৫ মিনিট',
    categoryBn: 'ঐতিহ্যবাহী বোর্ড খেলা',
    accent: 'terracotta',
    featured: true,
  },
  {
    id: 'bagh-chal',
    slug: 'bagh-chal',
    nameEn: 'Bagh-Chal (Tigers & Goats)',
    nameBn: 'বাঘ-ছাগল',
    subtitleBn: '৪ বাঘের শিকার বনাম ২০ ছাগলের ঘেরাওয়ের অপ্রতিসম লড়াই',
    descriptionBn:
      '৫×৫ ঐতিহ্যবাহী বোর্ডে ৪টি বাঘ ও ২০টি ছাগলের বুদ্ধিদীপ্ত খেলা — বাঘ বা ছাগল হয়ে এআই-এর সাথে অথবা এক ডিভাইসে ২ জন খেলুন।',
    status: 'featured',
    playersLabelBn: '১–২ জন (এআই / ২ জন)',
    durationLabelBn: '৫–১৫ মিনিট',
    categoryBn: 'কৌশলগত বোর্ড খেলা',
    accent: 'paddy',
    featured: true,
  },
  {
    id: 'ludo',
    slug: 'ludo',
    nameEn: 'Ludo',
    nameBn: 'লুডু',
    subtitleBn: 'ছক্কার ভাগ্য, নিরাপদ তারা ঘর আর গুটি কাটার রোমাঞ্চ',
    descriptionBn:
      'বাংলার ঘরে ঘরে জনপ্রিয় ৪ রঙের ক্লাসিক লুডু — ১ থেকে ৩টি এআই বটের সাথে অথবা এক ডিভাইসে ২ জন খেলুন।',
    status: 'featured',
    playersLabelBn: '২–৪ জন (১–৩ এআই / ২ জন)',
    durationLabelBn: '৫–১৫ মিনিট',
    categoryBn: 'পারিবারিক বোর্ড খেলা',
    accent: 'marigold',
    featured: true,
  },
  {
    id: 'carrom',
    slug: 'carrom',
    nameEn: 'Carrom',
    nameBn: 'ক্যারাম',
    subtitleBn: 'পাউডার-মসৃণ বোর্ডে নিখুঁত স্ট্রাইক, রানি ঢাকা আর পকেট জয়ের আনন্দ',
    descriptionBn:
      'চার কোণের পকেটে সাদা-কালো গুটি ও লাল রানি ফেলার ক্লাসিক বোর্ড খেলা — এআই (৩ লেভেল) অথবা এক ডিভাইসে ২ জন, বেস্ট-অব-৩ বোর্ড।',
    status: 'featured',
    playersLabelBn: '১–২ জন (এআই / ২ জন)',
    durationLabelBn: '৫–১২ মিনিট',
    categoryBn: 'ক্লাসিক বোর্ড খেলা',
    accent: 'terracotta',
    featured: true,
  },
  {
    id: 'snakes-ladders',
    slug: 'snakes-ladders',
    nameEn: 'Snakes & Ladders',
    nameBn: 'সাপ-লুডু',
    subtitleBn: '১০০ ঘরের বোর্ডে মই বেয়ে ওঠা আর ৯৯-এর সাপ এড়ানোর চিরসবুজ আনন্দ',
    descriptionBn:
      'বাংলার ঘরে ঘরে প্রিয় ১০০ ঘরের সাপ ও মই খেলা — ১–৩টি এআই, এক ডিভাইসে ২ জন অথবা ২–৪ জনের অনলাইন রুমে খেলুন।',
    status: 'featured',
    playersLabelBn: '২–৪ জন (এআই / ২ জন / অনলাইন)',
    durationLabelBn: '৪–১০ মিনিট',
    categoryBn: 'পারিবারিক ইনডোর খেলা',
    accent: 'paddy',
    featured: true,
  },
  {
    id: 'gollachut',
    slug: 'gollachut',
    nameEn: 'Gollachut',
    nameBn: 'গোল্লাছুট',
    subtitleBn: 'দৌড় ও সীমানা পেরোনোর ঐতিহ্যবাহী লড়াই',
    descriptionBn:
      'কেন্দ্রের খুঁটি ঘিরে হাত ধরাধরি করে ছুটতে থাকা আর প্রতিপক্ষের ছোঁয়া বাঁচিয়ে নিরাপদ সীমানায় পৌঁছানোর দমদার খেলা।',
    status: 'coming_soon',
    playersLabelBn: '৪–১০ জন খেলোয়াড়',
    durationLabelBn: '৮–১২ মিনিট',
    categoryBn: 'দলীয় কৌশল',
    accent: 'paddy',
  },
  {
    id: 'kanamachi',
    slug: 'kanamachi',
    nameEn: 'Kanamachi',
    nameBn: 'কানামাছি',
    subtitleBn: 'চোখ বেঁধে শব্দ আর অনুমানের মজার খেলা',
    descriptionBn:
      '“কানামাছি ভোঁ ভোঁ, যাকে পাবি তাকে ছোঁ” — উঠোনের হাসি-ঠাট্টা আর চঞ্চল পদচারণায় ভরা চিরসবুজ শৈশব।',
    status: 'coming_soon',
    playersLabelBn: '৩–৮ জন খেলোয়াড়',
    durationLabelBn: '৫–৮ মিনিট',
    categoryBn: 'উঠোনের খেলা',
    accent: 'marigold',
  },
  {
    id: 'bouchi',
    slug: 'bouchi',
    nameEn: 'Bouchi',
    nameBn: 'বউচি',
    subtitleBn: 'দম ধরে বউকে ঘরে ফিরিয়ে আনার চ্যালেঞ্জ',
    descriptionBn:
      'কৌশল, ক্ষিপ্রতা আর দলীয় সমন্বয়ে প্রতিপক্ষের বেষ্টনী ভেঙে নিরাপদ ঘরে ফিরে আসার চমৎকার গ্রামীণ খেলা।',
    status: 'coming_soon',
    playersLabelBn: '৪–১০ জন খেলোয়াড়',
    durationLabelBn: '৮–১৫ মিনিট',
    categoryBn: 'দলীয় মাঠের খেলা',
    accent: 'river',
  },
  {
    id: 'latim',
    slug: 'latim',
    nameEn: 'Latim (Spinning Top)',
    nameBn: 'লাটিম খেলা',
    subtitleBn: 'সঠিক ঘূর্ণন আর নিখুঁত নিশানার দক্ষতা',
    descriptionBn:
      'দড়ি পেঁচিয়ে মাটিতে লাটিম ঘোরানো এবং ঘূর্ণায়মান লাটিমের ভারসাম্য ও নিশানার চমৎকার প্রতিযোগিতা।',
    status: 'coming_soon',
    playersLabelBn: '১–৪ জন খেলোয়াড়',
    durationLabelBn: '৩–৬ মিনিট',
    categoryBn: 'দক্ষতার খেলা',
    accent: 'bamboo',
  },
] as const;
