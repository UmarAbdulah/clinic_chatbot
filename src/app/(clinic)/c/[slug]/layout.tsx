import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { requireClinicMember } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/login/actions";
import { Nav } from "./nav";

export default function ClinicLayout({ children, params }: LayoutProps<"/c/[slug]">) {
  return (
    <Suspense fallback={<p className="p-8 text-muted-foreground">Loading…</p>}>
      <Shell params={params}>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { clinic, user, isAdmin, role } = await requireClinicMember(slug);
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="flex flex-col gap-4 border-b p-4 md:w-56 md:border-r md:border-b-0">
        <div>
          <p className="font-semibold">{clinic.name}</p>
          {clinic.channel_mode === "simulator" && <Badge variant="secondary">Demo mode</Badge>}
        </div>
        <Nav slug={slug} hide={role === "owner" ? [] : ["/settings"]} />
        <div className="mt-auto space-y-2 text-xs text-muted-foreground">
          {isAdmin && <Link href="/admin" className="block underline">FloeAI admin</Link>}
          <p className="truncate">{user.email}</p>
          <form action={signOut}>
            <Button variant="outline" size="sm" type="submit">Sign out</Button>
          </form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {(clinic as { wa_token_invalid?: boolean }).wa_token_invalid && (
          <p role="alert" className="bg-destructive px-4 py-2 text-sm font-medium text-white">
            WhatsApp is disconnected: Meta rejected the access token, so messages are not being sent. Please contact FloeAI.
          </p>
        )}
        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
