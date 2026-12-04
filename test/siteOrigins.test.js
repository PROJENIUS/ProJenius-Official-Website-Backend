import test from "node:test";
import assert from "node:assert/strict";

import { getAllowedOrigins, isAllowedAdminOrigin } from "../src/config/siteOrigins.js";

test("the projenius.in domains are accepted, and the old Vercel ones still work", () => {
  assert.equal(isAllowedAdminOrigin("https://official-admin.projenius.in"), true);
  assert.equal(isAllowedAdminOrigin("https://pro-jenius-admin-website-frontend.vercel.app"), true);
  assert.equal(isAllowedAdminOrigin("https://projenius.in"), false, "the public site is not the admin");
  assert.equal(isAllowedAdminOrigin("https://evil.example.com"), false);
  const allowed = getAllowedOrigins();
  for (const origin of ["https://projenius.in", "https://www.projenius.in", "https://official-admin.projenius.in", "https://pro-jenius-official-website-fronten.vercel.app"]) {
    assert.ok(allowed.includes(origin), origin);
  }
  assert.ok(!allowed.includes("https://evil.example.com"));
});
