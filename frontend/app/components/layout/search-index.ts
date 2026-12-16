/**
 * What the Super Admin top search can find inside the app: the pages, and the parts inside them (a tab, a card). No React and no imports, so it can be
 * tested on its own (tests/global-search.test.cjs). global-search.tsx adds the tenants and tickets, which are read from the server.
 *
 * Every part has a `focus` word. Picking it opens `page?focus=<word>`, and use-search-focus.ts looks the word up in search-focus.ts to find the element,
 * bring it into view and flash it. A part is listed here only when that element exists on its page.
 *
 * Audit Logs is not in this index and cannot be added to it: it has its own search box. EXCLUDED_PAGES is the second lock, applied to every
 * query, so an entry for it would still never be returned.
 */

export type PageKey = "dashboard" | "revenue" | "tenants" | "studio" | "credits" | "modules" | "activity" | "console" | "profile" | "tickets";

/** Pages that have their own search and so never appear in the top search, whatever the index holds. */
export const EXCLUDED_PAGES: readonly string[] = ["audit-logs"];

export interface PageEntry {
  key: PageKey;
  /** The key of the page's name in the language files, and its English name. */
  nameKey: string;
  name: string;
  sub: string;
}

export interface SectionEntry {
  page: PageKey;
  title: string;
  /** More words that find it, not shown. */
  keys: string;
  /** The word after `?focus=`. A key of FOCUS_TARGETS in search-focus.ts. */
  focus: string;
}

export const PAGES: PageEntry[] = [
  { key: "dashboard", nameKey: "sidebar.nav.dashboard", name: "Dashboard", sub: "KPIs, tickets, growth" },
  { key: "revenue", nameKey: "sidebar.nav.revenueUsage", name: "Revenue & Usage", sub: "Founders: revenue, usage, income" },
  { key: "tenants", nameKey: "sidebar.nav.manageTenants", name: "Manage Tenants", sub: "Tenants, admins, passwords, status" },
  { key: "studio", nameKey: "sidebar.nav.agentStudio", name: "Studio Controls", sub: "Agents, voice, language, models" },
  { key: "credits", nameKey: "sidebar.nav.tokens", name: "Credits and Usage", sub: "Tokens, credits, balance, billing" },
  { key: "modules", nameKey: "sidebar.nav.enableModules", name: "Enable Modules", sub: "Modules, access levels, pages per tenant" },
  { key: "activity", nameKey: "sidebar.nav.tenantActivity", name: "Tenants Activity", sub: "What was done for each tenant" },
  { key: "console", nameKey: "sidebar.nav.aiServiceConsole", name: "AI Service Console", sub: "Settings, providers, API keys, LLM, STT, TTS" },
  { key: "profile", nameKey: "sidebar.nav.profile", name: "Profile", sub: "Account, photo, password" },
  { key: "tickets", nameKey: "sidebar.nav.supportTickets", name: "Support Tickets", sub: "Help requests from tenants" },
];

export const SECTIONS: SectionEntry[] = [
  // Dashboard: the cards of the board. A card the Super Admin has removed from the board is simply not found, and the page opens as it is.
  { page: "dashboard", title: "Total Tenants", keys: "companies signed up count kpi", focus: "dash-totalTenants" },
  { page: "dashboard", title: "Active Tenants", keys: "companies live kpi", focus: "dash-activeTenants" },
  { page: "dashboard", title: "New Tenants", keys: "signups new companies kpi", focus: "dash-newSignups" },
  { page: "dashboard", title: "Open Tickets", keys: "support kpi", focus: "dash-openTickets" },
  { page: "dashboard", title: "Urgent Tickets", keys: "support priority kpi", focus: "dash-urgentTickets" },
  { page: "dashboard", title: "Activation Rate", keys: "activated onboarding kpi", focus: "dash-activationRate" },
  { page: "dashboard", title: "Ticket Activity", keys: "tickets growth chart opened resolved", focus: "dash-growthChart" },
  { page: "dashboard", title: "Tickets by Category", keys: "ticket mix categories", focus: "dash-ticketMix" },
  { page: "dashboard", title: "Tenant Onboarding Funnel", keys: "activation registered signup", focus: "dash-funnel" },
  { page: "dashboard", title: "Recent Support Tickets", keys: "latest tickets", focus: "dash-recentTickets" },
  { page: "dashboard", title: "Tenants by Ticket Volume", keys: "ranked most tickets", focus: "dash-topTenants" },
  { page: "dashboard", title: "Alerts & Exceptions", keys: "issues attention", focus: "dash-alerts" },
  // Revenue & Usage: the six cards the board starts with. The others wait in its Add KPI panel, so a result for them would open a page with nothing to highlight.
  { page: "revenue", title: "Total Billings", keys: "revenue billed amount trend", focus: "rev-totalRevenue" },
  { page: "revenue", title: "Gross Margin", keys: "revenue margin cost services", focus: "rev-grossMargin" },
  { page: "revenue", title: "Active Tenants", keys: "tenants status login", focus: "rev-activeTenants" },
  { page: "revenue", title: "Total Calls", keys: "calls channel usage", focus: "rev-totalCalls" },
  { page: "revenue", title: "LLM Usage (Tokens)", keys: "llm tokens language model usage daily trend", focus: "rev-llmUsage" },
  { page: "revenue", title: "Service Cost", keys: "cost services telephony tts stt llm", focus: "rev-serviceCost" },
  // Studio Controls: the tabs, and the LLM card inside Models (the Models tab is opened first).
  { page: "studio", title: "Agent limits", keys: "agent config agents versions limits tab", focus: "studio-agentConfig" },
  { page: "studio", title: "Models", keys: "llm stt tts model permissions provider tab", focus: "studio-models" },
  { page: "studio", title: "Language models (LLM)", keys: "llm models provider gpt claude gemini", focus: "studio-llmCard" },
  { page: "studio", title: "Speech to text (STT)", keys: "stt speech transcribe whisper deepgram provider models enabled voice", focus: "studio-sttCard" },
  { page: "studio", title: "Text to speech (TTS)", keys: "tts voice speech provider models enabled", focus: "studio-ttsCard" },
  { page: "studio", title: "Tools and Regression Tests", keys: "tools tool regression tests tab", focus: "studio-tools" },
  { page: "studio", title: "Knowledge Base uploads", keys: "knowledge base kb documents files limits tab", focus: "studio-knowledgeBase" },
  // Credits and Usage: the three tabs.
  { page: "credits", title: "LLM tokens per provider", keys: "llm token allocation limit tab", focus: "credits-llm" },
  { page: "credits", title: "STT credits or minutes", keys: "stt speech to text allocation tab", focus: "credits-stt" },
  { page: "credits", title: "TTS credits or minutes", keys: "tts text to speech allocation tab", focus: "credits-tts" },
  // Enable Modules.
  { page: "modules", title: "Tenant Overview", keys: "modules enabled disabled total edit view access", focus: "modules-overview" },
  // Tenants Activity.
  { page: "activity", title: "Activity table", keys: "what was done for each tenant changes modules access credits limits", focus: "activity-table" },
  // AI Service Console: the three tabs.
  { page: "console", title: "LLM providers and models", keys: "llm language gpt claude gemini groq api key tab", focus: "console-llm" },
  { page: "console", title: "STT providers (speech to text)", keys: "stt whisper deepgram api key tab", focus: "console-stt" },
  { page: "console", title: "TTS providers (text to speech)", keys: "tts voice api key tab", focus: "console-tts" },
  // Support Tickets.
  { page: "tickets", title: "Ticket filters", keys: "status priority category date sort search", focus: "tickets-filters" },
];

export type IndexHit = { kind: "page"; page: PageEntry } | { kind: "section"; section: SectionEntry; page: PageEntry };

const pageOf = (key: PageKey) => PAGES.find((p) => p.key === key);
const excluded = (key: string) => EXCLUDED_PAGES.includes(key);

/** Every word typed must appear somewhere in the text. A title that starts with the words ranks first. */
export function rank(words: string[], title: string, extra: string): number | null {
  const t = title.toLowerCase();
  const hay = `${t} ${extra.toLowerCase()}`;
  if (!words.every((w) => hay.includes(w))) return null;
  return t.startsWith(words[0]) ? 0 : t.includes(words[0]) ? 1 : 2;
}

/** The pages and parts that match the words, best first. The excluded pages are dropped here, before any ranking, for every query. */
export function searchIndex(words: string[], cap = 10): IndexHit[] {
  if (words.length === 0) return [];
  const hits: { hit: IndexHit; s: number }[] = [];
  PAGES.forEach((page) => {
    if (excluded(page.key)) return;
    const s = rank(words, page.name, page.sub);
    if (s !== null) hits.push({ hit: { kind: "page", page }, s });
  });
  SECTIONS.forEach((section) => {
    const page = pageOf(section.page);
    if (!page || excluded(page.key)) return;
    const s = rank(words, section.title, `${page.name} ${section.keys}`);
    if (s !== null) hits.push({ hit: { kind: "section", section, page }, s });
  });
  // Array.sort is stable: equal ranks keep the order above (pages first, then the parts in page order).
  return hits.sort((a, b) => a.s - b.s).slice(0, cap).map((x) => x.hit);
}
