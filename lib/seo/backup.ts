import { asRecord } from "@/lib/cx/complaint-settings";

type Saved = Record<string, unknown>;

/** The sharing picture is kept inside the settings, where the backup does not look for pictures by itself. */
export const sharePictureIn = (alertThresholds: unknown) => asRecord(asRecord(alertThresholds).seo).socialImageUrl;

export function replaceSharePicture(alertThresholds: unknown, resolve: (url: string) => string | null) {
  const url = sharePictureIn(alertThresholds);
  if (typeof url !== "string" || !url) return alertThresholds;
  const saved = asRecord(alertThresholds);
  return { ...saved, seo: { ...asRecord(saved.seo), socialImageUrl: resolve(url) ?? "" } };
}

/**
 * What a restore may do to the saved settings. Earlier web addresses always stay those of the restaurant
 * that is restored into, or its printed QR codes would stop working. Backups made before there were
 * search settings leave the present ones alone.
 */
export function restoreSettings(backup: unknown, present: unknown): Saved | null {
  const restored = { ...asRecord(backup) };
  delete restored.formerSlugs;
  const { formerSlugs, seo } = asRecord(present);
  const merged = { ...(seo ? { seo } : {}), ...restored, ...(formerSlugs ? { formerSlugs } : {}) };
  return Object.keys(merged).length ? merged : null;
}
