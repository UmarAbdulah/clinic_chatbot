-- Set when Meta rejects the clinic's access token (error 190); shown as a red banner.
alter table clinics add column wa_token_invalid boolean not null default false;
