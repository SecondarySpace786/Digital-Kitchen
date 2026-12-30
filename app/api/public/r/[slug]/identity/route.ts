import { route } from "@/lib/route";
import { currentIdentity, handleIdentity, publicRestaurant, updatePreference } from "@/services/cx/public-identity.service";

type Params = { slug: string };

/** Optional sign-in for the booking and delivery pages. Ordering never requires it. */
export const GET = route<Params>(async (request, { slug }) => currentIdentity((await publicRestaurant(slug)).id, request));
export const POST = route<Params>(async (request, { slug }) => handleIdentity(request, await publicRestaurant(slug)));
export const PUT = route<Params>(async (request, { slug }) => updatePreference(request, (await publicRestaurant(slug)).id));
