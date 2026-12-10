import type { ReactNode } from "react";
import { AudioLines, Bot, ChartNoAxesColumn, Info, Layers, Mic, Package, Users } from "lucide-react";
import { cn } from "@/app/common/lib/utils";
import { ProviderIcon } from "@/app/components/agent-studio/provider-icon";
import { ALL_MODELS } from "@/app/mockup-data/agent-studio";
import type { ClientTenant } from "@/app/mockup-data/founder-clients";

/** A model of the Agent Config catalog, so the usage lists show the same LLM, TTS and STT models and the same logos. */
const MODEL_BY_ID = new Map(ALL_MODELS.map((m) => [m.id, m]));
function modelInfo(id: string) {
  const m = MODEL_BY_ID.get(id);
  const vendor = m?.vendor ?? id;
  const label = m ? (m.name.toLowerCase().includes(vendor.toLowerCase()) ? m.name : `${vendor} ${m.name}`) : id;
  return { vendor, label };
}

function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl bg-[#E8F6EE] shadow-[inset_0_1px_0_#fff]", className)}>{children}</span>;
}

/** One model: logo, name, amount and a share bar. `stacked` puts the bar under the name, for the narrow TTS and STT columns. */
function UsageRow({ id, amount, percent, stacked }: { id: string; amount: string; percent: number; stacked?: boolean }) {
  const { vendor, label: name } = modelInfo(id);
  const bar = (
    <div className="h-[9px] min-w-[80px] flex-1 overflow-hidden rounded-full bg-[#E6EAEA]" role="progressbar" aria-label={name} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-gradient-to-r from-[#0DB04B] to-[#22C55E]" style={{ width: `${percent}%` }} />
    </div>
  );
  const pill = <span className="w-[56px] shrink-0 rounded-full bg-[#DFF4E8] py-1 text-center text-[13.5px] font-semibold text-[#1B7A47]">{percent}%</span>;
  if (stacked) {
    return (
      <li className="flex items-start gap-3 border-b border-[#E3EEE7] py-3 last:border-0">
        <Tile><ProviderIcon name={vendor} /></Tile>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-[14.5px] font-semibold text-ink">{name}</span>
            <span className="shrink-0 text-[13px] text-ink-muted">{amount}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">{bar}{pill}</div>
        </div>
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#E3EEE7] py-2.5 last:border-0">
      <Tile><ProviderIcon name={vendor} /></Tile>
      <span className="w-[210px] shrink-0 text-[15px] font-semibold text-ink">{name}</span>
      <span className="w-[110px] shrink-0 text-[14px] text-ink">{amount}</span>
      {bar}
      {pill}
    </li>
  );
}

/** A bordered section of the card: icon, title, the period, and the total on the right. */
function Panel({ icon, title, note, total, children, className }: { icon: ReactNode; title: string; note: string; total: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("rounded-2xl border border-[#E3EEE7] bg-white p-4 shadow-[0_2px_8px_rgba(41,123,85,0.05)]", className)}>
      <header className="mb-1 flex items-center gap-3 border-b border-[#E3EEE7] pb-3">
        <Tile className="h-[44px] w-[44px] bg-[#DFF1E7]">{icon}</Tile>
        <h3 className="min-w-0 flex-1 font-display text-[17px] font-bold leading-tight text-ink">
          {title}
          <span className="block text-[12.5px] font-normal text-ink-muted">{note}</span>
        </h3>
        <span className="shrink-0 rounded-full bg-[#EDF7F1] px-3 py-1 font-display text-[14px] font-bold text-[#1B7A47]">{total}</span>
      </header>
      {children}
    </section>
  );
}

const fmtShare = (value: number, total: number) => Math.round((value / total) * 100);

/** The Plan & Consumption card of Founder > Client Portfolio: plan facts, model-wise and TTS-wise usage, and a totals strip. */
export function PlanConsumption({ tenant: c, totalAgents, labels }: { tenant: ClientTenant; totalAgents: number; labels: { title: string; plan: string; users: string; seats: string; models: string; tts: string; stt: string; last30: string; overview: string; llm: string; ttsMin: string; sttMin: string; topModel: string; topTts: string; topStt: string } }) {
  const totalTokens = c.models.reduce((sum, m) => sum + m.tokensM, 0);
  const totalMinutes = c.tts.reduce((sum, m) => sum + m.minK, 0);
  const totalSttMinutes = c.stt.reduce((sum, m) => sum + m.minK, 0);
  const top = (list: { id: string; v: number }[]) => modelInfo([...list].sort((a, b) => b.v - a.v)[0].id).label;
  const stats = [
    { label: labels.llm, value: `${totalTokens.toFixed(1)} M` },
    { label: labels.ttsMin, value: `${totalMinutes.toFixed(1)} K` },
    { label: labels.sttMin, value: `${totalSttMinutes.toFixed(1)} K` },
    { label: labels.topModel, value: top(c.models.map((m) => ({ id: m.id, v: m.tokensM }))) },
    { label: labels.topTts, value: top(c.tts.map((m) => ({ id: m.id, v: m.minK }))) },
    { label: labels.topStt, value: top(c.stt.map((m) => ({ id: m.id, v: m.minK }))) },
  ];

  return (
    <section aria-label={labels.title} className="rounded-[22px] bg-white/90 p-5 shadow-[0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff]">
      <h2 className="mb-3 flex items-center gap-2 font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
        {labels.title}
        <Info size={16} strokeWidth={1.8} className="text-ink-muted" aria-hidden="true" />
      </h2>

      {/* Plan facts */}
      <div className="grid gap-4 rounded-2xl bg-[#F1F8F4] p-4 sm:grid-cols-3 sm:gap-0">
        {[
          { icon: <Layers size={26} strokeWidth={1.7} className="text-[#1B7A47]" />, label: labels.plan, value: <span className="mt-1 inline-block rounded-full bg-[#DFF4E8] px-5 py-1 font-display text-[20px] font-bold text-[#1B7A47]">{c.plan}</span> },
          { icon: <Users size={26} strokeWidth={1.7} className="text-[#1B7A47]" />, label: labels.users, value: <span className="font-display text-[26px] font-bold leading-tight text-ink">{c.seats.toLocaleString("en-IN")}</span> },
          { icon: <Bot size={26} strokeWidth={1.7} className="text-[#1B7A47]" />, label: labels.seats, value: <span className="font-display text-[26px] font-bold leading-tight text-ink">{totalAgents}</span> },
        ].map((f, i) => (
          <div key={f.label} className={cn("flex items-center gap-4 sm:px-5", i > 0 && "sm:border-l sm:border-[#D6E6DD]")}>
            <Tile className="h-[52px] w-[52px] bg-[#E3F3EA]">{f.icon}</Tile>
            <div>
              <p className="text-[14.5px] text-ink">{f.label}</p>
              {f.value}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-4">
        <Panel icon={<Package size={22} strokeWidth={1.8} className="text-[#1B7A47]" />} title={labels.models} note={labels.last30} total={`${totalTokens.toFixed(1)} M tokens`}>
          <ul>
            {c.models.map((m) => (
              <UsageRow key={m.id} id={m.id} amount={`${m.tokensM.toFixed(1)} M tokens`} percent={fmtShare(m.tokensM, totalTokens)} />
            ))}
          </ul>
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel icon={<AudioLines size={22} strokeWidth={1.8} className="text-[#1B7A47]" />} title={labels.tts} note={labels.last30} total={`${totalMinutes.toFixed(1)} K min`}>
            <ul>
              {c.tts.map((m) => (
                <UsageRow stacked key={m.id} id={m.id} amount={`${m.minK.toFixed(1)} K min`} percent={fmtShare(m.minK, totalMinutes)} />
              ))}
            </ul>
          </Panel>
          <Panel icon={<Mic size={22} strokeWidth={1.8} className="text-[#1B7A47]" />} title={labels.stt} note={labels.last30} total={`${totalSttMinutes.toFixed(1)} K min`}>
            <ul>
              {c.stt.map((m) => (
                <UsageRow stacked key={m.id} id={m.id} amount={`${m.minK.toFixed(1)} K min`} percent={fmtShare(m.minK, totalSttMinutes)} />
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      {/* Totals strip */}
      <div className="mt-4 flex flex-wrap items-center gap-y-3 rounded-2xl bg-[#EDF7F1] px-4 py-3">
        <div className="flex items-center gap-3 pr-5">
          <Tile className="h-[44px] w-[44px] bg-[#DFF1E7]"><ChartNoAxesColumn size={22} strokeWidth={1.9} className="text-[#1B7A47]" /></Tile>
          <span className="font-display text-[17px] font-bold text-ink">{labels.overview}</span>
        </div>
        <dl className="grid min-w-[min(280px,100%)] flex-1 grid-cols-2 gap-y-3 sm:grid-cols-3 xl:grid-cols-6">
          {stats.map((s, i) => (
            <div key={s.label} className={cn("px-3 text-center", i > 0 && "xl:border-l xl:border-[#D6E6DD]")}>
              <dt className="text-[13.5px] text-ink">{s.label}</dt>
              <dd className="font-display text-[20px] font-bold text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
