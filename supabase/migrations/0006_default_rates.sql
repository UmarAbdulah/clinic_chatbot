-- Meta's approximate per-message prices (USD). Editable in the FloeAI admin panel; needed even without demo data.
insert into message_rates (country, category, usd_per_message, effective_from) values
  ('GB', 'service', 0.0220, '2026-01-01'),
  ('GB', 'utility', 0.0220, '2026-01-01'),
  ('ZA', 'service', 0.0095, '2026-01-01'),
  ('ZA', 'utility', 0.0095, '2026-01-01')
on conflict (country, category, effective_from) do nothing;
