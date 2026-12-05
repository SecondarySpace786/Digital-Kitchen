import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { createEmptyRestaurantSettings } from "@/lib/dashboard-fallback";
import { requireTenantPageSession } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { RestaurantSettingsForm } from "@/features/settings/RestaurantSettingsForm";
import { AppearanceSettingsPanel } from "@/features/settings/AppearanceSettingsPanel";
import { AiSettingsPanel } from "@/features/settings/AiSettingsPanel";
import { DataBackupPanel } from "@/features/settings/DataBackupPanel";

async function SettingsContent() {
  const session = await requireTenantPageSession(["OWNER", "MANAGER"]);

  let settings: Awaited<ReturnType<typeof getRestaurantSettings>> | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      settings = await getRestaurantSettings(session.restaurantId);
    } catch (error) {
      console.warn("[SETTINGS_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!settings) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Read-Only Preview"
            description="PostgreSQL workspace data is unavailable right now. Start PostgreSQL with an active restaurant record to save settings changes."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <RestaurantSettingsForm initialSettings={createEmptyRestaurantSettings()} />
        <AppearanceSettingsPanel />
        <AiSettingsPanel
          initialAiAssistantEnabled={true}
          initialAiMenuEnabled={true}
        />
        <DataBackupPanel />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <RestaurantSettingsForm initialSettings={settings} />
      <AppearanceSettingsPanel />
      <AiSettingsPanel
        initialAiAssistantEnabled={settings.aiAssistantEnabled}
        initialAiMenuEnabled={settings.aiMenuEnabled}
      />
      <DataBackupPanel />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="h-24 animate-pulse rounded-2xl bg-white border border-zinc-200" />
          <div className="h-72 animate-pulse rounded-2xl bg-white border border-zinc-200" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
