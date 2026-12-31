"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Modal } from "@/components/ui/Modal";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Field, FIELD, Section } from "@/features/complaints/parts";
import { call } from "@/features/complaints/request";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { Chips, useAction } from "@/features/loyalty/shared";
import { PAY_MODELS, type PayModel } from "@/lib/delivery/money";
import type { RiderDetails, RiderList } from "@/services/delivery/riders.service";

const EMPLOYMENT = [["FULL_TIME", "Full-time"], ["PART_TIME", "Part-time"], ["CONTRACT", "Contract"], ["PER_DELIVERY", "Per delivery"]] as const;
const TEXT = { name: "", phone: "", email: "", photoUrl: "", address: "", joinedAt: "", whatsapp: "", emergencyName: "", emergencyPhone: "", vehicleType: "Motorcycle", vehicleReg: "", vehicleModel: "", vehicleColor: "", licenceNumber: "", licenceExpiry: "", vehicleExpiry: "" };
const MONEY = { employment: "FULL_TIME", payModel: "PER_DELIVERY", monthlySalary: 0, perDelivery: 0, perKm: 0, includedKm: 0, feePercent: 0, cashLimit: null as number | null, maxActive: null as number | null, zoneIds: [] as string[] };
const USES: Record<PayModel, (keyof typeof MONEY)[]> = { SALARY: ["monthlySalary"], PER_DELIVERY: ["perDelivery"], DISTANCE: ["perDelivery", "perKm", "includedKm"], PERCENT: ["feePercent"], HYBRID: ["monthlySalary", "perDelivery", "perKm", "includedKm", "feePercent"] };
const LABEL: Partial<Record<keyof typeof MONEY, string>> = { monthlySalary: "Monthly salary", perDelivery: "For each delivery", perKm: "For each km", includedKm: "Kilometres without extra pay", feePercent: "Share of the delivery fee (%)" };

function valuesOf(rider: RiderDetails | undefined) {
  if (!rider) return { ...TEXT, ...MONEY };
  const from = { ...rider, ...(rider.personal ?? {}) } as unknown as Record<string, unknown>;
  const all = { ...TEXT, ...MONEY } as Record<string, unknown>;
  return Object.fromEntries(Object.entries(all).map(([key, fallback]) => [key, from[key] ?? fallback])) as typeof TEXT & typeof MONEY;
}

export function RiderEditor({ list, rider, onClose, onSaved }: { list: RiderList; rider?: RiderDetails; onClose: () => void; onSaved: (id: string) => void }) {
  const [v, setV] = useState(() => valuesOf(rider));
  const [userId, setUserId] = useState("");
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const { busy, run } = useAction();
  const text = (key: keyof typeof TEXT, label: string, more: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string } = {}) => {
    const { hint, ...input } = more;
    return <Field label={label} required={input.required} hint={hint}>{(p) => <input {...p} {...input} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} className={FIELD} />}</Field>;
  };
  const number = (key: keyof typeof MONEY, label: string, hint?: string, optional = false) => <NumberField key={key} label={label} hint={hint} step={key === "maxActive" ? 1 : "any"} value={v[key] as number | null} onChange={(n) => setV({ ...v, [key]: optional ? n : n ?? 0 })} />;
  const choose = (id: string) => { setUserId(id); const user = list.unlinked.find((u) => u.id === id); if (user) setV({ ...v, name: user.name, phone: user.phone ?? "" }); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    let id = rider?.id ?? "";
    const ok = await run(async () => {
      if (rider) await call(`/api/delivery/team/${rider.id}`, "POST", { action: "save", ...v });
      else ({ id } = await call<{ id: string }>("/api/delivery/team", "POST", { ...v, userId: userId || null, pin: pin || null, password: password || null }));
    }, rider ? "Rider saved" : "Rider added");
    if (ok) onSaved(id);
  };
  const GRID = "grid gap-3 sm:grid-cols-2";
  return (
    <Modal open size="lg" onClose={onClose} title={rider ? `Edit ${rider.name}` : "Add rider"} description={rider ? undefined : "This also creates the staff account the rider signs in with."} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="rider-form" isLoading={busy}>Save</Button></>}>
      <form id="rider-form" onSubmit={(e) => void save(e)} className="space-y-5 text-xs">
        {!rider && list.unlinked.length > 0 && <Field label="Staff account" hint="Use an existing account so one person never has two.">{(p) => <select {...p} value={userId} onChange={(e) => choose(e.target.value)} className={FIELD}><option value="">Create a new account</option>{list.unlinked.map((u) => <option key={u.id} value={u.id}>{u.name}{u.employeeCode && ` (${u.employeeCode})`}</option>)}</select>}</Field>}
        <Section title="Person"><div className={GRID}>{text("name", "Full name", { required: true, maxLength: 80 })}{text("phone", "Phone", { required: true, type: "tel" })}{text("whatsapp", "WhatsApp", { type: "tel", hint: "Leave empty if it is the same." })}{text("email", "Email", { type: "email", hint: "Optional" })}{text("joinedAt", "Joining date", { type: "date" })}{text("address", "Home address")}{text("emergencyName", "Emergency contact")}{text("emergencyPhone", "Emergency phone", { type: "tel" })}</div>
          <ImageUploadField label="Photo" value={v.photoUrl} onChange={(photoUrl: string) => setV((now) => ({ ...now, photoUrl }))} /></Section>
        {!rider && !userId && <Section title="Signing in"><p className="text-zinc-600">Set a PIN or a password. The rider changes it at the first sign-in.</p><div className={GRID}><Field label="PIN" hint="6 digits">{(p) => <PasswordInput {...p} value={pin} inputMode="numeric" maxLength={6} autoComplete="new-password" onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />}</Field><Field label="Password">{(p) => <PasswordInput {...p} value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />}</Field></div></Section>}
        <Section title="Vehicle and papers"><div className={GRID}><Field label="Vehicle">{(p) => <select {...p} value={v.vehicleType} onChange={(e) => setV({ ...v, vehicleType: e.target.value })} className={FIELD}>{[...new Set([v.vehicleType, "Motorcycle", "Car", "Bicycle", "Van", "Walking"])].map((t) => <option key={t}>{t}</option>)}</select>}</Field>{text("vehicleReg", "Number plate")}{text("vehicleModel", "Model")}{text("vehicleColor", "Colour")}{text("vehicleExpiry", "Vehicle papers valid until", { type: "date" })}{text("licenceNumber", "Licence number")}{text("licenceExpiry", "Licence valid until", { type: "date" })}</div></Section>
        <Section title="Pay and limits"><div className={GRID}><Field label="Employment">{(p) => <select {...p} value={v.employment} onChange={(e) => setV({ ...v, employment: e.target.value })} className={FIELD}>{EMPLOYMENT.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field><Field label="Paid by" hint="A change counts from the next delivery on.">{(p) => <select {...p} value={v.payModel} onChange={(e) => setV({ ...v, payModel: e.target.value })} className={FIELD}>{Object.entries(PAY_MODELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>
          {USES[v.payModel as PayModel].map((key) => number(key, LABEL[key]!))}{number("cashLimit", "Most cash to hold", list.cashLimit ? `Empty: ${list.cashLimit}` : "Empty: no limit", true)}{number("maxActive", "Most orders at once", `Empty: ${list.defaultLimit}`, true)}</div>
          {list.zones.length > 0 && <Chips label="Zones" hint="None chosen: everywhere." options={list.zones.map((z) => [z.id, z.name] as const)} value={v.zoneIds} onChange={(zoneIds) => setV({ ...v, zoneIds })} />}</Section>
      </form>
    </Modal>
  );
}
