"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";

const iconBtn =
  "relative flex h-10 w-10 max-sm:h-9 max-sm:w-9 items-center justify-center rounded-[14px] text-[#345746] transition-all hover:bg-white/65 active:scale-95";

/** The bell in the top bar. Notifications will come from the backend, which does not exist yet, so the list is always empty. */
export function NotificationMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  return (
    <div className="sm:relative" ref={ref}>
      <button
        type="button"
        className={iconBtn}
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={19} />
      </button>
      {open && (
        <div
          className="absolute right-0 top-full z-50 mt-1.5 w-[320px] max-w-[calc(100vw-6rem)] rounded-[14px] border border-white bg-white/95 p-1.5 shadow-glass-lg backdrop-blur-2xl"
          role="menu"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Notifications</p>
          <p className="px-2.5 py-3 text-[12.5px] text-ink-muted">Nothing new.</p>
        </div>
      )}
    </div>
  );
}
