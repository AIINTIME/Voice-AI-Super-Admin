import type { TokenAllocations } from "@/app/components/tokens/types";

// Frontend sample data for the STT and TTS tabs of the Tokens page. Not live balances, usage or billing data.
// [TO CONFIRM] with product: the server has no per tenant STT or TTS allocation yet.

export type SpeechKind = "stt" | "tts";

/** How a speech provider is counted. It follows the balance unit the Super Admin saved for the provider in Settings > STT or TTS. */
export type SpeechUnit = "minutes" | "credits";

export interface SpeechProvider {
  name: string;
  /** Minutes or credits: the balance unit of the provider in Settings. */
  unit: SpeechUnit;
  /** The version or model names shown under the provider name. Same shape the LLM rows use. */
  models: { name: string }[];
}

/** What one unit looks like in the allocation field: where it tops out, what one arrow click moves, and where a new tenant starts. */
export const SPEECH_UNITS: Record<SpeechUnit, { max: number; step: number; start: number }> = {
  minutes: { max: 100_000, step: 100, start: 1_000 },
  credits: { max: 1_000_000, step: 5_000, start: 50_000 },
};

export const SPEECH_PROVIDERS: Record<SpeechKind, SpeechProvider[]> = {
  stt: [
    { name: "OpenAI", unit: "minutes", models: [{ name: "GPT-4o Transcribe" }, { name: "Whisper" }] },
    { name: "Deepgram", unit: "minutes", models: [{ name: "Nova-3" }, { name: "Nova-2" }] },
    { name: "AssemblyAI", unit: "credits", models: [{ name: "Universal" }, { name: "Slam-1" }] },
    { name: "Google", unit: "minutes", models: [{ name: "Chirp 2" }, { name: "Chirp" }] },
  ],
  tts: [
    { name: "ElevenLabs", unit: "credits", models: [{ name: "Multilingual v2" }, { name: "Flash v2.5" }] },
    { name: "OpenAI", unit: "credits", models: [{ name: "GPT-4o mini TTS" }, { name: "TTS-1" }] },
    { name: "Google", unit: "minutes", models: [{ name: "Neural2" }, { name: "Studio" }] },
    { name: "Cartesia", unit: "credits", models: [{ name: "Sonic 2" }] },
  ],
};

export const DEFAULT_SPEECH_ALLOCATIONS: Record<SpeechKind, TokenAllocations> = {
  stt: Object.fromEntries(SPEECH_PROVIDERS.stt.map(({ name, unit }) => [name, SPEECH_UNITS[unit].start])),
  tts: Object.fromEntries(SPEECH_PROVIDERS.tts.map(({ name, unit }) => [name, SPEECH_UNITS[unit].start])),
};

export const SAMPLE_SPEECH_ALLOCATIONS: Record<SpeechKind, Record<string, TokenAllocations>> = {
  stt: {
    "adm-1": { OpenAI: 5_000, Deepgram: 3_000, AssemblyAI: 100_000, Google: 2_000 },
    "adm-2": { OpenAI: 3_000, Deepgram: 2_000, AssemblyAI: 50_000, Google: 1_000 },
    "adm-3": { OpenAI: 1_000, Deepgram: 500, AssemblyAI: 25_000, Google: 500 },
    "adm-4": { OpenAI: 10_000, Deepgram: 8_000, AssemblyAI: 250_000, Google: 5_000 },
  },
  tts: {
    "adm-1": { ElevenLabs: 200_000, OpenAI: 100_000, Google: 2_500, Cartesia: 50_000 },
    "adm-2": { ElevenLabs: 100_000, OpenAI: 50_000, Google: 1_500, Cartesia: 25_000 },
    "adm-3": { ElevenLabs: 50_000, OpenAI: 25_000, Google: 500, Cartesia: 10_000 },
    "adm-4": { ElevenLabs: 500_000, OpenAI: 250_000, Google: 6_000, Cartesia: 100_000 },
  },
};

export const SAMPLE_SPEECH_USAGE: Record<SpeechKind, Record<string, Record<string, number>>> = {
  stt: {
    "adm-1": { OpenAI: 1_820, Deepgram: 940, AssemblyAI: 36_500, Google: 610 },
    "adm-2": { OpenAI: 1_150, Deepgram: 420, AssemblyAI: 12_200, Google: 275 },
    "adm-3": { OpenAI: 240, Deepgram: 90, AssemblyAI: 4_800, Google: 130 },
    "adm-4": { OpenAI: 4_300, Deepgram: 2_950, AssemblyAI: 91_000, Google: 1_700 },
  },
  tts: {
    "adm-1": { ElevenLabs: 74_000, OpenAI: 31_500, Google: 780, Cartesia: 12_400 },
    "adm-2": { ElevenLabs: 38_200, OpenAI: 14_900, Google: 360, Cartesia: 6_100 },
    "adm-3": { ElevenLabs: 9_600, OpenAI: 5_300, Google: 120, Cartesia: 1_900 },
    "adm-4": { ElevenLabs: 212_000, OpenAI: 96_000, Google: 2_950, Cartesia: 41_000 },
  },
};
