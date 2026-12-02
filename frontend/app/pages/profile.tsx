"use client";

import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Calendar,
  Check,
  CircleCheck,
  Crown,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Laptop,
  Layers,
  Lock,
  Mail,
  Monitor,
  MoreVertical,
  Pencil,
  RefreshCw,
  Phone,
  ShieldCheck,
  Smartphone,
  Trash2,
  Undo2,
  User,
  X,
} from "lucide-react";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { cn } from "@/app/common/lib/utils";
import { Tag, ToggleSwitch } from "@/app/components/agent-studio/controls";
import { TopBar } from "@/app/components/layout/top-bar";
import { PROFILE_UPDATED_EVENT } from "@/app/components/layout/account-menu";
import { request } from "@/app/components/tenants/tenant-api";
import { BlueButton } from "@/app/components/ui/blue-button";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";
import {
  PASSWORD_MIN_LENGTH,
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  SAMPLE_ACCOUNT,
} from "@/app/mockup-data/profile";

const CARD = "rounded-[26px] border border-white bg-white/70 p-5 shadow-[0_8px_24px_rgba(41,123,85,0.07)]";
/** A boxed field with an icon on the left. Read only until Edit Details is pressed. */
const BOX = "glass-pill flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] text-ink focus-within:border-accent-violet-500";
const INNER = "min-w-0 flex-1 bg-transparent outline-none disabled:opacity-100";
const INPUT = "glass-pill h-10 w-full rounded-xl px-3 text-[13px] text-ink outline-none";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

/** Card header: a mint banner across the top of the card, like the photo card. It bleeds out to the card edge past the card padding. */
function CardHead({ icon, title, hint, action }: { icon: React.ReactNode; title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="-mx-5 -mt-5 mb-5 flex items-center justify-between gap-3 rounded-t-[25px] border-b border-[#1f9a62]/15 bg-gradient-to-br from-[#d6f0e2] via-[#e6f6ed] to-[#f1faf5] px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#35b97b] to-[#1f8c5c] text-white shadow-[0_6px_16px_rgba(41,123,85,0.25)]">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold leading-tight text-ink">{title}</h2>
          {hint && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{hint}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** One label and value line of a summary card. */
function InfoRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-1 items-center gap-3 border-t border-ink/10 py-3 first:border-t-0">
      <span aria-hidden="true" className="shrink-0 text-ink-muted">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[12.5px] text-ink-muted">{label}</p>
        <div className="mt-0.5 min-w-0 truncate text-[14px] font-medium text-ink">{children}</div>
      </div>
    </li>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {children}
    </div>
  );
}

/** A password row: the label on the left, the box with a Show and Hide button on the right. */
function PasswordField({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (next: string) => void; autoComplete: string }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  // Browsers fill a saved sign-in password into any password box they find. These boxes are for typing a new one, so each starts read
  // only (browsers do not fill a read only box) and unlocks when the person clicks or tabs into it.
  const [unlocked, setUnlocked] = useState(false);
  return (
    <label className="flex min-w-0 items-center gap-4">
      <span className="w-[120px] shrink-0 text-[13.5px] font-medium text-ink">{label}</span>
      <span className="relative block min-w-0 flex-1">
        <input type={shown ? "text" : "password"} className={`${INPUT} pr-11`} style={{ height: "46px", ...(shown ? {} : { fontFamily: "Arial, Helvetica, sans-serif", fontSize: "36px", letterSpacing: "0.06em", lineHeight: 1 }) }} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} readOnly={!unlocked} onFocus={() => setUnlocked(true)} data-lpignore="true" data-1p-ignore="true" spellCheck={false} maxLength={128} />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? t("superAdmin.profile.hidePassword", "Hide password") : t("superAdmin.profile.showPassword", "Show password")}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition-colors hover:text-ink"
        >
          {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </span>
    </label>
  );
}

/** The Change Password section of the Password & Security card: always open, label and box on one line, then the strength and the rules.
 *  Sample only, nothing is sent. */
function ChangePasswordPanel({ onChanged }: { onChanged: () => void }) {
  const t = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const rules = [
    { ok: next.length >= PASSWORD_MIN_LENGTH, text: t("superAdmin.profile.rule.length", `At least ${PASSWORD_MIN_LENGTH} characters`) },
    { ok: /[A-Z]/.test(next), text: t("superAdmin.profile.rule.upper", "Includes an uppercase letter (A-Z)") },
    { ok: /[a-z]/.test(next), text: t("superAdmin.profile.rule.lower", "Includes a lowercase letter (a-z)") },
    { ok: /\d/.test(next), text: t("superAdmin.profile.rule.number", "Includes a number (0-9)") },
    { ok: /[^A-Za-z0-9]/.test(next), text: t("superAdmin.profile.rule.symbol", "Includes a special character (e.g., !@#$%)") },
  ];
  const passed = rules.filter((r) => r.ok).length;
  const strength = next === "" ? null : passed <= 2 ? "weak" : passed <= 4 ? "fair" : "strong";
  const mismatch = confirm !== "" && confirm !== next;
  const canSave = current !== "" && passed === rules.length && next === confirm;
  const strengthText = strength === "strong" ? t("superAdmin.profile.strong", "Strong") : strength === "fair" ? t("superAdmin.profile.fair", "Fair") : strength === "weak" ? t("superAdmin.profile.weak", "Weak") : "";
  const clear = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
  };
  const barTone = strength === "strong" ? "bg-[#1f9a62]" : strength === "fair" ? "bg-[#e0a82e]" : "bg-[#d9534f]";

  return (
    <div className="rounded-2xl border border-white bg-white/60 p-4">
      <div className="flex flex-col gap-3">
        <PasswordField label={t("superAdmin.profile.currentPassword", "Current Password")} value={current} onChange={setCurrent} autoComplete="new-password" />
        <PasswordField label={t("superAdmin.profile.newPassword", "New Password")} value={next} onChange={setNext} autoComplete="new-password" />
        <PasswordField label={t("superAdmin.profile.confirmPassword", "Confirm Password")} value={confirm} onChange={setConfirm} autoComplete="new-password" />
        {mismatch && (
          <span role="alert" className="pl-[136px] text-[12px] text-status-danger-text">
            {t("superAdmin.profile.mismatch", "The two passwords do not match.")}
          </span>
        )}
      </div>

      <div className="mt-4 rounded-2xl bg-[#eef8f2] p-4">
        <div className="flex items-center gap-4">
          <p className="shrink-0 text-[13.5px] font-semibold text-ink">
            {t("superAdmin.profile.strength", "Password Strength")}
            {strengthText && <span className="ml-1.5 font-medium text-ink-muted">({strengthText})</span>}
          </p>
          <span aria-hidden="true" className="flex flex-1 gap-1.5">
            {rules.map((rule, index) => (
              <span key={rule.text} className={cn("h-1.5 flex-1 rounded-full transition-colors", index < passed ? barTone : "bg-[#d3dbd7]")} />
            ))}
          </span>
        </div>
        <ul className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5">
          {rules.map((rule) => (
            <li key={rule.text} className={cn("flex items-start gap-2.5 text-[13px] leading-snug", rule.ok ? "text-ink" : "text-ink-muted")}>
              {rule.ok ? <CircleCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-[#1f9a62]" /> : <X size={15} aria-hidden="true" className="mt-0.5 shrink-0" />}
              {rule.text}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <BlueButton
          disabled={!canSave}
          onClick={() => {
            onChanged();
            clear();
          }}
          className="h-10 px-6 text-[14px]"
        >
          <Check size={15} aria-hidden="true" />
          {t("superAdmin.profile.savePassword", "Save Password")}
        </BlueButton>
        <BlueButton variant="outline" onClick={clear} className="h-10 px-6 text-[14px]">
          {t("common.cancel", "Cancel")}
        </BlueButton>
      </div>
    </div>
  );
}

/** The Super Admin's profile as GET /api/profile returns it (table sa_profile). */
interface SaProfile {
  full_name: string;
  email: string;
  phone_number: string;
  role: string;
  org_name: string;
  org_id: string;
  /** A date, YYYY-MM-DD. */
  account_created_on: string;
}

/** One sign-in as GET /api/auth/sessions returns it (table sa_auth_sessions). Times are Unix seconds. */
interface ApiSession {
  id: string;
  device: string;
  is_mobile: boolean;
  ip_address: string | null;
  started_at: number;
  last_activity_at: number;
  /** When it ended: the sign out time, or the moment the idle limit ran out. Null while signed in. */
  ended_at: number | null;
  /** current: this browser. active: signed in elsewhere. signed_out and expired: ended. */
  status: "current" | "active" | "signed_out" | "expired";
  can_sign_out: boolean;
}

/** What GET /api/auth/sessions returns: devices still signed in, and the newest sign-ins of any state (the activity log). */
interface ApiSessions {
  devices: ApiSession[];
  sessions: ApiSession[];
  /** Signed-in sessions with no recorded device. Not listed, but Sign out all still ends them. */
  hidden_active?: number;
}

/** How often Active Sessions refreshes itself. */
const SESSIONS_REFRESH_MS = 60_000;

/** Unix seconds as "2 Dec 2026, 4:05 pm". */
function formatTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "2026-12-01" as "1 Dec 2026". */
function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Super Admin > Profile. The account holder's photo, personal details, account and organisation information, password and
 * security, active sessions and recent activity.
 *
 * From the backend (table sa_profile): name, email, phone, role, organisation name, organisation ID and Member Since.
 * Active Sessions are real (table sa_auth_sessions, newest seven). Still sample data (app/mockup-data/profile.ts): password and the other Account fields. Edit Details saves full name and phone to the backend (PATCH /api/profile). The photo is saved in public/sa-profile through /api/profile-photo.
 */
export default function ProfilePage() {
  const t = useT();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const say = (text: string) => setToast({ tone: "success", text });

  // Photo: stored by /api/profile-photo in public/sa-profile. `photo` is the URL to show, with a version so a new upload is not cached.
  const fileInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Profile details come from the backend (GET /api/profile, table sa_profile). Edit Details saves name and phone with PATCH /api/profile.
  const [profile, setProfile] = useState<SaProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Personal details: read only until Edit Details.
  const [saved, setSaved] = useState({ fullName: "", phone: "" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved);
  const nameProblem = draft.fullName.trim().length < 2;
  const detailsDirty = JSON.stringify(draft) !== JSON.stringify(saved);

  // Password and security
  const [twoFactor, setTwoFactor] = useState(true);

  // Sessions
  const [sessions, setSessions] = useState<ApiSessions | null>(null);
  const [sessionTab, setSessionTab] = useState<"devices" | "log">("devices");
  const shown = sessionTab === "devices" ? sessions?.devices : sessions?.sessions;
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    let live = true;
    request<SaProfile>("/profile")
      .then((p) => {
        if (!live) return;
        setProfile(p);
        const details = { fullName: p.full_name, phone: p.phone_number };
        setSaved(details);
        setDraft(details);
      })
      .catch((e: unknown) => live && setProfileError(e instanceof Error ? e.message : "The profile could not be loaded."));
    return () => {
      live = false;
    };
  }, []);
  // The newest seven real sign-ins (GET /api/auth/sessions). Refreshed every minute in the background: no loading state, and a failed refresh
  // keeps what is on screen. Only the first load can show an error. The refresh pauses while the tab is hidden and runs when it comes back.
  useEffect(() => {
    let live = true;
    const load = (first: boolean) => {
      request<ApiSessions>("/auth/sessions")
        .then((r) => {
          if (!live) return;
          setSessions(r);
          setSessionsError(null);
        })
        .catch((e: unknown) => {
          if (live && first) setSessionsError(e instanceof Error ? e.message : "The sessions could not be loaded.");
        });
    };
    load(true);
    const timer = window.setInterval(() => !document.hidden && load(false), SESSIONS_REFRESH_MS);
    const onVisible = () => !document.hidden && load(false);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // The Refresh button: the same request on demand. The icon spins while it runs, the list stays on screen, and a failure keeps the last data.
  const [refreshing, setRefreshing] = useState(false);
  const refreshSessions = async () => {
    setRefreshing(true);
    try {
      const r = await request<ApiSessions>("/auth/sessions");
      setSessions(r);
      setSessionsError(null);
    } catch {
      setToast({ tone: "error", text: t("superAdmin.profile.refreshFailed", "The sessions could not be refreshed. Showing the last data.") });
    } finally {
      setRefreshing(false);
    }
  };
  // Show the saved photo, if there is one.
  useEffect(() => {
    let live = true;
    fetch("/api/profile-photo", { cache: "no-store" })
      .then((res) => live && res.ok && setPhoto(`/api/profile-photo?v=${Date.now()}`))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  // The session menu closes on any click outside it and on Escape.
  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuFor]);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError(t("superAdmin.profile.photoType", "Use a PNG, JPG or WebP image."));
    if (file.size > PHOTO_MAX_BYTES) return setPhotoError(t("superAdmin.profile.photoSize", "The photo is larger than 2 MB. Choose a smaller one."));
    setPhotoError(null);
    try {
      const body = new FormData();
      body.append("photo", file);
      const res = await fetch("/api/profile-photo", { method: "POST", body });
      if (!res.ok) return setPhotoError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? t("superAdmin.profile.photoFailed", "The photo could not be saved. Try again."));
      setPhoto(`/api/profile-photo?v=${Date.now()}`);
      window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
      say(t("superAdmin.profile.photoSet", "Profile photo updated."));
    } catch {
      setPhotoError(t("superAdmin.profile.photoFailed", "The photo could not be saved. Try again."));
    }
  };

  const removePhoto = async () => {
    try {
      const res = await fetch("/api/profile-photo", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setPhoto(null);
      window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
      say(t("superAdmin.profile.photoRemoved", "Profile photo removed."));
    } catch {
      setPhotoError(t("superAdmin.profile.photoFailed", "The photo could not be saved. Try again."));
    }
  };

  const [savingDetails, setSavingDetails] = useState(false);
  const saveDetails = async () => {
    const next = { fullName: draft.fullName.trim(), phone: draft.phone.trim() };
    setSavingDetails(true);
    try {
      const p = await request<SaProfile>("/profile", { method: "PATCH", body: JSON.stringify({ full_name: next.fullName, phone_number: next.phone }) });
      setProfile(p);
      const details = { fullName: p.full_name, phone: p.phone_number };
      setSaved(details);
      setDraft(details);
      setEditing(false);
      window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
      say(t("superAdmin.profile.detailsSaved", "Details saved."));
    } catch (e) {
      setToast({ tone: "error", text: e instanceof Error ? e.message : t("superAdmin.profile.detailsFailed", "The details could not be saved.") });
    } finally {
      setSavingDetails(false);
    }
  };
  const cancelEdit = () => {
    setDraft(saved);
    setEditing(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        title={t("superAdmin.profile.title", "Profile")}
        subtitle={t("superAdmin.profile.subtitle", "Manage your profile, security, account preferences and organisation details.")}
        icon={<User size={22} strokeWidth={2} />}
      />
      <section aria-label={t("superAdmin.profile.title", "Profile")} className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-5">
        {profileError && (
          <p role="alert" className="rounded-xl bg-status-danger-bg px-4 py-3 text-[13px] text-status-danger-text">
            {profileError}
          </p>
        )}
        {/* Photo and personal details: the two cards are the same height. */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)]">
          <div className="relative w-full overflow-hidden rounded-[26px] border border-white bg-white/70 shadow-[0_8px_24px_rgba(41,123,85,0.07)]">

            <div className="relative flex h-full flex-row items-center px-5 py-8 text-left">
              {/* Photo */}
              <div className="relative shrink-0 pr-8">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- served by /api/profile-photo, not an optimisable asset
                  <img src={photo} alt={t("superAdmin.profile.photoAlt", "Your profile photo")} className="h-56 w-56 rounded-full border-[5px] border-white object-cover shadow-[0_14px_30px_rgba(60,50,40,0.18)]" />
                ) : (
                  <span aria-hidden="true" className="flex h-56 w-56 items-center justify-center rounded-full border-[5px] border-white bg-gradient-to-br from-[#e4ece0] to-[#c5d4bf] font-[family-name:var(--font-lora)] text-[56px] font-semibold text-[#3b5a42] shadow-[0_14px_30px_rgba(60,50,40,0.18)]">
                    {initials(saved.fullName)}
                  </span>
                )}
                {photo && (
                  <button
                    type="button"
                    onClick={removePhoto}
                    aria-label={t("superAdmin.profile.deletePhoto", "Delete")}
                    title={t("superAdmin.profile.deletePhoto", "Delete")}
                    className="absolute bottom-3 right-[calc(2rem+10px)] flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-white text-[#a3342c] shadow-[0_8px_18px_rgba(60,50,40,0.22)] transition-transform hover:scale-105 hover:bg-[#fdf1f0]"
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div aria-hidden="true" className="block h-44 w-px shrink-0 self-center bg-[#d8cfc6]" />

              <div className="flex min-w-0 flex-col items-start gap-3 pl-8">
                <span className="inline-flex items-center gap-2 rounded-full bg-[#dde8d9] px-4 py-2 text-[14.5px] font-medium text-[#2f5e3e]">
                  <Crown size={17} aria-hidden="true" />
                  {profile?.role ?? "…"}
                </span>
                <p className="max-w-full truncate font-[family-name:var(--font-lora)] text-[34px] font-semibold leading-tight text-[#34402f]">{saved.fullName}</p>
                <p className="max-w-full truncate text-[18px] text-[#8c8a85]">{profile?.email ?? ""}</p>

                <div className="mt-2 flex flex-wrap gap-3">
                  <div className="group relative">
                    <button
                      type="button"
                      onClick={() => fileInput.current?.click()}
                      aria-describedby="photo-hint"
                      className="inline-flex h-12 items-center justify-center gap-2.5 rounded-xl bg-[#2f5e3e] px-6 text-[15px] font-semibold text-white shadow-[0_6px_14px_rgba(47,94,62,0.28)] transition-colors hover:bg-[#274f34]"
                    >
                      <Pencil size={17} aria-hidden="true" />
                      {t("superAdmin.profile.editPhoto", "Edit photo")}
                    </button>
                    {/* Shown on hover or keyboard focus of Edit photo only. */}
                    <p
                      id="photo-hint"
                      role="tooltip"
                      className="pointer-events-none absolute bottom-full left-0 z-10 mb-2 w-max max-w-[240px] rounded-lg bg-ink px-3 py-2 text-left text-[12px] leading-snug text-white opacity-0 shadow-glass-lg transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                    >
                      {t("superAdmin.profile.photoHint", "PNG, JPG or WebP, up to 2 MB. A square photo looks best.")}
                    </p>
                  </div>
                </div>
                {photoError && (
                  <p role="alert" className="rounded-xl bg-status-danger-bg px-3 py-2 text-[12.5px] leading-snug text-status-danger-text">
                    {photoError}
                  </p>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept={PHOTO_TYPES.join(",")}
                className="hidden"
                onChange={(e) => {
                  pickPhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
          <div className={CARD}>
            <CardHead
              icon={<User size={20} />}
              title={t("superAdmin.profile.details", "Personal Details")}
              hint={t("superAdmin.profile.detailsHint", "Your profile information and contact details.")}
              action={
                editing ? (
                  <div className="flex shrink-0 gap-2">
                    <BlueButton variant="outline" onClick={cancelEdit} className="h-9 px-3.5 text-[13px]">
                      <Undo2 size={14} aria-hidden="true" />
                      {t("superAdmin.profile.discard", "Discard")}
                    </BlueButton>
                    <BlueButton onClick={saveDetails} disabled={!detailsDirty || nameProblem || savingDetails} className="h-9 px-3.5 text-[13px]">
                      <Check size={14} aria-hidden="true" />
                      {t("superAdmin.profile.saveDetails", "Save details")}
                    </BlueButton>
                  </div>
                ) : (
                  <BlueButton variant="outline" disabled={!profile} onClick={() => setEditing(true)} className="h-9 shrink-0 px-3.5 text-[13px]">
                    <Pencil size={14} aria-hidden="true" />
                    {t("superAdmin.profile.editDetails", "Edit Details")}
                  </BlueButton>
                )
              }
            />
            <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
              <Labelled label={t("superAdmin.profile.fullName", "Full Name")}>
                <label className={BOX}>
                  <User size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <input className={INNER} value={draft.fullName} disabled={!editing} maxLength={100} aria-invalid={(editing && nameProblem) || undefined} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} />
                </label>
              </Labelled>
              <Labelled label={t("superAdmin.profile.email", "Email")}>
                <label className={cn(BOX, "opacity-80")}>
                  <Mail size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <input className={INNER} value={profile?.email ?? ""} readOnly disabled />
                </label>
              </Labelled>
              <Labelled label={t("superAdmin.profile.phone", "Phone")}>
                <label className={BOX}>
                  <Phone size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <input className={INNER} value={draft.phone} disabled={!editing} maxLength={30} inputMode="tel" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
                </label>
              </Labelled>
              <Labelled label={t("superAdmin.profile.role", "Role")}>
                <label className={cn(BOX, "opacity-80")}>
                  <User size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <input className={INNER} value={profile?.role ?? ""} readOnly disabled />
                </label>
              </Labelled>
            </div>
            {editing && nameProblem && (
              <p role="alert" className="mt-3 text-[12.5px] text-status-danger-text">
                {t("superAdmin.profile.nameProblem", "Enter your full name.")}
              </p>
            )}
          </div>
        </div>

        {/* Account and organisation on the left, active sessions and password and security beside it. */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,0.5fr)_minmax(0,2fr)]">
          <div className={cn(CARD, "flex flex-col")}>
            <CardHead icon={<Layers size={20} />} title={t("superAdmin.profile.accountOrg", "Account & Organisation")} hint={t("superAdmin.profile.accountOrgHint", "Your account and organisation details in one place.")} />
            {/* The two sections share the card height, so the rows spread out and the card has no empty bottom. */}
            <div className="flex min-h-0 flex-1 flex-col gap-4">
            <section className="flex flex-[3] flex-col">
            <div className="mb-1 flex items-center gap-3 rounded-xl bg-[#e3f4ea] px-3.5 py-2.5">
              <User size={17} aria-hidden="true" className="text-[#1f8c5c]" />
              <h3 className="text-[14.5px] font-bold text-ink">{t("superAdmin.profile.account", "Account Information")}</h3>
            </div>
            <ul className="flex flex-1 flex-col">
              <InfoRow icon={<Calendar size={16} />} label={t("superAdmin.profile.memberSince", "Member Since")}>
                {profile ? formatDate(profile.account_created_on) : "…"}
              </InfoRow>
              <InfoRow icon={<KeyRound size={16} />} label={t("superAdmin.profile.lastSignIn", "Last Sign In")}>
                {SAMPLE_ACCOUNT.lastSignIn}
              </InfoRow>
              <InfoRow icon={<ShieldCheck size={16} />} label={t("superAdmin.profile.status", "Account Status")}>
                <Tag tone="success">
                  <span aria-hidden="true" className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
                  {SAMPLE_ACCOUNT.status}
                </Tag>
              </InfoRow>
            </ul>
            </section>
            <section className="flex flex-[2] flex-col">
            <div className="mb-1 flex items-center gap-3 rounded-xl bg-[#e3f4ea] px-3.5 py-2.5">
              <Building2 size={17} aria-hidden="true" className="text-[#1f8c5c]" />
              <h3 className="text-[14.5px] font-bold text-ink">{t("superAdmin.profile.orgInfo", "Organisation Information")}</h3>
            </div>
            <ul className="flex flex-1 flex-col">
              <li className="flex flex-1 items-center gap-3 py-3">
                <Building2 size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="text-[12.5px] text-ink-muted">{t("superAdmin.profile.orgName", "Organisation Name")}</p>
                  <p className="text-[14px] font-medium text-ink">{profile?.org_name ?? "…"}</p>
                </div>
              </li>
              <li className="flex flex-1 items-center gap-3 border-t border-ink/10 py-3">
                <Hash size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="text-[12.5px] text-ink-muted">{t("superAdmin.profile.orgId", "Organisation ID")}</p>
                  <p className="text-[14px] font-medium text-ink">{profile?.org_id ?? "…"}</p>
                </div>
              </li>
            </ul>
            </section>
            </div>
          </div>
          <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className={cn(CARD, "flex flex-col")}>
            <CardHead
              icon={<Monitor size={20} />}
              title={t("superAdmin.profile.sessions", "Active Sessions")}
              hint={t("superAdmin.profile.sessionsHint", "Where your account is signed in now, and your recent sign-ins.")}
              action={
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={refreshSessions}
                    disabled={refreshing}
                    aria-label={t("superAdmin.profile.refresh", "Refresh")}
                    title={t("superAdmin.profile.refresh", "Refresh")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1f9a62]/40 bg-white/70 text-[#1f7a4f] transition-colors hover:bg-white disabled:cursor-wait"
                  >
                    <RefreshCw size={15} aria-hidden="true" className={cn(refreshing && "animate-spin")} />
                  </button>
                {sessionTab === "devices" && (
                <BlueButton
                  variant="outline"
                  disabled={!sessions?.devices.some((x) => x.can_sign_out) && !sessions?.hidden_active}
                  onClick={async () => {
                    try {
                      const r = await request<ApiSessions & { signed_out: number }>("/auth/sessions/sign-out-others", { method: "POST" });
                      setSessions({ devices: r.devices, sessions: r.sessions, hidden_active: r.hidden_active });
                      say(`${t("superAdmin.profile.signedOutAll", "Signed out of other devices:")} ${r.signed_out}`);
                    } catch (e) {
                      setToast({ tone: "error", text: e instanceof Error ? e.message : "Could not sign out." });
                    }
                  }}
                  className="h-9 shrink-0 px-3.5 text-[13px]"
                >
                  {t("superAdmin.profile.signOutAll", "Sign out all")}
                </BlueButton>
                )}
                </div>
              }
            />
            <div role="tablist" aria-label={t("superAdmin.profile.sessions", "Active Sessions")} className="mb-3.5 grid grid-cols-2 gap-1 rounded-xl bg-[#e3f4ea] p-1">
              {(
                [
                  ["devices", t("superAdmin.profile.tabDevices", "Active Devices"), sessions?.devices.length],
                  ["log", t("superAdmin.profile.tabLog", "Activity Log"), undefined],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={sessionTab === id}
                  onClick={() => {
                    setSessionTab(id);
                    setMenuFor(null);
                  }}
                  className={cn(
                    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition-colors",
                    sessionTab === id ? "bg-white text-[#1f7a4f] shadow-[0_2px_8px_rgba(41,123,85,0.15)]" : "text-ink-muted hover:text-ink"
                  )}
                >
                  {label}
                  {count !== undefined && <span className="rounded-full bg-[#dff5e9] px-1.5 text-[11px] text-[#1f7a4f]">{count}</span>}
                </button>
              ))}
            </div>
            {/* The list scrolls inside an area that takes the space left in the card. Its rows never change the card height, so switching tabs
                keeps the card the same size. */}
            <div className="relative min-h-[340px] flex-1">
            <ul role="tabpanel" className="scrollbar-thin absolute inset-0 flex flex-col gap-2.5 overflow-y-auto pr-1">
              {sessionsError && (
                <li role="alert" className="rounded-2xl bg-status-danger-bg px-3.5 py-3 text-[13px] text-status-danger-text">
                  {sessionsError}
                </li>
              )}
              {!sessions && !sessionsError && <li className="px-1 text-[13px] text-ink-muted">…</li>}
              {shown?.length === 0 && (
                <li className="px-1 text-[13px] text-ink-muted">
                  {sessionTab === "devices" ? t("superAdmin.profile.noDevices", "No devices are signed in.") : t("superAdmin.profile.noSessions", "No sign-ins recorded yet.")}
                </li>
              )}
              {shown?.map((session) => {
                const Icon = session.is_mobile ? Smartphone : Laptop;
                const ended = session.status === "signed_out" || session.status === "expired";
                return (
                  <li key={session.id} className={cn("relative flex items-center gap-3 rounded-2xl border border-white bg-white/60 px-3.5 py-3", ended && "opacity-75")}>
                    <span aria-hidden="true" className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-ink">{session.device}</p>
                      <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-muted">
                        {session.status === "current" && <Tag tone="success">{t("superAdmin.profile.activeNow", "Active now")}</Tag>}
                        {session.status === "active" && <Tag tone="success">{t("superAdmin.profile.active", "Active")}</Tag>}
                        {session.status === "signed_out" && <span>{t("superAdmin.profile.endedSignedOut", "Signed out")}</span>}
                        {session.status === "expired" && <span>{t("superAdmin.profile.endedExpired", "Session expired")}</span>}
                      </p>
                      <p className="text-[11.5px] leading-snug text-ink-muted">
                        {t("superAdmin.profile.signedInAt", "Signed in")} {formatTime(session.started_at)}
                      </p>
                      {session.ended_at ? (
                        <p className="text-[11.5px] leading-snug text-ink-muted">
                          {session.status === "expired"
                            ? t("superAdmin.profile.loggedOutExpired", "Logged out, session expired")
                            : t("superAdmin.profile.loggedOutByUser", "Signed out")}{" "}
                          {formatTime(session.ended_at)}
                        </p>
                      ) : (
                        session.status === "active" && (
                          <p className="text-[11.5px] leading-snug text-ink-muted">
                            {t("superAdmin.profile.lastActive", "Last active")} {formatTime(session.last_activity_at)}
                          </p>
                        )
                      )}
                    </div>
                    {session.can_sign_out && sessionTab === "devices" && (
                      <>
                        <button
                          type="button"
                          aria-label={`${t("superAdmin.profile.moreFor", "More actions for")} ${session.device}`}
                          aria-haspopup="menu"
                          aria-expanded={menuFor === session.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuFor(menuFor === session.id ? null : session.id);
                          }}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-white hover:text-ink"
                        >
                          <MoreVertical size={16} aria-hidden="true" />
                        </button>
                        {menuFor === session.id && (
                          <div role="menu" className="absolute right-3 top-12 z-10 min-w-[150px] rounded-xl border border-white bg-white p-1 shadow-glass-lg">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={async () => {
                                setMenuFor(null);
                                try {
                                  await request<void>(`/auth/sessions/${session.id}`, { method: "DELETE" });
                                  setSessions((all) =>
                                    all && {
                                      devices: all.devices.filter((x) => x.id !== session.id),
                                      sessions: all.sessions.map((x) => (x.id === session.id ? { ...x, status: "signed_out", can_sign_out: false } : x)),
                                    }
                                  );
                                  say(`${session.device} ${t("superAdmin.profile.signedOut", "signed out.")}`);
                                } catch (e) {
                                  setToast({ tone: "error", text: e instanceof Error ? e.message : "Could not sign out." });
                                }
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-status-danger-text hover:bg-status-danger-bg"
                            >
                              <X size={14} aria-hidden="true" />
                              {t("superAdmin.profile.signOut", "Sign out")}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            </div>
          </div>
          <div className={CARD}>
            <CardHead
              icon={<Lock size={20} />}
              title={t("superAdmin.profile.security", "Password & Security")}
              hint={t("superAdmin.profile.securityHint", "Keep your account secure with a strong password and verification.")}
            />
            <div className="flex flex-col gap-4">
              <ChangePasswordPanel
                onChanged={() => {
                  say(t("superAdmin.profile.passwordChanged", "Password changed (sample). Nothing was sent to a server."));
                }}
              />
              <div className="flex items-center gap-3.5 rounded-2xl border border-white bg-white/60 px-4 py-3.5">
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e3f4ea] text-[#1f8c5c]">
                  <ShieldCheck size={20} />
                </span>
                <span aria-hidden="true" className="h-9 w-px shrink-0 bg-ink/10" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold leading-tight text-ink">{t("superAdmin.profile.twoFactor", "Two-Step Verification (2FA)")}</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-muted">{t("superAdmin.profile.twoFactorHint", "Add an extra layer of security to your account.")}</p>
                </div>
                <ToggleSwitch
                  checked={twoFactor}
                  onChange={(on) => {
                    setTwoFactor(on);
                    say(on ? t("superAdmin.profile.twoFactorOn", "Two step verification on (sample).") : t("superAdmin.profile.twoFactorOff", "Two step verification off (sample)."));
                  }}
                  label={t("superAdmin.profile.twoFactor", "Two-Step Verification (2FA)")}
                />
              </div>
            </div>
          </div>
          </div>
        </div>
      </section>
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
