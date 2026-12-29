import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { requireClinicMember } from "@/lib/auth";
import { needsReplyCount } from "@/lib/dashboard/conversations";
import { asUser } from "@/lib/db";
import Loading from "./loading";

export default function ClinicLayout({ children, params }: LayoutProps<"/c/[slug]">) {
  return (
    <Suspense fallback={<div className="flex-1 bg-muted"><Loading /></div>}>
      <Shell params={params}>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { clinic, user, isAdmin, role } = await requireClinicMember(slug);
  const waiting = await asUser(user.id, (tx) => needsReplyCount(tx, clinic.id));
  return (
    <AppShell slug={slug} clinicName={clinic.name} demo={clinic.channel_mode === "simulator"} email={user.email} role={role} isAdmin={isAdmin} waiting={waiting}>
      {(clinic as { wa_token_invalid?: boolean }).wa_token_invalid && (
        <p role="alert" className="bg-destructive px-4 py-2 text-sm font-medium text-white">
          WhatsApp is disconnected: Meta rejected the access token, so messages are not being sent. Please contact FloeAI.
        </p>
      )}
      <main className="flex-1 p-4 md:p-8">{children}</main>
    </AppShell>
  );
}
