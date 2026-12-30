import type { Translate } from "@/lib/cx/i18n";
import type { BenefitConfig } from "@/lib/loyalty/benefits";

const PLAIN = {
  FREE_DISH: "rwFreeDish", FREE_DRINK: "rwFreeDrink", FREE_DESSERT: "rwFreeDessert", FREE_UPGRADE: "rwFreeUpgrade", FREE_ADDON: "rwFreeAddon", FREE_COMBO: "rwFreeCombo", FREE_DELIVERY: "rwFreeDelivery",
} as const;

/** What a reward or coupon gives, in the customer's language. */
export function benefitWords(t: Translate, type: string, config: BenefitConfig, money: (n: number) => string) {
  if (type === "PERCENT") return t("rwPercentOff", { n: config.percent ?? 0 });
  if (type === "FIXED") return t("rwAmountOff", { n: money(config.amount ?? 0) });
  if (type === "BUY_X_GET_Y") return t("rwBuyGet", { buy: config.buy ?? 1, get: config.get ?? 1 });
  return type in PLAIN ? t(PLAIN[type as keyof typeof PLAIN]) : config.note || t("rwSpecial");
}
