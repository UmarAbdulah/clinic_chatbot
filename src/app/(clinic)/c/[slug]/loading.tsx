export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="mx-auto w-full max-w-6xl animate-pulse space-y-6 motion-reduce:animate-none">
      <div className="h-8 w-40 rounded-md bg-border" />
      <div className="h-24 rounded-xl border bg-card" />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="h-72 rounded-xl border bg-card" />
        <div className="h-72 rounded-xl border bg-card" />
      </div>
    </div>
  );
}
