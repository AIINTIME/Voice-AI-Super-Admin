"use client";

import { LayoutGrid } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";

/** Super Admin > Founder > Founder Overview. Placeholder: the content is not built yet. */
export default function FounderOverviewPage() {
  const t = useT();
  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.founderOverview.title", "Founder Overview")}
        subtitle={t("founder.founderOverview.subtitle", "A single view of how the business is doing.")}
        icon={<LayoutGrid size={22} strokeWidth={2} />}
      />
      <section className="sa-scroll flex min-h-0 flex-1 items-center justify-center p-2.5 sm:p-6">
        <p className="text-sm text-ink-muted">{t("founder.comingSoon", "This page is not built yet.")}</p>
      </section>
    </div>
  );
}
