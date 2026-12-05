# ForceLab: Project State

Snapshot for the Product Owner and the Architect. Rewritten at the close of every
sprint (see the handoff protocol in `CLAUDE.md`, section 3).

- **As of:** Sprint 3 close, 2026-12-05
- **Branch:** `feat/sprint-3-biomechanical-auditor` (target: `develop`)
- **Planned tag:** `v0.3.0`
- **Stack:** Next.js 16 (App Router, Cache Components), React 19, TypeScript strict,
  Tailwind v4, Shadcn/UI, Supabase (Auth + Postgres + RLS), Vercel, Vitest, Zod 4.

Legend for the schema: **Verified** = read from a migration or `CREATE TABLE`
supplied by the Product Owner. **Inferred** = reconstructed from the columns the
code reads and writes; confirm it against the live database.

---

## 1. Directory tree of `src/` (without Shadcn primitives)

```text
src/
  proxy.ts                          Route protection entry (Next.js 16 "proxy")
  app/
    layout.tsx, page.tsx, globals.css
    (auth)/  AuthForm.tsx, login/page.tsx, register/page.tsx
    onboarding/  layout.tsx, page.tsx, OnboardingForm.tsx
    dashboard/  layout.tsx, page.tsx, EvolutionChart.tsx, GoalSummaryCard.tsx, SignOutButton.tsx
    goals/  layout.tsx, page.tsx, GoalsManager.tsx, GoalForm.tsx          (catalog picker: Sprint 3)
    routine-builder/  layout.tsx, page.tsx, RoutineBuilder.tsx            (Sprint 3)
    workout/  layout.tsx, [day]/page.tsx, [day]/WorkoutLogger.tsx         (day = preset key | routine-N)
  components/
    ui/                             Shadcn primitives
    workout/  RecommendationCard.tsx, RestTimer.tsx, ScaleSelector.tsx
    routine/  AuditPanel.tsx                                              (Sprint 3)
  lib/
    types.ts                        Row types for every table
    utils.ts
    supabase/  client.ts, server.ts, middleware.ts
    math/  e1rm.ts, progressionEngine.ts
    progression/  analytics.ts, goalActions.ts, matching.ts, messages.ts, recommendations.ts
    science-engine/  volumeAndRisk.ts                                     (Sprint 3)
    routines/  model.ts, routineActions.ts                                (Sprint 3)
    presets/  defaultSplit.ts
    validation/  schemas.ts
    security/__tests__/  nextConfig.test.ts
    **/__tests__/                   Unit tests next to each module
```

Other repository files that matter: `CLAUDE.md`, `next.config.ts` (security headers),
`vitest.config.mts`, `sonar-project.properties`, `.github/workflows/devsecops-ci.yml`,
`.github/workflows/auto-pr-to-develop.yml`, `supabase/migrations/`, `supabase/seed/`,
`docs/`.

---

## 2. Supabase schema (public) and RLS

Every table has `ENABLE ROW LEVEL SECURITY`. Policies are scoped to `auth.uid()`.

| Table | Purpose | Key columns | Status |
| :--- | :--- | :--- | :--- |
| `profiles` | Extends `auth.users` | `id` (= auth user), `bodyweight_kg`, `training_start_date` | Verified (Sprint 1 SQL) |
| `training_methodologies` | Public catalog | `id`, `slug`, `name`, `description`, `default_config` | Verified |
| `user_programs` | Active program and main-lift PRs | `id`, `user_id`, `methodology_id`, `program_name`, `is_active`, `split_structure` JSONB NOT NULL, `main_lift_name`, `starting_pr_kg`, `current_pr_kg`, `target_pr_kg` | Verified |
| `workout_logs` | One row per session | `id`, `user_id`, `program_id`, `day_label`, `session_date` | Verified |
| `set_logs` | One row per set | `id`, `workout_id`, `user_id`, `exercise_name`, `set_number`, `weight_kg`, `reps`, `set_category` (enum, required), `rir` (0-5), `bar_speed` (explosive/fast/moderate/grind), `calculated_e1rm` numeric(5,2) | Verified |
| `user_goals` | One goal per exercise (Sprint 2) | `progression_type`, `muscle_group`, `starting/current/target_pr_kg`, `target_sets`, `rep_range_min/max`, `increment_step_kg`, `is_active` | Verified (Sprint 2 SQL) |
| `exercise_cycles` | Bilbo ladders and heavy blocks (Sprint 2) | `goal_id`, `cycle_number`, `base_1rm_kg`, `current_prescribed_weight_kg`, `current_week_or_session`, `status` | Verified (Sprint 2 SQL) |
| `exercises_catalog` | Biomechanical catalog (Sprint 3) | `id` uuid, `name`, `category` (compound/isolation/explosive), `equipment` (barbell/dumbbell/machine/cable/bodyweight), `primary_muscle`, `muscle_weights` JSONB, `joint_stress` JSONB, `default_rep_min`, `default_rep_max` | **Inferred** from the Sprint 3 brief; the SQL was not supplied |
| `user_routines` | Weekly routines (Sprint 3) | `id`, `user_id`, `name`, `days_per_week`, `is_active` | **Inferred** |
| `routine_exercises` | Exercises of a routine (Sprint 3) | `id`, `user_id`, `routine_id`, `exercise_id`, `day_number` 1..7, `day_label`, `order_index`, `target_sets`, `rep_range_min`, `rep_range_max` | **Inferred** |

### 2.1 RLS the application depends on

| Table | Needed policy |
| :--- | :--- |
| `exercises_catalog` | `SELECT` for authenticated users; no write access for users |
| `user_routines` | `SELECT/INSERT/UPDATE/DELETE` where `user_id = auth.uid()` |
| `routine_exercises` | Same, on `user_id = auth.uid()` |
| Sprint 1 and 2 tables | `user_id = auth.uid()` (or `id = auth.uid()` on `profiles`) |

The Sprint 3 policies were reported as active by the Product Owner but were **not
read by the developer**. Verify with:

```sql
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('exercises_catalog', 'user_routines', 'routine_exercises');
```

`routine_exercises.routine_id` should also be checked: nothing in the application
stops a user from inserting a row with a `routine_id` that belongs to someone else
unless the policy checks it (the insert policy `WITH CHECK` should require both
`user_id = auth.uid()` and that the routine belongs to the same user).

---

## 3. Scientific and validation function signatures

### 3.1 `src/lib/science-engine/volumeAndRisk.ts` (Sprint 3, pure)

```ts
calculateWeeklyVolume(planned: PlannedExercise[]): Record<Muscle, number>
classifyVolume(muscle: Muscle, volume: number): VolumeStatus
  // under_mev | optimal_mav | high_approaching_mrv | over_mrv
auditVolume(volumes: Record<Muscle, number>): MuscleAudit[]
detectJointOverlaps(planned: PlannedExercise[]): JointOverlapAlert[]
auditBalance(volumes: Record<Muscle, number>): BalanceAudit[]   // push/pull, quads/posterior
auditRoutine(planned: PlannedExercise[]): RoutineAudit

interface PlannedExercise {
  name: string; dayNumber: number; targetSets: number;
  muscleWeights: Record<string, unknown>; jointStress: Record<string, unknown>;
}
JOINT_STRESS_THRESHOLD = 6      BALANCE_RATIO_LIMIT = 1.4
```

Classification: `< MEV` under; `MEV..MAV max` optimal; `> MAV max .. MRV` high; `> MRV` over.

### 3.2 `src/lib/math/` (Sprint 1 and 2, unchanged)

```ts
calculateE1rm({ weightKg, reps, rir }): number | null          // hybrid Brzycki + high-rep damping
brzycki(weightKg, effectiveReps): number
loadForPercent(oneRmKg, fraction): number                       // rounded to 2.5 kg
prescribeBilbo / prescribeHeavyBlock / prescribeDoubleProgression / prescribeLinear
usesCycles(type): boolean
```

### 3.3 Zod schemas (`src/lib/validation/schemas.ts`)

`exerciseNameSchema`, `profileSchema`, `onboardingSchema`, `goalSchema`, `newPrSchema(current)`,
`setLogSchema`, `setDraftSchema`, and, new in Sprint 3:

```ts
routineExerciseSchema  // exerciseId uuid, dayNumber 1..7, dayLabel <=40, orderIndex 0..49,
                       // targetSets 1..10, repRangeMin/Max 1..50 with max >= min
routineSchema          // name <=60 (no markup), 1..60 exercises, no repeated exercise on a day
MAX_ROUTINE_EXERCISES = 60
```

### 3.4 `src/lib/routines/`

```ts
// model.ts (pure)
ROUTINE_TEMPLATES, applyTemplate(template, catalog), filterCatalog(catalog, filter),
toPlanned(draft, catalog), toPresetDay(dayNumber, rows, catalog), draftFromRows(rows),
routineDayKey(n) / parseRoutineDayKey(key), muscleGroupFor(primaryMuscle)
// routineActions.ts (Supabase)
loadCatalog(supabase), loadActiveRoutine(supabase, userId),
saveRoutine(supabase, userId, replaceRoutineId, name, draft)
```

`saveRoutine` writes the new routine inactive, then its exercises, then swaps the
active flag, then removes the replaced routine. A failure in the middle rolls the
new rows back and leaves the previous routine untouched.

---

## 4. Tests and coverage

| Metric | Value | Threshold |
| :--- | :--- | :--- |
| Test files | 16 | |
| Tests | 415 | |
| Statements | 99.17% | 95% |
| Branches | 95.32% | 90% |
| Functions | 99.46% | 95% |
| Lines | 99.80% | 95% |

Measured: `src/lib/math`, `src/lib/validation`, `src/lib/science-engine`,
`src/lib/routines`, `src/lib/progression/{analytics,matching,goalActions}.ts`, `next.config.ts`, and since
Sprint 3 the components `RoutineBuilder`, `AuditPanel` and `GoalForm` (jsdom + Testing Library,
opt in per file with a `// @vitest-environment jsdom` comment).
**Not measured:** server pages, `WorkoutLogger`, `OnboardingForm`, the auth forms, `EvolutionChart`.

---

## 5. Pending work

| Item | Notes |
| :--- | :--- |
| Enable required status checks on `develop` | Without them `gh pr merge --auto` merges immediately. See `docs/ISO_25010_AND_SECURITY.md` 3.3 |
| Run `supabase/seed/exercises_catalog.sql` | The catalog may be empty; the builder shows a notice when it is |
| Review catalog and landmark values | `muscle_weights`, `joint_stress` and the MEV/MAV/MRV constants are an editorial estimate |
| Browser check of `/routine-builder` and the CSP | Not done: no browser session was available |
| Extend component tests | `WorkoutLogger`, `OnboardingForm`, auth forms (the Sprint 3 components are covered) |
| Link goals to catalog exercises by id | `FUTURE_IMPROVEMENTS.md` #2 (still name matching) |
| `actionlint` on the new workflows | Only a YAML parse was possible in Sprint 3 |
| Sprint 4 | Not specified yet |
