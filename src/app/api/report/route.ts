import { runReport } from "@/lib/report";
export const maxDuration = 60; export const dynamic = "force-dynamic";
async function handle(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}` || !process.env.CRON_SECRET) return Response.json({ error: "unauthorized" }, { status: 401 });
  try { return Response.json(await runReport()); } catch (e: any) { return Response.json({ error: e.message }, { status: 500 }); }
}
export const POST = handle; export const GET = handle;
