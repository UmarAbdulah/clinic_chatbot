"use client";

import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { removeFromWaitlist } from "./actions";

export function RemoveButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  const { busy, run } = useRun();
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-11"
      aria-label={`Remove ${name}`}
      disabled={busy}
      onClick={() => window.confirm(`Remove ${name} from the waitlist?`) && run(() => removeFromWaitlist(slug, id), "Removed")}
    >
      Remove
    </Button>
  );
}
