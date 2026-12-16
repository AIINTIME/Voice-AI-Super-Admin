// The Data retention slider in the Tenant profile panel: 1 day, then 30 to 180 days in steps of 30, default 90, staged until Save changes.
// The server holds the same rules (backend/app/modules/tenants/retention.py). Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the slider has seven stops: 1 day, then 30 to 180 in steps of 30, with a default of 90", () => {
  const slider = read("app/components/tenants/retention-slider.tsx");
  assert.match(slider, /RETENTION_MIN\s*=\s*1;/);
  assert.match(slider, /RETENTION_MAX\s*=\s*180/);
  assert.match(slider, /RETENTION_STEP\s*=\s*30/);
  assert.match(slider, /RETENTION_DEFAULT\s*=\s*90/);
  assert.match(slider, /RETENTION_CHOICES\s*=\s*\[1, 30, 60, 90, 120, 150, 180\]/);
  assert.match(slider, /type="range"/);
  assert.match(slider, /max=\{RETENTION_CHOICES\.length - 1\}/);
  assert.match(slider, /onChange\(RETENTION_CHOICES\[Number\(e\.target\.value\)\]\)/);
});

test("the numbers match the backend rules", () => {
  const backend = read("..", "backend", "app", "modules", "tenants", "retention.py");
  assert.match(backend, /RETENTION_MIN, RETENTION_MAX, RETENTION_STEP, RETENTION_DEFAULT = 1, 180, 30, 90/);
});

test("the panel shows the slider after the Tenant admin card and before the buttons", () => {
  const drawer = read("app/components/tenants/tenant-profile-drawer.tsx");
  const admin = drawer.indexOf('"superAdmin.tenants.profile.admin"');
  const retention = drawer.indexOf("<RetentionSlider");
  const discard = drawer.indexOf("superAdmin.tenants.discard");
  assert.ok(admin > 0 && retention > admin && discard > retention);
});

test("a moved slider is a draft: Save sends it, Discard drops it, and a tenant with no saved row can store the default", () => {
  const drawer = read("app/components/tenants/tenant-profile-drawer.tsx");
  assert.match(drawer, /setDraftRetention\(null\)/);
  assert.match(drawer, /retentionDays:\s*retentionMoved \|\| retentionUnsaved \? retention : undefined/);
  assert.match(drawer, /const retentionUnsaved = retentionEditable && !!tenant && !tenant\.retention_saved/);
  assert.match(drawer, /const canSave = dirty \|\| retentionUnsaved/);
});

test("data retention can be changed only while the tenant is Active", () => {
  const drawer = read("app/components/tenants/tenant-profile-drawer.tsx");
  assert.match(drawer, /const retentionEditable = status === "active"/);
  assert.match(drawer, /locked=\{!retentionEditable\}/);
  assert.match(drawer, /const retentionMoved = retentionEditable &&/);
  assert.match(drawer, /const retentionUnsaved = retentionEditable &&/);
  assert.match(read("app/components/tenants/retention-slider.tsx"), /disabled=\{disabled \|\| locked\}/);
});

test("the client sends retention_days with the one save request", () => {
  const api = read("app/components/tenants/tenant-api.ts");
  assert.match(api, /retention_days:\s*changes\.retentionDays \?\? null/);
  assert.match(api, /retention_days:\s*number/);
  assert.match(api, /retention_saved:\s*boolean/);
});
