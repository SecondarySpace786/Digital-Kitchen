import { workerSource } from "@/lib/offline/worker-source";

/** The version is in the text, so browsers notice every release. */
export const GET = () =>
  new Response(workerSource(process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache, max-age=0, must-revalidate", "Service-Worker-Allowed": "/" },
  });
