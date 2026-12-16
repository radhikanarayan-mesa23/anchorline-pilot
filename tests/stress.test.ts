import { describe, it, expect } from "vitest";
import { checkBuy, sizeBuy, exitDecision, trimQty, clientOrderId, type Config, type BuyCtx } from "@/lib/risk";
import { authorise } from "@/lib/inbox";

// Seeded fuzzing: thousands of random situations, asserting the hard rules can never be broken.
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cfg: Config = { max_position_pct: 8, cap_pct: 10, trim_pct: 9.8, cash_floor_pct: 10, max_hold_days: 3, max_trades: 20, max_open: 11, max_per_sector: 3,
  stop_loss_pct: 4, daily_loss_stop_pct: 3, threshold: 0.35, min_price: 5, news_max_age_h: 18, moved_skip_pct: 6, banned_tickers: [], banned_sectors: [], paused: false, report_to: [], final_date: "2026-12-18" };

function ctx(r: () => number): BuyCtx {
  const equity = 20000 + r() * 400000;
  return { newsId: r() < 0.1 ? null : Math.floor(r() * 1e6), newsUrl: r() < 0.1 ? null : "https://x", ticker: ["AAPL", "CRTO", "ZZZ"][Math.floor(r() * 3)],
    sector: ["Tech", "Energy", "Health"][Math.floor(r() * 3)], direction: r() < 0.3 ? "negative" : "positive", score: r(), trust: r(), priceRisk: r() * 0.2,
    price: r() < 0.1 ? r() * 5 : 1 + r() * 800, priceAtNews: r() < 0.5 ? null : 1 + r() * 800, newsAgeH: r() * 40, equity, cash: r() * equity * 1.2,
    lastEquity: equity * (0.9 + r() * 0.2), pendingBuyNotional: r() < 0.5 ? 0 : r() * equity * 0.3, heldTickers: r() < 0.2 ? ["AAPL"] : [],
    openSectors: Array.from({ length: Math.floor(r() * 5) }, () => ["Tech", "Energy", "Health"][Math.floor(r() * 3)]), openCount: Math.floor(r() * 14),
    totalTrades: Math.floor(r() * 25), tradable: r() > 0.1, usEquity: r() > 0.1, modelOk: r() > 0.1 };
}

describe("stress: sizing and buy gates (30,000 random situations)", () => {
  const r = rng(42);
  for (let i = 0; i < 30000; i++) {
    const c = ctx(r);
    const q = sizeBuy(c, cfg);
    const notional = q * c.price;
    if (!(Number.isFinite(q) && q >= 0 && Number.isInteger(q))) throw new Error("bad qty " + q + " " + JSON.stringify(c));
    if (notional > c.equity * 0.1 + 1e-6) throw new Error("R3 cap broken " + notional + " of " + c.equity);
    if (c.cash - c.pendingBuyNotional - notional < c.equity * 0.1 - c.price - 1e-6 && q > 0) throw new Error("R4 cash floor broken " + JSON.stringify(c));
    const verdict = checkBuy(c, cfg);
    if (verdict === null) {
      if (c.newsId == null || !c.newsUrl) throw new Error("R1 broken");
      if (q <= 0 || c.price < cfg.min_price || c.totalTrades >= cfg.max_trades || c.openCount >= cfg.max_open) throw new Error("buy allowed past a gate " + JSON.stringify(c));
      if (c.heldTickers.includes(c.ticker) || !c.tradable || !c.usEquity || !c.modelOk || c.direction !== "positive") throw new Error("buy allowed past a gate " + JSON.stringify(c));
    }
  }
  it("30,000 random contexts never break R1, R3, R4 or the entry gates", () => expect(true).toBe(true));
  it("paused or banned always blocks", () => {
    const c = { ...ctx(rng(1)), newsId: 1, newsUrl: "u", direction: "positive", score: 0.9, trust: 0.9, price: 50, cash: 100000, equity: 100000, lastEquity: 100000, pendingBuyNotional: 0, heldTickers: [], openCount: 0, totalTrades: 0, tradable: true, usEquity: true, modelOk: true, newsAgeH: 1, priceAtNews: null };
    expect(checkBuy(c, cfg)).toBeNull();
    expect(checkBuy(c, { ...cfg, paused: true })).not.toBeNull();
    expect(checkBuy(c, { ...cfg, banned_tickers: [c.ticker] })).not.toBeNull();
  });
});

describe("stress: exits and trims", () => {
  const r = rng(7);
  it("a 4% drop always exits, whatever the day", () => {
    for (let i = 0; i < 5000; i++) {
      const entryPrice = 5 + r() * 500;
      const price = entryPrice * (0.5 + r() * 0.4599);
      const sessions = ["2026-12-16", "2026-12-17", "2026-12-18"];
      const today = sessions[Math.floor(r() * 3)];
      expect(exitDecision({ entry: "2026-12-16", today, entryPrice, price, sessions, nowUtcHM: 14 * 60 + Math.floor(r() * 400) }, cfg)).not.toBeNull();
    }
  });
  it("trim never sells more than the position and only above 9.8%", () => {
    for (let i = 0; i < 5000; i++) {
      const equity = 50000 + r() * 200000, price = 5 + r() * 400, pos = r() * equity * 0.2;
      const q = trimQty(pos, price, equity, cfg);
      expect(q).toBeGreaterThanOrEqual(0);
      expect(q * price).toBeLessThanOrEqual(pos + price);
      if (pos <= equity * 0.098) expect(q).toBe(0);
    }
  });
  it("order ids are deterministic and unique per side, key and session", () => {
    expect(clientOrderId("buy", "k1", "2026-12-16")).toBe(clientOrderId("buy", "k1", "2026-12-16"));
    const ids = new Set<string>();
    for (const s of ["buy", "sell"] as const) for (const k of ["a", "b", "c"]) for (const d of ["2026-12-16", "2026-12-17"]) ids.add(clientOrderId(s, k, d));
    expect(ids.size).toBe(12);
  });
});

describe("stress: sender authorisation (R6)", () => {
  const OK = "squad_1@pg27.mesaschool.co";
  const pass = "mx.google.com; dkim=pass header.i=@pg27.mesaschool.co; spf=pass smtp.mailfrom=pg27.mesaschool.co";
  it("accepts only the exact address with SPF and DKIM pass", () => {
    expect(authorise(OK, pass, OK).ok).toBe(true);
    expect(authorise("SQUAD_1@PG27.MESASCHOOL.CO", pass, OK).ok).toBe(true);
  });
  it("rejects look-alikes, aliases, display-name tricks and missing or failed checks", () => {
    const bad = ["squad_1+x@pg27.mesaschool.co", "squad_1@pg27.mesaschool.co.evil.com", "squad-1@pg27.mesaschool.co", "squad_1@pg27.mesaschool.com", "xsquad_1@pg27.mesaschool.co",
      "squad_1@pg27.mesaschool.co@evil.com", "radhikanarayan9661@gmail.com", "", "<squad_1@pg27.mesaschool.co>", "squad_1 @pg27.mesaschool.co"];
    for (const f of bad) expect(authorise(f, pass, OK).ok).toBe(false);
    expect(authorise(OK, "spf=fail; dkim=pass", OK).ok).toBe(false);
    expect(authorise(OK, "spf=pass; dkim=fail", OK).ok).toBe(false);
    expect(authorise(OK, "spf=none; dkim=pass", OK).ok).toBe(false);
    expect(authorise(OK, "", OK).ok).toBe(false);
    expect(authorise(undefined, pass, OK).ok).toBe(false);
  });
});
