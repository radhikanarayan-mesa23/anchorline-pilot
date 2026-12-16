import { db } from "./db";
export const START = 100000;
export async function load() {
  try {
    const q = (t: string, f?: (x: any) => any) => { const x = db().from(t).select("*"); return (f ? f(x) : x).then((r: any) => { if (r.error) throw r.error; return r.data ?? []; }); };
    const [trades, snaps, sources, changes, emails, runs, config] = await Promise.all([
      q("trades", (x) => x.order("opened_at", { ascending: false })), q("equity_snapshots", (x) => x.order("at")), q("sources", (x) => x.order("name")),
      q("config_history", (x) => x.order("at", { ascending: false }).limit(30)), q("emails", (x) => x.eq("authorised", false).order("received_at", { ascending: false }).limit(30)),
      q("runs", (x) => x.order("started_at", { ascending: false }).limit(300)), q("config"),
    ]);
    const last = snaps.at(-1), first = snaps[0];
    const equity = last ? Number(last.equity) : null;
    const spyRet = first?.spy && last?.spy ? Number(last.spy) / Number(first.spy) - 1 : null;
    const real = trades.filter((t: any) => t.status !== "cancelled");
    const closed = real.filter((t: any) => t.status === "closed");
    const wins = closed.filter((t: any) => Number(t.pnl) > 0).length;
    const costByDay: Record<string, number> = {};
    for (const r of runs) { const d = String(r.started_at).slice(0, 10); costByDay[d] = (costByDay[d] ?? 0) + Number(r.cost_usd ?? 0); }
    return { ok: true as const, trades: real, closed, open: real.filter((t: any) => ["open", "pending_buy", "closing"].includes(t.status)), snaps, sources, changes, emails, runs, config,
      equity, cash: last ? Number(last.cash) : null, ret: equity != null ? equity / START - 1 : null, spyRet, winRate: closed.length ? wins / closed.length : null, wins, costByDay };
  } catch (e: any) { return { ok: false as const, error: String(e.message ?? e) }; }
}
export type Data = Extract<Awaited<ReturnType<typeof load>>, { ok: true }>;
