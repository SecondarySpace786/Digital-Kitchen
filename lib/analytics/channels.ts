export const CHANNELS = { DINE_IN: "Dine-in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" } as const;
export type Channel = keyof typeof CHANNELS;

/** Where an order was entered. */
export const SOURCES = { POS: "Point of sale", QR: "Table QR code", DELIVERY: "Delivery page or phone order", STAFF: "Staff, without the till" } as const;
export type Source = keyof typeof SOURCES;
