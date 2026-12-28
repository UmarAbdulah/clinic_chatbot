-- Several messages are often written in one transaction; now() would give them all the same time.
alter table messages alter column created_at set default clock_timestamp();
