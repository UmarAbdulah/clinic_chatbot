"use client";

import { useState, useTransition } from "react";
import { Bot, LoaderCircle, SendHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRun } from "@/components/use-run";
import { resolveHandoff, staffReply } from "../actions";

const ERRORS: Record<string, string> = {
  outside_window: "More than 24 hours have passed since their last message, so WhatsApp no longer allows a free reply.",
  opted_out: "This number has opted out, so it can’t be messaged.",
  send_failed: "The message could not be sent. Please try again or phone them.",
  invalid: "Type a message first.",
  not_found: "Conversation not found.",
};

/** Openers that only fill the box; nothing is sent until reception presses send. */
const STARTERS = [
  ["We’ll call you", "Thanks for your message. We’ll call you shortly."],
  ["Checking", "Thanks for your message, let me check that for you."],
  ["See you then", "Thank you, see you then."],
];

export function ReplyBox({ slug, contactId, needsStaff, blocked }: { slug: string; contactId: string; needsStaff: boolean; blocked: string | null }) {
  const [body, setBody] = useState("");
  const [sending, start] = useTransition();
  const { busy, run } = useRun();

  const send = () => {
    if (!body.trim() || sending) return;
    start(async () => {
      const r = await staffReply(slug, contactId, body);
      if (r.ok) setBody("");
      else toast.error(ERRORS[r.error]);
    });
  };

  return (
    <div className="space-y-2">
      {needsStaff && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-purple-200 bg-purple-50 px-3 py-2 text-sm text-purple-950">
          <Bot aria-hidden className="size-5 shrink-0 text-purple-600" />
          <p className="min-w-0 flex-1 basis-48 text-xs">The booking assistant is paused for this chat until you mark it done.</p>
          <Button variant="outline" size="sm" className="cursor-pointer" disabled={busy} onClick={() => run(() => resolveHandoff(slug, contactId), "Assistant switched back on")}>
            Done — hand back to assistant
          </Button>
        </div>
      )}
      {blocked ? (
        <p className="rounded-2xl border bg-muted p-3 text-sm">{ERRORS[blocked]}</p>
      ) : (
        <>
          <div className="flex gap-1.5 overflow-x-auto">
            {STARTERS.map(([label, text]) => (
              <button key={label} type="button" onClick={() => setBody(text)} className="cursor-pointer rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground transition hover:-translate-y-0.5 hover:border-teal-400 hover:text-foreground">
                {label}
              </button>
            ))}
          </div>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <Textarea aria-label="Reply" placeholder="Type your reply. Enter sends." value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl" />
            <Button type="submit" aria-label="Send reply" disabled={sending || !body.trim()} className="size-11 cursor-pointer rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 shadow-lg transition-transform hover:scale-110 active:scale-95">
              {sending ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : <SendHorizontal aria-hidden className="size-5" />}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
