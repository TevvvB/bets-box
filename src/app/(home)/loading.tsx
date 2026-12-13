export default function FeedLoading() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <div className="h-10 w-40 animate-pulse rounded-full bg-line" />
      <div className="flex gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-8 w-24 animate-pulse rounded-full bg-line" />
        ))}
      </div>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="h-40 animate-pulse rounded-3xl border border-line bg-paper-2" />
      ))}
    </main>
  );
}
