import "server-only";
import QRCode from "qrcode";

/** Drawn here, so the address of a table is never sent to another service. */
export const qrImage = (link: string) => QRCode.toDataURL(link, { width: 320, margin: 2, color: { dark: "#0f172a", light: "#ffffff" } });
