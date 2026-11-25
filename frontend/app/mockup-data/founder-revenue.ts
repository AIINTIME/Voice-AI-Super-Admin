/** Sample figures for Founder > Revenue & Usage. Frontend only: no API call. Replace with real data when the backend exists. */

export const DATE_RANGES = ["Last 7 Days", "Last 30 Days", "Last 90 Days"] as const;
export const TENANT_FILTERS = ["All Tenants", "Enterprise", "Business", "Pro"] as const;

export const KPIS = [
  { id: "revenue", label: "Total Revenue", value: "₹42.61 L", unit: "", delta: "+18.4%", tone: "green" },
  { id: "tenants", label: "Active Tenants", value: "126", unit: "", delta: "+6.8%", tone: "violet" },
  { id: "calls", label: "Total Calls", value: "4.28 L", unit: "", delta: "+22.1%", tone: "blue" },
  { id: "llm", label: "LLM Usage", value: "18.4 M", unit: "tokens", delta: "+27.6%", tone: "orange" },
] as const;

/** 31 daily points, 24 Oct to 23 Nov. Revenue in lakh rupees. */
export const REVENUE_DAILY = [
  14.5, 16, 18.6, 20.8, 20.6, 23.4, 27, 25.2, 23.6, 24.6, 25.6, 26, 27.4, 29.2, 30.6, 30.8, 31.6, 32.8, 34.2, 35.2,
  34.6, 33, 32.2, 32.8, 33.6, 34.8, 35.6, 36.8, 38.4, 40, 42.61,
];
/** Calls per day, in thousands. */
export const CALLS_DAILY = REVENUE_DAILY.map((value) => Math.round(value * 3.2));

export const CHANNELS = [
  { label: "Inbound Calls", share: 52, color: "#1E9E5A" },
  { label: "Outbound Calls", share: 28, color: "#6C9BF2" },
  { label: "IVR / Self-Service", share: 12, color: "#C4A2F5" },
  { label: "Assist / Transfer", share: 8, color: "#FBAE45" },
] as const;

export const TOP_TENANTS = [
  { initials: "AB", name: "Ambuja Cements", plan: "Enterprise", revenue: "₹12.40 L", usage: "1.26 L", change: "+24.3%", color: "#2DAE6B" },
  { initials: "PG", name: "PG Group", plan: "Enterprise", revenue: "₹7.85 L", usage: "78.4 K", change: "+18.9%", color: "#F6A93B" },
  { initials: "RC", name: "Retail Corp", plan: "Business", revenue: "₹4.92 L", usage: "52.1 K", change: "+12.6%", color: "#7AA7F5" },
  { initials: "TT", name: "Tuff Engineering", plan: "Business", revenue: "₹3.76 L", usage: "41.3 K", change: "+9.8%", color: "#B58CF0" },
  { initials: "VD", name: "Vertex Digital", plan: "Pro", revenue: "₹2.94 L", usage: "28.7 K", change: "+21.4%", color: "#F58A3B" },
] as const;

/** Daily split for the Usage Trend bars. Deterministic, so server and browser render the same. */
function bars(base: number, slope: number, wobble: number) {
  return Array.from({ length: 31 }, (_, i) => {
    const wave = Math.sin(i * 1.7) * wobble;
    return Math.max(0.05, Math.round((base + slope * (i / 30) + wave) * 1000) / 1000);
  });
}

export const USAGE_TREND = {
  calls: { max: 1.5, inbound: bars(0.38, 0.62, 0.07), outbound: bars(0.2, 0.2, 0.05), legend: ["Inbound Calls", "Outbound Calls"] },
  minutes: { max: 6, inbound: bars(1.6, 2.5, 0.28), outbound: bars(0.8, 0.8, 0.2), legend: ["Inbound Minutes", "Outbound Minutes"] },
  tokens: { max: 1.5, inbound: bars(0.34, 0.56, 0.06), outbound: bars(0.18, 0.22, 0.05), legend: ["Prompt Tokens", "Completion Tokens"] },
} as const;

export const DAY_LABELS = Array.from({ length: 31 }, (_, i) => {
  const d = new Date(Date.UTC(2025, 9, 24 + i));
  return `${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${d.getUTCDate()}`;
});
