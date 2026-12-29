import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { readFavourites, saveFavourites } from "@/services/navigation.service";

const schema = z.object({ favourites: z.array(z.string().max(200)).max(20) });

export async function GET() {
  await connection();
  try {
    return NextResponse.json({ favourites: await readFavourites(await requireTenantApiSession()) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireTenantApiSession();
    const { favourites } = schema.parse(await request.json());
    return NextResponse.json({ favourites: await saveFavourites(session, favourites) });
  } catch (error) {
    return handleApiError(error);
  }
}
