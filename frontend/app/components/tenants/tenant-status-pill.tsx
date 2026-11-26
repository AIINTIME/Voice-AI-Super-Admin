import { cn } from "@/app/common/lib/utils";
import { TENANT_DB_STATUS_LABEL, type TenantDbStatus } from "@/app/components/tenants/tenant-api";

/** Fill, border and text for each status. Green is live, amber is waiting, red is blocked. */
export const STATUS_CLASS: Record<TenantDbStatus, string> = {
  active: "border-[#7FD1A3] bg-[#DFF4E8] text-[#1B7A47]",
  onboarding: "border-[#F2C46D] bg-[#FDF1D6] text-[#9A5B00]",
  suspended: "border-[#F0A3A3] bg-[#FBE1E1] text-[#B42318]",
};

/** A tenant's status as a read only pill. The label always says it, so colour is never the only signal. */
export function TenantStatusPill({ status }: { status: TenantDbStatus }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold", STATUS_CLASS[status])}>
      {TENANT_DB_STATUS_LABEL[status]}
    </span>
  );
}
