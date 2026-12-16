import * as alp from "./alpaca";
import { db, loadConfig, startRun, finishRun } from "./db";
import { ingest } from "./ingest";
import { classify, costOf } from "./classify";
import { checkBuy, sizeBuy, score, clientOrderId, exitDecision, trimQty, updateTrust } from "./risk";

const nowHM = () => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

async function sessionsAround(today: string) { return alp.calendar(addDays(today, -7), addDays(today, 14)); }

export async function snapshot() {
  const a = await alp.account(); const spy = await alp.latestPrice("SPY");
  await db().from("equity_snapshots").insert({ equity: Number(a.equity), cash: Number(a.cash), spy });
}

/** Read fills back from Alpaca (never trust intent). */
export async function reconcile() {
  const { data: pend } = await db().from("trades").select("*").in("status", ["pending_buy", "closing"]);
  let n = 0;
  for (const t of pend ?? []) {
    const id = t.status === "pending_buy" ? t.buy_order_id : t.sell_order_id;
    const o = id ? await alp.orderByClientId(id) : null;
    if (!o) { if (t.status === "pending_buy" && Date.now() - Date.parse(t.opened_at) > 3600e3) await db().from("trades").update({ status: "cancelled", exit_reason: "order not found at broker" }).eq("id", t.id); continue; }
    const fq = Number(o.filled_qty ?? 0), fp = Number(o.filled_avg_price ?? 0);
    const done = ["filled", "canceled", "expired", "rejected", "done_for_day"].includes(o.status);
    if (t.status === "pending_buy") {
      if (o.status === "filled" || (done && fq > 0)) { await db().from("trades").update({ status: "open", qty: fq, entry_price: fp }).eq("id", t.id); n++; }
      else if (done) await db().from("trades").update({ status: "cancelled", exit_reason: "buy " + o.status + ", no fill" }).eq("id", t.id);
    } else if (o.status === "filled" || (done && fq > 0)) {
      const spyX = await alp.latestPrice("SPY");
      const ret = fp / t.entry_price - 1, spyRet = t.spy_entry && spyX ? spyX / t.spy_entry - 1 : 0, ex = ret - spyRet;
      const remaining = Number(t.qty) - fq;
      await db().from("trades").update({ status: remaining > 0.0001 ? "open" : "closed", qty: remaining > 0.0001 ? remaining : t.qty, exit_price: fp, spy_exit: spyX, closed_at: new Date().toISOString(), pnl: (fp - t.entry_price) * fq, ret, excess_ret: ex, win: ex > 0 }).eq("id", t.id);
      if (remaining <= 0.0001) await learn(t.source, ex > 0);
      n++;
    } else if (done) await db().from("trades").update({ status: "open" }).eq("id", t.id); // sell failed: still open, retried by exits
  }
  return n;
}

/** trust = (prior*5 + wins)/(5 + trades), floor 0.2. */
export async function learn(source: string, win: boolean) {
  const { data: s } = await db().from("sources").select("*").eq("name", source).single();
  if (!s) return;
  const trades = s.trades + 1, wins = s.wins + (win ? 1 : 0);
  await db().from("sources").update({ trades, wins, trust: updateTrust(Number(s.base_trust), trades, wins) }).eq("name", source);
}

export async function runCycle(opts: { dry?: boolean; force?: boolean } = {}) {
  const run = await startRun(opts.dry ? "cycle_dry" : "cycle");
  let tin = 0, tout = 0; const log: string[] = []; const wouldBuy: any[] = [];
  try {
    const clk = await alp.clock();
    if (!clk.is_open && !opts.force) { await finishRun(run, { ok: true, summary: "market closed, skipped" }); return { skipped: "market closed" }; }
    const cfg = await loadConfig();
    const today = clk.timestamp.slice(0, 10);
    const ing = await ingest(); log.push(`ingest +${ing.added} new, ${ing.dups} duplicate events, errors: ${ing.errors.join("; ") || "none"}`);
    await reconcile();

    // news with no decision yet, fresh enough, not a duplicate event, not Fed (Fed = risk filter only)
    const since = new Date(Date.now() - cfg.news_max_age_h * 3600e3).toISOString();
    const { data: cand } = await db().from("news").select("id,source,headline,body,tickers,url,published_at").is("duplicate_of", null).neq("source", "fed").gte("published_at", since).order("published_at", { ascending: false }).limit(60);
    const ids = (cand ?? []).map((c) => c.id);
    const { data: seen } = ids.length ? await db().from("decisions").select("news_id").in("news_id", ids) : { data: [] as any[] };
    const seenSet = new Set((seen ?? []).map((s: any) => s.news_id));
    const todo = (cand ?? []).filter((c) => !seenSet.has(c.id)).slice(0, 30);

    // Fed release in last 3h: market-wide risk filter, raises threshold by 0.10
    const { data: fed } = await db().from("news").select("id").eq("source", "fed").gte("published_at", new Date(Date.now() - 3 * 3600e3).toISOString()).limit(1);
    const threshold = cfg.threshold + (fed?.length ? 0.1 : 0);

    let modelOk = true; let results: any[] = [];
    if (todo.length) {
      const c = await classify(todo); tin += c.tin; tout += c.tout;
      if (c.ok) results = c.results; else { modelOk = false; log.push("model down: no new buys (" + c.error + ")"); }
    }
    const { data: srcs } = await db().from("sources").select("name,trust"); const trust = Object.fromEntries((srcs ?? []).map((s) => [s.name, Number(s.trust)]));
    const byId = new Map(todo.map((t) => [t.id, t]));
    const rows = results.map((r) => { const n = byId.get(r.news_id)!; const tr = trust[n.source] ?? 0.5; return { r, n, tr, sc: score(r.materiality, r.confidence, tr) }; }).sort((a, b) => b.sc - a.sc);

    // model gave nothing for an item: record it so it is not re-sent forever
    if (modelOk) for (const n of todo) if (!results.some((r) => r.news_id === n.id)) await db().from("decisions").insert({ news_id: n.id, run_id: run, action: "reject", reject_reason: "model returned no usable classification" });

    let placed = 0;
    // Cheap rules first (no broker calls), so only the best few candidates cost API calls and a cycle fits in 60s.
    const rejectRow = (r: any, n: any, tr: number, sc: number, why: string) => db().from("decisions").insert({ news_id: n.id, run_id: run, ticker: r.ticker, direction: r.direction, event_type: r.event_type, materiality: r.materiality, confidence: r.confidence, already_priced_risk: r.already_priced_risk, trust: tr, score: sc, reason: r.reason, action: "reject", reject_reason: why });
    const survivors: typeof rows = [];
    await Promise.all(rows.map(async (row) => {
      const { r, n, tr, sc } = row;
      const q = !r.ticker ? "no single stock identified" : r.direction !== "positive" ? "long only: direction is " + r.direction : r.already_priced_risk > 0.7 ? "likely already priced in" : tr < 0.4 ? "source trust below 0.4 cannot trigger alone" : sc < threshold ? `score ${sc.toFixed(2)} below threshold ${threshold}` : null;
      if (q) await rejectRow(r, n, tr, sc, q); else survivors.push(row);
    }));
    survivors.sort((a, b) => b.sc - a.sc);
    const top = survivors.slice(0, 8);
    await Promise.all(survivors.slice(8).map((x) => rejectRow(x.r, x.n, x.tr, x.sc, "ranked below the best 8 candidates this cycle")));
    // Account state is read once per cycle and updated locally as orders are placed.
    let st: { acct: any; held: Set<string>; pending: number; sectors: string[]; openCount: number; total: number } | null = null;
    const loadState = async () => {
      const [acct, pos, oo, cnt, open] = await Promise.all([
        alp.account(), alp.positions(), alp.openOrders(),
        db().from("trades").select("id", { count: "exact", head: true }).neq("status", "cancelled"),
        db().from("trades").select("sector,ticker").in("status", ["pending_buy", "open", "closing"]),
      ]);
      const o = (open.data ?? []) as any[];
      return { acct, held: new Set<string>([...pos.map((p) => p.symbol), ...oo.map((x: any) => x.symbol), ...o.map((x) => x.ticker)]),
        pending: oo.filter((x: any) => x.side === "buy").reduce((s: number, x: any) => s + Number(x.qty ?? 0) * Number(x.limit_price ?? 0), 0),
        sectors: o.map((x) => x.sector).filter(Boolean) as string[], openCount: o.length, total: cnt.count ?? 0 };
    };
    for (const { r, n, tr, sc } of top) {
      const base: any = { news_id: n.id, run_id: run, ticker: r.ticker, direction: r.direction, event_type: r.event_type, materiality: r.materiality, confidence: r.confidence, already_priced_risk: r.already_priced_risk, trust: tr, score: sc, reason: r.reason };
      const reject = async (why: string) => { await db().from("decisions").insert({ ...base, action: "reject", reject_reason: why }); };
      if (!r.ticker) { await reject("no single stock identified"); continue; }
      const ticker = String(r.ticker).toUpperCase();
      const ast = await alp.asset(ticker);
      const price = ast ? await alp.latestPrice(ticker) : null;
      if (!ast || !price) { await reject("asset not found or no price on Alpaca"); continue; }
      st ??= await loadState();
      const acct = st.acct;
      const ctx = {
        newsId: n.id, newsUrl: n.url, ticker, sector: r.sector ?? null, direction: r.direction, score: sc, trust: tr, priceRisk: r.already_priced_risk,
        price, priceAtNews: await alp.priceAt(ticker, n.published_at), newsAgeH: (Date.now() - Date.parse(n.published_at)) / 3600e3,
        equity: Number(acct.equity), cash: Number(acct.cash), lastEquity: Number(acct.last_equity), pendingBuyNotional: st.pending,
        heldTickers: [...st.held], openSectors: st.sectors, openCount: st.openCount, totalTrades: st.total,
        tradable: ast.tradable, usEquity: ast.usEquity, modelOk,
      };
      const why = checkBuy(ctx, { ...cfg, threshold });
      if (why) { await reject(why); continue; }
      const qty = sizeBuy(ctx, cfg), limit = Math.round(price * 1.002 * 100) / 100;
      st.pending += qty * limit; st.held.add(ticker); st.openCount++; st.total++; if (r.sector) st.sectors.push(r.sector);   // later candidates see this order
      const coid = clientOrderId("buy", `${n.id}:${ticker}`, today);
      if (opts.dry) { wouldBuy.push({ ticker, qty, limit, score: +sc.toFixed(3), news: n.url, reason: r.reason }); await db().from("decisions").insert({ ...base, action: "dry_run_buy" }); continue; }
      const { data: dec } = await db().from("decisions").insert({ ...base, action: "buy" }).select("id").single();
      const spy = await alp.latestPrice("SPY");
      const ins = await db().from("trades").insert({ news_id: n.id, decision_id: dec!.id, ticker, sector: r.sector, source: n.source, headline: n.headline, url: n.url, published_at: n.published_at, reason: r.reason, confidence: r.confidence, trust: tr, entry_session: today, qty, entry_price: price, spy_entry: spy, buy_order_id: coid }).select("id").single();
      if (ins.error) { log.push(`skip ${ticker}: duplicate or db error (${ins.error.message})`); continue; }   // rerun cannot double buy
      try { await alp.placeOrder({ symbol: ticker, qty, side: "buy", type: "limit", limit_price: limit, client_order_id: coid }); placed++; }
      catch (e: any) { await db().from("trades").update({ status: "cancelled", exit_reason: "order failed: " + e.message.slice(0, 120) }).eq("id", ins.data!.id); log.push(`order failed ${ticker}: ${e.message}`); }
    }
    if (!opts.dry) await snapshot();
    const cost = costOf(tin, tout);
    await finishRun(run, { ok: true, summary: `${todo.length} classified, ${placed} orders${opts.dry ? ", dry-run would buy " + wouldBuy.length : ""}`, tokens_in: tin, tokens_out: tout, cost_usd: cost, details: { log, wouldBuy } });
    return { classified: todo.length, placed, wouldBuy, log };
  } catch (e: any) { await finishRun(run, { ok: false, error: String(e.message), tokens_in: tin, tokens_out: tout, cost_usd: costOf(tin, tout) }); throw e; }
}

/** Exits never depend on the model. */
export async function runExits(opts: { force?: boolean } = {}) {
  const run = await startRun("exits");
  try {
    const clk = await alp.clock(); const n = await reconcile();
    if (!clk.is_open && !opts.force) { await finishRun(run, { ok: true, summary: `market closed, reconciled ${n}` }); return { skipped: "market closed" }; }
    const cfg = await loadConfig(); const today = clk.timestamp.slice(0, 10); const sessions = await sessionsAround(today);
    const { data: open } = await db().from("trades").select("*").eq("status", "open");
    const acct = await alp.account(); const sold: string[] = [];
    for (const t of open ?? []) {
      const price = await alp.latestPrice(t.ticker); if (!price) continue;
      const why = exitDecision({ entry: t.entry_session, today, entryPrice: Number(t.entry_price), price, sessions, nowUtcHM: nowHM() }, cfg);
      const trim = why ? 0 : trimQty(price * Number(t.qty), price, Number(acct.equity), cfg);
      if (!why && !trim) continue;
      const qty = why ? Number(t.qty) : trim;
      const coid = clientOrderId("sell", `${t.id}:${qty}`, today + (why ? "" : "trim"));
      try {
        await alp.placeOrder({ symbol: t.ticker, qty, side: "sell", type: "market", client_order_id: coid });
        await db().from("trades").update({ status: "closing", sell_order_id: coid, exit_reason: why ?? "trim_over_9.8pct" }).eq("id", t.id);
        sold.push(`${t.ticker} ${why ?? "trim"}`);
      } catch (e: any) { sold.push(`${t.ticker} sell FAILED ${e.message.slice(0, 80)}`); }
    }
    await snapshot(); await finishRun(run, { ok: true, summary: `reconciled ${n}, exits: ${sold.join(", ") || "none"}` });
    return { sold };
  } catch (e: any) { await finishRun(run, { ok: false, error: String(e.message) }); throw e; }
}
