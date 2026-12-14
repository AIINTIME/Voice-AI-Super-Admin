"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Portal } from "@/app/components/ui/portal";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { FOOTER_BUTTONS_MOBILE } from "@/app/components/ui/footer-layout";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A window narrower than this area gets the dialog centred on the whole window instead, so it never gets squeezed. */
const MIN_AREA_WIDTH = 700;

/**
 * A dialog in the Super Admin glass style, centred on the content area (the element marked data-modal-area, right of the
 * sidebar), not on the whole window. It follows the sidebar when that collapses or expands. Escape closes it, Tab stays inside it, the page behind does not scroll,
 * and focus goes back to where it was when the dialog closes. Put `data-autofocus` on the field that should get focus first.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "max-w-[640px]",
  dismissOnOverlay = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  /** Clicking outside closes the dialog. Turn it off for forms, so a stray click does not lose what was typed. */
  dismissOnOverlay?: boolean;
}) {
  const t = useT();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  // Where the content area sits inside the window: the gap on its left and on its right. Null means centre on the window.
  const [gap, setGap] = useState<{ left: number; right: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const area = document.querySelector<HTMLElement>("[data-modal-area]");
    if (!area) return;
    const measure = () => {
      const r = area.getBoundingClientRect();
      setGap(r.width >= MIN_AREA_WIDTH ? { left: r.left, right: document.documentElement.clientWidth - r.right } : null);
    };
    const observer = new ResizeObserver(measure); // Also fires once when observing starts, so the first measure happens here.
    observer.observe(area);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const scrollLock = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel)?.focus();
    return () => {
      document.body.style.overflow = scrollLock;
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        style={gap ? { paddingLeft: gap.left + 16, paddingRight: gap.right + 16 } : undefined}
        onMouseDown={(e) => {
          if (dismissOnOverlay && e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className={cn(
            "flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-[22px] border border-white bg-[#f7fbf9] shadow-glass-lg outline-none animate-dropdown-in motion-reduce:animate-none",
            width
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-6 py-3.5 max-sm:px-4 max-sm:py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-[18px] max-sm:text-[21px] font-bold tracking-[-0.015em] text-ink">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-0.5 text-[13px] max-sm:text-[14.5px] leading-snug text-ink-muted">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("ui.drawer.close", "Close")}
              className="shrink-0 rounded-lg border-2 border-transparent p-1.5 max-sm:p-2 text-ink-muted max-sm:border-[#ef4444]/45 max-sm:text-[#dc2626] transition-colors hover:bg-ink/5 hover:text-ink"
            >
              <X size={18} className="max-sm:h-5 max-sm:w-5" />
            </button>
          </div>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6 py-4 max-sm:px-4">{children}</div>
          {footer && <div className={cn("flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-ink/10 px-6 py-3 max-sm:px-4 max-sm:py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:pb-[max(1.1rem,calc(env(safe-area-inset-bottom)+0.5rem))]", FOOTER_BUTTONS_MOBILE)}>{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}
