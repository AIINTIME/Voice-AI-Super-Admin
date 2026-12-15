"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Minus, Move, Plus, Search, X } from "lucide-react";
import type { BoardCatalog, DashboardLayout, DashboardZone } from "@/app/components/dashboard/kpi-catalog";
import { cn } from "@/app/common/lib/utils";
import { useMediaQuery } from "@/app/common/lib/use-media-query";

type TFn = (key: string, fallback?: string) => string;
export type KpiVariant = "grid" | "preview" | "ghost";

/** The three heights a phone's Add KPI sheet rests at: a bar (page fully visible), half the screen, and nearly all of it. */
type SheetSnap = "peek" | "half" | "full";
const SNAPS: SheetSnap[] = ["peek", "half", "full"];
const snapPx = (k: SheetSnap): number => {
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  if (k === "peek") return 96;
  if (k === "half") return Math.min(Math.round(vh * 0.52), 480);
  return Math.max(320, Math.min(vh - 120, 780));
};

/** Key of the empty drop slot shown while an item from the panel is dragged over the page. */
const SLOT = "__slot__";
const ZONES: DashboardZone[] = ["kpi", "widget"];
const DRAG_THRESHOLD_PX = 6;
const GRID_SLACK_PX = 40;
// A swap only starts once the pointer is well inside the card under it. With cards of different sizes this stops two
// neighbours from trading places back and forth under a still pointer.
const SWAP_INSET: Record<DashboardZone, number> = { kpi: 0.15, widget: 0.25 };

const listOf = (layout: DashboardLayout, zone: DashboardZone): string[] => (zone === "kpi" ? layout.kpis : layout.widgets);
const withList = (layout: DashboardLayout, zone: DashboardZone, list: string[]): DashboardLayout =>
  zone === "kpi" ? { ...layout, kpis: list } : { ...layout, widgets: list };

interface DragView {
  id: string;
  zone: DashboardZone;
  source: "grid" | "panel";
  /** Index in that area's list (without the dragged item) where it would land; null = not over its area. */
  slot: number | null;
  w: number;
  h: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  overPanel: boolean;
}

interface Session {
  id: string;
  zone: DashboardZone;
  source: "grid" | "panel";
  pointerId: number;
  sx: number;
  sy: number;
  started: boolean;
  w: number;
  h: number;
  ox: number;
  oy: number;
  slot: number | null;
  overPanel: boolean;
}

interface KpiBoardProps {
  /** The items this board can show (and the Add KPI panel can offer). */
  catalog: BoardCatalog;
  layout: DashboardLayout;
  onChange: (layout: DashboardLayout) => void;
  /** Edit mode: the panel is open, items wiggle, can be dragged and removed. */
  editing: boolean;
  /** Where the panel is placed: the app shell's right-hand slot, a sibling of the main frame (not an overlay). */
  dock: HTMLElement | null;
  onClose: () => void;
  labelOf: (id: string) => string;
  describeOf: (id: string) => string;
  renderCard: (id: string, variant: KpiVariant) => ReactNode;
  t: TFn;
}

/** Draws a large widget at its natural width, scaled to the width of its tile, and sizes the tile to the scaled height,
 *  so the whole card is always visible (nothing is cropped). */
function FitPreview({ naturalWidth, children }: { naturalWidth: number; children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ scale: 0.5, height: 0 });
  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return undefined;
    const measure = () => {
      const scale = outer.clientWidth / naturalWidth;
      setBox({ scale, height: inner.offsetHeight * scale });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [naturalWidth]);
  return (
    <div ref={outerRef} className="kpi-fit" style={{ height: box.height || undefined }}>
      <div ref={innerRef} className="kpi-fit-inner" style={{ width: naturalWidth, transform: `scale(${box.scale})` }}>
        {children}
      </div>
    </div>
  );
}

export function KpiBoard({ catalog, layout, onChange, editing, dock, onClose, labelOf, describeOf, renderCard, t }: KpiBoardProps) {
  const [view, setView] = useState<DragView | null>(null);
  const [popId, setPopId] = useState<string | null>(null);
  const [intro, setIntro] = useState(true);
  const [shown, setShown] = useState(editing);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  // Phones get a bottom sheet with one Add / Remove button per row; dragging a card out of a scaled preview does not suit a touch screen.
  // Same breakpoint as the bottom-sheet rules in dashboard.css.
  const compact = useMediaQuery("(max-width: 899px)");
  const [snap, setSnap] = useState<SheetSnap>("half");
  if (!editing && snap !== "half") setSnap("half"); // each time the sheet opens it starts at half height
  const KPI_META = catalog.meta;
  const zoneOf = (id: string): DashboardZone => KPI_META[id]?.zone ?? "kpi";

  const gridRefs = useRef<Record<DashboardZone, HTMLDivElement | null>>({ kpi: null, widget: null });
  const panelRef = useRef<HTMLElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const session = useRef<Session | null>(null);
  const latest = useRef({ layout, onChange, editing, onClose, compact: false });
  const prevPos = useRef(new Map<string, { x: number; y: number }>());
  const popTimer = useRef<number | undefined>(undefined);

  // Keep the pointer handlers (attached once, below) reading current props.
  useLayoutEffect(() => {
    latest.current = { layout, onChange, editing, onClose, compact };
  });

  // Staggered entrance only on first paint; later changes are animated by the FLIP pass below.
  useEffect(() => {
    const id = window.setTimeout(() => setIntro(false), 1300);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => () => window.clearTimeout(popTimer.current), []);

  // Publish the sheet height: the sheet and the page's bottom padding both read it, so the page is never hidden behind the sheet.
  useEffect(() => {
    if (!compact || !editing) return undefined;
    const root = document.documentElement;
    const apply = () => root.style.setProperty("--kpi-sheet-h", `${snapPx(snap)}px`);
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.style.removeProperty("--kpi-sheet-h");
    };
  }, [compact, editing, snap]);

  // Mount the panel when editing starts; unmount it once the dock has finished closing.
  if (editing && !shown) setShown(true);
  useEffect(() => {
    if (editing) return undefined;
    const id = window.setTimeout(() => setShown(false), 460);
    return () => window.clearTimeout(id);
  }, [editing]);

  // One area's list as drawn: while dragging, the dragged item (or an empty slot for a new one) sits at its tentative index.
  const displayOf = (zone: DashboardZone): string[] => {
    const list = listOf(layout, zone);
    if (view && view.zone === zone && view.slot !== null) {
      const rest = list.filter((i) => i !== view.id);
      rest.splice(view.slot, 0, view.source === "grid" ? view.id : SLOT);
      return rest;
    }
    return list;
  };

  // FLIP: when the order changes, every item glides from its old position to its new one.
  // offsetLeft/offsetTop ignore transforms, so the numbers stay stable while a glide is in flight.
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>();
    for (const zone of ZONES) {
      gridRefs.current[zone]?.querySelectorAll<HTMLElement>("[data-kpi-item]").forEach((el) => {
        const key = el.dataset.kpiItem as string;
        const x = el.offsetLeft;
        const y = el.offsetTop;
        next.set(key, { x, y });
        const before = prevPos.current.get(key);
        if (before && (before.x !== x || before.y !== y)) {
          el.style.transition = "none";
          el.style.transform = `translate(${before.x - x}px, ${before.y - y}px)`;
          void el.offsetWidth; // commit the starting frame
          el.style.transition = "transform 0.3s cubic-bezier(0.22, 0.8, 0.24, 1)";
          el.style.transform = "";
        }
      });
    }
    prevPos.current = next;
  });

  // Pointer handling. One set of window listeners for the life of the board; they act only while a press is in progress.
  useEffect(() => {
    const ptr = { x: 0, y: 0 };
    let raf = 0;
    let vy = 0; // auto-scroll speed in px per frame while the pointer is near the top or bottom edge of what is visible

    const endDrag = () => {
      session.current = null;
      vy = 0;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      document.body.classList.remove("kpi-dragging");
    };

    // Finds the slot under the pointer. A KPI card only ever moves among the KPI cards, a chart or table only among the charts and tables.
    const place = (s: Session) => {
      const grid = gridRefs.current[s.zone];
      if (!grid || s.overPanel) return;
      const gr = grid.getBoundingClientRect();
      const px = ptr.x - gr.left;
      const py = ptr.y - gr.top;
      const inGrid = px >= -GRID_SLACK_PX && px <= gr.width + GRID_SLACK_PX && py >= -GRID_SLACK_PX && py <= gr.height + GRID_SLACK_PX;

      let slot = s.slot;
      if (!inGrid) {
        if (s.source === "panel") slot = null; // an item already on the page keeps its last slot
      } else {
        const items = Array.from(grid.querySelectorAll<HTMLElement>("[data-kpi-item]"));
        const slotKey = s.source === "grid" ? s.id : SLOT;
        const own = items.findIndex((el) => el.dataset.kpiItem === slotKey);
        const inset = SWAP_INSET[s.zone];
        const hit = items.findIndex((el) => {
          const dx = el.offsetWidth * inset;
          const dy = el.offsetHeight * inset;
          return px >= el.offsetLeft + dx && px <= el.offsetLeft + el.offsetWidth - dx && py >= el.offsetTop + dy && py <= el.offsetTop + el.offsetHeight - dy;
        });
        if (items.length === 0) {
          slot = 0;
        } else if (hit === -1) {
          const last = items[items.length - 1];
          const afterLast = py > last.offsetTop + last.offsetHeight || (py >= last.offsetTop && px > last.offsetLeft + last.offsetWidth);
          if (afterLast) slot = items.length - (own === -1 ? 0 : 1);
        } else if (hit !== own) {
          // Same rule a sortable list uses: take the place of the item under the pointer.
          slot = hit;
        }
      }
      if (slot !== s.slot) {
        s.slot = slot;
        setView((v) => (v ? { ...v, slot } : v));
      }
    };

    // Holding a card near the top or bottom of the visible page scrolls the page, so a card can be carried to any place in a long board.
    const tick = () => {
      raf = 0;
      const s = session.current;
      const scroller = s ? gridRefs.current[s.zone]?.closest<HTMLElement>(".dashboard-page") : null;
      if (!s || !s.started || !scroller || vy === 0) return;
      scroller.scrollTop += vy;
      place(s); // the cards moved under a still finger
      raf = requestAnimationFrame(tick);
    };
    const steer = (s: Session) => {
      const scroller = gridRefs.current[s.zone]?.closest<HTMLElement>(".dashboard-page");
      if (!scroller) return;
      const r = scroller.getBoundingClientRect();
      const panel = panelRef.current;
      // On a phone the Add KPI sheet covers the bottom of the page: the visible area ends where it starts.
      const bottom = panel && getComputedStyle(panel).position === "fixed" ? Math.min(r.bottom, panel.getBoundingClientRect().top) : r.bottom;
      const EDGE = 72;
      const MAX = 16;
      vy = ptr.y < r.top + EDGE ? -Math.min(MAX, ((r.top + EDGE - ptr.y) / EDGE) * MAX) : ptr.y > bottom - EDGE ? Math.min(MAX, ((ptr.y - (bottom - EDGE)) / EDGE) * MAX) : 0;
      if (vy !== 0 && !raf) raf = requestAnimationFrame(tick);
    };

    const onMove = (ev: PointerEvent) => {
      const s = session.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      if (!s.started) {
        if (Math.hypot(ev.clientX - s.sx, ev.clientY - s.sy) < DRAG_THRESHOLD_PX) return;
        s.started = true;
        s.slot = s.source === "grid" ? listOf(latest.current.layout, s.zone).indexOf(s.id) : null;
        document.body.classList.add("kpi-dragging");
        setView({ id: s.id, zone: s.zone, source: s.source, slot: s.slot, w: s.w, h: s.h, x: ev.clientX, y: ev.clientY, ox: s.ox, oy: s.oy, overPanel: false });
      }
      ev.preventDefault();
      ptr.x = ev.clientX;
      ptr.y = ev.clientY;

      const ghost = ghostRef.current;
      if (ghost) ghost.style.transform = `translate3d(${ev.clientX - s.ox}px, ${ev.clientY - s.oy}px, 0) rotate(-1.2deg) scale(1.03)`;

      // Dropping a card on the panel removes it.
      const pr = panelRef.current?.getBoundingClientRect();
      const overPanel = s.source === "grid" && !latest.current.compact && !!pr && ev.clientX >= pr.left && ev.clientX <= pr.right && ev.clientY >= pr.top && ev.clientY <= pr.bottom;
      if (overPanel !== s.overPanel) {
        s.overPanel = overPanel;
        setView((v) => (v ? { ...v, overPanel } : v));
      }

      place(s);
      steer(s);
    };

    const onUp = (ev: PointerEvent) => {
      const s = session.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      const started = s.started;
      endDrag();
      if (!started) return;

      const { layout: current, onChange: commit } = latest.current;
      const currentList = listOf(current, s.zone);
      if (s.overPanel) {
        commit(withList(current, s.zone, currentList.filter((i) => i !== s.id)));
        setView(null);
        return;
      }
      if (s.slot === null) {
        setView(null); // released away from its area: nothing changes
        return;
      }
      const nextList = currentList.filter((i) => i !== s.id);
      nextList.splice(s.slot, 0, s.id);
      const changed = nextList.join("|") !== currentList.join("|");

      // Let the card settle into its slot, then commit.
      const slotEl = gridRefs.current[s.zone]?.querySelector<HTMLElement>(`[data-kpi-item="${s.source === "grid" ? s.id : SLOT}"]`);
      const ghost = ghostRef.current;
      if (slotEl && ghost) {
        const r = slotEl.getBoundingClientRect();
        ghost.style.transition = "transform 0.22s cubic-bezier(0.22, 0.8, 0.24, 1), width 0.22s ease, height 0.22s ease";
        ghost.style.width = `${r.width}px`;
        ghost.style.height = `${r.height}px`;
        ghost.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`;
        window.setTimeout(() => {
          if (changed) commit(withList(latest.current.layout, s.zone, nextList));
          setView(null);
        }, 230);
      } else {
        if (changed) commit(withList(current, s.zone, nextList));
        setView(null);
      }
    };

    const cancel = () => {
      if (!session.current) return;
      endDrag();
      setView(null);
    };

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (session.current) cancel();
      else if (latest.current.editing) latest.current.onClose();
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("kpi-dragging");
    };
  }, []);

  const press = (e: ReactPointerEvent<HTMLElement>, id: string, source: "grid" | "panel") => {
    if ((e.pointerType === "mouse" && e.button !== 0) || session.current) return;
    const zone = zoneOf(id);
    const rect = (e.currentTarget.closest<HTMLElement>("[data-kpi-item]") ?? e.currentTarget).getBoundingClientRect();
    let w = rect.width;
    let h = rect.height;
    let ox = e.clientX - rect.left;
    let oy = e.clientY - rect.top;
    if (source === "panel") {
      // A preview is a scaled-down card: the ghost grows to the size of the real items, centred under the pointer.
      const first = gridRefs.current[zone]?.querySelector<HTMLElement>("[data-kpi-item]");
      w = Math.min(first?.offsetWidth ?? (zone === "kpi" ? 210 : 440), zone === "kpi" ? 280 : 520);
      h = first?.offsetHeight ?? (zone === "kpi" ? 168 : 320);
      ox = w / 2;
      oy = h / 2;
    }
    session.current = { id, zone, source, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, started: false, w, h, ox, oy, slot: null, overPanel: false };
  };

  // Dragging the sheet's handle (or its title) resizes it live, then it settles on the nearest rest height; a flick carries it further.
  // A tap on the handle toggles half and full. Arrow keys do the same for keyboard users.
  const sheetDrag = useRef<{ id: number; y0: number; h0: number; lastY: number; lastT: number; v: number; moved: boolean } | null>(null);
  const settle = (next: SheetSnap) => {
    const el = panelRef.current;
    if (el) {
      el.style.transition = "height 0.28s cubic-bezier(0.22, 0.8, 0.24, 1)";
      el.style.height = `${snapPx(next)}px`;
      window.setTimeout(() => {
        el.style.transition = "";
        el.style.height = ""; // the published height now equals it
      }, 300);
    }
    setSnap(next);
  };
  const sheetHandle = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      const el = panelRef.current;
      if (!el) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      sheetDrag.current = { id: e.pointerId, y0: e.clientY, h0: el.getBoundingClientRect().height, lastY: e.clientY, lastT: performance.now(), v: 0, moved: false };
      el.style.transition = "none";
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = sheetDrag.current;
      const el = panelRef.current;
      if (!d || !el || e.pointerId !== d.id) return;
      const grow = d.y0 - e.clientY;
      if (Math.abs(grow) > 4) d.moved = true;
      const now = performance.now();
      if (now > d.lastT) d.v = (d.lastY - e.clientY) / (now - d.lastT); // px per ms, positive = growing
      d.lastY = e.clientY;
      d.lastT = now;
      el.style.height = `${Math.max(snapPx("peek"), Math.min(snapPx("full"), d.h0 + grow))}px`;
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const d = sheetDrag.current;
      const el = panelRef.current;
      if (!d || !el || e.pointerId !== d.id) return;
      sheetDrag.current = null;
      if (!d.moved) {
        settle(snap === "full" ? "half" : "full");
        return;
      }
      const projected = el.getBoundingClientRect().height + d.v * 160;
      settle(SNAPS.reduce((best, k) => (Math.abs(snapPx(k) - projected) < Math.abs(snapPx(best) - projected) ? k : best), snap));
    },
    onPointerCancel: () => {
      sheetDrag.current = null;
      settle(snap);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      const i = SNAPS.indexOf(snap);
      if (e.key === "ArrowUp") settle(SNAPS[Math.min(SNAPS.length - 1, i + 1)]);
      else if (e.key === "ArrowDown") settle(SNAPS[Math.max(0, i - 1)]);
      else if (e.key === "Enter" || e.key === " ") settle(snap === "full" ? "half" : "full");
      else return;
      e.preventDefault();
    },
  };

  const add = (id: string) => {
    const zone = zoneOf(id);
    const list = listOf(layout, zone);
    if (list.includes(id)) return;
    onChange(withList(layout, zone, [...list, id]));
    setPopId(id);
    window.clearTimeout(popTimer.current);
    popTimer.current = window.setTimeout(() => setPopId(null), 700);
  };

  const remove = (id: string) => {
    const zone = zoneOf(id);
    onChange(withList(layout, zone, listOf(layout, zone).filter((i) => i !== id)));
  };

  /** Moves a card one place earlier or later (the move handle's arrow keys). */
  const nudge = (id: string, step: -1 | 1) => {
    const zone = zoneOf(id);
    const list = [...listOf(layout, zone)];
    const i = list.indexOf(id);
    const j = i + step;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    onChange(withList(layout, zone, list));
  };

  const isAdded = (id: string) => listOf(layout, zoneOf(id)).includes(id);

  const q = query.trim().toLowerCase();
  const addedCount = layout.kpis.length + layout.widgets.length;
  const groups = catalog.categories.filter((c) => category === "all" || category === "added" || c.id === category)
    .map((c) => ({
      cat: c,
      // small KPI cards first, then the large charts and tables of that theme
      items: catalog.items.filter((m) => m.category === c.id && (category !== "added" || isAdded(m.id)) && (!q || `${labelOf(m.id)} ${describeOf(m.id)}`.toLowerCase().includes(q))).sort(
        (a, b) => Number(a.zone === "widget") - Number(b.zone === "widget")
      ),
    }))
    .filter((g) => g.items.length > 0);

  const panel =
    shown && dock
      ? createPortal(
          <aside
            ref={panelRef}
            data-snap={compact ? snap : undefined}
            className={cn("dashboard-page kpi-panel glass-sidebar", editing ? "is-in" : "is-out", view?.overPanel && "is-drop-remove")}
            aria-label={t("sadash.kpiPanel.title", "Add KPI")}
            inert={!editing}
          >
            <div className="kpi-panel-inner">
              {compact && (
                <div
                  className="kpi-sheet-handle"
                  role="button"
                  tabIndex={0}
                  aria-label={t("sadash.kpiPanel.resize", "Drag to resize the panel. Tap to expand or collapse.")}
                  {...sheetHandle}
                >
                  <span className="kpi-sheet-grab" aria-hidden="true" />
                </div>
              )}
              <div className="kpi-panel-head">
                {compact ? (
                  <div className="kpi-head-text" {...sheetHandle}>
                    <h2>{t("sadash.kpiPanel.title", "Add KPI")}</h2>
                    <p>{addedCount} {t("sadash.kpiPanel.onPage", "on your dashboard")}</p>
                  </div>
                ) : (
                  <h2>{t("sadash.kpiPanel.title", "Add KPI")}</h2>
                )}
                {compact && (
                  <button type="button" className="kpi-sheet-close" onClick={onClose} aria-label={t("sadash.kpiPanel.close", "Close")}>
                    <X size={18} strokeWidth={2.4} />
                  </button>
                )}
                <label className="kpi-search">
                  <Search size={15} aria-hidden="true" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("sadash.kpiPanel.search", "Search KPIs")} aria-label={t("sadash.kpiPanel.search", "Search KPIs")} />
                </label>
              </div>

              <div
                className="kpi-chips scrollbar-thin"
                role="tablist"
                // a plain mouse wheel scrolls the pills sideways
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
                }}
              >
                {[{ id: "all" as const, label: t("sadash.kpiCat.all", "All") }, ...(compact ? [{ id: "added" as const, label: `${t("sadash.kpiCat.added", "Added")} (${addedCount})` }] : []), ...catalog.categories.map((c) => ({ id: c.id, label: t(c.key, c.fallback) }))].map((c) => (
                  <button key={c.id} type="button" role="tab" aria-selected={category === c.id} className={category === c.id ? "is-on" : ""} onClick={() => setCategory(c.id)}>
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="kpi-panel-body scrollbar-thin">
                {groups.length === 0 && <p className="kpi-panel-empty">{t("sadash.kpiPanel.none", "No KPIs match your search.")}</p>}
                {groups.map(({ cat, items }) => (
                  <section key={cat.id}>
                    <h3>{t(cat.key, cat.fallback)}</h3>
                    {compact ? (
                      <ul className="kpi-gallery">
                        {items.map((m) => {
                          const added = isAdded(m.id);
                          const wide = m.zone === "widget";
                          return (
                            <li key={m.id} className={cn("kpi-gcard", added && "is-added", wide && "is-wide")}>
                              {/* The card itself, drawn as it will look on the page. On the page already: its live numbers; otherwise sample numbers. */}
                              <div className="kpi-gcard-view">
                                <FitPreview naturalWidth={wide ? 640 : 214}>{renderCard(m.id, added ? "grid" : "preview")}</FitPreview>
                              </div>
                              <div className="kpi-gcard-foot">
                              <div className="kpi-gcard-info">
                                <strong>{labelOf(m.id)}</strong>
                                <small>{describeOf(m.id)}</small>
                              </div>
                              <button
                                type="button"
                                className={cn("kpi-row-btn", added ? "is-remove" : "is-add")}
                                aria-label={`${added ? t("sadash.kpiPanel.remove", "Remove") : t("sadash.kpiPanel.add", "Add")} ${labelOf(m.id)}`}
                                onClick={() => (added ? remove(m.id) : add(m.id))}
                              >
                                {added ? <Minus size={14} strokeWidth={3} /> : <Plus size={14} strokeWidth={3} />}
                                {added ? t("sadash.kpiPanel.remove", "Remove") : t("sadash.kpiPanel.add", "Add")}
                              </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                    <div className="kpi-tiles">
                      {items.map((m) => {
                        const added = isAdded(m.id);
                        return (
                          <div key={m.id} className={cn("kpi-tile", added && "is-added", m.zone === "widget" && "is-wide")}>
                            <div className="kpi-tile-preview" onPointerDown={added ? undefined : (e) => press(e, m.id, "panel")}>
                              {m.zone === "widget" ? (
                                <FitPreview naturalWidth={640}>{renderCard(m.id, "preview")}</FitPreview>
                              ) : (
                                <div className="kpi-tile-scale">{renderCard(m.id, "preview")}</div>
                              )}
                              <span className="kpi-tile-sample">{t("sadash.kpiPanel.preview", "Preview")}</span>
                              {added ? (
                                <span className="kpi-tile-badge is-added" title={t("sadash.kpiPanel.added", "Added")}>
                                  <Check size={14} strokeWidth={3} />
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="kpi-tile-badge"
                                  aria-label={`${t("sadash.kpiPanel.add", "Add")} ${labelOf(m.id)}`}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={() => add(m.id)}
                                >
                                  <Plus size={15} strokeWidth={3} />
                                </button>
                              )}
                            </div>
                            <strong>{labelOf(m.id)}</strong>
                            <small>{describeOf(m.id)}</small>
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </section>
                ))}
              </div>

              <p className="kpi-panel-foot">
                {compact ? t("sadash.kpiPanel.subTouch", "Tap Add to show a KPI on the page, or Remove to take it off.") : t("sadash.kpiPanel.sub", "Drag a KPI onto the page, or tap +.")}
              </p>
            </div>
          </aside>,
          dock
        )
      : null;

  // The card in the user's hand floats above everything, so it is the one thing that is portalled to <body>.
  const ghost =
    view && typeof document !== "undefined"
      ? createPortal(
          <div className="dashboard-page kpi-portal">
            <div
              ref={ghostRef}
              className={cn("kpi-ghost", view.overPanel && "is-remove")}
              style={{ width: view.w, height: view.h, transform: `translate3d(${view.x - view.ox}px, ${view.y - view.oy}px, 0) rotate(-1.2deg) scale(1.03)` }}
            >
              {renderCard(view.id, "ghost")}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {ZONES.map((zone) => {
        const display = displayOf(zone);
        // The charts-and-tables area is simply absent when it is empty, unless the panel is open and it needs a drop target.
        if (zone === "widget" && display.length === 0 && !editing) return null;
        return (
          <div
            key={zone}
            ref={(el) => {
              gridRefs.current[zone] = el;
            }}
            className={cn("kpi-board", zone === "kpi" ? "kpi-grid" : "widget-board", intro && "is-intro", editing && "is-editing")}
          >
            {display.length === 0 && (
              <div className="kpi-empty">
                <p>{zone === "kpi" ? t("sadash.kpiBoard.empty", "No KPIs on this page.") : t("sadash.kpiBoard.emptyWidgets", "No charts or tables on this page.")}</p>
                <small>
                  {editing
                    ? zone === "kpi"
                      ? t("sadash.kpiBoard.emptyEditing", "Drag a KPI here from the panel.")
                      : t("sadash.kpiBoard.emptyWidgetsEditing", "Drag a chart or table here from the panel.")
                    : t("sadash.kpiBoard.emptyHint", "Click Add KPI to bring some back.")}
                </small>
              </div>
            )}
            {display.map((key) => {
              if (key === SLOT) {
                return (
                  <div key={SLOT} data-kpi-item={SLOT} className="kpi-item">
                    <div className="kpi-slot" />
                  </div>
                );
              }
              const meta = KPI_META[key];
              const isSlot = view?.source === "grid" && view.id === key;
              const style = zone === "widget" ? ({ "--w": meta?.basisPct ?? 33 } as CSSProperties) : undefined;
              return (
                <div
                  key={key}
                  data-kpi-item={key}
                  data-wide={meta?.fullWhenNarrow ? "true" : undefined}
                  style={style}
                  className={cn("kpi-item", isSlot && "is-slot", popId === key && "kpi-pop")}
                  onPointerDown={editing ? (e) => { if (!(compact && e.pointerType === "touch")) press(e, key, "grid"); } : undefined}
                >
                  {renderCard(key, "grid")}
                  {editing && compact && (
                    // The move handle: on a phone this is where a finger picks a card up (the card itself scrolls the page). It stays mounted
                    // while it is dragged, so the browser keeps sending the finger's movements.
                    <button
                      type="button"
                      className="kpi-handle"
                      aria-label={`${t("sadash.kpiPanel.move", "Drag to move")} ${labelOf(key)}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        press(e, key, "grid");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowUp") nudge(key, -1);
                        else if (e.key === "ArrowRight" || e.key === "ArrowDown") nudge(key, 1);
                        else return;
                        e.preventDefault();
                      }}
                    >
                      <Move size={15} strokeWidth={2.4} />
                    </button>
                  )}
                  {editing && !isSlot && (
                    <button
                      type="button"
                      className="kpi-remove"
                      aria-label={`${t("sadash.kpiPanel.remove", "Remove")} ${labelOf(key)}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => remove(key)}
                    >
                      <Minus size={15} strokeWidth={3} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {panel}
      {ghost}
    </>
  );
}
