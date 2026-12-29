-- Everyone at a clinic has the same access: there is no separate owner any more.
-- The role column stays so existing rows are untouched, but nothing depends on it.
drop policy clinics_update on clinics;
create policy clinics_update on clinics for update to authenticated
  using (is_clinic_member(id) or is_platform_admin()) with check (is_clinic_member(id) or is_platform_admin());

drop policy clinic_members_write on clinic_members;
create policy clinic_members_write on clinic_members for all to authenticated
  using (is_clinic_member(clinic_id) or is_platform_admin()) with check (is_clinic_member(clinic_id) or is_platform_admin());

drop function public.is_clinic_owner(uuid);
