import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import DashboardPage from "@/app/pages/dashboard";
import ManageTenantsPage from "@/app/pages/manage-tenants";
import AgentConfigPage from "@/app/pages/agent-config";
import TokensPage from "@/app/pages/tokens";
import ModulesPage from "@/app/pages/modules";

// Select the page component and title; page implementations stay in app/pages/.
const pageRoutes = {
  dashboard: { component: DashboardPage, title: "Super Admin" },
  "manage-tenants": { component: ManageTenantsPage, title: "Manage Tenants | Super Admin" },
  "agent-config": { component: AgentConfigPage, title: "Agent Config | Super Admin" },
  tokens: { component: TokensPage, title: "Tokens | Super Admin" },
  modules: { component: ModulesPage, title: "Enable Modules | Super Admin" },
};

async function getPageRoute(searchParams: PageProps<"/common">["searchParams"]) {
  const page = (await searchParams).view ?? "dashboard";
  if (typeof page !== "string" || !Object.hasOwn(pageRoutes, page)) notFound();
  return pageRoutes[page as keyof typeof pageRoutes];
}

export async function generateMetadata({ searchParams }: PageProps<"/common">): Promise<Metadata> {
  return { title: (await getPageRoute(searchParams)).title };
}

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
