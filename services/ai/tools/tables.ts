import "server-only";
import type { TableStatus } from "@prisma/client";
import type { Item, QrLink } from "@/lib/ai/answer";
import { label } from "@/lib/ai/phrases";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { tableScope } from "@/lib/scope";
import { qrImage } from "./qr";
import { allowed, basisOf, clock, dayAndTime, plainCard, tell, type Tool } from "../context";

const STATES: [TableStatus, string][] = [["AVAILABLE", "Available"], ["OCCUPIED", "Occupied"], ["RESERVED", "Reserved"], ["NEEDS_CLEANING", "Needs cleaning"]];
const bare = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^(t|table)?0*/, "$1");
/** "T-01", "table 1" and "1" are the same table. */
const sameTable = <T extends { number: string }>(list: T[], said: string) => list.find((t) => bare(t.number) === bare(said)) ?? list.find((t) => bare(t.number).replace(/^\D+/, "") === bare(said).replace(/^\D+/, ""));
const source = { label: "Tables", href: "/dashboard/tables" };

export const tables: Tool = async (asking, { subject, focus }) => {
  const { actor, language } = asking;
  const say = tell(asking);
  const all = await prisma.table.findMany({ where: { AND: [{ restaurantId: actor.restaurantId, isActive: true }, tableScope(actor)] }, orderBy: { number: "asc" }, select: { id: true, number: true, zone: true, capacity: true, status: true, assignedWaiter: { select: { name: true } } } });
  const state = (status: TableStatus) => label(STATES.find(([s]) => s === status)![1], language);
  const row = (t: (typeof all)[number]): Item => ({ id: t.id, title: t.number, subtitle: [t.zone, say(`${t.capacity} seats`, `${t.capacity} seats`, `${t.capacity} نشستیں`), t.assignedWaiter?.name].filter(Boolean).join(" · "), badge: state(t.status), tone: t.status === "AVAILABLE" ? "good" : "plain" });

  if (subject) {
    const found = sameTable(all, subject);
    return found
      ? { text: say(`${found.number} is ${state(found.status).toLowerCase()}.`, `${found.number}: ${state(found.status)}.`, `${found.number}: ${state(found.status)}۔`), items: [row(found)], source, basis: basisOf(asking), suggestions: allowed(asking, "tables.qr") ? [`${found.number} QR`] : undefined }
      : { text: say(`You have no table "${subject}".`, `"${subject}" naam ki koi table nahi mili.`, `"${subject}" نام کی کوئی ٹیبل نہیں ملی۔`), source };
  }
  const count = (status: TableStatus) => all.filter((t) => t.status === status).length;
  const status = STATES.find(([s]) => s === focus)?.[0];
  const shown = status ? all.filter((t) => t.status === status) : all.filter((t) => t.status === "AVAILABLE");
  const many = count(status ?? "AVAILABLE");
  return {
    text: status === "OCCUPIED" ? say(`${many} of ${all.length} tables are occupied right now.`, `Is waqt ${all.length} mein se ${many} tables masroof hain.`, `اس وقت ${all.length} میں سے ${many} ٹیبلز مصروف ہیں۔`) : say(`${many} of ${all.length} tables are free right now.`, `Is waqt ${all.length} mein se ${many} tables khali hain.`, `اس وقت ${all.length} میں سے ${many} ٹیبلز خالی ہیں۔`),
    cards: STATES.map(([key, name]) => plainCard(key, label(name, language), count(key), "Counted from the floor plan just now.")),
    items: shown.slice(0, 12).map(row), source, basis: basisOf(asking),
  };
};

/** QR codes and links a guest can use. They are drawn on our own server. */
export const links: Tool = async (asking, { subject }) => {
  const { actor, origin } = asking;
  const say = tell(asking);
  const { slug } = await prisma.restaurant.findUniqueOrThrow({ where: { id: actor.restaurantId }, select: { slug: true } });
  const code = async (name: string, path: string): Promise<QrLink> => ({ label: name, link: `${origin}${path}`, image: await qrImage(`${origin}${path}`) });
  const words = (subject ?? "").toLowerCase();
  const list = await prisma.table.findMany({ where: { AND: [{ restaurantId: actor.restaurantId, isActive: true }, tableScope(actor)] }, select: { number: true, qrCodeToken: true } });
  const table = subject && /\d/.test(subject) ? sameTable(list, subject) : undefined;
  if (table) return { text: say(`QR code of ${table.number}.`, `${table.number} ka QR code.`, `${table.number} کا کیو آر کوڈ۔`), qr: [await code(table.number, `/r/${slug}/t/${table.qrCodeToken}`)], source };
  const pages: [RegExp, string, string][] = [[/book|reserv/, "Booking page", `/book/${slug}`], [/review/, "Review page", `/reviews/${slug}`], [/deliver/, "Delivery page", `/delivery/${slug}`]];
  const wanted = pages.filter(([pattern]) => pattern.test(words));
  return { text: say("Here are your links with their QR codes. For one table, ask for example: T-01 QR.", "Yeh aap ke links aur QR codes hain. Ek table ke liye poochein: T-01 QR.", "یہ آپ کے لنکس اور کیو آر کوڈز ہیں۔ ایک ٹیبل کے لیے پوچھیں: T-01 QR"), qr: await Promise.all((wanted.length ? wanted : pages).map(([, name, path]) => code(name, path))) };
};

export const bookings: Tool = async (asking, { period, tomorrow }) => {
  const { actor, now, profile } = asking;
  const say = tell(asking);
  const today = localDay(now, profile.timezone);
  const day = tomorrow ? addDays(today, 1) : period?.key === "yesterday" ? addDays(today, -1) : period?.from ?? today;
  const last = period?.key === "custom" && period.to ? period.to : day;
  const [rows, waiting] = await Promise.all([
    prisma.tableBooking.findMany({ where: { restaurantId: actor.restaurantId, type: "RESERVATION", reservedFor: { gte: startOfDay(day, profile.timezone), lt: startOfDay(addDays(last, 1), profile.timezone) } }, orderBy: { reservedFor: "asc" }, take: 100 }),
    prisma.tableBooking.count({ where: { restaurantId: actor.restaurantId, type: "WAITLIST", status: "WAITING" } }),
  ]);
  const active = rows.filter((r) => r.status !== "CANCELLED");
  const guests = active.reduce((sum, r) => sum + r.partySize, 0);
  const phone = allowed(asking, "customers.view", "reservations.manage");
  const name = tomorrow ? say("tomorrow", "kal", "کل") : day === today ? say("today", "aaj", "آج") : day === last ? day : `${day} – ${last}`;
  return {
    text: say(`${active.length} booking${active.length === 1 ? "" : "s"} ${name} for ${guests} guests.`, `${name}: ${active.length} booking, ${guests} guests.`, `${name}: ${active.length} بکنگ، ${guests} مہمان۔`),
    cards: [plainCard("bookings", say("Bookings", "Bookings", "بکنگز"), active.length, "Reservations that were not cancelled."), plainCard("guests", say("Guests", "Guests", "مہمان"), guests, "Party sizes added up."), plainCard("waitlist", say("On the waitlist", "Waitlist par", "ویٹ لسٹ پر"), waiting, "Walk-in guests waiting now.")],
    items: active.slice(0, 15).map((r): Item => ({ id: r.id, title: `${day === last ? clock(asking, r.reservedFor!) : dayAndTime(asking, r.reservedFor!)} · ${r.guestName}`, subtitle: [say(`${r.partySize} guests`, `${r.partySize} guests`, `${r.partySize} مہمان`), r.tableNumber, phone ? r.guestPhone : null].filter(Boolean).join(" · "), badge: r.status.toLowerCase(), tone: r.status === "WAITING" ? "warning" : "plain" })),
    source: { label: "Reservations", href: "/dashboard/reservations" }, basis: basisOf(asking, { from: day, to: last }),
  };
};

