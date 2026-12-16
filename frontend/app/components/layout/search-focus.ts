/**
 * Where each part the top search can open is on its page, and the code that finds it, brings it into view and highlights it. No React and no imports, so it can be tested on its own (tests/global-search.test.cjs).
 *
 * A target is a list of steps. Each step is a CSS selector; the steps run in order, and each waits until its element is on the page. A step with
 * `click` presses the element first (to open a tab, so the part inside it is drawn).
 * The elements are tab buttons (ids made by tabButtonId in pill-tabs.tsx), the cards of the KPI board (data-kpi-item), and boxes marked data-search-target.
 */

export interface FocusStep {
  selector: string;
  /** Press it before moving on. A tab that is already open is left as it is. */
  click?: boolean;
}

const card = (id: string): FocusStep[] => [{ selector: `[data-kpi-item="${id}"]` }];
const tab = (prefix: string, key: string): FocusStep[] => [{ selector: `#${prefix}-tab-${key}`, click: true }];
const mark = (name: string): FocusStep[] => [{ selector: `[data-search-target="${name}"]` }];

/** The prefixes the pages give their PillTabs (idPrefix). */
export const TAB_PREFIX = { studio: "agent-studio", credits: "tokens", console: "settings" } as const;

export const FOCUS_TARGETS: Record<string, FocusStep[]> = {
  "dash-totalTenants": card("totalTenants"),
  "dash-activeTenants": card("activeTenants"),
  "dash-newSignups": card("newSignups"),
  "dash-openTickets": card("openTickets"),
  "dash-urgentTickets": card("urgentTickets"),
  "dash-activationRate": card("activationRate"),
  "dash-growthChart": card("growthChart"),
  "dash-ticketMix": card("ticketMix"),
  "dash-funnel": card("funnel"),
  "dash-recentTickets": card("recentTickets"),
  "dash-topTenants": card("topTenants"),
  "dash-alerts": card("alerts"),
  "rev-totalRevenue": card("totalRevenue"),
  "rev-grossMargin": card("grossMargin"),
  "rev-activeTenants": card("activeTenants"),
  "rev-totalCalls": card("totalCalls"),
  "rev-llmUsage": card("llmUsage"),
  "rev-serviceCost": card("serviceCost"),
  // Studio Controls: each card is inside a tab, so the tab is pressed first and the card itself is highlighted.
  "studio-agentConfig": [...tab(TAB_PREFIX.studio, "agentConfig"), ...mark("studio-agent-limits-card")],
  "studio-models": tab(TAB_PREFIX.studio, "models"),
  "studio-llmCard": [...tab(TAB_PREFIX.studio, "models"), ...mark("studio-llm-card")],
  "studio-sttCard": [...tab(TAB_PREFIX.studio, "models"), ...mark("studio-stt-card")],
  "studio-ttsCard": [...tab(TAB_PREFIX.studio, "models"), ...mark("studio-tts-card")],
  "studio-tools": [...tab(TAB_PREFIX.studio, "tools"), ...mark("studio-tools-card")],
  "studio-knowledgeBase": [...tab(TAB_PREFIX.studio, "knowledgeBase"), ...mark("studio-kb-card")],
  // Credits and Usage: the tab, then the provider list of that tab. Each kind has its own marker, so the list of the tab that is closing is never picked by mistake.
  "credits-llm": [...tab(TAB_PREFIX.credits, "llm"), ...mark("credits-llm-providers")],
  "credits-stt": [...tab(TAB_PREFIX.credits, "stt"), ...mark("credits-stt-providers")],
  "credits-tts": [...tab(TAB_PREFIX.credits, "tts"), ...mark("credits-tts-providers")],
  "modules-overview": mark("modules-overview"),
  "activity-table": mark("activity-table"),
  // AI Service Console: the tab, then the panel of that tab (its provider list).
  "console-llm": [...tab(TAB_PREFIX.console, "llm"), ...mark("console-panel-llm")],
  "console-stt": [...tab(TAB_PREFIX.console, "stt"), ...mark("console-panel-stt")],
  "console-tts": [...tab(TAB_PREFIX.console, "tts"), ...mark("console-panel-tts")],
  "tickets-filters": mark("tickets-filters"),
};

/**
 * The address a result opens: its page with the focus word. The word carries a changing tail ("credits-llm~k3j9"), so picking the same result a second
 * time is a new address and runs again even when the first run has not finished. use-search-focus.ts reads the word before the tail.
 */
export const focusHref = (pagePath: string, focus: string) => `${pagePath}?focus=${encodeURIComponent(`${focus}${TAIL}${Date.now().toString(36)}`)}`;

const TAIL = "~";
/** The word of a focus value, without its changing tail. */
export const focusWord = (value: string) => value.split(TAIL)[0];

// ---- Finding the target, bringing it into view, highlighting it --------------------------------------------------------------------------

export interface FocusTiming {
  /** How often the page is looked at while the target is not drawn yet (a tab opening, a list loading). */
  pollMs?: number;
  /** How long to wait for the target before giving up and leaving the page as it opened. */
  giveUpMs?: number;
  /** How many frames in a row the target must stay where it is before it counts as settled (the page has stopped moving). */
  stableFrames?: number;
  /** How long the highlight stays at full strength, and then how long it takes to fade. Match the transition in styles.css. */
  holdMs?: number;
  fadeMs?: number;
}

const DEFAULTS = { pollMs: 100, giveUpMs: 10000, stableFrames: 5, holdMs: 3400, fadeMs: 600 };

const drawn = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0;
const frame = () => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** True when the element is in the window: all of it when it fits, or its middle when it is taller than the window. A card cut off at the edge is not in view. */
function inView(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.bottom <= 0 || r.top >= window.innerHeight) return false;
  if (r.height <= window.innerHeight) return r.top >= 0 && r.bottom <= window.innerHeight;
  const middle = (r.top + r.bottom) / 2;
  return middle >= 0 && middle <= window.innerHeight;
}

/** Waits until the element has not moved or changed size for `frames` frames in a row (the page has finished laying out), or the time is up. */
async function settled(el: () => HTMLElement | null, frames: number, until: number, live: () => boolean): Promise<boolean> {
  let last = "";
  let same = 0;
  while (live() && Date.now() < until) {
    const node = el();
    if (!drawn(node)) return false;
    const r = node.getBoundingClientRect();
    const now = [r.left, r.top, r.width, r.height].map((n) => Math.round(n)).join(",");
    same = now === last ? same + 1 : 0;
    last = now;
    if (same >= frames) return true;
    await frame();
  }
  return false;
}

/** The highlight is a box of its own on the page, laid over the target. It is not a class on the target: React redraws the target's classes, and the boxes
 *  around it (the glass shell, the cards) clip anything drawn outside it. The box follows the target on every frame, and finds it again if it is redrawn. */
let ring: HTMLElement | null = null;

function removeRing() {
  ring?.remove();
  ring = null;
}

function paintRing(target: HTMLElement) {
  const box = document.createElement("div");
  box.setAttribute("data-search-focus-ring", "");
  box.setAttribute("aria-hidden", "true");
  box.className = "search-focus-ring";
  document.body.appendChild(box);
  ring = box;
  const radius = window.getComputedStyle(target).borderTopLeftRadius || "0px";
  box.style.borderRadius = radius;
  const place = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    box.style.left = `${r.left}px`;
    box.style.top = `${r.top}px`;
    box.style.width = `${r.width}px`;
    box.style.height = `${r.height}px`;
  };
  place(target);
  return { box, place };
}

async function highlight(selector: string, first: HTMLElement, timing: Required<FocusTiming>, live: () => boolean) {
  removeRing();
  let target = first;
  const { box, place } = paintRing(target);
  const ends = Date.now() + timing.holdMs;
  while (live() && ring === box && Date.now() < ends) {
    if (!target.isConnected) {
      const again = document.querySelector<HTMLElement>(selector);
      if (!drawn(again)) break;
      target = again;
    }
    place(target);
    await frame();
  }
  if (ring === box && live()) {
    box.classList.add("is-out");
    await wait(timing.fadeMs);
  }
  if (ring === box) removeRing();
}

let current: (() => void) | null = null;

/**
 * Finds the target, brings it into view and highlights it. Steps run in order and each waits for its element; a step with `click` opens a tab or a
 * section first (an element that says aria-selected or aria-expanded "false" is pressed; one that is already open is left alone). When the last
 * element is drawn the window is scrolled to it, the run waits until the page has stopped moving (and scrolls again if something moved it out of view),
 * and only then is the highlight shown, over the whole element, for `holdMs` and then faded. A new run stops the one before it and removes its highlight,
 * so there is never more than one. `alive` is asked all the time: when it says false (the user went to another page) the run stops. Returns a function
 * that stops the run. Nothing happens, quietly, when the target never comes.
 */
export function runFocusSteps(steps: FocusStep[], alive: () => boolean = () => true, options: FocusTiming = {}): () => void {
  const timing = { ...DEFAULTS, ...options };
  current?.();
  let stopped = false;
  const live = () => !stopped && alive();
  const stop = () => {
    stopped = true;
    removeRing();
  };
  current = stop;

  void (async () => {
    const until = Date.now() + timing.giveUpMs;
    // 1. Find each element in turn, opening what has to be opened.
    let index = 0;
    let found: HTMLElement | null = null;
    while (live() && Date.now() < until && !found) {
      const step = steps[index];
      const el = document.querySelector<HTMLElement>(step.selector);
      if (drawn(el)) {
        const closed = el.getAttribute("aria-selected") === "false" || el.getAttribute("aria-expanded") === "false";
        if (step.click && closed) el.click();
        if (index === steps.length - 1) found = el;
        else index += 1;
        // After a press the next element is drawn by React, so it is looked for on the next round.
        if (step.click && closed) await wait(timing.pollMs);
        continue;
      }
      await wait(timing.pollMs);
    }
    if (!found || !live()) return;

    // 2. Bring it into view, and wait for the page to stop moving. Content that arrives late moves things, so this repeats while the target is out of view.
    const selector = steps[steps.length - 1].selector;
    const resolve = () => document.querySelector<HTMLElement>(selector) ?? found;
    let ready: HTMLElement | null = null;
    for (let attempt = 0; attempt < 6 && live() && Date.now() < until; attempt += 1) {
      const el = resolve();
      if (!drawn(el)) {
        await wait(timing.pollMs);
        continue;
      }
      if (!inView(el)) el.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
      const calm = await settled(resolve, timing.stableFrames, until, live);
      const now = resolve();
      if (calm && drawn(now) && inView(now)) {
        ready = now;
        break;
      }
    }
    if (!ready || !live()) return;

    // 3. Highlight it. A button also gets the keyboard focus, so a screen reader announces it.
    if (/^(BUTTON|A|INPUT)$/.test(ready.tagName)) ready.focus({ preventScroll: true });
    await highlight(selector, ready, timing, live);
  })();
  return stop;
}
