"use client";

import { useState, useTransition } from "react";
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

export function ReplyBox({ slug, contactId, needsStaff, blocked }: { slug: string; contactId: string; needsStaff: boolean; blocked: string | null }) {
  const [body, setBody] = useState("");
  const [sending, start] = useTransition();
  const { busy, run } = useRun();

  return (
    <div className="space-y-2">
      {blocked ? (
        <p className="rounded-lg border bg-muted p-3 text-sm">{ERRORS[blocked]}</p>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await staffReply(slug, contactId, body);
              if (r.ok) setBody("");
              else toast.error(ERRORS[r.error]);
            });
          }}
        >
          <Textarea aria-label="Reply" placeholder="Type your reply" value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} />
          <Button type="submit" disabled={sending || !body.trim()}>Send reply</Button>
        </form>
      )}
      {needsStaff && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="mb-2">The booking assistant is paused for this chat until you mark it done.</p>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => resolveHandoff(slug, contactId), "Assistant switched back on")}>
            Done — hand back to assistant
          </Button>
        </div>
      )}
    </div>
  );
}
