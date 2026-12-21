"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import type { ClientDetail } from "@/app/components/founder/client-portfolio-api";
import { formatCount, type DemoFigures, type RecentTicket, type TicketStats } from "@/app/components/founder/client-portfolio-model";
import { ClientDashboard } from "@/app/components/founder/client-portfolio-sections";
import { TenantStatusPill } from "@/app/components/tenants/tenant-status-pill";
import type { Tenant } from "@/app/components/tenants/tenant-api";

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

export const dateOf = (iso: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);

export interface ClientCardProps {
  tenant: Tenant;
  open: boolean;
  onToggle: () => void;
  /** The tenant's ticket counts, or null while the ticket list is loading or failed (see ticketsError). */
  tickets: TicketStats | null;
  ticketsError: string | null;
  ticketsLoading: boolean;
  /** The tenant's newest tickets, for the Support Section. */
  recent: RecentTicket[];
  /** Undefined until the card is first opened. */
  detail: ClientDetail | "loading" | undefined;
  onRetryDetail: () => void;
  onRetryTickets: () => void;
  /** Sample figures, only in Demo data mode. */
  demo?: DemoFigures;
}

/** One client in the All clients list: a summary row that opens into every section (Agent, Credit & Usage, Support, Module Usage, Telephone Provider). */
export function ClientCard({ tenant, open, onToggle, tickets, ticketsError, ticketsLoading, recent, detail, onRetryDetail, onRetryTickets, demo }: ClientCardProps) {
  const t = useT();
  const panelId = useId();
  const created = dateOf(tenant.created_at);
  const d = detail ?? "loading";
  const support = { tickets, ticketsError, ticketsLoading, onRetryTickets, recent };

  return (
    <article className="rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-[22px] px-4 py-3.5 text-left transition-colors hover:bg-[#F4FAF6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E9E5A] sm:px-5"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-accent font-display text-[15px] font-bold text-white" aria-hidden="true">
            {initialsOf(tenant.name)}
          </span>
          <span className="min-w-0 flex-1 basis-[200px]">
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="truncate font-display text-[18px] font-bold tracking-[-0.01em] text-ink">{tenant.name}</span>
              <TenantStatusPill status={tenant.status} />
            </span>
            <span className="mt-0.5 block truncate text-[13px] text-ink-muted">
              {tenant.admin_email ?? t("founder.portfolio.noAdmin", "No admin email")}
              {created && ` · ${t("founder.portfolio.onboarded", "Onboarded")} ${created}`}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold">
            {ticketsLoading ? (
              <span className="rounded-full bg-[#EEF3F0] px-3 py-1 text-ink-muted">{t("founder.portfolio.ticketsLoading", "Tickets...")}</span>
            ) : tickets ? (
              <>
                <span className="rounded-full bg-[#E2EDFD] px-3 py-1 text-[#2F63C0]">{formatCount(tickets.raised)} {tickets.raised === 1 ? t("founder.portfolio.chipRaisedOne", "ticket") : t("founder.portfolio.chipRaised", "tickets")}</span>
                {tickets.active + tickets.pending > 0 && <span className="rounded-full bg-[#FDF1D6] px-3 py-1 text-[#9A5B00]">{formatCount(tickets.active + tickets.pending)} {t("founder.portfolio.chipOpen", "unresolved")}</span>}
              </>
            ) : (
              <span className="rounded-full bg-[#EEF3F0] px-3 py-1 text-ink-muted">{t("founder.portfolio.ticketsUnavailable", "Tickets unavailable")}</span>
            )}
          </span>
          <ChevronDown size={20} aria-hidden="true" className={cn("shrink-0 text-ink-muted transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </h2>

      {open && (
        <div id={panelId} className="rounded-b-[22px] border-t border-[#E3EFE8] bg-[#EAF5EF] p-3 sm:p-4">
          <ClientDashboard detail={d} onRetryDetail={onRetryDetail} demo={demo} {...support} />
        </div>
      )}
    </article>
  );
}
