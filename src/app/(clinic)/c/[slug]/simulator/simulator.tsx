"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MessageList, type ViewMessage } from "@/components/chat/message-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Simulator({ slug, defaultPhone }: { slug: string; defaultPhone: string }) {
  const [phone, setPhone] = useState(defaultPhone);
  const [draftPhone, setDraftPhone] = useState(defaultPhone);
  const [messages, setMessages] = useState<ViewMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const history = useCallback(async (number: string): Promise<ViewMessage[]> => {
    const res = await fetch(`/api/simulator?${new URLSearchParams({ slug, phone: number })}`);
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Could not load the chat");
      return [];
    }
    return json.messages;
  }, [slug]);

  useEffect(() => {
    let current = true;
    history(phone).then((m) => current && setMessages(m));
    return () => {
      current = false;
    };
  }, [phone, history]);

  useEffect(() => {
    // Braces matter: newer Chrome returns a Promise from scrollIntoView, and an effect must not return it.
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  async function post(body: object) {
    setBusy(true);
    try {
      const res = await fetch("/api/simulator", { method: "POST", body: JSON.stringify({ slug, ...body }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(json.error ?? "Something went wrong");
      setMessages(await history(phone));
      return res.ok ? json : null;
    } finally {
      setBusy(false);
    }
  }

  const send = (inbound: { kind: "text"; text: string } | { kind: "reply"; id: string }) => post({ phone, inbound });

  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex h-[70vh] min-h-[480px] w-full max-w-sm flex-col overflow-hidden rounded-[2rem] border-8 border-neutral-800 bg-[#efeae2]">
        <div className="bg-[#075e54] px-4 py-3 text-sm font-medium text-white">Patient’s phone · {phone}</div>
        <div className="flex-1 overflow-y-auto p-3">
          {messages.length === 0 && <p className="mt-6 text-center text-sm text-neutral-600">Type “hi” to start.</p>}
          <MessageList messages={messages} perspective="patient" onReply={busy ? undefined : (id) => void send({ kind: "reply", id })} />
          <div ref={bottom} />
        </div>
        <form
          className="flex gap-2 bg-[#f0f2f5] p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || busy) return;
            void send({ kind: "text", text });
            setText("");
          }}
        >
          <Input aria-label="Message" placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} className="bg-white text-neutral-900" />
          <Button type="submit" disabled={busy}>Send</Button>
        </form>
      </div>

      <div className="w-full max-w-xs space-y-4">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPhone(draftPhone.trim());
          }}
        >
          <Label htmlFor="sim-phone">Pretend phone number</Label>
          <div className="flex gap-2">
            <Input id="sim-phone" value={draftPhone} onChange={(e) => setDraftPhone(e.target.value)} />
            <Button type="submit" variant="outline">Switch</Button>
          </div>
          <p className="text-xs text-muted-foreground">Use a second number to try the waitlist with two patients.</p>
        </form>
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              const r = await post({ action: "run_reminders" });
              if (r) toast.success(r.sent ? `Sent ${r.sent} reminder(s)` : "No reminders waiting for demo numbers");
            }}
          >
            Run reminders now
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void post({ action: "reset", phone })}>
            Reset chat
          </Button>
        </div>
      </div>
    </div>
  );
}
