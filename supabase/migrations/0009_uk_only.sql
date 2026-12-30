-- The product is for UK clinics only. This fails, on purpose, if a non-UK clinic exists:
-- move or remove that clinic by hand first, rather than have a migration delete it.
delete from message_rates where country <> 'GB';

alter table clinics drop constraint clinics_country_check;
alter table clinics add constraint clinics_country_check check (country = 'GB');

alter table message_rates drop constraint message_rates_country_check;
alter table message_rates add constraint message_rates_country_check check (country = 'GB');
