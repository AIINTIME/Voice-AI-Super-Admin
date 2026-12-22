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
  centerEnd,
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
  /** Puts the `center` control at the right end of the header instead of beside the title, with no divider. */
  centerEnd?: boolean;
}) {
  return (
    <header className="glass-header fade-in relative z-30 shrink-0 px-3 py-2.5 sm:px-[22px] sm:py-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:gap-x-6 sm:gap-y-3">
        {/* Phone: icon, title and a short description (up to two lines, so it is never cut mid-sentence) in a compact row. With nothing but a small action beside it, the action shares the row (left grows from a small basis);
            with a picker or filters, the title takes its own row and those follow in a second compact row. */}
        <div className={cn("grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 sm:min-w-[min(260px,100%)] sm:gap-x-4", center ? "shrink max-sm:basis-full" : "flex-1 max-sm:basis-[9.5rem]")}>
          {/* The icon tile and the title share the first row and are centred on each other, on every page. The description sits under the title, in the same column. */}
          <span className="glass-tile col-start-1 row-start-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl max-sm:[&_svg]:h-[18px] max-sm:[&_svg]:w-[18px] sm:h-[52px] sm:w-[52px] sm:rounded-2xl shadow-[0_10px_24px_rgba(41,123,85,0.18),inset_0_1px_0_#fff]">
            {icon ?? <LayoutDashboard size={22} strokeWidth={2} />}
          </span>
          <div className="col-start-2 row-start-1 min-w-0">
            {breadcrumb && <div className="[&_nav]:gap-2 [&_nav]:pl-0 [&_nav]:text-[13px] max-sm:[&_nav]:text-[12px] [&_svg]:h-[14px] [&_svg]:w-[14px] sm:mb-0.5">{breadcrumb}</div>}
            <h1 className="font-display text-[19px] font-bold leading-[1.15] tracking-[-0.03em] text-ink sm:text-[30px] sm:leading-[1.1]">
              {title}
            </h1>
          </div>
          {subtitle && <p title={subtitle} className="col-start-2 row-start-2 line-clamp-2 text-[12px] leading-snug text-ink-muted max-sm:mt-0.5 sm:-mt-1 sm:line-clamp-none sm:text-[13.5px]">{subtitle}</p>}
        </div>
        {center && (
          <>
            {/* A thin divider between the title and the picker, which then takes all the width that is left (or, with centerEnd, sits at the right end). */}
            {!centerEnd && <span className="hidden h-10 w-px shrink-0 bg-ink/15 lg:block" aria-hidden="true" />}
            <div className={cn("flex min-w-0 flex-1 items-stretch max-sm:basis-[8rem] sm:min-w-[min(300px,100%)]", centerEnd && "justify-end")}>{center}</div>
          </>
        )}
        {(actions || children) && (
          <div className={cn("flex flex-wrap items-center gap-2 sm:gap-2.5", rightClassName ?? "max-w-full shrink-0 max-sm:ml-auto")}>
            {actions}
            {children}
          </div>
        )}
      </div>
    </header>
  );
}
