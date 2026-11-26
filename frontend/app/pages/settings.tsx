"use client";

import { useState } from "react";
import { Cpu, Settings } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";
import { PillTabs, tabButtonId, tabPanelId, type PillTab } from "@/app/components/pill-tabs";
import { LlmSettingsTab } from "@/app/components/settings/llm-settings-tab";

type SettingsTabKey = "llms";

const SETTINGS_TABS_ID = "settings";

/**
 * Super Admin > Settings. Platform wide settings, one tab each. Today there is one tab, LLMs: the provider API keys and
 * which providers are on. Add a tab by adding it to `tabs` and to the panel below.
 */
export default function SettingsPage() {
  const t = useT();
  const [tab, setTab] = useState<SettingsTabKey>("llms");
  const tabs: PillTab<SettingsTabKey>[] = [{ key: "llms", label: t("superAdmin.settings.tabs.llms", "LLMs"), icon: Cpu }];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.settings.title", "Settings")}
        subtitle={t("superAdmin.settings.subtitle", "Platform settings that apply to every tenant.")}
        icon={<Settings size={22} strokeWidth={2} />}
      />
      {/* pb-4: the cards scroll under this bar, so the gap below the tabs stays when they are scrolled. */}
      <div className="shrink-0 px-4 pb-4 pt-4">
        <PillTabs tabs={tabs} value={tab} onChange={setTab} label={t("superAdmin.settings.tabs.label", "Settings sections")} idPrefix={SETTINGS_TABS_ID} />
      </div>
      <section aria-label={t("superAdmin.settings.title", "Settings")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">
        <div role="tabpanel" id={tabPanelId(SETTINGS_TABS_ID, tab)} aria-labelledby={tabButtonId(SETTINGS_TABS_ID, tab)}>
          {tab === "llms" && <LlmSettingsTab />}
        </div>
      </section>
    </div>
  );
}
