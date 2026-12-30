import { requestCookies } from "@/lib/guest-cookie";
import { route } from "@/lib/route";
import { adoptGuestHistory } from "@/services/cx/identity.service";
import { handleIdentity, updatePreference } from "@/services/cx/public-identity.service";
import { guestContextId, recognize } from "@/services/cx/recognition.service";
import { resolveGuest } from "@/services/guest.service";

type Params = { slug: string; token: string };

export const POST = route<Params>(async (request, { slug, token }) => {
  const { restaurant, session, access, guestKey, ownSessionIds } = await resolveGuest(slug, token, requestCookies(request));
  return handleIdentity(request, restaurant, async (customerId) => {
    if (!customerId || !guestKey) return;
    await adoptGuestHistory(restaurant.id, customerId, guestKey, ownSessionIds);
    if (access !== "MEMBER" || !session) return;
    await recognize(restaurant.id, { contextType: "GUEST", contextId: guestContextId(session.id, guestKey), sessionId: session.id, channel: "QR_TABLE" }, { customerId });
  });
});

export const PUT = route<Params>(async (request, { slug, token }) => {
  const { restaurant } = await resolveGuest(slug, token, requestCookies(request));
  await updatePreference(request, restaurant.id);
});
