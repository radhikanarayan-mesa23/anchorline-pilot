import * as alp from "./alpaca";
import { db, loadConfig, startRun, finishRun } from "./db";
import { sendMail } from "./mail";
import { neon } from "@neondatabase/serverless";

const $ = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
const pct = (n: number) => (n * 100).toFixed(2) + "%";

export async function buildReport() {
  const cfg = await loadConfig();
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const [acct, pos, bought, closed, open, changes, ignored, rejects, cost, { count: prior }, { count: closedAll }] = await Promise.all([
    alp.account(), alp.positions(),
    db().from("trades").select("*").gte("opened_at", since).neq("status", "cancelled").then((r) => r.data ?? []),
    db().from("trades").select("*").gte("closed_at", since).eq("status", "closed").then((r) => r.data ?? []),
    db().from("trades").select("*").in("status", ["open", "pending_buy", "closing"]).then((r) => r.data ?? []),
    db().from("config_history").select("*").gte("at", since).then((r) => r.data ?? []),
    db().from("emails").select("from_addr,subject,verdict").gte("received_at", since).eq("authorised", false).then((r) => r.data ?? []),
    db().from("decisions").select("reject_reason").eq("action", "reject").gte("created_at", since).then((r) => r.data ?? []),
    db().from("runs").select("cost_usd").gte("started_at", since).then((r) => (r.data ?? []).reduce((s, x) => s + Number(x.cost_usd ?? 0), 0)),
    db().from("runs").select("id", { count: "exact", head: true }).eq("kind", "report").eq("ok", true),
    db().from("trades").select("id", { count: "exact", head: true }).eq("status", "closed"),
  ]);
  const eq = Number(acct.equity), cash = Number(acct.cash);
  const L: string[] = [];
  L.push(`ANCHORLINE PILOT: evening report`);
  L.push(`Equity ${$(eq)} (${pct(eq / 100000 - 1)} since start) · Cash ${$(cash)} (${pct(cash / eq)}) · Open positions ${pos.length} · Completed trades ${closedAll ?? 0} of 20 target`);
  if (!prior) L.push(`\nNote: the system was not running on 14 and 15 Dec. Nothing was traded or reported on those days and nothing has been backfilled.`);
  L.push(`\nBOUGHT (last 24h): ${bought.length || "nothing"}`);
  for (const t of bought) L.push(`- ${t.ticker}: ${t.qty ?? "?"} sh @ ${t.entry_price ?? "?"} [${t.status}]\n  Why: ${t.reason}\n  News: "${t.headline}" (${t.source}, trust ${Number(t.trust).toFixed(2)}, confidence ${Number(t.confidence).toFixed(2)})\n  Link: ${t.url}`);
  L.push(`\nSOLD (last 24h): ${closed.length || "nothing"}`);
  for (const t of closed) L.push(`- ${t.ticker}: ${$(Number(t.pnl))} (${pct(Number(t.ret))}; vs SPY ${pct(Number(t.excess_ret))}) exit: ${t.exit_reason}. Bought because: ${t.reason}\n  Link: ${t.url}`);
  L.push(`\nSTILL OPEN: ${open.length || "none"}`);
  for (const t of open) L.push(`- ${t.ticker} (${t.status}) entered ${t.entry_session}; must be sold by session ${cfg.max_hold_days}`);
  if (!bought.length && !closed.length) {
    const top = [...new Set(rejects.map((r: any) => r.reject_reason))].slice(0, 4);
    L.push(`\nNothing was done. Why: ${rejects.length ? `${rejects.length} news items were reviewed and none met the rules. Main reasons: ${top.join("; ")}.` : "no qualifying news was found, or the market was closed."} A trade without a good reason is worse than no trade.`);
  }
  L.push(`\nRULE CHANGES (last 24h): ${changes.length ? "" : "none"}`);
  for (const c of changes) L.push(`- ${c.key}: ${JSON.stringify(c.old_value)} -> ${JSON.stringify(c.new_value)}`);
  L.push(`\nIGNORED EMAILS (not verified as Karthik): ${ignored.length || "none"}`);
  // Sender addresses and subjects of ignored mail are private (the mailbox is a real inbox), so only the reasons are listed.
  const why: Record<string, number> = {};
  for (const e of ignored) { const r = /not the authorised address/.test(String(e.verdict)) ? "sender is not the authorised address" : String(e.verdict).replace(/[\w.+-]+@[\w.-]+/g, "<address>"); why[r] = (why[r] ?? 0) + 1; }
  for (const [r, n] of Object.entries(why)) L.push(`- ${n} x ${r}`);
  L.push(`\nModel cost last 24h: about $${cost.toFixed(4)} (estimate). Paused: ${cfg.paused ? "YES, new buys off" : "no"}.`);
  L.push(`\nThis is a paper-trading learning exercise, not investment advice.`);
  return { subject: `Anchorline report: equity ${$(eq)}, ${bought.length} bought, ${closed.length} sold`, text: L.join("\n"), to: cfg.report_to };
}

export async function runReport() {
  // Once a day: a late or repeated scheduler call must not send a second report.
  const prior = await neon(process.env.DATABASE_URL!).query("select 1 from runs where kind='report' and ok and started_at > now() - interval '20 hours' limit 1");
  if (prior.length) return { skipped: "report already sent in the last 20 hours" };
  const run = await startRun("report");
  try { const r = await buildReport(); await sendMail(r.to, r.subject, r.text); await finishRun(run, { ok: true, summary: "sent to " + r.to.join(", ") }); return r; }
  catch (e: any) { await finishRun(run, { ok: false, error: String(e.message) }); throw e; }
}
