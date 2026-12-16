import { load } from "@/lib/stats";
import { Shell, Kpi, Empty, Err, EquityChart, HoldClock, usd, pct, cls, when } from "../ui";
export const dynamic = "force-dynamic";
export default async function K() {
  const d = await load();
  if (!d.ok) return <Shell path="/karthik" title="Karthik" sub="Full picture"><Err error={d.error} /></Shell>;
  const today = new Date().toISOString().slice(0, 10), cost = d.costByDay[today] ?? 0;
  const days = Object.entries(d.costByDay).sort().reverse();
  return (<Shell path="/karthik" title="Pilot overview" sub="Every number comes from the Alpaca paper account or the system's own records. Nothing here is mock data.">
    <div className="kpis"><Kpi label="Portfolio value" value={usd(d.equity)} small={d.ret != null ? pct(d.ret) + " since start" : "No snapshot yet"} c={cls(d.ret)} />
      <Kpi label="Cash" value={usd(d.cash)} small={d.equity && d.cash != null ? ((d.cash / d.equity) * 100).toFixed(1) + "% of portfolio (floor 10%)" : undefined} />
      <Kpi label="Completed trades" value={`${d.closed.length} of 20`} small="Target, never a reason to override a rule" />
      <Kpi label="Open positions" value={String(d.open.length)} /><Kpi label="Model cost today" value={"$" + cost.toFixed(4)} small="Estimate from token counts" /></div>
    <div className="panel"><h2>Portfolio against SPY</h2><EquityChart d={d} /></div>
    <div className="panel"><h2>Open positions</h2>{d.open.length ? <table><thead><tr><th>Ticker</th><th>Status</th><th className="r">Qty</th><th className="r">Entry</th><th>Hold window</th><th>Why</th></tr></thead><tbody>
      {d.open.map((t: any) => <tr key={t.id}><td><b>{t.ticker}</b></td><td>{t.status}</td><td className="r">{t.qty ?? "–"}</td><td className="r">{usd(Number(t.entry_price), 2)}</td><td><HoldClock entry={t.entry_session} /></td><td className="why">{t.reason}</td></tr>)}</tbody></table> : <Empty why="No open positions. The system only buys when news passes every rule." />}</div>
    <div className="panel"><h2>Every trade</h2>{d.trades.length ? <table><thead><tr><th>Opened</th><th>Ticker</th><th>Status</th><th className="r">P&amp;L</th><th className="r">Return</th><th className="r">vs SPY</th><th>Reason and news</th></tr></thead><tbody>
      {d.trades.map((t: any) => <tr key={t.id}><td>{when(t.opened_at)}</td><td><b>{t.ticker}</b></td><td>{t.status}{t.exit_reason ? <div className="mute">{t.exit_reason}</div> : null}</td>
        <td className={"r " + cls(t.pnl)}>{t.pnl != null ? usd(Number(t.pnl)) : "–"}</td><td className={"r " + cls(t.ret)}>{t.ret != null ? pct(Number(t.ret)) : "–"}</td><td className={"r " + cls(t.excess_ret)}>{t.excess_ret != null ? pct(Number(t.excess_ret)) : "–"}</td>
        <td className="why">{t.reason}<div className="mute"><a href={t.url} rel="noopener noreferrer">{t.headline}</a> · {t.source} · published {when(t.published_at)} · trust {Number(t.trust).toFixed(2)} · confidence {Number(t.confidence).toFixed(2)}</div></td></tr>)}</tbody></table> : <Empty why="No trades yet. The first trading session in the pilot is 16 Dec; nothing ran on 14 and 15 Dec and nothing is backfilled." />}</div>
    <div className="cols"><div className="panel"><h2>Source trust</h2><table><thead><tr><th>Source</th><th className="r">Start</th><th className="r">Now</th><th className="r">Closed trades</th><th className="r">Beat SPY</th></tr></thead><tbody>
      {d.sources.map((s: any) => <tr key={s.name}><td>{s.name}</td><td className="r">{Number(s.base_trust).toFixed(2)}</td><td className="r"><b>{Number(s.trust).toFixed(2)}</b></td><td className="r">{s.trades}</td><td className="r">{s.trades ? s.wins : "–"}</td></tr>)}</tbody></table>
      <p className="mute">A few trades cannot prove a source good or bad. Read trust next to the sample size.</p></div>
      <div className="panel"><h2>Model cost per day</h2>{days.length ? <table><tbody>{days.map(([k, v]) => <tr key={k}><td>{k}</td><td className="r">${v.toFixed(4)}</td></tr>)}</tbody></table> : <Empty why="No runs recorded yet." />}</div></div>
    <div className="panel"><h2>Rule changes</h2>{d.changes.length ? <table><thead><tr><th>When</th><th>Setting</th><th>Old</th><th>New</th><th>By</th></tr></thead><tbody>{d.changes.map((c: any) => <tr key={c.id}><td>{when(c.at)}</td><td>{c.key}</td><td>{JSON.stringify(c.old_value)}</td><td>{JSON.stringify(c.new_value)}</td><td>{c.changed_by}</td></tr>)}</tbody></table> : <Empty why="No changes yet. Only a verified email from the authorised address can change a setting." />}</div>
    <div className="panel"><h2>Ignored emails</h2>{d.emails.length ? <><p className="mute">Sender and subject are not shown on this public page. Only when the email arrived and why it was ignored.</p><table><thead><tr><th>When</th><th>Why ignored</th></tr></thead><tbody>{d.emails.map((e: any) => <tr key={e.id}><td>{when(e.received_at)}</td><td>{String(e.verdict).replace(/^ignored: sender .* is not the authorised address$/, "ignored: sender is not the authorised address")}</td></tr>)}</tbody></table></> : <Empty why="No ignored emails." />}</div>
    <div className="panel"><h2>Run log</h2>{d.runs.length ? <table><thead><tr><th>Started</th><th>Job</th><th>Result</th><th className="r">Cost</th></tr></thead><tbody>{d.runs.slice(0, 40).map((r: any) => <tr key={r.id}><td>{when(r.started_at)}</td><td>{r.kind}</td><td className={r.ok === false ? "neg" : ""}>{r.ok === false ? "failed: " + r.error : r.summary ?? "running"}</td><td className="r">${Number(r.cost_usd ?? 0).toFixed(4)}</td></tr>)}</tbody></table> : <Empty why="No runs yet." />}</div>
  </Shell>);
}
