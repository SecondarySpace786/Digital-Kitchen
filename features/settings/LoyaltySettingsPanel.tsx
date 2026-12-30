"use client";

import React, { useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { Field, FIELD, Loading, Problem, Section } from "@/features/complaints/parts";
import { call, messageOf, useFetched, type Wire } from "@/features/complaints/request";
import { NumberField, PickMany } from "@/features/loyalty/BenefitFields";
import { Chips } from "@/features/loyalty/shared";
import { CHANNEL_LABELS, CHANNELS, type ProgramSettings } from "@/lib/loyalty/program";
import { TOPICS } from "@/lib/realtime/topics";
import type { Catalog } from "@/services/loyalty/catalog.service";
import { Toggle } from "./parts";

interface Program { settings: ProgramSettings; jobs: { name: string; lastRunAt: string | null; lastStatus: string | null }[]; check: { checked: number; mismatches: { customerId: string }[] } }
type Part = Exclude<keyof ProgramSettings, "enabled" | "autoEnroll">;

export function LoyaltySettingsPanel({ mayEdit }: { mayEdit: boolean }) {
  const { toast } = useToast();
  const { data, error, refresh } = useFetched<Program>("/api/loyalty/program", TOPICS.loyaltySetup);
  const { data: catalog } = useFetched<Wire<Catalog>>("/api/loyalty/catalog", TOPICS.loyaltySetup);
  const [edits, setEdits] = useState<ProgramSettings | null>(null);
  const [saving, setSaving] = useState(false);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const s = edits ?? data.settings;
  const set = <K extends Part>(part: K, change: Partial<ProgramSettings[K]>) => setEdits({ ...s, [part]: { ...s[part], ...change } });
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try { await call("/api/loyalty/program", "PUT", s); await refresh(); setEdits(null); toast({ variant: "success", title: "Settings saved" }); } catch (problem) { toast({ variant: "error", title: messageOf(problem) }); }
    setSaving(false);
  };
  const { earn, redeem, levels, stacking, referral, messages } = s;
  const number = <K extends Part>(part: K, key: keyof ProgramSettings[K] & string, label: string, options: { hint?: string; optional?: boolean; step?: number | "any"; min?: number; max?: number } = {}) => (
    <NumberField label={label} hint={options.hint ?? (options.optional ? "Empty: no limit." : undefined)} step={options.step} min={options.min} max={options.max} required={!options.optional} value={s[part][key as keyof ProgramSettings[K]] as number | null} onChange={(n) => set(part, { [key]: options.optional ? n : n ?? 0 } as Partial<ProgramSettings[K]>)} />
  );
  const dishes = catalog?.menu.dishes ?? [];
  const example = earn.mode === "FLAT" ? `Every finished order earns ${earn.flatPoints} points.` : `An order of 2,000 earns ${Math.floor(2000 / (earn.spendPer || 1)) * earn.pointsPer} points, before the level's multiplier.`;
  const GRID = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
  return (
    <form onSubmit={(e) => void save(e)} className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Gift className="h-4.5 w-4.5" /></div><div className="min-w-0"><h3 className="text-sm font-bold text-zinc-900">Loyalty &amp; Rewards</h3><p className="text-xs text-zinc-500">How customers earn and spend points, and what may be combined.</p></div></div>
        <Button type="submit" size="sm" isLoading={saving} disabled={!edits || !mayEdit}>Save Changes</Button>
      </div>
      {data.check.mismatches.length > 0 && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{data.check.mismatches.length} balances do not match their history. Please check these members in Loyalty &amp; Rewards.</p>}
      <fieldset disabled={!mayEdit} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2"><Toggle label="Loyalty program is on" hint="Off: nobody earns or spends points. Balances stay." checked={s.enabled} onChange={(enabled) => setEdits({ ...s, enabled })} /><Toggle label="Customers join with their first order" hint="Off: staff add members, or customers join in their Rewards screen." checked={s.autoEnroll} onChange={(autoEnroll) => setEdits({ ...s, autoEnroll })} /></div>
        <Section title="Earning points">
          <Field label="Points are given" hint={`${example} Points arrive when the order is fully paid and finished.`}>{(p) => <select {...p} value={earn.mode} onChange={(e) => set("earn", { mode: e.target.value as "FLAT" | "SPEND" })} className={FIELD}><option value="FLAT">The same for every order</option><option value="SPEND">By how much was spent</option></select>}</Field>
          <div className={GRID}>{earn.mode === "FLAT" ? number("earn", "flatPoints", "Points for each order") : <>{number("earn", "spendPer", "For every amount of", { step: "any", min: 0.01 })}{number("earn", "pointsPer", "Points given")}</>}
            {number("earn", "minOrder", "Smallest order", { step: "any" })}{number("earn", "maxPerOrder", "Most points per order", { optional: true, min: 1 })}{number("earn", "maxPerDay", "Most points per day", { optional: true, min: 1 })}{number("earn", "maxBalance", "Most points a member can hold", { optional: true, min: 1 })}{number("earn", "expiryDays", "Points run out after (days)", { optional: true, min: 1, hint: "Empty: never. Applies to points earned from now on." })}{number("earn", "reviewPoints", "Points for a review", { hint: "The same for every rating. 0: none." })}</div>
          <Chips label="Orders that earn points" options={CHANNELS.map((c) => [c, CHANNEL_LABELS[c]] as const)} value={earn.channels} onChange={(channels) => set("earn", { channels })} />
          <div className="grid gap-3 sm:grid-cols-2"><Toggle label="Count tax" hint="Include tax in the spending that earns points." checked={earn.onTax} onChange={(onTax) => set("earn", { onTax })} /><Toggle label="Count service charge" hint="Include the service charge." checked={earn.onService} onChange={(onService) => set("earn", { onService })} /><Toggle label="Count delivery fee" hint="Include the delivery fee." checked={earn.onDelivery} onChange={(onDelivery) => set("earn", { onDelivery })} /><Toggle label="Discounted orders earn points" hint="On what was really paid. Off: an order with any discount earns nothing." checked={earn.onDiscounted} onChange={(onDiscounted) => set("earn", { onDiscounted })} /></div>
          <div className={GRID}><PickMany label="Only these dishes earn" options={dishes} value={earn.includeProducts} onChange={(includeProducts) => set("earn", { includeProducts })} hint="Leave empty for all." /><PickMany label="Dishes that never earn" options={dishes} value={earn.excludeProducts} onChange={(excludeProducts) => set("earn", { excludeProducts })} hint="Optional." /><PickMany label="Categories that never earn" options={catalog?.menu.categories ?? []} value={earn.excludeCategories} onChange={(excludeCategories) => set("earn", { excludeCategories })} hint="Optional." /></div>
        </Section>
        <Section title="Paying with points"><div className={GRID}>{number("redeem", "pointValue", "Value of one point", { step: "any", hint: redeem.pointValue ? "Taken off the bill." : "0: points are only spent in the Reward Store." })}{number("redeem", "minPoints", "Fewest points at once")}{number("redeem", "maxPoints", "Most points at once", { optional: true, min: 1 })}{number("redeem", "maxPercent", "Largest part of the bill (%)", { min: 1, max: 100 })}</div></Section>
        <Section title="Membership levels"><div className={GRID}>{number("levels", "periodDays", "Days of history that count", { optional: true, min: 1, hint: "Empty: everything ever bought." })}{number("levels", "validDays", "A level lasts (days)", { min: 1 })}{number("levels", "graceDays", "Extra days before moving down")}<Field label="To reach a level">{(p) => <select {...p} value={levels.match} onChange={(e) => set("levels", { match: e.target.value as "ANY" | "ALL" })} className={FIELD}><option value="ALL">Every requirement must be met</option><option value="ANY">One requirement is enough</option></select>}</Field></div><Toggle label="Members can move down" hint="When a level runs out and its requirements are no longer met." checked={levels.downgrade} onChange={(downgrade) => set("levels", { downgrade })} /></Section>
        <Section title="Combining offers">
          <div className="grid gap-3 sm:grid-cols-2">{([["couponWithHappyHour", "Coupon with happy hour", "Off: the customer gets whichever saves more."], ["couponWithLevel", "Coupon with level discount", "Off: the customer gets whichever saves more."], ["couponWithVoucher", "Coupon with a reward", "Off: one or the other on each order."], ["couponWithPoints", "Coupon with points", "Off: one or the other on each order."]] as const).map(([key, label, hint]) => <Toggle key={key} label={label} hint={hint} checked={stacking[key]} onChange={(on) => set("stacking", { [key]: on })} />)}</div>
          <div className={GRID}>{number("stacking", "maxPercent", "Most of the bill that offers may cover (%)", { min: 1, max: 100 })}</div></Section>
        {(["birthday", "anniversary"] as const).map((part) => (
          <Section key={part} title={part === "birthday" ? "Birthday gift" : "Anniversary gift"}>
            <Toggle label="Give a gift every year" hint="Only for the day the customer entered. Given once a year, whatever else changes." checked={s[part].enabled} onChange={(enabled) => set(part, { enabled })} />
            {s[part].enabled && <div className={GRID}>{number(part, "points", "Points")}<Field label="Reward" hint="Free of points.">{(p) => <select {...p} value={s[part].rewardId ?? ""} onChange={(e) => set(part, { rewardId: e.target.value || null })} className={FIELD}><option value="">None</option>{catalog?.rewards.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</Field>{number(part, "daysBefore", "Days before the day", { max: 60 })}{number(part, "validDays", "Days to use the reward", { min: 1 })}</div>}
          </Section>
        ))}
        <Section title="Inviting friends"><Toggle label="Members can invite friends" hint="The member is rewarded when the friend's first order is paid and finished." checked={referral.enabled} onChange={(enabled) => set("referral", { enabled })} />
          {referral.enabled && <div className={GRID}>{number("referral", "referrerPoints", "Points for the member")}{number("referral", "refereePercent", "Discount for the friend (%)", { max: 100 })}{number("referral", "refereeMaxDiscount", "Largest discount", { step: "any" })}{number("referral", "minOrder", "Smallest first order", { step: "any" })}{number("referral", "maxPerReferrer", "Most friends per member", { optional: true, min: 1 })}{number("referral", "validDays", "Days to use the discount", { min: 1 })}</div>}</Section>
        <Section title="Messages"><div className={GRID}>{number("messages", "perWeek", "Most promotions per customer a week", { min: 1, max: 50 })}{number("messages", "expiryNoticeDays", "Warn before points run out (days)", { min: 1, max: 90 })}</div><p className="text-[11px] text-zinc-500">{messages.perWeek} a week counts email and WhatsApp promotions together. Receipts and order updates are never limited.</p></Section>
      </fieldset>
    </form>
  );
}
