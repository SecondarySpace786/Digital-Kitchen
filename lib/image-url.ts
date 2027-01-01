const UPLOAD = "/image/upload/";

/**
 * Asks Cloudinary for a picture no wider than needed, in the best format the browser reads.
 * Pictures from other hosts, and ones already transformed, keep their address.
 */
export const sizedImage = (url: string, width: number) => transformed(url, `c_limit,w_${width},f_auto,q_auto`);

/** The exact size that link previews ask for, as JPG because some chat apps cannot show newer formats. */
export const sharePicture = (url: string, { width, height }: { width: number; height: number }) =>
  transformed(url, `c_fill,g_auto,w_${width},h_${height},f_jpg,q_auto`);

function transformed(url: string, change: string) {
  const at = url.indexOf(UPLOAD);
  if (at < 0 || !url.startsWith("https://res.cloudinary.com/")) return url;
  const rest = url.slice(at + UPLOAD.length);
  if (!/^v\d+\//.test(rest)) return url;
  return `${url.slice(0, at)}${UPLOAD}${change}/${rest}`;
}
