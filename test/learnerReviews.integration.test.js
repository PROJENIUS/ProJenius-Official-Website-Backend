import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test, { after, before } from "node:test";

const TEST_DATABASE = "projenius_learner_reviews_test";
const ADMIN_ORIGIN = "http://localhost:5174";

let memoryServer;
let server;
let api;
let Admin;
let hashPassword;

before(async () => {
  delete process.env.MONGODB_URI;
  process.env.NODE_ENV = "test";
  process.env.MONGOMS_RUNTIME_DOWNLOAD = "false";
  process.env.ADMIN_SITE_ORIGIN = ADMIN_ORIGIN;
  process.env.PUBLIC_SITE_ORIGIN = "http://localhost:5173";
  process.env.SESSION_SECRET = randomBytes(48).toString("hex");
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  memoryServer = await MongoMemoryServer.create({ instance: { dbName: TEST_DATABASE, ip: "127.0.0.1" } });
  const uri = memoryServer.getUri(TEST_DATABASE);
  const parsed = new URL(uri);
  if (parsed.protocol !== "mongodb:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password) {
    throw new Error("Learner review tests require credential-free loopback MongoDB only.");
  }
  process.env.MONGODB_URI = uri;
  const { connectDatabase } = await import("../src/config/database.js");
  await connectDatabase();
  ({ default: Admin } = await import("../src/modules/admin/auth/admin.model.js"));
  ({ hashPassword } = await import("../src/modules/admin/auth/auth.service.js"));
  await Admin.createIndexes();
  const { default: app } = await import("../src/app.js");
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  api = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  const mongoose = (await import("mongoose")).default;
  await mongoose.disconnect();
  await memoryServer?.stop();
  delete process.env.MONGODB_URI;
});

async function createAdmin(role, permissions) {
  const password = `Synthetic-Review-${randomUUID()}-9!`;
  const admin = await Admin.create({ name: `Synthetic ${role}`, email: `review-${randomUUID()}@example.invalid`, passwordHash: await hashPassword(password), role, permissions });
  const tokenResponse = await fetch(`${api}/api/admin/auth/csrf`, { headers: { Origin: ADMIN_ORIGIN } });
  const cookie = tokenResponse.headers.get("set-cookie").split(";")[0];
  const { csrfToken } = await tokenResponse.json();
  const response = await fetch(`${api}/api/admin/auth/login`, { method: "POST", headers: { Origin: ADMIN_ORIGIN, Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify({ email: admin.email, password }) });
  assert.equal(response.status, 200);
  return { cookie: response.headers.get("set-cookie").split(";")[0], csrfToken: (await response.json()).csrfToken };
}

const headers = (s, csrf = true) => ({ Origin: ADMIN_ORIGIN, Cookie: s.cookie, "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": s.csrfToken } : {}) });
const good = () => ({ name: "Priya S", role: "B.E. ECE, Madurai", course: "IoT with ESP32", rating: 5, text: "Clear classes and a real project at the end. I built my first IoT device here.", reviewDate: "2026-11-20", published: true, order: 1 });

test("learner reviews: only published ones are public, admin needs permission and CSRF, input is validated", async () => {
  assert.deepEqual((await (await fetch(`${api}/api/learner-reviews`)).json()).items, []);
  assert.equal((await fetch(`${api}/api/learner-reviews/admin`)).status, 401);

  const viewer = await createAdmin("admin", ["reviews:learner:view"]);
  const editor = await createAdmin("admin", ["reviews:learner:view", "reviews:learner:edit"]);
  const post = (s, body, csrf) => fetch(`${api}/api/learner-reviews/admin`, { method: "POST", headers: headers(s, csrf), body: JSON.stringify(body) });

  assert.equal((await post(viewer, good())).status, 403, "view permission cannot add");
  assert.equal((await post(editor, good(), false)).status, 403, "CSRF token required");
  assert.match((await (await post(editor, { ...good(), rating: 6 })).json()).error, /Rating/);
  assert.match((await (await post(editor, { ...good(), text: "short" })).json()).error, /Review text/);
  assert.match((await (await post(editor, { ...good(), name: { $ne: "" } })).json()).error, /Name/);
  assert.match((await (await post(editor, { ...good(), photoUrl: "javascript:alert(1)" })).json()).error, /not allowed/);
  assert.match((await (await post(editor, { ...good(), reviewDate: "2999-01-01" })).json()).error, /future/);

  const created = await post(editor, good());
  assert.equal(created.status, 201);
  const { item } = await created.json();
  const draft = await post(editor, { ...good(), name: "Draft Person", published: false });
  assert.equal(draft.status, 201);

  const pub = await (await fetch(`${api}/api/learner-reviews`)).json();
  assert.equal(pub.items.length, 1, "unpublished review is not public");
  assert.equal(pub.items[0].name, "Priya S");
  assert.equal(pub.items[0].published, undefined, "admin-only fields are not public");

  const list = await (await fetch(`${api}/api/learner-reviews/admin`, { headers: headers(viewer) })).json();
  assert.equal(list.items.length, 2);

  const put = await fetch(`${api}/api/learner-reviews/admin/${item.id}`, { method: "PUT", headers: headers(editor), body: JSON.stringify({ ...good(), published: false }) });
  assert.equal(put.status, 200);
  assert.equal((await (await fetch(`${api}/api/learner-reviews`)).json()).items.length, 0);

  assert.equal((await fetch(`${api}/api/learner-reviews/admin/not-an-id`, { method: "DELETE", headers: headers(editor) })).status, 404);
  assert.equal((await fetch(`${api}/api/learner-reviews/admin/${item.id}`, { method: "DELETE", headers: headers(editor) })).status, 200);
  assert.equal((await (await fetch(`${api}/api/learner-reviews/admin`, { headers: headers(viewer) })).json()).items.length, 1);
});

test("sidebar badges: sign-in needed, counts new enquiries, zero after Clear all", async () => {
  assert.equal((await fetch(`${api}/api/courses/admin/badges`)).status, 401);
  const admin = await createAdmin("superadmin", []);
  const { default: Enquiry } = await import("../src/modules/contacts/enquiry.model.js");
  await Enquiry.create({ referenceNumber: `PJ-ENQ-TEST-${Date.now()}`, enquiryType: "workshop", answers: { name: "Badge Test", email: "badge@example.invalid" } });
  const badges = async () => (await (await fetch(`${api}/api/courses/admin/badges`, { headers: headers(admin, false) })).json()).item;
  const before = await badges();
  assert.equal(before["/enquiries"], 1);
  assert.equal(before["/courses"], 0);
  assert.equal(before["/career-guidance"], 0);
  const clear = await fetch(`${api}/api/courses/admin/dashboard/notifications/clear`, { method: "POST", headers: headers(admin), body: "{}" });
  assert.equal(clear.status, 200);
  assert.equal((await badges())["/enquiries"], 0);
});
