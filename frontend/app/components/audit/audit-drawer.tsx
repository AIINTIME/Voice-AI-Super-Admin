"use client";

import type { ReactNode } from "react";
import { ArrowRight, ScrollText } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Tag } from "@/app/components/agent-studio/controls";
import type { AuditMeta, AuditRow } from "@/app/components/audit/audit-api";
import { detailLines, formatUtc, outcomeLabel, outcomeTone } from "@/app/components/audit/audit-view";
import { BlueButton } from "@/app/components/ui/blue-button";
import { Drawer } from "@/app/components/ui/drawer";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 text-[12.5px] max-sm:text-[14px] text-ink-muted">{label}</dt>
      <dd className="break-words text-[13.5px] max-sm:text-[16px] max-sm:leading-snug font-medium text-ink">{children}</dd>
    </div>
  );
}

/** One audit row with everything the log holds: who, when, from where, whether it worked, the before and after, and the fingerprint. */
export function AuditDrawer({
  row,
  meta,
  onClose,
  onRequest,
}: {
  row: AuditRow | null;
  meta: AuditMeta | null;
  onClose: () => void;
  /** Show only the lines of this request. */
  onRequest: (requestId: string) => void;
}) {
  const t = useT();
  return (
    <Drawer
      open={!!row}
      glass
      icon={<ScrollText size={22} strokeWidth={2} aria-hidden="true" />}
      onClose={onClose}
      title={row ? `${t("superAdmin.audit.drawer.title", "Audit row")} #${row.seq}` : ""}
      width="w-full sm:w-[640px]"
      footer={
        row?.request_id ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2.5 max-sm:flex-col max-sm:items-stretch">
            <span className="min-w-0 break-all text-[12.5px] max-sm:text-[14.5px] text-ink-muted">{t("superAdmin.audit.drawer.request", "Request")}: {row.request_id}</span>
            <BlueButton variant="outline" onClick={() => row.request_id && onRequest(row.request_id)} className="shrink-0 max-sm:h-11 max-sm:justify-center max-sm:text-[15.5px]">
              {t("superAdmin.audit.drawer.sameRequest", "Show this request only")}
            </BlueButton>
          </div>
        ) : undefined
      }
    >
      {row && <Body row={row} meta={meta} />}
    </Drawer>
  );
}

function Body({ row, meta }: { row: AuditRow; meta: AuditMeta | null }) {
  const t = useT();
  const lines = detailLines(row.details);
  const category = meta?.categories.find((c) => c.key === row.category)?.label ?? row.category ?? "-";
  const target = typeof row.details?.target === "string" ? row.details.target : null;

  return (
    <div className="flex flex-col gap-6 px-4 py-5 sm:px-6">
      <p className="text-[15px] max-sm:text-[17.5px] font-semibold leading-snug text-ink">{row.summary}</p>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 max-sm:gap-y-5 sm:grid-cols-2">
        <Fact label={t("superAdmin.audit.drawer.when", "When (UTC)")}><time dateTime={row.occurred_at}>{formatUtc(row.occurred_at)}</time></Fact>
        <Fact label={t("superAdmin.audit.drawer.result", "Result")}>
          <Tag tone={outcomeTone(row.outcome)}>{outcomeLabel(row.outcome)}</Tag>
          {row.reason && <span className="ml-2 font-normal text-ink-muted">{row.reason}</span>}
        </Fact>
        <Fact label={t("superAdmin.audit.drawer.who", "Who")}>
          {row.actor_email}
          {row.actor_role && <span className="ml-2 font-normal text-ink-muted">({row.actor_role.replace(/_/g, " ")})</span>}
        </Fact>
        <Fact label={t("superAdmin.audit.drawer.tenant", "Tenant")}>
          {row.tenant_name ?? "-"}
          {row.tenant_id && <span className="block break-all text-[12px] max-sm:text-[14px] font-normal text-ink-muted">{row.tenant_id}</span>}
        </Fact>
        <Fact label={t("superAdmin.audit.drawer.area", "Area")}>{category}</Fact>
        <Fact label={t("superAdmin.audit.drawer.action", "Action code")}><code className="text-[12.5px] max-sm:text-[15px] break-all">{row.action}</code></Fact>
        {target && <Fact label={t("superAdmin.audit.drawer.target", "About")}>{target}</Fact>}
        {row.entity_type && (
          <Fact label={t("superAdmin.audit.drawer.record", "Record")}>
            {row.entity_type.replace(/_/g, " ")}
            {row.entity_id && <span className="block break-all text-[12px] max-sm:text-[14px] font-normal text-ink-muted">{row.entity_id}</span>}
          </Fact>
        )}
        <Fact label={t("superAdmin.audit.drawer.ip", "From (IP address)")}>{row.source_ip ?? "-"}</Fact>
        <Fact label={t("superAdmin.audit.drawer.browser", "Browser")}><span className="text-[12.5px] max-sm:text-[14.5px] max-sm:leading-snug">{row.user_agent ?? "-"}</span></Fact>
      </dl>

      {lines.length > 0 && (
        <section aria-label={t("superAdmin.audit.drawer.changes", "What changed")}>
          <h3 className="mb-2 text-[13.5px] max-sm:text-[16.5px] font-bold text-ink">{t("superAdmin.audit.drawer.changes", "What changed")}</h3>
          <ul className="divide-y divide-[#EDF3EF] rounded-xl border border-[#DCEBE2] bg-white/80">
            {lines.map((line, i) => (
              <li key={`${line.label}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13.5px] max-sm:py-3 max-sm:text-[15.5px]">
                <span className="shrink-0 font-semibold text-ink max-sm:w-full sm:w-[190px]">{line.label}</span>
                {line.value !== undefined ? (
                  <span className="min-w-0 break-words text-ink">{line.value}</span>
                ) : (
                  <span className="flex min-w-0 flex-wrap items-center gap-2 text-ink">
                    <span className="rounded-md bg-[#FBE9E9] px-2 py-0.5 text-[#9A2A2A] line-through decoration-[#9A2A2A]/40">{line.before}</span>
                    <ArrowRight size={14} aria-hidden="true" className="text-ink-muted" />
                    <span className="rounded-md bg-[#E3F4EA] px-2 py-0.5 text-[#1B7A47]">{line.after}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(row.old_value || row.new_value) && lines.length === 0 && (
        <section aria-label={t("superAdmin.audit.drawer.values", "Values")}>
          <h3 className="mb-2 text-[13.5px] max-sm:text-[16.5px] font-bold text-ink">{t("superAdmin.audit.drawer.values", "Values")}</h3>
          <p className="text-[13.5px] max-sm:text-[15.5px] text-ink">{row.old_value ?? "-"} <ArrowRight size={14} aria-hidden="true" className="inline text-ink-muted" /> {row.new_value ?? "-"}</p>
        </section>
      )}

      <section aria-label={t("superAdmin.audit.drawer.proof", "Proof it was not changed")} className="rounded-xl bg-[#F1F6F3] px-4 py-3">
        <h3 className="mb-1 text-[13.5px] max-sm:text-[16.5px] font-bold text-ink">{t("superAdmin.audit.drawer.proof", "Proof it was not changed")}</h3>
        <p className="text-[12.5px] max-sm:text-[14.5px] text-ink-muted">{t("superAdmin.audit.drawer.proofHelp", "Each row holds a fingerprint of itself and the row before it. Use Verify on the page to check the whole chain.")}</p>
        <p className="mt-2 break-all font-mono text-[11.5px] max-sm:text-[13px] text-ink">{row.row_hash ?? "-"}</p>
      </section>
    </div>
  );
}
