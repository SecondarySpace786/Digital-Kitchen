import type { UserRole } from "@prisma/client";
import { DEMO_EMAIL_DOMAIN, demoPhone } from "../config";
import type { GeneratorContext } from "../context";
import { DEMO_KITCHEN_STATIONS, DEMO_ZONES, FIRST_NAMES, LAST_NAMES } from "../seed-data";

export interface StaffRef {
  id: string;
  role: string;
  name: string;
}

export const personName = (ctx: GeneratorContext) => `${ctx.rng.pick(FIRST_NAMES)} ${ctx.rng.pick(LAST_NAMES)}`;
export const staffOf = (ctx: GeneratorContext, ...roles: string[]) =>
  (ctx.shared.staff as StaffRef[]).filter((s) => !roles.length || roles.includes(s.role));

export function stations(ctx: GeneratorContext) {
  ctx.world.kitchenStation.push(
    ...DEMO_KITCHEN_STATIONS.map((s, sortOrder) => ({ id: ctx.id("station"), restaurantId: ctx.restaurantId, name: s.name, code: s.code, color: s.color, sortOrder }))
  );
}

const ROLE_MIX: UserRole[] = ["WAITER", "WAITER", "KITCHEN", "KITCHEN", "WAITER", "CASHIER", "RIDER", "CLEANING", "RECEPTIONIST", "KITCHEN"];

export function staff(ctx: GeneratorContext) {
  const { world, rng, restaurantId } = ctx;
  const inventoryRoleId = ctx.id("role");
  world.customRole.push({
    id: inventoryRoleId,
    restaurantId,
    name: "Inventory Manager",
    description: "Runs stock, suppliers and purchases",
    baseRole: "MANAGER",
    permissions: Object.fromEntries(
      ["view", "manage", "stock", "wastage", "costs", "recipes", "suppliers", "purchase", "approve", "reports"].map((k) => [`inventory.${k}`, true])
    ),
    landingRoute: "/dashboard/inventory",
    scope: "RESTAURANT",
  });

  const people: StaffRef[] = ctx.accounts.map((a) => ({ id: a.id, role: a.role, name: a.name }));
  const stationIds = world.kitchenStation.map((s) => s.id!);
  const extra = Math.max(0, ctx.counts.staff - ctx.accounts.length);
  for (let i = 0; i < extra; i++) {
    const id = ctx.id("user");
    const role = ROLE_MIX[i % ROLE_MIX.length];
    const name = personName(ctx);
    const inventory = i === 0;
    world.user.push({
      id,
      restaurantId,
      name,
      email: `staff${i + 1}.${restaurantId}${DEMO_EMAIL_DOMAIN}`,
      employeeCode: `EMP-${String(ctx.accounts.length + i + 1).padStart(3, "0")}`,
      // Not a bcrypt hash, so these accounts cannot be signed into with anything.
      passwordHash: "disabled",
      role: inventory ? "MANAGER" : role,
      customRoleId: inventory ? inventoryRoleId : null,
      phone: demoPhone(1000 + i),
      assignedStationId: role === "KITCHEN" && !inventory ? rng.pick(stationIds) : null,
      assignedZone: rng.pick(DEMO_ZONES),
      joinedAt: ctx.at(rng.int(20, 700), 10),
      isActive: !rng.chance(0.05),
    });
    people.push({ id, role: inventory ? "MANAGER" : role, name });
  }
  ctx.shared.staff = people;

  // Attendance for up to a year; a missing day is an absence, a late clock-in is a late arrival.
  for (const person of people) {
    for (let day = Math.min(365, ctx.days) - 1; day >= 0; day--) {
      if (rng.chance(0.12)) continue;
      const late = rng.chance(0.15);
      const clockInAt = ctx.at(day, 11, late ? rng.int(20, 55) : rng.int(0, 8));
      const worked = rng.int(420, 540);
      const stillOn = day === 0;
      world.staffShift.push({
        id: ctx.id("shift"),
        restaurantId,
        userId: person.id,
        clockInAt,
        clockOutAt: stillOn ? null : new Date(clockInAt.getTime() + worked * 60_000),
        totalMinutes: stillOn ? null : worked,
        notes: late ? "Late arrival" : null,
      });
    }
  }
}

export function tables(ctx: GeneratorContext) {
  const waiters = staffOf(ctx, "WAITER");
  for (let i = 0; i < ctx.counts.tables; i++) {
    const zone = DEMO_ZONES[i % DEMO_ZONES.length];
    const prefix = zone === "VIP Area" ? "VIP" : zone === "Rooftop" ? "RT" : "T";
    ctx.world.table.push({
      id: ctx.id("table"),
      restaurantId: ctx.restaurantId,
      number: `${prefix}-${String(i + 1).padStart(2, "0")}`,
      name: `${zone} ${i + 1}`,
      capacity: [4, 2, 6, 4, 8, 10][i % 6],
      zone,
      shape: ctx.rng.pick(["ROUND", "SQUARE", "RECT"]),
      posX: 80 + (i % 8) * 130,
      posY: 80 + Math.floor(i / 8) * 120,
      status: "AVAILABLE",
      assignedWaiterId: waiters.length ? waiters[i % waiters.length].id : null,
      qrCodeToken: `demo-${ctx.restaurantId}-${i + 1}-${Math.floor(ctx.rng.next() * 1e9).toString(36)}`,
    });
  }
}
