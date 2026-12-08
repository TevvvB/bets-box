import { isDatabaseConfigured } from "@/lib/env";
import { postDueGrants } from "@/server/grants";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || header !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return Response.json({ error: "DATABASE_URL is not set" }, { status: 500 });
  }

  try {
    const result = await postDueGrants(new Date());
    return Response.json({ ok: true, inserted: result.inserted });
  } catch {
    return Response.json({ error: "Allowance job failed" }, { status: 500 });
  }
}
