-- Supabase exposes tables over its own API to any logged-in user, so these rules are the real boundary.
-- Only owners (and FloeAI) may change a clinic or its members; the audit log can only be added to.

create or replace function public.is_clinic_owner(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from clinic_members where clinic_id = cid and user_id = auth.uid() and role = 'owner')
$$;
grant execute on function public.is_clinic_owner(uuid) to authenticated, service_role;

drop policy clinics_access on clinics;
create policy clinics_read on clinics for select to authenticated using (is_clinic_member(id) or is_platform_admin());
create policy clinics_update on clinics for update to authenticated
  using (is_clinic_owner(id) or is_platform_admin()) with check (is_clinic_owner(id) or is_platform_admin());
create policy clinics_insert on clinics for insert to authenticated with check (is_platform_admin());
create policy clinics_delete on clinics for delete to authenticated using (is_platform_admin());

drop policy clinic_members_access on clinic_members;
create policy clinic_members_read on clinic_members for select to authenticated
  using (is_clinic_member(clinic_id) or is_platform_admin());
create policy clinic_members_write on clinic_members for all to authenticated
  using (is_clinic_owner(clinic_id) or is_platform_admin()) with check (is_clinic_owner(clinic_id) or is_platform_admin());

drop policy audit_log_access on audit_log;
create policy audit_log_read on audit_log for select to authenticated
  using (is_clinic_member(clinic_id) or is_platform_admin());
create policy audit_log_add on audit_log for insert to authenticated
  with check ((is_clinic_member(clinic_id) or is_platform_admin()) and user_id = auth.uid());
