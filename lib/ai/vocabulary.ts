import { nearly } from "./language";
import { isDateWord } from "./periods";

/** The words people use for each idea, in English, Roman Urdu and Urdu. Phrases are checked before single words. */
const WORDS = {
  sale: "sale sales sell sells sold selling bikri bikree bikry farokht revenue kamai kamaai kamayi earning earnings turnover income collection becha biki bika bikte سیل سیلز فروخت بکری کمائی آمدنی فروختگی",
  gross: "gross", average: "average avg aov ausat اوسط",
  profit: "profit profits profitable munafa munafah munaafa nafa faida faeda bachat margin margins منافع نفع فائدہ بچت", loss: "loss losses nuqsan nuksan losing نقصان خسارہ",
  expense: "expense expenses expenditure kharcha kharche kharchay kharch kharchy akhrajat spending spent spend costs خرچ خرچہ خرچے اخراجات", cost: "cost costing cogs laagat lagat لاگت",
  cash: "cash naqad naqd nakad کیش نقد", cashflow: "cashflow", order: "order orders ordr ordrs orderz آرڈر آرڈرز", cancel: "cancel cancelled canceled cancellation cancellations mansookh منسوخ کینسل",
  payment: "payment payments paid pay adaigi adaegi collected received methods method ادائیگی ادائیگیاں پیمنٹ پیمنٹس", owed: "outstanding baqaya baqaaya baqi udhaar udhar owe owed owes payable payables receivable receivables due dues unpaid balance balances بقایا ادھار واجب باقی",
  refund: "refund refunds refunded wapsi ریفنڈ واپسی", discount: "discount discounts riayat raayat ڈسکاؤنٹ رعایت", tax: "tax taxes gst vat ٹیکس", tip: "tip tips ٹپ", service: "servicecharge",
  dish: "dish dishes item items dishs khana khane khanay khaana food foods plate product products ڈش ڈشز کھانا کھانے پکوان آئٹم", menu: "menu مینو", category: "category categories qisam کیٹیگری", combo: "combo combos deal deals کومبو ڈیل", recipe: "recipe recipes tarkeeb ریسیپی ترکیب",
  best: "best top highest most popular famous zyada ziada zyaada ziyada ziyda zayada bestselling bestseller bestsellers sabse maximum behtareen زیادہ بہترین مقبول", worst: "worst lowest least slowest slow kam kum unpopular minimum bottom kamtar کم کمترین",
  stock: "stock inventory saman samaan saaman ingredient ingredients godam maal raw material materials اسٹاک سامان اجزاء گودام", out: "unavailable soldout khatam khtm khatm finish finished finishing empty ختم", low: "low short shortage running reorder minimum kami کمی", expire: "expire expires expired expiring expiry kharab ایکسپائر خراب", waste: "waste wastage wasted zaya zaaya ziyan ziyaan ضائع ضیاع",
  buy: "purchase purchases purchased buy buying bought khareed khareedna khareeda kharidari mangwana mangwani restock خریداری خرید خریدا خریدنا خریدیں", value: "value valuation worth maliyat قیمت مالیت", supplier: "supplier suppliers vendor vendors سپلائر سپلائرز",
  staff: "staff team employee employees member members mulazim mulazmeen worker workers workforce عملہ اسٹاف ملازم ملازمین ٹیم", waiter: "waiter waiters bera ویٹر ویٹرز", cook: "chef chefs cook cooks bawarchi kitchenstaff باورچی شیف", cashier: "cashier cashiers کیشیئر", manager: "manager managers مینیجر",
  duty: "duty shift shifts present hazir working onshift clocked ڈیوٹی شفٹ حاضر", absent: "absent ghairhazir chutti leave غیرحاضر چھٹی", attendance: "attendance hazri haazri haziri حاضری", late: "late der delayed delay delays dair behind overdue لیٹ دیر تاخیر", salary: "salary salaries tankhwa tankhwah tankha payroll wages تنخواہ تنخواہیں", performance: "performance karkardagi productivity workload کارکردگی",
  customer: "customer customers guest guests grahak gahak client clients mehman گاہک گاہکوں کسٹمر کسٹمرز مہمان", fresh: "new naye naya nai نئے نیا", returning: "returning repeat retention regular loyal wapas دوبارہ", loyalty: "loyalty points point membership reward rewards وفاداری پوائنٹس",
  complaint: "complaint complaints complain complains shikayat shikayaat shikaayat شکایت شکایات", review: "review reviews rating ratings feedback tabsara satisfaction ریویو تبصرہ ریٹنگ",
  rider: "rider riders raider رائیڈر رائیڈرز", delivery: "delivery deliveries delivry dispatch dispatches ڈیلیوری ڈلیوری ڈیلیوریز ڈلیوریز", zone: "zone zones area areas ilaqa علاقہ زون", table: "table tables tabel mez میز میزیں ٹیبل ٹیبلز", free: "available khali free vacant empty دستیاب خالی", busy: "occupied busy mashroof مصروف",
  booking: "booking bookings reservation reservations reserve reserved reservd بکنگ بکنگز ریزرویشن", waitlist: "waitlist queue ویٹ‌لسٹ", campaign: "campaign campaigns marketing مہم مارکیٹنگ", offer: "promotion promotions promo voucher vouchers coupon coupons offer offers پروموشن واؤچر کوپن آفر",
  kitchen: "kitchen kds bawarchikhana baworchi کچن باورچی‌خانہ", station: "station stations grill bar اسٹیشن", prep: "preparation prep cooking پکانے", ready: "ready tayyar tayar تیار", pending: "pending waiting open unresolved intezar approval پینڈنگ زیرالتوا کھلی",
  peak: "peak busiest rush hour hours quietest رش مصروف‌ترین", forecast: "forecast predict prediction expected estimate andaza پیشگوئی اندازہ", compare: "compare compared comparison vs versus muqabla muqable muqably muqaabla muqablay farq difference mawazna موازنہ مقابلہ مقابلے فرق",
  chart: "chart charts graph graphs grafh graf diagram چارٹ گراف", list: "table-view list fehrist",
  report: "report reports summary khulasa overview hisab hisaab dashboard figures رپورٹ خلاصہ حساب", briefing: "briefing brief briefings بریفنگ", recommend: "recommend recommendation recommendations suggest suggestion suggestions advice mashwara improve better grow barhana barhaon problem problems masla issues issue مشورہ تجویز بہتر مسئلہ attention tawajjo tawajjuh توجہ", health: "health score sehat", target: "target targets goal goals hadaf ہدف", alert: "alert alerts warning warnings اطلاع الرٹ",
  timing: "timing timings opening closing schedule اوقات", qr: "qr", help: "help madad مدد", who: "who kon kaun kis konsa konsi kaunsa کون کس کونسا", howmany: "kitne kitni kitny kitna many count tadaad کتنے کتنی کتنا تعداد", now: "now abhi currently current live active فی‌الحال ابھی",
  online: "online digital آن‌لائن", takeaway: "takeaway parcel pickup ٹیک‌اوے پارسل", dinein: "dinein", servings: "servings portions", left: "left remaining bacha bachi bache bacha بچا بچی",
} as const;
export type Concept = keyof typeof WORDS;

/** Groups of words that mean one thing together. The first match is replaced by the word on the left. */
const PHRASES: [string, RegExp][] = [
  ["cashflow", /\bcash[ -]flow\b/], ["servicecharge", /\bservice charges?\b/], ["dinein", /\bdine[ -]?in\b/], ["takeaway", /\btake[ -]?away\b|ٹیک اوے/], ["online", /آن لائن/], ["duty present", /\bon (shift|duty)\b/], ["ghairhazir", /\bghair ?ha[zs]ir\b|غیر حاضر/],
  ["unavailable", /\b(out of stock|sold out|not available)\b/], ["khatam", /\b(running low|run(ning)? out|khatam ho\w*)\b/], ["zyada", /سب سے زیادہ/], ["z-report", /\bz[ -]?report\b/], ["abhi", /\b(right now|is ?waqt|filhaal)\b|اس وقت|فی الحال/], ["waitlist", /\bwait(ing)?[ -]?list\b|ویٹ لسٹ/], ["jazzcash", /\bjazz ?cash\b|جاز ?کیش/], ["easypaisa", /\beasy ?paisa\b|ایزی ?پیسہ/], ["banktransfer", /\bbank( transfer)?\b|بینک/], ["applepay", /\bapple ?pay\b/], ["googlepay", /\bgoogle ?pay\b/],
  ["card", /کارڈ/], ["breakeven", /\bbreak ?-?even\b/], ["kitchen", /باورچی خانہ/],
];

const LOOKUP = new Map<string, Concept[]>();
for (const [concept, words] of Object.entries(WORDS)) for (const word of words.split(" ")) LOOKUP.set(word, [...(LOOKUP.get(word) ?? []), concept as Concept]);
const LONG_WORDS = [...LOOKUP.keys()].filter((w) => w.length >= 5 && /^[a-z]+$/.test(w));

export interface Meaning { text: string; has: (...concepts: Concept[]) => boolean; any: (...concepts: Concept[]) => boolean; count: number; /** Words that mean nothing here, such as names. */ unknown: string[] }

const SMALL = new Set("i me my mine we our us you your a an the of for in on at to is are was were be been do does did have has had and or with by from it this that these those what which when where why how much show give tell get all any only just please last month week day days year yesterday today kal aaj aj ka ki ke ko se sy mein mai me ne hai hain hy he tha thi thy thay hui hua hue hue huwa ho hone hony gaya gai gaye raha rahi rahe wala wali waly walay mujhe mujhy mera meri mere batao btao bataye dikhao dikha karo kro kya kia sirf is us aur par pe per tak ab bhi liye total کی کا کے کو سے میں ہے ہیں تھا تھی تھے ہوئی ہوا ہوئے آج کل میری میرا مجھے دکھائیں دکھاؤ بتائیں بتاؤ کیا اور پر اس یہ وہ نے والا والی والے کل‌ملا not than more about there so if can could would will should am sa si alag sab bana banaya generated generate percentage percent given results result bills bill kesi kaisi kaise kese aye aya aaye aayi made make details بنا آئے آیا سا سی ہونے ہوا الگ".split(" "));

export function meaningOf(normalised: string): Meaning {
  let text = normalised;
  for (const [plain, pattern] of PHRASES) text = text.replace(pattern, plain);
  const found = new Set<Concept>();
  const unknown: string[] = [];
  for (const raw of text.split(/[\s/]+/)) {
    const token = raw.replace(/^[-:.]+|[-:.]+$/g, "");
    if (!token || SMALL.has(token) || isDateWord(token) || /^[\d.:-]+$/.test(token)) continue;
    const word = LOOKUP.has(token) ? token : /^[a-z]{5,}$/.test(token) ? LONG_WORDS.find((w) => nearly(token, w)) : undefined;
    if (word) LOOKUP.get(word)!.forEach((c) => found.add(c)); else unknown.push(token);
  }
  return { text, unknown, count: found.size, has: (...c) => c.every((x) => found.has(x)), any: (...c) => c.some((x) => found.has(x)) };
}
