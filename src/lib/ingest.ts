import { XMLParser } from "fast-xml-parser";
import { createHash } from "crypto";
import { db } from "./db";
import { env } from "./env";
import * as alp from "./alpaca";

const xp = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });
const arr = <T,>(x: T | T[] | undefined): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const UA = () => ({ "User-Agent": env("SEC_USER_AGENT") });
const STOP = new Set(["the", "a", "an", "of", "and", "to", "for", "in", "on", "inc", "corp", "announces", "announce", "reports", "report"]);

export function eventKey(tickers: string[], headline: string) {
  const w = headline.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((x) => x && !STOP.has(x)).slice(0, 5).join(" ");
  return createHash("sha1").update((tickers[0] ?? "-") + "|" + w).digest("hex").slice(0, 16);
}
type Item = { source: string; url: string; headline: string; body?: string; tickers: string[]; published_at: string };

let cikMap: Record<string, string> | null = null;
async function ciks() {
  if (cikMap) return cikMap;
  const r = await fetch("https://www.sec.gov/files/company_tickers.json", { headers: UA() });
  const d = await r.json() as Record<string, { cik_str: number; ticker: string }>;
  cikMap = {}; for (const v of Object.values(d)) cikMap[String(v.cik_str)] = v.ticker;
  return cikMap;
}
async function sec(): Promise<Item[]> {
  const r = await fetch("https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&count=40&output=atom", { headers: UA() });
  const f = xp.parse(await r.text()).feed;
  const m = await ciks();
  return arr<any>(f?.entry).map((e) => {
    const cik = /\((\d{10})\)/.exec(e.title)?.[1];
    const t = cik ? m[String(Number(cik))] : undefined;
    return { source: "sec_8k", url: e.link?.["@_href"] ?? e.id, headline: String(e.title), body: String(e.summary?.["#text"] ?? e.summary ?? "").replace(/<[^>]+>/g, " ").slice(0, 600), tickers: t ? [t] : [], published_at: e.updated };
  }).filter((i) => i.url && i.tickers.length);
}
async function rss(url: string, source: string, ua = false): Promise<Item[]> {
  const r = await fetch(url, { headers: ua ? UA() : { "User-Agent": "Mozilla/5.0" } });
  const ch = xp.parse(await r.text()).rss?.channel;
  return arr<any>(ch?.item).map((i) => ({ source, url: i.link, headline: String(i.title), body: String(i.description ?? "").replace(/<[^>]+>/g, " ").slice(0, 600), tickers: [], published_at: new Date(i.pubDate).toISOString() }));
}
async function alpacaNews(): Promise<Item[]> {
  const n = await alp.news(new Date(Date.now() - 18 * 3600e3).toISOString());
  return n.map((x) => ({ source: "alpaca_news", url: x.url, headline: x.headline, body: x.summary?.slice(0, 600), tickers: x.symbols ?? [], published_at: x.created_at }));
}

export async function ingest() {
  const errors: string[] = [];
  const jobs: [string, Promise<Item[]>][] = [
    ["alpaca_news", alpacaNews()], ["sec_8k", sec()],
    ["globenewswire", rss("https://www.globenewswire.com/RssFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies", "globenewswire")],
    ["fed", rss("https://www.federalreserve.gov/feeds/press_all.xml", "fed")],
  ];
  let added = 0, dups = 0;
  for (const [name, p] of jobs) {
    let items: Item[] = [];
    try { items = await p; } catch (e: any) { errors.push(`${name}: ${e.message}`); continue; }  // one source down never stops the rest
    for (const it of items) {
      if (!it.url || !it.published_at) continue;
      const key = eventKey(it.tickers, it.headline);
      const { data: same } = await db().from("news").select("id").eq("event_key", key).order("id").limit(1);
      const { data: ex } = await db().from("news").select("id").eq("url", it.url).maybeSingle();
      if (ex) continue;
      const { error } = await db().from("news").insert({ ...it, event_key: key, duplicate_of: same?.[0]?.id ?? null });
      if (!error) same?.[0] ? dups++ : added++;
    }
  }
  return { added, dups, errors };
}
