import "server-only";
import { requireTenantApiSession } from "@/lib/tenant";
import { organizationActor } from "./context";

/** Kept apart from the services, which must also run outside a request. */
export const requireOrganizationActor = async () => organizationActor(await requireTenantApiSession());
