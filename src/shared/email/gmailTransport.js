/* =============================================================================
   GMAIL SENDER — the same Gmail account, two ways to reach it
   -----------------------------------------------------------------------------
   SMTP (GMAIL_USER + GMAIL_APP_PASSWORD) uses ports 465/587. Render's free
   plan blocks those ports, so on Render every email ends in ETIMEDOUT, while
   the same code works on a laptop.

   The Gmail API sends the very same message, from the very same Gmail
   address, over normal HTTPS (port 443), which Render allows. It is used
   when GMAIL_OAUTH_REFRESH_TOKEN is set (see scripts/gmailAuthorize.js);
   otherwise SMTP is used as before.

   Both return an object with sendMail(message) and verify(), so every
   email in the app works unchanged, attachments included.
   ============================================================================= */

import nodemailer from "nodemailer";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const REQUEST_TIMEOUT_MS = 20_000;

const env = (name) => String(process.env[name] || "").trim();

export function gmailApiSettings() {
  return {
    clientId: env("GMAIL_OAUTH_CLIENT_ID") || env("GOOGLE_OAUTH_CLIENT_ID"),
    clientSecret: env("GMAIL_OAUTH_CLIENT_SECRET") || env("GOOGLE_OAUTH_CLIENT_SECRET"),
    refreshToken: env("GMAIL_OAUTH_REFRESH_TOKEN"),
  };
}

export const gmailApiConfigured = () => {
  const { clientId, clientSecret, refreshToken } = gmailApiSettings();
  return Boolean(clientId && clientSecret && refreshToken);
};

/* An Error carrying a short code, shown as "Email delivery failed (CODE)". */
function failure(code, detail) {
  const error = new Error(`Gmail API: ${detail || code}`);
  error.code = code;
  return error;
}

async function postJson(url, init) {
  let response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    throw failure(error?.name === "TimeoutError" ? "GMAIL_API_TIMEOUT" : "GMAIL_API_NETWORK", error?.message);
  }
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

export function createGmailApiTransport(settings = gmailApiSettings()) {
  // Builds the finished email (headers, HTML, attachments) without sending it.
  const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  let token = null;

  async function accessToken() {
    if (token && token.expires > Date.now()) return token.value;
    const { response, body } = await postJson(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        refresh_token: settings.refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!response.ok || !body.access_token) {
      // invalid_grant: the refresh token was revoked or has expired.
      throw failure(body.error === "invalid_grant" ? "GMAIL_TOKEN_EXPIRED" : `GMAIL_TOKEN_${response.status}`, body.error);
    }
    const lifetimeMs = Math.max(60, Number(body.expires_in) || 3600) * 1000;
    token = { value: body.access_token, expires: Date.now() + lifetimeMs - 60_000 };
    return token.value;
  }

  return {
    kind: "gmail-api",
    async verify() {
      await accessToken();
      return true;
    },
    async sendMail(message) {
      const built = await composer.sendMail(message);
      const raw = Buffer.from(built.message).toString("base64url");
      const send = async () => postJson(SEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }),
      });
      let { response, body } = await send();
      if (response.status === 401) { token = null; ({ response, body } = await send()); }
      if (!response.ok) throw failure(`GMAIL_API_${response.status}`, body?.error?.message);
      return { messageId: built.messageId, gmailId: body.id, accepted: built.envelope?.to || [] };
    },
  };
}

/* Gmail API when it is set up, otherwise Gmail SMTP with the app password. */
export function createGmailTransport() {
  if (gmailApiConfigured()) return createGmailApiTransport();
  const user = env("GMAIL_USER");
  const pass = env("GMAIL_APP_PASSWORD");
  if (!user || !pass) throw new Error("GMAIL_USER and GMAIL_APP_PASSWORD are not configured.");
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass: pass.replace(/\s/g, "") },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
}
