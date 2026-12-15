"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { usePresence } from "@/app/common/lib/use-presence";
import { Portal } from "@/app/components/ui/portal";
import { FOOTER_BUTTONS_MOBILE } from "@/app/components/ui/footer-layout";

/** How long the closing slide runs. Keep it equal to the `drawer-out` duration in styles.css. */
const DRAWER_CLOSE_MS = 300;

interface DrawerContent {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

/** A side panel that slides in from the right and slides back out when it closes. While it slides out it keeps showing
 *  what it showed when it was open, because the page usually clears its data the moment the panel is told to close. */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  width = "w-[520px]",
  headerActions,
  footer,
  glass = false,
  icon,
  children,
}: {
  open: boolean;
  /** Pinned under the scrolling body, for the buttons of a form. */
  footer?: React.ReactNode;
  onClose: () => void;
  /** The look of the page header: a curved panel, a tinted glass header with an icon tile and a matching glass footer. */
  glass?: boolean;
  /** The icon tile beside the title. Used with `glass`. */
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  width?: string;
  /** Rendered in the top-right corner, to the left of the close button — e.g. a Download action. */
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  const present = usePresence(open, DRAWER_CLOSE_MS);

  // The last content seen while open, shown again during the closing slide.
  const lastOpen = useRef<DrawerContent>({ title, subtitle, headerActions, children });
  useEffect(() => {
    if (open) lastOpen.current = { title, subtitle, headerActions, children };
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!present) return null;

  // eslint-disable-next-line react-hooks/refs -- while closing, the parent has already cleared its data, so the panel shows the content it had when it was open
  const shown: DrawerContent = open ? { title, subtitle, headerActions, children } : lastOpen.current;

  return (
    <Portal>
    <div className={cn("fixed inset-0 z-40 flex justify-end", !open && "pointer-events-none")}>
      <div
        data-state={open ? "open" : "closed"}
        className="drawer-backdrop absolute inset-0 bg-black/45"
        onClick={onClose}
      />
      <div
        data-state={open ? "open" : "closed"}
        aria-hidden={!open}
        className={cn(
          "drawer-panel relative flex h-screen h-dvh max-h-screen max-h-dvh flex-col shadow-glass-lg backdrop-blur-2xl",
          glass ? "overflow-clip bg-[linear-gradient(180deg,#f4fbf7_0%,#eaf5ef_100%)] sm:rounded-l-[12px]" : "border-l border-white bg-[#f7faff]/95",
          width
        )}
      >
        <div className={cn("flex shrink-0 justify-between", glass ? "relative z-10 items-center gap-3 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-y-2 border-b border-[#b9dcc9] bg-[linear-gradient(180deg,#eef9f3_0%,#d3ecdf_100%)] px-4 py-3.5 shadow-[0_10px_22px_-14px_rgba(41,123,85,0.45)] sm:px-6 sm:py-4" : "items-start border-b border-ink/10 px-6 py-4")}>
          {glass && icon && (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center max-sm:col-start-1 max-sm:row-start-1 rounded-2xl border border-white/50 bg-gradient-accent text-white shadow-[0_8px_18px_rgba(41,123,85,0.3),inset_0_1px_0_rgba(255,255,255,0.4)] max-sm:h-10 max-sm:w-10">{icon}</span>
          )}
          <div className={cn(glass && "min-w-0 flex-1 max-sm:contents")}>
            <h2 className={cn("font-display text-lg font-bold leading-[1.4] max-sm:text-xl tracking-tight", "text-ink", glass && "max-sm:col-start-2 max-sm:row-start-1 max-sm:flex max-sm:min-h-10 max-sm:min-w-0 max-sm:items-center")}>
              {shown.title}
            </h2>
            {shown.subtitle && (
              <p className={cn("text-xs max-sm:text-[14.5px]", "text-ink-muted", glass && "max-sm:col-span-3 max-sm:row-start-2 max-sm:leading-snug")}>
                {shown.subtitle}
              </p>
            )}
          </div>
          <div className={cn("flex shrink-0 items-center gap-1.5", glass && "max-sm:col-start-3 max-sm:row-start-1")}>
            {shown.headerActions}
            {/* Same round button as the clear button of the date filter: a red ring on hover and the cross turns a quarter. */}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("ui.drawer.close", "Close")}
              className="group glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-transparent text-ink max-sm:border-[#ef4444]/45 max-sm:text-[#dc2626] transition-[border-color,box-shadow,opacity] duration-200 hover:border-red-500 hover:text-red-600 focus-visible:border-red-500"
            >
              <X size={18} strokeWidth={2.4} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:rotate-90 group-focus-visible:rotate-90 motion-reduce:transition-none" />
            </button>
          </div>
          {glass && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-[3px] bg-[linear-gradient(90deg,#297B55,#2DB46E_60%,rgba(45,180,110,0.15))]" />}
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {shown.children}
        </div>
        {footer && (
          <div
            className={cn(
              "flex shrink-0 items-center justify-between gap-2.5 px-4 py-4 sm:px-6 [&>button:only-child]:ml-auto pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]", FOOTER_BUTTONS_MOBILE,
              glass
                ? "relative z-10 border-t-2 border-t-[#2B9561]/70 bg-[linear-gradient(180deg,#ffffff_0%,#f6faf8_100%)] shadow-[0_-12px_26px_-16px_rgba(41,123,85,0.4)]"
                : "border-t border-ink/10"
            )}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
