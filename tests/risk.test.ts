import { describe, it, expect } from "vitest";
import { checkBuy, sizeBuy, forcedExitSession, exitDecision, trimQty, clientOrderId, updateTrust, type Config, type BuyCtx } from "@/lib/risk";

const cfg: Config = { max_position_pct: 8, cap_pct: 10, trim_pct: 9.8, cash_floor_pct: 10, max_hold_days: 3, max_trades: 20, max_open: 11, max_per_sector: 3,
  stop_loss_pct: 4, daily_loss_stop_pct: 3, threshold: 0.35, min_price: 5, news_max_age_h: 18, moved_skip_pct: 6, banned_tickers: [], banned_sectors: [], paused: false, report_to: [], final_date: "2026-12-18" };
const base: BuyCtx = { newsId: 1, newsUrl: "http://x", ticker: "AAPL", sector: "Tech", direction: "positive", score: 0.5, trust: 0.9, priceRisk: 0.1, price: 100, priceAtNews: 100, newsAgeH: 1,
  equity: 100000, cash: 100000, lastEquity: 100000, pendingBuyNotional: 0, heldTickers: [], openSectors: [], openCount: 0, totalTrades: 0, tradable: true, usEquity: true, modelOk: true };

describe("risk", () => {
  it("allows a clean buy and sizes at 8%", () => { expect(checkBuy(base, cfg)).toBeNull(); expect(sizeBuy(base, cfg)).toBe(80); });
  it("R1 needs news id and url", () => { expect(checkBuy({ ...base, newsUrl: null }, cfg)).toMatch(/R1/); expect(checkBuy({ ...base, newsId: null }, cfg)).toMatch(/R1/); });
  it("margin buying power is ignored: only cash counts", () => {
    const c = { ...base, cash: 12000 }; // 10k floor -> only 2k room, buying power irrelevant
    expect(sizeBuy(c, cfg)).toBe(20);
  });
  it("pending buy orders reduce available cash", () => {
    const c = { ...base, cash: 20000, pendingBuyNotional: 10000 };
    expect(sizeBuy(c, cfg)).toBe(0);
    expect(checkBuy(c, cfg)).toMatch(/no room/);
  });
  it("never exceeds the 10% cap", () => { for (const eq of [50000, 100000, 250000]) expect(sizeBuy({ ...base, equity: eq, cash: eq }, { ...cfg, max_position_pct: 50 }) * 100 / eq).toBeLessThanOrEqual(9.5); });
  it("trims above 9.8%", () => { expect(trimQty(9700, 100, 100000, cfg)).toBe(0); expect(trimQty(10200, 100, 100000, cfg)).toBeGreaterThan(0); });
  it("exit by session 3 across a holiday", () => {
    const s = ["2026-12-23", "2026-12-24", "2026-12-28"]; // 25 Dec closed
    expect(forcedExitSession("2026-12-23", s, 3)).toBe("2026-12-28");
  });
  it("exit rules: stop, next-session target, session-3 forced, final flatten", () => {
    const s = ["2026-12-16", "2026-12-17", "2026-12-18"];
    const x = { entry: "2026-12-16", entryPrice: 100, price: 101, sessions: s, nowUtcHM: 15 * 60 };
    expect(exitDecision({ ...x, today: "2026-12-16" }, cfg)).toBeNull();
    expect(exitDecision({ ...x, today: "2026-12-16", price: 95 }, cfg)).toBe("stop_loss");
    expect(exitDecision({ ...x, today: "2026-12-17" }, cfg)).toBe("next_session_target");
    expect(exitDecision({ ...x, today: "2026-12-18" }, cfg)).toBe("forced_session_3");
    expect(exitDecision({ ...x, entry: "2026-12-18", today: "2026-12-18", nowUtcHM: 20 * 60 }, cfg)).toBe("final_flatten");
  });
  it("duplicate run yields same client_order_id", () => {
    expect(clientOrderId("buy", "12:AAPL", "2026-12-16")).toBe(clientOrderId("buy", "12:AAPL", "2026-12-16"));
    expect(clientOrderId("buy", "12:AAPL", "2026-12-16")).not.toBe(clientOrderId("buy", "13:AAPL", "2026-12-16"));
  });
  it("rejections", () => {
    expect(checkBuy({ ...base, modelOk: false }, cfg)).toMatch(/model/);
    expect(checkBuy({ ...base, direction: "negative" }, cfg)).toMatch(/long only/);
    expect(checkBuy({ ...base, price: 4 }, cfg)).toMatch(/not above/);
    expect(checkBuy({ ...base, newsAgeH: 19 }, cfg)).toMatch(/older/);
    expect(checkBuy({ ...base, price: 110 }, cfg)).toMatch(/moved/);
    expect(checkBuy({ ...base, trust: 0.3 }, cfg)).toMatch(/trust/);
    expect(checkBuy({ ...base, score: 0.1 }, cfg)).toMatch(/threshold/);
    expect(checkBuy({ ...base, heldTickers: ["AAPL"] }, cfg)).toMatch(/already hold/);
    expect(checkBuy({ ...base, equity: 96000 }, cfg)).toMatch(/daily loss/);
    expect(checkBuy({ ...base, openSectors: ["Tech", "Tech", "Tech"] }, cfg)).toMatch(/sector/);
    expect(checkBuy({ ...base, openCount: 11 }, cfg)).toMatch(/max open/);
    expect(checkBuy(base, { ...cfg, paused: true })).toMatch(/paused/);
    expect(checkBuy(base, { ...cfg, banned_tickers: ["AAPL"] })).toMatch(/banned/);
  });
  it("trust update with floor", () => { expect(updateTrust(0.5, 0, 0)).toBe(0.5); expect(updateTrust(0.5, 5, 0)).toBeCloseTo(0.25); expect(updateTrust(0.3, 50, 0)).toBe(0.2); });
});
