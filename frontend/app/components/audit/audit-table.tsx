"use client";

import { Eye, EyeClosed } from "lucide-react";
import { useLanguage, useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import type { AuditMeta, AuditRow } from "@/app/components/audit/audit-api";
import { formatLocal, formatUtc, outcomeLabel, outcomeTone } from "@/app/components/audit/audit-view";

const TH = "px-3 py-3.5 text-left text-[13.5px] font-bold text-ink";

/** The rows, newest first. Each row has one readable sentence; the View button opens everything the log holds about it. */
export function AuditTable({ rows, meta, onView }: { rows: AuditRow[]; meta: AuditMeta | null; onView: (row: AuditRow) => void }) {
  const t = useT();
  const { locale } = useLanguage();
  const categoryLabel = new Map((meta?.categories ?? []).map((c) => [c.key, c.label]));

  return (
    <div className="overflow-x-auto px-4 pb-4">
      <table className="w-full min-w-[920px] table-fixed border-collapse text-[13.5px]">
        <colgroup>
          <col className="w-[64px]" />
          <col className="w-[170px]" />
          <col className="w-[200px]" />
          <col />
          <col className="w-[150px]" />
          <col className="w-[96px]" />
          <col className="w-[110px]" />
        </colgroup>
        <thead className="bg-[#F1F6F3]">
          <tr>
            <th scope="col" className={`${TH} rounded-l-xl pl-4`}>#</th>
            <th scope="col" className={TH}>{t("superAdmin.audit.col.when", "When")}</th>
            <th scope="col" className={TH}>{t("superAdmin.audit.col.who", "Who")}</th>
            <th scope="col" className={TH}>{t("superAdmin.audit.col.what", "What happened")}</th>
            <th scope="col" className={TH}>{t("superAdmin.audit.col.area", "Area")}</th>
            <th scope="col" className={TH}>{t("superAdmin.audit.col.result", "Result")}</th>
            <th scope="col" className={`${TH} rounded-r-xl text-center`}>{t("superAdmin.audit.col.action", "Action")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-[#EDF3EF] align-top text-ink transition-colors last:border-b-0 hover:bg-[#F4FAF7]">
              <td className="whitespace-nowrap py-3.5 pl-4 pr-3 font-medium text-ink-muted">{row.seq}</td>
              <td className="px-3 py-3.5">
                <time dateTime={row.occurred_at} title={formatUtc(row.occurred_at)} className="block text-[13px]">
                  {formatLocal(row.occurred_at, locale)}
                </time>
              </td>
              <td className="px-3 py-3.5">
                <span className="block truncate" title={row.actor_email}>{row.actor_email}</span>
                {row.is_legacy && <span className="text-[11.5px] text-ink-muted">{t("superAdmin.audit.legacy", "Written before the audit upgrade")}</span>}
              </td>
              <td className="px-3 py-3.5">
                <span className="line-clamp-3" title={row.summary}>{row.summary}</span>
                {row.tenant_name && <span className="mt-0.5 block text-[12px] text-ink-muted">{t("superAdmin.audit.tenant", "Tenant")}: {row.tenant_name}</span>}
              </td>
              <td className="px-3 py-3.5"><Tag tone="muted">{(row.category && categoryLabel.get(row.category)) || row.category || "-"}</Tag></td>
              <td className="px-3 py-3.5"><Tag tone={outcomeTone(row.outcome)}>{outcomeLabel(row.outcome)}</Tag></td>
              <td className="px-3 py-2.5 text-center">
                {/* Same View button as Manage Tenants and Support Tickets. */}
                <button
                  type="button"
                  onClick={() => onView(row)}
                  aria-label={`${t("superAdmin.audit.view", "View")} #${row.seq}`}
                  className="group inline-flex h-10 items-center gap-2 rounded-xl border border-accent-violet-500/25 bg-white/60 px-4 text-[13.5px] font-semibold text-[#345746] transition-all duration-200 hover:-translate-y-px hover:border-accent-violet-500 focus-visible:-translate-y-px"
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
    </div>
  );
}
