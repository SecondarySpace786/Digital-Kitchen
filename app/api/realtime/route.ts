import { logError } from "@/lib/log";
import { connection, NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { resolveAudience, type Audience } from "@/lib/realtime/audience";
import { subscribeToChanges } from "@/lib/realtime/change-feed";

export const maxDuration = 300;

const PING_MS = 20_000;
/** Ends the stream before the platform kills it; the client reconnects and re-authorizes. */
const LIFETIME_MS = 270_000;

function eventStream(audience: Audience, signal: AbortSignal) {
  const encoder = new TextEncoder();
  let stop = () => {};

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let unsubscribe = () => {};
      const send = (event: string, data = "") => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${data}\n\n`));
      };
      const ping = setInterval(() => send("ping"), PING_MS);
      const lifetime = setTimeout(() => close("bye"), LIFETIME_MS);

      stop = () => {
        closed = true;
        clearInterval(ping);
        clearTimeout(lifetime);
        unsubscribe();
      };
      const close = (reason: string) => {
        if (closed) return;
        send(reason);
        stop();
        controller.close();
      };
      signal.addEventListener("abort", () => stop());

      try {
        const release = await subscribeToChanges({
          onChange: (change) => {
            // Somebody's own access can change in another branch than the one on their screen.
            const mine = audience.affectsAccess(change);
            if (mine) {
              void audience.stillAllowed().then(
                (allowed) => allowed || close("revoked"),
                () => close("revoked")
              );
            }
            if (!mine && !audience.sees(change)) return;
            send("change", change.topic);
          },
          onLost: () => close("lost"),
        });
        if (closed) return release();
        unsubscribe = release;
        send("ready");
      } catch (error) {
        logError("REALTIME_UNAVAILABLE", error);
        close("unavailable");
      }
    },
    cancel() {
      stop();
    },
  });
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const audience = await resolveAudience(request.nextUrl.searchParams, requestCookies(request));
    return new Response(eventStream(audience, request.signal), {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
