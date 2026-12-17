// Telephony is its own page under Platform Settings, between AI Service Console and Audit Logs, and no longer a tab of the AI Service
// Console. Source-text checks. Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the page has a route, rewrites and a router view", () => {
  assert.match(read("app/common/lib/routes.ts"), /SUPER_ADMIN_TELEPHONY_PATH = "\/super-admin\/telephony"/);
  assert.match(read("app/common/lib/routes.ts"), /"\/telephony": SUPER_ADMIN_TELEPHONY_PATH/);
  const config = read("next.config.ts");
  assert.strictEqual(config.split('source: "/super-admin/telephony"').length - 1, 1);
  assert.strictEqual(config.split('source: "/telephony"').length - 1, 1);
  assert.strictEqual(config.split('destination: "/common?view=telephony"').length - 1, 2);
  assert.match(read("app/common/page-router.tsx"), /telephony: \{ component: TelephonyPage/);
});

test("the sidebar lists Telephony between AI Service Console and Audit Logs", () => {
  const sidebar = read("app/components/super-admin-sidebar.tsx");
  const console_ = sidebar.indexOf("SUPER_ADMIN_SETTINGS_PATH, icon: Bot");
  const telephony = sidebar.indexOf("SUPER_ADMIN_TELEPHONY_PATH, icon: Phone");
  const audit = sidebar.indexOf("SUPER_ADMIN_AUDIT_LOGS_PATH, icon: ScrollText");
  assert.ok(console_ > 0 && telephony > console_ && audit > telephony);
});

test("the page shows the carriers", () => {
  const page = read("app/pages/telephony.tsx");
  assert.match(page, /<TelephonySettingsTab \/>/);
  assert.match(page, /<TopBar/);
});

test("the AI Service Console no longer has a Telephony tab", () => {
  const settings = read("app/pages/settings.tsx");
  assert.ok(!settings.includes("TelephonySettingsTab"));
  assert.ok(!settings.includes('key: "telephony"') && !settings.includes('tab === "telephony"'));
  assert.ok(!settings.includes("superAdmin.settings.tabs.telephony"));
  assert.match(settings, /key: "llm"/);
  assert.match(settings, /key: "stt"/);
  assert.match(settings, /key: "tts"/);
  assert.match(settings, /type PageTab = SettingsKind;/);
});
