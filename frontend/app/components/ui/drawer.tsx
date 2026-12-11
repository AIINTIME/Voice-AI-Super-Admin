"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { usePresence } from "@/app/common/lib/use-presence";
import { Portal } from "@/app/components/ui/portal";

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
  children,
}: {
  open: boolean;
  /** Pinned under the scrolling body, for the buttons of a form. */
  footer?: React.ReactNode;
  onClose: () => void;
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
          "drawer-panel relative flex h-screen h-dvh max-h-screen max-h-dvh flex-col border-l border-white bg-[#f7faff]/95 shadow-glass-lg backdrop-blur-2xl",
          width
        )}
      >
        <div className="flex shrink-0 items-start justify-between border-b border-ink/10 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold leading-[1.4] max-sm:text-xl tracking-tight text-ink">
              {shown.title}
            </h2>
            {shown.subtitle && (
              <p className="text-xs text-ink-muted max-sm:text-[13.5px]">
                {shown.subtitle}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {shown.headerActions}
            {/* Same round button as the clear button of the date filter: a red ring on hover and the cross turns a quarter. */}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("ui.drawer.close", "Close")}
              className="group glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-transparent text-ink transition-[border-color,box-shadow,opacity] duration-200 hover:border-red-500 hover:text-red-600 focus-visible:border-red-500"
            >
              <X size={18} strokeWidth={2.4} aria-hidden="true" className="transition-transform duration-300 ease-out group-hover:rotate-90 group-focus-visible:rotate-90 motion-reduce:transition-none" />
            </button>
          </div>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {shown.children}
        </div>
        {footer && <div className="flex shrink-0 justify-end gap-2.5 border-t border-ink/10 px-6 py-4">{footer}</div>}
      </div>
    </div>
    </Portal>
  );
}
