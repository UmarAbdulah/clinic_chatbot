import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/login/actions";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-8 text-muted-foreground">Loading…</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  await requirePlatformAdmin();
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-4 border-b px-4 py-3 md:px-8">
        <span className="font-semibold">FloeAI admin</span>
        <nav className="flex gap-3 text-sm">
          <Link href="/admin" className="underline-offset-4 hover:underline">Clinics</Link>
          <Link href="/admin/clinics/new" className="underline-offset-4 hover:underline">New clinic</Link>
          <Link href="/admin/rates" className="underline-offset-4 hover:underline">Message rates</Link>
        </nav>
        <form action={signOut} className="ml-auto">
          <Button variant="outline" size="sm" type="submit">Sign out</Button>
        </form>
      </header>
      <main className="flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
