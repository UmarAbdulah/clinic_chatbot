/**
 * Connects the booking service to reminders (and later the waitlist).
 * Import this once from every server entry point (webhook, cron, simulator, dashboard actions).
 */
import { registerBookingHooks } from "./booking";
import { scheduleReminders } from "./reminders";
import { onSlotFreed } from "./waitlist";

// Runs once per module instance (ES modules are evaluated once), so hooks are never registered twice.
registerBookingHooks({
  onBooked: async (tx, id, now) => void (await scheduleReminders(tx, id, now)),
  onSlotFreed,
});

export {};
