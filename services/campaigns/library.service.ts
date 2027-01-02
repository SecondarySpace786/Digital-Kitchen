import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { renderMarketingEmail } from "@/lib/email";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { personalize } from "@/lib/loyalty/campaigns";
import { PRESET_HELP, PRESETS, segmentRulesSchema, selectCustomers, type Preset } from "@/lib/loyalty/segments";
import { STARTER_TEMPLATES, TEMPLATE_KINDS } from "@/lib/loyalty/templates";
import { prisma } from "@/lib/prisma";
import type { Staff } from "@/services/loyalty/catalog.service";
import { customerFacts } from "./audience.service";

const text = (max: number) => z.string().trim().max(max);

export const segmentInput = z.object({ id: z.string().max(64).nullish(), name: text(80).min(2, "Name the segment."), description: text(300).default(""), rules: segmentRulesSchema });
export const templateInput = z.object({
  id: z.string().max(64).nullish(), name: text(80).min(2, "Name the template."), kind: z.enum(Object.keys(TEMPLATE_KINDS) as [keyof typeof TEMPLATE_KINDS, ...(keyof typeof TEMPLATE_KINDS)[]]), language: z.enum(["en", "roman", "ur"]),
  subject: text(150).min(1, "Write a subject."), body: text(3000).min(1, "Write the message."),
});

const unique = <T>(work: Promise<T>) => work.catch((error: unknown) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictError("This name is already used.");
  throw error;
});

export async function listSegments(restaurantId: string) {
  const now = new Date();
  const [facts, saved] = await Promise.all([customerFacts(restaurantId, now), prisma.customerSegment.findMany({ where: { restaurantId }, orderBy: { name: "asc" } })]);
  const size = (rules: z.infer<typeof segmentRulesSchema>) => {
    const people = selectCustomers(facts, rules, now);
    return { customers: people.length, spend: people.reduce((sum, p) => sum + p.spend, 0) };
  };
  return {
    total: facts.length,
    presets: (Object.keys(PRESETS) as Preset[]).map((preset) => ({ preset, name: PRESETS[preset], help: PRESET_HELP[preset], ...size({ match: "ALL", preset }) })),
    saved: saved.map((s) => { const rules = segmentRulesSchema.parse(s.rules); return { id: s.id, name: s.name, description: s.description, rules, createdByName: s.createdByName, ...size(rules) }; }),
  };
}

export function findCustomers(restaurantId: string, search: string) {
  const contains = { contains: search, mode: "insensitive" as const };
  return prisma.customer.findMany({
    where: { restaurantId, ...(search ? { OR: [{ name: contains }, { email: contains }, { phone: contains }] } : {}) },
    orderBy: { updatedAt: "desc" }, take: 40, select: { id: true, name: true, email: true, phone: true },
  });
}

export async function previewSegment(restaurantId: string, rules: z.infer<typeof segmentRulesSchema>) {
  const now = new Date();
  const people = selectCustomers(await customerFacts(restaurantId, now), rules, now);
  return { customers: people.length, sample: people.slice(0, 20).map((p) => ({ id: p.id, name: p.name ?? p.email ?? "Customer", orders: p.orders, spend: p.spend, points: p.points, lastOrderAt: p.lastOrderAt })) };
}

export async function saveSegment(staff: Staff, { id, ...data }: z.infer<typeof segmentInput>) {
  const { restaurantId } = staff;
  if (!id) return unique(prisma.customerSegment.create({ data: { ...data, restaurantId, createdByName: staff.name }, select: { id: true } }));
  if (!(await unique(prisma.customerSegment.updateMany({ where: { id, restaurantId }, data }))).count) throw new NotFoundError("Segment not found.");
  return { id };
}

export async function deleteSegment(staff: Staff, id: string) {
  const { restaurantId } = staff;
  const [campaigns, automations] = await Promise.all([
    prisma.campaign.count({ where: { restaurantId, status: { notIn: ["COMPLETED", "CANCELLED"] }, audience: { path: ["segmentId"], equals: id } } }),
    prisma.automation.count({ where: { restaurantId, conditions: { path: ["segmentId"], equals: id } } }),
  ]);
  if (campaigns || automations) throw new ConflictError("A campaign or automation uses this segment.");
  await prisma.customerSegment.deleteMany({ where: { id, restaurantId } });
}

export const listTemplates = async (restaurantId: string) => ({ saved: await prisma.messageTemplate.findMany({ where: { restaurantId }, orderBy: [{ kind: "asc" }, { name: "asc" }] }), starters: STARTER_TEMPLATES });

export async function saveTemplate(staff: Staff, { id, ...data }: z.infer<typeof templateInput>) {
  const { restaurantId } = staff;
  if (!id) return unique(prisma.messageTemplate.create({ data: { ...data, restaurantId }, select: { id: true } }));
  if (!(await unique(prisma.messageTemplate.updateMany({ where: { id, restaurantId }, data }))).count) throw new NotFoundError("Template not found.");
  return { id };
}

export const deleteTemplate = (staff: Staff, id: string) => prisma.messageTemplate.deleteMany({ where: { id, restaurantId: staff.restaurantId } });

export const previewInput = z.object({ subject: text(150), body: text(3000), ctaLabel: text(40).default(""), ctaUrl: text(500).default(""), designId: z.string().max(64).nullish(), offerId: z.string().max(64).nullish() });

/** The email exactly as a customer would get it, with made-up details. */
export async function previewMessage(restaurantId: string, input: z.infer<typeof previewInput>) {
  const [restaurant, design, offer] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true } }),
    input.designId ? prisma.marketingDesign.findFirst({ where: { id: input.designId, restaurantId }, select: { imageUrl: true } }) : null,
    input.offerId ? prisma.loyaltyOffer.findFirst({ where: { id: input.offerId, restaurantId }, select: { code: true } }) : null,
  ]);
  const sample = { name: "Ayesha", restaurant: restaurant.name, points: "120", level: "Gold", coupon: offer?.code ?? "WELCOME20", reward: "Free dessert", expiry: "31 Dec 2026", address: "12 Mall Road", phone: "0300 1234567", city: "Lahore", link: "https://example.com/order", menu: "https://example.com/menu" };
  const subject = personalize(input.subject, sample);
  const body = personalize(input.body, sample);
  const email = renderMarketingEmail({ restaurantName: restaurant.name, subject, body, imageUrl: design?.imageUrl, cta: input.ctaLabel ? { label: input.ctaLabel, url: input.ctaUrl || "https://example.com" } : null, unsubscribeUrl: "https://example.com/unsubscribe" });
  return { subject, body, html: email.html, text: email.text, imageUrl: design?.imageUrl ?? null };
}
