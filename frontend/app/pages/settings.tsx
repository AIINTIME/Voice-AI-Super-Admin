"use client";

import { useState } from "react";
import { AudioLines, Cpu, Mic, Phone, Plus, Settings } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { TopBar } from "@/app/components/layout/top-bar";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PillTabs, tabButtonId, tabPanelId, type PillTab } from "@/app/components/pill-tabs";
import { llmApi } from "@/app/components/settings/llm-providers-api";
import { KIND_COPY, type SettingsKind } from "@/app/components/settings/provider-kinds";
import { ProviderSettingsTab } from "@/app/components/settings/provider-settings-tab";
import { SttSettingsTab } from "@/app/components/settings/stt-settings-tab";
import { TtsSettingsTab } from "@/app/components/settings/tts-settings-tab";
import { TelephonySettingsTab } from "@/app/components/settings/telephony-settings-tab";

const SETTINGS_TABS_ID = "settings";

/** Every tab this page shows. "telephony" is not a SettingsKind: it has no Add form (the 4 carriers are seeded, not
 *  created ad hoc) and no versions/models, so it does not share the LLM/STT/TTS screens. */
type PageTab = SettingsKind | "telephony";

/**
 * Super Admin > Settings. Platform wide settings: LLMs, STT (speech to text), TTS (text to speech) and Telephony (phone
 * carriers). LLM/STT/TTS share one screen shape: providers with an API key and models, each model with its own URL.
 * Telephony is simpler — one row per carrier (Twilio, Vobiz, AVOXI, Telnyx), each with its own fields, no catalog.
 *
 * All tabs are live.
 */
export default function SettingsPage() {
  const t = useT();
  const [tab, setTab] = useState<PageTab>("llm");
  /** The Add form of the open tab. The Add button is in the header, so it lives here. Telephony has none. */
  const [adding, setAdding] = useState(false);
  const pickTab = (next: PageTab) => {
    setAdding(false);
    setTab(next);
  };
  const tabs: PillTab<PageTab>[] = [
    { key: "llm", label: t("superAdmin.settings.tabs.llms", KIND_COPY.llm.tab), icon: Cpu },
    { key: "stt", label: t("superAdmin.settings.tabs.stt", KIND_COPY.stt.tab), icon: Mic },
    { key: "tts", label: t("superAdmin.settings.tabs.tts", KIND_COPY.tts.tab), icon: AudioLines },
    { key: "telephony", label: t("superAdmin.settings.tabs.telephony", "Telephony"), icon: Phone },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("sidebar.nav.aiServiceConsole", "AI Service Console")}
        subtitle={t("superAdmin.settings.subtitle", "Platform settings that apply to every tenant.")}
        icon={<Settings size={22} strokeWidth={2} />}
        actions={
          tab === "telephony" ? undefined : (
            <BlueButton onClick={() => setAdding(true)} className="h-11 px-5">
              <Plus size={18} aria-hidden="true" />
              {t(`superAdmin.llms.add.${tab}`, KIND_COPY[tab].addLabel)}
            </BlueButton>
          )
        }
      />
      {/* pb-4: the cards scroll under this bar, so the gap below the tabs stays when they are scrolled. */}
      <div className="shrink-0 px-4 pb-4 pt-4">
        <PillTabs tabs={tabs} value={tab} onChange={pickTab} label={t("superAdmin.settings.tabs.label", "Settings sections")} idPrefix={SETTINGS_TABS_ID} />
      </div>
      <section aria-label={t("sidebar.nav.aiServiceConsole", "AI Service Console")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">
        <div role="tabpanel" id={tabPanelId(SETTINGS_TABS_ID, tab)} aria-labelledby={tabButtonId(SETTINGS_TABS_ID, tab)}>
          {/* key: each tab starts from its own state, so a form left open in one never shows in another. */}
          {tab === "llm" && <ProviderSettingsTab key="llm" kind="llm" api={llmApi} addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "stt" && <SttSettingsTab key="stt" addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "tts" && <TtsSettingsTab key="tts" addOpen={adding} onAddClose={() => setAdding(false)} />}
          {tab === "telephony" && <TelephonySettingsTab key="telephony" />}
        </div>
      </section>
    </div>
  );
}
