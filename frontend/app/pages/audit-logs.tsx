"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, RefreshCw, ScrollText, ShieldCheck } from "lucide-react";
import { useDeepLink } from "@/app/components/layout/deep-link";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { AuditDrawer } from "@/app/components/audit/audit-drawer";
import { AuditFilterBar } from "@/app/components/audit/audit-filters";
import { AuditTable } from "@/app/components/audit/audit-table";
import { exportAuditLog, getAuditMeta, listAuditLogs, verifyAuditLog, type AuditMeta, type AuditRow, type AuditVerify } from "@/app/components/audit/audit-api";
import { AUDIT_PAGE_SIZE, defaultFilters, filtersQuery, verifyMessage, type AuditFilters } from "@/app/components/audit/audit-view";
import { TopBar } from "@/app/components/layout/top-bar";
import { BlueButton } from "@/app/components/ui/blue-button";
import { PaginationBar } from "@/app/components/ui/pagination-bar";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const SEARCH_PAUSE_MS = 350;

/** What the list shows. `key` says which question it answers, so a newer question shows "Loading" until its answer arrives. */
interface ListResult {
  key: string;
  items: AuditRow[];
  hasMore: boolean;
  next: number | null;
  /** The number of rows that match, from the first page. */
  total: number | null;
  error: string | null;
}

type VerifyState = { state: "idle" } | { state: "running" } | { state: "done"; result: AuditVerify } | { state: "error"; text: string };

/**
 * Platform > Audit Logs. Everything the Super Admin did in this application, newest first: tokens and credits, assignments, switching
 * providers on and off, access, settings. It only reads. Nobody can edit or delete a row, and Verify checks that nobody did.
 */
export default function AuditLogsPage() {
  const t = useT();
  /** What the boxes show. */
  const [filters, setFilters] = useState<AuditFilters>(() => defaultFilters());
  /** What the list was asked for. The search box joins it after a short pause; every other filter joins at once. */
  const [applied, setApplied] = useState<AuditFilters>(() => defaultFilters());
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const [meta, setMeta] = useState<AuditMeta | null>(null);
  const [selected, setSelected] = useState<AuditRow | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [verify, setVerify] = useState<VerifyState>({ state: "idle" });
  const [exporting, setExporting] = useState<"csv" | "json" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** The page being looked at, with the question it belongs to: a new question (a filter, a refresh) starts again at page 1. */
  const [pageAt, setPageAt] = useState<{ key: string; page: number }>({ key: "", page: 1 });

  const key = `${filtersQuery(applied)}#${reload}`;
  const loading = result === null || result.key !== key;

  useEffect(() => {
    let cancelled = false;
    getAuditMeta().then((m) => !cancelled && setMeta(m)).catch(() => undefined);
    return () => {
      cancelled = true;
      window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    listAuditLogs(applied)
      .then((page) => !cancelled && setResult({ key, items: page.items, hasMore: page.has_more, next: page.next_before_seq, total: page.total ?? null, error: null }))
      .catch((e) => !cancelled && setResult({ key, items: [], hasMore: false, next: null, total: null, error: messageOf(e, t("superAdmin.audit.loadFailed", "Could not load the audit log.")) }));
    return () => {
      cancelled = true;
    };
  }, [applied, key, t]);

  const change = (next: AuditFilters) => {
    window.clearTimeout(timer.current);
    setFilters(next);
    setApplied(next);
  };

  // Opened from the top search: the words typed there fill this page's search box.
  useDeepLink("q", true, (q) => change({ ...filters, q: q.slice(0, 100) }));

  const typeQuery = (q: string) => {
    setFilters((f) => ({ ...f, q }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setApplied((a) => ({ ...a, q })), SEARCH_PAUSE_MS);
  };

  const goTo = (next: number) => {
    setPageAt({ key, page: next });
    scrollRef.current?.scrollTo({ top: 0 });
  };

  // The log is read 50 rows at a time and shown 20 to a page (AUDIT_PAGE_SIZE). A page that is not read yet (Next on the last read page, or a number typed in the page box) reads as many more as it needs.
  const goToPage = async (target: number) => {
    if (!result) return;
    const from = result;
    const need = target * AUDIT_PAGE_SIZE;
    let items = from.items;
    let hasMore = from.hasMore;
    let next = from.next;
    if (items.length < need && hasMore) {
      setLoadingMore(true);
      setNotice(null);
      try {
        while (items.length < need && hasMore && next !== null) {
          const page = await listAuditLogs(applied, next);
          items = [...items, ...page.items];
          hasMore = page.has_more;
          next = page.next_before_seq;
          if (page.items.length === 0) break;
        }
        setResult((r) => (r && r.key === from.key ? { ...r, items, hasMore, next } : r));
      } catch (e) {
        setNotice(messageOf(e, t("superAdmin.audit.loadFailed", "Could not load the audit log.")));
        return;
      } finally {
        setLoadingMore(false);
      }
    }
    goTo(Math.min(target, Math.max(1, Math.ceil(items.length / AUDIT_PAGE_SIZE))));
  };

  const runVerify = async () => {
    setVerify({ state: "running" });
    try {
      setVerify({ state: "done", result: await verifyAuditLog() });
    } catch (e) {
      setVerify({ state: "error", text: messageOf(e, t("superAdmin.audit.verifyFailed", "Could not check the audit log.")) });
    }
  };

  const runExport = async (format: "csv" | "json") => {
    setExporting(format);
    setNotice(null);
    try {
      const { blob, filename } = await exportAuditLog(applied, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      // The export is itself written to the log, so the list is asked again to show it.
      setReload((n) => n + 1);
    } catch (e) {
      setNotice(messageOf(e, t("superAdmin.audit.exportFailed", "Could not export the audit log.")));
    } finally {
      setExporting(null);
    }
  };

  const showRequest = (requestId: string) => {
    setSelected(null);
    change({ ...filters, requestId });
  };

  const rows = loading ? [] : (result?.items ?? []);
  // The page count is the real one when the server sent the total; the pages that are read so far are only the ones that can be shown.
  const readPages = Math.max(1, Math.ceil(rows.length / AUDIT_PAGE_SIZE));
  const exactTotal = !loading && result?.total != null && result.total >= rows.length ? result.total : undefined;
  const pageCount = readPages;
  const current = Math.min(pageAt.key === key ? pageAt.page : 1, pageCount);
  const pageRows = rows.slice((current - 1) * AUDIT_PAGE_SIZE, current * AUDIT_PAGE_SIZE);
  const error = !loading && result?.error ? result.error : null;

  return (
    <div className="sa-page flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.audit.title", "Audit Logs")}
        subtitle={t("superAdmin.audit.subtitle", "Everything done from the Super Admin: tokens, assignments, access and settings. Rows cannot be changed or deleted.")}
        icon={<ScrollText size={22} strokeWidth={2} />}
        // A phone gets the four buttons as a 2 x 2 grid across the header (short labels for the two exports) instead of four stacked rows.
        rightClassName="w-full sm:w-auto sm:max-w-full sm:shrink-0"
        actions={
          <div className="grid w-full grid-cols-4 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
            <BlueButton variant="outline" className="max-sm:justify-center max-sm:gap-1.5 max-sm:px-1 max-sm:text-[13px]" onClick={() => setReload((n) => n + 1)} disabled={loading} title={t("superAdmin.audit.refreshHint", "Read the log again")}>
              <RefreshCw size={16} aria-hidden="true" className={`max-[399px]:hidden ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} />
              {t("superAdmin.audit.refresh", "Refresh")}
            </BlueButton>
            <BlueButton variant="outline" className="max-sm:justify-center max-sm:gap-1.5 max-sm:px-1 max-sm:text-[13px]" onClick={runVerify} disabled={verify.state === "running"} title={t("superAdmin.audit.verifyHint", "Check that no row was changed or removed")}>
              <ShieldCheck size={16} aria-hidden="true" className="max-[399px]:hidden" />
              {verify.state === "running" ? t("superAdmin.audit.verifying", "Checking...") : t("superAdmin.audit.verify", "Verify")}
            </BlueButton>
            <BlueButton variant="outline" className="max-sm:justify-center max-sm:gap-1.5 max-sm:px-1 max-sm:text-[13px]" onClick={() => runExport("csv")} disabled={exporting !== null} title={t("superAdmin.audit.exportHint", "Download the rows that match the filters")}>
              <Download size={16} aria-hidden="true" className="max-[399px]:hidden" />
              <span aria-hidden="true" className="sm:hidden">{exporting === "csv" ? "..." : t("superAdmin.audit.csvShort", "CSV")}</span>
              <span className="sr-only sm:not-sr-only">{exporting === "csv" ? t("superAdmin.audit.exporting", "Exporting...") : t("superAdmin.audit.exportCsv", "Export CSV")}</span>
            </BlueButton>
            <BlueButton variant="outline" className="max-sm:justify-center max-sm:gap-1.5 max-sm:px-1 max-sm:text-[13px]" onClick={() => runExport("json")} disabled={exporting !== null} title={t("superAdmin.audit.exportHint", "Download the rows that match the filters")}>
              <Download size={16} aria-hidden="true" className="max-[399px]:hidden" />
              <span aria-hidden="true" className="sm:hidden">{exporting === "json" ? "..." : t("superAdmin.audit.jsonShort", "JSON")}</span>
              <span className="sr-only sm:not-sr-only">{exporting === "json" ? t("superAdmin.audit.exporting", "Exporting...") : t("superAdmin.audit.exportJson", "Export JSON")}</span>
            </BlueButton>
          </div>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-3 pt-3 sm:px-4 sm:pb-3 sm:pt-3">
        {/* max-w: on a very wide screen the card stays one readable block, centred, and the table is not stretched edge to edge. */}
        <div className="mx-auto flex min-h-0 w-full max-w-[1760px] flex-1 flex-col gap-3">
          {verify.state === "done" && (
            <div
              role="status"
              className={`flex shrink-0 items-start gap-3 rounded-[18px] px-3.5 py-3 text-[14px] max-sm:text-[15.5px] font-semibold sm:px-5 sm:py-3.5 ${verify.result.ok ? "bg-status-success-bg text-status-success-text" : "bg-status-danger-bg text-status-danger-text"}`}
            >
              {verify.result.ok ? <CheckCircle2 size={20} aria-hidden="true" className="mt-px shrink-0" /> : <AlertTriangle size={20} aria-hidden="true" className="mt-px shrink-0" />}
              <span>{verifyMessage(verify.result)}</span>
            </div>
          )}
          {verify.state === "error" && (
            <div role="alert" className="flex shrink-0 items-start gap-3 rounded-[18px] bg-status-danger-bg px-3.5 py-3 text-[14px] max-sm:text-[15.5px] font-semibold text-status-danger-text sm:px-5 sm:py-3.5">
              <AlertTriangle size={20} aria-hidden="true" className="mt-px shrink-0" />
              <span>{verify.text}</span>
            </div>
          )}
          {notice && (
            <div role="alert" className="shrink-0 rounded-[18px] bg-status-danger-bg px-3.5 py-3 text-[14px] max-sm:text-[15.5px] font-semibold text-status-danger-text sm:px-5 sm:py-3.5">{notice}</div>
          )}

          <section aria-label={t("superAdmin.audit.list", "Audit log")} className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
            {/* Fixed: the filters stay at the top of the card. On a phone or a short window they get their own scroll, so they never push the table out. */}
            <div className="scrollbar-thin shrink-0 border-b border-ink/10 max-sm:pb-1.5 max-sm:max-h-[28dvh] max-sm:overflow-y-auto [@media(max-height:640px)]:max-h-[40dvh] [@media(max-height:640px)]:overflow-y-auto">
              <AuditFilterBar filters={filters} onQuery={typeQuery} onChange={change} meta={meta} />
            </div>

            {/* The one scroll box: only the rows move. */}
            <div ref={scrollRef} className="sa-scroll flex flex-col">
            {loading && <p role="status" className="px-5 py-12 text-center text-[14px] max-sm:text-[16px] text-ink-muted">{t("superAdmin.audit.loading", "Loading the audit log...")}</p>}
            {error && <p role="alert" className="px-5 py-12 text-center text-[14px] max-sm:text-[16px] font-semibold text-status-danger-text">{error}</p>}
            {!loading && !error && rows.length === 0 && (
              <p className="px-5 py-12 text-center text-[14px] max-sm:text-[16px] font-semibold text-ink">{t("superAdmin.audit.empty", "No rows match these filters.")}</p>
            )}
            {rows.length > 0 && <AuditTable rows={pageRows} meta={meta} onView={setSelected} serialFrom={(current - 1) * AUDIT_PAGE_SIZE + 1} />}
            </div>

            {/* Fixed: the count and the page controls stay at the bottom of the card while the rows scroll. Same bar as Support Tickets. */}
            {rows.length > 0 && (
              <div className="shrink-0 rounded-b-[22px] border-t border-ink/10 bg-white/70 px-3 py-2 sm:px-5 sm:py-2">
                <PaginationBar
                  total={rows.length}
                  totalAll={rows.length}
                  page={current}
                  pageSize={AUDIT_PAGE_SIZE}
                  onPage={(n) => void goToPage(n)}
                  more={!!result?.hasMore}
                  onMore={() => void goToPage(current + 1)}
                  exactTotal={exactTotal}
                  busy={loadingMore}
                  noun={t("superAdmin.audit.rowsNoun", "rows")}
                  label={t("superAdmin.audit.pagination", "Audit log pages")}
                />
              </div>
            )}
          </section>
        </div>
      </div>

      <AuditDrawer row={selected} meta={meta} onClose={() => setSelected(null)} onRequest={showRequest} />
    </div>
  );
}
