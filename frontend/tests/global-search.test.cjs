// Tests of the top search: what it can find (app/components/layout/search-index.ts), where each result lands (search-focus.ts) and that Audit Logs is never
// part of it. Run with: npm test. The TypeScript is compiled on the fly; both files under test have no imports.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");
const Module = require("module");

const root = path.join(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8");
const ts = require(path.join(root, "node_modules", "typescript"));
const load = (rel) => {
  const file = path.join(root, rel);
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(file);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded._compile(compiled, file);
  return loaded.exports;
};
const idx = load("app/components/layout/search-index.ts");
const focus = load("app/components/layout/search-focus.ts");
const words = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);
const find = (q, cap = 50) => idx.searchIndex(words(q), cap);
const textOf = (hit) => JSON.stringify(hit).toLowerCase();

// ---- Audit Logs is not part of the top search ---------------------------------------------------------------------------------------------

test("Audit Logs is not in the index, whatever the query", () => {
  assert.ok(idx.EXCLUDED_PAGES.includes("audit-logs"));
  const everything = JSON.stringify([idx.PAGES, idx.SECTIONS]).toLowerCase();
  assert.ok(!/audit/.test(everything), "no page, part, word or hint of the index mentions the audit log");
  for (const q of ["audit", "audit log", "audit logs", "who did what", "export", "verify", "csv", "json", "log", "llm", "tenant", "provider", "key", "changes", "a", "e"]) {
    for (const hit of find(q)) {
      const page = hit.page.key;
      assert.ok(!idx.EXCLUDED_PAGES.includes(page), `${q}: ${page}`);
      assert.ok(!/audit/.test(textOf(hit)), `${q}: ${textOf(hit)}`);
    }
  }
  assert.deepStrictEqual(find("audit"), [], "a search for audit finds nothing in the pages");
});

test("the exclusion is applied inside the query, not only in the data", () => {
  const source = read("app", "components", "layout", "search-index.ts");
  assert.ok(source.includes("if (excluded(page.key)) return;") && source.includes("if (!page || excluded(page.key)) return;"), "pages and parts both pass the exclusion");
  // The component has no way to the Audit Logs page: no path, no audit group, no "search the audit log" row.
  const component = read("app", "components", "layout", "global-search.tsx");
  assert.ok(!/AUDIT_LOGS_PATH|audit/i.test(component.replace(/Audit Logs is not searched here[^\n]*\n/, "").replace(/\(Audit Logs\)/g, "")), "global-search.tsx does not reach Audit Logs");
  // Every page of the index is a page of the app other than Audit Logs.
  assert.ok(idx.PAGES.every((p) => !/audit/i.test(p.key + p.name + p.nameKey)));
});

// ---- Every part opens the right page and has a real target --------------------------------------------------------------------------------

const PAGE_OF_PREFIX = { dash: "dashboard", rev: "revenue", studio: "studio", credits: "credits", modules: "modules", activity: "activity", console: "console", tickets: "tickets" };

test("every part has a focus word that is known, unique and belongs to its own page", () => {
  const seen = new Set();
  for (const s of idx.SECTIONS) {
    assert.ok(focus.FOCUS_TARGETS[s.focus], `${s.title} has a target`);
    assert.ok(!seen.has(s.focus), `${s.focus} is used once`);
    seen.add(s.focus);
    assert.strictEqual(PAGE_OF_PREFIX[s.focus.split("-")[0]], s.page, `${s.title}: ${s.focus} is on the page ${s.page}`);
    assert.ok(idx.PAGES.some((p) => p.key === s.page));
  }
  Object.keys(focus.FOCUS_TARGETS).forEach((k) => assert.ok(seen.has(k), `${k} is reached by a part`));
});

test("every target is really on its page: KPI cards, tab buttons and marked boxes", () => {
  const catalog = read("app", "components", "dashboard", "kpi-catalog.ts") + read("app", "components", "founder", "revenue-board.ts");
  const sources = ["app/pages", "app/components"].map((d) => walk(path.join(root, d))).flat().filter((f) => /\.(tsx|ts)$/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const tabs = {
    "agent-studio": ["agentConfig", "models", "tools", "knowledgeBase"],
    tokens: ["llm", "stt", "tts"],
    settings: ["llm", "stt", "tts"],
  };
  const tabIds = { "agent-studio": read("app", "components", "agent-studio", "permissions.ts"), tokens: read("app", "pages", "tokens.tsx"), settings: read("app", "pages", "settings.tsx") };
  assert.ok(tabIds["agent-studio"].includes('AGENT_STUDIO_TABS_ID = "agent-studio"') && tabIds.tokens.includes('TOKENS_TABS_ID = "tokens"') && tabIds.settings.includes('SETTINGS_TABS_ID = "settings"'));
  assert.deepStrictEqual(focus.TAB_PREFIX, { studio: "agent-studio", credits: "tokens", console: "settings" });
  for (const [key, steps] of Object.entries(focus.FOCUS_TARGETS)) {
    for (const step of steps) {
      let m;
      if ((m = step.selector.match(/^\[data-kpi-item="(\w+)"\]$/))) assert.ok(new RegExp(`id: "${m[1]}"`).test(catalog) || sources.includes(`"${m[1]}"`), `${key}: card ${m[1]}`);
      else if ((m = step.selector.match(/^#([\w-]+)-tab-(\w+)$/))) {
        assert.ok(tabs[m[1]] && tabs[m[1]].includes(m[2]), `${key}: tab ${m[2]} of ${m[1]}`);
        assert.ok(step.click, `${key}: a tab is pressed`);
        const page = m[1] === "agent-studio" ? read("app", "pages", "agent-config.tsx") : read("app", "pages", m[1] === "tokens" ? "tokens.tsx" : "settings.tsx");
        assert.ok(page.includes(`key: "${m[2]}"`), `${key}: the page has a tab "${m[2]}"`);
      } else if ((m = step.selector.match(/^\[data-search-target="([\w-]+)"\]$/))) {
        // Two markers are made from the tab's name in a template: credits-<kind>-providers and console-panel-<tab>.
        const templated = m[1].match(/^credits-(llm|stt|tts)-providers$/) ? "data-search-target={`credits-" : m[1].match(/^console-panel-(llm|stt|tts)$/) ? "data-search-target={`console-panel-${tab}`}" : null;
        if (templated) assert.ok(sources.includes(templated), `${key}: the page builds the marker ${m[1]}`);
        else assert.ok(new RegExp(`(data-search-target|searchTarget)=["{]+${m[1]}`).test(sources), `${key}: a box marked ${m[1]}`);
      }
      else assert.fail(`${key}: unknown selector ${step.selector}`);
    }
  }
});

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

test("every dashboard card in the index is on the board a Super Admin sees by default", () => {
  const catalog = read("app", "components", "dashboard", "kpi-catalog.ts");
  const defaults = [catalog.match(/DEFAULT_KPI_IDS = \[([^\]]*)\]/)[1], catalog.match(/DEFAULT_WIDGET_IDS = \[([^\]]*)\]/)[1]].join(",");
  const onBoard = new Set(defaults.match(/"[A-Za-z]+"/g).map((x) => x.slice(1, -1)));
  const dash = Object.keys(focus.FOCUS_TARGETS).filter((k) => k.startsWith("dash-"));
  assert.ok(dash.length >= 10, "dash targets");
  for (const key of dash) assert.ok(onBoard.has(key.slice(5)), `${key} is not on the default board, so a result for it would open a page with nothing to highlight`);
});

test("every revenue card in the index is on the board a Super Admin sees by default", () => {
  const board = read("app", "components", "founder", "revenue-board.ts");
  const onBoard = new Set(board.match(/kpis: \[([^\]]*)\]/)[1].match(/"[A-Za-z]+"/g).map((x) => x.slice(1, -1)));
  const rev = Object.keys(focus.FOCUS_TARGETS).filter((k) => k.startsWith("rev-"));
  assert.ok(rev.length >= 6, "rev targets");
  for (const key of rev) assert.ok(onBoard.has(key.slice(4)), `${key} is not on the default revenue board`);
});

test("the names of the cards and tabs in the index are the names the pages show", () => {
  const dashboard = read("app", "components", "dashboard", "kpi-catalog.ts");
  for (const title of ["Total Tenants", "Active Tenants", "New Tenants", "Open Tickets", "Urgent Tickets", "Activation Rate", "Ticket Activity", "Tickets by Category", "Tenant Onboarding Funnel", "Recent Support Tickets", "Tenants by Ticket Volume", "Alerts & Exceptions"]) assert.ok(dashboard.includes(`"${title}"`), title);
  const revenue = read("app", "components", "founder", "revenue-board.ts");
  for (const title of ["Total Billings", "Gross Margin", "Active Tenants", "Total Calls", "LLM Usage (Tokens)", "Service Cost"]) assert.ok(revenue.includes(`"${title}"`), title);
  assert.ok(read("app", "components", "agent-studio", "llm-models-card.tsx").includes('"Language models (LLM)"'));
  assert.ok(read("app", "components", "modules", "tenant-overview.tsx").includes('"Tenant Overview"'));
  const studio = read("app", "pages", "agent-config.tsx");
  for (const tab of ['"Agent Config"', '"Models"', '"Tools"', '"Knowledge Base"']) assert.ok(studio.includes(tab), tab);
  // The cards the Studio results open, by the title the card shows.
  const card = (file, title) => assert.ok(read("app", "components", "agent-studio", file).includes(`"${title}"`), `${file}: ${title}`);
  card("stt-models-card.tsx", "Speech to text (STT)");
  card("tts-models-card.tsx", "Text to speech (TTS)");
  card("agent-limits-card.tsx", "Agent limits");
  card("kb-card.tsx", "Knowledge Base uploads");
  card("permissions-panel.tsx", "Tools and Regression Tests");
});

// ---- A word that is in many places lists them all ------------------------------------------------------------------------------------------

test("llm finds every page that has something about LLM, not one", () => {
  const hits = find("llm");
  const focuses = hits.filter((h) => h.kind === "section").map((h) => h.section.focus);
  for (const f of ["studio-llmCard", "studio-models", "credits-llm", "console-llm", "rev-llmUsage"]) assert.ok(focuses.includes(f), f);
  const pages = new Set(hits.map((h) => h.page.key));
  for (const p of ["revenue", "studio", "credits", "console"]) assert.ok(pages.has(p), p);
  assert.ok(pages.size >= 4);
  // What starts with the word comes first.
  assert.ok(/^llm/i.test(hits[0].kind === "page" ? hits[0].page.name : hits[0].section.title));
});

test("stt lists the STT card of Studio Controls, and the STT tabs of Credits and Usage and the AI Service Console", () => {
  const focuses = find("stt").filter((h) => h.kind === "section").map((h) => h.section.focus);
  for (const f of ["studio-sttCard", "credits-stt", "console-stt"]) assert.ok(focuses.includes(f), f);
  // Each opens a card or panel (not only a tab), so the thing that is highlighted is the section itself.
  for (const f of ["studio-sttCard", "studio-ttsCard", "studio-llmCard", "studio-agentConfig", "studio-tools", "studio-knowledgeBase", "credits-llm", "credits-stt", "credits-tts", "console-llm", "console-stt", "console-tts"]) {
    const steps = focus.FOCUS_TARGETS[f];
    assert.ok(steps.length === 2 && steps[0].click && !steps[1].click && steps[1].selector.includes("data-search-target"), `${f}: the tab is pressed, then the card or panel is the target`);
  }
});

test("other words find their parts, several words must all match, and nothing matches nonsense", () => {
  assert.ok(find("stt").some((h) => h.kind === "section" && h.section.focus === "credits-stt"));
  assert.ok(find("stt").some((h) => h.kind === "section" && h.section.focus === "console-stt"));
  assert.ok(find("knowledge base").some((h) => h.kind === "section" && h.section.focus === "studio-knowledgeBase"));
  assert.ok(find("tenant overview").every((h) => /tenant/.test(textOf(h)) && /overview/.test(textOf(h))));
  assert.ok(find("tenant overview").some((h) => h.kind === "section" && h.section.focus === "modules-overview"));
  assert.ok(find("status priority").some((h) => h.kind === "section" && h.section.focus === "tickets-filters"));
  assert.deepStrictEqual(find("zzzzqq"), []);
  assert.deepStrictEqual(idx.searchIndex([]), []);
  assert.ok(find("llm", 3).length === 3, "the cap holds");
});

// ---- The focus runs: finds the target, opens a tab first, scrolls, waits for the page to settle, highlights ------------------------------------

/** A page of fake elements: enough of the DOM for search-focus.ts. Time is real, but short. */
function fakeDom() {
  const els = new Map();
  const rings = [];
  const make = (name, o = {}) => {
    const el = {
      name,
      tagName: o.tag ?? "DIV",
      attrs: new Map(Object.entries(o.attrs ?? {})),
      shown: o.shown ?? true,
      isConnected: true,
      rect: { left: 40, top: o.top ?? 2000, width: 300, height: 120 },
      clicks: 0,
      scrolls: [],
      focused: false,
      getClientRects: () => (el.shown && el.isConnected ? [{}] : []),
      getBoundingClientRect: () => ({ ...el.rect, right: el.rect.left + el.rect.width, bottom: el.rect.top + el.rect.height }),
      getAttribute: (k) => (el.attrs.has(k) ? el.attrs.get(k) : null),
      setAttribute: (k, v) => el.attrs.set(k, v),
      click: () => {
        el.clicks += 1;
        o.onClick?.(el);
      },
      scrollIntoView: (opts) => {
        el.scrolls.push(opts);
        // The window is 800 high: the element lands in the middle.
        el.rect.top = 400 - el.rect.height / 2;
        o.onScroll?.(el);
      },
      focus: () => (el.focused = true),
    };
    return el;
  };
  const body = { appendChild: (n) => rings.push(n) };
  global.document = {
    body,
    querySelector: (sel) => els.get(sel) ?? null,
    createElement: () => {
      const cls = new Set();
      const n = {
        attrs: new Map(),
        style: {},
        className: "",
        classList: { add: (c) => cls.add(c), contains: (c) => cls.has(c) },
        setAttribute: (k, v) => n.attrs.set(k, v),
        removed: false,
        remove: () => {
          n.removed = true;
          const i = rings.indexOf(n);
          if (i >= 0) rings.splice(i, 1);
        },
      };
      return n;
    },
  };
  global.window = {
    innerHeight: 800,
    requestAnimationFrame: (cb) => setTimeout(cb, 4),
    setTimeout,
    getComputedStyle: () => ({ borderTopLeftRadius: "14px" }),
  };
  return { make, els, rings };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FAST = { pollMs: 8, giveUpMs: 600, stableFrames: 3, holdMs: 120, fadeMs: 30 };
const run = (steps, extra = {}, alive) => focus.runFocusSteps(steps, alive, { ...FAST, ...extra });

test("a target drawn late is found, scrolled to the middle, and highlighted over its whole box once it has stopped moving", async () => {
  const dom = fakeDom();
  const stop = run([{ selector: "#x" }]);
  await sleep(40);
  assert.strictEqual(dom.rings.length, 0, "nothing is drawn yet, so nothing is highlighted");
  const el = dom.make("x");
  dom.els.set("#x", el);
  await sleep(120);
  assert.deepStrictEqual(el.scrolls, [{ block: "center", inline: "nearest", behavior: "auto" }]);
  assert.strictEqual(dom.rings.length, 1);
  const ring = dom.rings[0];
  assert.deepStrictEqual([ring.style.left, ring.style.top, ring.style.width, ring.style.height], ["40px", `${400 - 60}px`, "300px", "120px"], "the ring covers the whole element");
  assert.strictEqual(ring.style.borderRadius, "14px", "and has its corners");
  assert.strictEqual(ring.className, "search-focus-ring");
  await sleep(160);
  assert.ok(ring.classList.contains("is-out"), "it fades");
  await sleep(60);
  assert.ok(ring.removed && dom.rings.length === 0, "and is then removed");
  stop();
});

test("an element already in view is not scrolled", async () => {
  const dom = fakeDom();
  const el = dom.make("x", { top: 300 });
  dom.els.set("#x", el);
  run([{ selector: "#x" }]);
  await sleep(80);
  assert.deepStrictEqual(el.scrolls, []);
  assert.strictEqual(dom.rings.length, 1);
});

test("a target in a closed tab: the tab is pressed, then the card is found when the tab has drawn it, and only the card is highlighted", async () => {
  const dom = fakeDom();
  const card = dom.make("card");
  const tab = dom.make("tab", { tag: "BUTTON", top: 100, attrs: { "aria-selected": "false" }, onClick: () => setTimeout(() => dom.els.set('[data-search-target="card"]', card), 40) });
  dom.els.set("#t", tab);
  run([{ selector: "#t", click: true }, { selector: '[data-search-target="card"]' }]);
  await sleep(40);
  assert.strictEqual(dom.rings.length, 0, "the card is not there yet");
  await sleep(120);
  assert.strictEqual(tab.clicks, 1);
  assert.strictEqual(dom.rings.length, 1);
  assert.strictEqual(dom.rings[0].style.top, `${400 - 60}px`, "over the card, which was scrolled to");
  assert.ok(card.scrolls.length === 1 && tab.scrolls.length === 0 && !tab.focused);
});

test("a collapsed section (aria-expanded false) is opened the same way", async () => {
  const dom = fakeDom();
  const inner = dom.make("inner");
  const head = dom.make("head", { tag: "BUTTON", top: 100, attrs: { "aria-expanded": "false" }, onClick: (h) => { h.attrs.set("aria-expanded", "true"); dom.els.set("#inner", inner); } });
  dom.els.set("#head", head);
  run([{ selector: "#head", click: true }, { selector: "#inner" }]);
  await sleep(120);
  assert.strictEqual(head.clicks, 1);
  assert.strictEqual(dom.rings.length, 1);
});

test("a tab that is already open is not pressed again, and a tab as the target is highlighted and focused", async () => {
  const dom = fakeDom();
  const tab = dom.make("tab", { tag: "BUTTON", top: 100, attrs: { "aria-selected": "true" } });
  dom.els.set("#t", tab);
  run([{ selector: "#t", click: true }]);
  await sleep(80);
  assert.strictEqual(tab.clicks, 0);
  assert.ok(tab.focused && dom.rings.length === 1);
});

test("content that moves the target after the scroll (a list loading above it) is waited out, and the ring lands on the final place", async () => {
  const dom = fakeDom();
  let moved = 0;
  const el = dom.make("x", { onScroll: (e) => { if (moved++ === 0) setTimeout(() => (e.rect.top = 1500), 10); } });
  dom.els.set("#x", el);
  run([{ selector: "#x" }]);
  await sleep(40);
  assert.strictEqual(dom.rings.length, 0, "it moved out of view, so it is not highlighted yet");
  await sleep(150);
  assert.strictEqual(el.scrolls.length, 2, "scrolled again");
  assert.strictEqual(dom.rings.length, 1);
  assert.strictEqual(dom.rings[0].style.top, `${400 - 60}px`);
});

test("the highlight follows the target when the page redraws it as a new element", async () => {
  const dom = fakeDom();
  const first = dom.make("first", { top: 300 });
  dom.els.set("#x", first);
  run([{ selector: "#x" }], { holdMs: 300 });
  await sleep(60);
  assert.strictEqual(dom.rings.length, 1);
  first.isConnected = false;
  const second = dom.make("second", { top: 350 });
  dom.els.set("#x", second);
  await sleep(40);
  assert.strictEqual(dom.rings[0].style.top, "350px", "it moved to the new element");
});

test("a new pick removes the old highlight at once: never two, never a stale one", async () => {
  const dom = fakeDom();
  const a = dom.make("a", { top: 300 });
  const b = dom.make("b", { top: 500 });
  dom.els.set("#a", a);
  dom.els.set("#b", b);
  run([{ selector: "#a" }], { holdMs: 400 });
  await sleep(60);
  const old = dom.rings[0];
  assert.strictEqual(dom.rings.length, 1);
  run([{ selector: "#b" }], { holdMs: 400 });
  assert.ok(old.removed, "the old one is gone the moment the new run starts");
  await sleep(70);
  assert.strictEqual(dom.rings.length, 1);
  assert.strictEqual(dom.rings[0].style.top, "500px");
  // And picking the second target again also leaves exactly one.
  run([{ selector: "#b" }], { holdMs: 400 });
  await sleep(70);
  assert.strictEqual(dom.rings.length, 1);
});

test("a hidden or missing target ends quietly with nothing highlighted", async () => {
  const dom = fakeDom();
  dom.els.set("#h", dom.make("h", { shown: false }));
  run([{ selector: "#h" }], { giveUpMs: 150 });
  run([{ selector: "#nothing" }], { giveUpMs: 150 });
  await sleep(300);
  assert.strictEqual(dom.rings.length, 0);
});

test("stopping the run, or leaving the page, removes the highlight and ends it", async () => {
  const dom = fakeDom();
  dom.els.set("#x", dom.make("x", { top: 300 }));
  const stop = run([{ selector: "#x" }], { holdMs: 400 });
  await sleep(60);
  assert.strictEqual(dom.rings.length, 1);
  stop();
  assert.strictEqual(dom.rings.length, 0);
  // Left the page before the target came.
  let here = true;
  run([{ selector: "#late" }], {}, () => here);
  here = false;
  dom.els.set("#late", dom.make("late", { top: 300 }));
  await sleep(80);
  assert.strictEqual(dom.rings.length, 0);
});

test("the address: the word has a changing tail, the page takes the word out at once, and one hook in the frame serves every page", () => {
  const href = focus.focusHref("/super-admin/tokens", "credits-llm");
  assert.ok(href.startsWith("/super-admin/tokens?focus=credits-llm~"), href);
  assert.strictEqual(focus.focusWord(decodeURIComponent(href.split("focus=")[1])), "credits-llm");
  assert.strictEqual(focus.focusWord("plain"), "plain");
  const hook = read("app", "components", "layout", "use-search-focus.ts");
  assert.ok(hook.includes('searchParams.delete("focus")') && hook.includes("replaceState") && hook.includes("focusWord(value)") && hook.includes("window.location.pathname === page"));
  assert.ok(read("app", "components", "super-admin-frame.tsx").includes("useSearchFocus();"));
  // The component builds every part's address with that helper, and tenants and tickets keep opening their own panel.
  const component = read("app", "components", "layout", "global-search.tsx");
  assert.ok(component.includes("focusHref(at.href, hit.section.focus)") && component.includes("?open="));
});

test("the highlight is a box of its own, not a class on the page's element, and shows on light and dark", () => {
  const css = read("app", "styles.css");
  const rule = css.slice(css.indexOf(".search-focus-ring {"), css.indexOf("}", css.indexOf(".search-focus-ring {")));
  assert.ok(/position: fixed/.test(rule) && /pointer-events: none/.test(rule) && /border: 4px solid #0F8A4B/.test(rule), "a fixed, click-through box with a green ring");
  assert.ok(/rgba\(255, 255, 255, 0\.9/.test(rule), "with a white ring outside the green one, so it also shows on a dark background");
  assert.ok(/transition: opacity/.test(rule) && css.includes(".search-focus-ring.is-out { opacity: 0; }"), "it fades out");
  assert.ok(css.includes("@keyframes search-focus-in") && css.includes("@keyframes search-focus-pulse") && css.includes("prefers-reduced-motion: reduce) { .search-focus-ring { animation: none; }"));
  assert.ok(!css.includes(".search-focus-flash"), "the old class that React could wipe is gone");
  assert.ok(!read("app", "components", "layout", "search-focus.ts").includes("classList.add(\"search-focus-flash"));
});
