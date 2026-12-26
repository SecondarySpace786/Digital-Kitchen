import { Sparkles } from "lucide-react";
import { MotionSettingsPanel } from "./MotionSettingsPanel";

export function MotionSettingsCard() {
  return (
    <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h2 className="flex items-center gap-2 border-b border-zinc-100 pb-4 text-base font-bold text-zinc-900">
        <Sparkles className="h-4.5 w-4.5 text-amber-600" />
        Appearance &amp; Motion
      </h2>
      <MotionSettingsPanel />
    </section>
  );
}
