import "server-only";
import type { Prisma } from "@prisma/client";
import { matchCustomer, normalizeEmail, normalizePhone } from "@/lib/cx/recognition";
import { findKnownCustomers } from "./recognition.service";

/**
 * Files an order under a customer from the contact details given with it.
 * Nobody has proved these details are theirs, so an existing record is never
 * edited, and details shared by several customers are left for staff to decide.
 */
export async function linkCustomer(tx: Prisma.TransactionClient, restaurantId: string, contact: { name?: string | null; phone?: string | null; email?: string | null }) {
  const { candidates } = matchCustomer(contact, await findKnownCustomers(restaurantId, contact, tx));
  if (candidates.length > 1) return null;
  if (candidates.length === 1) {
    await tx.customer.update({ where: { id: candidates[0] }, data: { totalVisits: { increment: 1 } } });
    return candidates[0];
  }
  const phone = normalizePhone(contact.phone) || null;
  const email = normalizeEmail(contact.email) || null;
  if (!phone && !email) return null;
  return (await tx.customer.create({ data: { restaurantId, name: contact.name || null, phone, email, totalVisits: 1 } })).id;
}
