import "server-only";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { drawerResource } from "@/services/finance/money.service";
import type { DemoEnv } from "./events";
import type { Scenario } from "./scenarios";

const DAY = 86_400_000;
const EXPENSES = "/dashboard/finance/expenses";

export async function addExpense(env: DemoEnv, code: string, title: string, payee: string, amount: number, dueInDays: number, approved: boolean) {
  const now = new Date();
  await prisma.expense.create({
    data: {
      restaurantId: env.restaurantId, categoryCode: code, title, payee, amount, date: now, dueDate: new Date(now.getTime() + dueInDays * DAY),
      status: approved ? "APPROVED" : "PENDING_APPROVAL", submittedBy: "Demo Manager", approvedBy: approved ? env.viewer.name : null,
    },
  });
}

async function cashShortage(env: DemoEnv) {
  const actor = env.viewer;
  if (!(await prisma.cashSession.findFirst({ where: { restaurantId: env.restaurantId, closedAt: null } }))) {
    await drawerResource.actions!.open.run(actor, { openingFloat: 10_000 });
  }
  const { open } = (await drawerResource.read(actor, new URLSearchParams())) as { open: { expected: number } };
  await drawerResource.actions!.close.run(actor, { counted: Math.max(0, open.expected - 750), reason: "Demo: cash is missing" });
}

async function exceedBudget(env: DemoEnv) {
  const budget = await prisma.budget.findFirst({ where: { restaurantId: env.restaurantId, account: { code: "6200" } } });
  if (!budget) throw new AppError("Generate demo finance data first.", 409);
  await addExpense(env, "6200", "Big campaign (demo)", "Demo Media", Number(budget.amount) * 1.5, 14, true);
}

async function ingredientPriceRise(env: DemoEnv) {
  const used = await prisma.recipeLine.findFirst({ where: { recipe: { restaurantId: env.restaurantId } }, include: { ingredient: true }, orderBy: { quantity: "desc" } });
  if (!used) throw new AppError("No recipes to affect.", 409);
  await prisma.ingredient.update({ where: { id: used.ingredientId }, data: { averageCost: Number(used.ingredient.averageCost) * 1.6 } });
}

async function lowProfitDish(env: DemoEnv) {
  const recipe = await prisma.recipe.findFirst({ where: { restaurantId: env.restaurantId, menuItemId: { not: null }, lines: { some: {} } }, select: { menuItemId: true, lines: { include: { ingredient: true } } } });
  if (!recipe) throw new AppError("No costed dish to affect.", 409);
  const cost = recipe.lines.reduce((sum, l) => sum + Number(l.quantity) * Number(l.ingredient.averageCost), 0);
  await prisma.menuItem.update({ where: { id: recipe.menuItemId! }, data: { basePrice: Math.max(1, Math.round(cost * 0.9)) } });
}

export const FINANCE_SCENARIOS: Scenario[] = [
  { id: "electricity-bill", label: "Electricity bill received", expect: "A new bill waits for approval.", href: EXPENSES, run: (env) => addExpense(env, "6010", "Electricity bill (demo)", "Demo Electric Supply", 86_400, 10, false) },
  { id: "rent-due", label: "Monthly rent due", expect: "Rent is approved and due in three days.", href: EXPENSES, run: (env) => addExpense(env, "6000", "Monthly rent (demo)", "Gulberg Properties", 180_000, 3, true) },
  { id: "emergency-repair", label: "Emergency maintenance", expect: "An urgent repair waits for approval.", href: EXPENSES, run: (env) => addExpense(env, "6100", "Emergency oven repair (demo)", "QuickFix Services", 34_000, 1, false) },
  { id: "salary-day", label: "Salary payment day", expect: "Salaries are approved and unpaid.", href: EXPENSES, run: async (env) => {
    const staff = await prisma.user.findMany({ where: { restaurantId: env.restaurantId, role: { in: ["KITCHEN", "WAITER", "CASHIER"] } }, select: { name: true }, take: 8 });
    for (const person of staff) await addExpense(env, "6050", `Salary: ${person.name} (demo)`, person.name ?? "Staff", 36_000, 2, true);
  } },
  { id: "approval-request", label: "Expense approval request", expect: "A manager asks for approval.", href: EXPENSES, run: (env) => addExpense(env, "6120", "Deep cleaning (demo)", "Sparkle Traders", 14_500, 7, false) },
  { id: "cash-shortage", label: "Cash drawer shortage", expect: "A shift closes 750 short.", href: "/dashboard/finance/drawer", run: cashShortage },
  { id: "price-increase", label: "Ingredient price increase", expect: "Dish margins fall.", href: "/dashboard/finance/menu-profit", run: ingredientPriceRise },
  { id: "low-profit-dish", label: "Low-profit dish", expect: "One dish sells below cost.", href: "/dashboard/finance/menu-profit", run: lowProfitDish },
  { id: "budget-exceeded", label: "Budget exceeded", expect: "The marketing budget is over.", href: "/dashboard/finance/budgets", run: exceedBudget },
];
