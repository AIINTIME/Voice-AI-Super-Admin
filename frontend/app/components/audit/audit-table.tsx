"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Blocks, Building2, Coins, Cpu, Eye, EyeClosed, KeyRound, Plug, ScrollText, SlidersHorizontal, Tag as TagIcon, type LucideIcon } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import type { AuditMeta, AuditRow } from "@/app/components/audit/audit-api";
import { areaStyle, formatLocal, formatUtc, outcomeLabel, outcomeTone } from "@/app/components/audit/audit-view";

const TH = "bg-[#F1F6F3] px-3 py-2.5 [.au-wide_&]:sticky [.au-wide_&]:top-0 [.au-wide_&]:z-[2] text-left text-[13.5px] font-bold text-ink";

/** The icon of each area, beside its name, like the ticket category on Support Tickets. An area the list does not know gets the tag icon. */
const AREA_ICON: Record<string, LucideIcon> = {
  tenant: Building2,
  access: Blocks,
  allocation: SlidersHorizontal,
  tokens: Coins,
  provider: Plug,
  model: Cpu,
  key: KeyRound,
  audit: ScrollText,
};

/** Narrow (the table's own box is under about 1010px: the sidebar takes room as well as the screen) a row is a small card (same cells, regrouped in a grid): the number, the time and the result on top, then what
 *  happened, who, and the area with the View button. Wider, it is a table row. Row 1: seq, when, result. Row 2: what. Row 3: who. Row 4: area, view. */
const CELL = {
  seq: "whitespace-nowrap py-2 pl-4 pr-3 font-medium text-ink-muted [.au-narrow_&]:col-start-1 [.au-narrow_&]:row-start-1 [.au-narrow_&]:p-0 [.au-narrow_&]:text-[14.5px] [.au-narrow_&]:font-semibold",
  when: "px-3 py-2 [.au-narrow_&]:col-start-2 [.au-narrow_&]:row-start-1 [.au-narrow_&]:p-0",
  who: "px-3 py-2 [.au-narrow_&]:col-span-3 [.au-narrow_&]:row-start-3 [.au-narrow_&]:min-w-0 [.au-narrow_&]:p-0",
  what: "px-3 py-2 [.au-narrow_&]:col-span-3 [.au-narrow_&]:row-start-2 [.au-narrow_&]:min-w-0 [.au-narrow_&]:p-0",
  area: "px-3 py-2 [.au-narrow_&]:col-span-2 [.au-narrow_&]:row-start-4 [.au-narrow_&]:min-w-0 [.au-narrow_&]:self-center [.au-narrow_&]:p-0 [.au-narrow_&]:[&>span]:max-w-full [.au-narrow_&]:[&>span]:whitespace-normal",
  result: "px-3 py-2 [.au-narrow_&]:col-start-3 [.au-narrow_&]:row-start-1 [.au-narrow_&]:justify-self-end [.au-narrow_&]:p-0",
  action: "px-3 py-1.5 text-center [.au-narrow_&]:col-start-3 [.au-narrow_&]:row-start-4 [.au-narrow_&]:justify-self-end [.au-narrow_&]:p-0",
};

/** The table's scroll box. It decides from its own width, not the window's, whether the rows are a table or small cards: the sidebar takes
 *  room as well as the screen does, so a window breakpoint would be wrong half the time. It adds au-wide or au-narrow, which the cells' classes read.
 *  It is a keyboard stop only while it really scrolls (a wide table in a narrow box), so a keyboard user can scroll it. */
const TABLE_MIN_WIDTH = 980;
function ScrollRegion({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const check = () => {
      const style = getComputedStyle(el);
      const inner = host.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setWide(inner >= TABLE_MIN_WIDTH);
      setScrolls(el.scrollWidth > el.clientWidth + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(host);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      {...(scrolls ? { tabIndex: 0, role: "region", "aria-label": label } : {})}
      className={`scrollbar-thin px-2 pb-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-violet-500 sm:px-4 sm:pb-2 ${wide ? "au-wide flex-1 [min-height:0] [overflow:auto]" : "au-narrow shrink-0"}`}
    >
      {children}
    </div>
  );
}

function AreaTag({ category, label }: { category: string | null; label: string }) {
  const Icon = (category && AREA_ICON[category]) || TagIcon;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11px] font-semibold max-sm:text-[12.5px] ${areaStyle(category)}`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" className="shrink-0" />
      {label}
    </span>
  );
}

/** The rows, newest first. Each row has one readable sentence; the View button opens everything the log holds about it.
 *  The first column is SL, the serial number: `serialFrom` is the number of the first row shown (so page 2 of 25 starts at 26). Without it the column shows the log's own row number. */
export function AuditTable({ rows, meta, onView, serialFrom }: { rows: AuditRow[]; meta: AuditMeta | null; onView: (row: AuditRow) => void; serialFrom?: number }) {
  const t = useT();
  const { locale } = useLanguage();
  const categoryLabel = new Map((meta?.categories ?? []).map((c) => [c.key, c.label]));

  return (
    <ScrollRegion label={t("superAdmin.audit.tableScroll", "Audit rows, scroll sideways to see every column")}>
      <table role="table" className="w-full border-collapse text-[13.5px] [.au-narrow_&]:block [.au-wide_&]:min-w-[980px] [.au-wide_&]:table-fixed">
        <colgroup className="[.au-narrow_&]:hidden">
          <col className="w-[56px]" />
          <col className="w-[132px]" />
          <col className="w-[184px]" />
          <col />
          <col className="w-[176px]" />
          <col className="w-[88px]" />
          <col className="w-[110px]" />
        </colgroup>
        <thead role="rowgroup" className="[.au-narrow_&]:sr-only">
          <tr role="row">
            <th role="columnheader" scope="col" className={`${TH} rounded-l-xl pl-4`}>{t("superAdmin.audit.col.sl", "SL")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.when", "When")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.who", "Who")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.what", "What happened")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.area", "Area")}</th>
            <th role="columnheader" scope="col" className={TH}>{t("superAdmin.audit.col.result", "Result")}</th>
            <th role="columnheader" scope="col" className={`${TH} rounded-r-xl text-center`}>{t("superAdmin.audit.col.action", "Action")}</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="[.au-narrow_&]:block">
          {rows.map((row, index) => (
            <tr key={row.id} role="row" className="border-b border-[#EDF3EF] align-top text-ink transition-colors last:border-b-0 hover:bg-[#F4FAF7] [.au-narrow_&]:grid [.au-narrow_&]:grid-cols-[auto_minmax(0,1fr)_auto] [.au-narrow_&]:items-start [.au-narrow_&]:gap-x-3 [.au-narrow_&]:gap-y-1.5 [.au-narrow_&]:px-2 [.au-narrow_&]:py-3.5">
              <td role="cell" className={CELL.seq}><span className="[.au-wide_&]:hidden" aria-hidden="true">{t("superAdmin.audit.col.sl", "SL")} </span>{serialFrom === undefined ? row.seq : serialFrom + index}</td>
              <td role="cell" className={CELL.when}>
                <time dateTime={row.occurred_at} title={formatUtc(row.occurred_at)} className="block text-[13px] [.au-wide_&]:leading-snug [.au-narrow_&]:text-[14.5px]">
                  {formatLocal(row.occurred_at, locale)}
                </time>
              </td>
              <td role="cell" className={CELL.who}>
                <span className="block truncate [.au-narrow_&]:text-[15px]" title={row.actor_email}>{row.actor_email}</span>
                {row.is_legacy && <span className="text-[11.5px] [.au-narrow_&]:text-[13px] text-ink-muted">{t("superAdmin.audit.legacy", "Written before the audit upgrade")}</span>}
              </td>
              <td role="cell" className={CELL.what}>
                <span className="line-clamp-2 leading-snug [.au-narrow_&]:line-clamp-3 [.au-narrow_&]:text-[15.5px] [.au-narrow_&]:font-medium" title={row.summary}>
                  {row.summary}
                  {/* Wide: the tenant follows the sentence on the same lines, so a row stays two lines tall. */}
                  {row.tenant_name && <span className="text-[12px] text-ink-muted [.au-narrow_&]:hidden"> · {t("superAdmin.audit.tenant", "Tenant")}: {row.tenant_name}</span>}
                </span>
                {row.tenant_name && <span className="mt-0.5 block text-[12px] [.au-wide_&]:hidden [.au-narrow_&]:text-[13.5px] text-ink-muted">{t("superAdmin.audit.tenant", "Tenant")}: {row.tenant_name}</span>}
              </td>
              <td role="cell" className={CELL.area}><AreaTag category={row.category} label={(row.category && categoryLabel.get(row.category)) || row.category || "-"} /></td>
              <td role="cell" className={CELL.result}><Tag tone={outcomeTone(row.outcome)}>{outcomeLabel(row.outcome)}</Tag></td>
              <td role="cell" className={CELL.action}>
                {/* Same View button as Manage Tenants and Support Tickets. */}
                <button
                  type="button"
                  onClick={() => onView(row)}
                  aria-label={`${t("superAdmin.audit.view", "View")} #${row.seq}`}
                  className="group inline-flex h-10 items-center [@media(pointer:coarse)]:h-11 gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] max-sm:text-[15px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
                >
                  <span className="relative h-4 w-4 shrink-0" aria-hidden="true">
                    <EyeClosed size={16} className="absolute inset-0 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0 max-sm:hidden [@media(pointer:coarse)]:hidden" />
                    <Eye size={16} className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:opacity-100 [@media(pointer:coarse)]:opacity-100" />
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
