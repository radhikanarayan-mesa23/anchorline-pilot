import { env } from "./env";

/** Gmail over its REST API with an OAuth refresh token: no mailbox password anywhere.
 *  Scopes needed: gmail.send and gmail.readonly. */
let cached: { token: string; exp: number } | null = null;

export async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 30_000) return cached.token;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: env("GOOGLE_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Google token refresh failed (${r.status}): ${j.error_description ?? j.error ?? "unknown"}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

async function g<T = any>(path: string, init?: RequestInit): Promise<T> {
  // Reads are retried on network errors and 5xx (the only failures seen were transient "fetch failed"); sends are never retried, so no duplicate mail.
  const reads = !init?.method || init.method === "GET";
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me" + path, {
        ...init,
        headers: { authorization: "Bearer " + (await accessToken()), "content-type": "application/json", ...(init?.headers ?? {}) },
      });
      if (r.status >= 500 && reads && attempt < 3) { await new Promise((x) => setTimeout(x, 400 * attempt)); continue; }
      if (!r.ok) throw new Error(`Gmail API ${r.status}: ${(await r.text()).slice(0, 200)}`);
      return (await r.json()) as T;
    } catch (e: any) {
      if (reads && attempt < 3 && /fetch failed|ECONN|ETIMEDOUT|network/i.test(String(e?.message))) { await new Promise((x) => setTimeout(x, 400 * attempt)); continue; }
      throw e;
    }
  }
}

const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sendRaw(raw: Buffer): Promise<void> {
  await g("/messages/send", { method: "POST", body: JSON.stringify({ raw: b64url(raw) }) });
}

/** Message ids from the last two days in the inbox. Already-handled ones are skipped by message-id in the emails table. */
export async function listRecent(): Promise<string[]> {
  const j = await g<{ messages?: { id: string }[] }>("/messages?q=" + encodeURIComponent("in:inbox newer_than:2d") + "&maxResults=50");
  return (j.messages ?? []).map((m) => m.id);
}

/** The whole RFC 822 message, including the Authentication-Results header Gmail adds on receipt. */
export async function getRaw(id: string): Promise<Buffer> {
  const j = await g<{ raw: string }>(`/messages/${id}?format=raw`);
  return Buffer.from(j.raw.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}
