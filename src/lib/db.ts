import { neon } from "@neondatabase/serverless";
import { env } from "./env";
import type { Config } from "./risk";

// Minimal query builder over Neon (Postgres), shaped like the calls the engine makes. Values are always parameterised;
// table and column names come from our own code, never from news or email text.
const JSONCOLS = new Set(["value", "old_value", "new_value", "details"]);
const id = (x: string) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(x)) throw new Error("bad identifier " + x);
  return `"${x}"`;
};
const prep = (col: string, v: unknown) => (JSONCOLS.has(col) ? JSON.stringify(v) : v);
let sqlc: ReturnType<typeof neon> | null = null;
// Postgres bigint ids arrive as strings; turn id-like columns into numbers so they match ids from code and from the model.
const ID_COL = /(^id$|_id$|^duplicate_of$)/;
const run = async (text: string, params: unknown[]) => {
  const rows = (await (sqlc ??= neon(env("DATABASE_URL"))).query(text, params)) as any[];
  for (const r of rows) for (const k in r) {
    if (ID_COL.test(k) && typeof r[k] === "string" && /^\d+$/.test(r[k])) r[k] = Number(r[k]);
    else if (r[k] instanceof Date) r[k] = r[k].toISOString();   // timestamps as ISO strings everywhere
  }
  return rows;
};

type Res<D = any[]> = { data: D; error: any; count?: number };
class Q<D = any[]> implements PromiseLike<Res<D>> {
  private op = "select";
  private cols = "*";
  private where: string[] = [];
  private params: unknown[] = [];
  private ord = "";
  private lim = "";
  private body: any = null;
  private ret = false;
  private one: "single" | "maybe" | null = null;
  private head = false;
  constructor(private t: string) {
    id(t);
  }
  select(cols = "*", o?: { count?: string; head?: boolean }) {
    this.cols = cols;
    if (this.op !== "select") this.ret = true;
    if (o?.head) this.head = true;
    return this;
  }
  insert(b: any) { this.op = "insert"; this.body = b; return this; }
  update(b: any) { this.op = "update"; this.body = b; return this; }
  upsert(b: any) { this.op = "upsert"; this.body = b; return this; }
  private w(c: string, o: string, v: unknown) {
    this.params.push(v);
    this.where.push(`${id(c)} ${o} $${this.params.length}`);
    return this;
  }
  eq(c: string, v: unknown) { return this.w(c, "=", v); }
  neq(c: string, v: unknown) { return this.w(c, "<>", v); }
  gte(c: string, v: unknown) { return this.w(c, ">=", v); }
  in(c: string, v: unknown[]) {
    this.params.push(v);
    this.where.push(`${id(c)} = ANY($${this.params.length})`);
    return this;
  }
  is(c: string, _v: null) { this.where.push(`${id(c)} IS NULL`); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.ord = ` ORDER BY ${id(c)} ${o?.ascending === false ? "DESC" : "ASC"}`; return this; }
  limit(n: number) { this.lim = ` LIMIT ${Number(n) | 0}`; return this; }
  single(): Q<any> { this.one = "single"; return this as Q<any>; }
  maybeSingle(): Q<any> { this.one = "maybe"; return this as Q<any>; }
  private cs() {
    return this.cols === "*" ? "*" : this.cols.split(",").map((c) => id(c.trim())).join(",");
  }
  private async exec() {
    const W = this.where.length ? " WHERE " + this.where.join(" AND ") : "";
    if (this.op === "select") {
      if (this.head) {
        const r = await run(`SELECT count(*)::int AS n FROM ${id(this.t)}${W}`, this.params);
        return { data: null, error: null, count: r[0].n };
      }
      return { data: await run(`SELECT ${this.cs()} FROM ${id(this.t)}${W}${this.ord}${this.lim}`, this.params), error: null };
    }
    const keys = Object.keys(this.body).filter((k) => this.body[k] !== undefined);
    if (this.op === "insert" || this.op === "upsert") {
      let text = `INSERT INTO ${id(this.t)} (${keys.map(id).join(",")}) VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")})`;
      if (this.op === "upsert") {
        const pk = this.t === "config" ? "key" : this.t === "sources" ? "name" : "id";
        text += ` ON CONFLICT (${id(pk)}) DO UPDATE SET ${keys.map((k) => `${id(k)}=EXCLUDED.${id(k)}`).join(",")}`;
      }
      return { data: await run(text + ` RETURNING ${this.ret ? this.cs() : "1 AS ok"}`, keys.map((k) => prep(k, this.body[k]))), error: null };
    }
    const base = this.params.length;
    const sets = keys.map((k, i) => `${id(k)}=$${base + i + 1}`).join(",");
    return { data: await run(`UPDATE ${id(this.t)} SET ${sets}${W}`, [...this.params, ...keys.map((k) => prep(k, this.body[k]))]), error: null };
  }
  then<A = Res<D>, B = never>(f?: ((v: Res<D>) => A | PromiseLike<A>) | null, r?: ((e: any) => B | PromiseLike<B>) | null): Promise<A | B> {
    return this.exec()
      .then(
        (res: any) => {
          if (this.one) {
            const row = res.data?.[0] ?? null;
            if (this.one === "single" && !row) return { data: null, error: new Error("no row") };
            return { data: row, error: null };
          }
          return res;
        },
        (e) => ({ data: null, error: e }),
      )
      .then(f, r);
  }
}
export const db = () => ({ from: (t: string) => new Q(t) });

export async function loadConfig(): Promise<Config> {
  const { data, error } = await db().from("config").select("key,value");
  if (error) throw error;
  const o: any = {};
  for (const r of data!) o[r.key] = typeof r.value === "string" && /^-?\d+(\.\d+)?$/.test(r.value) ? Number(r.value) : r.value;
  if (!o.report_to?.length) o.report_to = [env("REPORT_TO", true)].filter(Boolean);
  return o as Config;
}
export async function setConfig(key: string, value: unknown, by: string, emailId?: number, note?: string) {
  const { data } = await db().from("config").select("value").eq("key", key).maybeSingle();
  await db().from("config").upsert({ key, value });
  await db().from("config_history").insert({ key, old_value: data?.value ?? null, new_value: value, changed_by: by, email_id: emailId, note });
}
export async function startRun(kind: string) {
  const { data } = await db().from("runs").insert({ kind }).select("id").single();
  return data!.id as number;
}
export async function finishRun(id: number, p: { ok: boolean; summary?: string; error?: string; tokens_in?: number; tokens_out?: number; cost_usd?: number; details?: unknown }) {
  await db().from("runs").update({ finished_at: new Date().toISOString(), ...p }).eq("id", id);
}
