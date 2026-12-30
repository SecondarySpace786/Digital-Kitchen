import { requestCookies } from "@/lib/guest-cookie";
import { route } from "@/lib/route";
import { cancelGuestServiceRequest } from "@/services/guest.service";

export const DELETE = route<{ slug: string; token: string; id: string }>((request, { slug, token, id }) =>
  cancelGuestServiceRequest(slug, token, id, requestCookies(request)),
);
