import { Suspense } from "react";
import { CreateBetWizard } from "@/components/create-bet-wizard";
import { loadMembers, loadSeasonChoices } from "@/server/board";
import { getViewer } from "@/server/session";

export const metadata = { title: "New bet" };

export default function NewBetPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Propose a bet</h1>
      <p className="mt-2 text-sm text-muted">Question, dates, then your stake. A season tag is optional. The card on the right is the live preview.</p>
      <div className="mt-6">
        <Suspense fallback={<p>Loading friends…</p>}>
          <Wizard />
        </Suspense>
      </div>
    </main>
  );
}

async function Wizard() {
  const viewer = await getViewer();
  if (!viewer?.role) return <p>Sign in as a member to propose a bet.</p>;
  const people = (await loadMembers())
    .filter((person) => person.id !== viewer.id)
    .map((person) => ({ id: person.id, name: person.name ?? person.email }));
  const seasons = await loadSeasonChoices();
  return <CreateBetWizard people={people} seasons={seasons} />;
}
