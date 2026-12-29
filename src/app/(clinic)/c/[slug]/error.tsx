"use client";

import { Button } from "@/components/ui/button";

export default function ClinicError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="space-y-3">
      <p className="font-medium">Something went wrong on this page.</p>
      <p className="text-sm text-muted-foreground">Nothing was lost. Try again, and contact FloeAI if it keeps happening.</p>
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
