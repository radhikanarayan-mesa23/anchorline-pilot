export const PAPER_TRADE_URL = "https://paper-api.alpaca.markets/v2";
export const DATA_URL = "https://data.alpaca.markets";
export function env(k: string, optional = false): string {
  const v = process.env[k];
  if (!v && !optional) throw new Error(`Missing env var ${k}`);
  return v ?? "";
}
/** Refuse to start with any non-paper trading URL. */
export function assertPaper() {
  const o = process.env.ALPACA_TRADING_URL || process.env.ALPACA_BASE_URL;
  if (o && !o.startsWith("https://paper-api.alpaca.markets")) throw new Error("Refusing to start: only the Alpaca PAPER trading URL is allowed");
}
