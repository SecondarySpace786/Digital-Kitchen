import { requestCookies } from "@/lib/guest-cookie";
import { route } from "@/lib/route";
import { getGuestLoyaltyStatus } from "@/services/guest.service";

export const GET = route<{ slug: string; token: string }>((request, { slug, token }) =>
  getGuestLoyaltyStatus(slug, token, requestCookies(request)),
);
