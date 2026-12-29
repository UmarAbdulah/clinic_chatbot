"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** A link that opens a short explanation, for things that don't have their own page yet. */
export function InfoDialog({ label, title, text, className = "" }: { label: string; title: string; text: string; className?: string }) {
  return (
    <Dialog>
      <DialogTrigger
        className={`cursor-pointer rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 ${className}`}
      >
        {label}
      </DialogTrigger>
      <DialogContent className="gap-3 p-6">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="leading-relaxed">{text}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}
