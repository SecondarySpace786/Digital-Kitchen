import { isPrivateName, PRIVATE_NAMES, PRIVATE_NETWORKS } from "@/lib/local-hub/address";
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from "node:crypto";
import { isIPv4 } from "node:net";

/**
 * A small certificate authority for one Hub. Devices trust it once, and its rules let it vouch for
 * addresses inside a private network only, so it is useless for impersonating any website.
 */
export interface Identity { cert: string; key: string }

const AUTHORITY_DAYS = 3650;
/** Apple refuses longer server certificates, also from an authority the person installed. */
const SERVER_DAYS = 397;
const RENEW_BEFORE_DAYS = 30;
const DAY_MS = 86_400_000;

const length = (size: number) => {
  if (size < 128) return Buffer.from([size]);
  const bytes = Buffer.from(size.toString(16).padStart(size > 0xffff ? 6 : size > 0xff ? 4 : 2, "0"), "hex");
  return Buffer.concat([Buffer.from([0x80 | bytes.length]), bytes]);
};
const tlv = (tag: number, ...parts: Buffer[]) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), length(body.length), body]); };
const sequence = (...parts: Buffer[]) => tlv(0x30, ...parts);
const integer = (value: Buffer) => tlv(0x02, value[0] & 0x80 ? Buffer.concat([Buffer.from([0]), value]) : value);
const octets = (value: Buffer) => tlv(0x04, value);
const yes = Buffer.from([0x01, 0x01, 0xff]);
const oid = (dotted: string) => {
  const [first, second, ...rest] = dotted.split(".").map(Number);
  const bytes = [first * 40 + second];
  for (const part of rest) {
    const chunk = [part & 0x7f];
    for (let left = part >> 7; left; left >>= 7) chunk.unshift((left & 0x7f) | 0x80);
    bytes.push(...chunk);
  }
  return tlv(0x06, Buffer.from(bytes));
};
const time = (at: Date) => {
  const text = at.toISOString().replace(/[-:T]|\.\d+/g, "");
  return at.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(text.slice(2))) : tlv(0x18, Buffer.from(text));
};
const name = (common: string) => sequence(tlv(0x31, sequence(oid("2.5.4.3"), tlv(0x0c, Buffer.from(common)))));
const extension = (id: string, value: Buffer, critical = false) => sequence(oid(id), ...(critical ? [yes] : []), octets(value));
const ipBytes = (address: string) => Buffer.from(address.split(".").map(Number));
const ECDSA_SHA256 = sequence(oid("1.2.840.10045.4.3.2"));

const keyId = (key: KeyObject) => createHash("sha1").update(key.export({ type: "spki", format: "der" }).subarray(-65)).digest();

function issue(input: { subject: string; issuer: string; key: KeyObject; signer: KeyObject; days: number; extensions: Buffer[] }) {
  const now = Date.now();
  const serial = randomBytes(16);
  serial[0] &= 0x7f;
  const body = sequence(
    tlv(0xa0, integer(Buffer.from([2]))), integer(serial[0] ? serial : Buffer.concat([Buffer.from([1]), serial])), ECDSA_SHA256, name(input.issuer),
    // A clock that runs behind must not reject a certificate made a moment ago.
    sequence(time(new Date(now - DAY_MS)), time(new Date(now + input.days * DAY_MS))),
    name(input.subject), input.key.export({ type: "spki", format: "der" }), tlv(0xa3, sequence(...input.extensions)),
  );
  const der = sequence(body, ECDSA_SHA256, tlv(0x03, Buffer.from([0]), sign("sha256", body, input.signer)));
  return `-----BEGIN CERTIFICATE-----\n${der.toString("base64").match(/.{1,64}/g)!.join("\n")}\n-----END CERTIFICATE-----\n`;
}

const newKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pem = (key: KeyObject) => key.export({ type: "pkcs8", format: "pem" }).toString();

export function createAuthority(label: string): Identity {
  const { publicKey, privateKey } = newKey();
  const allowed = [...PRIVATE_NAMES.map((n) => sequence(tlv(0x82, Buffer.from(n)))), ...PRIVATE_NETWORKS.map(([net, mask]) => sequence(tlv(0x87, ipBytes(net), ipBytes(mask))))];
  const cert = issue({
    subject: label, issuer: label, key: publicKey, signer: privateKey, days: AUTHORITY_DAYS,
    extensions: [
      extension("2.5.29.19", sequence(yes, integer(Buffer.from([0]))), true),
      extension("2.5.29.15", Buffer.from([0x03, 0x02, 0x01, 0x06]), true),
      extension("2.5.29.37", sequence(oid("1.3.6.1.5.5.7.3.1"))),
      extension("2.5.29.30", sequence(tlv(0xa0, ...allowed)), true),
      extension("2.5.29.14", octets(keyId(publicKey))),
    ],
  });
  return { cert, key: pem(privateKey) };
}

export function createServerCertificate(authority: Identity, hosts: string[]): Identity {
  const signer = createPrivateKey(authority.key);
  const { publicKey, privateKey } = newKey();
  const names = hosts.filter(isPrivateName).map((host) => (isIPv4(host) ? tlv(0x87, ipBytes(host)) : tlv(0x82, Buffer.from(host))));
  const issuer = new X509Certificate(authority.cert).subject.replace(/^CN=/, "");
  const cert = issue({
    subject: "TableOS Local Hub", issuer, key: publicKey, signer, days: SERVER_DAYS,
    extensions: [
      extension("2.5.29.19", sequence(), true),
      extension("2.5.29.15", Buffer.from([0x03, 0x02, 0x07, 0x80]), true),
      extension("2.5.29.37", sequence(oid("1.3.6.1.5.5.7.3.1"))),
      extension("2.5.29.17", sequence(...names)),
      extension("2.5.29.35", sequence(tlv(0x80, keyId(createPublicKey(signer))))),
    ],
  });
  return { cert, key: pem(privateKey) };
}

/** True when the certificate no longer fits: it ends soon, or the computer got another address. */
export function needsRenewal({ cert }: Identity, hosts: string[], now = Date.now()) {
  const current = new X509Certificate(cert);
  const covers = (host: string) => (isIPv4(host) ? current.checkIP(host) : current.checkHost(host));
  return Date.parse(current.validTo) - now < RENEW_BEFORE_DAYS * DAY_MS || hosts.filter(isPrivateName).some((host) => !covers(host));
}

export const fingerprint = (cert: string) => new X509Certificate(cert).fingerprint256;
