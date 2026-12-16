import { load, START } from "@/lib/stats";
import { Shell, Kpi, Empty, Err, EquityChart, usd, pct, cls } from "../ui";
export const dynamic = "force-dynamic";
const SHARE = 1 / 14;
export default async function F() {
  const d = await load();
  if (!d.ok) return <Shell path="/family" title="Family view" sub=""><Err error={d.error} /></Shell>;
  const mine = d.equity != null ? d.equity * SHARE : null;
  return (<Shell path="/family" title="One representative family" sub="A read-only view of one family's share of the pilot portfolio.">
    <div className="note">Assumption: the brief gives no family weights, so this view shows an equal share of 1/14 of the portfolio. Real shares would replace this number.</div>
    <div className="kpis"><Kpi label="Your share's value" value={usd(mine)} small={"Started at " + usd(START * SHARE)} /><Kpi label="Return since start" value={pct(d.ret)} c={cls(d.ret)} /><Kpi label="Against the S&P 500 (SPY)" value={d.ret != null && d.spyRet != null ? pct(d.ret - d.spyRet) : "–"} c={d.spyRet != null && d.ret != null ? cls(d.ret - d.spyRet) : ""} small="Since the first snapshot" /></div>
    <div className="panel"><h2>Your share over time</h2><EquityChart d={d} scale={SHARE} /></div>
    <div className="panel"><h2>Completed trades</h2>{d.closed.length ? <table><thead><tr><th>Stock</th><th className="r">Return</th><th className="r">Your share's gain</th></tr></thead><tbody>{d.closed.map((t: any) => <tr key={t.id}><td>{t.ticker}</td><td className={"r " + cls(t.ret)}>{pct(Number(t.ret))}</td><td className={"r " + cls(t.pnl)}>{usd(Number(t.pnl) * SHARE, 2)}</td></tr>)}</tbody></table> : <Empty why="No trade has been completed yet. Each position is bought on a news event and sold within three trading days." />}</div>
    <p className="mute">Paper trading with pretend money. Not investment advice.</p></Shell>);
}
