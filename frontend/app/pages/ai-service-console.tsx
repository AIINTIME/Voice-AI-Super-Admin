"use client";

import { Bot, Hammer } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";

/** Platform Settings > AI Service Console. Placeholder: the console is not built yet, so this page says so and shows no data. */
export default function AiServiceConsolePage() {
  const t = useT();
  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.aiConsole.title", "AI Service Console")}
        subtitle={t("superAdmin.aiConsole.subtitle", "Manage and monitor the AI services behind the platform.")}
        icon={<Bot size={22} strokeWidth={2} />}
      />
      <div className="sa-scroll flex min-h-0 flex-1 items-center justify-center p-2.5 sm:p-6">
        <div role="status" className="flex max-w-[460px] flex-col items-center gap-3 rounded-[22px] bg-white/90 px-8 py-10 text-center shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4E8] text-[#1E9E5A]">
            <Hammer size={26} aria-hidden="true" />
          </span>
          <h2 className="font-display text-[20px] font-bold text-ink">{t("superAdmin.aiConsole.soon", "Not available yet")}</h2>
          <p className="text-[14px] text-ink-muted">{t("superAdmin.aiConsole.soonText", "This page is being planned. Nothing here is live.")}</p>
        </div>
      </div>
    </div>
  );
}
