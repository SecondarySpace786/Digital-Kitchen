import { tabOf, type PageKey } from "@/lib/analytics/pages";
import type { PeriodKey } from "@/lib/finance/period";
import type { PermissionKey } from "@/lib/rbac";
import type { Language } from "./language";

type Words = Record<Language, string>;
const say = (en: string, roman: string, ur: string): Words => ({ en, roman, ur });

/** Which part of a report answers a question. The figures themselves always come from that report. */
export interface SheetPart { page: PageKey; tab: string; /** The figure said first. */ main: string; cards: string[]; chart?: string; table?: { id: string; columns: string[]; /** Largest first, unless the lowest were asked for. */ sort?: string } }
export interface Topic { name: Words; /** Any one of these opens it. */ any: PermissionKey[]; period?: PeriodKey; sheet?: SheetPart; /** Shown to Gemini when it has to choose. */ about: string }

const report = (name: Words, about: string, period: PeriodKey, sheet: SheetPart): Topic => ({ name, about, period, sheet, any: tabOf(sheet.page, sheet.tab)!.any });
const live = (name: Words, about: string, ...any: PermissionKey[]): Topic => ({ name, about, any });

const DASHBOARD = { page: "overview", tab: "dashboard" } as const;

export const TOPICS = {
  sales: report(say("Net sales", "Net sales", "خالص فروخت"), "how much was sold, gross or net sales, average order value, discounts, refunds", "today",
    { page: "sales", tab: "overview", main: "net", cards: ["net", "orders", "average", "gross", "discount", "refund"], chart: "trend" }),
  channels: report(say("Sales by order type", "Order type ke hisab se sales", "آرڈر کی قسم کے حساب سے فروخت"), "sales split by dine-in, takeaway and delivery", "today",
    { page: "sales", tab: "overview", main: "net", cards: ["net", "orders"], table: { id: "channels", columns: ["name", "orders", "net", "share", "change"], sort: "net" } }),
  orders: report(say("Completed orders", "Mukammal orders", "مکمل آرڈرز"), "number of orders in a period, order size, cancellation rate", "today",
    { page: "sales", tab: "orders", main: "orders", cards: ["orders", "basket", "items", "cancelled"], chart: "orders" }),
  cancellations: report(say("Cancellation rate", "Cancel hone ki sharah", "منسوخی کی شرح"), "cancelled orders and why", "this_month",
    { page: "sales", tab: "orders", main: "cancelled", cards: ["cancelled", "orders"], chart: "cancelled", table: { id: "cancellations", columns: ["name", "value"], sort: "value" } }),
  payments: report(say("Money received", "Wasool hui raqam", "وصول شدہ رقم"), "money received by cash, card, JazzCash, Easypaisa, bank or online, tips, and bills not paid yet", "today",
    { page: "sales", tab: "payments", main: "taken", cards: ["taken", "back", "tips", "unpaid"], chart: "methods", table: { id: "methods-table", columns: ["name", "payments", "taken", "share", "change"], sort: "taken" } }),
  peak: report(say("Busiest hour", "Sab se masroof waqt", "مصروف ترین وقت"), "busiest and quietest hours and weekdays", "last_3_months",
    { page: "sales", tab: "peak", main: "busyHour", cards: ["busyHour", "busyDay", "quietHour", "quietDay", "lunch", "dinner"] }),
  zreport: report(say("Daily Z-Report: net sales", "Rozana Z-Report: net sales", "روزانہ زیڈ رپورٹ: خالص فروخت"), "end of day till report with drawers", "today",
    { page: "sales", tab: "zreport", main: "net", cards: ["net", "orders", "kept", "cancelled"], table: { id: "money", columns: ["name", "payments", "taken", "tips", "refunded", "kept"] } }),
  overview: report(say("Net sales", "Net sales", "خالص فروخت"), "overall business summary for a period, taxes, tips, service charges", "today",
    { ...DASHBOARD, main: "net", cards: ["net", "orders", "average", "grossProfit", "operating", "expenses", "complaints", "satisfaction"], chart: "sales" }),
  takings: report(say("Taxes collected", "Jama shuda tax", "جمع شدہ ٹیکس"), "tax collected, tips and service charges", "this_month", { ...DASHBOARD, main: "tax", cards: ["tax", "tips", "service", "delivery"] }),
  outstanding: report(say("Owed to you", "Aap ke wasool talab", "آپ کے واجب الوصول"), "money customers owe the restaurant and money it owes suppliers and bills", "today", { ...DASHBOARD, main: "receivable", cards: ["receivable", "payable"] }),
  profit: report(say("Operating profit", "Operating munafa", "آپریٹنگ منافع"), "gross profit, operating profit, estimated net profit, margins", "this_month",
    { page: "profit", tab: "overview", main: "operating", cards: ["operating", "gross", "netProfit", "net", "grossMargin", "food"], chart: "profit", table: { id: "steps", columns: ["name", "now", "before", "change"] } }),
  expenses: report(say("Operating expenses", "Operating kharche", "آپریٹنگ اخراجات"), "expenses by account, spending", "this_month",
    { page: "profit", tab: "income", main: "expenses", cards: ["expenses", "ratio", "income"], chart: "expenses", table: { id: "expenses", columns: ["name", "now", "before", "change", "share"], sort: "now" } }),
  costs: report(say("Cost of goods sold", "Becha gaya maal ki laagat", "فروخت شدہ مال کی لاگت"), "cost of goods, food cost percent, labour cost, prime cost", "this_month",
    { page: "profit", tab: "costs", main: "cogs", cards: ["cogs", "food", "labourShare", "prime"], chart: "ingredients" }),
  cashflow: report(say("Cash flow", "Cash flow", "کیش فلو"), "money that came in and went out of cash and bank", "this_month", { page: "profit", tab: "cashflow", main: "net", cards: ["net", "in", "out", "closing"], table: { id: "flow", columns: ["name", "value"] } }),
  dishes: report(say("Best sellers", "Sab se zyada bikne wali dishes", "سب سے زیادہ بکنے والی ڈشز"), "best or least selling dishes, or how much of one dish was sold", "this_month",
    { page: "menu", tab: "dishes", main: "portions", cards: ["portions", "net", "unsold"], table: { id: "dishes", columns: ["name", "quantity", "net", "change"], sort: "quantity" } }),
  dishProfit: report(say("Dishes that earn the most", "Sab se zyada munafa dene wali dishes", "سب سے زیادہ منافع دینے والی ڈشز"), "most or least profitable dishes, low margin dishes", "this_month",
    { page: "menu", tab: "dishes", main: "contribution", cards: ["contribution", "losing"], table: { id: "dishes", columns: ["name", "quantity", "contribution", "margin"], sort: "contribution" } }),
  engineering: report(say("Popular dishes that earn little", "Mashhoor magar kam munafa wali dishes", "مقبول مگر کم منافع والی ڈشز"), "popular dishes with low profit, menu engineering", "last_3_months",
    { page: "menu", tab: "engineering", main: "PLOWHORSE", cards: ["STAR", "PLOWHORSE", "PUZZLE", "DOG"], table: { id: "matrix", columns: ["name", "label", "quantity", "margin", "advice"], sort: "quantity" } }),
  categories: report(say("Food sales by category", "Category ke hisab se sales", "کیٹیگری کے حساب سے فروخت"), "sales by menu category", "this_month",
    { page: "menu", tab: "categories", main: "", cards: [], chart: "categories", table: { id: "categories", columns: ["name", "quantity", "net", "share", "change"], sort: "net" } }),
  combos: report(say("Combos sold", "Biknay walay combos", "فروخت شدہ کومبوز"), "combo deals, their sales and margin", "this_month",
    { page: "menu", tab: "combos", main: "sold", cards: ["sold", "net", "share", "losing"], table: { id: "combos", columns: ["name", "price", "cost", "margin", "quantity"], sort: "quantity" } }),
  recipes: report(say("Average food cost", "Ausat food cost", "اوسط فوڈ لاگت"), "recipe cost, food cost percent of a dish, cost to prepare a dish", "this_month",
    { page: "menu", tab: "recipes", main: "food", cards: ["food", "recipes", "losing"], table: { id: "recipes", columns: ["name", "cost", "price", "profit", "food"], sort: "food" } }),
  stockValue: report(say("Stock value now", "Maujooda stock ki maliyat", "موجودہ اسٹاک کی مالیت"), "value of stock, ingredients used, turnover", "this_month",
    { page: "operations", tab: "inventory", main: "value", cards: ["value", "used", "waste", "days", "expiring", "differences"], chart: "waste" }),
  wastage: report(say("Food wastage", "Khane ka ziyan", "کھانے کا ضیاع"), "food waste and its reasons", "this_month",
    { page: "operations", tab: "inventory", main: "waste", cards: ["waste", "used"], chart: "reasons" }),
  purchases: report(say("Purchases", "Khareedari", "خریداری"), "stock bought, supplier spending and price changes", "this_month",
    { page: "operations", tab: "suppliers", main: "bought", cards: ["bought", "suppliers", "dearer"], table: { id: "suppliers", columns: ["name", "orders", "received", "total", "share"], sort: "total" } }),
  priceChanges: report(say("Ingredients that got dearer", "Mehngay hone walay ingredients", "مہنگے ہونے والے اجزاء"), "supplier price changes", "last_3_months",
    { page: "operations", tab: "suppliers", main: "dearer", cards: ["dearer", "bought"], table: { id: "prices", columns: ["name", "unit", "before", "now", "change"], sort: "change" } }),
  kitchenReport: report(say("Average preparation time", "Khana tayyar hone ka ausat waqt", "کھانا تیار ہونے کا اوسط وقت"), "preparation time, late kitchen orders, stations over a period", "this_month",
    { page: "operations", tab: "kitchen", main: "average", cards: ["average", "onTime", "late", "serve"], table: { id: "stations", columns: ["name", "portions", "minutes"], sort: "portions" } }),
  attendance: report(say("Attendance", "Hazri", "حاضری"), "attendance, late arrivals, missed days", "today",
    { page: "operations", tab: "staff", main: "attendance", cards: ["attendance", "late", "hours", "active"], table: { id: "staff", columns: ["name", "role", "hours", "planned", "missed", "late"], sort: "hours" } }),
  staffWork: report(say("Hours worked", "Kaam ke ghantay", "کام کے گھنٹے"), "staff workload, orders handled, hours, overtime", "this_month",
    { page: "operations", tab: "staff", main: "hours", cards: ["hours", "overtime", "perHour", "response"], table: { id: "staff", columns: ["name", "role", "hours", "orders", "tables", "requests"], sort: "hours" } }),
  payroll: report(say("Payroll cost", "Tankhwahon ka kharcha", "تنخواہوں کا خرچ"), "salaries and labour cost", "this_month", { page: "operations", tab: "staff", main: "wages", cards: ["wages", "labour"] }),
  deliveryReport: report(say("Delivery orders", "Delivery orders", "ڈیلیوری آرڈرز"), "delivery performance over a period: on time, failed, fees, rider pay, zones", "today",
    { page: "operations", tab: "delivery", main: "orders", cards: ["orders", "sales", "onTime", "time", "failed", "fees", "pay"], chart: "days", table: { id: "zones", columns: ["name", "delivered", "failed", "onTime", "fees"], sort: "delivered" } }),
  riderReport: report(say("Delivery orders", "Delivery orders", "ڈیلیوری آرڈرز"), "how each rider did over a period, rider pay", "this_month",
    { page: "operations", tab: "delivery", main: "orders", cards: ["orders", "pay", "onTime"], table: { id: "riders", columns: ["name", "delivered", "failed", "onTime", "riderPay"], sort: "delivered" } }),
  tableReport: report(say("Table occupancy", "Tables ka istemal", "ٹیبلز کا استعمال"), "table occupancy, turnover and sales per table over a period", "this_month",
    { page: "operations", tab: "tables", main: "occupancy", cards: ["occupancy", "visits", "stay", "perTable", "noShow"], table: { id: "tables", columns: ["name", "zone", "visits", "occupancy", "net"], sort: "net" } }),
  customers: report(say("Known customers served", "Pehchanay gaye customers", "پہچانے گئے گاہک"), "new and returning customers, repeat rate, best customers", "this_month",
    { page: "customers", tab: "customers", main: "identified", cards: ["identified", "new", "returning", "repeat", "spend", "inactive"], chart: "visits" }),
  bestCustomers: report(say("Best customers", "Behtareen customers", "بہترین گاہک"), "customers who spent the most", "this_month",
    { page: "customers", tab: "customers", main: "identified", cards: ["identified", "spend"], table: { id: "customers", columns: ["name", "orders", "spent", "last"], sort: "spent" } }),
  retention: report(say("Came back", "Wapas anay walay", "واپس آنے والے"), "customer retention", "last_3_months", { page: "customers", tab: "retention", main: "retention", cards: ["retention", "kept", "lost", "gap"], chart: "recency" }),
  loyalty: report(say("Loyalty members", "Loyalty members", "لائلٹی ممبرز"), "loyalty members, points and rewards", "this_month", { page: "customers", tab: "loyalty", main: "members", cards: ["members", "new", "active", "issued", "redeemed", "open"], chart: "levels" }),
  campaigns: report(say("Campaigns", "Campaigns", "مہمات"), "marketing campaigns and their results", "last_3_months", { page: "customers", tab: "campaigns", main: "campaigns", cards: ["campaigns", "sent", "orders", "sales", "discount"], table: { id: "campaigns", columns: ["name", "state", "sent", "orders", "sales"], sort: "sales" } }),
  complaintReport: report(say("Complaints", "Shikayat", "شکایات"), "complaint numbers, causes and resolution time over a period", "this_month",
    { page: "customers", tab: "complaints", main: "total", cards: ["total", "open", "critical", "rate", "resolve", "returned"], chart: "groups", table: { id: "categories", columns: ["name", "complaints", "rate"], sort: "complaints" } }),
  health: report(say("Business health score", "Karobar ki sehat ka score", "کاروبار کی صحت کا اسکور"), "business health score", "last_month", { page: "overview", tab: "health", main: "score", cards: ["score", "coverage"], chart: "history", table: { id: "parts", columns: ["name", "measure", "score"] } }),
  targets: report(say("Targets", "Targets", "اہداف"), "progress towards targets", "this_month", { page: "overview", tab: "targets", main: "", cards: [], table: { id: "targets", columns: ["name", "goal", "actual", "progress", "state"] } }),
  forecast: report(say("Expected net sales, next 7 days", "Aglay 7 dinon ki mutawaqqa sales", "اگلے 7 دنوں کی متوقع فروخت"), "sales forecast", "this_month", { page: "overview", tab: "forecast", main: "total", cards: ["total", "wape"], table: { id: "days", columns: ["day", "value", "low", "high"] } }),
  recommendations: report(say("What needs attention", "Kis cheez par tawajjo chahiye", "کن باتوں پر توجہ چاہیے"), "advice, problems, suggestions to improve, alerts", "this_month", { page: "overview", tab: "insights", main: "", cards: [] }),

  liveOrders: live(say("Orders right now", "Is waqt ke orders", "اس وقت کے آرڈرز"), "orders waiting, cooking or ready right now", "orders.view", "orders.approve", "orders.serve", "kitchen.view"),
  order: live(say("Order", "Order", "آرڈر"), "one order by its number", "orders.view", "payments.view"),
  tables: live(say("Tables right now", "Is waqt ki tables", "اس وقت کی ٹیبلز"), "free, occupied or reserved tables now, or one table", "tables.view", "tables.manage", "orders.serve", "reservations.view"),
  links: live(say("QR codes and links", "QR codes aur links", "کیو آر کوڈز اور لنکس"), "QR code or link for booking, reviews, delivery or a table", "tables.qr", "tables.manage"),
  onDuty: live(say("On duty now", "Is waqt duty par", "اس وقت ڈیوٹی پر"), "who or how many staff are on shift now", "staff.view", "attendance.view_all"),
  team: live(say("Team", "Team", "ٹیم"), "staff accounts, roles and assignments", "staff.view"),
  riders: live(say("Riders", "Riders", "رائیڈرز"), "which riders are out on delivery or free, and the cash they hold", "delivery.view", "delivery.manage"),
  deliveries: live(say("Active deliveries", "Jari deliveries", "جاری ڈیلیوریز"), "deliveries on the way or delayed now", "delivery.view", "delivery.manage"),
  complaints: live(say("Open complaints", "Pending shikayat", "زیر التوا شکایات"), "complaints not resolved yet", "complaints.view"),
  reviews: live(say("Guest reviews", "Guest reviews", "مہمانوں کے ریویوز"), "guest ratings and latest reviews", "reports.view"),
  bookings: live(say("Bookings", "Bookings", "بکنگز"), "reservations for a day and the waitlist", "reservations.view"),
  requests: live(say("Guest requests", "Guests ki requests", "مہمانوں کی درخواستیں"), "guests calling a waiter now", "orders.serve", "tables.manage", "overview.view"),
  lowStock: live(say("Low or out of stock", "Khatam hone wala saman", "ختم ہونے والا سامان"), "ingredients running low or finished", "inventory.view"),
  expiring: live(say("Expiring soon", "Jald expire hone wala saman", "جلد ایکسپائر ہونے والا سامان"), "ingredients expiring or expired", "inventory.view"),
  reorder: live(say("Suggested purchases", "Kya khareedna chahiye", "کیا خریدنا چاہیے"), "what to buy or reorder", "inventory.view"),
  servings: live(say("Servings possible from stock", "Stock se kitni servings ban sakti hain", "اسٹاک سے کتنی سرونگز بن سکتی ہیں"), "how many portions of a dish can be made", "inventory.view"),
  ingredient: live(say("Ingredient", "Ingredient", "جزو"), "how much of one ingredient is left", "inventory.view"),
  cheapest: live(say("Supplier prices", "Suppliers ki qeematein", "سپلائرز کی قیمتیں"), "cheapest supplier of an ingredient", "inventory.costs"),
  supplierBalances: live(say("Owed to suppliers", "Suppliers ko dena hai", "سپلائرز کو دینا ہے"), "supplier balances and overdue payments", "inventory.costs", "inventory.suppliers", "finance.reports"),
  availability: live(say("Dishes on the menu", "Menu ki dishes", "مینو کی ڈشز"), "which dishes are available or sold out on the menu", "menu.view", "menu.manage", "orders.create"),
  kitchen: live(say("Kitchen right now", "Is waqt ka kitchen", "اس وقت کا کچن"), "kitchen stations and how many tickets each has now", "kitchen.view"),
  offers: live(say("Offers and vouchers", "Offers aur vouchers", "آفرز اور واؤچرز"), "active promotions, coupons and vouchers", "campaigns.manage", "loyalty.manage", "customers.view"),
  lookup: live(say("Search", "Talash", "تلاش"), "find a customer, order or booking by name, phone or email", "customers.view"),
  branches: live(say("Branches", "Branches", "برانچیں"), "comparing branches, or a question about another branch or all branches together", "ai.use"),
  hours: live(say("Opening hours", "Khulne ke auqat", "کھلنے کے اوقات"), "opening hours", "ai.use"),
  briefing: live(say("Briefing", "Briefing", "بریفنگ"), "morning, afternoon, evening, weekly or monthly briefing", "reports.view"),
  myWork: live(say("Your work", "Aap ka kaam", "آپ کا کام"), "the person's own open tasks", "ai.use"),
  page: live(say("Open a page", "Page kholein", "صفحہ کھولیں"), "open a page of the app", "ai.use"),
  help: live(say("What I can do", "Main kya kar sakta hoon", "میں کیا کر سکتا ہوں"), "greeting or what the assistant can do", "ai.use"),
} satisfies Record<string, Topic>;

export type TopicId = keyof typeof TOPICS;
export const TOPIC_IDS = Object.keys(TOPICS) as TopicId[];
export const topicOf = (id: TopicId): Topic => TOPICS[id];
