import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { campaignSchema, movesFor, type CampaignMove } from "@/lib/loyalty/campaigns";
import { PRESETS, type Preset } from "@/lib/loyalty/segments";
import { languageSchema, type Language } from "@/lib/marketing/studio";
import { roundMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { moveCampaign, saveCampaign } from "@/services/campaigns/campaign.service";
import { listTemplates, saveTemplate, templateInput } from "@/services/campaigns/library.service";
import { cleanCode } from "@/services/loyalty/checkout.service";
import { offerInput, saveOffer } from "@/services/loyalty/catalog.service";
import { loyaltyReady } from "@/services/loyalty/ready";
import { generateCaption } from "@/services/marketing/ai.service";
import { branchStaff, id, logOrganization, orgAction, type OrgActor, type OrgBranch, type OrgResource } from "./context";

const KIND = "CAMPAIGN";
const targetSchema = z.object({ scope: z.enum(["ALL", "BRANCHES", "CITY", "REGION"]).default("ALL"), branchIds: z.array(id).max(500).default([]), place: z.string().trim().max(80).default("") });

/** The branches a campaign is meant for. Every one must be theirs to advertise for. */
function chosenBranches(actor: OrgActor, { scope, branchIds, place }: z.infer<typeof targetSchema>): OrgBranch[] {
  if (scope === "BRANCHES") return [...new Set(branchIds)].map((branchId) => actor.at(branchId, "org.campaigns"));
  const same = (value: string | null) => !!place && value?.trim().toLowerCase() === place.toLowerCase();
  return actor.where("org.campaigns").filter((b) => scope === "ALL" || same(scope === "CITY" ? b.city : b.region));
}

const coupon = z.object({
  code: z.string().trim().min(3).max(40), type: z.enum(["PERCENT", "FIXED"]), value: z.coerce.number().positive().max(10_000_000), minOrder: z.coerce.number().min(0).max(10_000_000).default(0),
  endsAt: offerInput.shape.endsAt, perCustomer: z.coerce.number().int().min(1).max(1000).default(1),
}).refine((c) => c.type !== "PERCENT" || c.value <= 100, { message: "A percentage cannot be more than 100.", path: ["value"] });

const createSchema = campaignSchema.omit({ offerId: true, designId: true, audience: true }).extend({
  target: targetSchema,
  preset: z.enum(Object.keys(PRESETS) as [Preset, ...Preset[]]).nullish(),
  coupon: coupon.nullish(),
  /** A dish of the main menu. Each branch fills in its own name and price for {{dish}} and {{price}}. */
  dishId: id.nullish(),
});

/** The chosen dish as each branch sells it. */
async function dishAt(dishId: string, branches: OrgBranch[]) {
  const copies = await prisma.sharedRecord.findMany({ where: { kind: "DISH", sourceId: dishId, restaurantId: { in: branches.map((b) => b.id) } }, select: { targetId: true } });
  const dishes = await prisma.menuItem.findMany({ where: { id: { in: [dishId, ...copies.map((c) => c.targetId)] }, restaurantId: { in: branches.map((b) => b.id) }, isAvailable: true }, select: { restaurantId: true, name: true, basePrice: true, description: true } });
  return new Map(dishes.map((d) => [d.restaurantId, d]));
}

const put = (source: string, values: Record<string, string>) => source.replace(/\{\{\s*(dish|price)\s*\}\}/g, (all, key: string) => values[key] ?? all);

const groupOf = (actor: OrgActor, groupId?: string) => prisma.sharedRecord.findMany({
  where: { organizationId: actor.organization.id, kind: KIND, restaurantId: { in: actor.where("org.campaigns").map((b) => b.id) }, ...(groupId ? { sourceId: groupId } : {}) },
  select: { sourceId: true, targetId: true, restaurantId: true, publishedAt: true }, orderBy: [{ publishedAt: "desc" }, { id: "asc" }], take: 2000,
});

interface Result { id: string; status: string; count: number }
interface Linked { id: string; orders: number; sales: number; discount: number }

/** Campaigns side by side: who got them, and what came back in each branch. */
async function readCampaigns(actor: OrgActor) {
  const branches = actor.where("org.campaigns");
  const choices = {
    branches: branches.filter((b) => !["SUSPENDED", "ARCHIVED"].includes(b.status)).map((b) => ({ id: b.id, name: b.name, city: b.city, region: b.region, link: `/delivery/${b.slug}`, menu: `/restaurants/${b.slug}` })),
    currency: actor.organization.currency,
  };
  const main = actor.branches.find((b) => b.isMain)!;
  if (!(await loyaltyReady())) return { ...choices, ready: false as const, groups: [], templates: { saved: [], starters: [] }, dishes: [] };
  const records = await groupOf(actor);
  const ids = records.map((r) => r.targetId);
  const [campaigns, messages, linked, templates, dishes] = await Promise.all([
    prisma.campaign.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, type: true, status: true, statusNote: true, channels: true, scheduledAt: true, startedAt: true, createdByName: true, offerId: true } }),
    prisma.$queryRaw<Result[]>`SELECT "campaignId" AS id, status, COUNT(*)::int AS count FROM "MarketingMessage" WHERE "campaignId" = ANY(${ids}::text[]) GROUP BY 1, 2`,
    prisma.$queryRaw<Linked[]>`
      SELECT c.id, COUNT(DISTINCT o.id)::int AS orders, COALESCE(SUM(o."totalAmount" - o."taxAmount"), 0)::float8 AS sales, COALESCE(SUM(b.amount), 0)::float8 AS discount
      FROM "Campaign" c JOIN "OrderBenefit" b ON b."refId" = c."offerId" AND b.kind = 'COUPON' AND b.status = 'USED' AND b."createdAt" >= c."startedAt" JOIN "Order" o ON o.id = b."orderId" AND o.status <> 'CANCELLED'
      WHERE c.id = ANY(${ids}::text[]) AND EXISTS (SELECT 1 FROM "MarketingMessage" m WHERE m."campaignId" = c.id AND m."customerId" = b."customerId" AND m.status = 'SENT') GROUP BY 1`,
    listTemplates(main.id),
    prisma.menuItem.findMany({ where: { restaurantId: main.id, isAvailable: true }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 500 }),
  ]);
  const groups = [...Map.groupBy(records, (r) => r.sourceId)].flatMap(([groupId, members]) => {
    const rows = members.flatMap((m) => {
      const campaign = campaigns.find((c) => c.id === m.targetId);
      if (!campaign) return [];
      const count = (status: string) => messages.find((x) => x.id === campaign.id && x.status === status)?.count ?? 0;
      const back = linked.find((x) => x.id === campaign.id);
      return [{
        campaign, branchId: m.restaurantId, branch: branches.find((b) => b.id === m.restaurantId)!.name, status: campaign.status, note: campaign.statusNote, waiting: count("QUEUED") + count("SENDING"), sent: count("SENT"), failed: count("FAILED"), skipped: count("SUPPRESSED"),
        orders: back?.orders ?? 0, sales: roundMoney(back?.sales ?? 0), discount: roundMoney(back?.discount ?? 0),
      }];
    });
    if (!rows.length) return [];
    const { name, type, channels, scheduledAt, createdByName } = rows[0].campaign;
    const sum = (key: "sent" | "failed" | "orders" | "sales" | "discount") => roundMoney(rows.reduce((n, r) => n + r[key], 0));
    return [{
      id: groupId, name, type, channels, scheduledAt, createdByName, createdAt: members[0].publishedAt, moves: [...new Set(rows.flatMap((r) => movesFor(r.status)))],
      total: { sent: sum("sent"), failed: sum("failed"), orders: sum("orders"), sales: sum("sales"), discount: sum("discount") }, rows: rows.map(({ campaign, ...row }) => ({ ...row, id: campaign.id })),
    }];
  });
  return { ...choices, ready: true as const, groups, templates, dishes };
}

async function create(actor: OrgActor, input: z.infer<typeof createSchema>) {
  const { target, preset, coupon: offer, dishId, ...campaign } = input;
  if (!(await loyaltyReady())) throw new AppError("Campaigns need a database update first.", 503, "NOT_READY");
  const branches = chosenBranches(actor, target).filter((b) => !["SUSPENDED", "ARCHIVED"].includes(b.status));
  if (!branches.length) throw new ConflictError("No branch matches this choice.");
  const staff = await Promise.all(branches.map((b) => branchStaff(actor, b.id, "campaigns.manage")));
  const dishes = dishId ? await dishAt(dishId, branches) : null;
  const without = dishes ? branches.filter((b) => !dishes.has(b.id)) : [];
  if (without.length) throw new ConflictError(`This dish is not on the menu of: ${without.map((b) => b.name).join(", ")}.`);
  if (offer) {
    await Promise.all(branches.map((b) => branchStaff(actor, b.id, "loyalty.manage")));
    const taken = await prisma.loyaltyOffer.findMany({ where: { restaurantId: { in: branches.map((b) => b.id) }, code: cleanCode(offer.code) }, select: { restaurantId: true } });
    if (taken.length) throw new ConflictError(`This code is already used in: ${branches.filter((b) => taken.some((t) => t.restaurantId === b.id)).map((b) => b.name).join(", ")}.`);
  }
  const groupId = randomUUID();
  const made: { branch: OrgBranch; campaignId: string; offerId: string | null }[] = [];
  try {
    for (const [i, branch] of branches.entries()) {
      const dish = dishes?.get(branch.id);
      const values: Record<string, string> = dish ? { dish: dish.name, price: `${branch.currency} ${Number(dish.basePrice).toLocaleString("en-PK")}` } : {};
      const offerId = offer
        ? (await saveOffer(staff[i], offerInput.parse({ code: offer.code, name: campaign.name.slice(0, 80), type: offer.type, config: offer.type === "PERCENT" ? { percent: offer.value } : { amount: offer.value }, minOrder: offer.minOrder, endsAt: offer.endsAt, perCustomer: offer.perCustomer }))).id
        : null;
      made.push({ branch, campaignId: "", offerId });
      const saved = await saveCampaign(staff[i], null, {
        ...campaign, offerId, audience: preset ? { mode: "SEGMENT", rules: { match: "ALL", preset }, levelIds: [], customerIds: [] } : { mode: "ALL", levelIds: [], customerIds: [] },
        content: { ...campaign.content, subject: put(campaign.content.subject, values), body: put(campaign.content.body, values) },
      });
      made[made.length - 1].campaignId = saved.id;
    }
    await prisma.$transaction(async (tx) => {
      await tx.sharedRecord.createMany({ data: made.map((m) => ({ organizationId: actor.organization.id, kind: KIND, sourceId: groupId, restaurantId: m.branch.id, targetId: m.campaignId })) });
      await logOrganization(tx, actor, { kind: "CAMPAIGN", action: `Prepared campaign "${campaign.name}" for ${branches.length} ${branches.length === 1 ? "branch" : "branches"}`, refId: groupId });
    });
  } catch (error) {
    // Nothing was sent yet, so drafts of a half-made campaign can go.
    await prisma.campaign.deleteMany({ where: { id: { in: made.map((m) => m.campaignId) }, status: "DRAFT", round: 0 } });
    await prisma.loyaltyOffer.deleteMany({ where: { id: { in: made.flatMap((m) => m.offerId ?? []) } } });
    throw error;
  }
  return { id: groupId, branches: branches.length };
}

const APPROVER: CampaignMove[] = ["approve", "reject"];

async function move(actor: OrgActor, input: { groupId: string; move: CampaignMove; branchId?: string | null }) {
  const members = (await groupOf(actor, input.groupId)).filter((m) => !input.branchId || m.restaurantId === input.branchId);
  if (!members.length) throw new NotFoundError("Campaign not found.");
  const campaigns = await prisma.campaign.findMany({ where: { id: { in: members.map((m) => m.targetId) } }, select: { id: true, name: true, status: true, restaurantId: true } });
  const due = campaigns.filter((c) => movesFor(c.status).includes(input.move));
  if (!due.length) throw new ConflictError("Nothing in this campaign can change that way now.");
  const key = APPROVER.includes(input.move) ? "campaigns.approve" : "campaigns.manage";
  const staff = await Promise.all(due.map((c) => branchStaff(actor, c.restaurantId, key)));
  const problems: { branch: string; message: string }[] = [];
  for (const [i, campaign] of due.entries()) {
    await moveCampaign(staff[i], campaign.id, input.move).catch((error: unknown) => {
      if (!(error instanceof AppError)) throw error;
      problems.push({ branch: staff[i].restaurantName, message: error.message });
    });
  }
  await logOrganization(prisma, actor, { kind: "CAMPAIGN", action: `Campaign "${due[0].name}": ${input.move}`, refId: input.groupId, details: { branches: due.length - problems.length } });
  return { changed: due.length - problems.length, problems };
}

const captionSchema = z.object({ branchId: id, requestId: z.string().uuid(), subject: z.string().trim().min(2).max(120), details: z.string().trim().max(600).default(""), dishId: id.nullish(), language: languageSchema.default("en") });

export const campaignsResource = {
  any: ["org.campaigns"],
  read: (actor) => readCampaigns(actor),
  actions: {
    create: orgAction(["org.campaigns"], createSchema, create),
    move: orgAction(["org.campaigns"], z.object({ groupId: id, move: z.enum(["submit", "approve", "reject", "pause", "resume", "cancel", "retry"]), branchId: id.nullish() }), move),
    template: orgAction(["org.campaigns"], templateInput, async (actor, input) => saveTemplate(await branchStaff(actor, actor.branches.find((b) => b.isMain)!.id, "campaigns.manage"), input)),
    /** Words for one branch, written by Gemini from facts of that branch only. */
    caption: orgAction(["org.campaigns"], captionSchema, async (actor, input) => {
      const branch = actor.at(input.branchId, "org.campaigns");
      await branchStaff(actor, branch.id, "marketing.manage");
      const dish = input.dishId ? (await dishAt(input.dishId, [branch])).get(branch.id) : null;
      return generateCaption({ restaurantId: branch.id, name: actor.name }, {
        requestId: input.requestId, language: input.language as Language,
        facts: { restaurantName: branch.name, productName: dish?.name ?? input.subject, priceText: dish ? `${branch.currency} ${Number(dish.basePrice)}` : "", description: input.details || dish?.description?.slice(0, 600) || "", discountBadge: "" },
      });
    }),
  },
} satisfies OrgResource;
