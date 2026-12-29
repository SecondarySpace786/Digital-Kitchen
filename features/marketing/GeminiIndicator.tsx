import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/Badge";
import type { GeminiState, MarketingStatus } from "@/lib/marketing/studio";

export const stateVariant = (state: GeminiState): BadgeProps["variant"] =>
  state === "Connected" ? "success" : state === "Configured" ? "info" : state === "Not Configured" || state === "Rate Limited" ? "warning" : "danger";

export function GeminiIndicator({ status }: { status: MarketingStatus }) {
  const { image, text, simulated, imagesEnabled } = status;
  const shown = imagesEnabled ? [image, text] : [text];
  const worst = shown.find((c) => c.state !== "Connected") ?? text;
  const split = imagesEnabled && image.state !== text.state;
  return (
    <Link href="/dashboard/marketing/settings" className="flex flex-wrap items-center gap-1.5" title="Open Gemini settings">
      <Badge variant={stateVariant(worst.state)}>
        <Sparkles className="h-3 w-3" />
        Google Gemini{split ? "" : ` · ${worst.state}`}
      </Badge>
      {split && (
        <>
          <Badge variant={stateVariant(image.state)}>Images: {image.state}</Badge>
          <Badge variant={stateVariant(text.state)}>Captions: {text.state}</Badge>
        </>
      )}
      {simulated && <Badge variant="warning">Simulated demo</Badge>}
    </Link>
  );
}
