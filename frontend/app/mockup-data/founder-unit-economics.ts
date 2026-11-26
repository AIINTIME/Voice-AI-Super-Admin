/** Sample figures for Founder > Unit Economics & Targets. Frontend only: no API call. [TO CONFIRM] Replace with real data when the backend exists.
 *  The series are worked out from fixed formulas, so the server and the browser draw the same chart. */
import { REVENUE_DAILY } from "@/app/mockup-data/founder-revenue";

/** A smooth rise or fall from `start` to `end` over `n` points, with a small repeatable wobble. The last point is exactly `end`. */
function series(start: number, end: number, n: number, wobble: number, phase = 0): number[] {
  return Array.from({ length: n }, (_, i) => {
    if (i === n - 1) return end;
    const t = i / (n - 1);
    return Math.round((start + (end - start) * t + Math.sin(i * 1.9 + phase) * wobble * (1 - t * 0.4)) * 100) / 100;
  });
}

/** Platform cost this month, in rupees, and the savings from cache and routing. [TO CONFIRM] Sample figures.
 *  Total cost matches the month-to-date cost (₹3.92 L) used in the revenue trend below. */
export const MONTH_COST_INR = 392000;
export const CACHE_ROUTING_SAVINGS_INR = 118000;
/** Savings as a percent of what the month would have cost without cache and routing. */
export const SAVINGS_PERCENT = Math.round((CACHE_ROUTING_SAVINGS_INR / (MONTH_COST_INR + CACHE_ROUTING_SAVINGS_INR)) * 1000) / 10;

const inr = (v: number) => `₹${new Intl.NumberFormat("en-IN").format(v)}`;
/** Rupees in lakh, for the large totals. */
const lakh = (v: number) => `₹${(v / 100000).toFixed(2)} L`;

/** Headline tiles, each with a small trend line. `good` says whether the move is the right way for the business (a lower cost per minute is good). `sub` is a second line of the same tile. */
export const UE_KPIS: readonly {
  id: string; label: string; value: string; sub?: string; delta: string; up: boolean; good: boolean; tone: "green" | "violet" | "blue" | "orange"; spark: number[];
}[] = [
  { id: "costPerMin", label: "Cost per Billable Minute (Blended)", value: "₹2.10", delta: "-6.7%", up: false, good: true, tone: "green", spark: series(2.35, 2.1, 24, 0.05, 0.4) },
  { id: "marginPerMin", label: "Average Margin per Minute", value: "₹4.55", delta: "+9.4%", up: true, good: true, tone: "violet", spark: series(4.05, 4.55, 24, 0.09, 1.7) },
  { id: "savings", label: "Savings from Cache and Routing", value: lakh(CACHE_ROUTING_SAVINGS_INR), sub: `${SAVINGS_PERCENT}% of cost without them`, delta: "+3.1 pp", up: true, good: true, tone: "blue", spark: series(17.8, SAVINGS_PERCENT, 24, 0.5, 2.6) },
  { id: "totalCost", label: "Total Platform Cost (This Month)", value: inr(MONTH_COST_INR), delta: "+5.2%", up: true, good: false, tone: "orange", spark: series(2.6, 3.92, 24, 0.1, 3.9) },
];

/** Contribution margin per day, in percent, 24 Oct to 23 Nov. */
export const CM_DAILY = series(57, 68.4, 31, 1.3, 0.8);
export const CM_TARGET = 65;

/** Where each rupee of revenue goes. Shares add up to 100. */
export const COST_BREAKDOWN = [
  { label: "Model / AI (Inference)", share: 38, color: "#1E9E5A" },
  { label: "Infra & Cloud", share: 18, color: "#4A9BF5" },
  { label: "Platform & Ops", share: 14, color: "#A56EEF" },
  { label: "Support & Service", share: 10, color: "#F7B731" },
  { label: "Other", share: 20, color: "#E5E7EB" },
] as const;

/** Per active user, per month. */
export const PER_USER = [
  { id: "arpu", label: "ARPU", value: "₹1,950", delta: "+8.6%", up: true, good: true },
  { id: "variable", label: "Variable Cost", value: "₹620", delta: "-6.1%", up: false, good: true },
  { id: "contribution", label: "Contribution (₹)", value: "₹1,330", delta: "+12.8%", up: true, good: true },
  { id: "margin", label: "Contribution Margin", value: "68.4%", delta: "+4.2 pp", up: true, good: true },
] as const;

export const LTV = 38730;
export const CAC = 8420;
export const PAYBACK = { value: "2.8 months", delta: "-0.6 months", up: false, good: true };

/** Revenue and total cost per day, in lakh rupees. The last points are ₹12.40 L and ₹3.92 L. */
export const REVENUE_L = REVENUE_DAILY.map((v) => Math.round((v / REVENUE_DAILY[REVENUE_DAILY.length - 1]) * 12.4 * 100) / 100);
export const COST_L = REVENUE_L.map((v, i) => (i === REVENUE_L.length - 1 ? 3.92 : Math.round(v * 0.3161 * 100) / 100));

/** Month to date against the monthly targets. */
export const TARGET_PROGRESS = [
  { id: "revenue", label: "Revenue", actual: "₹12.40 L", target: "₹15.00 L", percent: 83, color: "#1E9E5A", tone: "green" },
  { id: "users", label: "Active Users", actual: "1,500", target: "1,800", percent: 83, color: "#4A9BF5", tone: "blue" },
  { id: "cm", label: "Contribution Margin", actual: "68.4%", target: "65.0%", percent: 105, color: "#A56EEF", tone: "violet" },
] as const;

/** The scorecard. `better` says which way is good. The change against target and the status are worked out from the numbers. */
export interface UeKpiRow {
  id: string;
  label: string;
  note?: string;
  current: number;
  target: number;
  better: "higher" | "lower";
  /** How to show the numbers and the gap. */
  kind: "rupee" | "percent" | "ratio" | "months";
}

export const UE_TABLE: UeKpiRow[] = [
  { id: "arpu", label: "ARPU", note: "(per user/month)", current: 1950, target: 1800, better: "higher", kind: "rupee" },
  { id: "cac", label: "CAC", note: "(customer acquisition cost)", current: 8420, target: 9500, better: "lower", kind: "rupee" },
  { id: "ltv", label: "LTV", note: "(12 months)", current: 38730, target: 36000, better: "higher", kind: "rupee" },
  { id: "ltvcac", label: "LTV / CAC", current: 4.6, target: 4.0, better: "higher", kind: "ratio" },
  { id: "cm", label: "Contribution Margin", current: 68.4, target: 65, better: "higher", kind: "percent" },
  { id: "payback", label: "Payback Period", current: 2.8, target: 3.5, better: "lower", kind: "months" },
];
