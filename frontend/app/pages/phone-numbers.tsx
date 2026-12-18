"use client";

import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { Tag } from "@/app/components/agent-studio/controls";
import { FilterSelect, type FilterOption } from "@/app/components/founder/ui";
import { TopBar } from "@/app/components/layout/top-bar";
import { listPhoneNumbers, type PhoneNumberRow } from "@/app/components/phone-numbers/phone-numbers-api";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

const TH = "px-3 py-3.5 text-left text-[13px] font-bold text-ink";
const TD = "px-3 py-3 text-[13.5px] text-ink";

function when(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function price(fee: number | null, currency: string | null): string {
  if (fee === null) return "—";
  return `${currency ?? ""} ${fee.toFixed(2)}`.trim();
}

/** Operations > Phone Numbers. Every number any tenant has — bought from a carrier or added by hand — across the whole
 *  platform, read only. Shows what "Buy Phone Numbers" in the tenant app does not: which carrier account bought it,
 *  the carrier's own reference, what it cost, and when. */
export default function PhoneNumbersPage() {
  const t = useT();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState("all");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [rows, setRows] = useState<PhoneNumberRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listTenants().then((list) => !cancelled && setTenants(list)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(null);
    listPhoneNumbers({ tenantId: tenantId === "all" ? undefined : tenantId, includeDeleted })
      .then((list) => !cancelled && setRows(list))
      .catch((e) => {
        if (cancelled) return;
        setRows([]);
        setError(messageOf(e, t("superAdmin.phoneNumbers.loadFailed", "Could not load phone numbers.")));
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId, includeDeleted, t]);

  const tenantOptions: FilterOption[] = [
    { value: "all", label: t("superAdmin.phoneNumbers.allTenants", "All tenants") },
    ...tenants.map((tn) => ({ value: tn.id, label: tn.name })),
  ];
  const loading = rows === null;
  const list = rows ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.phoneNumbers.title", "Phone Numbers")}
        subtitle={t(
          "superAdmin.phoneNumbers.subtitle",
          "Every number any tenant has, across every carrier — which account bought it, the carrier's reference, what it cost, and when."
        )}
        icon={<Phone size={22} strokeWidth={2} />}
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <FilterSelect value={tenantId} onChange={setTenantId} options={tenantOptions} label={t("superAdmin.phoneNumbers.tenant", "Tenant")} />
            <FilterSelect
              value={includeDeleted ? "yes" : "no"}
              onChange={(v) => setIncludeDeleted(v === "yes")}
              options={[
                { value: "no", label: t("superAdmin.phoneNumbers.activeOnly", "Active only") },
                { value: "yes", label: t("superAdmin.phoneNumbers.includeRemoved", "Include removed") },
              ]}
              label={t("superAdmin.phoneNumbers.showRemoved", "Show removed")}
            />
          </div>

          <section aria-label={t("superAdmin.phoneNumbers.list", "Phone numbers")} className="min-w-0 rounded-[22px] bg-white/90 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
            {loading && <p role="status" className="px-5 py-12 text-center text-[14px] text-ink-muted">{t("superAdmin.phoneNumbers.loading", "Loading phone numbers...")}</p>}
            {error && <p role="alert" className="px-5 py-12 text-center text-[14px] font-semibold text-status-danger-text">{error}</p>}
            {!loading && !error && list.length === 0 && (
              <p className="px-5 py-12 text-center text-[14px] font-semibold text-ink">{t("superAdmin.phoneNumbers.empty", "No phone numbers match these filters.")}</p>
            )}
            {!loading && !error && list.length > 0 && (
              <div className="scrollbar-thin overflow-x-auto">
                <table className="w-full min-w-[920px] border-collapse">
                  <thead>
                    <tr className="border-b border-ink/10">
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.tenant", "Tenant")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.number", "Number")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.label", "Label")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.carrier", "Carrier")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.status", "Status")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.purchased", "Purchased")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.price", "Price")}</th>
                      <th className={TH}>{t("superAdmin.phoneNumbers.col.ref", "Carrier ref")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.id} className="border-b border-ink/5 last:border-0">
                        <td className={TD}>{r.tenant_name}</td>
                        <td className={cn(TD, "font-semibold")}>{r.number}</td>
                        <td className={TD}>{r.label ?? "—"}</td>
                        <td className={TD}>{r.provider ? (r.provider_label ?? r.provider) : "—"}</td>
                        <td className={TD}>
                          {r.deleted_at ? (
                            <Tag tone="danger">{t("superAdmin.phoneNumbers.removed", "Removed")}</Tag>
                          ) : r.enabled ? (
                            <Tag tone="success">{t("superAdmin.phoneNumbers.active", "Active")}</Tag>
                          ) : (
                            <Tag tone="muted">{t("superAdmin.phoneNumbers.disabled", "Disabled")}</Tag>
                          )}
                        </td>
                        <td className={TD}>{when(r.purchased_at)}</td>
                        <td className={TD}>{price(r.purchase_monthly_fee, r.purchase_currency)}</td>
                        <td className={cn(TD, "font-mono text-[12.5px] text-ink-muted")}>{r.provider_ref ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
