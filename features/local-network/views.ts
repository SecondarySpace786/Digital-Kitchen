import { can, type AccessSubject } from "@/lib/access";

export type LocalView = "kitchen" | "waiter" | "floor" | "manager";
export const VIEW_NAMES: Record<LocalView, string> = { kitchen: "Kitchen", waiter: "My Service", floor: "Floor", manager: "Overview" };

const PAGES: [RegExp, LocalView][] = [[/^\/(dashboard\/kitchen|kds)(\/|$)/, "kitchen"], [/^\/dashboard\/waiter(\/|$)/, "waiter"], [/^\/dashboard\/(floor-map|cleaning)(\/|$)/, "floor"], [/^\/dashboard\/(manager|orders)(\/|$)/, "manager"]];
/** The screen on the Local Hub that stands in for an online page. Pages where somebody may be typing are left alone. */
export const localViewOf = (path: string) => PAGES.find(([pattern]) => pattern.test(path))?.[1] ?? null;
export const localAddress = (view: LocalView, from: string) => `/offline/local?view=${view}&from=${encodeURIComponent(from)}`;

export function viewsFor(subject: AccessSubject): LocalView[] {
  const views: LocalView[] = [];
  if (can(subject, "kitchen.cook", "kitchen.view") && subject.role !== "WAITER") views.push("kitchen");
  if (can(subject, "orders.serve")) views.push("waiter");
  if (can(subject, "tables.view", "orders.serve", "payments.process") && subject.role !== "KITCHEN") views.push("floor");
  if (subject.role === "OWNER" || subject.role === "MANAGER") views.unshift("manager");
  return views.length ? views : ["floor"];
}
