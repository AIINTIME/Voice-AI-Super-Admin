"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { request } from "@/app/components/tenants/tenant-api";

/** Sent by the Profile page after a save, a photo upload or a photo delete, so this menu shows the same details. */
export const PROFILE_UPDATED_EVENT = "sa-profile-updated";

/** Shown until the profile loads, or when it cannot be loaded. */
const FALLBACK = { name: "Super Admin", roleLabel: "Super Admin" };

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // The same details as the Profile page: name and role from the backend (sa_profile), and the saved photo.
  const [account, setAccount] = useState(FALLBACK);
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      request<{ full_name: string; role: string }>("/profile")
        .then((p) => live && setAccount({ name: p.full_name, roleLabel: p.role }))
        .catch(() => undefined);
      fetch("/api/profile-photo", { cache: "no-store" })
        .then((res) => live && setPhoto(res.ok ? `/api/profile-photo?v=${Date.now()}` : null))
        .catch(() => undefined);
    };
    load();
    window.addEventListener(PROFILE_UPDATED_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(PROFILE_UPDATED_EVENT, load);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8008"}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
    } finally {
      sessionStorage.removeItem("hi_hello_access_token");
      sessionStorage.removeItem("hi_hello_last_activity");
      sessionStorage.removeItem("hi_hello_last_refresh");
      router.replace("/login");
    }
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        className="flex items-center gap-3 rounded-2xl px-1.5 py-1 transition-colors hover:bg-white/45 focus-visible:bg-white/55"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by /api/profile-photo, not an optimisable asset
          <img src={photo} alt="" className="h-10 w-10 rounded-full object-cover shadow-[0_6px_14px_rgba(41,123,85,0.35),0_0_0_3px_rgba(255,255,255,0.8)]" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-accent text-[15px] font-bold text-white shadow-[0_6px_14px_rgba(41,123,85,0.35),0_0_0_3px_rgba(255,255,255,0.8)]">
            {initials(account.name)}
          </span>
        )}
        <span className="hidden flex-col text-left leading-tight xl:flex">
          <strong className="max-w-[160px] truncate text-[13.5px] text-ink">{account.name}</strong>
          <small className="max-w-[160px] truncate text-[13px] text-ink-muted">{account.roleLabel}</small>
        </span>
        <ChevronDown size={15} className={`hidden text-[#345746] transition-transform xl:block ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 min-w-[210px] rounded-2xl border border-white bg-white/95 p-2 shadow-[0_16px_40px_rgba(41,123,85,0.2)] backdrop-blur-2xl" role="menu">
          <div className="border-b border-ink/10 px-3 py-2.5">
            <p className="text-[13px] font-semibold text-ink">{account.name}</p>
            <p className="text-[12px] text-ink-muted">{account.roleLabel}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={isLoggingOut}
            onClick={handleLogout}
            className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
          >
            <LogOut size={16} />
            {isLoggingOut ? "Logging out…" : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
}
