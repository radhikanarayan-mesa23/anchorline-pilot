import { CardDeal, type DealCard } from "@/components/ui/card-deal";
import { load } from "@/lib/stats";
import { usd, pct } from "./ui";

export const dynamic = "force-dynamic";

/** One card face. Coloured through the --deal-* variables, so the copy filled with the light gets white type on teal. */
function Face({ title, value, line }: { title: string; value: string; line: string }) {
  return (
    <div className="h-full w-full bg-[var(--deal-bg,#fff)] text-[var(--deal-ink,#0a1a1d)] [container-type:size]">
      <div className="flex h-full flex-col justify-between p-[6cqw]">
        <span className="text-[5.5cqw] leading-none font-medium tracking-[-0.02em]">{title}</span>
        <div>
          <div className="text-[15cqw] leading-none font-medium tracking-[-0.04em] tabular-nums">{value}</div>
          <p className="mt-[3cqw] max-w-[80%] text-[3.8cqw] leading-[1.3] text-[var(--deal-mute,#46565c)]">{line}</p>
        </div>
      </div>
    </div>
  );
}

export default async function Home() {
  const d = await load();
  const live = d.ok;
  // Real numbers only. Without data, a card says what is missing instead of showing a made-up figure.
  const cards: DealCard[] = [
    {
      label: live && d.equity != null ? `Portfolio ${usd(d.equity)}, ${pct(d.ret)} since the start` : "Portfolio value: no snapshot recorded yet",
      content: <Face title="Portfolio" value={live && d.equity != null ? usd(d.equity) : "–"} line={live && d.ret != null ? `${pct(d.ret)} since the start, from $100,000 of paper money.` : "No snapshot yet. The first is taken after the first trade cycle."} />,
    },
    {
      label: live ? `${d.closed.length} of 20 target trades completed` : "Completed trades: data unavailable",
      content: <Face title="Completed" value={live ? `${d.closed.length} of 20` : "–"} line="trades closed. The target never overrides a rule: no good reason, no trade." />,
    },
    {
      label: live ? `${d.open.length} open positions` : "Open positions: data unavailable",
      content: <Face title="Open now" value={live ? String(d.open.length) : "–"} line="positions, each bought on a specific news event and sold within 3 trading sessions." />,
    },
    {
      label: "Hard limit: no stock above 10 percent of the portfolio",
      content: <Face title="Hard limits" value="10%" line="most any one stock can be. Buys are 8%, cash never drops below 10%, set in code, not by the model." />,
    },
  ];

  return (
    <main className="bg-white text-[#0a1a1d]">
      <CardDeal cards={cards} tint="#0b6e6e" tintInk="#ffffff" shade="#04161a" curl={100}>
        <div className="absolute inset-0 bg-[#04161a]" />
        <div className="absolute inset-x-[-20%] bottom-0 h-[110svh]" style={{ opacity: "calc(0.08 + var(--form) * 0.92)", translate: "0 calc((1 - var(--form)) * 18svh)" }}>
          <div className="absolute inset-0 bg-[radial-gradient(55%_62%_at_50%_100%,#d9f2f0_0%,#6fc9c4_16%,#1f9a95_32%,#0b6e6e_46%,#0a4a4d_64%,#07262b_82%,transparent_96%)]" />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[24svh] bg-[linear-gradient(180deg,rgba(255,255,255,0)_0%,rgba(255,255,255,0.1)_25%,rgba(255,255,255,0.4)_55%,rgba(255,255,255,0.85)_82%,#fff_100%)]" style={{ opacity: "clamp(0, (var(--form) - 0.6) * 2.5, 1)" }} />
        <header className="absolute inset-x-0 top-0 z-10 flex items-center gap-4 px-5 py-4 text-white sm:px-8">
          <a href="/" className="text-[15px] font-semibold tracking-tight text-white no-underline">Anchorline Pilot</a>
          <nav aria-label="Dashboards" className="ml-auto flex gap-1 text-[14px]">
            {[["/karthik", "Karthik"], ["/family", "Family"], ["/anand", "Anand"]].map(([h, t]) => (
              <a key={h} href={h} className="rounded-md px-3 py-1.5 text-white/85 no-underline hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white">{t}</a>
            ))}
          </nav>
        </header>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-5 pb-[6svh] text-center text-white">
          <div style={{ opacity: "clamp(0, 1 - (var(--p) - 0.01) * 11, 1)", translate: "0 calc(clamp(0, var(--p) - 0.01, 0.1) * -60svh)", filter: "blur(calc(clamp(0, var(--p) - 0.01, 0.1) * 60px))" }}>
            <h1 className="text-[clamp(2.4rem,6vw,4.5rem)] leading-[1.02] font-medium tracking-[-0.035em] text-balance">
              <span className="block">News in. Trades out.</span>
              <span className="block text-white/60">Each with a reason.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-[34ch] text-[clamp(1rem,1.6vw,1.2rem)] leading-snug text-white/80">
              A paper-trading pilot on $100,000 of pretend money. Scroll to see where it stands.
            </p>
          </div>
        </div>
      </CardDeal>

      <section className="mx-auto max-w-[1100px] px-5 py-[clamp(4rem,10vw,7rem)] sm:px-8">
        <h2 className="max-w-[18ch] text-[clamp(1.8rem,3.6vw,2.75rem)] leading-[1.08] font-medium tracking-[-0.025em] text-balance">Three views of the same pilot.</h2>
        {!live && <p className="mt-4 text-[15px] text-[#46565c]">Live numbers are unavailable right now, so the cards above show dashes, not guesses.</p>}
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            ["/karthik", "Karthik", "Every trade with its reason and news link, source trust, rule changes, ignored emails, run log and daily cost."],
            ["/family", "Family", "One representative family: an equal 1/14 share of the portfolio. The share is an assumption, labelled on the page."],
            ["/anand", "Anand", "Portfolio value, total return, against the S&P 500, win rate, in three lines."],
          ].map(([h, t, s]) => (
            <a key={h} href={h} className="block rounded-xl bg-[#eef3f3] p-6 text-[#0a1a1d] no-underline transition-colors hover:bg-[#dfeaea] focus-visible:outline-2 focus-visible:outline-[#0b6e6e]">
              <span className="block text-[22px] font-medium tracking-tight">{t}</span>
              <span className="mt-2 block text-[15px] leading-[1.5] text-[#2c3e43]">{s}</span>
            </a>
          ))}
        </div>
        <p className="mt-12 max-w-[60ch] text-[14px] leading-[1.6] text-[#46565c]">
          Paper trading with pretend money, 14 to 18 Dec 2026. Not investment advice. The system did not run on 14 and 15 Dec; nothing has been backfilled. Public and read only.
        </p>
      </section>
    </main>
  );
}
