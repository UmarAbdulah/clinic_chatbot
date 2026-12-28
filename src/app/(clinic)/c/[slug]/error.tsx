"use client";

import { Button } from "@/components/ui/button";

export default function ClinicError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="space-y-3">
      <p className="font-medium">Something went wrong on this page.</p>
      <p className="text-sm text-muted-foreground">Nothing was lost. Try again, and contact FloeAI if it keeps happening.</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
