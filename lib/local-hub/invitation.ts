import { z } from "zod";
import { addressesSchema } from "./cloud-protocol";

const schema = z.object({ hubId: z.uuid(), restaurantId: z.string().min(1).max(64), name: z.string().max(60), addresses: addressesSchema.refine((list) => list.length > 0), port: z.number().int().min(1).max(65535), code: z.string().max(12) });
export type Invitation = z.infer<typeof schema>;

const toText = (value: string) => btoa(String.fromCharCode(...new TextEncoder().encode(value))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const fromText = (value: string) => new TextDecoder().decode(Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)));

/** What a pairing QR code holds: where the Hub is, and a code that works once for a few minutes. It sits behind the #, so no server ever sees it. */
export const invitationLink = (origin: string, invitation: Invitation) => `${origin}/offline/local#pair=${toText(JSON.stringify(invitation))}`;
export function readInvitation(hash: string): Invitation | null {
  const packed = /^#pair=([\w-]+)$/.exec(hash)?.[1];
  try { return packed ? schema.parse(JSON.parse(fromText(packed))) : null; } catch { return null; }
}
