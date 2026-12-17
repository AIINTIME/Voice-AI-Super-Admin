"use client";

import { useEffect, useMemo, useState } from "react";
import { PhoneCall } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Modal } from "@/app/components/modal";
import { TopBar } from "@/app/components/layout/top-bar";
import { PermissionActions } from "@/app/components/permission-actions";
import { TenantTelephonyTable } from "@/app/components/tenant-telephony/tenant-telephony-table";
import { TenantSwitcher, tenantItems } from "@/app/components/tenants/tenant-switcher";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";
import { BlueButton } from "@/app/components/ui/blue-button";
import { MOCK_CARRIERS, seedAllocations, type Allocations } from "@/app/mockup-data/tenant-telephony";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Platform > Tenant Telephony. DESIGN ONLY, with sample data: nothing is read from or written to the server except the real
 * tenant list for the picker. For the picked tenant it shows each carrier, the tenant's numbers on it and how many concurrent
 * calls the tenant may run there. A carrier's total is shared: what all tenants hold never adds up to more than the pool.
 *
 * Edit on a row changes a draft. The top bar's Save changes makes the drafts take effect (here: kept in memory until reload).
 * Discard changes drops them. Switching tenant with unsaved drafts asks first, like Studio Controls.
 */
export default function TenantTelephonyPage() {
  const t = useT();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** Everyone's saved amounts (sample data, in memory). */
  const [allocations, setAllocations] = useState<Allocations>({});
  /** The unsaved numbers of the picked tenant. */
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [savedOnce, setSavedOnce] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [confirm, setConfirm] = useState<{ id: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listTenants()
      .then((list) => {
        if (cancelled) return;
        setTenants(list);
        setAllocations(seedAllocations(list.map((x) => x.id)));
        setTenantId((current) => current || (list[0]?.id ?? ""));
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tenants.loadFailed", "Could not load tenants."))))
      .finally(() => !cancelled && setTenantsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const saved = allocations[tenantId] ?? {};
  const dirty = useMemo(() => Object.entries(drafts).some(([key, value]) => value !== (saved[key] ?? 0)), [drafts, saved]);
  const tenantName = tenants.find((x) => x.id === tenantId)?.name ?? "";

  const setDraft = (key: string, value: number | null) => {
    setSavedOnce(false);
    setDrafts((d) => {
      const next = { ...d };
      if (value === null || value === (saved[key] ?? 0)) delete next[key];
      else next[key] = value;
      return next;
    });
  };

  const discard = () => setDrafts({});

  const save = () => {
    setAllocations((all) => ({ ...all, [tenantId]: { ...(all[tenantId] ?? {}), ...drafts } }));
    setDrafts({});
    setSavedOnce(true);
    setToast({ tone: "success", text: `${t("superAdmin.tenantTelephony.savedFor", "Concurrent calls saved for")} ${tenantName}. ${t("superAdmin.tenantTelephony.sample", "Sample data: nothing was sent to the server.")}` });
  };

  const switchTenant = (id: string) => {
    setDrafts({});
    setSavedOnce(false);
    setTenantId(id);
  };
  const pickTenant = (id: string) => {
    if (id === tenantId) return;
    if (!dirty) return switchTenant(id);
    setConfirm({ id });
  };

  const picker = (
    <TenantSwitcher
      items={tenantItems(tenants, t("superAdmin.tenants.profile.notSet", "Not set"))}
      value={tenantId}
      onChange={pickTenant}
      loading={tenantsLoading}
      label={t("superAdmin.modules.chooseTenant", "Choose a tenant")}
    />
  );

  return (
    <div className="viewport-fit flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("sidebar.nav.tenantTelephony", "Tenant Telephony")}
        subtitle={t("superAdmin.tenantTelephony.subtitle", "Share each carrier's concurrent calls between tenants.")}
        icon={<PhoneCall size={22} strokeWidth={2} />}
        center={picker}
        actions={
          <PermissionActions
            dirty={dirty}
            atDefaults={!dirty}
            savedThisSession={savedOnce && !dirty}
            onReset={discard}
            onSave={save}
            disabled={!tenantId}
            resetLabel={t("superAdmin.tenantTelephony.discard", "Discard changes")}
            resetHint={t("superAdmin.tenantTelephony.discardHint", "Drop the changes that are not saved yet")}
          />
        }
      />
      {error && (
        <p role="alert" className="mx-4 mt-4 rounded-2xl border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
          {error}
        </p>
      )}
      {tenantId ? (
        <section aria-label={t("sidebar.nav.tenantTelephony", "Tenant Telephony")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
          <p className="mb-3 text-[12.5px] text-ink-muted">
            {t("superAdmin.tenantTelephony.designNote", "Design preview with sample data. The pool of each carrier is the Concurrent Calls set on the Telephony page.")}
          </p>
          {/* key: a new tenant starts with no half-typed edit. */}
          <TenantTelephonyTable key={tenantId} carriers={MOCK_CARRIERS} tenantId={tenantId} saved={saved} drafts={drafts} allocations={allocations} onDraft={setDraft} />
        </section>
      ) : (
        <p className="py-12 text-center text-sm text-ink-muted">
          {tenantsLoading ? t("superAdmin.modules.loading", "Loading...") : error ? "" : t("superAdmin.modules.noTenant", "No tenant has signed up yet.")}
        </p>
      )}
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        width="max-w-[480px]"
        title={t("superAdmin.modules.discardTitle", "Discard unsaved changes?")}
        footer={
          <>
            <BlueButton variant="outline" onClick={() => setConfirm(null)}>
              {t("common.cancel", "Cancel")}
            </BlueButton>
            <BlueButton
              variant="danger"
              onClick={() => {
                const next = confirm?.id;
                setConfirm(null);
                if (next) switchTenant(next);
              }}
            >
              {t("superAdmin.modules.discardConfirm", "Discard and switch")}
            </BlueButton>
          </>
        }
      >
        <p className="text-[13.5px] leading-snug text-ink">{t("superAdmin.modules.discard", "You have unsaved changes. If you switch tenant, they are lost.")}</p>
      </Modal>
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
