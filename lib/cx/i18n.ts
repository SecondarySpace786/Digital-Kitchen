export type CxLanguage = "en" | "ur" | "roman";

export const CX_LANGUAGES: Array<{
  code: CxLanguage;
  label: string;
  nativeLabel: string;
  dir: "ltr" | "rtl";
}> = [
  { code: "en", label: "English", nativeLabel: "English", dir: "ltr" },
  { code: "ur", label: "Urdu", nativeLabel: "اردو", dir: "rtl" },
  { code: "roman", label: "Roman Urdu", nativeLabel: "Roman Urdu", dir: "ltr" },
];

export function getCxDirection(lang: CxLanguage): "ltr" | "rtl" {
  return lang === "ur" ? "rtl" : "ltr";
}

export interface CxDictionary {
  welcome: string;
  browseMenu: string;
  myOrders: string;
  callWaiter: string;
  joinGroup: string;
  viewWifi: string;
  howToOrder: string;
  searchPlaceholder: string;
  allCategories: string;
  favourites: string;
  recentlyViewed: string;
  clearFilters: string;
  noResults: string;
  addToOrder: string;
  cart: string;
  checkout: string;
  subtotal: string;
  tax: string;
  serviceCharge: string;
  discount: string;
  tip: string;
  total: string;
  recommendedTitle: string;
  allergiesTitle: string;
  allergenWarning: string;
  notificationsTitle: string;
  markAllRead: string;
  noNotifications: string;
  submitComplaint: string;
  complaintSubmitted: string;
  splitBillTitle: string;
  payFull: string;
  splitEqually: string;
  payMyItems: string;
  paySelectedItems: string;
  customAmount: string;
  payForOther: string;
  splitShared: string;
  quickRequests: string;
  water: string;
  tissues: string;
  cutlery: string;
  sauces: string;
  extraPlates: string;
  cleaning: string;
  bill: string;
  reportIssue: string;
  prepEstimate: string;
  openNow: string;
  closedNow: string;
  estimatedTotal: string;
  remainingBalance: string;
  paidAmount: string;
  emptyCart: string;
}

export const CX_TRANSLATIONS: Record<CxLanguage, CxDictionary> = {
  en: {
    welcome: "Welcome to",
    browseMenu: "Browse Menu",
    myOrders: "My Orders",
    callWaiter: "Call Waiter",
    joinGroup: "Join Group Order",
    viewWifi: "View Wi-Fi",
    howToOrder: "How to Order",
    searchPlaceholder: "Search dishes, categories, ingredients...",
    allCategories: "All Categories",
    favourites: "Favourites",
    recentlyViewed: "Recently Viewed",
    clearFilters: "Clear Filters",
    noResults: "No dishes match your search or filters.",
    addToOrder: "Add to Order",
    cart: "Cart",
    checkout: "Place Order",
    subtotal: "Subtotal",
    tax: "Tax",
    serviceCharge: "Service Charge",
    discount: "Discount",
    tip: "Tip",
    total: "Total",
    recommendedTitle: "Recommended For You",
    allergiesTitle: "Allergies & Dietary Preferences",
    allergenWarning: "Contains disclosed allergen",
    notificationsTitle: "Notifications",
    markAllRead: "Mark all read",
    noNotifications: "You're all caught up.",
    submitComplaint: "Report an Issue",
    complaintSubmitted: "Your complaint has been sent privately to management.",
    splitBillTitle: "Split Bill Calculator",
    payFull: "Pay Full Bill",
    splitEqually: "Split Equally",
    payMyItems: "My Items",
    paySelectedItems: "Selected Items",
    customAmount: "Custom Amount",
    payForOther: "Pay for Guest",
    splitShared: "Split Shared",
    quickRequests: "Quick Requests",
    water: "Water",
    tissues: "Tissues",
    cutlery: "Cutlery",
    sauces: "Sauces",
    extraPlates: "Extra Plates",
    cleaning: "Cleaning",
    bill: "Request Bill",
    reportIssue: "Report Issue",
    prepEstimate: "Est. prep time",
    openNow: "Open Now",
    closedNow: "Currently Closed",
    estimatedTotal: "Estimated Total",
    remainingBalance: "Remaining",
    paidAmount: "Paid",
    emptyCart: "Your cart is empty.",
  },
  roman: {
    welcome: "Khush Aamdeed",
    browseMenu: "Menu Dekhein",
    myOrders: "Mere Orders",
    callWaiter: "Waiter Bulayein",
    joinGroup: "Group Order Join",
    viewWifi: "Wi-Fi Password",
    howToOrder: "Order Kaise Karein",
    searchPlaceholder: "Dishes, category ya ajza talash karein...",
    allCategories: "Sab Categories",
    favourites: "Pasandida",
    recentlyViewed: "Haal Hi Mein Dekhi",
    clearFilters: "Filters Hatayein",
    noResults: "Aap ki talash se koi dish nahi mili.",
    addToOrder: "Order Mein Shamil",
    cart: "Cart",
    checkout: "Order Bhejein",
    subtotal: "Subtotal",
    tax: "Tax",
    serviceCharge: "Service Charge",
    discount: "Discount",
    tip: "Tip",
    total: "Kul Raqam",
    recommendedTitle: "Aap Ke Liye Khaas",
    allergiesTitle: "Allergy aur Diet Pasand",
    allergenWarning: "Is mein aap ki allergy ka juz hai",
    notificationsTitle: "Itilaat",
    markAllRead: "Sab parh liye",
    noNotifications: "Koi nayi itila nahi.",
    submitComplaint: "Shikayat Darj Karein",
    complaintSubmitted: "Aap ki shikayat management ko mehfooz taur par bhej di gayi hai.",
    splitBillTitle: "Bill Taqseem Calculator",
    payFull: "Poora Bill",
    splitEqually: "Barabar Taqseem",
    payMyItems: "Meri Cheezein",
    paySelectedItems: "Chuni Cheezein",
    customAmount: "Apni Raqam",
    payForOther: "Kisi Aur Ka Bill",
    splitShared: "Shared Taqseem",
    quickRequests: "Fauri Darkhwast",
    water: "Paani",
    tissues: "Tissues",
    cutlery: "Chammach/Kante",
    sauces: "Sauces",
    extraPlates: "Extra Plates",
    cleaning: "Safai",
    bill: "Bill Mangwayein",
    reportIssue: "Masla Batayein",
    prepEstimate: "Tayari ka waqt",
    openNow: "Khula Hai",
    closedNow: "Band Hai",
    estimatedTotal: "Andazan Kul",
    remainingBalance: "Baqi Raqam",
    paidAmount: "Ada Shuda",
    emptyCart: "Aap ki cart khali hai.",
  },
  ur: {
    welcome: "خوش آمدید",
    browseMenu: "مینو دیکھیں",
    myOrders: "میرے آرڈرز",
    callWaiter: "ویٹر بلائیں",
    joinGroup: "گروپ آرڈر میں شامل ہوں",
    viewWifi: "وائی فائی دیکھیں",
    howToOrder: "آرڈر کرنے کا طریقہ",
    searchPlaceholder: "ڈشز، کیٹیگری یا اجزاء تلاش کریں...",
    allCategories: "تمام اقسام",
    favourites: "پسندیدہ",
    recentlyViewed: "حال ہی میں देखी گئی",
    clearFilters: "فلٹرز صاف کریں",
    noResults: "آپ کی تلاش کے مطابق کوئی ڈش نہیں ملی۔",
    addToOrder: "آرڈر میں شامل کریں",
    cart: "کارٹ",
    checkout: "آرڈر جمع کریں",
    subtotal: "ذیلی کل",
    tax: "ٹیکس",
    serviceCharge: "سروس چارج",
    discount: "رعایت",
    tip: "ٹپ",
    total: "کل رقم",
    recommendedTitle: "آپ کے لیے تجاویز",
    allergiesTitle: "الرجی اور غذائی ترجیحات",
    allergenWarning: "اس میں آپ کی الرجی کا جز شامل ہے",
    notificationsTitle: "اطلاعات",
    markAllRead: "سب پڑھا ہوا نشان زد کریں",
    noNotifications: "کوئی نئی اطلاع نہیں ہے۔",
    submitComplaint: "شکایت درج کریں",
    complaintSubmitted: "آپ کی شکایت نجی طور پر انتظامیہ کو بھیج دی گئی ہے۔",
    splitBillTitle: "بل تقسیم کیلکولیٹر",
    payFull: "مکمل بل ادا کریں",
    splitEqually: "برابر تقسیم کریں",
    payMyItems: "میری اشیاء",
    paySelectedItems: "منتخب اشیاء",
    customAmount: "اپنی رقم",
    payForOther: "دوسرے مہمان کا بل",
    splitShared: "مشترکہ تقسیم",
    quickRequests: "فوری درخواستیں",
    water: "پانی",
    tissues: "ٹشو",
    cutlery: "کٹلری",
    sauces: "چٹنیاں",
    extraPlates: "اضافی پلیٹیں",
    cleaning: "صفائی",
    bill: "بل طلب کریں",
    reportIssue: "مسئلہ رپورٹ کریں",
    prepEstimate: "متوقع تیاری کا وقت",
    openNow: "ابھی کھلا ہے",
    closedNow: "اس وقت بند ہے",
    estimatedTotal: "متوقع کل رقم",
    remainingBalance: "باقی رقم",
    paidAmount: "ادا شدہ",
    emptyCart: "آپ کی کارٹ خالی ہے۔",
  },
};

export function cxT(lang: CxLanguage, key: keyof CxDictionary): string {
  return CX_TRANSLATIONS[lang]?.[key] ?? CX_TRANSLATIONS.en[key];
}
