import { z } from "zod";
import { requestCookies } from "@/lib/guest-cookie";
import { route } from "@/lib/route";
import { addressInput, listAddresses, removeAddress, saveAddress } from "@/services/delivery/checkout.service";

type Params = { slug: string };

export const GET = route<Params>((request, { slug }) => listAddresses(slug, requestCookies(request)));
export const POST = route<Params>(async (request, { slug }) => saveAddress(slug, addressInput.parse(await request.json()), requestCookies(request)));
export const DELETE = route<Params>((request, { slug }) => removeAddress(slug, z.string().min(1).max(64).parse(request.nextUrl.searchParams.get("id")), requestCookies(request)));
