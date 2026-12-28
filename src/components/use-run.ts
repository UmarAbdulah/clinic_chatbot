"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";

type Result = { ok: true; warning?: string } | { ok: false; error: string };

/** Runs a server action and tells the person what happened. */
export function useRun() {
  const [busy, start] = useTransition();
  const run = (action: () => Promise<Result>, success: string, then?: () => void) =>
    start(async () => {
      try {
        const r = await action();
        if (!r.ok) return void toast.error(r.error);
        if (r.warning) toast.warning(r.warning, { duration: 10000 });
        else toast.success(success);
        then?.();
      } catch (e) {
        unstable_rethrow(e); // e.g. the redirect to the login page when a session has expired
        toast.error("Something went wrong. Please try again.");
      }
    });
  return { busy, run };
}
