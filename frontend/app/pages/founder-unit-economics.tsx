"use client";

import { Wallet } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";

/** Super Admin > Founder > Unit Economics & Targets. Placeholder: the content is not built yet. */
export default function FounderUnitEconomicsPage() {
  const t = useT();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("founder.unitEconomics.title", "Unit Economics & Targets")}
        subtitle={t("founder.unitEconomics.subtitle", "Unit economics against targets.")}
        icon={<Wallet size={22} strokeWidth={2} />}
      />
      <section className="flex min-h-0 flex-1 items-center justify-center p-6">
        <p className="text-sm text-ink-muted">{t("founder.comingSoon", "This page is not built yet.")}</p>
      </section>
    </div>
  );
}
