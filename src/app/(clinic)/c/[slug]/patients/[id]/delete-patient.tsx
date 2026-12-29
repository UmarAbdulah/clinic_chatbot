"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { deletePatientAction } from "../actions";

export function DeletePatient({ slug, id, name }: { slug: string; id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useRun();
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive" className="border border-red-400/40 bg-red-500/15 text-red-200 hover:bg-red-500/30">Delete patient</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            This permanently erases their personal details and chat messages, and cancels their upcoming appointments. It cannot be
            undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Keep patient</Button>
          <Button variant="destructive" disabled={busy} onClick={() => run(() => deletePatientAction(slug, id), "Patient deleted", () => router.push(`/c/${slug}/patients`))}>
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
