"use client";

import { useState } from "react";
import { AudioLines, Cpu, Mic } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { PillTabs, tabButtonId, tabPanelId, type PillTab } from "@/app/components/pill-tabs";
import { LlmTokensPage } from "@/app/components/tokens/llm-tokens-page";
import { SpeechTokensPage } from "@/app/components/tokens/speech-tokens-page";

type TokensTab = "llm" | "stt" | "tts";
const TOKENS_TABS_ID = "tokens";

/**
 * Token allocation for a tenant, three tabs, all live: LLMs (tokens per provider), STT and TTS (credits or minutes per provider, in the unit
 * and inside the pool set in Settings). Each tab brings its own header with a real tenant picker and its own Save, because each saves a
 * different thing.
 */
export default function TokensPage() {
  const t = useT();
  const [tab, setTab] = useState<TokensTab>("llm");
  const tabs: PillTab<TokensTab>[] = [
    { key: "llm", label: t("superAdmin.tokens.tabs.llm", "LLMs"), icon: Cpu },
    { key: "stt", label: t("superAdmin.tokens.tabs.stt", "STT"), icon: Mic },
    { key: "tts", label: t("superAdmin.tokens.tabs.tts", "TTS"), icon: AudioLines },
  ];
  const tabsNode = <PillTabs compact tabs={tabs} value={tab} onChange={setTab} label={t("superAdmin.tokens.tabs.label", "Allocation types")} idPrefix={TOKENS_TABS_ID} />;
  const panel = { panelId: tabPanelId(TOKENS_TABS_ID, tab), labelledBy: tabButtonId(TOKENS_TABS_ID, tab) };

  if (tab === "llm") return <LlmTokensPage tabs={tabsNode} {...panel} />;
  // key: each kind starts from its own state, so an edit left open in one never shows in the other.
  return <SpeechTokensPage key={tab} kind={tab} tabs={tabsNode} {...panel} />;
}
