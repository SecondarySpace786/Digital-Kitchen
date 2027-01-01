import type { Instrumentation } from "next";

/** One line of JSON for each failed request, so that a log search can find it. Addresses go in without their parameters. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const failure = error as Error & { digest?: string };
  console.error(JSON.stringify({
    event: "request_failed",
    at: new Date().toISOString(),
    method: request.method,
    path: request.path.split("?")[0],
    route: context.routePath,
    kind: context.routeType,
    error: failure?.name,
    message: failure?.message?.split("\n").at(-1)?.slice(0, 300),
    digest: failure?.digest,
  }));
};
