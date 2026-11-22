import { ChevronDown } from "lucide-react";

/** Placeholder account: there is no sign-in yet, so the top bar shows a fixed Super Admin label.
 *  When login exists, replace this with the signed-in user and bring back the menu (Settings, Log out). */
const ACCOUNT = { name: "Super Admin", roleLabel: "Super Admin" };

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

/** The avatar + name in the top bar. */
export function AccountMenu() {
  return (
    <div className="relative">
      <div className="flex items-center gap-3 px-0.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-accent text-[15px] font-bold text-white shadow-[0_6px_14px_rgba(41,123,85,0.35),0_0_0_3px_rgba(255,255,255,0.8)]">
          {initials(ACCOUNT.name)}
        </span>
        <span className="hidden flex-col text-left leading-tight xl:flex">
          <strong className="max-w-[160px] truncate text-[13.5px] text-ink">{ACCOUNT.name}</strong>
          <small className="max-w-[160px] truncate text-[11.5px] text-ink-muted">{ACCOUNT.roleLabel}</small>
        </span>
        <ChevronDown size={15} className="hidden text-[#345746] xl:block" />
      </div>
    </div>
  );
}
