import { Suspense } from "react";
import { markNotificationsRead } from "@/actions/bets";
import { EnableAlerts } from "@/components/enable-alerts";
import { loadNotifications } from "@/server/board";
import { getViewer } from "@/server/session";

export const metadata = { title: "Alerts" };

export default function NotificationsPage() {
  return (
    <Suspense fallback={<main className="px-4 py-8">Loading alerts…</main>}>
      <Alerts />
    </Suspense>
  );
}

async function Alerts() {
  const viewer = await getViewer();
  if (!viewer) return <main className="px-4 py-8">Sign in to see alerts.</main>;
  const rows = await loadNotifications(viewer.id);
  await markNotificationsRead();
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Alerts</h1>
      <p className="mt-2 text-sm text-muted">In-app alerts work without a push service. Browser notifications ask permission on this device.</p>
      <EnableAlerts
        title={rows[0] ? String(rows[0].kind) : "Bets Box"}
        body={rows[0] ? "A league alert is waiting." : "You'll see judge and settlement alerts here."}
      />
      <ul className="mt-4 flex flex-col gap-2 text-sm">
        {rows.length === 0 ? <li>No alerts yet.</li> : null}
        {rows.map((row) => (
          <li key={row.id} className="rounded-2xl border border-line bg-paper-2 px-3 py-2">
            <span className="font-semibold">{row.kind}</span>
            <span className="text-muted"> · {JSON.stringify(row.payload)}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
