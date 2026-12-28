import type { Btn, Outbound, Row } from "./types";

// WhatsApp Cloud API limits for interactive messages.
const BODY_MAX = 1024;
const BUTTON_TITLE_MAX = 20;
const ROW_TITLE_MAX = 24;
const ROW_DESC_MAX = 72;
const LIST_BUTTON_MAX = 20;
export const MAX_BUTTONS = 3;
export const MAX_ROWS = 10;

export function clip(s: string, max: number): string {
  const chars = [...s];
  return chars.length <= max ? s : chars.slice(0, max - 1).join("") + "…";
}

export function text(body: string): Outbound {
  return { kind: "text", body: [...body].slice(0, BODY_MAX).join("") };
}

export function buttons(body: string, btns: Btn[]): Outbound {
  if (btns.length === 0 || btns.length > MAX_BUTTONS) throw new Error(`WhatsApp allows 1–${MAX_BUTTONS} buttons, got ${btns.length}`);
  return {
    kind: "buttons",
    body: [...body].slice(0, BODY_MAX).join(""),
    buttons: btns.map((b) => ({ id: b.id, title: clip(b.title, BUTTON_TITLE_MAX) })),
  };
}

export function list(body: string, buttonText: string, rows: Row[]): Outbound {
  if (rows.length === 0 || rows.length > MAX_ROWS) throw new Error(`WhatsApp allows 1–${MAX_ROWS} list rows, got ${rows.length}`);
  return {
    kind: "list",
    body: [...body].slice(0, BODY_MAX).join(""),
    buttonText: clip(buttonText, LIST_BUTTON_MAX),
    rows: rows.map((r) => ({
      id: r.id,
      title: clip(r.title, ROW_TITLE_MAX),
      ...(r.description ? { description: clip(r.description, ROW_DESC_MAX) } : {}),
    })),
  };
}

export function mainMenu(clinicName: string): Outbound {
  return buttons(`Hi! Welcome to ${clinicName}. How can we help?`, [
    { id: "menu:book", title: "Book appointment" },
    { id: "menu:mine", title: "My appointments" },
    { id: "menu:info", title: "Clinic info" },
  ]);
}
