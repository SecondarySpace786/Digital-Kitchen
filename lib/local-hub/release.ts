/** A program is offered only over an encrypted connection. Anything else counts as "not published". */
export const downloadUrl = (value: string | undefined) => {
  const url = value?.trim();
  return url && URL.canParse(url) && new URL(url).protocol === "https:" ? url : null;
};

/** The Local Hub that belongs to this version of TableOS. The download is offered only once its address is set. */
export const HUB_RELEASE = { version: "1.1.0", url: downloadUrl(process.env.NEXT_PUBLIC_LOCAL_HUB_DOWNLOAD_URL) };

const parts = (version: string) => version.split(".").map((n) => Number.parseInt(n, 10) || 0);
export const isOlder = (version: string, than: string) => {
  const [a, b] = [parts(version), parts(than)];
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
};
