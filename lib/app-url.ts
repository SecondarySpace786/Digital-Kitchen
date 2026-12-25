const LOCAL_HOST = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;

/**
 * Public base URL for links inside emails. Production never yields a localhost
 * link: it falls back to Vercel's production domain, or null to omit the link.
 */
export function getPublicAppUrl(): string | null {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  const isProduction = process.env.NODE_ENV === "production";

  if (configured && !(isProduction && LOCAL_HOST.test(configured))) {
    return configured;
  }

  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercelHost ? `https://${vercelHost}` : null;
}
