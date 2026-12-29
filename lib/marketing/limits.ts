import { AppError } from "@/lib/errors";

export interface LimitState {
  isImage: boolean;
  imagesToday: number;
  captionsToday: number;
  spentThisMonthUsd: number;
  nextCostUsd: number;
  dailyImageLimit: number;
  dailyTextLimit: number;
  monthlySpendLimitUsd: number;
}

/** The app's own caps, set by the restaurant. Google's quotas are separate. */
export function checkLimits(state: LimitState) {
  const refuse = (message: string) => {
    throw new AppError(`${message} Change it on the AI Usage page.`, 429, "APP_LIMIT_REACHED");
  };
  if (state.isImage && state.imagesToday >= state.dailyImageLimit) refuse("Your daily image limit is reached.");
  if (!state.isImage && state.captionsToday >= state.dailyTextLimit) refuse("Your daily caption limit is reached.");
  if (state.nextCostUsd > 0 && state.spentThisMonthUsd + state.nextCostUsd > state.monthlySpendLimitUsd) {
    refuse("Your monthly spending limit is reached.");
  }
}
