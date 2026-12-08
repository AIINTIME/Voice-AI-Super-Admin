// The names and colours the Revenue & Usage cards group their numbers by. No figures here: until billing and usage data exist
// (no API yet), every card on the page shows a zero state. [TO CONFIRM] Replace with the real plan, service and channel lists.

export const PLAN_COLOR: Record<string, string> = { Enterprise: "#1E9E5A", Growth: "#6C9BF2", Starter: "#C4A2F5", Pilot: "#FBAE45" };
export const PLAN_NAMES = ["Enterprise", "Growth", "Starter", "Pilot"] as const;

export const SERVICES = [
  { label: "Telephony", color: "#1E9E5A" },
  { label: "TTS", color: "#6C9BF2" },
  { label: "LLM", color: "#C4A2F5" },
  { label: "STT", color: "#FBAE45" },
  { label: "Other", color: "#D8DEE2" },
] as const;

export const CALL_CHANNELS = [
  { label: "Inbound", color: "#1E9E5A" },
  { label: "Outbound", color: "#6C9BF2" },
  { label: "Assist", color: "#FBAE45" },
] as const;
