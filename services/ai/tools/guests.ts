import "server-only";
import type { Item } from "@/lib/ai/answer";
import { prisma } from "@/lib/prisma";
import { orderScope } from "@/lib/scope";
import { listComplaints } from "@/services/cx/complaint.service";
import { allowed, amount, basisOf, dayAndTime, plainCard, tell, type Tool } from "../context";

const ANY = { status: "", priority: "", category: "", source: "", assignedToId: "", customerId: "" };

export const complaints: Tool = async (asking, { subject }) => {
  const say = tell(asking);
  const source = { label: "Complaints", href: "/dashboard/customers/complaints" };
  const code = subject && /^CMP-/.test(subject) ? subject : "";
  const [found, overdue] = await Promise.all([listComplaints(asking.actor, { ...ANY, search: code, view: code ? "" : "open", page: 1, size: 10 }), listComplaints(asking.actor, { ...ANY, search: "", view: "overdue", page: 1, size: 1 })]);
  const items = found.rows.map((c): Item => ({ id: c.id, title: `${c.reference} · ${c.title}`, subtitle: [c.customer?.name ?? c.contactName, c.category, dayAndTime(asking, c.createdAt)].filter(Boolean).join(" · "), badge: c.status.replaceAll("_", " ").toLowerCase(), tone: c.priority === "CRITICAL" ? "bad" : c.priority === "HIGH" ? "warning" : "plain", href: `${source.href}?open=${c.id}` }));
  if (code) return { text: items.length ? say("Here is that complaint.", "Yeh rahi woh shikayat.", "یہ رہی وہ شکایت۔") : say(`I found no complaint ${code}.`, `${code} naam ki koi shikayat nahi mili.`, `${code} نام کی کوئی شکایت نہیں ملی۔`), items, source };
  return {
    text: found.total ? say(`${found.total} complaint${found.total === 1 ? " is" : "s are"} not resolved yet, ${overdue.total} past the deadline.`, `${found.total} shikayat abhi hal nahi hui, ${overdue.total} ki tareekh guzar chuki hai.`, `${found.total} شکایات ابھی حل نہیں ہوئیں، ${overdue.total} کی تاریخ گزر چکی ہے۔`) : say("No complaint is waiting.", "Koi shikayat pending nahi.", "کوئی شکایت زیر التوا نہیں۔"),
    cards: [plainCard("open", say("Open", "Khuli", "کھلی"), found.total, "Complaints that are not resolved or closed.", { lowerIsBetter: true }), plainCard("overdue", say("Past the deadline", "Late", "لیٹ"), overdue.total, "Open complaints whose deadline has passed.", { lowerIsBetter: true })],
    items, source, basis: basisOf(asking),
  };
};

export const reviews: Tool = async (asking) => {
  const say = tell(asking);
  const where = { restaurantId: asking.actor.restaurantId };
  const [total, latest] = await Promise.all([prisma.review.aggregate({ where, _avg: { rating: true }, _count: true }), prisma.review.findMany({ where, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, rating: true, comment: true, createdAt: true } })]);
  const average = total._avg.rating;
  return {
    text: average === null ? say("There are no reviews yet.", "Abhi koi review nahi.", "ابھی کوئی ریویو نہیں۔") : say(`Your average rating is ${average.toFixed(1)} of 5 from ${total._count} reviews.`, `Aap ki ausat rating 5 mein se ${average.toFixed(1)} hai, ${total._count} reviews se.`, `آپ کی اوسط ریٹنگ 5 میں سے ${average.toFixed(1)} ہے، ${total._count} ریویوز سے۔`),
    items: latest.map((r) => ({ id: r.id, title: r.comment?.slice(0, 160) || say("No comment", "Koi comment nahi", "کوئی تبصرہ نہیں"), subtitle: dayAndTime(asking, r.createdAt), badge: `${r.rating} / 5`, tone: r.rating <= 2 ? "bad" : r.rating >= 4 ? "good" : "plain" })),
    source: { label: "Reviews", href: "/dashboard/customers/reviews" }, basis: basisOf(asking),
  };
};

export const offers: Tool = async (asking) => {
  const { actor, now } = asking;
  const say = tell(asking);
  const { restaurantId } = actor;
  const [live, vouchers] = await Promise.all([
    prisma.loyaltyOffer.findMany({ where: { restaurantId, isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, name: true, kind: true, code: true, endsAt: true } }),
    prisma.voucher.groupBy({ by: ["status"], where: { restaurantId }, _count: true }),
  ]);
  const count = (status: string) => vouchers.find((v) => v.status === status)?._count ?? 0;
  return {
    text: say(`${live.length} offer${live.length === 1 ? " is" : "s are"} running now.`, `Is waqt ${live.length} offers chal rahi hain.`, `اس وقت ${live.length} آفرز چل رہی ہیں۔`),
    cards: [plainCard("offers", say("Running offers", "Jari offers", "جاری آفرز"), live.length, "Active today."), plainCard("unused", say("Unused vouchers", "Baqi vouchers", "باقی واؤچرز"), count("ACTIVE"), "Given out and not used yet."), plainCard("used", say("Used vouchers", "Istemal shuda vouchers", "استعمال شدہ واؤچرز"), count("USED"), "Used on an order.")],
    items: live.slice(0, 10).map((o) => ({ id: o.id, title: o.name, subtitle: o.endsAt ? say(`Until ${dayAndTime(asking, o.endsAt)}`, `${dayAndTime(asking, o.endsAt)} tak`, `${dayAndTime(asking, o.endsAt)} تک`) : undefined, badge: o.code ?? o.kind.toLowerCase() })),
    source: { label: "Loyalty", href: "/dashboard/loyalty" }, basis: basisOf(asking),
  };
};

/** The last ten digits of a phone number, however it was typed. */
const digits = (text: string) => text.replace(/\D/g, "").slice(-10);

/** Finds a customer with recent orders and bookings. Only for people who may see customers. */
export const lookup: Tool = async (asking, { subject = "" }) => {
  const { actor } = asking;
  const say = tell(asking);
  const { restaurantId } = actor;
  const phone = digits(subject);
  const match = phone.length >= 7 ? { endsWith: phone.slice(-7) } : undefined;
  const text = { contains: subject, mode: "insensitive" as const };
  const [people, bookings] = await Promise.all([
    prisma.customer.findMany({ where: { restaurantId, OR: match ? [{ phone: match }] : [{ name: text }, { email: text }] }, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, name: true, phone: true, email: true, totalVisits: true, loyaltyPoints: true, orders: { where: orderScope(actor), orderBy: { createdAt: "desc" }, take: 3, select: { id: true, orderNumber: true, status: true, totalAmount: true, createdAt: true } } } }),
    allowed(asking, "reservations.view") ? prisma.tableBooking.findMany({ where: { restaurantId, status: { not: "CANCELLED" }, OR: match ? [{ guestPhone: match }] : [{ guestName: text }, { guestEmail: text }] }, orderBy: { createdAt: "desc" }, take: 3 }) : [],
  ]);
  if (!people.length && !bookings.length) return { text: say(`I found nobody for "${subject}".`, `"${subject}" ke liye koi nahi mila.`, `"${subject}" کے لیے کوئی نہیں ملا۔`), source: { label: "Customers", href: "/dashboard/customers" } };
  return {
    text: say(`I found ${people.length} customer${people.length === 1 ? "" : "s"} and ${bookings.length} booking${bookings.length === 1 ? "" : "s"}.`, `${people.length} customer aur ${bookings.length} booking mili.`, `${people.length} گاہک اور ${bookings.length} بکنگ ملی۔`),
    items: [
      ...people.flatMap((p): Item[] => [
        { id: p.id, title: p.name ?? p.phone ?? "Guest", subtitle: [p.phone, p.email].filter(Boolean).join(" · "), badge: say(`${p.totalVisits} visits`, `${p.totalVisits} visits`, `${p.totalVisits} وزٹس`) },
        ...p.orders.map((o) => ({ id: o.id, title: o.orderNumber, subtitle: dayAndTime(asking, o.createdAt), badge: `${amount(asking, Number(o.totalAmount))} · ${o.status.toLowerCase()}` })),
      ]),
      ...bookings.map((b): Item => ({ id: b.id, title: b.guestName, subtitle: b.reservedFor ? dayAndTime(asking, b.reservedFor) : say("Waitlist", "Waitlist", "ویٹ لسٹ"), badge: b.status.toLowerCase() })),
    ],
    source: { label: "Customers", href: "/dashboard/customers" }, basis: basisOf(asking),
  };
};
