/** The three kinds of provider on the Settings page. They share one set of screens; only the words differ. */
export type SettingsKind = "llm" | "stt" | "tts";

export interface KindCopy {
  /** The tab name. */
  tab: string;
  /** The button that opens the Add form, and its title. */
  addLabel: string;
  /** Names the provider list for screen readers. */
  listLabel: string;
  /** Shown when the list is empty. */
  empty: string;
  /** Real model ids, as examples under "Model code". */
  examples: { code: string; provider: string }[];
}

export const KIND_COPY: Record<SettingsKind, KindCopy> = {
  llm: {
    tab: "LLMs",
    addLabel: "Add LLM Provider",
    listLabel: "LLM providers",
    empty: "No LLM providers are set up yet.",
    examples: [
      { code: "gpt-4o", provider: "OpenAI" },
      { code: "claude-sonnet-5", provider: "Anthropic" },
      { code: "gemini-2.5-flash", provider: "Google" },
      { code: "openai/gpt-oss-120b", provider: "Groq" },
    ],
  },
  stt: {
    tab: "STT",
    addLabel: "Add STT",
    listLabel: "Speech to text providers",
    empty: "No speech to text providers are set up yet.",
    examples: [
      { code: "whisper-1", provider: "OpenAI" },
      { code: "nova-3", provider: "Deepgram" },
      { code: "scribe_v1", provider: "ElevenLabs" },
      { code: "saaras:v3", provider: "Sarvam" },
    ],
  },
  tts: {
    tab: "TTS",
    addLabel: "Add TTS",
    listLabel: "Text to speech providers",
    empty: "No text to speech providers are set up yet.",
    examples: [
      { code: "tts-1", provider: "OpenAI" },
      { code: "eleven_multilingual_v2", provider: "ElevenLabs" },
    ],
  },
};
