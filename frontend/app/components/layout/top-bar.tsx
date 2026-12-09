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
  sticky = false,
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
  /** Keep the header pinned under the Super Admin top bar while the page scrolls. Only for pages that scroll as one document
   *  (not the viewport-fit pages). The offset is --sa-topbar-h, which the Super Admin frame keeps in step with the bar's real height.
   *  "roomy" pins it only on a window at least 768px wide and 640px tall: on a phone, or a phone turned sideways, a header with a search field and a filter is too tall to keep on screen. */
  sticky?: boolean | "roomy";
}) {
  return (
    <header
      data-sticky-header={sticky ? "" : undefined}
      className={cn(
        "glass-header fade-in relative z-30 shrink-0 px-4 py-4 sm:px-[22px] sm:py-[18px]",
        // sticky replaces relative (both set the position); z-30 stays below the top bar (z-40) so its menus open over the header.
        // A pinned header needs an almost solid face, or the cards scrolling under it show through the title. The two colours are the
        // translucent glass-header as it looks at rest over the page (sampled), so nothing changes at the top of the page.
        sticky === true && "!sticky top-[var(--sa-topbar-h,62px)] !bg-[linear-gradient(180deg,rgba(244,251,247,0.97),rgba(236,247,241,0.97))]",
        sticky === "roomy" && "[@media(min-width:768px)_and_(min-height:640px)]:!sticky [@media(min-width:768px)_and_(min-height:640px)]:top-[var(--sa-topbar-h,62px)] [@media(min-width:768px)_and_(min-height:640px)]:!bg-[linear-gradient(180deg,rgba(244,251,247,0.97),rgba(236,247,241,0.97))]"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className={cn("flex min-w-[min(260px,100%)] items-center gap-4", center ? "shrink" : "flex-1")}>
          <span className="glass-tile flex h-11 w-11 shrink-0 sm:h-[52px] sm:w-[52px] items-center justify-center rounded-2xl shadow-[0_10px_24px_rgba(41,123,85,0.18),inset_0_1px_0_#fff]">
            {icon ?? <LayoutDashboard size={22} strokeWidth={2} />}
          </span>
          <div className="min-w-0">
            {breadcrumb && <div className="mb-0.5 [&_nav]:gap-2 [&_nav]:pl-0 [&_nav]:text-[13px] [&_svg]:h-[14px] [&_svg]:w-[14px]">{breadcrumb}</div>}
            <h1 className="font-display text-[24px] font-bold sm:text-[30px] leading-[1.1] tracking-[-0.03em] text-ink">
              {title}
            </h1>
            {subtitle && <p className="mt-1 text-[13.5px] text-ink-muted">{subtitle}</p>}
          </div>
        </div>
        {center && (
          <>
            {/* A thin divider between the title and the picker, which then takes all the width that is left. */}
            <span className="hidden h-10 w-px shrink-0 bg-ink/15 lg:block" aria-hidden="true" />
            <div className="flex min-w-[min(300px,100%)] flex-1 items-stretch">{center}</div>
          </>
        )}
        <div className={cn("flex items-center gap-2.5", rightClassName ?? "max-w-full shrink-0")}>
          {actions}
          {children}
        </div>
      </div>
    </header>
  );
}
