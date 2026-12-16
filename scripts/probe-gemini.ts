// Debug helper: shows decision breakdown, and times the classifier for one batch. Prints no secrets.
import { db } from "../src/lib/db";
import { classify, model } from "../src/lib/classify";

async function main() {
  const d = await db().from("decisions").select("action,reject_reason");
  const counts: Record<string, number> = {};
  for (const r of d.data!) { const k = r.action + (r.reject_reason ? ": " + String(r.reject_reason).replace(/[0-9.]+/g, "#").slice(0, 60) : ""); counts[k] = (counts[k] ?? 0) + 1; }
  console.log("decisions so far:", counts);
  const { data } = await db().from("news").select("id,source,headline,body,tickers").neq("source", "fed").order("published_at", { ascending: false }).limit(15);
  const t0 = Date.now();
  const r = await classify(data!.map((i: any) => ({ id: i.id, source: i.source, headline: i.headline, body: i.body, tickers: i.tickers })));
  console.log(model(), `${((Date.now() - t0) / 1000).toFixed(1)}s`, r.ok ? `${r.results.length}/15 valid, tokens in/out ${r.tin}/${r.tout}` : "FAILED " + r.error);
  if (r.ok) console.log(r.results.slice(0, 4).map((x) => `${x.ticker} ${x.direction} m${x.materiality} c${x.confidence}`).join(" | "));
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
