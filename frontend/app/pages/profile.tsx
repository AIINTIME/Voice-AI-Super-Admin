"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Clock,
  Crown,
  Eye,
  EyeOff,
  FlaskConical,
  Globe,
  Hash,
  KeyRound,
  Laptop,
  Layers,
  Lock,
  Mail,
  Monitor,
  MoreVertical,
  Pencil,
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
import { BlueButton } from "@/app/components/ui/blue-button";
import { StatusToast, type ToastMessage } from "@/app/components/ui/status-toast";
import {
  LANGUAGES,
  PASSWORD_MIN_LENGTH,
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  SAMPLE_ACCOUNT,
  SAMPLE_ACTIVITY,
  SAMPLE_PROFILE,
  SAMPLE_SESSIONS,
  TIMEZONES,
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

/** The round green tile with an icon that starts every card. */
function CardHead({ icon, title, hint, action }: { icon: React.ReactNode; title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="glass-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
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
    <li className="flex items-center gap-3 border-t border-ink/10 py-3 first:border-t-0">
      <span aria-hidden="true" className="shrink-0 text-ink-muted">
        {icon}
      </span>
      <span className="text-[13.5px] text-ink">{label}</span>
      <span className="ml-auto min-w-0 truncate text-right text-[13.5px] text-ink">{children}</span>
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

/** A password box with a Show and Hide button. */
function PasswordField({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (next: string) => void; autoComplete: string }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] font-medium text-ink">{label}</span>
      <span className="relative block">
        <input type={shown ? "text" : "password"} className={`${INPUT} pr-11`} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} spellCheck={false} maxLength={128} />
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

/** The Change Password panel, opened inside the Password & Security card: three password boxes on the left, the strength and the rules
 *  on the right. Sample only, nothing is sent. */
function ChangePasswordPanel({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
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
  const strengthText = strength === "strong" ? t("superAdmin.profile.strong", "Strong") : strength === "fair" ? t("superAdmin.profile.fair", "Fair") : strength === "weak" ? t("superAdmin.profile.weak", "Weak") : "-";

  return (
    <div className="rounded-2xl bg-[#eef8f2] p-4">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]">
        <div className="flex flex-col gap-3.5">
          <PasswordField label={t("superAdmin.profile.currentPassword", "Current Password")} value={current} onChange={setCurrent} autoComplete="current-password" />
          <PasswordField label={t("superAdmin.profile.newPassword", "New Password")} value={next} onChange={setNext} autoComplete="new-password" />
          <div className="flex flex-col gap-1.5">
            <PasswordField label={t("superAdmin.profile.confirmPassword", "Confirm Password")} value={confirm} onChange={setConfirm} autoComplete="new-password" />
            {mismatch && (
              <span role="alert" className="text-[12px] text-status-danger-text">
                {t("superAdmin.profile.mismatch", "The two passwords do not match.")}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <BlueButton disabled={!canSave} onClick={onChanged} className="h-9 px-4 text-[13px]">
              <Check size={14} aria-hidden="true" />
              {t("superAdmin.profile.savePassword", "Save Password")}
            </BlueButton>
            <BlueButton variant="outline" onClick={onClose} className="h-9 px-4 text-[13px]">
              {t("common.cancel", "Cancel")}
            </BlueButton>
          </div>
        </div>
        <span aria-hidden="true" className="hidden bg-ink/10 md:block" />
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-ink">
            {t("superAdmin.profile.strength", "Password Strength:")}{" "}
            <span className={cn("font-semibold", strength === "strong" ? "text-status-success-text" : strength === "fair" ? "text-status-warning-text" : strength === "weak" ? "text-status-danger-text" : "text-ink-muted")}>{strengthText}</span>
          </p>
          <span aria-hidden="true" className="flex gap-1.5">
            {rules.map((rule, index) => (
              <span key={rule.text} className={cn("h-1.5 flex-1 rounded-full transition-colors", index < passed ? (strength === "strong" ? "bg-[#1f9a62]" : strength === "fair" ? "bg-status-warning" : "bg-status-danger") : "bg-[#cdd5d1]")} />
            ))}
          </span>
          <ul className="flex flex-col gap-2">
            {rules.map((rule) => (
              <li key={rule.text} className={cn("flex items-center gap-2 text-[12.5px]", rule.ok ? "text-ink" : "text-ink-muted")}>
                {rule.ok ? <CircleCheck size={15} aria-hidden="true" className="shrink-0 text-[#1f9a62]" /> : <X size={15} aria-hidden="true" className="shrink-0" />}
                {rule.text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/**
 * Super Admin > Profile. The account holder's photo, personal details, account and organisation information, password and
 * security, active sessions and recent activity.
 *
 * Mockup only: every value is sample data (app/mockup-data/profile.ts). Nothing is read from or sent to a server, the photo stays in this
 * browser tab, and a reload brings the sample back.
 */
export default function ProfilePage() {
  const t = useT();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const say = (text: string) => setToast({ tone: "success", text });

  // Photo: kept in memory as a preview only.
  const fileInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Personal details: read only until Edit Details.
  const [saved, setSaved] = useState({ fullName: SAMPLE_PROFILE.fullName, phone: SAMPLE_PROFILE.phone, timezone: SAMPLE_PROFILE.timezone, language: SAMPLE_PROFILE.language });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved);
  const nameProblem = draft.fullName.trim().length < 2;
  const detailsDirty = JSON.stringify(draft) !== JSON.stringify(saved);

  // Password and security
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordChangedOn, setPasswordChangedOn] = useState(SAMPLE_PROFILE.passwordChangedOn);
  const [twoFactor, setTwoFactor] = useState(true);

  // Sessions
  const [sessions, setSessions] = useState(SAMPLE_SESSIONS);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  useEffect(() => {
    if (toast?.tone !== "success") return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  // Free the preview when it is replaced or the page closes.
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo) : undefined), [photo]);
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

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError(t("superAdmin.profile.photoType", "Use a PNG, JPG or WebP image."));
    if (file.size > PHOTO_MAX_BYTES) return setPhotoError(t("superAdmin.profile.photoSize", "The photo is larger than 2 MB. Choose a smaller one."));
    setPhotoError(null);
    setPhoto(URL.createObjectURL(file));
    say(t("superAdmin.profile.photoSet", "Profile photo updated (sample, kept in this browser only)."));
  };

  const saveDetails = () => {
    const next = { ...draft, fullName: draft.fullName.trim(), phone: draft.phone.trim() };
    setSaved(next);
    setDraft(next);
    setEditing(false);
    say(t("superAdmin.profile.detailsSaved", "Details saved (sample). Nothing was sent to a server."));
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
        <p role="note" className="flex shrink-0 items-start gap-2.5 rounded-2xl border border-status-warning/30 bg-status-warning-bg/70 px-4 py-3 text-[13px] leading-snug text-ink">
          <FlaskConical size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-status-warning-text" />
          <span>{t("superAdmin.profile.sampleNotice", "This page shows sample data. It is not linked to a server, so nothing you do here is saved, and a reload brings the sample back.")}</span>
        </p>

        {/* Photo and personal details: the two cards are the same height. */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,2fr)]">
          <div className={cn(CARD, "flex flex-col items-center justify-center gap-3 text-center")}>
            <div className="relative">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview from the file picker, not an optimisable asset
                <img src={photo} alt={t("superAdmin.profile.photoAlt", "Your profile photo")} className="h-32 w-32 rounded-full border-4 border-white object-cover shadow-[0_8px_24px_rgba(41,123,85,0.18)]" />
              ) : (
                <span aria-hidden="true" className="flex h-32 w-32 items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-[#35b97b] to-[#1f8c5c] font-display text-[40px] font-bold text-white shadow-[0_8px_24px_rgba(41,123,85,0.18)]">
                  {initials(saved.fullName)}
                </span>
              )}
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                aria-label={photo ? t("superAdmin.profile.replacePhoto", "Replace photo") : t("superAdmin.profile.uploadPhoto", "Upload photo")}
                title={photo ? t("superAdmin.profile.replacePhoto", "Replace photo") : t("superAdmin.profile.uploadPhoto", "Upload photo")}
                className="absolute bottom-1 right-1 flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-[#1f9a62] text-white shadow-glass-lg transition-transform hover:scale-105"
              >
                <Camera size={16} aria-hidden="true" />
              </button>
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
            <div className="min-w-0 max-w-full">
              <p className="truncate font-display text-[22px] font-bold text-ink">{saved.fullName}</p>
              <p className="truncate text-[13.5px] text-ink-muted">{SAMPLE_PROFILE.email}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dff5e9] px-3.5 py-1.5 text-[13px] font-semibold text-[#1f7a4f]">
              <Crown size={14} aria-hidden="true" />
              {SAMPLE_PROFILE.role}
            </span>
            {photo && (
              <button
                type="button"
                onClick={() => {
                  setPhoto(null);
                  say(t("superAdmin.profile.photoRemoved", "Profile photo removed (sample)."));
                }}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-status-danger-text hover:underline"
              >
                <Trash2 size={13} aria-hidden="true" />
                {t("superAdmin.profile.removePhoto", "Remove photo")}
              </button>
            )}
            <p className="text-[12px] leading-snug text-ink-muted">{t("superAdmin.profile.photoHint", "PNG, JPG or WebP, up to 2 MB. A square photo looks best.")}</p>
            {photoError && (
              <p role="alert" className="w-full rounded-xl bg-status-danger-bg px-3 py-2 text-[12.5px] leading-snug text-status-danger-text">
                {photoError}
              </p>
            )}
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
                    <BlueButton onClick={saveDetails} disabled={!detailsDirty || nameProblem} className="h-9 px-3.5 text-[13px]">
                      <Check size={14} aria-hidden="true" />
                      {t("superAdmin.profile.saveDetails", "Save details")}
                    </BlueButton>
                  </div>
                ) : (
                  <BlueButton variant="outline" onClick={() => setEditing(true)} className="h-9 shrink-0 px-3.5 text-[13px]">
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
                  <input className={INNER} value={SAMPLE_PROFILE.email} readOnly disabled />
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
                  <input className={INNER} value={SAMPLE_PROFILE.role} readOnly disabled />
                </label>
              </Labelled>
              <Labelled label={t("superAdmin.profile.timezone", "Time Zone")}>
                <label className={BOX}>
                  <Clock size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <select className={INNER} value={draft.timezone} disabled={!editing} onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}>
                    {TIMEZONES.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </select>
                </label>
              </Labelled>
              <Labelled label={t("superAdmin.profile.language", "Language")}>
                <label className={BOX}>
                  <Globe size={16} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <select className={INNER} value={draft.language} disabled={!editing} onChange={(e) => setDraft({ ...draft, language: e.target.value })}>
                    {LANGUAGES.map((language) => (
                      <option key={language} value={language}>
                        {language}
                      </option>
                    ))}
                  </select>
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

        {/* Account and organisation on the left, active sessions and recent activity beside it. */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,2fr)]">
          <div className={CARD}>
            <CardHead icon={<Layers size={20} />} title={t("superAdmin.profile.accountOrg", "Account & Organisation")} hint={t("superAdmin.profile.accountOrgHint", "Your account and organisation details in one place.")} />
            <div className="mb-1 flex items-center gap-3 rounded-xl bg-[#e3f4ea] px-3.5 py-2.5">
              <User size={17} aria-hidden="true" className="text-[#1f8c5c]" />
              <h3 className="text-[14.5px] font-bold text-ink">{t("superAdmin.profile.account", "Account Information")}</h3>
            </div>
            <ul className="mb-4">
              <InfoRow icon={<Calendar size={16} />} label={t("superAdmin.profile.memberSince", "Member Since")}>
                {SAMPLE_ACCOUNT.memberSince}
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
            <div className="mb-1 flex items-center gap-3 rounded-xl bg-[#e3f4ea] px-3.5 py-2.5">
              <Building2 size={17} aria-hidden="true" className="text-[#1f8c5c]" />
              <h3 className="text-[14.5px] font-bold text-ink">{t("superAdmin.profile.orgInfo", "Organisation Information")}</h3>
            </div>
            <ul>
              <li className="flex items-start gap-3 py-3">
                <Building2 size={16} aria-hidden="true" className="mt-1 shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="text-[12.5px] text-ink-muted">{t("superAdmin.profile.orgName", "Organisation Name")}</p>
                  <p className="text-[14px] font-medium text-ink">{SAMPLE_ACCOUNT.organisationName}</p>
                </div>
              </li>
              <li className="flex items-start gap-3 border-t border-ink/10 py-3">
                <Hash size={16} aria-hidden="true" className="mt-1 shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="text-[12.5px] text-ink-muted">{t("superAdmin.profile.orgId", "Organisation ID")}</p>
                  <p className="text-[14px] font-medium text-ink">{SAMPLE_ACCOUNT.organisationId}</p>
                </div>
              </li>
            </ul>
          </div>
          <div className="grid min-w-0 gap-5 lg:grid-cols-2">
          <div className={CARD}>
            <CardHead
              icon={<Monitor size={20} />}
              title={t("superAdmin.profile.sessions", "Active Sessions")}
              hint={t("superAdmin.profile.sessionsHint", "Devices where your account is currently signed in.")}
              action={
                <BlueButton
                  variant="outline"
                  disabled={!sessions.some((s) => !s.current)}
                  onClick={() => {
                    setSessions((all) => all.filter((s) => s.current));
                    say(t("superAdmin.profile.signedOutAll", "Signed out of all other devices (sample)."));
                  }}
                  className="h-9 shrink-0 px-3.5 text-[13px]"
                >
                  {t("superAdmin.profile.signOutAll", "Sign out all")}
                </BlueButton>
              }
            />
            <ul className="flex flex-col gap-2.5">
              {sessions.map((session) => {
                const Icon = session.device.includes("iPhone") ? Smartphone : Laptop;
                return (
                  <li key={session.id} className="relative flex items-center gap-3 rounded-2xl border border-white bg-white/60 px-3.5 py-3">
                    <span aria-hidden="true" className="glass-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-ink">{session.device}</p>
                      <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-muted">
                        <span>{session.place}</span>
                        <span aria-hidden="true">.</span>
                        {session.current ? <Tag tone="success">{t("superAdmin.profile.activeNow", "Active now")}</Tag> : <span>{session.lastActive}</span>}
                      </p>
                    </div>
                    {!session.current && (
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
                              onClick={() => {
                                setSessions((all) => all.filter((s) => s.id !== session.id));
                                setMenuFor(null);
                                say(`${session.device} ${t("superAdmin.profile.signedOut", "signed out (sample).")}`);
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
          <div className={CARD}>
            <CardHead icon={<Activity size={20} />} title={t("superAdmin.profile.activity", "Recent Activity")} hint={t("superAdmin.profile.activityHint", "A quick view of important changes to your account.")} />
            <ol className="relative flex flex-col">
              {SAMPLE_ACTIVITY.map((item, index) => (
                <li key={item.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < SAMPLE_ACTIVITY.length - 1 && <span aria-hidden="true" className="absolute left-[5px] top-4 h-full w-px bg-ink/15" />}
                  <span aria-hidden="true" className={cn("relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full", item.recent ? "bg-[#1f9a62]" : "bg-[#cdd5d1]")} />
                  <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-ink">{item.title}</p>
                      <p className="text-[12px] text-ink-muted">{item.place}</p>
                    </div>
                    {item.recent ? <Tag tone="success">{item.when}</Tag> : <span className="text-[12px] text-ink-muted">{item.when}</span>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          </div>
        </div>

        {/* Password and security, below all the other cards. */}
        <div className="grid gap-5">
          <div className={CARD}>
            <CardHead
              icon={<Lock size={20} />}
              title={t("superAdmin.profile.security", "Password & Security")}
              hint={t("superAdmin.profile.securityHint", "Keep your account secure with a strong password and verification.")}
            />
            <div className="flex flex-col gap-3">
              <div className="rounded-2xl border border-white bg-white/60 p-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <KeyRound size={18} aria-hidden="true" className="shrink-0 text-ink-muted" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-ink">{t("superAdmin.profile.password", "Change Password")}</p>
                    <p className="text-[12px] text-ink-muted">
                      {passwordOpen ? t("superAdmin.profile.passwordHint", "Update your account password.") : `${t("superAdmin.profile.lastChanged", "Last changed")} ${passwordChangedOn}`}
                    </p>
                  </div>
                  <BlueButton variant="outline" onClick={() => setPasswordOpen((open) => !open)} aria-expanded={passwordOpen} className="h-9 px-3.5 text-[13px]">
                    {t("superAdmin.profile.changePassword", "Change Password")}
                    {passwordOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                  </BlueButton>
                </div>
                {passwordOpen && (
                  <div className="mt-3.5">
                    <ChangePasswordPanel
                      onClose={() => setPasswordOpen(false)}
                      onChanged={() => {
                        setPasswordChangedOn(new Date().toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }));
                        setPasswordOpen(false);
                        say(t("superAdmin.profile.passwordChanged", "Password changed (sample). Nothing was sent to a server."));
                      }}
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white bg-white/60 px-4 py-3">
                <ShieldCheck size={18} aria-hidden="true" className="shrink-0 text-ink-muted" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-ink">{t("superAdmin.profile.twoFactor", "Two-Step Verification (2FA)")}</p>
                  <p className="text-[12px] text-ink-muted">{t("superAdmin.profile.twoFactorHint", "Add an extra layer of security to your account.")}</p>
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
      </section>
      <StatusToast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
