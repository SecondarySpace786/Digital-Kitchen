"use client";

import React, { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { askHub } from "@/lib/local-hub/browser";
import { DEVICE_ROLES, DEVICE_TYPES, ROLE_OF_TYPE, type DeviceRole, type DeviceType, type HubDevice } from "@/lib/local-hub/model";
import { useHubData } from "../hooks";
import { TYPE_NAMES } from "../PairThisDevice";
import type { Network } from "./data";
import { Card, Empty, Field, SELECT, when, words } from "./parts";

type Row = Omit<HubDevice, "stationIds" | "address" | "type" | "role" | "status"> & { type: DeviceType; role: DeviceRole; status: HubDevice["status"]; stationIds?: string[] };
const badge = (d: Row): ["success" | "warning" | "danger" | "neutral", string] => d.status === "PENDING" ? ["warning", "Waits for approval"] : d.status === "REVOKED" ? ["danger", "Access removed"] : d.online ? ["success", "Connected"] : ["neutral", "Not connected"];

export function DevicesTab({ network, onActivity }: { network: Network; onActivity: (deviceId: string) => void }) {
  const { toast } = useToast();
  const { overview, hubDevices, live, act, acting, change, reload, hub } = network;
  const [editing, setEditing] = useState<Row | null>(null);
  const rows: Row[] = hubDevices ?? (overview.devices as Row[]);
  const update = async (device: Row, action: "approve" | "revoke" | "disconnect", done: string) => { if (await act(`${action}:${device.id}`, "device.update", { deviceId: device.id, action }, done)) await reload(); };
  const revoke = (device: Row) => {
    if (!window.confirm(`Take away access for ${device.name}? It has to be paired again.`)) return;
    if (live) void update(device, "revoke", "Access removed");
    else void change({ action: "revoke_device", deviceId: device.id }, "Access ends as soon as the Hub hears from the cloud");
  };
  const test = async (device: Row) => {
    const now = (await askHub("devices", {}).catch(() => [])).find((d) => d.id === device.id);
    toast(now?.online ? { variant: "success", title: `${device.name} answers`, description: `Last heard from ${when(now.lastSeenAt)}` } : { variant: "error", title: `${device.name} does not answer`, description: "Open TableOS on it and use Test Local Connection there." });
  };
  return (
    <Card title="Connected devices" note={live ? "Live from the Local Hub" : "As last reported by the Local Hub. Connect this device to the Hub to change more."}>
      {!rows.length ? <Empty>No devices are paired yet.</Empty> : (
        <ul className="divide-y divide-zinc-100">
          {rows.map((device) => {
            const [tone, label] = badge(device);
            return (
              <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex flex-wrap items-center gap-2"><strong className="text-sm text-zinc-900">{device.name}</strong><Badge variant={tone}>{label}</Badge>{device.id === hub.deviceId && <Badge variant="info">This device</Badge>}</p>
                  <p className="text-zinc-500">{TYPE_NAMES[device.type]} · {words(device.role)}{device.userName && ` · ${device.userName}`} · last activity {when(device.lastSeenAt)} · version {device.appVersion ?? "unknown"}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {live && device.status === "PENDING" && <Button size="sm" variant="secondary" isLoading={acting === `approve:${device.id}`} onClick={() => void update(device, "approve", `${device.name} is approved`)}>Approve</Button>}
                  {live && device.status !== "REVOKED" && <Button size="sm" variant="outline" onClick={() => setEditing(device)}>Edit</Button>}
                  {live && device.status === "TRUSTED" && <Button size="sm" variant="outline" onClick={() => void test(device)}>Test</Button>}
                  {live && device.online && device.id !== hub.deviceId && <Button size="sm" variant="outline" onClick={() => void update(device, "disconnect", "Disconnected. It may connect again by itself.")}>Disconnect</Button>}
                  {live && <Button size="sm" variant="outline" onClick={() => onActivity(device.id)}>Activity</Button>}
                  {device.status !== "REVOKED" && <Button size="sm" variant="outline" className="text-rose-700 dark:text-rose-400" onClick={() => revoke(device)}>Remove access</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <EditDevice device={editing} network={network} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function EditDevice({ device, network, onClose }: { device: Row; network: Network; onClose: () => void }) {
  const [form, setForm] = useState({ name: device.name, type: device.type, role: device.role, userId: device.userId, stationIds: device.stationIds ?? [] });
  const save = async () => { if (await network.act("save", "device.update", { deviceId: device.id, action: "save", ...form }, "Saved")) { await network.reload(); onClose(); } };
  return (
    <Modal open onClose={onClose} title={device.name} footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button isLoading={network.acting === "save"} disabled={form.name.trim().length < 2} onClick={() => void save()}>Save</Button></>}>
      <div className="grid gap-3 text-xs"><Input label="Name" maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><DeviceFields value={form} onChange={(next) => setForm({ ...form, ...next })} /></div>
    </Modal>
  );
}

export interface DeviceChoice { type: DeviceType; role: DeviceRole; userId: string | null; stationIds: string[] }

/** Kind, role, person and kitchen stations, for a new device and for one that is there already. */
export function DeviceFields({ value, onChange }: { value: DeviceChoice; onChange: (next: Partial<DeviceChoice>) => void }) {
  const { value: data } = useHubData("setup", {});
  const staff = data?.setup?.staff ?? [];
  const stations = data?.stations ?? [];
  return (
    <>
      <Field label="What it is used for"><select className={SELECT} value={value.type} onChange={(e) => { const type = e.target.value as DeviceType; onChange({ type, role: ROLE_OF_TYPE[type] }); }}>{DEVICE_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}</select></Field>
      <Field label="Role"><select className={SELECT} value={value.role} onChange={(e) => onChange({ role: e.target.value as DeviceRole })}>{DEVICE_ROLES.map((r) => <option key={r} value={r}>{words(r)}</option>)}</select></Field>
      <Field label="Who uses it"><select className={SELECT} value={value.userId ?? ""} onChange={(e) => onChange({ userId: e.target.value || null })}><option value="">Nobody in particular (shared screen)</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.name} ({words(p.role)})</option>)}</select></Field>
      {value.type === "KITCHEN" && stations.length > 0 && (
        <fieldset className="grid gap-1.5"><legend className="mb-1 font-semibold text-zinc-700">Stations (none means all)</legend>
          {stations.map((s) => <label key={s.id} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-amber-600" checked={value.stationIds.includes(s.id)} onChange={(e) => onChange({ stationIds: e.target.checked ? [...value.stationIds, s.id] : value.stationIds.filter((id) => id !== s.id) })} />{s.name}</label>)}
        </fieldset>
      )}
    </>
  );
}
