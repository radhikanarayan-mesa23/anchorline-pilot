import { runCycle } from "@/lib/engine";
import { authorised } from "@/lib/auth";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
async function handle(req: Request) {
  if (!authorised(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json(await runCycle({ force: new URL(req.url).searchParams.get("force") === "1" }));
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
export const POST = handle;
export const GET = handle;
