import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";
import type { Config } from "./risk";
let c: SupabaseClient | null = null;
export const db = () => (c ??= createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } }));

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
