import { cn } from "@/app/common/lib/utils";
import { TENANT_DB_STATUS_LABEL, TENANT_DB_STATUS_TONE, type TenantDbStatus } from "@/app/components/tenants/tenant-api";

const TONE_CLASS = {
  success: "bg-status-success-bg text-status-success-text",
  warning: "bg-status-warning-bg text-status-warning-text",
  danger: "bg-status-danger-bg text-status-danger-text",
  neutral: "bg-ink/5 text-ink-muted",
  info: "bg-accent-blue-50 text-accent-blue-700",
} as const;

/** A tenant's status as a read only pill. The label always says it, so colour is never the only signal. */
export function TenantStatusPill({ status }: { status: TenantDbStatus }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium", TONE_CLASS[TENANT_DB_STATUS_TONE[status]])}>
      {TENANT_DB_STATUS_LABEL[status]}
    </span>
  );
}
