-- =====================================================================
-- OT CARE – HOSPITAL MIRI
-- Migration 004: reference data (required) — the seven OT disciplines
-- and default settings. Contains NO patient data.
-- =====================================================================

insert into public.disciplines (code, name_en, name_ms, description, color, icon, sort_order) values
  ('PEDIATRIC',      'Pediatric',      'Pediatrik',             'Paediatric occupational therapy',              '#257de0', 'Baby',        1),
  ('PSYCHIATRIC',    'Psychiatric',    'Psikiatrik',            'Mental health occupational therapy',           '#f47230', 'Brain',       2),
  ('ORTHOPAEDIC',    'Orthopaedic',    'Ortho',                 'Orthopaedic and hand therapy',                 '#00b894', 'Bone',        3),
  ('MEDICAL',        'Medical',        'Medikal',               'Medical / neurological rehabilitation',        '#f2a600', 'Stethoscope', 4),
  ('SURGICAL',       'Surgical',       'Surgical',              'Post-surgical rehabilitation',                 '#ee7fac', 'Scissors',    5),
  ('RETURN_TO_WORK', 'Return to Work', 'Kembali Bekerja',       'Vocational Rehabilitation',                    '#008a17', 'Briefcase',   6),
  ('RETURN_TO_DRIVE','Return to Drive','Kembali Memandu',       'Driving Rehabilitation',                       '#6a4ce2', 'Car',         7)
on conflict (code) do nothing;

insert into public.settings (key, value, description) values
  ('operating_hours',       '{"start":"08:00","end":"17:00"}',                       'Daily clinic operating hours (Asia/Kuching)'),
  ('working_days',          '[1,2,3,4,5]',                                            'ISO weekdays the unit operates (1 = Monday)'),
  ('slot_minutes',          '30',                                                     'Time-slot granularity in the daily schedule'),
  ('default_duration',      '{"individual":45,"group":60}',                          'Default appointment duration in minutes'),
  ('unit_name',             '"OCCUPATIONAL THERAPY UNIT"',                           'Department name printed on reports'),
  ('hospital_name',         '"HOSPITAL MIRI"',                                       'Hospital name printed on reports')
on conflict (key) do nothing;
