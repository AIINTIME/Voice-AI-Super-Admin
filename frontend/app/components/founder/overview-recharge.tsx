"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { useT } from "@/app/common/lib/i18n/language-provider";
import { SUPER_ADMIN_SETTINGS_PATH, SUPER_ADMIN_TOKENS_PATH } from "@/app/common/lib/routes";
import { fmt, timeAgo, type TFn } from "@/app/components/dashboard/widgets";
import { formatCompactIn } from "@/app/components/founder/client-portfolio-model";
import type { Part } from "@/app/components/founder/overview-api";
import { providerKey, type AiKind, type Connection, type RechargeNeed, type RechargeRow, type RechargeSummary } from "@/app/components/founder/overview-model";
import { Async, Pill, SubHead, TONE_FILL, type Tone } from "@/app/components/founder/overview-ui";

const NEED: Record<RechargeNeed, { tone: Tone; key: string; label: string }> = {
  now: { tone: "red", key: "founder.overview.rc.now", label: "Recharge now" },
  low: { tone: "amber", key: "founder.overview.rc.low", label: "Running low" },
  noBalance: { tone: "muted", key: "founder.overview.rc.noBalance", label: "No balance set" },
  ok: { tone: "green", key: "founder.overview.rc.ok", label: "Healthy" },
};

const CONNECTION: Record<Connection, { tone: Tone; key: string; label: string }> = {
  connected: { tone: "green", key: "founder.overview.rc.cx.connected", label: "Connected: the key was checked and works" },
  failed: { tone: "red", key: "founder.overview.rc.cx.failed", label: "Not connected: the key was rejected" },
  notChecked: { tone: "muted", key: "founder.overview.rc.cx.notChecked", label: "A key is stored, not checked yet" },
  keyStored: { tone: "muted", key: "founder.overview.rc.cx.keyStored", label: "A key is stored (its health is not reported)" },
  noKey: { tone: "red", key: "founder.overview.rc.cx.noKey", label: "Not connected: no API key" },
};

const KIND_LABEL: Record<AiKind, string> = { LLM: "LLM", STT: "STT", TTS: "TTS" };
const ROWS_SHOWN = 8;

const money = (amount: number, currency: string | null) => `${currency ? `${currency} ` : ""}${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amount)}`;

/** The second line of a row: the balance recorded, what is handed out, what was paid and when it was updated. Only what the platform holds. */
function detailLine(r: RechargeRow, t: TFn): string {
  const parts: string[] = [];
  if (r.need === "noBalance") {
    parts.push(r.kind === "LLM" ? t("founder.overview.rc.noLimit", "No token limit set, so nothing can be handed out.") : t("founder.overview.rc.noAccount", "No balance set, so nothing can be handed out."));
  } else if (r.balance !== null) {
    const unit = r.unit ? ` ${r.unit}` : "";
    parts.push(fmt(t("founder.overview.rc.balance", "Balance {n}"), { n: `${formatCompactIn(r.balance)}${unit}` }));
    if (r.given !== null) parts.push(fmt(t("founder.overview.rc.handed", "{n} handed out"), { n: formatCompactIn(r.given) }));
  }
  if (r.reason === "creditExhausted") {
    parts.push(r.creditCheckedAt ? fmt(t("founder.overview.rc.exhaustedAt", "credit gone at the check {ago}"), { ago: timeAgo(r.creditCheckedAt, t) }) : t("founder.overview.rc.exhausted", "credit gone at the last check"));
  }
  if (r.paid !== null && r.paid > 0) parts.push(fmt(t("founder.overview.rc.paid", "paid {amount}"), { amount: money(r.paid, r.currency) }));
  if (r.updatedAt) parts.push(fmt(t("founder.overview.rc.updated", "updated {ago}"), { ago: timeAgo(r.updatedAt, t) }));
  return parts.join(" · ");
}

function Stat({ label, value, tone, hint }: { label: string; value: number; tone: Tone; hint: string }) {
  const color = TONE_FILL[tone];
  return (
    <li className="min-w-0 rounded-2xl px-3.5 py-3 ring-1" style={{ background: `${color}14`, boxShadow: `inset 0 0 0 1px ${color}2e` } as CSSProperties}>
      <p className="truncate text-[13px] font-bold uppercase tracking-[0.06em] text-ink-muted max-sm:text-[13.5px]">{label}</p>
      <p className="mt-0.5 font-display text-[28px] font-bold leading-tight tabular-nums" style={{ color: tone === "green" || tone === "muted" ? undefined : color }}>{value}</p>
      <p className="text-[13px] leading-snug text-ink-muted max-sm:text-[13.5px]">{hint}</p>
    </li>
  );
}

/** Recharge and connection of every switched on AI provider: who needs balance now, who runs low, who is connected and who is not. */
export function RechargePanel({ part, onRetry, lead, provider, onClearProvider }: { part: Part<RechargeSummary> | null; onRetry: () => void; lead?: ReactNode; provider?: string | null; onClearProvider?: () => void }) {
  // Two columns from xl up. Left: the provider rings (the lead), the four counts and the connection problems. Right: the recharge list.
  // The right list shows as many rows as fit in the height of the left column, so the two end on the same line.
  // A failed read shows its message once, on the left; the right column then stays empty.
  const leftRef = useRef<HTMLDivElement>(null);
  const [leftHeight, setLeftHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = leftRef.current;
    if (!el) return;
    const read = () => setLeftHeight((h) => (h !== null && Math.abs(h - el.offsetHeight) < 2 ? h : el.offsetHeight));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="grid gap-x-10 gap-y-5 xl:grid-cols-2">
      <div ref={leftRef} className="flex min-w-0 flex-col gap-5 xl:self-start">
        {lead}
        <Async part={part} onRetry={onRetry} rows={3}>
          {(s) => <Left s={s} />}
        </Async>
      </div>
      {part && !part.ok ? null : (
        <div className="min-w-0">
          <Async part={part} onRetry={onRetry} rows={4}>
            {(s) => <Status s={s} availableHeight={leftHeight} provider={provider ?? null} onClear={onClearProvider} />}
          </Async>
        </div>
      )}
    </div>
  );
}

/** The four counts, then the connection problems. */
function Left({ s }: { s: RechargeSummary }) {
  const t = useT();
  const unavailable = s.unavailable.map((k) => KIND_LABEL[k]).join(", ");
  return (
    <>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-2">
        <Stat label={t("founder.overview.rc.now", "Recharge now")} value={s.counts.now} tone={s.counts.now > 0 ? "red" : "green"} hint={t("founder.overview.rc.nowHint", "used up or credit gone")} />
        <Stat label={t("founder.overview.rc.low", "Running low")} value={s.counts.low} tone={s.counts.low > 0 ? "amber" : "green"} hint={fmt(t("founder.overview.rc.lowHint", "{p}% or more handed out"), { p: 90 })} />
        <Stat label={t("founder.overview.rc.connected", "Connected")} value={s.counts.connected} tone="green" hint={t("founder.overview.rc.connectedHint", "LLM keys checked and working")} />
        <Stat label={t("founder.overview.rc.failed", "Not connected")} value={s.counts.failed} tone={s.counts.failed > 0 ? "red" : "green"} hint={t("founder.overview.rc.failedHint", "key rejected or missing")} />
      </ul>

      {s.unavailable.length > 0 && (
        <p role="note" className="rounded-xl bg-status-warning-bg px-3.5 py-2.5 text-[14px] text-status-warning-text max-sm:text-[15px]">
          {fmt(t("founder.overview.rc.partial", "The {kinds} list could not be read, so it is left out here."), { kinds: unavailable })}
        </p>
      )}

      <div>
        <SubHead>{t("founder.overview.rc.connection", "Connection")}</SubHead>
        {s.problems.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-[#EAF7EF] px-3.5 py-3 text-[14.5px] font-medium text-[#1B7A47]">
            <CircleCheck size={17} aria-hidden="true" className="shrink-0" />
            {t("founder.overview.rc.allConnected", "Every switched on provider has a key that was not rejected.")}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-ink/10">
            {s.problems.map((r) => (
              <li key={`${r.kind}-${r.name}`}>
                <Link href={SUPER_ADMIN_SETTINGS_PATH} className="-mx-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl px-2 py-2 hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
                  <Pill tone="red">{r.connection === "failed" ? t("founder.overview.rc.rejected", "Key rejected") : t("founder.overview.rc.noKey", "No API key")}</Pill>
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">
                    {r.name} <span className="font-normal text-ink-muted">{KIND_LABEL[r.kind]}</span>
                  </span>
                  {r.connection === "failed" && r.checkedAt && <span className="text-[13.5px] text-ink-muted">{fmt(t("founder.overview.rc.checked", "checked {ago}"), { ago: timeAgo(r.checkedAt, t) })}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[13.5px] leading-snug text-ink-muted max-sm:text-[14.5px]">
          {s.counts.notChecked > 0 ? `${fmt(t("founder.overview.rc.notChecked", "{n} LLM keys are stored but not checked yet."), { n: s.counts.notChecked })} ` : ""}
          {t("founder.overview.rc.speechNote", "For STT and TTS the platform knows only whether a key is stored, not whether it works. Balances are what was recorded and handed out, not what clients used.")}
        </p>
      </div>
    </>
  );
}

const WIDE = "(min-width: 1280px)";

/**
 * The recharge list: most urgent first, with the balance, what is handed out, what was paid and when it was updated.
 * From xl up it shows as many rows as fit in `availableHeight` (the height of the left column) and links to the rest;
 * below xl it shows the first ROWS_SHOWN with a button. Rows that are not shown stay in the page, out of the flow, so they can still be measured.
 */
function Status({ s, availableHeight, provider, onClear }: { s: RechargeSummary; availableHeight: number | null; provider: string | null; onClear?: () => void }) {
  const t = useT();
  // With a provider chosen, the list holds only its rows (one per service it serves), all shown. Otherwise it is every switched on provider.
  const chosen = provider !== null;
  const rows = chosen ? s.rows.filter((r) => providerKey(r.name) === providerKey(provider)) : s.rows;
  const [showAll, setShowAll] = useState(false);
  const [wide, setWide] = useState(false);
  const [fit, setFit] = useState<number | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const headRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const mq = window.matchMedia(WIDE);
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (chosen || !wide || availableHeight === null || !list) {
      setFit(null);
      return;
    }
    const heights = Array.from(list.children).map((li) => (li as HTMLElement).offsetHeight);
    const room = availableHeight - (headRef.current?.offsetHeight ?? 0);
    const LINK = 40; // the "and N more" line
    let used = 0;
    let n = 0;
    for (const h of heights) {
      const more = n + 1 < heights.length;
      if (used + h + (more ? LINK : 0) > room) break;
      used += h;
      n += 1;
    }
    const next = Math.min(heights.length, Math.max(3, n));
    setFit((cur) => (cur === next ? cur : next));
  }, [chosen, wide, availableHeight, s.rows]);

  const visible = (i: number) => chosen || (wide && fit !== null ? i < fit : showAll || i < ROWS_SHOWN);
  const hiddenClass = wide ? "pointer-events-none invisible absolute inset-x-0" : "hidden";
  const more = chosen ? 0 : s.rows.length - (wide && fit !== null ? fit : ROWS_SHOWN);

  return (
    <div>
      <div ref={headRef} className="flex flex-wrap items-baseline justify-between gap-x-3">
        <SubHead>{chosen ? fmt(t("founder.overview.rc.titleFor", "Recharge status: {name}"), { name: provider }) : t("founder.overview.rc.title", "Recharge status")}</SubHead>
        {chosen && onClear && (
          <button type="button" onClick={onClear} className="min-h-9 rounded-lg px-1 text-[14px] font-semibold text-accent-violet-600 hover:text-accent-violet-700 max-sm:min-h-[44px]">
            {t("founder.overview.rc.showAll", "Show all providers")}
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-[#F3F8F5] px-3.5 py-3 text-[14.5px] text-ink-muted">
          {chosen ? fmt(t("founder.overview.rc.noneFor", "No recharge status for {name}. It may be switched off."), { name: provider }) : t("founder.overview.rc.none", "No AI provider is switched on.")}
        </p>
      ) : (
        <ul ref={listRef} className="relative flex flex-col divide-y divide-ink/10">
          {rows.map((r, i) => {
            const need = NEED[r.need];
            const color = TONE_FILL[need.tone];
            const detail = detailLine(r, t);
            return (
              <li key={`${r.kind}-${r.name}`} className={cn(!visible(i) && hiddenClass)} aria-hidden={visible(i) ? undefined : true}>
                <Link href={r.kind === "LLM" ? SUPER_ADMIN_SETTINGS_PATH : SUPER_ADMIN_TOKENS_PATH} tabIndex={visible(i) ? undefined : -1} className="-mx-2 block rounded-xl px-2 py-2.5 transition-colors hover:bg-[#F3F8F5] max-sm:min-h-[44px]">
                  <span className="flex items-center gap-2">
                    <Pill tone={need.tone}>{t(need.key, need.label)}</Pill>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink max-sm:text-[16px]">
                      {r.name} <span className="font-normal text-ink-muted">{KIND_LABEL[r.kind]}</span>
                    </span>
                    {r.left !== null && r.unit && <span className="shrink-0 text-[14px] font-semibold tabular-nums text-ink">{fmt(t("founder.overview.rc.left", "{n} left"), { n: formatCompactIn(r.left) })}</span>}
                  </span>
                  {r.givenPct !== null && (
                    <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[#E6EFEA]" aria-hidden="true">
                      <i className="ov-grow block h-full rounded-full" style={{ width: `${Math.max(2, r.givenPct)}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)` }} />
                    </span>
                  )}
                  {detail && <span className="mt-1 block text-[13.5px] leading-snug text-ink-muted max-sm:text-[14.5px]">{detail}</span>}
                  {chosen && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-[13.5px] leading-snug text-ink-muted max-sm:text-[14.5px]">
                      <i aria-hidden="true" className="block h-2 w-2 shrink-0 rounded-full" style={{ background: TONE_FILL[CONNECTION[r.connection].tone] }} />
                      {t(CONNECTION[r.connection].key, CONNECTION[r.connection].label)}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more > 0 &&
        (wide ? (
          <Link href={SUPER_ADMIN_SETTINGS_PATH} className="mt-1 inline-flex min-h-9 items-center rounded-lg px-1 text-[14.5px] font-semibold text-accent-violet-600 hover:text-accent-violet-700">
            {fmt(t("founder.overview.rc.more", "and {n} more in the AI Service Console"), { n: more })}
          </Link>
        ) : (
          <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="mt-1 min-h-9 rounded-lg px-1 text-[14.5px] font-semibold text-accent-violet-600 hover:text-accent-violet-700 max-sm:min-h-[44px]">
            {showAll ? t("founder.overview.rc.fewer", "Show fewer") : fmt(t("founder.overview.rc.all", "Show all {n} providers"), { n: rows.length })}
          </button>
        ))}
    </div>
  );
}
