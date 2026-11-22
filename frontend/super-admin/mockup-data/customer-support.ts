/**
 * Super Admin > Customer Support: the tickets raised by admins. Import as "@/super-admin/mockup-data/customer-support".
 *
 * Frontend design only. Every ticket, admin and team member below is made up, and nothing is read from a server. Times
 * are set relative to when the page loads, so "today" and "last 7 days" always have sample tickets. Replace with an API
 * call when the backend exists; the types live in super-admin/customer-support/types.ts.
 * Do not put real customer details or phone numbers in this data.
 */
import type { SupportTicket, TicketCategory, TicketNote, TicketPriority, TicketStatus } from "@/super-admin/components/customer-support/types";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

/** [from, author, body, hours ago] */
type NoteSeed = ["admin" | "support", string, string, number];

interface Seed {
  number: number;
  subject: string;
  problem: string;
  adminId: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  /** Hours ago it was raised. */
  raised: number;
  /** Hours ago it last changed. Defaults to the time of the latest note, or when it was raised. */
  updated?: number;
  attachments?: { name: string; sizeBytes: number }[];
  notes?: NoteSeed[];
}

function build(seed: Seed): SupportTicket {
  const id = `tkt-${seed.number}`;
  const notes: TicketNote[] = (seed.notes ?? []).map(([from, author, body, h], i) => ({
    id: `${id}-n${i + 1}`,
    author,
    from,
    body,
    createdAt: hoursAgo(h),
  }));
  // Last change: the explicit time if given, else the newest note, else the day it was raised.
  const newestNote = (seed.notes ?? []).reduce((least, n) => Math.min(least, n[3]), seed.raised);
  return {
    id,
    number: seed.number,
    subject: seed.subject,
    problem: seed.problem,
    adminId: seed.adminId,
    category: seed.category,
    priority: seed.priority,
    status: seed.status,
    createdAt: hoursAgo(seed.raised),
    updatedAt: hoursAgo(seed.updated ?? newestNote),
    attachments: seed.attachments ?? [],
    notes,
  };
}

export const SAMPLE_TICKETS: SupportTicket[] = [
  build({
    number: 1042,
    subject: "Outbound campaign stops after the first batch",
    problem:
      "Our evening campaign dialled the first batch and then stopped. The remaining contacts show as pending and no calls are placed. It worked yesterday with the same agent and the same contact list.",
    adminId: "adm-1",
    category: "bug",
    priority: "urgent",
    status: "open",
    raised: 2,
    updated: 1,
    attachments: [{ name: "campaign-screenshot.png", sizeBytes: 412_000 }],
    notes: [["admin", "Aarav Menon", "It happens on every campaign since this morning, not just this one.", 1]],
  }),
  build({
    number: 1041,
    subject: "Invoice shows usage for a number we released",
    problem: "The latest invoice still charges rental for a phone number we released last month. Please check the usage lines and correct the invoice.",
    adminId: "adm-2",
    category: "billing",
    priority: "high",
    status: "in-progress",
    raised: 30,
    updated: 19,
    attachments: [{ name: "invoice-extract.pdf", sizeBytes: 188_000 }],
    notes: [
      ["support", "Meera Iyer", "Thanks. We found the issue and billing is reissuing the invoice. You will get it within two working days.", 19],
    ],
  }),
  build({
    number: 1040,
    subject: "Agent mispronounces product names in Hindi",
    problem: "Our voice agent says several product names wrongly when it speaks Hindi. Customers have noticed. English calls are fine.",
    adminId: "adm-1",
    category: "agent-quality",
    priority: "medium",
    status: "waiting-on-client",
    raised: 52,
    updated: 40,
    notes: [
      ["support", "Kabir Sen", "Can you share five call IDs where this happened? We will add the names to the pronunciation list.", 40],
    ],
  }),
  build({
    number: 1039,
    subject: "Export call transcripts as PDF",
    problem: "We need to send call transcripts to our compliance team. A PDF export from the call detail view would save us a lot of copy and paste.",
    adminId: "adm-4",
    category: "feature-request",
    priority: "low",
    status: "open",
    raised: 75,
  }),
  build({
    number: 1038,
    subject: "Recordings do not play for calls older than a week",
    problem: "Call recordings from the last few days play fine. Anything older than about a week shows a player that never loads.",
    adminId: "adm-3",
    category: "bug",
    priority: "high",
    status: "in-progress",
    raised: 98,
    updated: 61,
    attachments: [{ name: "console-log.txt", sizeBytes: 9_400 }],
  }),
  build({
    number: 1037,
    subject: "How do we add a second admin user?",
    problem: "We want a colleague to manage campaigns with us. We could not find where to invite another admin.",
    adminId: "adm-2",
    category: "general",
    priority: "medium",
    status: "resolved",
    raised: 120,
    updated: 100,
    notes: [["support", "Meera Iyer", "Admin invites are handled by us for now. We have sent the invite to your colleague's email on file.", 100]],
  }),
  build({
    number: 1036,
    subject: "SIP trunk registration drops every few minutes",
    problem:
      "Our SIP trunk registers, then drops after a few minutes and re-registers. Calls placed during the gap fail. We changed nothing on our side.",
    adminId: "adm-4",
    category: "bug",
    priority: "urgent",
    status: "in-progress",
    raised: 140,
    updated: 109,
    attachments: [{ name: "sip-trace.zip", sizeBytes: 2_300_000 }],
    notes: [
      ["support", "Kabir Sen", "We have raised this with the carrier and will update you here.", 109],
    ],
  }),
  build({
    number: 1035,
    subject: "Need a GST invoice copy for last month",
    problem: "Please send a GST invoice copy for last month. Our accounts team needs it for filing.",
    adminId: "adm-1",
    category: "billing",
    priority: "low",
    status: "closed",
    raised: 200,
    updated: 150,
    notes: [["support", "Meera Iyer", "The invoice copy has been sent to the billing contact on your account.", 190]],
  }),
  build({
    number: 1034,
    subject: "Agent keeps talking over the customer",
    problem: "On a few calls the agent starts a new sentence while the customer is still speaking. It happens most when customers pause mid-sentence.",
    adminId: "adm-3",
    category: "agent-quality",
    priority: "high",
    status: "open",
    raised: 6,
  }),
  build({
    number: 1033,
    subject: "Question about the data retention period",
    problem: "How long are call recordings and transcripts kept? Our policy requires 90 days and then deletion.",
    adminId: "adm-4",
    category: "general",
    priority: "low",
    status: "waiting-on-client",
    raised: 260,
    updated: 240,
    notes: [["support", "Tanvi Rao", "Retention is set per workspace. Please confirm the period you want and we will apply it.", 240]],
  }),
  build({
    number: 1032,
    subject: "Contacts CSV import rejects valid rows",
    problem: "Our CSV import says several rows are invalid, but the rows look the same as the ones that passed. The file has about the same columns as last time.",
    adminId: "adm-2",
    category: "bug",
    priority: "medium",
    status: "resolved",
    raised: 310,
    updated: 280,
    attachments: [{ name: "contacts-sample.csv", sizeBytes: 6_100 }],
    notes: [
      ["support", "Tanvi Rao", "Fixed. Please try the import again.", 280],
    ],
  }),
  build({
    number: 1031,
    subject: "Account paused. Is our data kept?",
    problem: "We have paused our account for now. Please confirm our agents, contacts and call history are kept while it is paused.",
    adminId: "adm-5",
    category: "general",
    priority: "low",
    status: "closed",
    raised: 700,
    updated: 690,
    notes: [["support", "Meera Iyer", "Yes. Data is kept while the account is paused and is available when you reactivate.", 690]],
  }),
  build({
    number: 1030,
    subject: "Add Slack alerts for failed calls",
    problem: "We would like a Slack message when a campaign has many failed calls in a row, so we can react before the campaign ends.",
    adminId: "adm-1",
    category: "feature-request",
    priority: "medium",
    status: "open",
    raised: 360,
  }),
  build({
    number: 1029,
    subject: "Credits not added after top-up",
    problem: "We topped up credits yesterday and the payment went through, but the balance on the Billing tab has not changed.",
    adminId: "adm-3",
    category: "billing",
    priority: "medium",
    status: "in-progress",
    raised: 410,
    updated: 395,
  }),
];
