import { timingSafeEqual } from "crypto";

/** Cron routes accept the secret as `Authorization: Bearer <secret>` or as `?key=<secret>` (for schedulers that cannot set headers). */
export function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? new URL(req.url).searchParams.get("key") ?? "";
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
