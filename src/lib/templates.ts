import type { TemplatePurpose } from "./bot/types";

/**
 * The wording of the three WhatsApp templates (docs/whatsapp-templates.md). Each clinic submits these to Meta;
 * here they are used to show staff and the simulator what the patient sees. Parameter order must match the engine.
 */
export const TEMPLATES: Record<TemplatePurpose, { name: string; language: string; body: string; buttons: string[] }> = {
  reminder: {
    name: "appointment_reminder",
    language: "en_GB",
    body: "Hi {{1}}, this is a reminder of your appointment with {{2}} on {{3}} at {{4}}.",
    buttons: ["Confirm", "Cancel", "Reschedule"],
  },
  waitlist_offer: {
    name: "waitlist_slot_open",
    language: "en_GB",
    body: "Good news: an appointment with {{1}} on {{2}} at {{3}} has just become available. Tap below to book it.",
    buttons: ["YES, book it"],
  },
  staff_booking_confirm: {
    name: "booking_confirmation",
    language: "en_GB",
    body: "Hi {{1}}, your appointment with {{2}} on {{3}} at {{4}} is booked.",
    buttons: ["Cancel", "Reschedule"],
  },
};

export function templateText(purpose: TemplatePurpose, params: string[]): string {
  return TEMPLATES[purpose].body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? "");
}
