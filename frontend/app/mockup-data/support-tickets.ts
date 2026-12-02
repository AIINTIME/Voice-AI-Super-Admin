/** Sample tickets for Operations > Support Tickets. Frontend only: no API call. [TO CONFIRM] Replace with real data when the backend exists.
 *  Tenant names, people and times are made up for the screen. */

import sampleAttachmentImage from "./sample-attachment.svg";

export type TicketPriority = "high" | "medium" | "low";
export type TicketStatus = "open" | "in-progress" | "resolved";

/** Time left on the service level target, or why there is none. */
export type TicketSla = { state: "due"; hours: number } | { state: "met" };

export interface TicketComment {
  author: string;
  text: string;
  time: string;
}

/** One line of a ticket's history. `kind` picks the icon, and Edit History shows only the changes. */
export type TicketEventKind = "created" | "assigned" | "status" | "priority" | "remark";

/** One message of the sample chat with the tenant. [TO CONFIRM] Written for the screen; no chat service exists yet. */
export interface ChatMessage {
  from: "tenant" | "support";
  text: string;
  /** Time of day, for example "08:24 AM". */
  time: string;
}

/** A file attached to a ticket. [TO CONFIRM] Every sample ticket points at one sample picture in the public folder. */
export interface TicketAttachment {
  name: string;
  /** Address of the image. */
  url: string;
  size: string;
}

export const SAMPLE_ATTACHMENT: TicketAttachment = { name: "call-log-screenshot.svg", url: sampleAttachmentImage.src, size: "4 KB" };

export interface TicketEvent {
  kind: TicketEventKind;
  /** For a status change: the status it moved to, or "reopened". Picks the icon and colour on the Timeline. */
  status?: TicketStatus | "reopened";
  title: string;
  text: string;
  time: string;
}

export interface SupportTicket {
  id: string;
  subject: string;
  tenant: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  sla: TicketSla;
  /** Name of the assignee, one of ASSIGNEES. */
  assignee: string;
  /** Short form shown in the list: a time today, "Yesterday" or a date. */
  updated: string;
  /** The day of the last update, as yyyy-mm-dd. The date filter uses it. */
  date: string;
  created: string;
  reportedBy: string;
  description: string;
  comments: TicketComment[];
  /** The sample conversation with the tenant, shown on the Live Chat tab. */
  chat: ChatMessage[];
  attachments: TicketAttachment[];
  activity: TicketEvent[];
}

/** Status of each tenant in the sample tickets: "active", "onboarding" (On verification) or "suspended" (Inactive). [TO CONFIRM] */
export const TENANT_STATUS: Record<string, "active" | "onboarding" | "suspended"> = {
  "Ambuja Cements": "active",
  "Excentra Studio": "active",
  TaxMedha: "active",
  "Glam Queen Bips": "onboarding",
  "AI for Everyone": "active",
  "Annie Beverages": "active",
  "Ananya's Ice-cream": "suspended",
};

export const CURRENT_USER = "Rohit Kumar";
export const ASSIGNEES = ["Rohit Kumar", "Priya Sharma", "Anil Ghosh"] as const;
export const CATEGORIES = ["Voice Agent", "STT / TTS", "Billing & Usage", "Agent Setup", "Models & Access", "Recordings", "Users & Access", "Telephony / SIP"] as const;

export const PRIORITY_LABEL: Record<TicketPriority, string> = { high: "High", medium: "Medium", low: "Low" };
export const STATUS_LABEL: Record<TicketStatus, string> = { open: "Open", "in-progress": "In Progress", resolved: "Resolved" };
export const PRIORITIES: TicketPriority[] = ["high", "medium", "low"];
export const STATUSES: TicketStatus[] = ["open", "in-progress", "resolved"];

type Seed = [id: number, subject: string, tenant: string, category: string, priority: TicketPriority, status: TicketStatus, sla: TicketSla, assignee: string, updated: string, reporter: string, description: string];

const due = (hours: number): TicketSla => ({ state: "due", hours });
const MET: TicketSla = { state: "met" };

const SEEDS: Seed[] = [
  [1054, "Call not connecting to agent", "Ambuja Cements", "Voice Agent", "high", "open", due(2), "Rohit Kumar", "10:24 AM", "tenant-admin@ambuja.com", "Outbound calls are not connecting to the assigned agent since this morning. The call rings but never reaches the AI agent."],
  [1053, "STT delay in longer calls", "Excentra Studio", "STT / TTS", "medium", "in-progress", due(4), "Priya Sharma", "09:47 AM", "ops@excentra.example", "Speech to text lags by several seconds once a call passes ten minutes. Short calls are fine."],
  [1052, "Usage not reflecting in billing", "TaxMedha", "Billing & Usage", "high", "in-progress", due(1), "Anil Ghosh", "09:30 AM", "finance@taxmedha.example", "Minutes used last week do not show on the billing page. The usage page shows them correctly."],
  [1051, "Need help with agent configing", "Glam Queen Bips", "Agent Setup", "medium", "in-progress", due(5), "Rohit Kumar", "Yesterday", "admin@glamqueen.example", "The tenant needs help choosing a voice and a greeting for the first agent. Their script is still to come."],
  [1050, "Model access request (Claude)", "AI for Everyone", "Models & Access", "medium", "open", due(6), "Rohit Kumar", "Yesterday", "admin@aiforeveryone.example", "Requesting access to the Claude model for the training agents. Needs approval and a token limit."],
  [1049, "Call recording not available", "Ambuja Cements", "Recordings", "low", "resolved", MET, "Priya Sharma", "Nov 22", "tenant-admin@ambuja.com", "Recordings for two days were missing from the call log. Storage setting was corrected and recordings restored."],
  [1048, "Add new user - permission issue", "Ananya's Ice-cream", "Users & Access", "low", "resolved", MET, "Anil Ghosh", "Nov 22", "owner@ananya.example", "A new user could not open the reports page. Page access was missing and has been added."],
  [1047, "Telephony number not working", "Annie Beverages", "Telephony / SIP", "high", "resolved", MET, "Rohit Kumar", "Nov 21", "it@annie.example", "The linked number rejected inbound calls. SIP trunk credentials were refreshed."],
  [1046, "Agent greeting plays twice", "Excentra Studio", "Voice Agent", "low", "in-progress", due(8), "Priya Sharma", "Nov 21", "ops@excentra.example", "The greeting repeats at the start of every inbound call."],
  [1045, "Invoice shows wrong tax rate", "TaxMedha", "Billing & Usage", "medium", "open", due(5), "Anil Ghosh", "Nov 20", "finance@taxmedha.example", "The latest invoice applies the wrong tax rate to the platform fee."],
  [1044, "Voice sounds robotic after update", "Annie Beverages", "STT / TTS", "medium", "open", due(7), "Rohit Kumar", "Nov 20", "it@annie.example", "After last week's update the agent voice sounds flat. Call samples have been requested from the tenant."],
  [1043, "Cannot invite second admin", "Glam Queen Bips", "Users & Access", "low", "resolved", MET, "Priya Sharma", "Nov 19", "admin@glamqueen.example", "The invite email never arrived. Mail settings were corrected and the invite sent again."],
  [1042, "Calls drop after 30 seconds", "Ambuja Cements", "Telephony / SIP", "high", "in-progress", due(3), "Anil Ghosh", "Nov 19", "tenant-admin@ambuja.com", "Some inbound calls disconnect at exactly 30 seconds."],
  [1041, "Request for extra model tokens", "AI for Everyone", "Models & Access", "low", "open", due(12), "Priya Sharma", "Nov 18", "admin@aiforeveryone.example", "Asking to raise the monthly token limit for the demo agents."],
  [1040, "Agent does not pick the right language", "Ananya's Ice-cream", "Agent Setup", "medium", "resolved", MET, "Rohit Kumar", "Nov 18", "owner@ananya.example", "Bengali callers were answered in English. Language detection was switched on."],
  [1039, "Recording download fails", "Annie Beverages", "Recordings", "medium", "resolved", MET, "Anil Ghosh", "Nov 17", "it@annie.example", "Download button returned an error for recordings older than a week."],
];

/** "08:24 AM" plus some minutes, for the time of the next message in the sample chat. */
function later(time: string, minutes: number): string {
  const m = /^(\d+):(\d+) (AM|PM)$/.exec(time);
  if (!m) return time;
  const total = (Number(m[1]) % 12) * 60 + Number(m[2]) + (m[3] === "PM" ? 720 : 0) + minutes;
  const h24 = Math.floor(total / 60) % 24;
  return `${String(h24 % 12 || 12).padStart(2, "0")}:${String(total % 60).padStart(2, "0")} ${h24 >= 12 ? "PM" : "AM"}`;
}

function build([n, subject, tenant, category, priority, status, sla, assignee, updated, reportedBy, description]: Seed): SupportTicket {
  // Created the same day as the last update, or the day before for the newest ones.
  const day = updated === "Yesterday" ? "Nov 26" : /^Nov \d+/.test(updated) ? updated : "Nov 27";
  const created = `${day}, 2026, 08:${String(10 + (n % 40)).padStart(2, "0")} AM`;
  const activity: TicketEvent[] = [
    { kind: "created", title: "Ticket created", text: `Ticket #HH-${n} created by ${reportedBy}.`, time: created },
    { kind: "assigned", title: "Assigned", text: `Assigned to ${assignee} (Platform Team).`, time: created },
  ];
  if (status !== "open") activity.push({ kind: "status", status, title: "Status changed", text: `Status changed from "New" to "${STATUS_LABEL[status]}".`, time: updated });
  const start = created.slice(created.lastIndexOf(",") + 2);
  const chat: ChatMessage[] = [
    { from: "tenant", text: description, time: start },
    { from: "support", text: `Hello, this is ${assignee} from the Hi & Hello support team. I have picked up ticket #HH-${n} and I am looking into it now.`, time: later(start, 4) },
  ];
  if (status === "resolved") chat.push({ from: "support", text: "This is sorted now. Please check and let us know if anything is still wrong.", time: later(start, 40) }, { from: "tenant", text: "Checked. It works now, thank you.", time: later(start, 46) });
  const date = updated === "Yesterday" ? "2026-11-26" : /^Nov (\d+)/.test(updated) ? `2026-11-${updated.slice(4).padStart(2, "0")}` : "2026-11-27";
  return {
    id: `HH-${n}`,
    subject,
    tenant,
    category,
    priority,
    status,
    sla,
    assignee,
    updated,
    date,
    created,
    reportedBy,
    description,
    comments: n === 1054 ? [
      { author: "Rohit Kumar", text: "Checked the dialler logs. Calls leave the platform but the agent never answers.", time: "Nov 27, 2026, 10:40 AM" },
      { author: "Ambuja Cements", text: "It started after the weekend. Two campaigns are affected.", time: "Nov 27, 2026, 10:55 AM" },
      { author: "Rohit Kumar", text: "Escalating to telephony. Will update within the hour.", time: "Nov 27, 2026, 11:05 AM" },
    ] : [],
    chat,
    attachments: [SAMPLE_ATTACHMENT],
    activity,
  };
}

export const SUPPORT_TICKETS: SupportTicket[] = SEEDS.map(build);

/** Small repeatable trend lines for the headline cards. */
function trend(start: number, end: number, n: number, wobble: number, phase: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    if (i === n - 1) return end;
    const t = i / (n - 1);
    return Math.round((start + (end - start) * t + Math.sin(i * 1.7 + phase) * wobble) * 100) / 100;
  });
}
export const KPI_TRENDS = {
  total: trend(10, 16, 20, 0.8, 0.3),
  open: trend(4, 4, 20, 0.9, 1.2),
  inProgress: trend(2, 4, 20, 0.7, 2.1),
  resolved: trend(1, 5, 20, 0.7, 3.6),
};
