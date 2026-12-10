"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { languageOptions, localeLabels } from "@/app/common/lib/i18n/config";
import { useLanguage } from "@/app/common/lib/i18n/language-provider";

const pillBtn =
  "glass-pill flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] px-3.5 max-sm:h-9 max-sm:gap-1 max-sm:px-2.5 text-[13px] text-[#345746] transition-shadow hover:shadow-neu-raised";

export function LanguageMenu() {
  const { locale, setLocale } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="sm:relative" ref={ref}>
      <button type="button" className={pillBtn} aria-label="Language" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Globe size={18} />
        <span className="hidden text-[13.5px] font-medium text-ink sm:inline">{localeLabels[locale].replace(/\s*\(.*\)$/, "")}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul className="absolute right-0 top-full z-50 mt-1.5 min-w-[min(180px,calc(100vw-6rem))] max-w-[calc(100vw-6rem)] rounded-[14px] border border-white bg-white/90 p-1.5 shadow-glass-lg backdrop-blur-2xl" role="menu">
          {languageOptions.map((opt) => (
            <li key={opt.value} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setLocale(opt.value);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-ink hover:bg-accent-violet-500/10 hover:text-accent-violet-600"
              >
                <span className="flex w-4 justify-center text-accent-violet-500">{opt.value === locale && <Check size={14} />}</span>
                {opt.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
