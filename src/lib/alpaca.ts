import { env, assertPaper, PAPER_TRADE_URL, DATA_URL } from "./env";
const H = () => { assertPaper(); return { "APCA-API-KEY-ID": env("ALPACA_KEY_ID"), "APCA-API-SECRET-KEY": env("ALPACA_SECRET_KEY"), "content-type": "application/json" }; };
async function j(url: string, init?: RequestInit, okStatuses: number[] = []) {
  const r = await fetch(url, { ...init, headers: { ...H(), ...(init?.headers as any) }, cache: "no-store" });
  if (!r.ok && !okStatuses.includes(r.status)) throw new Error(`Alpaca ${r.status} ${url.split("?")[0]}: ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : { status: r.status, body: await r.json().catch(() => null) };
}
const t = (p: string, i?: RequestInit, ok?: number[]) => j(PAPER_TRADE_URL + p, i, ok);

export const account = async () => (await t("/account"))!.body as { cash: string; equity: string; last_equity: string; buying_power: string };
export const clock = async () => (await t("/clock"))!.body as { timestamp: string; is_open: boolean; next_open: string; next_close: string };
export const calendar = async (start: string, end: string) => ((await t(`/calendar?start=${start}&end=${end}`))!.body as { date: string }[]).map((d) => d.date);
export const positions = async () => (await t("/positions"))!.body as { symbol: string; qty: string; market_value: string; avg_entry_price: string }[];
export const openOrders = async () => (await t("/orders?status=open&limit=200"))!.body as any[];
export async function orderByClientId(id: string) {
  const r = await t(`/orders:by_client_order_id?client_order_id=${encodeURIComponent(id)}`, undefined, [404]);
  return r!.status === 404 ? null : (r!.body as any);
}
export async function placeOrder(o: { symbol: string; qty: number; side: "buy" | "sell"; type: "market" | "limit"; limit_price?: number; client_order_id: string }) {
  const r = await t("/orders", { method: "POST", body: JSON.stringify({ ...o, time_in_force: "day", limit_price: o.limit_price?.toFixed(2) }) }, [422]);
  if (r!.status === 422) {
    const ex = await orderByClientId(o.client_order_id);   // duplicate rerun: client_order_id must be unique
    if (ex) return ex;
    throw new Error("Alpaca rejected order: " + JSON.stringify(r!.body));
  }
  return r!.body;
}
export async function latestPrice(sym: string): Promise<number | null> {
  const r = await j(`${DATA_URL}/v2/stocks/${sym}/trades/latest?feed=iex`, undefined, [404, 422]);
  return r?.body?.trade?.p ?? null;
}
export async function priceAt(sym: string, iso: string): Promise<number | null> {
  const r = await j(`${DATA_URL}/v2/stocks/${sym}/bars?timeframe=1Min&start=${encodeURIComponent(iso)}&limit=1&feed=iex`, undefined, [404, 422]);
  return r?.body?.bars?.[0]?.c ?? null;
}
export async function asset(sym: string) {
  const r = await t(`/assets/${encodeURIComponent(sym)}`, undefined, [404]);
  if (r!.status === 404) return null;
  const a = r!.body;
  return { tradable: !!a.tradable && a.status === "active", usEquity: a.class === "us_equity" && !/etf|fund|trust|warrant|note|units/i.test(a.name ?? "") };
}
export async function news(startIso: string) {
  const r = await j(`${DATA_URL}/v1beta1/news?start=${encodeURIComponent(startIso)}&limit=50&sort=desc&include_content=false`);
  return (r!.body.news ?? []) as { id: number; headline: string; summary: string; url: string; symbols: string[]; created_at: string }[];
}
