-- FloeAI admins set clinics up. They do not see, change or add anyone who can see patient data.

-- A FloeAI admin account never counts as a clinic member, even if a clinic adds it to its team.
create or replace function public.is_clinic_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_platform_admin()
    and exists (select 1 from clinic_members where clinic_id = cid and user_id = auth.uid())
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'doctors', 'doctor_hours', 'doctor_time_off', 'contacts', 'patients', 'appointments',
    'waitlist_entries', 'slot_offers', 'slot_offer_recipients', 'reminders', 'conversations', 'messages'
  ] loop
    execute format('drop policy %I on %I', t || '_access', t);
    execute format(
      'create policy %I on %I for all to authenticated using (is_clinic_member(clinic_id)) with check (is_clinic_member(clinic_id))',
      t || '_access', t);
  end loop;
end $$;

-- Who can log in to a clinic is decided by the clinic. The first login is created by the server with the clinic.
drop policy clinic_members_read on clinic_members;
create policy clinic_members_read on clinic_members for select to authenticated using (is_clinic_member(clinic_id));
drop policy clinic_members_write on clinic_members;
create policy clinic_members_write on clinic_members for all to authenticated
  using (is_clinic_member(clinic_id)) with check (is_clinic_member(clinic_id));

-- The log names patients, so admins may add to it but not read it.
drop policy audit_log_read on audit_log;
create policy audit_log_read on audit_log for select to authenticated using (is_clinic_member(clinic_id));

-- Deleting a clinic would erase all its patient data.
drop policy clinics_delete on clinics;

-- Totals for the admin panel: numbers only, never rows about people.
create function public.admin_message_counts(cid uuid, first_day date)
returns table (category text, total int, billable int)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.pricing_category, count(*)::int, (count(*) filter (where m.billable))::int
  from messages m join clinics c on c.id = m.clinic_id
  where is_platform_admin() and m.clinic_id = cid and m.direction = 'out' and m.channel = 'whatsapp'
    and m.status in ('delivered', 'read') and m.pricing_category is not null
    and m.created_at >= (first_day::timestamp at time zone c.timezone)
    and m.created_at < ((first_day + interval '1 month') at time zone c.timezone)
  group by 1
$$;

create function public.admin_appointment_count(cid uuid, first_day date) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case when is_platform_admin() then (
    select count(*)::int from appointments a join clinics c on c.id = a.clinic_id
    where a.clinic_id = cid and a.status <> 'cancelled'
      and a.starts_at >= (first_day::timestamp at time zone c.timezone)
      and a.starts_at < ((first_day + interval '1 month') at time zone c.timezone)
  ) end
$$;

create function public.admin_test_sent(cid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select is_platform_admin()
    and exists (select 1 from audit_log where clinic_id = cid and target = 'test_message')
$$;

revoke all on function public.admin_message_counts(uuid, date), public.admin_appointment_count(uuid, date),
  public.admin_test_sent(uuid) from public, anon;
grant execute on function public.admin_message_counts(uuid, date), public.admin_appointment_count(uuid, date),
  public.admin_test_sent(uuid) to authenticated, service_role;
