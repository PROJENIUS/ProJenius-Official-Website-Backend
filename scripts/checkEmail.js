
import "dotenv/config";
import { verifyEmailTransport } from "../src/shared/email/index.js";

try {
  await verifyEmailTransport();
  console.log("✅ Gmail connection verified (" + (process.env.GMAIL_OAUTH_REFRESH_TOKEN ? "Gmail API over HTTPS" : "SMTP") + ").");
} catch (error) {
  console.error("❌ Gmail verification failed.");
  console.error("Error:", error.message);
  process.exitCode = 1;
}
