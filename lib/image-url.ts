const UPLOAD = "/image/upload/";

/**
 * Asks Cloudinary for a picture no wider than needed, in the best format the browser reads.
 * Pictures from other hosts, and ones already transformed, keep their address.
 */
export function sizedImage(url: string, width: number) {
  const at = url.indexOf(UPLOAD);
  if (at < 0 || !url.startsWith("https://res.cloudinary.com/")) return url;
  const rest = url.slice(at + UPLOAD.length);
  if (!/^v\d+\//.test(rest)) return url;
  return `${url.slice(0, at)}${UPLOAD}c_limit,w_${width},f_auto,q_auto/${rest}`;
}
