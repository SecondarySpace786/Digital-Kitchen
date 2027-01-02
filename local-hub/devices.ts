import { createHash, createHmac, createPublicKey, randomInt, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";
import { resolveEffectivePermissions } from "@/lib/rbac";
import type { PassClaims } from "@/lib/local-hub/cloud-protocol";
import { ROLE_OF_TYPE, type DeviceRole, type DeviceType, type HubDevice, type Person } from "@/lib/local-hub/model";
import { challenge, type pairSchema, type RequestData } from "@/lib/local-hub/protocol";
import { accessOf } from "@/lib/local-hub/rules";
import type { Caller, Engine } from "./engine";
import { Problem } from "./problem";
import type { Store } from "./store";
import type { z } from "zod";

type Stored = Omit<HubDevice, "online" | "address"> & { publicKey: JsonWebKey; revokedBy?: string };
interface Invitation { type: DeviceType; role: DeviceRole; userId: string | null; stationIds: string[]; by: string }

const CODE_MINUTES = 5;
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const isSupervisor = (person: Person | null) => person?.role === "OWNER" || person?.role === "MANAGER";

/** Limits guesses, per address and altogether. */
export class Attempts {
  private seen = new Map<string, { count: number; until: number }>();
  constructor(private limit: number, private windowMs: number) {}
  assert(key: string, now = Date.now()) {
    const entry = this.seen.get(key);
    if (entry && entry.until > now && entry.count >= this.limit) throw new Problem("TOO_MANY", `Too many attempts. Try again in ${Math.ceil((entry.until - now) / 60_000)} minutes.`);
  }
  failed(key: string, now = Date.now()) {
    const entry = this.seen.get(key);
    this.seen.set(key, entry && entry.until > now ? { ...entry, count: entry.count + 1 } : { count: 1, until: now + this.windowMs });
    if (this.seen.size > 5000) for (const [k, v] of this.seen) if (v.until <= now) this.seen.delete(k);
  }
}

/** Which devices may take part, and as whom. Being on the same Wi-Fi proves nothing. */
export class Devices {
  private perAddress = new Attempts(8, 10 * 60_000);
  private altogether = new Attempts(60, 10 * 60_000);

  constructor(private store: Store, private engine: Engine, private identity: () => { hubId: string; passKey: string }, private connected: () => Map<string, string>) {}

  private stored(id: string) { return this.store.find<Stored>("devices", id); }
  private show = ({ publicKey, revokedBy, ...device }: Stored): HubDevice => { void publicKey; void revokedBy; const address = this.connected().get(device.id); return { ...device, online: address !== undefined, address: address ?? null }; };
  list() { return this.store.list<Stored>("devices").map(this.show).sort((a, b) => a.registeredAt.localeCompare(b.registeredAt)); }
  get(id: string) { const device = this.stored(id); return device ? this.show(device) : null; }
  private save(device: Stored) { this.store.put("devices", device); return this.show(device); }

  /** Who the cloud says is signed in on that browser. Rights always come from the Hub's own copy of the staff list. */
  person(pass: string | null | undefined): Person | null {
    const [body, signature] = (pass ?? "").split(".");
    if (!body || !signature) return null;
    const { hubId, passKey } = this.identity();
    const right = createHmac("sha256", passKey).update(body).digest();
    const given = Buffer.from(signature, "base64url");
    if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
    try {
      const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PassClaims;
      return claims.hub === hubId && claims.until > Date.now() ? this.staff(claims.user) : null;
    } catch {
      return null;
    }
  }
  private staff = (id: string | null) => this.engine.setup?.staff.find((p) => p.id === id) ?? null;

  caller(device: HubDevice, pass: string | null | undefined): Caller & { supervisor: boolean } {
    const signedIn = this.person(pass);
    const person = signedIn ?? this.staff(device.userId);
    return { device, person, access: accessOf(device, person, resolveEffectivePermissions(device.role)), supervisor: isSupervisor(signedIn) };
  }

  createCode(invitation: Omit<Invitation, "by">, by: string) {
    const code = Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    const expiresAt = Date.now() + CODE_MINUTES * 60_000;
    this.store.tx(() => {
      // The newest code is the only one, so an old one on a screen is worth nothing.
      this.store.run("DELETE FROM codes WHERE used_at IS NULL");
      this.store.run("INSERT INTO codes VALUES (?, ?, NULL, ?)", hash(code), expiresAt, JSON.stringify({ ...invitation, by }));
      this.store.log("PAIRING", `${by} made a pairing code for a ${invitation.type.toLowerCase()} device`);
    });
    return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: new Date(expiresAt).toISOString() };
  }

  pair(input: z.output<typeof pairSchema>, address: string): HubDevice {
    const id = hash(`${input.publicKey.x}.${input.publicKey.y}`).slice(0, 32);
    const known = this.stored(id);
    if (known && known.status !== "REVOKED") return this.show(known);
    const person = this.person(input.pass);
    const code = input.code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!code && !person) throw new Problem("CODE_NEEDED", "Enter the pairing code, or sign in on this device first.");
    this.perAddress.assert(address);
    this.altogether.assert("all");

    return this.store.tx(() => {
      let invitation: Invitation | null = null;
      if (code) {
        const row = this.store.get<{ data: string }>("UPDATE codes SET used_at = ?1 WHERE hash = ?2 AND used_at IS NULL AND expires_at > ?1 RETURNING data", Date.now(), hash(code));
        if (!row) { this.perAddress.failed(address); this.altogether.failed("all"); throw new Problem("WRONG_CODE", "This code is wrong, was already used or has expired. Ask for a new one."); }
        invitation = JSON.parse(row.data) as Invitation;
      }
      const trusted = invitation !== null || isSupervisor(person);
      const type = invitation?.type ?? input.type;
      const device: Stored = {
        id, name: input.name, type, role: invitation?.role ?? (person ? (DEVICE_ROLES_OF_STAFF[person.role] ?? ROLE_OF_TYPE[type]) : ROLE_OF_TYPE[type]), userId: invitation?.userId ?? null, userName: this.staff(invitation?.userId ?? null)?.name ?? null,
        stationIds: invitation?.stationIds ?? [], status: trusted ? "TRUSTED" : "PENDING", appVersion: input.appVersion ?? null, registeredAt: new Date().toISOString(), lastSeenAt: null, publicKey: { kty: "EC", crv: "P-256", x: input.publicKey.x, y: input.publicKey.y },
      };
      this.store.log("PAIRING", trusted ? `${device.name} was paired${invitation ? ` with a code from ${invitation.by}` : ` by ${person!.name}`}` : `${device.name} (${person!.name}) asks to be connected`, id);
      return this.save(device);
    });
  }

  /** The device proves that it still holds the key it was paired with. */
  authenticate(deviceId: string, nonce: string, signature: string, appVersion: string | null | undefined): HubDevice {
    const device = this.stored(deviceId);
    const genuine = device && verify("sha256", challenge(this.identity().hubId, nonce), { key: createPublicKey({ key: device.publicKey, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
    if (!genuine) throw new Problem("UNKNOWN_DEVICE", "This Hub does not know this device. Pair it again.");
    if (device.status === "REVOKED") throw new Problem("REVOKED", "Access for this device was taken away. Ask a manager to pair it again.");
    return this.save({ ...device, appVersion: appVersion ?? device.appVersion, lastSeenAt: new Date().toISOString() });
  }
  seen(deviceId: string) { const device = this.stored(deviceId); if (device) this.save({ ...device, lastSeenAt: new Date().toISOString() }); }

  update({ deviceId, action, ...change }: RequestData<"device.update">, by: string): HubDevice {
    const device = this.stored(deviceId);
    if (!device) throw new Problem("NOT_FOUND", "This device is no longer there.");
    if (action === "disconnect") return this.show(device);
    return this.store.tx(() => {
      const userId = change.userId === undefined ? device.userId : change.userId;
      const next: Stored = {
        ...device, name: change.name ?? device.name, type: change.type ?? device.type, role: change.role ?? device.role, userId, userName: this.staff(userId)?.name ?? null, stationIds: change.stationIds ?? device.stationIds,
        status: action === "revoke" ? "REVOKED" : action === "approve" && device.status === "PENDING" ? "TRUSTED" : device.status, ...(action === "revoke" ? { revokedBy: by } : {}),
      };
      this.store.log("DEVICE", `${by} ${action === "revoke" ? "took away access for" : action === "approve" ? "approved" : "changed"} ${next.name}`, deviceId);
      return this.save(next);
    });
  }
  /** Taken away online, by somebody who may not be in the restaurant. */
  revokeFromCloud(ids: string[]) { return ids.filter((id) => { const device = this.stored(id); return device && device.status !== "REVOKED" && this.update({ deviceId: id, action: "revoke" }, "Online"); }); }
}

const DEVICE_ROLES_OF_STAFF: Partial<Record<Person["role"], DeviceRole>> = { OWNER: "OWNER", MANAGER: "MANAGER", CASHIER: "CASHIER", WAITER: "WAITER", KITCHEN: "KITCHEN", CLEANING: "CLEANING" };
