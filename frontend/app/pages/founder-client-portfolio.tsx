"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, RefreshCw } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { FOUNDER_CLIENT_PORTFOLIO_PATH } from "@/app/common/lib/routes";
import { CLIENT_PORTFOLIO_DEMO as demo, DEMO_TENANTS, demoDetail, demoFigures, demoTickets } from "@/app/mockup-data/client-portfolio-demo";
import { loadClientDetail, type ClientDetail } from "@/app/components/founder/client-portfolio-api";
import { ClientCard } from "@/app/components/founder/client-portfolio-card";
import { formatCount, groupByTenant, recentTickets, ticketStats, type DemoFigures } from "@/app/components/founder/client-portfolio-model";
import { ClientDashboard } from "@/app/components/founder/client-portfolio-sections";
import { TopBar } from "@/app/components/layout/top-bar";
import { FOUNDER_CRUMBS, FounderBreadcrumb } from "@/app/components/super-admin-frame";
import { listTickets, type TicketRow } from "@/app/components/support/ticket-api";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { TenantSwitcher, tenantItems, type SwitcherItem } from "@/app/components/tenants/tenant-switcher";
import { BlueButton } from "@/app/components/ui/blue-button";

/** The support list returns at most this many tickets (backend support/service.py LIST_LIMIT). At the limit, older tickets may be missing. */
const TICKET_LIST_LIMIT = 1000;

/** The picker's id for the overview of every client. */
const ALL = "all";

type Loaded<T> = { reload: number; data: T | null; error: string | null };

const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/**
 * Founder > Client Portfolio. The header picker (the same one as the Tokens, Modules and Support pages) chooses one client, and its
 * Agent, Support, Module Usage and Telephone Provider sections show below. "All clients" shows every client as a closed card instead.
 * Everything comes from existing Super Admin endpoints (see client-portfolio-api.ts). The list and the tickets load once; a client's other
 * numbers load when it is first shown. What the API does not hold is shown as not available, never made up.
 * Demo data: while CLIENT_PORTFOLIO_DEMO is true (app/mockup-data/client-portfolio-demo.ts), every client shows sample figures for a walkthrough, and
 * nothing is read from the Super Admin for them. Set it to false to show live data.
 * Access: the whole app sits behind the Super Admin sign-in (SuperAdminLayout) and every endpoint needs a Super Admin token.
 */
export default function FounderClientPortfolioPage() {
  const t = useT();
  const [reload, setReload] = useState(0);
  const [tenantsState, setTenantsState] = useState<Loaded<Tenant[]> | null>(null);
  const [ticketsState, setTicketsState] = useState<Loaded<TicketRow[]> | null>(null);
  /** The picker's choice: a client id, ALL, or undefined until the person picks (then the first client shows). */
  const [choice, setChoice] = useState<string | undefined>(undefined);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [details, setDetails] = useState<Record<string, ClientDetail | "loading">>({});
  /** Bumped by Refresh. An answer that belongs to an earlier round is dropped. */
  const epoch = useRef(0);
  /** Clients whose detail was asked for in this round, so showing one twice never asks twice. */
  const asked = useRef(new Set<string>());
  /** The clients on show, for the sample figures of a client that is read. */
  const shownRef = useRef<readonly Tenant[]>([]);

  const tenantsLoading = tenantsState === null || tenantsState.reload !== reload;
  const realTicketsLoading = ticketsState === null || ticketsState.reload !== reload;
  // In demo mode the real clients are used when there are some, else the made-up ones, so the walkthrough works with an empty or unreachable backend.
  const realTenants = tenantsLoading ? null : tenantsState.data;
  const tenants = tenantsLoading ? null : demo ? (realTenants && realTenants.length > 0 ? realTenants : DEMO_TENANTS) : realTenants;
  const tenantsError = tenantsLoading || demo ? null : tenantsState.error;
  const demoRows = useMemo(() => (demo && tenants ? demoTickets(tenants) : null), [tenants]);
  const ticketsLoading = demo ? tenantsLoading : realTicketsLoading;
  const tickets = demo ? demoRows : realTicketsLoading ? null : ticketsState.data;
  const ticketsError = demo || realTicketsLoading ? null : ticketsState.error;

  useEffect(() => {
    let cancelled = false;
    listTenants()
      .then((data) => !cancelled && setTenantsState({ reload, data, error: null }))
      .catch((e) => !cancelled && setTenantsState({ reload, data: null, error: messageOf(e, t("founder.portfolio.tenantsFailed", "Could not load the clients.")) }));
    listTickets()
      .then((data) => !cancelled && setTicketsState({ reload, data, error: null }))
      .catch((e) => !cancelled && setTicketsState({ reload, data: null, error: messageOf(e, t("founder.portfolio.ticketsFailed", "Could not load the tickets.")) }));
    return () => {
      cancelled = true;
    };
  }, [reload, t]);

  /** Reads one client's detail. Every answer lands in `details`; an answer from before a Refresh is dropped. */
  const fetchDetail = useCallback((id: string) => {
    const round = epoch.current;
    asked.current.add(id);
    const read = demo
      ? new Promise<ClientDetail>((resolve) => {
          const tenant = shownRef.current.find((x) => x.id === id);
          setTimeout(() => resolve(demoDetail(tenant ?? { id, status: "active" })), 250);
        })
      : loadClientDetail(id);
    void read.then((result) => {
      if (round === epoch.current) setDetails((d) => ({ ...d, [id]: result }));
    });
  }, []);

  /** Retry: show the skeleton again, then read. */
  const retryDetail = (id: string) => {
    setDetails((d) => ({ ...d, [id]: "loading" }));
    fetchDetail(id);
  };

  const toggle = (id: string) => {
    const opening = !open.has(id);
    setOpen((prev) => {
      const next = new Set(prev);
      if (opening) next.add(id);
      else next.delete(id);
      return next;
    });
    // The first opening reads the client; closing and opening again shows what was read.
    if (opening && !asked.current.has(id)) fetchDetail(id);
  };

  const sorted = useMemo(() => [...(tenants ?? [])].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })), [tenants]);
  // Declared before the effect that reads a client, so the list is current when it runs.
  useEffect(() => {
    shownRef.current = sorted;
  }, [sorted]);
  const byTenant = useMemo(() => groupByTenant(tickets ?? []), [tickets]);
  const busy = tenantsLoading || realTicketsLoading;
  const ticketsCapped = (tickets?.length ?? 0) >= TICKET_LIST_LIMIT;

  // What the picker holds: a client that still exists, else the first one. "all" is the overview.
  const pickerValue = choice === ALL || (choice !== undefined && sorted.some((x) => x.id === choice)) ? choice : sorted[0]?.id;
  const picked = pickerValue && pickerValue !== ALL ? sorted.find((x) => x.id === pickerValue) : undefined;
  const pickedId = picked?.id;

  // A client shown on its own is read as soon as it is shown, including the first one the page picks by itself.
  useEffect(() => {
    if (pickedId && !asked.current.has(pickedId)) fetchDetail(pickedId);
  }, [pickedId, fetchDetail]);

  const refresh = () => {
    epoch.current += 1;
    asked.current.clear();
    setDetails({});
    setReload((n) => n + 1);
    // Cards that are open, and the client on show, are read again at once. Others are read when they are next shown.
    const again = picked ? [picked.id] : [...open];
    again.forEach(fetchDetail);
  };

  const items = useMemo<SwitcherItem[]>(
    () => [{ id: ALL, name: t("founder.portfolio.allClients", "All clients"), detail: t("founder.portfolio.everyClient", "Every client, one card each") }, ...tenantItems(sorted, t("superAdmin.tenants.profile.notSet", "Not set"))],
    [sorted, t]
  );

  const detail = picked ? (details[picked.id] ?? "loading") : "loading";
  const retryPicked = () => picked && retryDetail(picked.id);
  const figuresOf = (tenant: Tenant, d: ClientDetail | "loading"): DemoFigures | undefined => (demo ? demoFigures(tenant, d) : undefined);
  const supportProps = { tickets: picked && tickets ? ticketStats(byTenant.get(picked.id) ?? []) : null, ticketsError, ticketsLoading, onRetryTickets: refresh, recent: picked && tickets ? recentTickets(byTenant.get(picked.id) ?? []) : [] };

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        breadcrumb={<FounderBreadcrumb home={false} current={t(`founder.crumb.${FOUNDER_CLIENT_PORTFOLIO_PATH}`, FOUNDER_CRUMBS[FOUNDER_CLIENT_PORTFOLIO_PATH])} />}
        title={t("founder.portfolio.title", "Client Portfolio")}
        subtitle={t("founder.portfolio.subtitle", "Each client at a glance: agents, support, modules and telephone providers.")}
        icon={<Building2 size={24} strokeWidth={2.2} className="text-[#1E9E5A]" />}
        center={<TenantSwitcher items={items} value={pickerValue ?? ALL} onChange={setChoice} loading={tenantsLoading} label={t("founder.portfolio.pickClient", "Choose a client")} />}
        actions={
          <BlueButton variant="outline" onClick={refresh} disabled={busy} title={t("founder.portfolio.refreshHint", "Read every client again")}>
            <RefreshCw size={16} aria-hidden="true" className={busy ? "animate-spin motion-reduce:animate-none" : ""} />
            {t("founder.portfolio.refresh", "Refresh")}
          </BlueButton>
        }
      />
      {/* The one scroll box. */}
      <div className="sa-scroll scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-2.5 sm:px-4 sm:pt-4">
        <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-3">
          {ticketsCapped && (
            <p role="note" className="rounded-xl bg-status-warning-bg px-4 py-2.5 text-[13px] text-status-warning-text">
              {t("founder.portfolio.listCut", "The ticket list is cut at")} {formatCount(TICKET_LIST_LIMIT)}. {t("founder.portfolio.listCutTail", "Older tickets are not counted, so ticket numbers can be low.")}
            </p>
          )}

          {tenantsLoading && (
            <div role="status" aria-busy="true" className="flex flex-col gap-3">
              <span className="sr-only">{t("founder.portfolio.loading", "Loading clients...")}</span>
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[76px] animate-pulse rounded-[22px] bg-white/70 motion-reduce:animate-none" />
              ))}
            </div>
          )}

          {tenantsError && (
            <div role="alert" className="flex flex-col items-center gap-3 rounded-[22px] bg-white/90 px-5 py-12 text-center">
              <p className="text-[15px] font-semibold text-status-danger-text">{tenantsError}</p>
              <BlueButton variant="outline" onClick={refresh}>{t("founder.portfolio.retry", "Try again")}</BlueButton>
            </div>
          )}

          {tenants && sorted.length === 0 && (
            <p className="rounded-[22px] bg-white/90 px-5 py-12 text-center text-[15px] font-semibold text-ink">{t("founder.portfolio.empty", "There are no clients yet.")}</p>
          )}

          {picked && <ClientDashboard key={picked.id} detail={detail} onRetryDetail={retryPicked} demo={figuresOf(picked, detail)} {...supportProps} />}

          {tenants && sorted.length > 0 && pickerValue === ALL && (
            <div className="flex flex-col gap-3">
              {sorted.map((tenant) => (
                <ClientCard
                  key={tenant.id}
                  tenant={tenant}
                  open={open.has(tenant.id)}
                  onToggle={() => toggle(tenant.id)}
                  tickets={tickets ? ticketStats(byTenant.get(tenant.id) ?? []) : null}
                  ticketsError={ticketsError}
                  ticketsLoading={ticketsLoading}
                  recent={tickets ? recentTickets(byTenant.get(tenant.id) ?? []) : []}
                  detail={details[tenant.id]}
                  onRetryDetail={() => retryDetail(tenant.id)}
                  onRetryTickets={refresh}
                  demo={figuresOf(tenant, details[tenant.id] ?? "loading")}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
