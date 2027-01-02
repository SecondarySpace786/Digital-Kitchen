import "server-only";
import type { UserRole } from "@prisma/client";
import type { Item } from "@/lib/ai/answer";
import { label } from "@/lib/ai/phrases";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/rbac";
import { staffOf } from "@/services/organization/access.service";
import { listRiders } from "@/services/delivery/riders.service";
import { allowed, amount, basisOf, clock, dayAndTime, plainCard, tell, type Tool } from "../context";
import { named } from "./sheet";

const staffSource = { label: "Staff", href: "/dashboard/staff" };

export const onDuty: Tool = async (asking, { role }) => {
  const { actor } = asking;
  const say = tell(asking);
  const shifts = await prisma.staffShift.findMany({ where: { restaurantId: actor.restaurantId, clockOutAt: null, user: { isActive: true, ...(role && { role }) } }, orderBy: { clockInAt: "asc" }, select: { id: true, userId: true, clockInAt: true, user: { select: { name: true, role: true } } } });
  const people = [...new Map(shifts.map((s) => [s.userId, s])).values()];
  const who = role ? ROLE_LABELS[role].toLowerCase() : say("staff", "staff", "عملہ");
  const roles = Object.entries(Object.groupBy(people, (p) => p.user.role)) as [UserRole, typeof people][];
  return {
    text: people.length ? say(`${people.length} ${who} on duty right now.`, `Is waqt ${people.length} ${who} duty par hain.`, `اس وقت ${people.length} ${who} ڈیوٹی پر ہیں۔`) : say(`No ${who} has clocked in right now.`, `Is waqt kisi ${who} ne clock in nahi kiya.`, `اس وقت کسی ${who} نے کلاک اِن نہیں کیا۔`),
    cards: role ? undefined : roles.slice(0, 6).map(([r, list]) => plainCard(r, ROLE_LABELS[r], list.length, "People with an open shift.")),
    items: people.slice(0, 20).map((p): Item => ({ id: p.id, title: p.user.name, subtitle: say(`Since ${clock(asking, p.clockInAt)}`, `${clock(asking, p.clockInAt)} se`, `${clock(asking, p.clockInAt)} سے`), badge: ROLE_LABELS[p.user.role] })),
    notices: [{ tone: "info", text: say("Only people who clocked in are counted.", "Sirf clock in karne walay ginay gaye hain.", "صرف کلاک اِن کرنے والے گنے گئے ہیں۔") }],
    source: staffSource, basis: basisOf(asking),
  };
};

export const team: Tool = async (asking, { role, subject }) => {
  const { actor } = asking;
  const say = tell(asking);
  const all = await prisma.user.findMany({ where: { ...(await staffOf(actor.restaurantId)), isActive: true, ...(role && { role }) }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, assignedZone: true, assignedStation: { select: { name: true } }, assignedTables: { where: { restaurantId: actor.restaurantId, isActive: true }, select: { number: true } }, shifts: { where: { restaurantId: actor.restaurantId, clockOutAt: null }, take: 1, select: { id: true } } } });
  const found = named(all, subject, (u) => u.name);
  const list = found.length ? found : all;
  const on = list.filter((u) => u.shifts.length).length;
  return {
    text: say(`${list.length} people${role ? ` (${ROLE_LABELS[role].toLowerCase()})` : ""}, ${on} on duty now.`, `${list.length} log${role ? ` (${ROLE_LABELS[role].toLowerCase()})` : ""}, ${on} is waqt duty par.`, `${list.length} افراد، ${on} اس وقت ڈیوٹی پر۔`),
    items: list.slice(0, 20).map((u): Item => ({ id: u.id, title: u.name, subtitle: [u.assignedStation?.name, u.assignedZone, u.assignedTables.map((t) => t.number).join(", ")].filter(Boolean).join(" · ") || undefined, badge: ROLE_LABELS[u.role], tone: u.shifts.length ? "good" : "plain" })),
    source: staffSource, basis: basisOf(asking),
  };
};

const OUT = ["BUSY", "PICKING_UP", "OUT_FOR_DELIVERY"];
const FREE = ["ONLINE", "AVAILABLE", "RETURNING"];

export const riders: Tool = async (asking, { focus }) => {
  const { actor, language } = asking;
  const say = tell(asking);
  const source = { label: "Riders", href: "/dashboard/delivery/riders" };
  if (focus === "cash" && !allowed(asking, "delivery.settle")) return { text: say("Your role cannot see the cash riders hold.", "Aap ka role riders ka cash nahi dekh sakta.", "آپ کا کردار رائیڈرز کا کیش نہیں دیکھ سکتا۔"), source };
  const all = (await listRiders(actor.restaurantId)).riders.filter((r) => r.isActive);
  const out = all.filter((r) => r.active > 0 || OUT.includes(r.status));
  const free = all.filter((r) => !out.includes(r) && FREE.includes(r.status));
  const cash = focus === "cash";
  const held = all.reduce((sum, r) => sum + r.cash, 0);
  const shown = cash ? all.filter((r) => r.cash).sort((a, b) => b.cash - a.cash) : focus === "free" ? free : out;
  return {
    text: cash ? say(`Riders hold ${amount(asking, held)} that is not settled yet.`, `Riders ke paas ${amount(asking, held)} hai jo abhi settle nahi hua.`, `رائیڈرز کے پاس ${amount(asking, held)} ہے جو ابھی سیٹل نہیں ہوا۔`)
      : focus === "free" ? say(`${free.length} of ${all.length} riders are free now.`, `Is waqt ${all.length} mein se ${free.length} riders farigh hain.`, `اس وقت ${all.length} میں سے ${free.length} رائیڈرز فارغ ہیں۔`)
        : out.length ? say(`${out.length} rider${out.length === 1 ? " is" : "s are"} out on delivery now.`, `Is waqt ${out.length} rider delivery par hain.`, `اس وقت ${out.length} رائیڈر ڈیلیوری پر ہیں۔`) : say("No rider is out on delivery now.", "Is waqt koi rider delivery par nahi.", "اس وقت کوئی رائیڈر ڈیلیوری پر نہیں۔"),
    cards: [plainCard("out", label("On delivery", language), out.length, "Riders with an active delivery."), plainCard("free", label("Free", language), free.length, "Online riders without a delivery."), plainCard("off", label("Off duty", language), all.length - out.length - free.length, "Riders who are offline or on a break.")],
    items: shown.slice(0, 15).map((r): Item => ({ id: r.id, title: r.name, subtitle: cash ? undefined : [r.vehicle, say(`${r.deliveredToday} delivered in 24 hours`, `24 ghantay mein ${r.deliveredToday} deliver`, `24 گھنٹوں میں ${r.deliveredToday} ڈیلیور`)].filter(Boolean).join(" · "), badge: cash ? amount(asking, r.cash) : r.active ? say(`${r.active} active`, `${r.active} jari`, `${r.active} جاری`) : r.status.replaceAll("_", " ").toLowerCase() })),
    source, basis: basisOf(asking),
  };
};

export const deliveries: Tool = async (asking, { late }) => {
  const { actor, now, language } = asking;
  const say = tell(asking);
  const rows = await prisma.delivery.findMany({
    where: { restaurantId: actor.restaurantId, status: { notIn: ["DELIVERED", "CANCELLED", "FAILED"] }, order: { status: { not: "CANCELLED" } } }, orderBy: { createdAt: "asc" }, take: 200,
    select: { id: true, deliveryCode: true, status: true, customerName: true, estimatedDeliveryAt: true, rider: { select: { name: true } }, job: { select: { promisedTo: true, etaTo: true } } },
  });
  const due = (d: (typeof rows)[number]) => d.job?.promisedTo ?? d.estimatedDeliveryAt;
  const delayed = rows.filter((d) => { const at = due(d); return !!at && at < now; });
  const shown = late ? delayed : rows;
  const noRider = rows.filter((d) => !d.rider).length;
  const people = allowed(asking, "customers.view", "delivery.manage");
  return {
    text: late ? (delayed.length ? say(`${delayed.length} deliver${delayed.length === 1 ? "y is" : "ies are"} past the promised time.`, `${delayed.length} deliveries waday ke waqt se late hain.`, `${delayed.length} ڈیلیوریز وعدے کے وقت سے لیٹ ہیں۔`) : say("No delivery is late right now.", "Is waqt koi delivery late nahi.", "اس وقت کوئی ڈیلیوری لیٹ نہیں۔"))
      : say(`${rows.length} deliver${rows.length === 1 ? "y is" : "ies are"} active, ${delayed.length} late.`, `${rows.length} deliveries jari hain, ${delayed.length} late.`, `${rows.length} ڈیلیوریز جاری ہیں، ${delayed.length} لیٹ۔`),
    cards: [plainCard("active", label("On delivery", language), rows.length, "Deliveries that are not finished."), plainCard("late", label("Delayed", language), delayed.length, "Past the promised time.", { lowerIsBetter: true }), plainCard("unassigned", say("Without a rider", "Baghair rider", "بغیر رائیڈر"), noRider, "Nobody has been assigned yet.")],
    items: shown.slice(0, 12).map((d): Item => { const at = due(d); return { id: d.id, title: [d.deliveryCode, people ? d.customerName : null].filter(Boolean).join(" · "), subtitle: [d.rider?.name ?? say("No rider yet", "Abhi rider nahi", "ابھی رائیڈر نہیں"), at && say(`promised ${dayAndTime(asking, at)}`, `wada ${dayAndTime(asking, at)}`, `وعدہ ${dayAndTime(asking, at)}`)].filter(Boolean).join(" · "), badge: d.status.replaceAll("_", " ").toLowerCase(), tone: delayed.includes(d) ? "bad" : "plain" }; }),
    source: { label: "Delivery", href: "/dashboard/delivery" }, basis: basisOf(asking),
  };
};
