import test from "node:test";
import assert from "node:assert/strict";
import { createGmailApiTransport, createGmailTransport, gmailApiConfigured } from "../src/shared/email/gmailTransport.js";

const settings = { clientId: "id", clientSecret: "secret", refreshToken: "refresh" };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function withFetch(handler, run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return handler(String(url), init, calls); };
  return run(calls).finally(() => { globalThis.fetch = original; });
}

test("Gmail API sends the full message (with attachment) over HTTPS and reuses the token", () =>
  withFetch((url) => url.includes("oauth2") ? json(200, { access_token: "tok", expires_in: 3600 }) : json(200, { id: "gmail-1" }), async (calls) => {
    const mailer = createGmailApiTransport(settings);
    const result = await mailer.sendMail({
      from: '"ProJenius" <sender@example.com>', to: "student@example.com", subject: "Booking confirmed",
      html: "<p>Hello</p>", attachments: [{ filename: "receipt.pdf", content: Buffer.from("%PDF-1.4 test") }],
    });
    await mailer.sendMail({ from: "sender@example.com", to: "admin@example.com", subject: "Second", text: "Hi" });

    assert.equal(result.gmailId, "gmail-1");
    assert.match(result.messageId, /^<.+@.+>$/);
    assert.equal(calls.filter((call) => call.url.includes("oauth2")).length, 1, "token fetched once");
    const send = calls.find((call) => call.url.includes("gmail.googleapis.com"));
    assert.equal(send.init.headers.Authorization, "Bearer tok");
    const raw = Buffer.from(JSON.parse(send.init.body).raw, "base64url").toString();
    assert.match(raw, /Subject: Booking confirmed/);
    assert.match(raw, /To: student@example\.com/);
    assert.match(raw, /filename=receipt\.pdf/);
  }));

test("Gmail API retries once with a fresh token after a 401", () =>
  withFetch((url, _init, calls) => {
    if (url.includes("oauth2")) return json(200, { access_token: `tok${calls.length}`, expires_in: 3600 });
    return calls.filter((call) => call.url.includes("gmail.googleapis")).length === 1 ? json(401, {}) : json(200, { id: "ok" });
  }, async (calls) => {
    const result = await createGmailApiTransport(settings).sendMail({ from: "a@example.com", to: "b@example.com", subject: "x", text: "y" });
    assert.equal(result.gmailId, "ok");
    assert.equal(calls.filter((call) => call.url.includes("oauth2")).length, 2);
  }));

test("Gmail API errors become short codes for the admin panel", async () => {
  await withFetch(() => json(400, { error: "invalid_grant" }), async () => {
    await assert.rejects(createGmailApiTransport(settings).verify(), { code: "GMAIL_TOKEN_EXPIRED" });
  });
  await withFetch((url) => url.includes("oauth2") ? json(200, { access_token: "t" }) : json(403, { error: { message: "no" } }), async () => {
    await assert.rejects(createGmailApiTransport(settings).sendMail({ from: "a@example.com", to: "b@example.com", subject: "x", text: "y" }), { code: "GMAIL_API_403" });
  });
});

test("Gmail API is used only when a refresh token is set; SMTP otherwise", () => {
  const saved = { ...process.env };
  try {
    Object.assign(process.env, { GMAIL_USER: "sender@example.com", GMAIL_APP_PASSWORD: "abcd efgh", GOOGLE_OAUTH_CLIENT_ID: "id", GOOGLE_OAUTH_CLIENT_SECRET: "s" });
    delete process.env.GMAIL_OAUTH_REFRESH_TOKEN;
    assert.equal(gmailApiConfigured(), false);
    assert.notEqual(createGmailTransport().kind, "gmail-api");
    process.env.GMAIL_OAUTH_REFRESH_TOKEN = "r";
    assert.equal(gmailApiConfigured(), true);
    assert.equal(createGmailTransport().kind, "gmail-api");
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});
