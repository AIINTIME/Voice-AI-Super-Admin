import type { ReactNode } from "react";
import { LayoutDashboard } from "lucide-react";
import { cn } from "@/app/common/lib/utils";

/** The page header inside the glass shell: icon tile + title/subtitle on the left, page actions on the right.
 *  The account controls (admin picker, language, notifications, account) live in the Super Admin top bar above it. */
export function TopBar({
  title,
  subtitle,
  actions,
  children,
  icon,
  rightClassName,
  breadcrumb,
  center,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** Icon tile shown beside the title. Every Super Admin page passes its own. */
  icon?: ReactNode;
  /** Optional row rendered inside the header, on the right next to the actions (e.g. section tabs). */
  children?: ReactNode;
  /** Replaces the default sizing of the right-hand block (actions + children), e.g. to give section tabs a wider zone. */
  rightClassName?: string;
  /** Optional trail (e.g. Founders > Client Portfolio) shown above the title row. */
  breadcrumb?: ReactNode;
  /** Optional control shown in the middle of the header, between the title and the actions (e.g. the tenant picker). */
  center?: ReactNode;
}) {
  return (
    <header className="glass-header fade-in relative z-30 shrink-0 px-[22px] py-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className={cn("flex min-w-[260px] items-center gap-4", center ? "shrink" : "flex-1")}>
          <span className="glass-tile flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl shadow-[0_10px_24px_rgba(41,123,85,0.18),inset_0_1px_0_#fff]">
            {icon ?? <LayoutDashboard size={22} strokeWidth={2} />}
          </span>
          <div className="min-w-0">
            {breadcrumb && <div className="mb-0.5 [&_nav]:gap-2 [&_nav]:pl-0 [&_nav]:text-[13px] [&_svg]:h-[14px] [&_svg]:w-[14px]">{breadcrumb}</div>}
            <h1 className="font-display text-[30px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">
              {title}
            </h1>
            {subtitle && <p className="mt-1 text-[13.5px] text-ink-muted">{subtitle}</p>}
          </div>
        </div>
        {center && (
          <>
            {/* A thin divider between the title and the picker, which then takes all the width that is left. */}
            <span className="hidden h-10 w-px shrink-0 bg-ink/15 lg:block" aria-hidden="true" />
            <div className="flex min-w-[300px] flex-1 items-stretch">{center}</div>
          </>
        )}
        <div className={cn("flex items-center gap-2.5", rightClassName ?? "shrink-0")}>
          {actions}
          {children}
        </div>
      </div>
    </header>
  );
}
