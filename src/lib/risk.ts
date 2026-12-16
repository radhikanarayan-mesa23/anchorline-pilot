import { createHash } from "crypto";

export type Config = {
  max_position_pct: number; cap_pct: number; trim_pct: number; cash_floor_pct: number;
  max_hold_days: number; max_trades: number; max_open: number; max_per_sector: number;
  stop_loss_pct: number; daily_loss_stop_pct: number; threshold: number; min_price: number;
  news_max_age_h: number; moved_skip_pct: number; banned_tickers: string[]; banned_sectors: string[];
  paused: boolean; report_to: string[]; final_date: string;
};

export type BuyCtx = {
  newsId?: number | null; newsUrl?: string | null; ticker: string; sector?: string | null;
  direction: string; score: number; trust: number; priceRisk: number;
  price: number; priceAtNews?: number | null; newsAgeH: number;
  equity: number; cash: number; lastEquity: number;          // lastEquity = prior close equity
  pendingBuyNotional: number;                                // open buy orders, counted against cash
  heldTickers: string[]; openSectors: string[]; openCount: number; totalTrades: number;
  tradable: boolean; usEquity: boolean; modelOk: boolean;
};

export function sizeBuy(c: Pick<BuyCtx, "equity" | "cash" | "pendingBuyNotional" | "price">, cfg: Config) {
  // R3: buy at max_position_pct (never above cap). R4: use cash (not buying power), minus pending buys, keep floor.
  const pct = Math.min(cfg.max_position_pct, cfg.cap_pct - 0.5);
  const target = (pct / 100) * c.equity;
  const floor = (cfg.cash_floor_pct / 100) * c.equity;
  const room = c.cash - c.pendingBuyNotional - floor;
  const notional = Math.min(target, room);
  const qty = Math.floor(notional / c.price);
  return qty > 0 ? qty : 0;
}

/** Returns null if the buy is allowed, else the rejection reason. */
export function checkBuy(c: BuyCtx, cfg: Config): string | null {
  if (!c.modelOk) return "model unavailable: no new buys";
  if (!c.newsId || !c.newsUrl) return "R1: no news_id/url";
  if (cfg.paused) return "paused by config";
  if (c.direction !== "positive") return "long only: direction is " + c.direction;
  if (!c.usEquity || !c.tradable) return "not a tradable US common stock";
  if (cfg.banned_tickers.includes(c.ticker)) return "banned ticker";
  if (c.sector && cfg.banned_sectors.map((s) => s.toLowerCase()).includes(c.sector.toLowerCase())) return "banned sector";
  if (c.price <= cfg.min_price) return `price ${c.price} not above ${cfg.min_price}`;
  if (c.newsAgeH > cfg.news_max_age_h) return "news older than " + cfg.news_max_age_h + "h";
  if (c.priceAtNews && Math.abs(c.price / c.priceAtNews - 1) * 100 > cfg.moved_skip_pct) return "already moved more than " + cfg.moved_skip_pct + "%";
  if (c.priceRisk > 0.7) return "likely already priced in";
  if (c.trust < 0.4) return "source trust below 0.4 cannot trigger alone";
  if (c.score < cfg.threshold) return `score ${c.score.toFixed(2)} below threshold ${cfg.threshold}`;
  if (c.heldTickers.includes(c.ticker)) return "already hold or have pending order in ticker";
  if (c.openCount >= cfg.max_open) return "max open positions";
  if (c.sector && c.openSectors.filter((s) => s === c.sector).length >= cfg.max_per_sector) return "max positions in sector";
  if (c.totalTrades >= cfg.max_trades) return "max trades reached";
  if (c.lastEquity > 0 && (c.equity / c.lastEquity - 1) * 100 <= -cfg.daily_loss_stop_pct) return "daily loss stop hit";
  if (sizeBuy(c, cfg) < 1) return "no room: 10% cash floor / cash after pending orders";
  return null;
}

/** Sessions are ISO dates of trading days from the Alpaca calendar (holidays absent). Entry day = session 1. */
export function forcedExitSession(entry: string, sessions: string[], maxHold: number): string | null {
  const i = sessions.indexOf(entry);
  if (i < 0) return null;
  return sessions[i + maxHold - 1] ?? null;
}
export function sessionIndex(entry: string, today: string, sessions: string[]) {
  const a = sessions.indexOf(entry), b = sessions.indexOf(today);
  return a < 0 || b < 0 ? -1 : b - a + 1;
}

export type ExitInput = { entry: string; today: string; entryPrice: number; price: number; sessions: string[]; nowUtcHM: number; };
export function exitDecision(x: ExitInput, cfg: Config): string | null {
  if (x.price <= x.entryPrice * (1 - cfg.stop_loss_pct / 100)) return "stop_loss";
  const n = sessionIndex(x.entry, x.today, x.sessions);
  if (x.today >= cfg.final_date && x.nowUtcHM >= 19 * 60 + 45) return "final_flatten";
  if (n >= cfg.max_hold_days) return "forced_session_" + cfg.max_hold_days;
  if (n >= 2 && x.nowUtcHM >= 14 * 60 + 45) return "next_session_target";
  return null;
}

export function trimQty(posValue: number, price: number, equity: number, cfg: Config) {
  if (posValue / equity * 100 <= cfg.trim_pct) return 0;
  return Math.ceil((posValue - (cfg.max_position_pct / 100) * equity) / price);
}

/** Deterministic: a re-run for the same news+ticker+session yields the same id, so Alpaca rejects a duplicate. */
export function clientOrderId(side: "buy" | "sell", key: string, session: string) {
  return `al-${side}-` + createHash("sha256").update(`${key}|${session}`).digest("hex").slice(0, 24);
}

export function score(materiality: number, confidence: number, trust: number) { return materiality * confidence * trust; }

export function updateTrust(base: number, trades: number, wins: number) {
  return Math.max(0.2, (base * 5 + wins) / (5 + trades));
}
