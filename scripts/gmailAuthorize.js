/* =============================================================================
   ONE-TIME: let the backend send email through the Gmail API
   -----------------------------------------------------------------------------
   Run on your own computer:   node scripts/gmailAuthorize.js

   1. Your browser opens Google. Sign in with the Gmail account that sends the
      emails (the same one as GMAIL_USER) and allow "Send email on your behalf".
   2. The terminal prints GMAIL_OAUTH_REFRESH_TOKEN. Add it in Render →
      Environment (and in .env if you want it locally). Keep it secret.

   Uses the existing GOOGLE_OAUTH_CLIENT_ID / SECRET (or GMAIL_OAUTH_* if set).
   If that client is a "Web application", add this Authorized redirect URI
   to it once:  http://127.0.0.1:53682
   The Gmail API must be enabled in that Google Cloud project.
   ============================================================================= */

import "dotenv/config";
import http from "node:http";
import { exec } from "node:child_process";
import { gmailApiSettings } from "../src/shared/email/gmailTransport.js";

const SCOPE = "https://www.googleapis.com/auth/gmail.send";
const { clientId, clientSecret } = gmailApiSettings();

if (!clientId || !clientSecret) {
  console.error("Add GMAIL_OAUTH_CLIENT_ID and GMAIL_OAUTH_CLIENT_SECRET to .env first.");
  process.exit(1);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  if (!code && !error) { response.writeHead(404).end(); return; }

  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  if (error) {
    response.end("<h2>Not allowed. You can close this tab.</h2>");
    console.error(`Google said: ${error}`);
    server.close();
    process.exitCode = 1;
    return;
  }

  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  }).then((res) => res.json()).catch((err) => ({ error: err.message }));

  if (!result.refresh_token) {
    response.end("<h2>Something went wrong. Check the terminal.</h2>");
    console.error("No refresh token received:", result.error || result);
    server.close();
    process.exitCode = 1;
    return;
  }

  response.end("<h2>Done. Go back to the terminal. You can close this tab.</h2>");
  console.log("\nAdd this in Render → Environment (keep it secret):\n");
  console.log(`GMAIL_OAUTH_REFRESH_TOKEN=${result.refresh_token}\n`);
  if (!process.env.GMAIL_OAUTH_CLIENT_ID) console.log("(It uses your GOOGLE_OAUTH_CLIENT_ID / SECRET, already in Render.)\n");
  else console.log("Also add GMAIL_OAUTH_CLIENT_ID and GMAIL_OAUTH_CLIENT_SECRET in Render.\n");
  server.close();
});

let redirectUri = "";
const PORT = Number(process.env.GMAIL_AUTH_PORT) || 53682;
server.listen(PORT, "127.0.0.1", () => {
  redirectUri = `http://127.0.0.1:${PORT}`;
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    ...(process.env.GMAIL_USER ? { login_hint: process.env.GMAIL_USER } : {}),
  }).toString();
  console.log("Opening Google sign-in. If the browser does not open, paste this link:\n");
  console.log(auth.toString(), "\n");
  const opener = process.platform === "win32" ? `start "" "${auth}"` : process.platform === "darwin" ? `open "${auth}"` : `xdg-open "${auth}"`;
  exec(opener);
});
