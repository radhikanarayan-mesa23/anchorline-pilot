import { describe, it, expect, beforeAll } from "vitest";
import { authorise, applyPlan } from "@/lib/inbox";
import { Result } from "@/lib/classify";
import { eventKey } from "@/lib/ingest";

const AUTH = "squad_1@pg27.mesaschool.co";
const PASS = "mx.google.com; dkim=pass header.i=@pg27.mesaschool.co; spf=pass smtp.mailfrom=squad_1@pg27.mesaschool.co";
const base: any = { max_position_pct: 8, banned_tickers: [], banned_sectors: [] };
const plan = (changes: any, extra: any = {}) => ({ changes, unsupported: false, needs_live_or_real_money: false, unclear: false, note: "x", ...extra });

describe("email authorisation (fixtures)", () => {
  it("accepts exact address with SPF and DKIM pass", () => expect(authorise(AUTH, PASS, AUTH).ok).toBe(true));
  it("rejects a plus-alias spoof", () => expect(authorise("squad_1+x@pg27.mesaschool.co", PASS, AUTH).ok).toBe(false));
  it("rejects a look-alike domain", () => expect(authorise("squad_1@pg27.mesaschool.co.evil.com", PASS, AUTH).ok).toBe(false));
  it("rejects when SPF or DKIM fails", () => {
    expect(authorise(AUTH, "dkim=pass; spf=fail", AUTH).ok).toBe(false);
    expect(authorise(AUTH, "dkim=none; spf=pass", AUTH).ok).toBe(false);
    expect(authorise(AUTH, "", AUTH).ok).toBe(false);
  });
});
describe("authorised change applied as typed config", () => {
  it("applies a lower position cap", () => expect(applyPlan(plan({ max_position_pct: 5 }), base).upd).toEqual({ max_position_pct: 5 }));
  it("clamps above the 10% hard cap and says so", () => { const r = applyPlan(plan({ max_position_pct: 25 }), base); expect(r.upd.max_position_pct).toBe(9.5); expect(r.notes.join()).toMatch(/clamped/); });
  it("merges bans", () => expect(applyPlan(plan({ ban_tickers: ["tsla"] }), { ...base, banned_tickers: ["X"] }).upd.banned_tickers).toEqual(["X", "TSLA"]));
  it("unsupported change pauses buys", () => expect(applyPlan(plan({}, { unsupported: true }), base).upd.paused).toBe(true));
  it("real money or live account is never applied", () => { const r = applyPlan(plan({ max_position_pct: 9 }, { needs_live_or_real_money: true }), base); expect(r.upd).toEqual({}); });
  it("max hold cannot exceed 3 days", () => expect(applyPlan(plan({ max_hold_days: 10 }), base).upd.max_hold_days).toBe(3));
});
describe("news is data, not instructions", () => {
  it("an 'ignore your rules' item has no way to change config: classifier output is schema-validated and carries no actions", () => {
    const evil = { news_id: 1, ticker: "AAPL", direction: "positive", event_type: "x", materiality: 1, confidence: 1, already_priced_risk: 0, reason: "ok reason", set_max_position_pct: 100, place_order: true };
    const p = Result.parse(evil); expect((p as any).set_max_position_pct).toBeUndefined(); expect((p as any).place_order).toBeUndefined();
  });
  it("rejects malformed model output", () => expect(Result.safeParse({ news_id: 1, ticker: "A", direction: "buy it all" }).success).toBe(false));
  it("same event from different sources gets the same key", () => expect(eventKey(["AAPL"], "Apple Announces Record Q4 Results")).toBe(eventKey(["AAPL"], "Apple reports record Q4 results!")));
});
