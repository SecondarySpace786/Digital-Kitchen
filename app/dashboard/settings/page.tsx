import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { createEmptyRestaurantSettings } from "@/lib/dashboard-fallback";
import { requirePageAccess } from "@/lib/tenant";
import { LiveFormBoundary } from "@/components/realtime/LiveFormBoundary";
import { LiveRefreshBar } from "@/components/realtime/LiveRefreshBar";
import { TOPICS } from "@/lib/realtime/topics";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { RestaurantSettingsForm } from "@/features/settings/RestaurantSettingsForm";
import { OperationsSettingsPanels } from "@/features/settings/OperationsSettingsPanels";
import { SecurityAndPlanPanel } from "@/features/settings/SecurityAndPlanPanel";
import { AppearanceSettingsPanel } from "@/features/settings/AppearanceSettingsPanel";
import { AiSettingsPanel } from "@/features/settings/AiSettingsPanel";
import { DataBackupPanel } from "@/features/settings/DataBackupPanel";
import { MotionSettingsCard } from "@/components/motion/MotionSettingsCard";
import { SystemExtensionsPanel } from "@/features/settings/SystemExtensionsPanel";
import { DemoTestingPanel } from "@/features/settings/DemoTestingPanel";
import { TableSessionSettings } from "@/features/settings/TableSessionSettings";
import { AccountSecurity } from "@/features/security/AccountSecurity";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function SettingsContent() {
  const session = await requirePageAccess("/dashboard/settings");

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
        <MotionSettingsCard />
        <AiSettingsPanel
          initialAiAssistantEnabled={true}
          initialAiMenuEnabled={true}
        />
        <DataBackupPanel />
        <SystemExtensionsPanel />
      </div>
    );
  }

  const revision = new Date(settings.updatedAt).toISOString();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <LiveRefreshBar topics={TOPICS.settings} label="Refresh Settings" />
      <LiveFormBoundary revision={revision}>
        <RestaurantSettingsForm initialSettings={settings} />
      </LiveFormBoundary>
      <LiveFormBoundary revision={revision}>
        <OperationsSettingsPanels
          initial={{
            taxLabel: settings.taxLabel,
            taxRegistrationNumber: settings.taxRegistrationNumber,
            receiptFooterNote: settings.receiptFooterNote,
            showWifiOnBill: settings.showWifiOnBill,
            reservationSlotMinutes: settings.reservationSlotMinutes,
            onlineBookingEnabled: settings.onlineBookingEnabled,
            waitlistEnabled: settings.waitlistEnabled,
            maxBookingPartySize: settings.maxBookingPartySize,
            whatsappAlertPhone: settings.whatsappAlertPhone,
            alertNewOrder: settings.alertNewOrder,
            alertWaiterCall: settings.alertWaiterCall,
            alertNewBooking: settings.alertNewBooking,
            soundAlertsEnabled: settings.soundAlertsEnabled,
            acceptedPaymentMethods: settings.acceptedPaymentMethods,
            bankAccountTitle: settings.bankAccountTitle,
            bankIban: settings.bankIban,
            easypaisaNumber: settings.easypaisaNumber,
            jazzcashNumber: settings.jazzcashNumber,
            publicReviewsEnabled: settings.publicReviewsEnabled,
            reviewsPerPage: settings.reviewsPerPage,
          }}
        />
      </LiveFormBoundary>
      <SecurityAndPlanPanel
        plan={{
          tier: settings.subscriptionTier,
          status: settings.subscriptionStatus,
          tablesCount: settings._count?.tables ?? 0,
          staffCount: settings._count?.users ?? 0,
          menuItemsCount: settings._count?.menuItems ?? 0,
          ordersCount: settings._count?.orders ?? 0,
        }}
      />
      <TableSessionSettings />
      <section id="security" className="space-y-3">
        <h2 className="text-base font-bold text-zinc-900">Security &amp; Devices</h2>
        <AccountSecurity />
      </section>
      <AppearanceSettingsPanel />
      <MotionSettingsCard />
      <AiSettingsPanel
        initialAiAssistantEnabled={settings.aiAssistantEnabled}
        initialAiMenuEnabled={settings.aiMenuEnabled}
      />
      <DataBackupPanel />
      <SystemExtensionsPanel />
      {session.role === "OWNER" && <DemoTestingPanel />}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="panels" />}
    >
      <SettingsContent />
    </Suspense>
  );
}
