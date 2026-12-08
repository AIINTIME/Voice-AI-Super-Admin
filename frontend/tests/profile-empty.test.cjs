// The Profile screen when the account has no sa_profile row yet: GET /api/profile answers 200 with empty values and a null "created on"
// date (backend/app/modules/profile). These source checks make sure the screen handles that and does not crash on the null date.
// Run with: npm test
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("the profile type allows a missing created-on date", () => {
  assert.match(read("app/common/lib/profile-events.ts"), /account_created_on:\s*string\s*\|\s*null/);
});

test("Member Since shows a dash and does not format a null date", () => {
  const page = read("app/pages/profile.tsx");
  // formatDate is only called when the date is there.
  assert.match(page, /profile\.account_created_on\s*\?\s*formatDate\(profile\.account_created_on\)\s*:\s*"–"/);
  assert.doesNotMatch(page, /formatDate\(profile\.account_created_on\)\s*:\s*"…"/);
});

test("the account menu falls back to the email when the saved name is empty", () => {
  assert.match(read("app/components/layout/account-menu.tsx"), /name:\s*p\.full_name\s*\|\|\s*p\.email/);
});
