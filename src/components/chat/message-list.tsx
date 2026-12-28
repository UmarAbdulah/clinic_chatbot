"use client";

import { useState } from "react";
import type { Inbound, Outbound } from "@/lib/bot/types";
import { templateText } from "@/lib/templates";
import { cn } from "@/lib/utils";

export type ViewMessage = { id: string; direction: "in" | "out"; body: Inbound | Outbound | null; created_at: string | Date };

/** Button and list titles by reply id, so a tap can be shown as the words that were tapped. */
function titles(messages: ViewMessage[]) {
  const map = new Map<string, string>();
  for (const m of messages) {
    if (m.direction !== "out" || !m.body) continue;
    const out = m.body as Outbound;
    if (out.kind === "buttons" || out.kind === "template") for (const b of out.buttons) map.set(b.id, b.title);
    if (out.kind === "list") for (const r of out.rows) map.set(r.id, r.title);
  }
  return map;
}

/**
 * A WhatsApp-style thread. `perspective` decides which side is on the right:
 * "patient" for the simulator, "clinic" for staff reading a conversation.
 * With `onReply`, buttons and lists can be tapped.
 */
export function MessageList({
  messages, perspective, onReply,
}: {
  messages: ViewMessage[];
  perspective: "patient" | "clinic";
  onReply?: (id: string) => void;
}) {
  const [openList, setOpenList] = useState<string | null>(null);
  const names = titles(messages);
  const mine = perspective === "patient" ? "in" : "out";

  return (
    <ul className="flex flex-col gap-2">
      {messages.map((m) => {
        const right = m.direction === mine;
        const bubble = cn(
          "max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm whitespace-pre-wrap break-words text-neutral-900",
          right ? "self-end bg-[#d9fdd3]" : "self-start bg-white",
        );
        if (!m.body) return <li key={m.id} className={cn(bubble, "italic text-neutral-500")}>Message no longer stored</li>;

        if (m.direction === "in") {
          const b = m.body as Inbound;
          return <li key={m.id} className={bubble}>{b.kind === "text" ? b.text || "(photo, voice note or sticker)" : (names.get(b.id) ?? "Tapped a button")}</li>;
        }

        const out = m.body as Outbound;
        const text = out.kind === "template" ? templateText(out.purpose, out.params) : out.body;
        const buttons = out.kind === "buttons" || out.kind === "template" ? out.buttons : [];
        return (
          <li key={m.id} className={cn("flex w-full flex-col gap-1", right ? "items-end" : "items-start")}>
            <div className={bubble}>{text}</div>
            {buttons.map((b) => (
              <ReplyButton key={b.id} title={b.title} onClick={onReply && (() => onReply(b.id))} />
            ))}
            {out.kind === "list" && (
              <>
                <ReplyButton title={`☰ ${out.buttonText}`} onClick={() => setOpenList(openList === m.id ? null : m.id)} />
                {openList === m.id && (
                  <div className="w-[85%] overflow-hidden rounded-lg border bg-white">
                    {out.rows.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        disabled={!onReply}
                        onClick={() => {
                          setOpenList(null);
                          onReply?.(r.id);
                        }}
                        className="block w-full border-b px-3 py-2 text-left text-sm text-neutral-900 last:border-b-0 enabled:hover:bg-neutral-100"
                      >
                        {r.title}
                        {r.description && <span className="block text-xs text-neutral-500">{r.description}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ReplyButton({ title, onClick }: { title: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className="w-[85%] rounded-lg bg-white px-3 py-2 text-sm font-medium text-sky-700 shadow-sm enabled:hover:bg-sky-50"
    >
      {title}
    </button>
  );
}
