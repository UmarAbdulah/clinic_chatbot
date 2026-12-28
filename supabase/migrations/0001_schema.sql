-- FloeAI Clinic Automation — core schema
create extension if not exists pgcrypto;

create table clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  country text not null default 'GB' check (country in ('GB', 'ZA')),
  timezone text not null default 'Europe/London',
  address text,
  phone text,
  channel_mode text not null default 'simulator' check (channel_mode in ('simulator', 'whatsapp')),
  wa_phone_number_id text unique,
  wa_business_account_id text,
  wa_access_token_encrypted text,
  reminder_offsets_minutes int[] not null default '{1440,120}',
  waitlist_offer_cutoff_minutes int not null default 60,
  waitlist_max_recipients int not null default 10,
  booking_horizon_days int not null default 14,
  info jsonb not null default '{}'::jsonb,
  message_retention_days int not null default 365,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table clinic_members (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  unique (clinic_id, user_id)
);

create table platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table doctors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  specialty text,
  slot_minutes int not null default 15 check (slot_minutes between 5 and 240),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on doctors (clinic_id);

create table doctor_hours (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  doctor_id uuid not null references doctors(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  created_at timestamptz not null default now()
);
create index on doctor_hours (doctor_id);

create table doctor_time_off (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  doctor_id uuid not null references doctors(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  reason text,
  created_at timestamptz not null default now()
);
create index on doctor_time_off (doctor_id, starts_at);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  phone text not null,
  display_name text,
  wa_consent boolean not null default false,
  wa_consent_source text check (wa_consent_source in ('inbound_message', 'staff_ticked')),
  wa_consent_at timestamptz,
  opted_out boolean not null default false,
  opted_out_at timestamptz,
  is_simulator boolean not null default false,
  created_at timestamptz not null default now(),
  unique (clinic_id, phone)
);

create table patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  name text not null,
  relation text not null default 'self' check (relation in ('self', 'parent', 'child', 'spouse', 'other')),
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index on patients (contact_id);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  doctor_id uuid not null references doctors(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'confirmed', 'cancelled', 'completed', 'no_show')),
  source text not null check (source in ('whatsapp', 'staff', 'waitlist', 'simulator')),
  send_whatsapp boolean not null default true,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('patient', 'staff')),
  created_at timestamptz not null default now()
);
create unique index appointments_no_double_booking on appointments (doctor_id, starts_at)
  where status in ('booked', 'confirmed');
create index on appointments (clinic_id, starts_at);
create index on appointments (patient_id);

create table waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  doctor_id uuid references doctors(id) on delete cascade,
  specialty text, -- set for "Any <specialty>" waiters (doctor_id null)
  preferred_date date,
  status text not null default 'waiting' check (status in ('waiting', 'fulfilled', 'cancelled', 'expired')),
  -- clock_timestamp so "first come, first served" order is exact even within one transaction
  created_at timestamptz not null default clock_timestamp()
);
create index on waitlist_entries (clinic_id, status);

create table slot_offers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  doctor_id uuid not null references doctors(id) on delete cascade,
  starts_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'claimed', 'expired')),
  claimed_by_patient_id uuid references patients(id) on delete set null,
  claimed_appointment_id uuid references appointments(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on slot_offers (clinic_id, status);

create table slot_offer_recipients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  offer_id uuid not null references slot_offers(id) on delete cascade,
  waitlist_entry_id uuid not null references waitlist_entries(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  sent_at timestamptz,
  response text check (response in ('yes', 'late')),
  created_at timestamptz not null default now(),
  unique (offer_id, contact_id)
);

create table reminders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  appointment_id uuid not null references appointments(id) on delete cascade,
  offset_minutes int not null,
  send_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'skipped', 'failed')),
  created_at timestamptz not null default now(),
  unique (appointment_id, offset_minutes)
);
create index on reminders (status, send_at);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  state jsonb not null default '{"step":"idle"}'::jsonb,
  last_inbound_at timestamptz,
  needs_staff boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (clinic_id, contact_id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  channel text not null check (channel in ('whatsapp', 'simulator')),
  wa_message_id text,
  type text not null,
  body jsonb,
  status text check (status in ('sent', 'delivered', 'read', 'failed')),
  pricing_category text,
  billable boolean,
  created_at timestamptz not null default now()
);
create unique index messages_wa_message_id_key on messages (wa_message_id) where wa_message_id is not null;
create index on messages (clinic_id, contact_id, created_at);

create table wa_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  purpose text not null check (purpose in ('reminder', 'waitlist_offer', 'staff_booking_confirm')),
  name text not null,
  language text not null default 'en_GB',
  approved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (clinic_id, purpose)
);

create table message_rates (
  id uuid primary key default gen_random_uuid(),
  country text not null check (country in ('GB', 'ZA')),
  category text not null check (category in ('service', 'utility', 'marketing', 'authentication')),
  usd_per_message numeric(10, 5) not null,
  effective_from date not null,
  created_at timestamptz not null default now(),
  unique (country, category, effective_from)
);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target text,
  created_at timestamptz not null default now()
);
create index on audit_log (clinic_id, created_at);
