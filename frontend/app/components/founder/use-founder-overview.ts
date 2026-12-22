"use client";

import { useCallback, useEffect, useState } from "react";
import { verifyAuditLog, type AuditVerify } from "@/app/components/audit/audit-api";
import { EMPTY_OVERVIEW, loadOverview, type OverviewData } from "@/app/components/founder/overview-api";

/** The page reads everything again this often while it is open and visible, and at once when the Founder presses Refresh. */
const REFRESH_MS = 120_000;

export type ChainCheck = { state: "idle" } | { state: "running" } | { state: "done"; result: AuditVerify } | { state: "error"; message: string };

/**
 * The live data of the Founder Overview. Every section fills in as its own call answers; an older answer stays on screen while a newer one
 * is read, so nothing blanks out on a refresh. An answer that belongs to a round that was replaced is dropped.
 * The audit chain check is not part of the refresh: it walks the whole log, so it runs only when the Founder asks.
 */
export function useFounderOverview() {
  const [data, setData] = useState<OverviewData>(EMPTY_OVERVIEW);
  /** The round the Founder or the timer asked for, and the last round that finished. They differ while a read is in flight. */
  const [requested, setRequested] = useState(1);
  const [finished, setFinished] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  /** The time the figures are worked out against (ages in days). It is state, set when a round finishes, so rendering never reads the clock. */
  const [now, setNow] = useState(() => new Date());
  const [chain, setChain] = useState<ChainCheck>({ state: "idle" });

  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    void loadOverview((key, value) => {
      if (!cancelled) setData((d) => ({ ...d, [key]: value }));
    }, now).then(() => {
      if (cancelled) return;
      const stamp = new Date();
      setFinished(requested);
      setUpdatedAt(stamp);
      setNow(stamp);
    });
    return () => {
      cancelled = true;
    };
  }, [requested]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setRequested((n) => n + 1);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const refresh = useCallback(() => setRequested((n) => n + 1), []);

  const verifyChain = useCallback(() => {
    setChain({ state: "running" });
    verifyAuditLog().then(
      (result) => setChain({ state: "done", result }),
      (e) => setChain({ state: "error", message: e instanceof Error && e.message ? e.message : "The check could not run." })
    );
  }, []);

  return { data, now, refresh, refreshing: requested !== finished, updatedAt, chain, verifyChain };
}
