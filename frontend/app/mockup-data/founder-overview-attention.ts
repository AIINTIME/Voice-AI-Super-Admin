import type { AttentionItem } from "@/app/components/founder/overview-model";

/**
 * Sample alerts for a walkthrough of Founder > Founder's Overview > "Needs your attention". Frontend only: no API call, nothing is saved.
 * Every figure and name here is made up and matches no real client, provider or carrier.
 *
 * The page adds these only for an area that has no real critical item, and only once every source has loaded without an error. Each one is
 * marked `sample: true`, so a sample row can be told apart in the data. Set FOUNDER_OVERVIEW_SAMPLE_ALERTS to false before the page
 * is shown as live data, and no sample alert appears.
 */
export const FOUNDER_OVERVIEW_SAMPLE_ALERTS = true;

const sample = (item: Omit<AttentionItem, "names" | "extra" | "sample"> & { names?: string[]; extra?: number | null }): AttentionItem => ({
  names: [],
  extra: null,
  ...item,
  sample: true,
});

/** The critical situations a founder must act on at once, one or two for each area. */
export const SAMPLE_ATTENTION_ITEMS: AttentionItem[] = [
  // Support
  sample({ id: "sample-tickets-urgent", kind: "urgentTickets", area: "support", severity: "high", count: 2 }),
  sample({ id: "sample-tickets-high", kind: "highTickets", area: "support", severity: "high", count: 3 }),
  // Clients
  sample({ id: "sample-tenants-verification", kind: "verificationDelay", area: "clients", severity: "high", count: 3, extra: 12 }),
  sample({ id: "sample-tenants-access", kind: "accessNotSet", area: "clients", severity: "high", count: 2 }),
  // AI services
  sample({ id: "sample-ai-rejected-LLM", kind: "keyRejected", area: "ai", severity: "high", count: 1, names: ["Sample LLM Provider A"], service: "LLM" }),
  sample({ id: "sample-ai-recharge-STT", kind: "rechargeNow", area: "ai", severity: "high", count: 1, names: ["Sample Speech Provider B"], service: "STT" }),
  sample({ id: "sample-ai-recharge-low-TTS", kind: "rechargeLow", area: "ai", severity: "high", count: 1, names: ["Sample Voice Provider C"], extra: 94, service: "TTS" }),
  sample({ id: "sample-ai-nokey-TTS", kind: "providerNoKey", area: "ai", severity: "high", count: 1, names: ["Sample Voice Provider D"], service: "TTS" }),
  // Telephony
  sample({ id: "sample-telephony-incomplete", kind: "carrierIncomplete", area: "telephony", severity: "high", count: 1, names: ["Sample Carrier"] }),
  // Audit
  sample({ id: "sample-audit-failures", kind: "auditFailures", area: "audit", severity: "high", count: 5, extra: 7 }),
  sample({ id: "sample-audit-chain", kind: "chainBroken", area: "audit", severity: "high", count: 1, extra: 4102 }),
];
