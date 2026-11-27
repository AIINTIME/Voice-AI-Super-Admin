"use client";

import { useMemo, useState } from "react";
import { AudioLines, Cpu, Mic, Plus, Settings } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PillTabs, tabButtonId, tabPanelId, type PillTab } from "@/app/components/pill-tabs";
import { llmApi } from "@/app/components/settings/llm-providers-api";
import { KIND_COPY, type SettingsKind } from "@/app/components/settings/provider-kinds";
import { ProviderSettingsTab } from "@/app/components/settings/provider-settings-tab";
import { createSampleApi } from "@/app/components/settings/speech-sample-api";

const SETTINGS_TABS_ID = "settings";

/**
 * Super Admin > Settings. Platform wide settings, one tab each: LLMs, STT (speech to text) and TTS (text to speech). All three
 * work the same way: providers with an API key and models, each model with its own URL.
 *
 * LLMs are live. STT and TTS show sample data in memory until their backend exists.
 */
export default function SettingsPage() {
  const t = useT();
  const [tab, setTab] = useState<SettingsKind>("llm");
  /** The Add form of the open tab. The Add button is in the header, so it lives here. */
  const [adding, setAdding] = useState(false);
  const pickTab = (next: SettingsKind) => {
    setAdding(false);
    setTab(next);
  };
  const tabs: PillTab<SettingsKind>[] = [
    { key: "llm", label: t("superAdmin.settings.tabs.llms", KIND_COPY.llm.tab), icon: Cpu },
    { key: "stt", label: t("superAdmin.settings.tabs.stt", KIND_COPY.stt.tab), icon: Mic },
    { key: "tts", label: t("superAdmin.settings.tabs.tts", KIND_COPY.tts.tab), icon: AudioLines },
  ];
  // One sample server for each of the two speech tabs, made once, so switching tabs keeps what was done in the session.
  const sampleApis = useMemo(() => ({ stt: createSampleApi("stt"), tts: createSampleApi("tts") }), []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.settings.title", "Settings")}
        subtitle={t("superAdmin.settings.subtitle", "Platform settings that apply to every tenant.")}
        icon={<Settings size={22} strokeWidth={2} />}
        actions={
          <BlueButton onClick={() => setAdding(true)} className="h-11 px-5">
            <Plus size={18} aria-hidden="true" />
            {t(`superAdmin.llms.add.${tab}`, KIND_COPY[tab].addLabel)}
          </BlueButton>
        }
      />
      {/* pb-4: the cards scroll under this bar, so the gap below the tabs stays when they are scrolled. */}
      <div className="shrink-0 px-4 pb-4 pt-4">
        <PillTabs tabs={tabs} value={tab} onChange={pickTab} label={t("superAdmin.settings.tabs.label", "Settings sections")} idPrefix={SETTINGS_TABS_ID} />
      </div>
      <section aria-label={t("superAdmin.settings.title", "Settings")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">
        <div role="tabpanel" id={tabPanelId(SETTINGS_TABS_ID, tab)} aria-labelledby={tabButtonId(SETTINGS_TABS_ID, tab)}>
          {/* key: each tab starts from its own state, so a form left open in one never shows in another. */}
          {tab === "llm" && <ProviderSettingsTab key="llm" kind="llm" api={llmApi} addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "stt" && <ProviderSettingsTab key="stt" kind="stt" api={sampleApis.stt} sample addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "tts" && <ProviderSettingsTab key="tts" kind="tts" api={sampleApis.tts} sample addOpen={adding} onAddClose={() => setAdding(false)} />}
        </div>
      </section>
    </div>
  );
}
