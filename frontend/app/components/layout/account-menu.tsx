"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PROFILE_IMAGE_PATH } from "@/app/common/lib/profile-config";
import { PROFILE_REFRESH_EVENT, type SaProfile } from "@/app/common/lib/profile-events";
import { request } from "@/app/components/tenants/tenant-api";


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

  // Name and role come from the backend (GET /api/profile) every time this loads. This menu stays mounted on the login page, so it fetches
  // again when the login page or Edit Details sends the refresh event.
  const [account, setAccount] = useState<{ name: string; roleLabel: string } | null>(null);
  const [photoMissing, setPhotoMissing] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(0);
  const photo = photoMissing ? null : `${PROFILE_IMAGE_PATH}?v=${photoVersion}`;
  useEffect(() => {
    let live = true;
    const load = () => {
      setPhotoMissing(false);
      setPhotoVersion(Date.now());
      request<SaProfile>("/profile")
        .then((p) => live && setAccount({ name: p.full_name || p.email, roleLabel: p.role }))
        .catch(() => undefined);
    };
    if (sessionStorage.getItem("hi_hello_access_token")) load();
    window.addEventListener(PROFILE_REFRESH_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(PROFILE_REFRESH_EVENT, load);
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
    <div ref={menuRef} className="sm:relative">
      <button
        type="button"
        className="flex items-center gap-3 rounded-2xl px-1 py-1 sm:px-1.5 transition-colors hover:bg-white/45 focus-visible:bg-white/55"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a static file in public/sa-profile
          <img src={photo} alt="" onError={() => setPhotoMissing(true)} className="h-10 w-10 max-sm:h-9 max-sm:w-9 rounded-full object-cover shadow-[0_6px_14px_rgba(41,123,85,0.35),0_0_0_3px_rgba(255,255,255,0.8)]" />
        ) : (
          <span className="flex h-10 w-10 max-sm:h-9 max-sm:w-9 items-center justify-center rounded-full bg-gradient-accent text-[15px] font-bold text-white shadow-[0_6px_14px_rgba(41,123,85,0.35),0_0_0_3px_rgba(255,255,255,0.8)]">
            {account ? initials(account.name) : ""}
          </span>
        )}
        <span className="hidden flex-col text-left leading-tight xl:flex">
          <strong className="max-w-[160px] truncate text-[13.5px] text-ink">{account?.name}</strong>
          <small className="max-w-[160px] truncate text-[13px] text-ink-muted">{account?.roleLabel}</small>
        </span>
        <ChevronDown size={15} className={`hidden text-[#345746] transition-transform xl:block ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 min-w-[min(210px,calc(100vw-6rem))] max-w-[calc(100vw-6rem)] rounded-2xl border border-white bg-white/95 p-2 shadow-[0_16px_40px_rgba(41,123,85,0.2)] backdrop-blur-2xl" role="menu">
          <div className="border-b border-ink/10 px-3 py-2.5">
            <p className="text-[13px] font-semibold text-ink">{account?.name}</p>
            <p className="text-[12px] text-ink-muted">{account?.roleLabel}</p>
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
