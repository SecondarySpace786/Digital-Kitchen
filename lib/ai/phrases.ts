import type { Language } from "./language";

const ROWS = `
Net sales|Net sales|خالص فروخت
Gross sales|Gross sales|مجموعی فروخت
Completed orders|Mukammal orders|مکمل آرڈرز
Average order value|Ausat order|اوسط آرڈر
Discounts|Discounts|رعایتیں
Refunds|Refunds|ریفنڈز
Total revenue|Kul amdani|کل آمدنی
Gross profit|Gross munafa|مجموعی منافع
Gross profit margin|Gross margin|مجموعی منافع کی شرح
Operating profit|Operating munafa|آپریٹنگ منافع
Estimated net profit|Andazan net munafa|تخمینی خالص منافع
Recorded net profit|Darj shuda net munafa|درج شدہ خالص منافع
Money in|Aaya paisa|آنے والی رقم
Money out|Gaya paisa|جانے والی رقم
Change in cash|Cash mein tabdeeli|کیش میں تبدیلی
Cash at the end|Aakhir mein cash|آخر میں کیش
Total expenses|Kul kharche|کل اخراجات
Operating expenses|Operating kharche|آپریٹنگ اخراجات
Expenses as a share of sales|Sales mein kharchon ka hissa|فروخت میں اخراجات کا حصہ
Income|Amdani|آمدنی
Food cost|Food cost|فوڈ لاگت
Payroll cost|Tankhwahon ka kharcha|تنخواہوں کا خرچ
Labour cost|Labour cost|لیبر لاگت
Prime cost|Prime cost|بنیادی لاگت
Cost of goods sold|Becha gaya maal ki laagat|فروخت شدہ مال کی لاگت
Taxes collected|Jama shuda tax|جمع شدہ ٹیکس
Service charges|Service charges|سروس چارجز
Tips|Tips|ٹپس
Delivery revenue|Delivery ki amdani|ڈیلیوری کی آمدنی
Owed to you|Aap ke wasool talab|آپ کے واجب الوصول
You owe|Aap ne dena hai|آپ کے ذمے
Stock value|Stock ki maliyat|اسٹاک کی مالیت
Stock value now|Stock ki maliyat abhi|اسٹاک کی موجودہ مالیت
Guest rating|Guest rating|مہمانوں کی ریٹنگ
Open complaints|Khuli shikayat|کھلی شکایات
Items per order|Fi order items|فی آرڈر آئٹمز
Cancellation rate|Cancel hone ki sharah|منسوخی کی شرح
Money received|Wasool hui raqam|وصول شدہ رقم
Money returned|Wapas ki gayi raqam|واپس کی گئی رقم
Money kept|Bachi hui raqam|باقی رقم
Cancelled orders|Cancel orders|منسوخ آرڈرز
Not paid yet|Abhi wasool nahi hua|ابھی وصول نہیں ہوا
Busiest day|Sab se masroof din|مصروف ترین دن
Quietest day|Sab se kam rush ka din|کم ترین رش کا دن
Busiest hour|Sab se masroof waqt|مصروف ترین وقت
Quietest open hour|Sab se kam rush ka waqt|کم ترین رش کا وقت
Lunch rush, 12:00 to 16:00|Lunch rush, 12 se 4|دوپہر کا رش، 12 سے 4
Dinner rush, 19:00 to 23:00|Dinner rush, 7 se 11|رات کا رش، 7 سے 11
Portions sold|Biki hui portions|فروخت شدہ پورشنز
Food sales|Khane ki sales|کھانے کی فروخت
Earned after ingredients and packaging|Ingredients aur packaging ke baad bachat|اجزاء اور پیکنگ کے بعد بچت
Dishes sold at a loss|Nuqsan par bikne wali dishes|نقصان پر بکنے والی ڈشز
On the menu but not sold|Menu par hain magar nahi biki|مینو پر ہیں مگر نہیں بکیں
Combos sold|Biknay walay combos|فروخت شدہ کومبوز
Combo sales|Combo sales|کومبو فروخت
Dishes with a recipe|Recipe wali dishes|ترکیب والی ڈشز
Average food cost|Ausat food cost|اوسط فوڈ لاگت
Recipes priced below cost|Laagat se kam qeemat wali recipes|لاگت سے کم قیمت والی ترکیبیں
Ingredients used|Istemal hue ingredients|استعمال شدہ اجزاء
Food wastage|Khane ka ziyan|کھانے کا ضیاع
Days the stock will last|Stock kitne din chalega|اسٹاک کتنے دن چلے گا
Batches expiring within 7 days|7 din mein expire hone walay batch|7 دن میں ایکسپائر ہونے والے بیچ
Purchases|Khareedari|خریداری
Suppliers used|Suppliers|سپلائرز
Ingredients that got dearer|Mehngay hone walay ingredients|مہنگے ہونے والے اجزاء
Average preparation time|Tayyari ka ausat waqt|تیاری کا اوسط وقت
Ready on time|Waqt par tayyar|وقت پر تیار
Late orders|Late orders|تاخیر والے آرڈرز
Ready until served|Tayyar se serve tak|تیار سے پیش کرنے تک
Attendance|Hazri|حاضری
Late arrivals|Late anay walay|دیر سے آنے والے
Hours worked|Kaam ke ghantay|کام کے گھنٹے
Active staff|Active staff|فعال عملہ
Overtime|Overtime|اوور ٹائم
Sales per hour worked|Fi ghanta sales|فی گھنٹہ فروخت
Delivery orders|Delivery orders|ڈیلیوری آرڈرز
Delivery sales|Delivery sales|ڈیلیوری فروخت
Delivery fees|Delivery fees|ڈیلیوری فیس
Rider pay|Riders ki adaigi|رائیڈرز کی ادائیگی
On time|Waqt par|وقت پر
Average delivery time|Delivery ka ausat waqt|ڈیلیوری کا اوسط وقت
Failed deliveries|Nakam deliveries|ناکام ڈیلیوریز
Table occupancy|Tables ka istemal|ٹیبلز کا استعمال
Table visits|Table visits|ٹیبل وزٹس
Average visit|Ausat visit|اوسط وزٹ
Sales per table|Fi table sales|فی ٹیبل فروخت
Did not come|Nahi aaye|نہیں آئے
Known customers served|Pehchanay gaye customers|پہچانے گئے گاہک
New customers|Naye customers|نئے گاہک
Returning customers|Wapas anay walay customers|واپس آنے والے گاہک
Repeat rate|Wapsi ki sharah|واپسی کی شرح
Average spend per customer|Fi customer ausat kharch|فی گاہک اوسط خرچ
Inactive customers|Ghair active customers|غیر فعال گاہک
Members|Members|ممبرز
New members|Naye members|نئے ممبرز
Active members|Active members|فعال ممبرز
Points earned|Kamaye gaye points|حاصل شدہ پوائنٹس
Points used|Istemal hue points|استعمال شدہ پوائنٹس
Complaints|Shikayat|شکایات
Not resolved yet|Abhi hal nahi hui|ابھی حل نہیں ہوئیں
Critical|Critical|سنگین
Time to resolve|Hal hone ka waqt|حل ہونے کا وقت
Business health score|Karobar ki sehat ka score|کاروبار کی صحت کا اسکور
Cash|Cash|کیش
Online|Online|آن لائن
Figure|Cheez|چیز
Change|Farq|فرق
Name|Naam|نام
Dish|Dish|ڈش
Sold|Biki|فروخت
Share|Hissa|حصہ
Orders|Orders|آرڈرز
Payments|Payments|ادائیگیاں
Received|Wasool|وصول
Method|Tareeqa|طریقہ
Available|Khali|خالی
Occupied|Masroof|مصروف
Reserved|Reserved|ریزرو
Needs cleaning|Safai chahiye|صفائی درکار
Waiting for approval|Approval ka intezar|منظوری کا انتظار
In the kitchen|Kitchen mein|کچن میں
Ready to serve|Serve ke liye tayyar|پیش کرنے کے لیے تیار
On delivery|Delivery par|ڈیلیوری پر
Free|Farigh|فارغ
Off duty|Duty par nahi|ڈیوٹی پر نہیں
Delayed|Late|تاخیر
Low stock|Kam stock|کم اسٹاک
Out of stock|Khatam|ختم
`;
const LABELS = new Map(ROWS.trim().split("\n").map((row) => { const [en, roman, ur] = row.split("|"); return [en, { en, roman, ur }] as const; }));

/** A label of a report in the person's language. Labels without a translation stay in English, as in the report itself. */
export const label = (text: string, language: Language) => LABELS.get(text)?.[language] ?? text;

type Words = Record<Language, string>;
export const pick = (language: Language, en: string, roman: string, ur: string) => ({ en, roman, ur } as Words)[language];
const upper = (text: string) => text.replace(/^./, (c) => c.toUpperCase());

/** "Net sales today: PKR 1,200." */
export const figure = (language: Language, name: string, period: string, value: string) =>
  pick(language, `${upper(name)}${period ? ` ${/^\d|^the/.test(period) ? "for " : ""}${period}` : ""}: ${value}.`, `${upper([period, name].filter(Boolean).join(" "))}: ${value}.`, `${[period, name].filter(Boolean).join(" ")}: ${value}۔`);

/** One sentence about the change. `same` is the figure it is compared with, already written out. */
export function changeText(language: Language, change: number | null, same: string, against: string) {
  if (change === null) return pick(language, `There was nothing to compare with ${against}.`, `${upper(against)} se muqabla karne ke liye kuch nahi tha.`, `${against} سے موازنہ کرنے کے لیے کچھ نہیں تھا۔`);
  const size = `${Math.abs(Math.round(change * 10) / 10)}%`;
  if (Math.abs(change) < 0.05) return pick(language, `That is the same as ${against}.`, `Yeh ${against} ke barabar hai.`, `یہ ${against} کے برابر ہے۔`);
  const more = change > 0;
  return pick(language, `That is ${size} ${more ? "more" : "less"} than ${against} (${same}).`, `Yeh ${against} (${same}) se ${size} ${more ? "zyada" : "kam"} hai.`, `یہ ${against} (${same}) سے ${size} ${more ? "زیادہ" : "کم"} ہے۔`);
}

export const SAY = {
  before: (l: Language, running: boolean) => running ? pick(l, "the same part of the period before", "pichle arsay ke isi waqt tak", "پچھلے عرصے کے اسی وقت تک") : pick(l, "the period before", "pichla arsa", "پچھلا عرصہ"),
  noRight: (l: Language, what: string) => pick(l, `Your role cannot see this: ${what}. Ask the owner if you need it.`, `Aap ke role ko yeh dekhne ki ijazat nahi: ${what}. Zaroorat ho to owner se poochein.`, `آپ کے کردار کو یہ دیکھنے کی اجازت نہیں: ${what}۔ ضرورت ہو تو مالک سے پوچھیں۔`),
  noData: (l: Language, what: string) => pick(l, `There are no records for this yet: ${what}.`, `Is ka abhi koi record nahi: ${what}.`, `اس کا ابھی کوئی ریکارڈ نہیں: ${what}۔`),
  unclear: (l: Language) => pick(l, "I did not understand that. I answer questions about your restaurant: sales, orders, profit, expenses, stock, staff, deliveries, tables, customers and complaints.", "Mujhe samajh nahi aaya. Main aap ke restaurant ke baare mein jawab deta hoon: sales, orders, munafa, kharche, stock, staff, deliveries, tables, customers aur shikayat.", "مجھے سمجھ نہیں آیا۔ میں آپ کے ریسٹورنٹ کے بارے میں جواب دیتا ہوں: فروخت، آرڈرز، منافع، اخراجات، اسٹاک، عملہ، ڈیلیوری، ٹیبلز، گاہک اور شکایات۔"),
  refuse: (l: Language) => pick(l, "I cannot do that. I only answer from your restaurant's records, within your role, and I never show passwords, PINs, keys or settings of the system.", "Main yeh nahi kar sakta. Main sirf aap ke restaurant ke record se, aap ke role ke andar jawab deta hoon, aur password, PIN, keys ya system settings kabhi nahi dikhata.", "میں یہ نہیں کر سکتا۔ میں صرف آپ کے ریسٹورنٹ کے ریکارڈ سے، آپ کے کردار کے اندر جواب دیتا ہوں، اور پاس ورڈ، پن، کیز یا سسٹم کی سیٹنگز کبھی نہیں دکھاتا۔"),
};
