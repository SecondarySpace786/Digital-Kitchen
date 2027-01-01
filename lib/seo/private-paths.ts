/**
 * Everything that must never appear in search results, as Next.js path patterns.
 * Each answer carries a "noindex" header, which also covers files and redirects that have no HTML.
 */
export const PRIVATE_PATHS = [
  "/api/:path*",
  "/dashboard/:path*",
  "/admin/:path*",
  "/kds/:path*",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/account/:path*",
  "/activate/:path*",
  "/unsubscribe/:path*",
  "/r/:path*",
  "/delivery/track/:path*",
  "/rider/:path*",
  "/staff/:path*",
  "/pos/:path*",
  "/offline/:path*",
];

const NOINDEX = { key: "X-Robots-Tag", value: "noindex, nofollow" };

/** On test deployments nothing at all may be listed. */
export const noindexHeaders = (isPublic: boolean) =>
  (isPublic ? PRIVATE_PATHS : ["/:path*"]).map((source) => ({ source, headers: [NOINDEX] }));
