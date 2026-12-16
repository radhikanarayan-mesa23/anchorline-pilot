import React from "react";
import type { Data } from "@/lib/stats";
export const usd = (n: number | null | undefined, d = 0) => (n == null || isNaN(n) ? "–" : (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
export const pct = (n: number | null | undefined, d = 2) => (n == null || isNaN(n) ? "–" : (n >= 0 ? "+" : "") + (n * 100).toFixed(d) + "%");
export const cls = (n: number | null | undefined) => (n == null ? "" : n >= 0 ? "pos" : "neg");
export const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) + " IST" : "–");

export function Shell({ path, title, sub, children }: { path: string; title: string; sub: string; children: React.ReactNode }) {
  const L = [["/karthik", "Karthik"], ["/family", "Family"], ["/anand", "Anand"]];
  return (<div className="shell"><div className="top">
    <a className="brand" href="/"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden><rect width="26" height="26" rx="6" fill="#0b6e6e" /><path d="M13 5v13M8 9h10M6 14c0 4 3 6 7 6s7-2 7-6" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>Anchorline Pilot</a>
    <nav aria-label="Dashboards">{L.map(([h, t]) => <a key={h} href={h} aria-current={h === path ? "page" : undefined}>{t}</a>)}</nav></div>
    <h1>{title}</h1><p className="sub">{sub}</p>{children}</div>);
}
export const Empty = ({ why }: { why: string }) => <div className="empty">{why}</div>;
export const Err = ({ error }: { error: string }) => <div className="note">Data is unavailable right now: {error}. Nothing is being shown instead of made-up numbers.</div>;
export const Kpi = ({ label, value, small, c }: { label: string; value: string; small?: string; c?: string }) => <div className="kpi"><span>{label}</span><b className={c}>{value}</b>{small && <small>{small}</small>}</div>;

/** Equity vs SPY (rebased to the same start). One hue on the portfolio line; SPY is neutral grey. */
export function EquityChart({ d, scale = 1 }: { d: Data; scale?: number }) {
  const s = d.snaps as any[];
  if (s.length < 2) return <Empty why="The line appears after the second equity snapshot. Snapshots are taken after each trade cycle once the system is running." />;
  const W = 760, H = 220, P = 68, R = W - 84, eq = s.map((x) => Number(x.equity) * scale), base = eq[0];
  const spy = s.map((x) => (s[0].spy && x.spy ? (Number(x.spy) / Number(s[0].spy)) * base : null));
  const all = [...eq, ...spy.filter((v): v is number => v != null)], lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || base * 0.01) * 0.15;
  const t0 = Date.parse(s[0].at), t1 = Date.parse(s.at(-1).at) || t0 + 1;
  const X = (i: number) => P + ((Date.parse(s[i].at) - t0) / (t1 - t0 || 1)) * (R - P), Y = (v: number) => H - 24 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (H - 40);
  const path = (a: (number | null)[]) => a.map((v, i) => (v == null ? "" : `${i && a[i - 1] != null ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).join("");
  const ticks = [lo, (lo + hi) / 2, hi];
  return (<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Portfolio value compared with SPY">
    {ticks.map((v, i) => <g key={i}><line x1={P} x2={R} y1={Y(v)} y2={Y(v)} stroke="#e6eaed" /><text x={P - 6} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="#5a6772">{usd(v)}</text></g>)}
    <path d={path(spy)} fill="none" stroke="#9aa6b0" strokeWidth="1.5" /><path d={path(eq)} fill="none" stroke="#0b6e6e" strokeWidth="2.5" />
    {(() => { const ye = Y(eq.at(-1)!), ys = spy.at(-1) != null ? Y(spy.at(-1)!) : null; const sy = ys == null ? 0 : Math.abs(ys - ye) < 16 ? (ys <= ye ? ys - 8 : ys + 8) : ys;
      return <><text x={R + 8} y={(ys != null && Math.abs(ys - ye) < 16 && ys <= ye ? ye + 8 : ye) + 4} fontSize="12" fontWeight="600" fill="#0b6e6e">Portfolio</text>
      {ys != null && <text x={R + 8} y={sy + 4} fontSize="12" fill="#5a6772">SPY</text>}</>; })()}</svg>);
}
/** Hold clock: the 3-session window every position must be sold inside (rule R2). */
export function HoldClock({ entry, max = 3 }: { entry: string; max?: number }) {
  const days = Math.max(1, Math.min(max, Math.round((Date.now() - Date.parse(entry)) / 864e5) + 1));
  return <span className="clock" title={`Session ${days} of ${max}`}>{Array.from({ length: max }, (_, i) => <i key={i} className={i + 1 === days ? "on" : i + 1 < days ? "past" : ""} />)}</span>;
}
