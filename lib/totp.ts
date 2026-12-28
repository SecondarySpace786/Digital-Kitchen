import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Time-based one-time codes (RFC 6238): SHA-1, 30 second steps, 6 digits. */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

export function base32Encode(bytes: Buffer): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? []).map((chunk) => ALPHABET[parseInt(chunk.padEnd(5, "0"), 2)]).join("");
}

function base32Decode(text: string): Buffer {
  const bits = [...text.toUpperCase()]
    .filter((char) => ALPHABET.includes(char))
    .map((char) => ALPHABET.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export const createTotpSecret = () => base32Encode(randomBytes(20));

export function totpCode(secret: string, atMs = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 1000 / STEP_SECONDS)));
  const hash = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const value = hash.readUInt32BE(hash[hash.length - 1] & 0x0f) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}

/** Accepts the neighbouring steps, allowing for phone clock drift. */
export function verifyTotp(secret: string, code: string, atMs = Date.now()): boolean {
  const given = Buffer.from(code.trim());
  return [-1, 0, 1].some((step) => {
    const expected = Buffer.from(totpCode(secret, atMs + step * STEP_SECONDS * 1000));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

export const totpUri = (secret: string, account: string) =>
  `otpauth://totp/TableOS:${encodeURIComponent(account)}?secret=${secret}&issuer=TableOS`;
