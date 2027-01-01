/** Load tests write and delete freely, so they only ever run against this computer. */
export function localUrl(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname)) throw new Error(`${name} must point to this computer.`);
  return value;
}

/** Made-up accounts that exist only in the load-test database. */
export const PASSWORD = "load-test-only-1";
export const ROLES = ["OWNER", "MANAGER", "WAITER", "WAITER", "WAITER", "KITCHEN", "KITCHEN", "CASHIER", "CASHIER", "RIDER"];
export const RESTAURANTS = 10;
export const TABLES = 20;
export const emailOf = (restaurant, person) => `u${person}.r${restaurant}@example.invalid`;
export const slugOf = (restaurant) => `load-${restaurant}`;
export const tokenOf = (restaurant, table) => `load-token-${restaurant}-${table}`;
