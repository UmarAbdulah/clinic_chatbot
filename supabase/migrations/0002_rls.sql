-- Row Level Security: clinic members see their clinic's rows; FloeAI admins see all.
-- Server-side jobs (webhook, cron) run as service_role, which bypasses RLS.

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid())
$$;

create or replace function public.is_clinic_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from clinic_members where clinic_id = cid and user_id = auth.uid())
$$;

alter table clinics enable row level security;
create policy clinics_access on clinics for all to authenticated
  using (is_clinic_member(id) or is_platform_admin())
  with check (is_platform_admin() or is_clinic_member(id));

-- Every table that carries clinic_id gets the same policy.
do $$
declare t text;
begin
  foreach t in array array[
    'clinic_members', 'doctors', 'doctor_hours', 'doctor_time_off', 'contacts', 'patients',
    'appointments', 'waitlist_entries', 'slot_offers', 'slot_offer_recipients', 'reminders',
    'conversations', 'messages', 'wa_templates', 'audit_log'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy %I on %I for all to authenticated using (is_clinic_member(clinic_id) or is_platform_admin()) with check (is_clinic_member(clinic_id) or is_platform_admin())',
      t || '_access', t);
  end loop;
end $$;

alter table platform_admins enable row level security;
create policy platform_admins_read on platform_admins for select to authenticated
  using (user_id = auth.uid() or is_platform_admin());

alter table message_rates enable row level security;
create policy message_rates_read on message_rates for select to authenticated using (true);
create policy message_rates_write on message_rates for all to authenticated
  using (is_platform_admin()) with check (is_platform_admin());

grant execute on function public.is_platform_admin() to authenticated, service_role;
grant execute on function public.is_clinic_member(uuid) to authenticated, service_role;
