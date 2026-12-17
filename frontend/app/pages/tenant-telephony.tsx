"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PhoneCall, PowerOff } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Modal } from "@/app/components/modal";
import { TopBar } from "@/app/components/layout/top-bar";
import { PermissionActions } from "@/app/components/permission-actions";
import { TenantTelephonyTable } from "@/app/components/tenant-telephony/tenant-telephony-table";
import { getTenantTelephony, saveTenantTelephony, type TenantTelephony } from "@/app/components/tenant-telephony/tenant-telephony-api";
import { TenantSwitcher, tenantItems } from "@/app/components/tenants/tenant-switcher";
import { listTenants, type Tenant } from "@/app/components/tenants/tenant-api";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";
import { BlueButton } from "@/app/components/ui/blue-button";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Platform > Tenant Telephony. For the picked tenant it shows each telephony carrier, the tenant's phone numbers on it (from
 * phone_numbers) and how many concurrent calls the tenant may run there (sa_tenant_concurrent_calls). A carrier's total is the
 * Concurrent Calls set on the Telephony page. It is shared: what all tenants hold never adds up to more than that, and the server
 * refuses a save that does not fit.
 *
 * Edit on a row changes a draft. Save changes sends every changed carrier in one request: all are saved or none. Discard changes
 * drops the drafts. Switching tenant with unsaved drafts asks first, like Studio Controls. Only an Active tenant can be changed.
 */
export default function TenantTelephonyPage() {
  const t = useT();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [tenantId, setTenantId] = useState("");
  /** What the server holds for the picked tenant. Null while it loads. */
  const [server, setServer] = useState<TenantTelephony | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The unsaved numbers of the picked tenant, by carrier id. */
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [confirm, setConfirm] = useState<{ id: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listTenants()
      .then((list) => {
        if (cancelled) return;
        setTenants(list);
        setTenantId((current) => current || (list[0]?.id ?? ""));
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tenants.loadFailed", "Could not load tenants."))))
      .finally(() => !cancelled && setTenantsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [t]);

  const load = useCallback(
    (id: string) => {
      setLoading(true);
      return getTenantTelephony(id)
        .then((data) => {
          setServer(data);
          setError(null);
        })
        .catch((e) => setError(messageOf(e, t("superAdmin.tenantTelephony.loadFailed", "Could not load the telephony carriers of this tenant."))))
        .finally(() => setLoading(false));
    },
    [t]
  );

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    setServer(null);
    setLoading(true);
    getTenantTelephony(tenantId)
      .then((data) => {
        if (cancelled) return;
        setServer(data);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageOf(e, t("superAdmin.tenantTelephony.loadFailed", "Could not load the telephony carriers of this tenant."))))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tenantId, t]);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const carriers = server?.carriers ?? [];
  const changed = useMemo(
    () => carriers.filter((c) => drafts[c.provider_id] !== undefined && drafts[c.provider_id] !== c.allowed),
    [carriers, drafts]
  );
  const dirty = changed.length > 0;
  const inactive = !!server && server.tenant_status !== "active";
  const tenantName = tenants.find((x) => x.id === tenantId)?.name ?? "";

  const setDraft = (providerId: string, value: number) => {
    setSavedOnce(false);
    const saved = carriers.find((c) => c.provider_id === providerId)?.allowed;
    setDrafts((d) => {
      const next = { ...d };
      if (value === saved) delete next[providerId];
      else next[providerId] = value;
      return next;
    });
  };

  const discard = () => setDrafts({});

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const next = await saveTenantTelephony(
        tenantId,
        changed.map((c) => ({ provider_id: c.provider_id, concurrent_calls: drafts[c.provider_id] }))
      );
      setServer(next);
      setDrafts({});
      setSavedOnce(true);
      setToast({ tone: "success", text: `${t("superAdmin.tenantTelephony.savedFor", "Concurrent calls saved for")} ${tenantName}.` });
    } catch (e) {
      // Refused (for example, the pool changed while this page was open): the drafts stay, and the numbers are read again.
      setToast({ tone: "error", text: messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")) });
      void load(tenantId);
    } finally {
      setSaving(false);
    }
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
            onSave={() => void save()}
            disabled={!tenantId || !server || inactive || saving}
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
      {inactive && (
        <div role="status" className="mx-4 mt-4 flex items-start gap-2.5 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3 text-[13px] leading-snug text-ink">
          <PowerOff size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
          <span>{t("superAdmin.tenantTelephony.inactiveNotice", "Concurrent calls can be changed only while the tenant is Active. Set it to Active in Manage Tenants first.")}</span>
        </div>
      )}
      {tenantId ? (
        <section aria-label={t("sidebar.nav.tenantTelephony", "Tenant Telephony")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
          <p className="mb-3 text-[12.5px] text-ink-muted">
            {t("superAdmin.tenantTelephony.note", "The pool of each carrier is the Concurrent Calls set on the Telephony page. What all tenants hold never adds up to more than the pool.")}
          </p>
          {server ? (
            /* key: a new tenant starts with no half-typed edit. */
            <TenantTelephonyTable key={tenantId} carriers={carriers} drafts={drafts} onDraft={setDraft} disabled={inactive || saving} />
          ) : (
            <p className="py-12 text-center text-sm text-ink-muted">{loading ? t("superAdmin.modules.loading", "Loading...") : ""}</p>
          )}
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
