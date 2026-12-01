import test from "node:test";
import assert from "node:assert/strict";
import { pingOnce, selfPingMinutes, selfPingUrl } from "../src/modules/keepalive/selfPing.service.js";

test("self-ping uses Render's public address, else PUBLIC_API_ORIGIN, else nothing", () => {
  assert.equal(selfPingUrl({ RENDER_EXTERNAL_URL: "https://api.onrender.com/" }), "https://api.onrender.com/api/health");
  assert.equal(selfPingUrl({ PUBLIC_API_ORIGIN: "https://api.projenius.in" }), "https://api.projenius.in/api/health");
  assert.equal(selfPingUrl({}), "");
  assert.equal(selfPingUrl({ RENDER_EXTERNAL_URL: "not a url" }), "");
});

test("self-ping interval stays under Render's 15-minute sleep", () => {
  const before = process.env.SELF_PING_MINUTES;
  process.env.SELF_PING_MINUTES = "30";
  assert.equal(selfPingMinutes(), 10);
  process.env.SELF_PING_MINUTES = "12";
  assert.equal(selfPingMinutes(), 12);
  if (before === undefined) delete process.env.SELF_PING_MINUTES; else process.env.SELF_PING_MINUTES = before;
});

test("a failed or refused ping never throws", async () => {
  assert.equal(await pingOnce("https://x.invalid", async () => { throw new Error("offline"); }), false);
  assert.equal(await pingOnce("https://x.invalid", async () => ({ ok: false })), false);
  assert.equal(await pingOnce("https://x.invalid", async () => ({ ok: true })), true);
});
