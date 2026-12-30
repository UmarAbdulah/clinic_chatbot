// Placeholders shaped like the page that is on its way, so nothing jumps when it arrives.
import type { ReactNode } from "react";

const Bone = ({ className = "", dark }: { className?: string; dark?: boolean }) => (
  <div aria-hidden className={`skeleton rounded-lg ${dark ? "skeleton-dark" : ""} ${className}`} />
);
const many = (n: number, fn: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => fn(i));

function Screen({ children, className = "mx-auto w-full max-w-6xl space-y-6" }: { children: ReactNode; className?: string }) {
  return <div role="status" aria-label="Loading" className={className}>{children}</div>;
}

function Card({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <div aria-hidden className={`rounded-2xl border bg-card p-4 ${className}`}>{children}</div>;
}

/** The navy banner most screens open with. */
function Hero({ tiles = 0, className = "" }: { tiles?: number; className?: string }) {
  return (
    <div aria-hidden className={`rounded-3xl bg-[#0b1f33] p-5 sm:p-7 ${className}`}>
      <Bone dark className="h-3 w-24" />
      <Bone dark className="mt-3 h-9 w-56 max-w-full" />
      <Bone dark className="mt-3 h-4 w-80 max-w-full" />
      {tiles > 0 && <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{many(tiles, (i) => <Bone dark key={i} className="h-20 rounded-2xl" />)}</div>}
    </div>
  );
}

const Row = () => (
  <Card className="flex items-center gap-3">
    <Bone className="size-11 shrink-0 rounded-full" />
    <div className="min-w-0 flex-1 space-y-2"><Bone className="h-4 w-1/3" /><Bone className="h-3 w-2/3" /></div>
    <Bone className="hidden h-8 w-20 sm:block" />
  </Card>
);
const Fields = ({ n }: { n: number }) => many(n, (i) => <div key={i} className="space-y-2"><Bone className="h-3 w-28" /><Bone className="h-10 w-full" /></div>);

export function TodaySkeleton() {
  return (
    <Screen>
      <Hero tiles={4} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3">{many(4, (i) => <Row key={i} />)}</div>
        <div className="space-y-3">{many(2, (i) => <Card key={i} className="space-y-3"><Bone className="h-4 w-32" /><Bone className="h-24" /></Card>)}</div>
      </div>
    </Screen>
  );
}

export function CalendarSkeleton() {
  return (
    <Screen>
      <Hero />
      <div className="flex gap-2"><Bone className="h-10 w-24" /><Bone className="h-10 w-24" /><Bone className="ml-auto h-10 w-36" /></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {many(5, (i) => <Card key={i} className="space-y-3"><Bone className="h-4 w-16" />{many(4, (j) => <Bone key={j} className="h-14" />)}</Card>)}
      </div>
    </Screen>
  );
}

export function PatientsSkeleton() {
  return (
    <Screen>
      <Hero tiles={3} />
      <Bone className="h-12 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {many(6, (i) => <Card key={i} className="space-y-3"><div className="flex items-center gap-3"><Bone className="size-14 rounded-2xl" /><div className="flex-1 space-y-2"><Bone className="h-4 w-2/3" /><Bone className="h-3 w-1/2" /></div></div><Bone className="h-10" /></Card>)}
      </div>
    </Screen>
  );
}

export function PatientSkeleton() {
  return (
    <Screen>
      <Hero tiles={3} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3">{many(4, (i) => <Row key={i} />)}</div>
        <Card className="space-y-3"><Bone className="h-4 w-24" /><Bone className="h-40" /></Card>
      </div>
    </Screen>
  );
}

const Chats = () => (
  <div className="space-y-3 p-3">
    <Bone className="h-10" />
    {many(6, (i) => <div key={i} className="flex items-center gap-3"><Bone className="size-12 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Bone className="h-4 w-1/2" /><Bone className="h-3 w-4/5" /></div></div>)}
  </div>
);
const INBOX = "-m-4 flex h-[calc(100dvh-3.5rem)] overflow-hidden md:-m-8";

export function InboxSkeleton() {
  return (
    <Screen className={INBOX}>
      <div className="w-full shrink-0 border-r bg-card md:w-80 xl:w-96"><Chats /></div>
      <div className="hidden flex-1 place-items-center md:grid"><Bone className="h-40 w-64 rounded-3xl" /></div>
    </Screen>
  );
}

export function ThreadSkeleton() {
  return (
    <Screen className={INBOX}>
      <div className="hidden w-80 shrink-0 border-r bg-card md:block xl:w-96"><Chats /></div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b bg-card p-4"><Bone className="size-14 rounded-full" /><div className="space-y-2"><Bone className="h-4 w-40" /><Bone className="h-3 w-28" /></div></div>
        <div className="flex-1 space-y-4 p-4">{many(5, (i) => <Bone key={i} className={`h-14 w-3/5 rounded-2xl ${i % 2 ? "ml-auto" : ""}`} />)}</div>
        <div className="border-t bg-card p-3"><Bone className="h-11" /></div>
      </div>
    </Screen>
  );
}

export function WaitlistSkeleton() {
  return (
    <Screen>
      <Hero tiles={3} />
      <div className="space-y-3">{many(5, (i) => <Row key={i} />)}</div>
    </Screen>
  );
}

export function ShiftsSkeleton() {
  return (
    <Screen>
      <Hero />
      <div aria-hidden className="space-y-3 rounded-3xl bg-[#0b1f33] p-5">
        {many(4, (i) => <div key={i} className="grid grid-cols-7 gap-2">{many(7, (j) => <Bone dark key={j} className="h-16" />)}</div>)}
      </div>
    </Screen>
  );
}

export function SettingsSkeleton() {
  return (
    <Screen>
      <Hero />
      <div className="grid grid-cols-5 gap-2">{many(5, (i) => <Bone key={i} className="h-14 rounded-2xl" />)}</div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Card className="space-y-4"><Fields n={4} /></Card>
        <Bone className="hidden h-96 rounded-[2rem] lg:block" />
      </div>
    </Screen>
  );
}

export function UsageSkeleton() {
  return (
    <Screen>
      <Hero tiles={4} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><Bone className="mx-auto size-56 rounded-full" /></Card>
        <Card className="space-y-3">{many(6, (i) => <Bone key={i} className="h-8" />)}</Card>
      </div>
    </Screen>
  );
}

export function SimulatorSkeleton() {
  return (
    <Screen>
      <div className="space-y-2"><Bone className="h-7 w-40" /><Bone className="h-4 w-80 max-w-full" /></div>
      <Card className="mx-auto max-w-sm space-y-3 rounded-[2rem]">
        <Bone className="h-10" />
        {many(5, (i) => <Bone key={i} className={`h-12 w-3/5 rounded-2xl ${i % 2 ? "ml-auto" : ""}`} />)}
        <Bone className="h-11" />
      </Card>
    </Screen>
  );
}

export function FleetSkeleton() {
  return (
    <Screen>
      <Hero tiles={4} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {many(3, (i) => <Card key={i} className="space-y-3 rounded-3xl"><Bone className="h-20" /><Bone className="h-5 w-1/2" /><Bone className="h-16" /><Bone className="h-11" /></Card>)}
      </div>
    </Screen>
  );
}

export function NewClinicSkeleton() {
  return (
    <Screen className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="space-y-4 rounded-3xl p-7"><Bone className="h-8 w-44" /><Fields n={3} /><Bone className="h-12" /></Card>
      <Bone className="h-80 rounded-3xl" />
    </Screen>
  );
}

export function ClinicSetupSkeleton() {
  return (
    <Screen>
      <Hero tiles={4} />
      {many(3, (i) => <Card key={i} className="space-y-4 rounded-3xl"><Bone className="h-9 w-56" /><Bone className="h-24" /></Card>)}
    </Screen>
  );
}

export function RatesSkeleton() {
  return (
    <Screen>
      <Hero tiles={3} />
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Card className="space-y-4"><Fields n={3} /></Card>
        <div className="space-y-3">{many(3, (i) => <Bone key={i} className="h-14 rounded-2xl" />)}</div>
      </div>
    </Screen>
  );
}

/** The whole frame, for the first moment before we know which clinic or person this is. */
export function ShellSkeleton() {
  return (
    <Screen className="flex min-h-dvh w-full flex-1 bg-muted">
      <div aria-hidden className="hidden w-60 shrink-0 space-y-3 bg-[#0b1f33] p-4 md:block">
        <Bone dark className="h-10" />
        {many(9, (i) => <Bone dark key={i} className="h-10" />)}
      </div>
      <div className="min-w-0 flex-1">
        <div aria-hidden className="flex h-14 items-center gap-3 border-b bg-card px-4"><Bone className="h-6 w-40" /><Bone className="ml-auto size-8 rounded-full" /><Bone className="size-8 rounded-full" /></div>
        <div aria-hidden className="space-y-6 p-4 md:p-8"><Bone className="h-40 rounded-3xl" /><div className="space-y-3">{many(3, (i) => <Row key={i} />)}</div></div>
      </div>
    </Screen>
  );
}

export function AdminShellSkeleton() {
  return (
    <Screen className="flex min-h-dvh w-full flex-1 flex-col bg-[#f4f7fb]">
      <div aria-hidden className="bg-[#0b1f33] px-3 py-3 md:px-8"><div className="mx-auto flex max-w-6xl items-center gap-3"><Bone dark className="size-10" /><Bone dark className="h-6 w-32" /><Bone dark className="ml-auto h-10 w-28" /></div></div>
      <div aria-hidden className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-8"><Bone className="h-56 rounded-3xl" /><div className="grid gap-4 sm:grid-cols-3">{many(3, (i) => <Bone key={i} className="h-60 rounded-3xl" />)}</div></div>
    </Screen>
  );
}
