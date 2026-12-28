/**
 * Connects the booking service to reminders (and later the waitlist).
 * Import this once from every server entry point (webhook, cron, simulator, dashboard actions).
 */
import { registerBookingHooks } from "./booking";
import { scheduleReminders } from "./reminders";
import { onSlotFreed } from "./waitlist";
import { setReminderDeliver } from "./reminders";
import { deliver } from "./channels/deliver";

// Runs once per module instance (ES modules are evaluated once), so hooks are never registered twice.
registerBookingHooks({
  onBooked: async (tx, id, now) => void (await scheduleReminders(tx, id, now)),
  onSlotFreed,
});

// Reminders are recorded in the messages table like every other outbound message.
setReminderDeliver((tx, clinic, contactId, phone, out, channel) => deliver(tx, clinic, { id: contactId, phone }, [out], channel));

export {};
