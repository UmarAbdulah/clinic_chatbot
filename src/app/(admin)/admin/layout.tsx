import { Suspense, type ReactNode } from "react";
import { requirePlatformAdmin } from "@/lib/auth";
import { AdminShellSkeleton } from "@/components/skeletons";
import { AdminShell } from "@/components/admin/shell";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  await requirePlatformAdmin();
  return <AdminShell>{children}</AdminShell>;
}
