import { z } from "zod";
import { can } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { campaignSchema, type CampaignMove } from "@/lib/loyalty/campaigns";
import { requireApiPermission } from "@/lib/tenant";
import { query, route } from "@/lib/route";
import { deleteCampaign, duplicateCampaign, listCampaigns, listMessages, moveCampaign, retryCampaignFailures, saveCampaign } from "@/services/campaigns/campaign.service";
import { jobStatus, runLoyaltyJobs } from "@/services/campaigns/scheduler.service";
import { requireLoyalty } from "@/services/loyalty/ready";

const id = z.string().min(1).max(64);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: id.nullish(), data: campaignSchema }),
  z.object({ action: z.literal("move"), id, move: z.enum(["submit", "approve", "reject", "pause", "resume", "cancel", "retry"]), note: z.string().trim().max(300).default("") }),
  z.object({ action: z.literal("duplicate"), id }),
  z.object({ action: z.literal("retry-failed"), id }),
  z.object({ action: z.literal("delete"), id }),
  z.object({ action: z.literal("run-now") }),
]);
const messageQuery = z.object({ campaignId: id.optional(), status: z.string().max(20).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });
/** Anything that lets messages go out needs the approver, not only the author. */
const APPROVER: CampaignMove[] = ["approve", "reject", "resume", "retry"];

export const GET = route(async (request) => {
  const staff = await requireApiPermission("campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  const { view, ...rest } = query(request);
  if (view === "messages") return listMessages(staff.restaurantId, messageQuery.parse(rest));
  const [campaigns, jobs] = await Promise.all([listCampaigns(staff.restaurantId), jobStatus(staff.restaurantId)]);
  return { campaigns, jobs: jobs.map(({ name, lastRunAt, lastStatus }) => ({ name, lastRunAt, lastStatus })), can: { manage: can(staff, "campaigns.manage"), approve: can(staff, "campaigns.approve") } };
});

export const POST = route(async (request) => {
  const staff = await requireApiPermission("campaigns.manage", "campaigns.approve");
  await requireLoyalty();
  const body = input.parse(await request.json());
  const approver = body.action === "run-now" || body.action === "retry-failed" || (body.action === "move" && APPROVER.includes(body.move));
  if (!can(staff, approver ? "campaigns.approve" : "campaigns.manage")) throw new ForbiddenError(approver ? "Someone who may approve campaigns has to do this." : undefined);
  switch (body.action) {
    case "save": return saveCampaign(staff, body.id ?? null, body.data);
    case "move": return moveCampaign(staff, body.id, body.move, body.note);
    case "duplicate": return duplicateCampaign(staff, body.id);
    case "retry-failed": return retryCampaignFailures(staff, body.id);
    case "delete": return deleteCampaign(staff, body.id);
    case "run-now": return runLoyaltyJobs(staff.restaurantId);
  }
});
