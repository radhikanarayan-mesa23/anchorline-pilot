import { runInbox } from "@/lib/inbox";
import { authorised } from "@/lib/auth";
import { runReport } from "@/lib/report";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
async function handle(req: Request) {
  if (!authorised(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const out: Record<string, unknown> = await runInbox();
    // Catch-up: the inbox job runs every 5 minutes, so it also sends the daily report if the 13:45 UTC slot was missed.
    // The report itself sends at most one per 20 hours. Bounded to the pilot, so it stops after 21 Dec 2026.
    const now = new Date();
    const afterSlot = now.getUTCHours() > 13 || (now.getUTCHours() === 13 && now.getUTCMinutes() >= 45);
    if (afterSlot && now < new Date("2026-12-22T00:00:00Z")) {
      try { out.report = await runReport(); } catch (e: any) { out.report = { error: e.message }; }
    }
    return Response.json(out);
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
export const POST = handle;
export const GET = handle;
