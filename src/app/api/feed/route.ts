import { loadFeedSnapshot } from "@/server/board";
import { getViewer } from "@/server/session";

export async function GET() {
  const viewer = await getViewer();
  if (!viewer?.role) {
    return Response.json({ cards: [] }, { headers: { "cache-control": "private, no-store" } });
  }
  const cards = await loadFeedSnapshot(viewer.id);
  return Response.json({ cards }, { headers: { "cache-control": "private, no-store" } });
}
