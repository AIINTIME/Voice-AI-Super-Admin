"use client";

import { useState } from "react";
import { AudioLines, Cpu, Mic, Plus, Settings } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PillTabs, tabButtonId, tabPanelId, type PillTab } from "@/app/components/pill-tabs";
import { llmApi } from "@/app/components/settings/llm-providers-api";
import { KIND_COPY, type SettingsKind } from "@/app/components/settings/provider-kinds";
import { ProviderSettingsTab } from "@/app/components/settings/provider-settings-tab";
import { SttSettingsTab } from "@/app/components/settings/stt-settings-tab";
import { TtsSettingsTab } from "@/app/components/settings/tts-settings-tab";

const SETTINGS_TABS_ID = "settings";

/** Every tab this page shows. Telephony is not here: it has its own page (app/pages/telephony.tsx) under Platform Settings. */
type PageTab = SettingsKind;

/**
 * Super Admin > AI Service Console. Platform wide settings: LLMs, STT (speech to text) and TTS (text to speech). They share
 * one screen shape: providers with an API key and models, each model with its own URL. Phone carriers are on the Telephony page.
 *
 * All tabs are live.
 */
export default function SettingsPage() {
  const t = useT();
  const [tab, setTab] = useState<PageTab>("llm");
  /** The Add form of the open tab. The Add button is in the header, so it lives here. */
  const [adding, setAdding] = useState(false);
  const pickTab = (next: PageTab) => {
    setAdding(false);
    setTab(next);
  };
  const tabs: PillTab<PageTab>[] = [
    { key: "llm", label: t("superAdmin.settings.tabs.llms", KIND_COPY.llm.tab), icon: Cpu },
    { key: "stt", label: t("superAdmin.settings.tabs.stt", KIND_COPY.stt.tab), icon: Mic },
    { key: "tts", label: t("superAdmin.settings.tabs.tts", KIND_COPY.tts.tab), icon: AudioLines },
  ];

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("sidebar.nav.aiServiceConsole", "AI Service Console")}
        subtitle={t("superAdmin.settings.subtitle", "Platform settings that apply to every tenant.")}
        icon={<Settings size={22} strokeWidth={2} />}
        rightClassName="max-sm:w-full sm:max-w-full sm:shrink-0"
        actions={
          <BlueButton onClick={() => setAdding(true)} className="h-11 px-5 max-sm:w-full max-sm:justify-center">
            <Plus size={18} aria-hidden="true" />
            {t(`superAdmin.llms.add.${tab}`, KIND_COPY[tab].addLabel)}
          </BlueButton>
        }
      />
      {/* The tabs stay fixed under the title card; only the provider list below them scrolls (the .sa-scroll box). */}
      <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-2.5 pb-3 pt-3 sm:px-4 sm:pb-4 sm:pt-4">
        {/* max-w: on a very wide screen the tabs and the list stay one readable block, centred, and not stretched edge to edge. */}
        <div className="mx-auto w-full max-w-[1760px]">
        <PillTabs compact tabs={tabs} value={tab} onChange={pickTab} label={t("superAdmin.settings.tabs.label", "Settings sections")} idPrefix={SETTINGS_TABS_ID} />
        </div>
      </div>
      <section aria-label={t("sidebar.nav.aiServiceConsole", "AI Service Console")} className="sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-3 pt-1 sm:px-4 sm:pb-4">
        <div role="tabpanel" data-search-target={`console-panel-${tab}`} className="mx-auto w-full max-w-[1760px]" id={tabPanelId(SETTINGS_TABS_ID, tab)} aria-labelledby={tabButtonId(SETTINGS_TABS_ID, tab)}>
          {/* key: each tab starts from its own state, so a form left open in one never shows in another. */}
          {tab === "llm" && <ProviderSettingsTab key="llm" kind="llm" api={llmApi} addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "stt" && <SttSettingsTab key="stt" addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "tts" && <TtsSettingsTab key="tts" addOpen={adding} onAddClose={() => setAdding(false)} />}
        </div>
      </section>
      </div>
    </div>
  );
}
