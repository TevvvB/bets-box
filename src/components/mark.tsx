export function Mark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <span className={`flex overflow-hidden rounded-md ${className}`} aria-hidden="true">
      <span className="w-1/2 bg-yes" />
      <span className="w-1/2 bg-no" />
    </span>
  );
}
