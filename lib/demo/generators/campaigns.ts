import type { Prisma } from "@prisma/client";
import { CONSENT_CHANNELS, actionSchema, audienceSchema, conditionsSchema, contentSchema, personalize, type AutomationAction, type ConsentChannel, type Trigger } from "@/lib/loyalty/campaigns";
import { STARTER_TEMPLATES, TEMPLATE_KINDS } from "@/lib/loyalty/templates";
import { DEMO_RESTAURANT_NAME, demoRuleId } from "../config";
import type { GeneratorContext, World } from "../context";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const STAFF = "Demo Manager";
/** How many customers allow each kind of message. */
const SHARE: Record<ConsentChannel, number> = { EMAIL: 0.6, WHATSAPP: 0.35, IN_APP: 0.7, BIRTHDAY: 0.5, RECOMMENDATIONS: 0.3, REWARDS: 0.65 };

type Customer = World["customer"][number];
interface Loyalty { fifth: { customerId: string; at: Date }[]; comeBack: string; food15: string; levels: { id: string; name: string }[] }

function consents(ctx: GeneratorContext) {
  const { world, restaurantId, rng, now } = ctx;
  const allowed = new Map<string, Set<string>>();
  for (const member of world.membership) {
    const joined = (member.joinedAt as Date).getTime();
    const mine = new Set<string>();
    for (const channel of Object.keys(CONSENT_CHANNELS) as ConsentChannel[]) {
      if (!rng.chance(SHARE[channel])) continue;
      const add = (granted: boolean, source: string, createdAt: Date) =>
        world.marketingConsentEvent.push({ id: ctx.id("consentevent"), restaurantId, customerId: member.customerId, channel, granted, source, createdAt });
      const at = new Date(Math.min(joined + 60_000, now.getTime()));
      add(true, "Customer, in the app", at);
      const left = channel === "EMAIL" && rng.chance(0.08);
      const leftAt = new Date(Math.min(joined + 2 * DAY, now.getTime()));
      if (left) add(false, "Unsubscribe link", leftAt);
      else mine.add(channel);
      world.marketingConsent.push({ id: ctx.id("consent"), restaurantId, customerId: member.customerId, channel, granted: !left, source: left ? "Unsubscribe link" : "Customer, in the app", changedAt: left ? leftAt : at });
    }
    allowed.set(member.customerId, mine);
  }
  return allowed;
}

function library(ctx: GeneratorContext, levels: Loyalty["levels"]) {
  const { world, restaurantId } = ctx;
  const segment = (name: string, description: string, rules: object) => {
    const id = ctx.id("segment");
    world.customerSegment.push({ id, restaurantId, name, description, rules: rules as Prisma.InputJsonValue, createdByName: STAFF });
    return id;
  };
  const away = segment("Away for a month", "Ordered before, but not in the last 30 days", { match: "ALL", preset: "INACTIVE" });
  segment("Big spenders with email", "Spent PKR 20,000 or more and allow promotional email", { match: "ALL", spend: { min: 20_000 }, consent: "EMAIL" });
  segment("Gold and above", "Our three highest levels", { match: "ALL", levelIds: levels.slice(2).map((l) => l.id) });
  segment("Delivery fans", "Order in more than they visit", { match: "ALL", preset: "DELIVERY" });
  segment("Birthday this month", "Birthday in the next 30 days", { match: "ALL", preset: "BIRTHDAY" });
  for (const t of STARTER_TEMPLATES) {
    const language = { en: "English", roman: "Roman Urdu", ur: "Urdu" }[t.language];
    world.messageTemplate.push({ id: ctx.id("template"), restaurantId, name: `${TEMPLATE_KINDS[t.kind]} (${language})`, ...t });
  }
  return { away };
}

export function campaigns(ctx: GeneratorContext) {
  const { world, restaurantId, now } = ctx;
  const { fifth, comeBack, food15, levels } = ctx.shared.loyalty as Loyalty;
  const allowed = consents(ctx);
  const { away } = library(ctx, levels);
  const ago = (days: number, hours = 0) => new Date(now.getTime() - days * DAY - hours * HOUR);
  const customers = new Map(world.customer.map((c) => [c.id!, c]));
  const suspended = new Set(world.membership.filter((m) => m.status !== "ACTIVE").map((m) => m.customerId));

  const message = (customer: Customer, data: Omit<World["marketingMessage"][number], "id" | "restaurantId" | "customerId" | "createdAt" | "dueAt" | "sentAt"> & { at: Date }, coupon = "") => {
    const fill = (text: string) => personalize(text, { name: customer.name ?? "there", restaurant: DEMO_RESTAURANT_NAME, points: String(customer.loyaltyPoints), coupon });
    const { at, ...rest } = data;
    const status = data.status ?? "SENT";
    const row = { id: ctx.id("message"), restaurantId, customerId: customer.id!, attempts: 1, dueAt: at, createdAt: at, sentAt: status === "SENT" ? at : null, ...rest, status, subject: fill(data.subject), body: fill(data.body) };
    world.marketingMessage.push(row);
    if (row.channel === "IN_APP" || status !== "SENT" || world.demoMessage.length >= 60) return;
    world.demoMessage.push({ id: ctx.id("inbox"), restaurantId, channel: row.channel, recipient: (row.channel === "EMAIL" ? customer.email : customer.phone)!, subject: row.subject, body: row.body, createdAt: at });
  };

  const campaign = (name: string, status: string, extra: Partial<World["campaign"][number]> & { content: { subject: string; body: string; ctaLabel?: string }; audience?: object }) => {
    const id = ctx.id("campaign");
    const approved = !["DRAFT", "PENDING_APPROVAL"].includes(status);
    world.campaign.push({
      id, restaurantId, name, status, createdByName: STAFF, approvedByName: approved ? "Demo Owner" : null, approvedAt: approved ? ago(21) : null, createdAt: ago(22), channels: ["EMAIL", "IN_APP"], ...extra,
      content: contentSchema.parse(extra.content), audience: audienceSchema.parse(extra.audience ?? {}),
    });
    return id;
  };

  const send = (name: string, daysAgo: number, offerId: string, code: string, content: { subject: string; body: string; ctaLabel: string }, type: string, people: Customer[]) => {
    const start = ago(daysAgo);
    const id = campaign(name, "COMPLETED", { type, content, offerId, designId: world.marketingDesign[0]?.id ?? null, round: 1, scheduledAt: start, startedAt: start, finishedAt: new Date(start.getTime() + 4 * 60_000), createdAt: ago(daysAgo + 2), approvedAt: ago(daysAgo + 1) });
    let nth = 0;
    for (const customer of people) {
      for (const channel of ["EMAIL", "IN_APP"] as const) {
        if (!allowed.get(customer.id!)?.has(channel) || suspended.has(customer.id!)) continue;
        const failed = ++nth % 29 === 0;
        const sentAt = new Date(start.getTime() + nth * 400);
        message(customer, {
          key: `campaign:${id}:1:${channel}:${customer.id}`, channel, purpose: "MARKETING", campaignId: id, offerId, subject: content.subject, body: content.body, ctaLabel: content.ctaLabel, ctaUrl: null, at: sentAt,
          ...(failed ? { status: "FAILED", statusNote: "The demo mail server refused it" } : {}),
          readAt: !failed && channel === "IN_APP" && nth % 3 === 0 ? new Date(sentAt.getTime() + 5 * HOUR) : null,
        }, code);
      }
    }
  };
  const members = world.membership.map((m) => customers.get(m.customerId)!);
  const before = (days: number) => members.filter((c) => (c.createdAt as Date) <= ago(days));
  // A campaign every six weeks before that, so results can be compared over the year.
  const EARLIER = [["Monsoon specials", "PROMOTION"], ["Lunch at your desk", "PROMOTION"], ["Family dinner offer", "PROMOTION"], ["Try our grill", "NEW_DISH"]];
  for (let daysAgo = 58, i = 0; daysAgo < ctx.days - 20; daysAgo += 42, i++) {
    const [name, type] = EARLIER[i % EARLIER.length];
    send(`${name} ${i + 1}`, daysAgo, food15, "FOOD15", { subject: name, body: "Hi {{name}},\n\nUse code {{coupon}} at {{restaurant}} and save 15% on your food.", ctaLabel: "Order now" }, type, before(daysAgo).slice(0, 80));
  }
  send("Weekend food offer", 16, food15, "FOOD15", { subject: "15% off this weekend", body: "Hi {{name}},\n\nUse code {{coupon}} at {{restaurant}} and save 15% on your food.", ctaLabel: "Order now" }, "PROMOTION", before(16).slice(0, 150));
  send("We miss you", 6, comeBack, "COMEBACK20", { subject: "Come back for 20% off", body: "Hi {{name}},\n\nIt has been a while. Code {{coupon}} takes 20% off your next order at {{restaurant}}.", ctaLabel: "Order now" }, "WIN_BACK", before(20).filter((_, i) => i % 4 === 0).slice(0, 60));

  const [design] = world.marketingDesign;
  campaign("New dessert menu", "SCHEDULED", { type: "NEW_DISH", scheduledAt: new Date(now.getTime() + 3 * DAY), createdAt: ago(1), approvedAt: ago(0, 6), designId: design?.id ?? null, content: { subject: "Something sweet is new", body: "Hi {{name}}, our new desserts are here. Come and try them this week." } });
  campaign("Monthly points reminder", "SCHEDULED", { type: "LOYALTY", scheduledAt: new Date(now.getTime() + 9 * DAY), repeat: "MONTHLY", createdAt: ago(4), approvedAt: ago(3), channels: ["IN_APP"], content: { subject: "You have {{points}} points", body: "Hi {{name}}, swap your {{points}} points for a reward at {{restaurant}}." } });
  campaign("Win back quiet customers", "PENDING_APPROVAL", { type: "WIN_BACK", offerId: comeBack, createdAt: ago(0, 8), audience: { mode: "SEGMENT", segmentId: away }, content: { subject: "We saved you a table", body: "Hi {{name}}, use {{coupon}} for 20% off when you come back." } });
  campaign("Top member evening", "DRAFT", { type: "EVENT", createdAt: ago(0, 3), audience: { mode: "LEVELS", levelIds: levels.slice(3).map((l) => l.id) }, content: { subject: "An evening for our best guests", body: "Hi {{name}}, join us for a tasting evening. Reply to reserve your seat." } });
  campaign("Rainy day special", "PAUSED", { type: "PROMOTION", createdAt: ago(5), approvedAt: ago(5), scheduledAt: new Date(now.getTime() + 5 * DAY), statusNote: "Waiting for rain", content: { subject: "Rain means pakoras", body: "Hi {{name}}, warm up with us today." } });
  campaign("Old lunch deal", "CANCELLED", { type: "PROMOTION", createdAt: ago(18), content: { subject: "Lunch for less", body: "Hi {{name}}, our lunch deal is back." } });

  const rule = (key: string, name: string, trigger: Trigger, actions: AutomationAction[], extra: Partial<World["automation"][number]> = {}) => {
    const { conditions = {}, ...rest } = extra;
    const id = demoRuleId(restaurantId, key);
    world.automation.push({
      id, restaurantId, name, trigger, isActive: true, createdByName: STAFF, activeSince: now, createdAt: ago(ctx.days), ...rest,
      conditions: conditionsSchema.parse(conditions), actions: actionSchema.array().parse(actions) as unknown as Prisma.InputJsonValue,
    });
    return id;
  };
  const inApp = (subject: string, body: string): AutomationAction => ({ type: "IN_APP", subject, body, ctaLabel: "", ctaUrl: "" });
  const email = (subject: string, body: string): AutomationAction => ({ type: "EMAIL", subject, body, ctaLabel: "Order now", ctaUrl: "" });
  rule("welcome", "Welcome new members", "JOINED", [inApp("Welcome, {{name}}", "You now collect points on every order at {{restaurant}}.")]);
  const thanks = inApp("Thank you for your fifth order", "Hi {{name}}, we added 50 points to say thank you.");
  const fifthId = rule("fifth", "Fifth order thank you", "ORDER_COMPLETED", [{ type: "AWARD_POINTS", points: 50 }, thanks], { conditions: { orderCount: 5 } });
  rule("levelup", "Congratulate on a new level", "LEVEL_UP", [inApp("You reached {{level}}", "Well done, {{name}}. Open your rewards to see what changed.")], { repeat: "EVERY" });
  for (const [days, subject] of [[15, "We hope to see you soon"], [30, "It has been a month, {{name}}"], [60, "We miss you, {{name}}"]] as const) {
    const gift: AutomationAction[] = days === 15 ? [] : [{ type: "ISSUE_COUPON", offerId: comeBack }];
    rule(`away${days}`, `Quiet for ${days} days`, "INACTIVE", [...gift, email(subject, days === 15 ? "Hi {{name}}, there is always a table for you at {{restaurant}}." : "Hi {{name}}, code {{coupon}} is waiting in your rewards at {{restaurant}}.")], { value: days, repeat: "EVERY", conditions: { everyDays: 14 } });
  }
  rule("birthday", "Birthday greeting", "BIRTHDAY", [inApp("Your birthday is coming up", "Hi {{name}}, celebrate with us. BIRTHDAY25 takes 25% off on the day.")], { value: 7, repeat: "EVERY" });
  rule("expiring", "Points about to expire", "POINTS_EXPIRING", [inApp("Use your points soon", "Hi {{name}}, some of your {{points}} points expire soon.")], { repeat: "EVERY" });
  rule("spender", "Tell us about big spenders", "SPEND_REACHED", [{ type: "NOTIFY_STAFF", note: "Spent PKR 50,000 with us. Say thank you in person." }], { value: 50_000 });
  rule("stampcard", "Stamp card finished", "STAMPS_COMPLETED", [inApp("Your card is full", "Hi {{name}}, your free reward is ready.")], { repeat: "EVERY", isActive: false });

  for (const { customerId, at } of fifth) {
    const key = `once:${customerId}`;
    const reachable = allowed.get(customerId)?.has("IN_APP");
    world.automationRun.push({ id: ctx.id("run"), restaurantId, automationId: fifthId, customerId, key, status: "DONE", detail: "50 points · Message queued", createdAt: at });
    if (thanks.type !== "IN_APP") continue;
    message(customers.get(customerId)!, {
      key: `auto:${fifthId}:${key}:1`, channel: "IN_APP", purpose: "MARKETING", automationId: fifthId, subject: thanks.subject, body: thanks.body, at,
      ...(reachable ? {} : { status: "SUPPRESSED", statusNote: `No permission: ${CONSENT_CHANNELS.IN_APP}` }),
    });
  }
}
