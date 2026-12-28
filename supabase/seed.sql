-- Demo data: "Sunrise Clinic" in London. Safe to run more than once.
-- Logins are Supabase Auth users and can't be created here: create admin@floeai.dev and owner@sunrise.test
-- in Authentication → Users FIRST, then run this file so they are linked (see docs/deploy.md).

insert into clinics (id, name, slug, country, timezone, address, phone, info) values (
  '00000000-0000-4000-8000-000000000001', 'Sunrise Clinic', 'sunrise', 'GB', 'Europe/London',
  '12 Sunrise Road, London N1 4AB', '020 7946 0000',
  '{"address":"12 Sunrise Road, London N1 4AB","opening_hours":"Mon–Fri, 9am–5pm","phone":"020 7946 0000","parking":"Free parking behind the building","fees":"GP consultation £60, dental check-up £45","website":"https://sunrise.example"}'
) on conflict do nothing;

insert into doctors (id, clinic_id, name, specialty, slot_minutes, created_at) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'Dr Anita Sharma', 'GP', 15, '2026-01-01 00:00:01'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'Dr James Carter', 'Dentist', 15, '2026-01-01 00:00:02'),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000001', 'Dr Priya Naidoo', 'Physio', 15, '2026-01-01 00:00:03')
on conflict do nothing;

insert into doctor_hours (clinic_id, doctor_id, weekday, start_time, end_time)
select d.clinic_id, d.id, w, '09:00', '17:00'
from doctors d cross join generate_series(1, 5) w
where d.clinic_id = '00000000-0000-4000-8000-000000000001'
  and not exists (select 1 from doctor_hours h where h.doctor_id = d.id);

insert into contacts (id, clinic_id, phone, display_name, wa_consent, wa_consent_source, wa_consent_at, is_simulator) values
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000001', '+447700900201', 'Sara Khan', true, 'staff_ticked', now(), true),
  ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000001', '+447700900202', 'Tom Ellis', true, 'staff_ticked', now(), true),
  ('00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000001', '+447700900203', 'Grace Mbeki', false, null, null, true)
on conflict do nothing;

-- Sara books for herself and her son (one phone, two patients).
insert into patients (id, clinic_id, contact_id, name, relation) values
  ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'Sara Khan', 'self'),
  ('00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'Ali Khan', 'child'),
  ('00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000022', 'Tom Ellis', 'self'),
  ('00000000-0000-4000-8000-000000000034', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000023', 'Grace Mbeki', 'self')
on conflict do nothing;

-- A few appointments on the next working day, so the dashboard isn't empty.
with day as (
  select d::date as d from generate_series(
    (now() at time zone 'Europe/London')::date, (now() at time zone 'Europe/London')::date + 6, interval '1 day') d
  where extract(isodow from d) < 6 order by d limit 1
)
insert into appointments (id, clinic_id, doctor_id, patient_id, starts_at, ends_at, source, send_whatsapp)
select v.id::uuid, '00000000-0000-4000-8000-000000000001', v.doctor::uuid, v.patient::uuid,
  (day.d + v.at) at time zone 'Europe/London', ((day.d + v.at) at time zone 'Europe/London') + interval '15 minutes', 'staff', false
from day, (values
  ('00000000-0000-4000-8000-000000000041', '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000031', time '09:30'),
  ('00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000033', time '11:00'),
  ('00000000-0000-4000-8000-000000000043', '00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000034', time '14:15')
) as v(id, doctor, patient, at)
on conflict do nothing;

-- Approved template names, so switching to WhatsApp only needs the number and token.
insert into wa_templates (clinic_id, purpose, name, language, approved) values
  ('00000000-0000-4000-8000-000000000001', 'reminder', 'appointment_reminder', 'en_GB', false),
  ('00000000-0000-4000-8000-000000000001', 'waitlist_offer', 'waitlist_slot_open', 'en_GB', false),
  ('00000000-0000-4000-8000-000000000001', 'staff_booking_confirm', 'booking_confirmation', 'en_GB', false)
on conflict do nothing;

-- Link the logins, if they exist.
insert into platform_admins (user_id) select id from auth.users where email = 'admin@floeai.dev' on conflict do nothing;
insert into clinic_members (clinic_id, user_id, role)
select '00000000-0000-4000-8000-000000000001', id, case email when 'owner@sunrise.test' then 'owner' else 'staff' end
from auth.users where email in ('owner@sunrise.test', 'staff@sunrise.test') on conflict do nothing;
