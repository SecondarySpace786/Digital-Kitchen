import { logError } from "@/lib/log";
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
import { InstallCard } from "@/features/sync/InstallCard";
import { RestaurantSeoSettingsPanel } from "@/features/settings/RestaurantSeoSettingsPanel";
import { AiSettingsPanel } from "@/features/settings/AiSettingsPanel";
import { AssistantSettingsPanel } from "@/features/settings/AssistantSettingsPanel";
import { DataBackupPanel } from "@/features/settings/DataBackupPanel";
import { MotionSettingsCard } from "@/components/motion/MotionSettingsCard";
import { SystemExtensionsPanel } from "@/features/settings/SystemExtensionsPanel";
import { DemoTestingPanel } from "@/features/settings/DemoTestingPanel";
import { TableSessionSettings } from "@/features/settings/TableSessionSettings";
import { DeliverySettingsPanel } from "@/features/settings/DeliverySettingsPanel";
import { CustomerExperienceSettingsPanel } from "@/features/settings/CustomerExperienceSettingsPanel";
import { ComplaintRecoverySettingsPanel } from "@/features/settings/ComplaintRecoverySettingsPanel";
import { AccountSecurity } from "@/features/security/AccountSecurity";
import { FinanceScreen } from "@/features/finance/FinanceScreen";
import { InventoryScreen } from "@/features/inventory/InventoryScreen";
import { GeminiSettingsPanel } from "@/features/marketing/GeminiSettingsPanel";
import { UsagePanel } from "@/features/marketing/UsagePanel";
import { LocalNetworkPanel } from "@/features/local-network/settings/LocalNetworkPanel";
import { PosSettingsPanel } from "@/features/pos/PosSettingsPanel";
import { IntegrationStatusCard } from "@/features/settings/IntegrationStatusCard";
import { SettingsWorkspace, type SettingsPanel } from "@/features/settings/SettingsWorkspace";
import { LoyaltySettingsPanel } from "@/features/settings/LoyaltySettingsPanel";
import { WorkforceSettings } from "@/features/settings/WorkforceSettings";
import { can, canVisit, isOwner } from "@/lib/access";
import { deliveryReady } from "@/services/delivery/ready";
import { loyaltyReady } from "@/services/loyalty/ready";
import { isEmailConfigured } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { PERMISSION_DEFINITIONS } from "@/lib/rbac";
import { isWhatsAppConfigured } from "@/lib/whatsapp";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function SettingsContent() {
  const session = await requirePageAccess("/dashboard/settings");

  let settings: Awaited<ReturnType<typeof getRestaurantSettings>> | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      settings = await getRestaurantSettings(session.restaurantId);
    } catch (error) {
      logError("SETTINGS_PAGE_FALLBACK", error);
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
        <SystemExtensionsPanel restaurantId={session.restaurantId ?? "none"} />
      </div>
    );
  }

  const revision = new Date(settings.updatedAt).toISOString();
  const owner = isOwner(session.role);
  const granted = PERMISSION_DEFINITIONS.map((p) => p.key).filter((key) => can(session, key));
  const screen = { section: "settings", permissions: granted, currency: settings.currency, params: {} };
  const venue = owner
    ? await prisma.restaurant.findUnique({ where: { id: session.restaurantId! }, select: { pinDevicesOnly: true } })
    : null;

  const panels: SettingsPanel[] = [
    {
      id: "restaurant",
      sections: ["general", "payments"],
      content: (
        <LiveFormBoundary revision={revision}>
          <RestaurantSettingsForm initialSettings={settings} />
        </LiveFormBoundary>
      ),
    },
    {
      id: "operations",
      sections: ["orders", "payments", "notifications"],
      content: (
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
      ),
    },
    {
      id: "plan",
      sections: ["general", "security"],
      content: (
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
      ),
    },
    { id: "appearance", sections: ["general"], content: <div className="space-y-6"><AppearanceSettingsPanel /><MotionSettingsCard /><InstallCard /></div> },
    { id: "seo", sections: ["seo"], content: <RestaurantSeoSettingsPanel mayRename={session.role === "OWNER"} /> },
    { id: "tables", sections: ["orders"], content: <TableSessionSettings /> },
    ...(can(session, "delivery.approve") ? [{ id: "delivery", sections: ["delivery"], content: (await deliveryReady()) ? <DeliverySettingsPanel /> : <WorkspaceNoticeBanner title="One database step left" description="Delivery settings need new tables. Run pnpm db:deploy, then reload this page." /> }] : []),
    { id: "experience", sections: ["experience"], content: <div className="space-y-6"><CustomerExperienceSettingsPanel /><ComplaintRecoverySettingsPanel /></div> },
    ...(canVisit(session, "/dashboard/loyalty") && can(session, "loyalty.manage") ? [{ id: "loyalty", sections: ["loyalty"], content: (await loyaltyReady()) ? <LoyaltySettingsPanel mayEdit /> : <WorkspaceNoticeBanner title="One database step left" description="Loyalty needs new tables. Run pnpm db:deploy, then reload this page." /> }] : []),
    { id: "pos", sections: ["pos"], content: <PosSettingsPanel /> },
    { id: "local-network", sections: ["local-network"], content: <LocalNetworkPanel /> },
    { id: "inventory", sections: ["inventory"], content: <InventoryScreen {...screen} /> },
    { id: "finance", sections: ["finance"], content: <FinanceScreen {...screen} /> },
    { id: "workforce", sections: ["workforce"], content: <WorkforceSettings pinDevicesOnly={venue?.pinDevicesOnly ?? null} /> },
    {
      id: "ai",
      sections: ["marketing"],
      content: <div className="space-y-6"><AiSettingsPanel initialAiAssistantEnabled={settings.aiAssistantEnabled} initialAiMenuEnabled={settings.aiMenuEnabled} /><AssistantSettingsPanel viewer={session} /></div>,
    },
    { id: "gemini", sections: ["marketing"], view: "gemini", content: <GeminiSettingsPanel /> },
    { id: "ai-usage", sections: ["marketing"], view: "usage", content: <UsagePanel /> },
    {
      id: "integrations",
      sections: ["notifications"],
      content: <IntegrationStatusCard status={{ email: isEmailConfigured(), whatsapp: isWhatsAppConfigured(), gemini: Boolean(process.env.GEMINI_API_KEY?.trim()) }} />,
    },
    { id: "extensions", sections: ["notifications"], content: <SystemExtensionsPanel restaurantId={session.restaurantId ?? "none"} /> },
    { id: "account", sections: ["security"], content: <AccountSecurity /> },
    { id: "backup", sections: ["backup"], content: <DataBackupPanel /> },
    ...(session.role === "OWNER" ? [{ id: "demo", sections: ["demo"], content: <DemoTestingPanel /> }] : []),
  ];

  return (
    <div className="space-y-5">
      <LiveRefreshBar topics={TOPICS.settings} label="Refresh Settings" />
      <SettingsWorkspace panels={panels} />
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
