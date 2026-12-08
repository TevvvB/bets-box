import { isDatabaseConfigured, isDevAuthEnabled } from "@/lib/env";
import { advanceDueMarkets } from "@/server/lifecycle";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  const allowed = (secret && header === `Bearer ${secret}`) || isDevAuthEnabled();
  if (!allowed) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!isDatabaseConfigured()) return Response.json({ error: "DATABASE_URL is not set" }, { status: 500 });
  try {
    const advanced = await advanceDueMarkets(new Date());
    return Response.json({ ok: true, advanced });
  } catch {
    return Response.json({ error: "Lifecycle job failed" }, { status: 500 });
  }
}
