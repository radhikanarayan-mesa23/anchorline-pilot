// Local scheduler tick, meant to run every 5 minutes. Calls the engine directly: no URL and no cron secret.
// Schedule (UTC): inbox every tick; weekdays 14:00-20:59 exits every tick and cycle every 15 min; report daily 13:45.
import { runCycle, runExits } from "../src/lib/engine";
import { runInbox } from "../src/lib/inbox";
import { runReport } from "../src/lib/report";

const now = new Date();
const h = now.getUTCHours();
const m = now.getUTCMinutes();
const weekday = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
const trading = weekday && h >= 14 && h <= 20;

async function job(name: string, fn: () => Promise<unknown>) {
  try {
    const r = await fn();
    console.log(now.toISOString(), name, "ok", JSON.stringify(r).slice(0, 160));
  } catch (e: any) {
    console.error(now.toISOString(), name, "FAILED", e?.message ?? e);
  }
}

(async () => {
  if (h === 13 && m >= 45 && m < 50) await job("report", () => runReport());
  if (trading) {
    await job("exits", () => runExits());
    if (m % 15 < 5) await job("cycle", () => runCycle());
  }
  await job("inbox", () => runInbox());
  process.exit(0);
})();
