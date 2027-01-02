"use client";

import React, { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useUnsaved } from "@/components/navigation/unsaved";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { call } from "@/features/complaints/request";
import { Check, Chips } from "@/features/loyalty/shared";
import { cn } from "@/lib/utils";
import type { branchesResource } from "@/services/organization/branches.service";
import { ORG_API, type Read } from "./shared";

export type Branches = Read<typeof branchesResource>;
export type BranchRow = Branches["rows"][number];
type Holiday = { date: string; name: string };
type Values = Record<string, string | boolean | string[] | Holiday[]>;

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const METHODS = [["CASH", "Cash"], ["CARD", "Card"], ["EASYPAISA", "Easypaisa"], ["JAZZCASH", "JazzCash"], ["BANK_TRANSFER", "Bank transfer"], ["APPLE_PAY", "Apple Pay"], ["GOOGLE_PAY", "Google Pay"]] as const;
const MENU_PARTS = ["menu", "recipes", "stations", "tables", "loyalty", "delivery"];
const STOCK_PARTS = ["ingredients", "suppliers"];
const DOUBLE_CLICK_MS = 500;
const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";

const STEPS = ["Basic information", "Location and contact", "Operating hours", "Menu", "Inventory", "Staff", "Finance and payments", "Review"] as const;
type Step = (typeof STEPS)[number];
/** Copying happens once, when the branch is made. */
const ONLY_NEW: Step[] = ["Menu", "Inventory", "Review"];

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const SAVED = ["name", "code", "city", "province", "country", "region", "address", "mapUrl", "latitude", "longitude", "phone", "whatsapp", "email", "logoUrl", "coverImageUrl", "openingTime", "closingTime", "openingDays", "timezone", "taxRate", "taxLabel", "serviceChargeRate", "taxRegistrationNumber", "ntn", "receiptFooterNote", "managerId", "deliveryFee", "deliveryMinimum"] as const;
const BANK = ["bankAccountTitle", "bankIban", "easypaisaNumber", "jazzcashNumber"] as const;

function startOf(data: Branches, row: BranchRow | null): Values {
  const main = data.rows.find((r) => r.isMain);
  if (row) return {
    ...Object.fromEntries([...SAVED, ...(data.showsBank ? BANK : [])].map((key) => [key, text((row as unknown as Record<string, unknown>)[key])])),
    kind: row.kind, acceptedPaymentMethods: row.acceptedPaymentMethods, deliveryEnabled: row.deliveryEnabled, holidays: (row.holidays as unknown as Holiday[] | null) ?? [],
  };
  return {
    kind: "BRANCH", name: "", code: "", slug: "", timezone: main?.timezone ?? "Asia/Karachi", country: text(main?.country), openingTime: main?.openingTime ?? "11:00", closingTime: main?.closingTime ?? "23:00", openingDays: main?.openingDays ?? "Mon-Sun",
    taxRate: text(main?.taxRate ?? 0), taxLabel: text(main?.taxLabel), serviceChargeRate: text(main?.serviceChargeRate ?? 0), acceptedPaymentMethods: main?.acceptedPaymentMethods ?? ["CASH"], deliveryEnabled: true, deliveryFee: text(main?.deliveryFee ?? 0), deliveryMinimum: text(main?.deliveryMinimum ?? 0),
    holidays: [], copyFrom: main?.id ?? "", copy: ["menu", "recipes", "stations", "ingredients", "suppliers", "delivery"],
  };
}

/** "Mon-Sat" and "Mon, Tue" as a list of days. */
function daysOf(value: string): string[] {
  const range = /^(\w{3})\s*-\s*(\w{3})$/.exec(value.trim());
  const at = (day: string) => DAYS.indexOf(day as (typeof DAYS)[number]);
  if (range && at(range[1]) >= 0 && at(range[2]) >= at(range[1])) return DAYS.slice(at(range[1]), at(range[2]) + 1);
  return DAYS.filter((d) => value.includes(d));
}
const daysText = (days: string[]) => (days.length === 7 ? "Mon-Sun" : DAYS.filter((d) => days.includes(d)).join(", "));

export function BranchForm({ data, row, run, onClose }: { data: Branches; row: BranchRow | null; run: (action: string, input: unknown, done?: string) => Promise<boolean>; onClose: () => void }) {
  const [values, setValues] = useState<Values>(() => startOf(data, row));
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const isStore = values.kind === "WAREHOUSE";
  const steps = STEPS.filter((s) => !(row && ONLY_NEW.includes(s)) && !(isStore && (s === "Menu" || s === "Operating hours")));
  const [step, setStep] = useState<Step>(steps[0]);
  useUnsaved(changed);
  const index = Math.max(0, steps.indexOf(step));

  const set = (key: string, value: Values[string]) => { setChanged(true); setValues((v) => ({ ...v, [key]: value })); };
  const field = (key: string, label: string, props: React.ComponentProps<typeof Input> = {}) => <Input label={label} value={text(values[key])} onChange={(e) => set(key, e.target.value)} {...props} />;
  const copied = (values.copy as string[] | undefined) ?? [];
  const parts = (keys: string[]) => (
    <div className="space-y-3">
      <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Copy from</span>
        <select className={SELECT} value={text(values.copyFrom)} onChange={(e) => set("copyFrom", e.target.value)}><option value="">Start empty</option>{data.rows.filter((r) => r.kind === "BRANCH").map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      {!!values.copyFrom && <div className="grid sm:grid-cols-2">{keys.map((key) => <Check key={key} label={data.copyParts[key as keyof Branches["copyParts"]]} checked={copied.includes(key)} disabled={key === "recipes" && !copied.includes("menu")} onChange={(on) => set("copy", on ? [...copied, key] : copied.filter((c) => c !== key && !(key === "menu" && c === "recipes")))} />)}</div>}
      <p className="text-xs text-zinc-500">Only the set-up is copied. Orders, payments, stock, customers and balances never are.</p>
    </div>
  );
  const suggest = async () => {
    if (row || values.code || !(values.city || values.name)) return;
    const reply = await call<{ code: string }>(`${ORG_API}/branches`, "POST", { action: "suggest", data: { from: values.city || values.name } }).catch(() => null);
    if (reply) setValues((v) => (v.code ? v : { ...v, code: reply.code }));
  };
  const holidays = values.holidays as Holiday[];

  const save = async () => {
    setBusy(true);
    const filled = Object.fromEntries(Object.entries(values).filter(([key]) => key !== "kind" || !row));
    const ok = row ? await run("update", { id: row.id, ...filled, holidays: holidays.filter((h) => h.date) }, "Branch saved") : await run("create", { ...filled, holidays: holidays.filter((h) => h.date), copy: values.copyFrom ? copied.filter((c) => !isStore || STOCK_PARTS.includes(c)) : [] }, "Branch created");
    setBusy(false);
    if (ok) onClose();
  };
  const movedAt = useRef(0);
  const next = (event: React.FormEvent) => {
    event.preventDefault();
    // The second click of a double click must not skip the review.
    if (!row && Date.now() - movedAt.current < DOUBLE_CLICK_MS) return;
    movedAt.current = Date.now();
    if (row || index === steps.length - 1) void save(); else setStep(steps[index + 1]);
  };

  return (
    <Modal open onClose={onClose} size="xl" title={row ? `Edit ${row.name}` : "Add a branch"} description={row ? undefined : "Nothing is created before the last step."}>
      <nav aria-label="Steps" className="mb-4 flex gap-1 overflow-x-auto pb-1">{steps.map((s, i) => (
        <button key={s} type="button" aria-current={s === step ? "step" : undefined} disabled={!row && i > index} onClick={() => setStep(s)}
          className={cn("min-h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed", s === step ? "bg-zinc-900 text-white" : i < index || row ? "bg-zinc-100 text-zinc-800" : "text-zinc-500")}>{row ? "" : `${i + 1}. `}{s}</button>))}</nav>
      <form onSubmit={next} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {step === "Basic information" && <>
            {!row && <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Kind</span><select className={SELECT} value={text(values.kind)} onChange={(e) => set("kind", e.target.value)}><option value="BRANCH">Restaurant branch</option><option value="WAREHOUSE">Warehouse, no guests</option></select></label>}
            {field("name", "Name", { required: true, maxLength: 80, onBlur: () => void suggest() })}
            {field("code", "Branch code", { required: true, placeholder: "GJT-01", maxLength: 13, hint: "Short and unique in your organization." })}
            {!row && !isStore && field("slug", "Web address", { placeholder: "Made from the name", hint: "Used by QR codes and links. It stays the same later." })}
            {field("region", "Region", { placeholder: "Punjab North", hint: "Groups branches for a regional manager." })}
            {field("timezone", "Time zone", { required: true, placeholder: "Asia/Karachi" })}
            {!row && field("opensOn", "Opens on", { type: "date", hint: "Leave empty to open now." })}
            <Input label="Currency" value={data.organization.currency} disabled hint="One currency for the organization." />
            <ImageUploadField label="Logo" folder="branding" value={text(values.logoUrl)} onChange={(v) => set("logoUrl", v)} />
            <ImageUploadField label="Cover image" folder="branding" value={text(values.coverImageUrl)} onChange={(v) => set("coverImageUrl", v)} />
          </>}
          {step === "Location and contact" && <>
            {field("city", "City", { onBlur: () => void suggest() })}{field("province", "Province")}{field("country", "Country")}
            <div className="sm:col-span-2">{field("address", "Complete address")}</div>
            {field("latitude", "Latitude", { inputMode: "decimal", placeholder: "32.5731" })}{field("longitude", "Longitude", { inputMode: "decimal", placeholder: "74.0789" })}
            <div className="sm:col-span-2">{field("mapUrl", "Map link", { type: "url", placeholder: "https://maps.google.com/…" })}</div>
            {field("phone", "Phone", { type: "tel" })}{field("whatsapp", "WhatsApp", { type: "tel" })}{field("email", "Email", { type: "email" })}
          </>}
          {step === "Operating hours" && <>
            {field("openingTime", "Opens at", { type: "time" })}{field("closingTime", "Closes at", { type: "time", hint: "Earlier than opening means after midnight." })}
            <div className="sm:col-span-2"><Chips label="Working days" options={DAYS.map((d) => [d, d] as const)} value={daysOf(text(values.openingDays)) as (typeof DAYS)[number][]} onChange={(days) => set("openingDays", daysText(days))} /></div>
            <div className="space-y-2 sm:col-span-2"><p className="text-xs font-semibold text-zinc-700">Holidays</p>
              {holidays.map((h, i) => <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"><Input label="Date" type="date" value={h.date} onChange={(e) => set("holidays", holidays.map((x, n) => (n === i ? { ...x, date: e.target.value } : x)))} /><Input label="Name" value={h.name} maxLength={60} onChange={(e) => set("holidays", holidays.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} /><Button size="sm" variant="ghost" aria-label="Remove holiday" onClick={() => set("holidays", holidays.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}
              <Button size="sm" variant="outline" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => set("holidays", [...holidays, { date: "", name: "" }])}>Add holiday</Button></div>
          </>}
          {step === "Menu" && <div className="sm:col-span-2">{parts(MENU_PARTS)}</div>}
          {step === "Inventory" && <div className="sm:col-span-2">{parts(STOCK_PARTS)}</div>}
          {step === "Staff" && <>
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Branch manager</span>
              <select className={SELECT} value={text(values.managerId)} onChange={(e) => set("managerId", e.target.value)}><option value="">Decide later</option>{data.people.filter((p) => ["OWNER", "MANAGER"].includes(p.role) || p.id === values.managerId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <span className="block text-xs text-zinc-500">Gets access to this branch when they do not work there already. Everybody else is added in Staff.</span></label>
            {!row && !isStore && <Check label={data.copyParts.roles} hint="Employees themselves are never copied." checked={copied.includes("roles")} disabled={!values.copyFrom} onChange={(on) => set("copy", on ? [...copied, "roles"] : copied.filter((c) => c !== "roles"))} />}
          </>}
          {step === "Finance and payments" && <>
            {field("taxRate", "Tax, %", { type: "number", min: 0, max: 100, step: "any" })}{field("taxLabel", "Name of the tax", { placeholder: "GST" })}
            {field("taxRegistrationNumber", "GST registration")}{field("ntn", "NTN")}
            {!isStore && <>
              {field("serviceChargeRate", "Service charge, %", { type: "number", min: 0, max: 100, step: "any" })}{field("receiptFooterNote", "Receipt footer", { maxLength: 240 })}
              <div className="sm:col-span-2"><Chips label="Ways to pay" options={METHODS} value={values.acceptedPaymentMethods as never} onChange={(v) => set("acceptedPaymentMethods", v as string[])} /></div>
              <Check label="Takes delivery orders" checked={!!values.deliveryEnabled} onChange={(on) => set("deliveryEnabled", on)} /><span className="hidden sm:block" />
              {field("deliveryFee", `Delivery charge, ${data.organization.currency}`, { type: "number", min: 0, step: "any" })}{field("deliveryMinimum", "Smallest delivery order", { type: "number", min: 0, step: "any" })}
            </>}
            {data.showsBank ? <><p className="text-xs text-zinc-500 sm:col-span-2">Where guests send money. Changing this needs a recent sign-in.</p>{field("bankAccountTitle", "Account title")}{field("bankIban", "IBAN")}{field("easypaisaNumber", "Easypaisa number")}{field("jazzcashNumber", "JazzCash number")}</> : <p className="text-xs text-zinc-500 sm:col-span-2">Only the organization owner sees and changes bank details.</p>}
          </>}
          {step === "Review" && <dl className="grid gap-x-6 gap-y-2 text-sm sm:col-span-2 sm:grid-cols-2">{([
            ["Name", values.name], ["Code", values.code], ["Kind", isStore ? "Warehouse" : "Restaurant branch"], ["Place", [values.address, values.city, values.province].filter(Boolean).join(", ")], ["Phone", values.phone], ["Opens", values.opensOn || "Now"],
            ...(isStore ? [] : [["Hours", `${values.openingTime} to ${values.closingTime}, ${values.openingDays}`], ["Ways to pay", METHODS.filter(([k]) => (values.acceptedPaymentMethods as string[]).includes(k)).map(([, n]) => n).join(", ")]]),
            ["Tax", `${values.taxRate || 0}%`], ["Manager", data.people.find((p) => p.id === values.managerId)?.name ?? "Decide later"],
            ["Copied", values.copyFrom ? copied.filter((c) => !isStore || STOCK_PARTS.includes(c)).map((c) => data.copyParts[c as keyof Branches["copyParts"]]).join(", ") || "Nothing" : "Nothing, starts empty"],
          ] as [string, unknown][]).map(([name, value]) => <div key={name} className="border-b border-zinc-100 pb-1"><dt className="text-xs text-zinc-500">{name}</dt><dd className="break-words font-medium text-zinc-900">{text(value) || "—"}</dd></div>)}</dl>}
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-zinc-100 pt-3">
          <Button variant="outline" onClick={() => (row || !index ? onClose() : setStep(steps[index - 1]))}>{row || !index ? "Cancel" : "Back"}</Button>
          <Button type="submit" variant="secondary" isLoading={busy}>{row ? "Save" : index === steps.length - 1 ? "Create branch" : "Continue"}</Button>
        </div>
      </form>
    </Modal>
  );
}
