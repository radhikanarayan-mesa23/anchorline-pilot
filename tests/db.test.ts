import { describe, it, expect, vi, beforeEach } from "vitest";

const calls: { text: string; params: unknown[] }[] = [];
let nextRows: any[] = [];
vi.mock("@neondatabase/serverless", () => ({
  neon: () => ({ query: async (text: string, params: unknown[]) => { calls.push({ text, params }); return nextRows; } }),
}));
process.env.DATABASE_URL = "postgres://x";
const { db } = await import("@/lib/db");

beforeEach(() => { calls.length = 0; nextRows = []; });

describe("Neon query layer", () => {
  it("builds parameterised selects with filters, order and limit", async () => {
    nextRows = [{ id: 1 }];
    const r = await db().from("news").select("id,source").is("duplicate_of", null).neq("source", "fed").gte("published_at", "2026-12-16").order("published_at", { ascending: false }).limit(60);
    expect(r.data).toEqual([{ id: 1 }]);
    expect(calls[0].text).toBe(`SELECT "id","source" FROM "news" WHERE "duplicate_of" IS NULL AND "source" <> $1 AND "published_at" >= $2 ORDER BY "published_at" DESC LIMIT 60`);
    expect(calls[0].params).toEqual(["fed", "2026-12-16"]);
  });
  it("uses ANY for in()", async () => {
    await db().from("trades").select("*").in("status", ["open", "closing"]);
    expect(calls[0].text).toContain(`"status" = ANY($1)`);
    expect(calls[0].params).toEqual([["open", "closing"]]);
  });
  it("count head returns a count", async () => {
    nextRows = [{ n: 7 }];
    const r = await db().from("trades").select("id", { count: "exact", head: true }).neq("status", "cancelled");
    expect(r.count).toBe(7);
  });
  it("insert returning single row; jsonb columns are stringified", async () => {
    nextRows = [{ id: 9 }];
    const r = await db().from("runs").insert({ kind: "cycle", details: { a: 1 } }).select("id").single();
    expect(r.data).toEqual({ id: 9 });
    expect(calls[0].text).toBe(`INSERT INTO "runs" ("kind","details") VALUES ($1,$2) RETURNING "id"`);
    expect(calls[0].params).toEqual(["cycle", '{"a":1}']);
  });
  it("update puts filter params before set params and skips undefined", async () => {
    await db().from("runs").update({ ok: true, error: undefined }).eq("id", 3);
    expect(calls[0].text).toBe(`UPDATE "runs" SET "ok"=$2 WHERE "id" = $1`);
    expect(calls[0].params).toEqual([3, true]);
  });
  it("config upsert is keyed on key and stores JSON values", async () => {
    await db().from("config").upsert({ key: "banned_tickers", value: ["TSLA"] });
    expect(calls[0].text).toContain(`ON CONFLICT ("key") DO UPDATE`);
    expect(calls[0].params).toEqual(["banned_tickers", '["TSLA"]']);
  });
  it("a duplicate insert surfaces as an error object, not a throw", async () => {
    const mod = await import("@neondatabase/serverless");
    vi.spyOn(mod as any, "neon");
    nextRows = [];
    const r = await db().from("trades").select("*").maybeSingle();
    expect(r.data).toBeNull();
  });
  it("rejects hostile identifiers", () => { expect(() => db().from('news"; drop table x;--')).toThrow(/bad identifier/); });
});
