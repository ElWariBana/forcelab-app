-- ForceLab Sprint 3: starter data for public.exercises_catalog.
--
-- Run by hand in the Supabase SQL editor. It is idempotent: an exercise that
-- already exists (same name) is skipped, so running it twice is harmless.
--
-- muscle_weights: fraction of each set credited to a muscle (primary = 1.0,
--   synergists 0.25-0.5), keys limited to the muscles tracked by the volume engine:
--   chest, lats, upper_back, front_delt, side_delt, rear_delt, biceps, triceps,
--   quads, hamstrings, glutes, calves, abs.
-- joint_stress: 0-10 load on shoulder, elbow, lower_back, knee. An exercise
--   counts as heavy on a joint at 6 or more (see src/lib/science-engine/volumeAndRisk.ts).
--
-- The values are an editorial estimate to be reviewed by the Product Owner.

insert into public.exercises_catalog
  (name, category, equipment, primary_muscle, muscle_weights, joint_stress, default_rep_min, default_rep_max)
select v.name, v.category, v.equipment, v.primary_muscle, v.muscle_weights::jsonb, v.joint_stress::jsonb, v.rep_min, v.rep_max
from (values
  -- Chest and pressing
  ('Bench Press',            'compound',  'barbell',    'chest',      '{"chest":1,"front_delt":0.5,"triceps":0.5}',           '{"shoulder":7,"elbow":6,"lower_back":2,"knee":0}', 5, 10),
  ('Incline Dumbbell Press', 'compound',  'dumbbell',   'chest',      '{"chest":1,"front_delt":0.5,"triceps":0.5}',           '{"shoulder":6,"elbow":5,"lower_back":1,"knee":0}', 8, 12),
  ('Dip',                    'compound',  'bodyweight', 'chest',      '{"chest":1,"front_delt":0.5,"triceps":0.75}',          '{"shoulder":8,"elbow":7,"lower_back":1,"knee":0}', 8, 12),
  ('Cable Fly',              'isolation', 'cable',      'chest',      '{"chest":1,"front_delt":0.25}',                        '{"shoulder":4,"elbow":2,"lower_back":0,"knee":0}', 10, 15),
  -- Shoulders
  ('Overhead Press',         'compound',  'barbell',    'front_delt', '{"front_delt":1,"side_delt":0.5,"triceps":0.5,"chest":0.25}', '{"shoulder":8,"elbow":6,"lower_back":4,"knee":0}', 6, 10),
  ('Lateral Raise',          'isolation', 'dumbbell',   'side_delt',  '{"side_delt":1}',                                      '{"shoulder":4,"elbow":1,"lower_back":0,"knee":0}', 12, 20),
  ('Cable Lateral Raise',    'isolation', 'cable',      'side_delt',  '{"side_delt":1}',                                      '{"shoulder":3,"elbow":1,"lower_back":0,"knee":0}', 12, 20),
  ('Face Pull',              'isolation', 'cable',      'rear_delt',  '{"rear_delt":1,"upper_back":0.5}',                     '{"shoulder":3,"elbow":2,"lower_back":0,"knee":0}', 12, 20),
  -- Back
  ('Barbell Row',            'compound',  'barbell',    'upper_back', '{"upper_back":1,"lats":0.75,"rear_delt":0.5,"biceps":0.5}', '{"shoulder":4,"elbow":5,"lower_back":7,"knee":0}', 6, 10),
  ('Chest-Supported Row',    'compound',  'machine',    'upper_back', '{"upper_back":1,"lats":0.75,"rear_delt":0.5,"biceps":0.5}', '{"shoulder":3,"elbow":4,"lower_back":1,"knee":0}', 8, 12),
  ('Seated Cable Row',       'compound',  'cable',      'upper_back', '{"upper_back":1,"lats":0.75,"rear_delt":0.5,"biceps":0.5}', '{"shoulder":3,"elbow":4,"lower_back":3,"knee":0}', 8, 12),
  ('Lat Pulldown',           'compound',  'cable',      'lats',       '{"lats":1,"upper_back":0.5,"biceps":0.5}',             '{"shoulder":4,"elbow":5,"lower_back":0,"knee":0}', 8, 12),
  ('Pull-Up',                'compound',  'bodyweight', 'lats',       '{"lats":1,"upper_back":0.5,"biceps":0.75}',            '{"shoulder":5,"elbow":6,"lower_back":0,"knee":0}', 6, 10),
  -- Arms
  ('Triceps Pushdown',       'isolation', 'cable',      'triceps',    '{"triceps":1}',                                        '{"shoulder":1,"elbow":5,"lower_back":0,"knee":0}', 10, 15),
  ('Barbell Curl',           'isolation', 'barbell',    'biceps',     '{"biceps":1}',                                         '{"shoulder":1,"elbow":6,"lower_back":2,"knee":0}', 8, 12),
  ('Dumbbell Curl',          'isolation', 'dumbbell',   'biceps',     '{"biceps":1}',                                         '{"shoulder":1,"elbow":5,"lower_back":0,"knee":0}', 8, 12),
  -- Legs
  ('Back Squat',             'compound',  'barbell',    'quads',      '{"quads":1,"glutes":0.75,"hamstrings":0.25}',          '{"shoulder":1,"elbow":0,"lower_back":7,"knee":8}', 5, 8),
  ('Front Squat',            'compound',  'barbell',    'quads',      '{"quads":1,"glutes":0.5,"hamstrings":0.25}',           '{"shoulder":3,"elbow":1,"lower_back":5,"knee":8}', 6, 8),
  ('Leg Press',              'compound',  'machine',    'quads',      '{"quads":1,"glutes":0.5,"hamstrings":0.25}',           '{"shoulder":0,"elbow":0,"lower_back":2,"knee":6}', 10, 15),
  ('Romanian Deadlift',      'compound',  'barbell',    'hamstrings', '{"hamstrings":1,"glutes":0.75,"upper_back":0.25}',     '{"shoulder":1,"elbow":1,"lower_back":8,"knee":2}', 6, 10),
  ('Hip Thrust',             'compound',  'barbell',    'glutes',     '{"glutes":1,"hamstrings":0.25}',                       '{"shoulder":0,"elbow":0,"lower_back":3,"knee":2}', 8, 12),
  ('Leg Curl',               'isolation', 'machine',    'hamstrings', '{"hamstrings":1}',                                     '{"shoulder":0,"elbow":0,"lower_back":0,"knee":3}', 10, 15),
  ('Leg Extension',          'isolation', 'machine',    'quads',      '{"quads":1}',                                          '{"shoulder":0,"elbow":0,"lower_back":0,"knee":5}', 10, 15),
  ('Standing Calf Raise',    'isolation', 'machine',    'calves',     '{"calves":1}',                                         '{"shoulder":0,"elbow":0,"lower_back":1,"knee":1}', 10, 15),
  ('Seated Calf Raise',      'isolation', 'machine',    'calves',     '{"calves":1}',                                         '{"shoulder":0,"elbow":0,"lower_back":0,"knee":1}', 10, 15),
  -- Core
  ('Cable Crunch',           'isolation', 'cable',      'abs',        '{"abs":1}',                                            '{"shoulder":0,"elbow":0,"lower_back":2,"knee":0}', 10, 15)
) as v(name, category, equipment, primary_muscle, muscle_weights, joint_stress, rep_min, rep_max)
where not exists (select 1 from public.exercises_catalog c where lower(c.name) = lower(v.name));
