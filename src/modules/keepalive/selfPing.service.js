/* =========================================================
   PROJENIUS BACKEND — STAY AWAKE ON RENDER (free plan)
   Render's free plan puts a web service to sleep after 15
   minutes without incoming requests; the next visitor then
   waits ~50 seconds. Every SELF_PING_MINUTES (default 10) the
   server calls its own public /api/health address, which goes
   through Render's front door and counts as a visit. The health
   check also pings MongoDB, so the database sees activity too.

   Address: RENDER_EXTERNAL_URL (set by Render automatically), or
   PUBLIC_API_ORIGIN. Off when neither is set, in tests, or with
   SELF_PING_DISABLED=1.

   A sleeping server cannot wake itself, so also add a free
   outside monitor (cron-job.org / UptimeRobot) on /api/health
   every 10 minutes as a backup.
========================================================= */

const MINUTE_MS = 60 * 1000;

export const selfPingMinutes = () => {
  const n = Number.parseInt(process.env.SELF_PING_MINUTES || "", 10);
  return Number.isInteger(n) && n >= 5 && n <= 14 ? n : 10;
};

export function selfPingUrl(env = process.env) {
  const base = (env.RENDER_EXTERNAL_URL || env.PUBLIC_API_ORIGIN || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) return "";
  return `${base}/api/health`;
}

let timer;
let failing = false;

export async function pingOnce(url, fetchImpl = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetchImpl(url, { headers: { "User-Agent": "ProJenius-self-ping" }, signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export function startSelfPing() {
  const url = selfPingUrl();
  if (timer || !url || process.env.NODE_ENV === "test" || process.env.SELF_PING_DISABLED === "1") return false;
  const tick = async () => {
    const ok = await pingOnce(url);
    // Log only changes, so the log never fills up.
    if (!ok && !failing) console.error("Self-ping failed; will keep trying.");
    if (ok && failing) console.log("Self-ping working again.");
    failing = !ok;
  };
  timer = setInterval(() => { void tick(); }, selfPingMinutes() * MINUTE_MS);
  timer.unref?.();
  return true;
}

export function stopSelfPing() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
