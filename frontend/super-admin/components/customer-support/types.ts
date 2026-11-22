import type { TicketCategory, TicketPriority, TicketStatus } from "@/super-admin/mockup-data/support";

export type { TicketCategory, TicketPriority, TicketStatus };

/** A note on a ticket. The problem the admin reported is `SupportTicket.problem`; notes are the conversation after it. */
export interface TicketNote {
  id: string;
  author: string;
  /** Who wrote it: the admin who raised the ticket, or the support team. */
  from: "admin" | "support";
  body: string;
  createdAt: string;
}

export interface TicketAttachment {
  name: string;
  sizeBytes: number;
}

/** A support ticket raised by an admin. Sample data only: nothing is read from or saved to a server. */
export interface SupportTicket {
  id: string;
  number: number;
  subject: string;
  /** What went wrong, in the admin's words. */
  problem: string;
  /** The admin who raised it (an id from the sample admins). */
  adminId: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  attachments: TicketAttachment[];
  notes: TicketNote[];
}

/** Tickets that still need work. */
export const isUnresolved = (status: TicketStatus) => status !== "resolved" && status !== "closed";
