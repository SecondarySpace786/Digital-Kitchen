import { ACCOUNT, CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { lines } from "@/lib/finance/posting";
import { money, type GeneratorContext } from "../context";
import { staffOf } from "./setup";

const DAY = 86_400_000;
const MONTH_DAYS = 365.25 / 12;
/** How many days ago something regular happened, oldest first. Monthly bills keep their place in the month. */
const repeats = (from: number, every: number) => {
  const step = every >= 30 ? MONTH_DAYS * (every / 30) : every;
  return Array.from({ length: Math.max(0, Math.floor(from / step) + 1) }, (_, i) => Math.max(0, Math.round(from - i * step)));
};

/** Running costs: category, title, payee, every how many days, amount range, department. */
const COSTS: [code: string, title: string, payee: string, every: number, min: number, max: number, department: string][] = [
  ["6999", "Daily sundries", "Local market", 1, 400, 1800, "Operations"],
  ["6120", "Cleaning supplies", "Sparkle Traders", 1, 300, 1500, "Cleaning"],
  ["6310", "Rider fuel", "City Fuel Station", 1, 800, 2600, "Delivery"],
  ["6200", "Social media promotion", "Demo Media", 7, 3000, 9000, "Marketing"],
  ["6100", "Equipment repair", "QuickFix Services", 9, 2000, 14_000, "Kitchen"],
  ["6000", "Monthly rent", "Gulberg Properties", 30, 180_000, 180_000, "Administration"],
  ["6010", "Electricity bill", "Demo Electric Supply", 30, 62_000, 98_000, "Administration"],
  ["6020", "Gas bill", "Demo Gas Company", 30, 24_000, 41_000, "Kitchen"],
  ["6030", "Water bill", "Demo Water Board", 30, 4000, 7000, "Administration"],
  ["6040", "Internet", "Demo Broadband", 30, 5500, 5500, "Administration"],
  ["6420", "Software subscription", "Demo Software", 30, 3500, 3500, "Administration"],
];

/** Monthly sales these running costs suit. A quieter demo pays proportionally less, so its profit stays believable. */
const SUITS = 2_400_000;

const SALARY: Record<string, number> = { MANAGER: 45_000, KITCHEN: 28_000, CASHIER: 24_000, WAITER: 19_000, RIDER: 20_000 };
const SETTLES: Partial<Record<string, string>> = { CARD: ACCOUNT.cardClearing, JAZZCASH: ACCOUNT.jazzcash, EASYPAISA: ACCOUNT.easypaisa };

export function finance(ctx: GeneratorContext) {
  const { world, rng, restaurantId, now, days } = ctx;
  const accountId = (code: string) => `${restaurantId}_acct${code}`;
  world.financeAccount.push(
    ...CHART_OF_ACCOUNTS.map((a) => ({ ...a, id: accountId(a.code), restaurantId, isSystem: true })),
  );
  world.financeSettings.push({ id: `${restaurantId}_finance`, restaurantId, activatedAt: now, startDate: null });
  const owner = staffOf(ctx, "OWNER")[0]?.name ?? "Demo Owner";
  const sold = world.order.reduce((sum, o) => sum + (o.status === "COMPLETED" ? Number(o.totalAmount) : 0), 0);
  const size = Math.min(1, Math.max(0.1, sold / Math.max(1, days / 30) / SUITS));
  const sized = (amount: number) => Math.max(1, Math.round((amount * size) / 10) * 10);

  const post = (date: Date, description: string, rows: [string, number][], sourceType = "MANUAL", sourceId?: string) => {
    const id = ctx.id("entry");
    world.journalEntry.push({
      id, restaurantId, date, description, sourceType, sourceId, createdBy: owner, approvedBy: owner,
      sourceKey: `${sourceType}:${sourceId ?? id}`,
    });
    for (const line of lines(...rows)) {
      world.journalLine.push({ id: ctx.id("line"), entryId: id, accountId: accountId(line.account), debit: line.debit, credit: line.credit });
    }
  };
  const move = (date: Date, description: string, to: string, from: string, amount: number) => post(date, description, [[to, amount], [from, -amount]]);

  const start = ctx.at(days, 8);
  move(start, "Owner investment", ACCOUNT.bank, ACCOUNT.capital, 3_000_000);
  move(start, "Opening petty cash", ACCOUNT.cash, ACCOUNT.capital, 150_000);
  move(start, "Kitchen equipment purchase", ACCOUNT.equipment, ACCOUNT.bank, 650_000);

  const expense = (input: {
    daysAgo: number; code: string; title: string; payee: string; amount: number; department: string;
    status?: "DRAFT" | "PENDING_APPROVAL" | "APPROVED"; paid?: number; dueIn?: number; recurringId?: string;
  }) => {
    const id = ctx.id("expense");
    const date = ctx.at(input.daysAgo, 11, rng.int(0, 59));
    const status = input.status ?? "APPROVED";
    const paid = status === "APPROVED" ? money(input.amount * (input.paid ?? 1)) : 0;
    world.expense.push({
      id, restaurantId, title: input.title, categoryCode: input.code, amount: input.amount, date,
      dueDate: new Date(date.getTime() + (input.dueIn ?? 7) * DAY), payee: input.payee, department: input.department,
      invoiceNumber: `INV-${world.expense.length + 1001}`, status, paidAmount: paid, recurringId: input.recurringId,
      submittedBy: owner, approvedBy: status === "APPROVED" ? owner : null, decidedAt: status === "APPROVED" ? date : null, createdAt: date,
    });
    if (paid > 0) {
      world.expensePayment.push({
        id: ctx.id("expensepay"), restaurantId, expenseId: id, amount: paid, paidBy: owner,
        accountCode: input.amount < 5000 ? ACCOUNT.drawer : ACCOUNT.bank,
        paidAt: new Date(Math.min(date.getTime() + 2 * 3_600_000, now.getTime())),
      });
    }
  };

  for (const [code, title, payee, every, min, max, department] of COSTS) {
    for (const ago of repeats(days - 1, every)) {
      const recent = every >= 30 && ago < 10;
      expense({ daysAgo: ago, code, title, payee, department, amount: sized(rng.int(min, max)), paid: recent ? 0 : 1 });
    }
  }
  const employees = world.user.filter((u) => SALARY[String(u.role)]);
  for (const ago of repeats(days - 2, 30)) {
    for (const person of employees) {
      expense({
        daysAgo: ago, code: ACCOUNT.salaries, title: `Salary: ${person.name}`, payee: person.name!,
        department: String(person.role).toLowerCase(), amount: sized(SALARY[String(person.role)]), paid: ago < 3 ? 0 : 1,
      });
    }
    if (employees[0]) expense({ daysAgo: ago, code: ACCOUNT.bonuses, title: "Performance bonus", payee: employees[0].name!, department: "kitchen", amount: sized(6000) });
  }
  expense({ daysAgo: 1, code: "6100", title: "Walk-in chiller repair", payee: "CoolTech", department: "Kitchen", amount: sized(18_500), status: "PENDING_APPROVAL" });
  expense({ daysAgo: 12, code: "6999", title: "Food licence renewal", payee: "City Authority", department: "Administration", amount: sized(22_000), paid: 0, dueIn: 5 });
  expense({ daysAgo: 20, code: "6410", title: "Menu printing", payee: "Print Hub", department: "Marketing", amount: sized(9800), paid: 0.5 });

  for (const [code, title, payee, amount] of [["6000", "Monthly rent", "Gulberg Properties", 180_000], ["6040", "Internet", "Demo Broadband", 5500]] as const) {
    world.recurringExpense.push({
      id: ctx.id("recurring"), restaurantId, title, categoryCode: code, amount: sized(amount), payee,
      frequency: "MONTHLY", nextDate: new Date(now.getTime() + rng.int(3, 20) * DAY),
    });
  }

  const cashiers = staffOf(ctx, "CASHIER", "MANAGER", "OWNER");
  const cashOn = new Map<number, number>();
  for (const payment of world.payment) {
    if (payment.method !== "CASH" || payment.status !== "SUCCEEDED" || payment.provider === "RIDER_COD") continue;
    const ago = Math.floor((now.getTime() - new Date(payment.createdAt!).getTime()) / DAY);
    cashOn.set(ago, money((cashOn.get(ago) ?? 0) + Number(payment.totalPaid)));
  }
  for (let ago = Math.min(days, 60); ago >= 1; ago -= 1) {
    const id = ctx.id("cashsession");
    const cashier = cashiers[ago % cashiers.length];
    const sales = cashOn.get(ago) ?? 0;
    const float = 10_000;
    const difference = ago % 17 === 3 ? -rng.int(200, 900) : ago % 23 === 5 ? rng.int(50, 300) : 0;
    const closedAt = ctx.at(ago, 23, 30);
    world.cashSession.push({
      id, restaurantId, cashierId: cashier?.id ?? "demo", cashierName: cashier?.name ?? "Demo Cashier", openingFloat: float,
      openedAt: ctx.at(ago, 10), closedAt, expected: money(float + sales), counted: money(float + sales + difference),
      reason: difference ? (difference < 0 ? "Wrong change given" : "Unrecorded small sale") : null,
      closedBy: cashier?.name, approvedBy: ago > 3 ? owner : null,
    });
    if (difference) post(closedAt, "Drawer count difference", [[ACCOUNT.drawer, difference], [ACCOUNT.cashShortage, -difference]], "DRAWER", id);
  }
  for (const [ago, sales] of cashOn) {
    if (ago > 0) move(ctx.at(ago, 23, 45), "Cash drop to bank", ACCOUNT.bank, ACCOUNT.drawer, Math.max(1, money(sales * 0.6)));
  }
  for (let ago = days - 15; ago > 0; ago -= 30) {
    move(ctx.at(ago, 18), "Owner withdrawal", ACCOUNT.drawings, ACCOUNT.bank, sized(120_000));
    move(ctx.at(ago, 18), "Bank charges", "6500", ACCOUNT.bank, rng.int(300, 900));
  }

  const settlements = new Map<string, number>();
  for (const payment of world.payment) {
    const account = SETTLES[payment.method!];
    if (!account || payment.status !== "SUCCEEDED") continue;
    const week = Math.floor((now.getTime() - new Date(payment.createdAt!).getTime()) / (7 * DAY));
    if (week > 0) settlements.set(`${week}|${account}`, money((settlements.get(`${week}|${account}`) ?? 0) + Number(payment.totalPaid)));
  }
  for (const [key, amount] of settlements) {
    const [week, account] = key.split("|");
    move(ctx.at(Number(week) * 7 - 1, 12), "Settlement to bank", ACCOUNT.bank, account, amount);
  }

  const today = new Date(now.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);
  const month = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const end = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
  for (const [name, code, amount] of [["Rent", "6000", 180_000], ["Utilities", "6010", 110_000], ["Salaries", ACCOUNT.salaries, 1_400_000], ["Marketing", "6200", 25_000], ["Stock purchasing", ACCOUNT.inventory, 900_000]] as const) {
    world.budget.push({ id: ctx.id("budget"), restaurantId, name, accountId: accountId(code), startDate: month, endDate: end, amount: sized(amount) });
  }
}
