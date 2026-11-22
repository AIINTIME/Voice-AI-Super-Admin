/**
 * Super Admin > Agent Studio: the mock data of that page. Import as "@/super-admin/mockup-data/agent-studio".
 * The sample admins are shared and live in ./admins.ts.
 *
 * Frontend design only. Nothing here is read from or written to a server. The limits are placeholders. When the backend
 * exists, replace these exports with API calls; the types live in super-admin/agent-studio/types.ts.
 */
import type { AgentStudioPermissions, ModelOption } from "@/super-admin/components/agent-studio/types";

/** Hard ceilings of the platform. The Super Admin can set an admin anywhere between min and max. [TO CONFIRM] against the real upload limits. */
export const PLATFORM_LIMITS = {
  fileMb: { min: 1, max: 100, presets: [5, 10, 25, 50, 100] },
  files: { min: 1, max: 500, presets: [25, 50, 100, 250, 500] },
};

/** The language models the Voice & Models tab offers today (the same four providers the app serves). The backend catalog also lists Claude Haiku 4.5, Claude Opus 5, Groq GPT-OSS 120B and 20B, and OpenRouter. [TO CONFIRM] whether to add them here. */
export const LLM_MODELS: ModelOption[] = [
  {
    id: "openai-gpt-4o",
    name: "GPT-4o",
    vendor: "OpenAI",
    summary: "Flagship multimodal model. Strongest reasoning, highest cost and latency.",
  },
  {
    id: "openai-gpt-4o-mini",
    name: "GPT-4o mini",
    vendor: "OpenAI",
    summary: "Cost-efficient. A common default for high-volume calling.",
  },
  {
    id: "gemini-2.5-flash",
    name: "Gemini 2.5 Flash",
    vendor: "Google",
    summary: "Low-latency Gemini tier. Tracks Google's current Flash model.",
  },
  {
    id: "claude-sonnet-5",
    name: "Claude Sonnet 5",
    vendor: "Anthropic",
    summary: "Strong instruction-following. Reliable inside a scripted flow.",
  },
];

/**
 * The speech to text models in the agent builder's STT tab: the entries of the backend catalog
 * (backend/app/providers/stt/registry.py). The one-line summaries come from the notes in the app where it has them; for the
 * rest they only restate what the catalog says. [TO CONFIRM] wording with the voice team.
 */
export const STT_MODELS: ModelOption[] = [
  { id: "sarvam-saaras-v3", name: "Saaras v3", vendor: "Sarvam", summary: "Real-time speech to text for 22 Indian languages, with transcription, translation and code-mixing modes." },
  { id: "openai-gpt-4o-transcribe", name: "GPT-4o Transcribe", vendor: "OpenAI", summary: "High-accuracy transcription with strong punctuation. Higher latency than the mini tier." },
  { id: "openai-mini-transcribe", name: "Mini Transcribe", vendor: "OpenAI", summary: "Faster and cheaper. Less accurate on heavy accents and code-mixed speech." },
  { id: "openai-gpt-transcribe", name: "GPT Transcribe", vendor: "OpenAI", summary: "OpenAI's newest transcription model, and its recommended first choice." },
  { id: "openai-whisper-1", name: "Whisper", vendor: "OpenAI", summary: "OpenAI's Whisper model (whisper-1)." },
  { id: "google-stt", name: "Speech-to-Text", vendor: "Google", summary: "Broad language coverage with automatic language detection." },
  { id: "inworld-stt-1", name: "STT 1", vendor: "Inworld", summary: "Streaming speech to text tuned for conversational turn-taking." },
  { id: "deepgram-nova-3", name: "Nova-3", vendor: "Deepgram", summary: "Streaming speech to text (Nova-3)." },
  { id: "cartesia-ink-whisper", name: "Ink-Whisper", vendor: "Cartesia", summary: "Streaming speech to text (Ink-Whisper)." },
  { id: "cartesia-ink-2", name: "Ink-2", vendor: "Cartesia", summary: "Streaming speech to text (Ink-2)." },
  { id: "elevenlabs-scribe", name: "Scribe", vendor: "ElevenLabs", summary: "Streaming speech to text (Scribe)." },
  { id: "smallest-pulse", name: "Pulse", vendor: "Smallest AI", summary: "Streaming speech to text (Pulse)." },
  { id: "soniox-realtime", name: "Realtime STT", vendor: "Soniox", summary: "Streaming speech to text." },
];

/**
 * The text to speech models in the agent builder's TTS tab: the entries of the backend catalog
 * (backend/app/providers/tts/registry.py). Same sourcing as STT_MODELS. [TO CONFIRM] wording with the voice team.
 */
export const TTS_MODELS: ModelOption[] = [
  { id: "openai-tts", name: "TTS", vendor: "OpenAI", summary: "Natural-sounding voices with consistent pacing." },
  { id: "openai-tts-hd", name: "TTS HD", vendor: "OpenAI", summary: "The higher-quality tier of OpenAI TTS (tts-1-hd)." },
  { id: "openai-gpt-4o-mini-tts", name: "GPT-4o mini TTS", vendor: "OpenAI", summary: "OpenAI's newest TTS model. More natural and steerable, and takes style instructions in plain language." },
  { id: "elevenlabs", name: "Flash v2.5", vendor: "ElevenLabs", summary: "Shown as ElevenLabs in the agent builder. Rich voices with fine control over delivery. Higher cost per character." },
  { id: "elevenlabs-v3", name: "v3 Conversational", vendor: "ElevenLabs", summary: "Expressive realtime model (about 165 ms median, per ElevenLabs). Understands audio tags such as [sighs]." },
  { id: "elevenlabs-v4", name: "v4 Turbo", vendor: "ElevenLabs", summary: "Newest realtime model (about 100 ms median, per ElevenLabs). 90+ languages, including Hindi, Bangla, Tamil and Odia." },
  { id: "cartesia-sonic", name: "Sonic", vendor: "Cartesia", summary: "Streaming text to speech (Sonic)." },
  { id: "inworld-tts-1", name: "TTS 1.5 Max", vendor: "Inworld", summary: "Streaming text to speech (TTS 1.5 Max)." },
  { id: "inworld-tts-2", name: "TTS 2", vendor: "Inworld", summary: "Inworld's newest model. Understands delivery descriptions and expression tags." },
  { id: "google-tts", name: "Text-to-Speech", vendor: "Google", summary: "Google text to speech." },
  { id: "deepgram-aura", name: "Aura", vendor: "Deepgram", summary: "Streaming text to speech (Aura)." },
  { id: "sarvam-bulbul", name: "Bulbul v3", vendor: "Sarvam", summary: "Streaming text to speech (Bulbul v3)." },
  { id: "sarvam-bulbul-v4", name: "Bulbul v4 Flash", vendor: "Sarvam", summary: "Sarvam's newest model. No emotion tags: the style comes from the voice you pick." },
  { id: "fish-audio-s2", name: "S2.1 Pro", vendor: "Fish Audio", summary: "Expressive voices that follow free-form cues such as [sighing]. Billed per byte of text." },
  { id: "soniox-tts", name: "TTS", vendor: "Soniox", summary: "Streaming text to speech." },
];

/** Every model an admin can be given, across LLM, STT and TTS. */
export const ALL_MODELS: ModelOption[] = [...LLM_MODELS, ...STT_MODELS, ...TTS_MODELS];

/** What a new admin gets until the Super Admin changes it. */
export const PLATFORM_DEFAULTS: AgentStudioPermissions = {
  models: Object.fromEntries(ALL_MODELS.map((m) => [m.id, true])),
  tools: true,
  regressionTests: true,
  knowledgeBase: true,
  kbMaxFileMb: 25,
  kbMaxFiles: 100,
};

function withOverrides(
  overrides: Partial<Omit<AgentStudioPermissions, "models">> & { disabledModels?: string[] }
): AgentStudioPermissions {
  const { disabledModels = [], ...rest } = overrides;
  return {
    ...PLATFORM_DEFAULTS,
    ...rest,
    models: Object.fromEntries(ALL_MODELS.map((m) => [m.id, !disabledModels.includes(m.id)])),
  };
}

/** Each admin's saved Agent Studio permissions, keyed by admin id (ids are in ./admins.ts). */
export const SAMPLE_PERMISSIONS: Record<string, AgentStudioPermissions> = {
  "adm-1": withOverrides({}),
  "adm-2": withOverrides({ disabledModels: ["openai-gpt-4o", "smallest-pulse", "fish-audio-s2"], kbMaxFileMb: 10 }),
  "adm-3": withOverrides({ regressionTests: false, kbMaxFiles: 50 }),
  "adm-4": withOverrides({ tools: false, regressionTests: false, disabledModels: ["gemini-2.5-flash", "openai-gpt-4o-mini", "soniox-realtime", "soniox-tts"], kbMaxFileMb: 50 }),
  "adm-5": withOverrides({ knowledgeBase: false }),
};
