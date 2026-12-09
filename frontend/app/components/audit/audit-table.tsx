"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, EyeClosed } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import type { AuditMeta, AuditRow } from "@/app/components/audit/audit-api";
import { formatLocal, formatUtc, outcomeLabel, outcomeTone } from "@/app/components/audit/audit-view";

const TH = "px-3 py-3.5 text-left text-[13.5px] font-bold text-ink";

/** Below 1024px a row is a small card (same cells, regrouped in a grid): the number, the time and the result on top, then what
 *  happened, who, and the area with the View button. From 1024px up it is a table row. Row 1: seq, when, result. Row 2: what. Row 3: who. Row 4: area, view. */
const CELL = {
  seq: "whitespace-nowrap py-3.5 pl-4 pr-3 font-medium text-ink-muted max-lg:col-start-1 max-lg:row-start-1 max-lg:p-0 max-lg:text-[13px] max-lg:font-semibold",
  when: "px-3 py-3.5 max-lg:col-start-2 max-lg:row-start-1 max-lg:p-0",
  who: "px-3 py-3.5 max-lg:col-span-3 max-lg:row-start-3 max-lg:min-w-0 max-lg:p-0",
  what: "px-3 py-3.5 max-lg:col-span-3 max-lg:row-start-2 max-lg:min-w-0 max-lg:p-0",
  area: "px-3 py-3.5 max-lg:col-span-2 max-lg:row-start-4 max-lg:min-w-0 max-lg:self-center max-lg:p-0 max-lg:[&>span]:max-w-full max-lg:[&>span]:whitespace-normal",
  result: "px-3 py-3.5 max-lg:col-start-3 max-lg:row-start-1 max-lg:justify-self-end max-lg:p-0",
  action: "px-3 py-2.5 text-center max-lg:col-start-3 max-lg:row-start-4 max-lg:justify-self-end max-lg:p-0",
};

/** The table's scroll box. It is a keyboard stop only while it really scrolls (a wide table in a narrow window), so a keyboard user can scroll it. */
function ScrollRegion({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      {...(scrolls ? { tabIndex: 0, role: "region", "aria-label": label } : {})}
      className="px-2 pb-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-violet-500 sm:px-4 sm:pb-4 lg:overflow-x-auto"
    >
      {children}
    </div>
  );
}

/** The rows, newest first. Each row has one readable sentence; the View button opens everything the log holds about it. */
export function AuditTable({ rows, meta, onView }: { rows: AuditRow[]; meta: AuditMeta | null; onView: (row: AuditRow) => void }) {
  const t = useT();
  const { locale } = useLanguage();
  const categoryLabel = new Map((meta?.categories ?? []).map((c) => [c.key, c.label]));

  return (
    <ScrollRegion label={t("superAdmin.audit.tableScroll", "Audit rows, scroll sideways to see every column")}>
      <table role="table" className="w-full border-collapse text-[13.5px] max-lg:block lg:min-w-[980px] lg:table-fixed">
        <colgroup className="max-lg:hidden">
          <col className="w-[64px]" />
          <col className="w-[170px]" />
          <col className="w-[200px]" />
          <col />
          <col className="w-[150px]" />
          <col className="w-[96px]" />
          <col className="w-[110px]" />
        </colgroup>
        <thead role="rowgroup" className="bg-[#F1F6F3] max-lg:sr-only">
          <tr role="row">
            <th role="columnheader" scope="col" className={`${TH} rounded-l-xl pl-4`}>#</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.when", "When")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.who", "Who")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.what", "What happened")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.area", "Area")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.result", "Result")}</th>
            <th role="columnheader" scope="col" className={`${TH} rounded-r-xl text-center`}>{t("superAdmin.audit.col.action", "Action")}</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-lg:block">
          {rows.map((row) => (
            <tr key={row.id} role="row" className="border-b border-[#EDF3EF] align-top text-ink transition-colors last:border-b-0 hover:bg-[#F4FAF7] max-lg:grid max-lg:grid-cols-[auto_minmax(0,1fr)_auto] max-lg:items-start max-lg:gap-x-3 max-lg:gap-y-1.5 max-lg:px-2 max-lg:py-3.5">
              <td role="cell" className={CELL.seq}><span className="lg:hidden" aria-hidden="true">#</span>{row.seq}</td>
              <td role="cell" className={CELL.when}>
                <time dateTime={row.occurred_at} title={formatUtc(row.occurred_at)} className="block text-[13px]">
                  {formatLocal(row.occurred_at, locale)}
                </time>
              </td>
              <td role="cell" className={CELL.who}>
                <span className="block truncate" title={row.actor_email}>{row.actor_email}</span>
                {row.is_legacy && <span className="text-[11.5px] text-ink-muted">{t("superAdmin.audit.legacy", "Written before the audit upgrade")}</span>}
              </td>
              <td role="cell" className={CELL.what}>
                <span className="line-clamp-3" title={row.summary}>{row.summary}</span>
                {row.tenant_name && <span className="mt-0.5 block text-[12px] text-ink-muted">{t("superAdmin.audit.tenant", "Tenant")}: {row.tenant_name}</span>}
              </td>
              <td role="cell" className={CELL.area}><Tag tone="muted">{(row.category && categoryLabel.get(row.category)) || row.category || "-"}</Tag></td>
              <td role="cell" className={CELL.result}><Tag tone={outcomeTone(row.outcome)}>{outcomeLabel(row.outcome)}</Tag></td>
              <td role="cell" className={CELL.action}>
                {/* Same View button as Manage Tenants and Support Tickets. */}
                <button
                  type="button"
                  onClick={() => onView(row)}
                  aria-label={`${t("superAdmin.audit.view", "View")} #${row.seq}`}
                  className="group inline-flex h-10 items-center [@media(pointer:coarse)]:h-11 gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
                >
                  <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                    <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0" />
                    <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                  </span>
                  {t("superAdmin.audit.view", "View")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
