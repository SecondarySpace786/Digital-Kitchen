/** The Local Hub that belongs to this version of TableOS. The download is offered only once its address is set. */
export const HUB_RELEASE = { version: "1.0.0", url: process.env.NEXT_PUBLIC_LOCAL_HUB_DOWNLOAD_URL?.trim() || null };

const parts = (version: string) => version.split(".").map((n) => Number.parseInt(n, 10) || 0);
export const isOlder = (version: string, than: string) => {
  const [a, b] = [parts(version), parts(than)];
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
};
