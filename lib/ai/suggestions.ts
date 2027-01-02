import { can, type AccessSubject } from "@/lib/access";
import type { Language } from "./language";
import { topicOf, type TopicId } from "./topics";

type Line = [topic: TopicId, en: string, roman: string, ur: string];
const Q = {
  sales: ["sales", "Today's sales", "Aaj ki sales", "آج کی فروخت"], compare: ["sales", "Compare today's sales with yesterday", "Aaj ki sales ka kal se muqabla karo", "آج کی فروخت کا کل سے موازنہ کرو"],
  profit: ["profit", "Today's profit", "Aaj ka munafa", "آج کا منافع"], expenses: ["expenses", "This month's expenses", "Is mahine ka kharcha", "اس مہینے کا خرچہ"], outstanding: ["outstanding", "Outstanding payments", "Baqi paise kitne hain", "بقایا ادائیگیاں"],
  payments: ["payments", "Payment breakdown today", "Aaj cash aur online payment alag batao", "آج کیش اور آن لائن ادائیگی"], pending: ["liveOrders", "Pending orders", "Pending orders", "زیر التوا آرڈرز"], orders: ["orders", "How many orders today?", "Aaj kitne orders aaye?", "آج کتنے آرڈر آئے؟"],
  cancelled: ["cancellations", "Cancelled orders this month", "Is mahine cancel orders", "اس مہینے منسوخ آرڈرز"], dishes: ["dishes", "Best-selling dishes", "Sab se zyada bikne wali dishes", "سب سے زیادہ بکنے والی ڈشز"], earners: ["dishProfit", "Most profitable dishes", "Sab se zyada munafa dene wali dishes", "سب سے زیادہ منافع دینے والی ڈشز"],
  low: ["lowStock", "Low stock items", "Konsa saman khatam hone wala hai", "کون سا سامان ختم ہونے والا ہے"], expiring: ["expiring", "Ingredients expiring soon", "Jald expire hone wala saman", "جلد ایکسپائر ہونے والا سامان"], reorder: ["reorder", "What should I buy?", "Kya khareedna chahiye", "کیا خریدنا چاہیے"], waste: ["wastage", "Wastage this month", "Is mahine ka ziyan", "اس مہینے کا ضیاع"],
  kitchen: ["kitchen", "Kitchen queue now", "Is waqt ka kitchen", "اس وقت کا کچن"], late: ["kitchenReport", "Kitchen delays this month", "Is mahine kitchen ki deri", "اس مہینے کچن کی تاخیر"],
  deliveries: ["deliveries", "Active deliveries", "Jari deliveries", "جاری ڈیلیوریز"], delayed: ["deliveries", "Delayed deliveries", "Late deliveries", "لیٹ ڈیلیوری"], riders: ["riders", "Available riders", "Farigh riders", "فارغ رائیڈر"], riderCash: ["riders", "Rider cash", "Rider cash", "رائیڈر کیش"],
  complaints: ["complaints", "Pending complaints", "Pending shikayat", "زیر التوا شکایات"], reviews: ["reviews", "Guest reviews", "Guest reviews", "مہمانوں کے ریویو"], newCustomers: ["customers", "New customers this month", "Is mahine naye customers", "اس مہینے نئے گاہک"], best: ["bestCustomers", "Top customers this month", "Is mahine ke top customers", "اس مہینے کے بہترین گاہک"],
  duty: ["onDuty", "Who is on duty?", "Kon duty par hai", "کون ڈیوٹی پر ہے"], absent: ["attendance", "Who is absent today?", "Aaj kon ghair hazir hai", "آج کون غیر حاضر ہے"], tables: ["tables", "Free tables now", "Kitni tables khali hain", "کتنی ٹیبلز خالی ہیں"], bookings: ["bookings", "Bookings today", "Aaj ki bookings", "آج کی بکنگ"],
  briefing: ["briefing", "Daily briefing", "Aaj ki briefing", "آج کی بریفنگ"], advice: ["recommendations", "What needs attention?", "Kis cheez par tawajjo chahiye", "کن باتوں پر توجہ چاہیے"], work: ["myWork", "What is my work?", "Mera kaam kya hai", "میرا کام کیا ہے"],
  branches: ["branches", "Compare all branches this month", "Is mahine tamam branches ka muqabla karo", "اس مہینے تمام برانچوں کا موازنہ کرو"], branchProfit: ["branches", "Which branch has the highest profit this month?", "Is mahine kis branch ka munafa sab se zyada hai?", "اس مہینے کس برانچ کا منافع سب سے زیادہ ہے؟"],
  branchStock: ["branches", "Which branches are low on stock?", "Kis branch ka stock kam hai?", "کس برانچ کا اسٹاک کم ہے؟"], branchMoves: ["branches", "Suggest stock transfers between branches", "Branches ke darmiyan stock transfer suggest karo", "برانچوں کے درمیان اسٹاک ٹرانسفر تجویز کرو"],
} satisfies Record<string, Line>;
type Key = keyof typeof Q;

/** The first match wins, so longer paths come first. */
const PAGES: [string, Key[]][] = [
  ["/dashboard/organization", ["branches", "branchProfit", "branchStock", "branchMoves"]],
  ["/dashboard/inventory", ["low", "expiring", "reorder", "waste"]], ["/dashboard/orders", ["pending", "orders", "cancelled", "sales"]], ["/dashboard/pos", ["pending", "sales", "payments", "tables"]], ["/dashboard/kitchen", ["kitchen", "pending", "late", "work"]],
  ["/dashboard/finance", ["profit", "expenses", "payments", "outstanding"]], ["/dashboard/payments", ["payments", "sales", "outstanding"]], ["/dashboard/customers/complaints", ["complaints", "reviews", "best"]], ["/dashboard/customers", ["newCustomers", "best", "reviews", "complaints"]], ["/dashboard/loyalty", ["best", "newCustomers", "reviews"]],
  ["/dashboard/delivery", ["deliveries", "delayed", "riders", "riderCash"]], ["/dashboard/analytics", ["compare", "dishes", "advice", "briefing"]], ["/dashboard/staff", ["duty", "absent", "tables"]], ["/dashboard/tables", ["tables", "bookings", "duty"]], ["/dashboard/reservations", ["bookings", "tables"]], ["/dashboard/menu", ["dishes", "earners", "low"]],
];
const HOME: Key[] = ["sales", "compare", "pending", "low", "dishes", "advice"];
const EVERYONE: Key[] = ["work", "pending", "tables", "kitchen"];

/** Questions that fit the page and that this person may ask. Worked out here, so changing pages sends nothing. */
export function suggestionsFor(path: string, viewer: AccessSubject, language: Language): string[] {
  const allowed = (key: Key) => can(viewer, ...topicOf(Q[key][0]).any);
  const own = (PAGES.find(([start]) => path.startsWith(start))?.[1] ?? HOME).filter(allowed);
  const keys = own.length ? own : EVERYONE.filter(allowed);
  const at = { en: 1, roman: 2, ur: 3 } as const;
  return [...new Set(keys)].slice(0, 6).map((key) => Q[key][at[language]]);
}
export const ALL_SUGGESTIONS = Object.values(Q) as Line[];
