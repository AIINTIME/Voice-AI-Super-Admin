import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import DashboardPage from "@/app/pages/dashboard";
import ManageTenantsPage from "@/app/pages/manage-tenants";
import AgentConfigPage from "@/app/pages/agent-config";
import TokensPage from "@/app/pages/tokens";
import ModulesPage from "@/app/pages/modules";
import SettingsPage from "@/app/pages/settings";
import TelephonyPage from "@/app/pages/telephony";
import TenantTelephonyPage from "@/app/pages/tenant-telephony";
import ProfilePage from "@/app/pages/profile";
import AiServiceConsolePage from "@/app/pages/ai-service-console";
import SupportTicketsPage from "@/app/pages/support-tickets";
import AuditLogsPage from "@/app/pages/audit-logs";
import TenantActivityPage from "@/app/pages/tenant-activity";
import PhoneNumbersPage from "@/app/pages/phone-numbers";
import FounderOverviewPage from "@/app/pages/founder-overview";
import FounderRevenuePage from "@/app/pages/founder-revenue";
import FounderUnitEconomicsPage from "@/app/pages/founder-unit-economics";
import FounderClientPortfolioPage from "@/app/pages/founder-client-portfolio";
import FounderProductStrategyPage from "@/app/pages/founder-product-strategy";
import FounderRisksPage from "@/app/pages/founder-risks";

// Select the page component and title; page implementations stay in app/pages/.
const pageRoutes = {
  dashboard: { component: DashboardPage, title: "Super Admin" },
  "manage-tenants": { component: ManageTenantsPage, title: "Manage Tenants | Super Admin" },
  "agent-config": { component: AgentConfigPage, title: "Studio Controls | Super Admin" },
  tokens: { component: TokensPage, title: "Credits and Usage | Super Admin" },
  modules: { component: ModulesPage, title: "Enable Modules | Super Admin" },
  settings: { component: SettingsPage, title: "AI Service Console | Super Admin" },
  telephony: { component: TelephonyPage, title: "Telephony | Super Admin" },
  "tenant-telephony": { component: TenantTelephonyPage, title: "Tenant Telephony | Super Admin" },
  profile: { component: ProfilePage, title: "Profile | Super Admin" },
  "ai-service-console": { component: AiServiceConsolePage, title: "AI Service Console | Super Admin" },
  "support-tickets": { component: SupportTicketsPage, title: "Support Tickets | Super Admin" },
  "audit-logs": { component: AuditLogsPage, title: "Audit Logs | Super Admin" },
  "tenant-activity": { component: TenantActivityPage, title: "Tenants Activity | Super Admin" },
  "phone-numbers": { component: PhoneNumbersPage, title: "Phone Numbers | Super Admin" },
  "founder-overview": { component: FounderOverviewPage, title: "Founder Overview | Super Admin" },
  "founder-revenue": { component: FounderRevenuePage, title: "Revenue & Usage | Super Admin" },
  "founder-unit-economics": { component: FounderUnitEconomicsPage, title: "Unit Economics & Targets | Super Admin" },
  "founder-client-portfolio": { component: FounderClientPortfolioPage, title: "Client Portfolio | Super Admin" },
  "founder-product-strategy": { component: FounderProductStrategyPage, title: "Product & Strategy | Super Admin" },
  "founder-risks": { component: FounderRisksPage, title: "Risks & Watchlist | Super Admin" },
};

async function getPageRoute(searchParams: PageProps<"/common">["searchParams"]) {
  const page = (await searchParams).view ?? "dashboard";
  if (typeof page !== "string" || !Object.hasOwn(pageRoutes, page)) notFound();
  return pageRoutes[page as keyof typeof pageRoutes];
}

// Keep metadata static so Next can prerender the shared route without blocking on
// runtime searchParams. Individual screens still provide their own visible headings.
export const metadata: Metadata = { title: "Super Admin" };

async function ResolvedPage({ searchParams }: PageProps<"/common">) {
  const { component: Page } = await getPageRoute(searchParams);
  return <Page />;
}

export default function PageRouter(props: PageProps<"/common">) {
  return (
    <Suspense
      fallback={
        <div role="status" className="flex min-h-0 flex-1 items-center justify-center p-6 text-sm text-ink-muted">
          Loading…
        </div>
      }
    >
      <ResolvedPage {...props} />
    </Suspense>
  );
}
