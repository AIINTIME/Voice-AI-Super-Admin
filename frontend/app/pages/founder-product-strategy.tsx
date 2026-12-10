"use client";

import { ChartPie } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";

/** Super Admin > Founder > Product & Strategy. Placeholder: the content is not built yet. */
export default function FounderProductStrategyPage() {
  const t = useT();
  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.productStrategy.title", "Product & Strategy")}
        subtitle={t("founder.productStrategy.subtitle", "Product direction and strategy.")}
        icon={<ChartPie size={22} strokeWidth={2} />}
      />
      <section className="sa-scroll flex min-h-0 flex-1 items-center justify-center p-2.5 sm:p-6">
        <p className="text-sm text-ink-muted">{t("founder.comingSoon", "This page is not built yet.")}</p>
      </section>
    </div>
  );
}
