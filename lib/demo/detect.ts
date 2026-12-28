import { DEMO_EMAIL_DOMAIN } from "./config";

/** Demo workspaces always hold accounts on the demo domain. */
export const containsDemoData = (data: unknown) => JSON.stringify(data).includes(DEMO_EMAIL_DOMAIN);
