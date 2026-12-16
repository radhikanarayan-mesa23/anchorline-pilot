import { load } from "@/lib/stats";
import { Shell, Kpi, Err, EquityChart, usd, pct, cls } from "../ui";
export const dynamic = "force-dynamic";
export default async function A() {
  const d = await load();
  if (!d.ok) return <Shell path="/anand" title="Summary" sub=""><Err error={d.error} /></Shell>;
  const rel = d.ret != null && d.spyRet != null ? d.ret - d.spyRet : null;
  const lines = [
    d.equity == null ? "The system has not recorded a portfolio value yet." : `The portfolio is worth ${usd(d.equity)}, ${pct(d.ret)} since the start.`,
    rel == null ? "There is not yet enough history to compare with the S&P 500." : `It is ${rel >= 0 ? "ahead of" : "behind"} the S&P 500 by ${(Math.abs(rel) * 100).toFixed(2)} points over the same period.`,
    `${d.closed.length} of the 20 target trades are complete; ${d.open.length} position${d.open.length === 1 ? " is" : "s are"} open. The system trades only when a specific news event passes its rules, so quiet days are expected.`,
  ];
  return (<Shell path="/anand" title="Portfolio summary" sub="How the pilot is doing overall.">
    <div className="kpis"><Kpi label="Portfolio value" value={usd(d.equity)} /><Kpi label="Total return" value={pct(d.ret)} c={cls(d.ret)} /><Kpi label="Against S&P 500" value={pct(rel)} c={cls(rel)} />
      <Kpi label="Win rate" value={d.winRate != null ? (d.winRate * 100).toFixed(0) + "%" : "–"} small={d.closed.length ? `${d.wins} of ${d.closed.length} completed trades made money` : "No completed trades yet"} /></div>
    <div className="panel"><h2>In three lines</h2>{lines.map((l, i) => <p key={i} style={{ margin: "4px 0" }}>{l}</p>)}</div>
    <div className="panel"><h2>Portfolio against SPY</h2><EquityChart d={d} /></div></Shell>);
}
