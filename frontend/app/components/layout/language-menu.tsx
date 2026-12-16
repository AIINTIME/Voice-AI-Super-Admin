"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { languageOptions, localeLabels } from "@/app/common/lib/i18n/config";
import { useLanguage } from "@/app/common/lib/i18n/language-provider";

const pillBtn =
  "flex h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-[14px] border border-[#BFE5CE] bg-[#D9F3E4] px-3.5 text-[13px] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-colors hover:bg-[#CDEEDB] max-sm:h-9 max-sm:gap-1 max-sm:px-2.5";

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
        <ChevronDown size={16} className={open ? "shrink-0 rotate-180 transition-transform" : "shrink-0 transition-transform"} />
      </button>
      {open && (
        <ul className="absolute right-0 top-[calc(100%+8px)] z-50 min-w-[min(180px,calc(100vw-6rem))] max-w-[calc(100vw-6rem)] rounded-2xl border border-white/10 bg-[#121614] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]" role="menu">
          {languageOptions.map((opt) => (
            <li key={opt.value} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setLocale(opt.value);
                  setOpen(false);
                }}
                className={opt.value === locale ? "flex w-full items-center gap-2 rounded-xl bg-white/15 px-3 py-2.5 text-left text-[14px] font-medium text-white outline-none" : "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-white/80 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/10"}
              >
                <span className="flex w-4 justify-center text-[#4ADE80]">{opt.value === locale && <Check size={14} />}</span>
                {opt.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
