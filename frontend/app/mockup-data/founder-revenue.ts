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
  { initials: "AC", name: "Ambuja Cements", plan: "Enterprise", revenue: "₹12.40 L", usage: "1.26 L", change: "+24.3%", color: "#2DAE6B" },
  { initials: "SH", name: "Shriram Housing", plan: "Professional", revenue: "₹4.86 L", usage: "92.4 K", change: "+12.1%", color: "#7AA7F5" },
  { initials: "DS", name: "Demo Studio", plan: "Enterprise", revenue: "₹3.92 L", usage: "88.1 K", change: "+21.4%", color: "#F6A93B" },
  { initials: "TT", name: "Tuff Engineering", plan: "Business", revenue: "₹3.76 L", usage: "41.3 K", change: "+9.8%", color: "#B58CF0" },
  { initials: "VD", name: "Vertex Digital", plan: "Pro", revenue: "₹2.94 L", usage: "28.7 K", change: "+21.4%", color: "#F58A3B" },
] as const;

/** Service Cost Breakdown donut. Shares add up to 100. */
export const SERVICE_COST = [
  { label: "Telephony & SIP", share: 38, color: "#1E9E5A" },
  { label: "TTS", share: 25, color: "#6C9BF2" },
  { label: "LLM", share: 16, color: "#C4A2F5" },
  { label: "STT", share: 14, color: "#FBAE45" },
  { label: "Other Infra", share: 7, color: "#D8DEE2" },
] as const;
export const SERVICE_COST_TOTAL = "₹14.82 L";

/** Revenue by Plan Tier. Tenant counts only, no tenant names. */
export const PLAN_TIERS = [
  { plan: "Enterprise", tenants: 18, revenue: "₹24.7 L", shareOfRevenue: 58, delta: "+21.0%" },
  { plan: "Growth", tenants: 47, revenue: "₹11.5 L", shareOfRevenue: 27, delta: "+16.5%" },
  { plan: "Starter", tenants: 41, revenue: "₹4.7 L", shareOfRevenue: 11, delta: "+9.2%" },
  { plan: "Pilot", tenants: 20, revenue: "₹1.7 L", shareOfRevenue: 4, delta: "+6.0%" },
] as const;

/** AI Token Optimization & Cost Savings. */
export const TOKEN_SAVINGS_KPIS = [
  { id: "tokensSaved", label: "Total Tokens Saved", value: "5.72 M", delta: "+31.4%", tone: "green" },
  { id: "costSaved", label: "Estimated Cost Saved", value: "₹1.38 L", delta: "+29.7%", tone: "orange" },
  { id: "cacheHit", label: "Cache Hit Rate", value: "32.8%", note: "Repeated queries served from cache", tone: "blue" },
  { id: "requestsAvoided", label: "LLM Requests Avoided", value: "84.6 K", tone: "violet" },
] as const;

/** 31 daily points, 24 Oct to 23 Nov, in millions of tokens. */
export const TOKEN_CONSUMPTION = {
  withoutCaching: [
    6, 6.4, 6.9, 7.6, 7.8, 8.6, 9.6, 9.8, 10.2, 10.8, 11.4, 11.8, 12.6, 13.2, 13.8, 14.4, 15.2, 16, 16.8, 17.6, 18.2,
    18.8, 19.6, 20.4, 21.2, 22, 22.8, 23.8, 24.8, 26, 27,
  ],
  actual: [
    4.6, 4.9, 5.2, 5.7, 5.8, 6.3, 7, 7.1, 7.3, 7.7, 8, 8.2, 8.7, 9, 9.3, 9.6, 10, 10.4, 10.8, 11.2, 11.5, 11.8, 12.2,
    12.6, 13, 13.4, 13.7, 14.2, 14.7, 15.2, 15.7,
  ],
  lowerPercent: "24.1%",
} as const;

/** Cumulative cost saved per day, in lakh rupees. */
export const COST_SAVING_TREND = [
  0, 0.03, 0.06, 0.1, 0.13, 0.17, 0.22, 0.26, 0.3, 0.35, 0.4, 0.45, 0.51, 0.56, 0.62, 0.68, 0.74, 0.8, 0.87, 0.93, 1,
  1.05, 1.1, 1.15, 1.19, 1.23, 1.27, 1.3, 1.33, 1.36, 1.38,
];

/** Client-wise token savings, top 3 tenants. */
export const CLIENT_TOKEN_SAVINGS = [
  { name: "Ambuja Cements", tokensSaved: "2.44 M", costSaved: "₹58.6 K", cacheHit: 36.8 },
  { name: "Shriram Housing", tokensSaved: "1.21 M", costSaved: "₹29.0 K", cacheHit: 31.2 },
  { name: "Demo Studio", tokensSaved: "0.86 M", costSaved: "₹20.7 K", cacheHit: 28.6 },
] as const;
export const CLIENT_TOKEN_SAVINGS_TOTAL = { name: "Total", tokensSaved: "5.72 M", costSaved: "₹1.38 L", cacheHit: 32.8 } as const;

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
