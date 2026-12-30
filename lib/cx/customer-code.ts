/** A short, readable form of a customer's permanent id. */
export const customerCode = (id: string) => `CUS-${id.slice(-6).toUpperCase()}`;

/** The end of a customer id when the text looks like a customer code, otherwise null. */
export function readCustomerCode(text: string): string | null {
  const match = text.trim().match(/^CUS[-\s]?([A-Z0-9]{3,})$/i);
  return match ? match[1].toLowerCase() : null;
}
