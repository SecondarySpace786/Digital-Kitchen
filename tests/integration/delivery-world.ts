import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { deliverySettingsSchema, type DeliverySettingsData } from "@/lib/delivery/settings";
import { createDeliveryOrder, createDeliveryOrderSchema } from "@/services/delivery.service";
import { getDelivery } from "@/services/delivery/board.service";
import { saveSettings, settingsInput } from "@/services/delivery/config.service";
import { riderAction, riderActionInput, staffAction, staffActionInput } from "@/services/delivery/lifecycle.service";
import { requireRider } from "@/services/delivery/rider-identity.service";
import { addRider, newRiderInput } from "@/services/delivery/riders.service";
import { settlementAction, settlementInput } from "@/services/delivery/settlement.service";
import { ensureChart } from "@/services/finance/ledger.service";
import { loyaltyWorld, one } from "./loyalty-world";

export const PICKUP = { lat: 32.5731, lng: 74.0789 };
/** A place an exact number of kilometres north of the restaurant. */
export const north = (km: number) => ({ lat: PICKUP.lat + km / 111.19492664455873, lng: PICKUP.lng });

type Settings = { [K in keyof DeliverySettingsData]?: DeliverySettingsData[K] extends object ? Partial<DeliverySettingsData[K]> : DeliverySettingsData[K] };

/** A restaurant that delivers: 100 for the first two kilometres and 30 for each one after. */
export async function deliveryWorld(tag: string, settings: Settings = {}) {
  process.env.AUTH_SECRET ||= "test-secret";
  const w = await loyaltyWorld(tag);
  const { restaurantId, owner } = w;
  await prisma.financeSettings.create({ data: { restaurantId, activatedAt: new Date(Date.now() - 60_000) } });
  await ensureChart(prisma, restaurantId);
  const configure = (more: Settings = {}, base: { minOrderAmount?: number; freeDeliveryThreshold?: number | null } = {}) =>
    saveSettings(owner, settingsInput.parse({
      isEnabled: true, defaultFee: 100, minOrderAmount: 0, freeDeliveryThreshold: null, estimatedMinutes: 40, paymentOptions: ["CASH", "CARD"], pickup: PICKUP, ...base,
      settings: deliverySettingsSchema.parse({ pricing: { includedKm: 2, perKm: 30 }, roadFactor: 1, assignment: { mode: "MANUAL" }, ...settings, ...more }),
    }));
  await configure();

  let phones = 1_000_000 + Math.floor(Math.random() * 8_000_000);
  const rider = async (name: string, extra: Record<string, unknown> = {}, status = "AVAILABLE") => {
    const { id } = await addRider(owner, newRiderInput.parse({ name, phone: `+92300${phones++}`, pin: "482913", perDelivery: 100, ...extra }));
    await prisma.riderProfile.update({ where: { riderId: id }, data: { status } });
    const profile = await prisma.riderProfile.findUniqueOrThrow({ where: { riderId: id } });
    const viewer = { ...owner, role: "RIDER" as const, userId: profile.userId!, name };
    return { id, userId: profile.userId!, viewer, self: () => requireRider(viewer) };
  };
  type Rider = Awaited<ReturnType<typeof rider>>;
  const dishes = new Map<number, string>();
  /** One order whose food costs exactly `food`. */
  const order = async (food: number, extra: Record<string, unknown> = {}) => {
    if (!dishes.has(food)) dishes.set(food, await w.dish(`Meal ${food} ${randomUUID().slice(0, 4)}`, food));
    return (await createDeliveryOrder(restaurantId, w.userId, createDeliveryOrderSchema.parse({ customerName: "Sana", customerPhone: "+923001112233", deliveryAddress: "House 1, Test Street", point: north(1), items: [one(dishes.get(food)!)], ...extra }), "Owner")).id;
  };
  const staff = (id: string, action: Record<string, unknown>, viewer = owner) => staffAction(viewer, id, staffActionInput.parse(action));
  const ride = async (who: Rider, id: string, action: Record<string, unknown>) => { const self = await who.self(); await riderAction(self.actor, restaurantId, id, riderActionInput.parse(action)); };
  const cook = async (id: string) => {
    const { status } = (await prisma.delivery.findUniqueOrThrow({ where: { id }, include: { order: true } })).order;
    if (status === "PENDING_APPROVAL") await staff(id, { action: "approve" });
    if (status !== "READY") { if (status !== "PREPARING") await staff(id, { action: "preparing" }); await staff(id, { action: "ready" }); }
  };
  /** From the kitchen to the customer's door. */
  const toDoor = async (who: Rider, id: string) => {
    await cook(id);
    await staff(id, { action: "assign", riderId: who.id });
    for (const action of ["accept", "atRestaurant", "pickup", "depart", "arriving"]) await ride(who, id, { action });
  };
  const settleUp = (input: Record<string, unknown>, viewer = owner) => settlementAction(viewer, settlementInput.parse({ requestKey: randomUUID(), ...input }));
  const read = (id: string) => prisma.delivery.findUniqueOrThrow({ where: { id }, include: { job: true, order: { include: { payments: true } }, events: true, assignments: true } });
  return { ...w, configure, rider, order, staff, ride, cook, toDoor, settleUp, read, details: (id: string) => getDelivery(owner, id) };
}
export type DeliveryWorld = Awaited<ReturnType<typeof deliveryWorld>>;
export type TestRider = Awaited<ReturnType<DeliveryWorld["rider"]>>;
