/** Sample tenants for Founder > Client Portfolio. Frontend only: no API call. Replace with real data when the backend exists. */

export interface ClientTenant {
  id: string;
  name: string;
  initials: string;
  color: string;
  domain: string;
  plan: string;
  since: string;
  /** Subscription facts. Sample values, [TO CONFIRM] against billing. */
  subscribedOn: string;
  renewsOn: string;
  billingCycle: "Monthly" | "Quarterly" | "Annual";
  status: "Active" | "Trial";
  industry: string;
  region: string;
  agents: { voice: number; chat: number; other: number };
  /** Agents that handled at least one call in the last 30 days. */
  activeAgents: number;
  /** Agents the tenant's admin has deleted. Sample values, [TO CONFIRM] against the agent records. */
  deletedAgents: number;
  /** Share of calls the AI completed successfully, in percent. */
  successRate: number;
  /** Calls the AI routed on to a human agent. */
  humanTransfers: string;
  users: number;
  seats: number;
  calls: string;
  tokensM: number;
  /** Model-wise, TTS-wise and STT-wise usage (ids from the Agent Config model catalog), last 30 days. Shares and totals are worked out from these. */
  models: { id: string; tokensM: number }[];
  tts: { id: string; minK: number }[];
  stt: { id: string; minK: number }[];
  revenue: string;
  health: number;
  /** Health Score 30 days ago, and the five areas behind the score (Product Usage, Agent Activity, Feature Adoption, Service Reliability, Billing & Support), each out of 100. Sample values, [TO CONFIRM]. */
  healthPrevious: number;
  healthBreakdown: number[];
  deltas: { agents: string; users: string; calls: string; tokens: string; revenue: string };
  /** Peak of the daily trend (the last day), in thousands. */
  peak: { calls: number; tokens: number; revenue: number };
  channels: { label: string; share: number; color: string }[];
}

const CHANNEL_COLORS = ["#1E9E5A", "#6C9BF2", "#FBAE45"];
/** Call volume by type. The arguments are the old four-way split (inbound, outbound, IVR, assist). IVR / Self-Service is no longer shown, so the other three are scaled to add up to 100. */
const channels = (a: number, b: number, _ivr: number, d: number) => {
  const total = a + b + d;
  const inbound = Math.round((a / total) * 100);
  const outbound = Math.round((b / total) * 100);
  return [
    { label: "Inbound", share: inbound },
    { label: "Outbound", share: outbound },
    { label: "Assist / Transfer", share: 100 - inbound - outbound },
  ].map((row, i) => ({ ...row, color: CHANNEL_COLORS[i] }));
};

export const CLIENT_TENANTS: ClientTenant[] = [
  {
    id: "ambuja", name: "Ambuja Cements", initials: "AC", color: "#16A34A", domain: "ambuja.com", plan: "Enterprise", since: "12 Mar 2025", subscribedOn: "12 Mar 2025", renewsOn: "12 Mar 2027", billingCycle: "Annual", status: "Active",
    industry: "Cement & Building Materials", region: "India", agents: { voice: 320, chat: 120, other: 40 }, activeAgents: 412, deletedAgents: 18, successRate: 91.8, humanTransfers: "10.1 K", users: 1120, seats: 1500, calls: "1.26 L",
    tokensM: 6.8, models: [{ id: "openai-gpt-4o-mini", tokensM: 3.1 }, { id: "openai-gpt-4o", tokensM: 2.0 }, { id: "claude-sonnet-5", tokensM: 1.2 }, { id: "gemini-2.5-flash", tokensM: 0.5 }],
    tts: [{ id: "elevenlabs", minK: 2.3 }, { id: "openai-tts", minK: 1.1 }, { id: "sarvam-bulbul", minK: 0.8 }], stt: [{ id: "sarvam-saaras-v3", minK: 2.1 }, { id: "openai-gpt-4o-transcribe", minK: 1.3 }, { id: "deepgram-nova-3", minK: 0.8 }], revenue: "₹12.40 L", health: 92, healthPrevious: 88, healthBreakdown: [95, 90, 90, 100, 85],
    deltas: { agents: "+12.5%", users: "+8.9%", calls: "+22.1%", tokens: "+27.6%", revenue: "+18.4%" },
    peak: { calls: 42.6, tokens: 310, revenue: 520 }, channels: channels(52, 28, 12, 8),
  },
  {
    id: "pg", name: "PG Group", initials: "PG", color: "#F6A93B", domain: "pggroup.in", plan: "Enterprise", since: "03 Jun 2025", subscribedOn: "03 Jun 2025", renewsOn: "03 Jun 2027", billingCycle: "Annual", status: "Active",
    industry: "Manufacturing", region: "India", agents: { voice: 210, chat: 80, other: 25 }, activeAgents: 268, deletedAgents: 12, successRate: 89.4, humanTransfers: "6.3 K", users: 780, seats: 1000, calls: "78.4 K",
    tokensM: 4.1, models: [{ id: "openai-gpt-4o-mini", tokensM: 1.9 }, { id: "openai-gpt-4o", tokensM: 1.2 }, { id: "claude-sonnet-5", tokensM: 0.7 }, { id: "gemini-2.5-flash", tokensM: 0.3 }],
    tts: [{ id: "elevenlabs", minK: 1.4 }, { id: "openai-tts", minK: 0.7 }, { id: "sarvam-bulbul", minK: 0.5 }], stt: [{ id: "sarvam-saaras-v3", minK: 1.3 }, { id: "openai-gpt-4o-transcribe", minK: 0.8 }, { id: "deepgram-nova-3", minK: 0.5 }], revenue: "₹7.85 L", health: 88, healthPrevious: 85, healthBreakdown: [90, 88, 85, 95, 82],
    deltas: { agents: "+9.1%", users: "+6.2%", calls: "+18.9%", tokens: "+21.3%", revenue: "+18.9%" },
    peak: { calls: 26.4, tokens: 190, revenue: 330 }, channels: channels(48, 30, 14, 8),
  },
  {
    id: "retail", name: "Retail Corp", initials: "RC", color: "#7AA7F5", domain: "retailcorp.com", plan: "Business", since: "21 Aug 2025", subscribedOn: "21 Aug 2025", renewsOn: "21 Dec 2026", billingCycle: "Quarterly", status: "Active",
    industry: "Retail", region: "India", agents: { voice: 120, chat: 90, other: 12 }, activeAgents: 176, deletedAgents: 9, successRate: 87.2, humanTransfers: "4.2 K", users: 420, seats: 600, calls: "52.1 K",
    tokensM: 2.9, models: [{ id: "openai-gpt-4o-mini", tokensM: 1.4 }, { id: "openai-gpt-4o", tokensM: 0.8 }, { id: "claude-sonnet-5", tokensM: 0.5 }, { id: "gemini-2.5-flash", tokensM: 0.2 }],
    tts: [{ id: "elevenlabs", minK: 0.9 }, { id: "openai-tts", minK: 0.5 }, { id: "sarvam-bulbul", minK: 0.3 }], stt: [{ id: "sarvam-saaras-v3", minK: 0.8 }, { id: "openai-gpt-4o-transcribe", minK: 0.5 }, { id: "deepgram-nova-3", minK: 0.3 }], revenue: "₹4.92 L", health: 81, healthPrevious: 83, healthBreakdown: [80, 82, 78, 90, 75],
    deltas: { agents: "+7.4%", users: "+5.1%", calls: "+12.6%", tokens: "+15.2%", revenue: "+12.6%" },
    peak: { calls: 17.8, tokens: 130, revenue: 210 }, channels: channels(44, 34, 14, 8),
  },
  {
    id: "tuff", name: "Tuff Engineering", initials: "TT", color: "#B58CF0", domain: "tuffeng.com", plan: "Business", since: "09 Oct 2025", subscribedOn: "09 Oct 2025", renewsOn: "09 Dec 2026", billingCycle: "Monthly", status: "Active",
    industry: "Engineering", region: "India", agents: { voice: 90, chat: 40, other: 10 }, activeAgents: 112, deletedAgents: 6, successRate: 85.9, humanTransfers: "3.3 K", users: 310, seats: 500, calls: "41.3 K",
    tokensM: 2.2, models: [{ id: "openai-gpt-4o-mini", tokensM: 1.0 }, { id: "openai-gpt-4o", tokensM: 0.7 }, { id: "claude-sonnet-5", tokensM: 0.4 }, { id: "gemini-2.5-flash", tokensM: 0.1 }],
    tts: [{ id: "elevenlabs", minK: 0.7 }, { id: "openai-tts", minK: 0.4 }, { id: "sarvam-bulbul", minK: 0.2 }], stt: [{ id: "sarvam-saaras-v3", minK: 0.7 }, { id: "openai-gpt-4o-transcribe", minK: 0.4 }, { id: "deepgram-nova-3", minK: 0.3 }], revenue: "₹3.76 L", health: 76, healthPrevious: 74, healthBreakdown: [72, 78, 70, 88, 72],
    deltas: { agents: "+5.0%", users: "+4.4%", calls: "+9.8%", tokens: "+11.0%", revenue: "+9.8%" },
    peak: { calls: 14.1, tokens: 98, revenue: 160 }, channels: channels(46, 26, 18, 10),
  },
  {
    id: "vertex", name: "Vertex Digital", initials: "VD", color: "#F58A3B", domain: "vertexdigital.io", plan: "Pro", since: "30 Oct 2025", subscribedOn: "30 Oct 2025", renewsOn: "30 Dec 2026", billingCycle: "Monthly", status: "Trial",
    industry: "Technology", region: "UAE", agents: { voice: 60, chat: 30, other: 6 }, activeAgents: 71, deletedAgents: 3, successRate: 90.1, humanTransfers: "2.3 K", users: 180, seats: 250, calls: "28.7 K",
    tokensM: 1.4, models: [{ id: "openai-gpt-4o-mini", tokensM: 0.7 }, { id: "openai-gpt-4o", tokensM: 0.4 }, { id: "claude-sonnet-5", tokensM: 0.2 }, { id: "gemini-2.5-flash", tokensM: 0.1 }],
    tts: [{ id: "elevenlabs", minK: 0.4 }, { id: "openai-tts", minK: 0.2 }, { id: "sarvam-bulbul", minK: 0.1 }], stt: [{ id: "sarvam-saaras-v3", minK: 0.4 }, { id: "openai-gpt-4o-transcribe", minK: 0.2 }, { id: "deepgram-nova-3", minK: 0.1 }], revenue: "₹2.94 L", health: 84, healthPrevious: 80, healthBreakdown: [85, 82, 80, 95, 78],
    deltas: { agents: "+14.2%", users: "+11.7%", calls: "+21.4%", tokens: "+24.8%", revenue: "+21.4%" },
    peak: { calls: 9.8, tokens: 64, revenue: 120 }, channels: channels(50, 30, 12, 8),
  },
];
