-- Reminders are claimed in small batches and sent one per transaction, with retries.
alter table reminders add column attempts int not null default 0;
alter table reminders add column claimed_at timestamptz;
alter table reminders drop constraint reminders_status_check;
alter table reminders add constraint reminders_status_check
  check (status in ('pending', 'sending', 'sent', 'skipped', 'failed'));
