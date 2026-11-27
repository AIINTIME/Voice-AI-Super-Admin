"use client";

import { useState } from "react";
import { Modal } from "@/app/components/modal";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { CATEGORIES, PRIORITIES, PRIORITY_LABEL, type TicketPriority } from "@/app/mockup-data/support-tickets";

export interface NewTicket {
  subject: string;
  tenant: string;
  category: string;
  priority: TicketPriority;
  description: string;
}

const INPUT = "h-11 w-full rounded-xl border border-ink/10 bg-white px-3 text-[14px] text-ink outline-none transition-shadow placeholder:text-ink-muted focus-visible:border-[#1E9E5A] focus-visible:shadow-[0_0_0_4px_rgba(30,158,90,0.12)]";

/** A form to log a ticket for a tenant. Sample data: the ticket is added to the list on this page only. */
export function CreateTicketModal({ open, tenants, onClose, onCreate }: { open: boolean; tenants: string[]; onClose: () => void; onCreate: (t: NewTicket) => void }) {
  const t = useT();
  const blank: NewTicket = { subject: "", tenant: tenants[0] ?? "", category: CATEGORIES[0], priority: "medium", description: "" };
  const [form, setForm] = useState<NewTicket>(blank);
  const set = <K extends keyof NewTicket>(k: K, v: NewTicket[K]) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.subject.trim() !== "" && form.tenant !== "" && form.description.trim() !== "";

  const close = () => {
    setForm(blank);
    onClose();
  };
  const submit = () => {
    if (!valid) return;
    onCreate({ ...form, subject: form.subject.trim(), description: form.description.trim() });
    setForm(blank);
  };

  return (
    <Modal
      open={open}
      onClose={close}
      dismissOnOverlay={false}
      title={t("support.tickets.create", "Create Ticket")}
      description={t("support.tickets.createHint", "Log a support request for a tenant.")}
      width="max-w-[560px]"
      footer={
        <>
          <button type="button" onClick={close} className="h-11 rounded-xl border border-ink/10 bg-white px-5 text-[14px] font-semibold text-ink transition-colors hover:border-[#1E9E5A]/50">
            {t("common.cancel", "Cancel")}
          </button>
          <button type="button" onClick={submit} disabled={!valid} className="h-11 rounded-xl bg-[#1E9E5A] px-5 text-[14px] font-semibold text-white shadow-[0_8px_18px_rgba(30,158,90,0.28)] transition-opacity disabled:opacity-45 disabled:shadow-none">
            {t("support.tickets.create", "Create Ticket")}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
          {t("support.tickets.subject", "Subject")}
          <input data-autofocus value={form.subject} onChange={(e) => set("subject", e.target.value)} maxLength={120} placeholder={t("support.tickets.subjectHint", "Short summary of the problem")} className={INPUT} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
            {t("support.tickets.tenant", "Tenant")}
            <select value={form.tenant} onChange={(e) => set("tenant", e.target.value)} className={INPUT}>
              {tenants.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
            {t("support.tickets.category", "Category")}
            <select value={form.category} onChange={(e) => set("category", e.target.value)} className={INPUT}>
              {CATEGORIES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
          {t("support.tickets.priority", "Priority")}
          <select value={form.priority} onChange={(e) => set("priority", e.target.value as TicketPriority)} className={INPUT}>
            {PRIORITIES.map((x) => <option key={x} value={x}>{PRIORITY_LABEL[x]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
          {t("support.tickets.description", "Description")}
          <textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={4} maxLength={1000} placeholder={t("support.tickets.descriptionHint", "What happened, and what did the tenant expect?")} className={cn(INPUT, "h-auto resize-none py-2.5")} />
        </label>
      </div>
    </Modal>
  );
}
