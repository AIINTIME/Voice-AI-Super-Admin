"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { Modal } from "@/app/components/modal";
import { BlueButton } from "@/app/components/ui/blue-button";
import type { DeleteImpact, DeleteResult, ProviderSettingsApi } from "@/app/components/settings/llm-providers-api";

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Hard delete of one provider. It shows what will go (its key, its models, and the tenants that lose access) and keeps Delete
 * off until the provider's name is typed. Nothing is changed until Delete is pressed, and it cannot be undone.
 */
export function LlmDeleteDialog({
  api,
  provider,
  onClose,
  onDeleted,
}: {
  /** Only the two calls the dialog makes, so speech to text can pass its own. */
  api: Pick<ProviderSettingsApi, "deleteImpact" | "deleteProvider">;
  /** Any provider: the dialog needs only its id and its name. */
  provider: { id: string; display_name: string };
  onClose: () => void;
  onDeleted: (result: DeleteResult) => void;
}) {
  const t = useT();
  const [impact, setImpact] = useState<DeleteImpact | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .deleteImpact(provider.id)
      .then((data) => !cancelled && setImpact(data))
      .catch((e) => !cancelled && setProblem(messageOf(e, t("superAdmin.llms.delete.loadFailed", "Could not work out what this would remove."))));
    return () => {
      cancelled = true;
    };
  }, [api, provider.id, t]);

  const name = provider.display_name;
  const matches = typed.trim() === name;
  // The server refuses some deletes (a tenant still has a model). The button stays off and the reason is shown.
  const blocked = impact?.can_delete === false;

  const remove = async () => {
    if (!matches || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      onDeleted(await api.deleteProvider(provider.id, typed.trim()));
    } catch (e) {
      setProblem(messageOf(e, t("superAdmin.llms.failed", "That did not work. Try again.")));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => (busy ? undefined : onClose())}
      dismissOnOverlay={false}
      width="max-w-[560px]"
      title={`${t("superAdmin.llms.delete.title", "Delete")} ${name}?`}
      footer={
        <>
          <BlueButton variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel", "Cancel")}
          </BlueButton>
          <BlueButton variant="danger" onClick={() => void remove()} disabled={!matches || busy || !impact || blocked}>
            <Trash2 size={15} aria-hidden="true" />
            {busy ? t("superAdmin.llms.delete.deleting", "Deleting...") : t("superAdmin.llms.delete.confirm", "Delete for good")}
          </BlueButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="flex items-start gap-2.5 rounded-xl bg-status-danger-bg px-3.5 py-3 text-[13px] max-sm:text-[16px] leading-snug text-status-danger-text">
          <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            {t("superAdmin.llms.delete.warning", "This cannot be undone. It deletes the provider, its API key, all its models and every tenant's access to them. To get any of it back you must add and allocate it again.")}
          </span>
        </p>

        {!impact && !problem && <p className="text-sm max-sm:text-[16px] text-ink-muted">{t("superAdmin.llms.delete.loading", "Working out what this removes...")}</p>}

        {impact && (
          <div className="flex flex-col gap-3 text-[13px] max-sm:text-[16px] leading-snug text-ink">
            <p>
              <span className="font-semibold">{impact.has_credential ? t("superAdmin.llms.delete.key", "The stored API key") : t("superAdmin.llms.delete.noKey", "No API key is stored")}</span>
              {impact.has_credential ? ` ${t("superAdmin.llms.delete.keyGone", "is deleted.")}` : "."}
            </p>
            <div>
              <p className="font-semibold">
                {impact.model_count} {impact.model_count === 1 ? t("superAdmin.agentStudio.providers.model", "model") : t("superAdmin.agentStudio.providers.models", "models")} {t("superAdmin.llms.delete.deleted", "deleted")}
              </p>
              {impact.model_codes.length > 0 && (
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {impact.model_codes.map((code) => (
                    <li key={code} className="rounded-full bg-ink/10 px-2.5 py-0.5 font-mono text-[11.5px] max-sm:text-[14px] text-ink">
                      {code}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="font-semibold">
                {impact.tenants.length} {impact.tenants.length === 1 ? t("superAdmin.llms.delete.tenant", "tenant") : t("superAdmin.llms.delete.tenants", "tenants")}{" "}
                {blocked ? t("superAdmin.llms.delete.stillHave", "still have these models") : t("superAdmin.llms.delete.lose", "lose access")}
                {impact.allocation_count > 0 ? ` (${impact.allocation_count} ${blocked ? t("superAdmin.llms.delete.allocationsKept", "allocations") : t("superAdmin.llms.delete.allocations", "allocations removed")})` : ""}
              </p>
              {impact.tenants.length > 0 && (
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {impact.tenants.map((tenant) => (
                    <li key={tenant.id} className="rounded-full bg-status-warning-bg px-2.5 py-0.5 text-[11.5px] max-sm:text-[14px] font-medium text-status-warning-text">
                      {tenant.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {impact.tenants.length > 0 && !blocked && (
              <p className="rounded-xl bg-status-warning-bg/70 px-3 py-2 text-[12.5px] max-sm:text-[15px]">
                {t("superAdmin.llms.delete.agents", "Agents of these tenants that use these models will stop working until they are given another model.")}
              </p>
            )}
          </div>
        )}

        {blocked && (
          <p role="alert" className="rounded-xl bg-status-danger-bg px-3 py-2 text-[12.5px] max-sm:text-[15px] leading-snug text-status-danger-text">
            {t("superAdmin.llms.delete.blocked", "This cannot be deleted while tenants still have its models. Remove the models from those tenants first in Studio Controls, or switch the provider off instead.")}
          </p>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] max-sm:text-[15px] font-medium text-ink">
            {t("superAdmin.llms.delete.type", "To confirm, type the provider name:")} <span className="font-mono font-semibold">{name}</span>
          </span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void remove()}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            aria-label={`${t("superAdmin.llms.delete.type", "To confirm, type the provider name:")} ${name}`}
            className="glass-pill h-10 max-sm:h-12 w-full rounded-xl px-3 text-[13px] max-sm:text-[16px] text-ink outline-none disabled:opacity-60"
          />
        </label>

        {problem && (
          <p role="alert" className="rounded-xl bg-status-danger-bg px-3 py-2 text-[12.5px] max-sm:text-[15px] leading-snug text-status-danger-text">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}
