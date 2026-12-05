# Sprint 3 Handoff: Biomechanical Catalog and Volume Audit

For the Product Owner and the Architect. Companion to `docs/PROJECT_STATE.md`.

- **Branch:** `feat/sprint-3-biomechanical-auditor` -> `develop`
- **Version:** `v0.3.0` (tag after the merge)
- **Date:** 2026-12-05

## 1. What was delivered

| Block | Delivered |
| :--- | :--- |
| Gitflow | Rules in `CLAUDE.md` section 3; CI now runs on every work branch; `auto-pr-to-develop.yml` opens the PR and enables auto-merge |
| Science engine | `src/lib/science-engine/volumeAndRisk.ts`: fractional volume, MEV/MAV/MRV status, joint overlap (including day 7 -> 1), push/pull and quads/posterior balance |
| Types and Zod | Types for the three new tables; `routineExerciseSchema`, `routineSchema` |
| Routine layer | `src/lib/routines/`: templates, catalog filter, draft <-> database <-> logger conversions, safe save |
| UI | `/routine-builder` with templates, catalog search, per-day editing, live audit panel and "Iniciar Sesión" links; link in the dashboard; catalog picker in `/goals` |
| Logger | `/workout/routine-N` loads day N of the active custom routine |
| Seed | `supabase/seed/exercises_catalog.sql`: 26 exercises, idempotent |
| Docs | `PROJECT_STATE.md`, this file, `ISO_25010_AND_SECURITY.md` section 3.3 |

## 2. Engine decisions to review

1. **Landmarks are constants** (`VOLUME_LANDMARKS`), a practical reading of the published
   Israetel / Schoenfeld / Pelland ranges. They are not measurements. Tuning them is a
   one-file change plus tests. Front delts, glutes and abs have `MEV = 0` because the other
   lifts cover them; a plan with zero direct work is not flagged for those.
2. **Status boundaries:** `< MEV` under; `MEV` up to and including the top of the MAV
   range optimal; above it up to and including `MRV` high; above `MRV` over. The brief
   named `MAV_MIN` as a landmark; it is stored and displayed but does not change the
   status, because the four requested states leave no room for "between MEV and MAV min".
3. **Joint overlap** needs a heavy exercise (`joint_stress >= 6`) on the same joint in both
   consecutive days. "Accumulate" was read as "at least one such exercise per day",
   not as a sum of stress across exercises. A day with no exercises breaks the chain.
4. **Balance** compares the larger side to the smaller one and alerts above `1.4 : 1`
   (exactly 1.4 does not alert). One side at zero gives a separate message instead of a ratio.
   Push = chest + front/side delts + triceps; pull = lats + upper back + rear delts + biceps;
   posterior = hamstrings + glutes.

## 3. Things that differ from the brief, and why

- **"Wait for the Product Owner's approval" is not guaranteed.** GitHub does not let an
  author approve their own pull request, and `develop` currently requires a pull request
  with **zero** approvals and **no status checks**. With that setup `gh pr merge --auto`
  merges as soon as the PR is mergeable, **before the CI finishes**. The workflow is written
  as requested; the protection that makes it safe is a separate setting
  (`docs/ISO_25010_AND_SECURITY.md` section 3.3). It was not changed here because it is
  repository configuration, not code.
- **Pull requests opened by `GITHUB_TOKEN` do not trigger the `pull_request` event** of other
  workflows. The branch's own `push` run does execute the CI, so checks exist, but they are
  attached to the commit, not to a `pull_request` run. If the required checks do not show up
  on the PR, switch `gh pr create` to a personal access token.
- **Squash merge**, as requested, loses the per-commit history on `develop`. The earlier
  sprints used merge commits.
- **Catalog and routine tables were not read.** The three tables were described in the
  brief; no `CREATE TABLE` or policy SQL was provided and the database was not reachable
  from the development machine. Types, queries and the seed follow the described columns.

## 4. How it works

- **Routine flow:** the builder keeps a draft in memory. Every change recomputes the audit
  (`auditRoutine(toPlanned(draft, catalog))`) with no network call. Save is explicit.
- **Start a session:** the links appear only when the routine is saved and unchanged. The
  logger resolves `routine-N` on the server from the saved routine, so it can never show
  exercises the user has not saved.
- **Custom days use the hypertrophy set category** and a target RIR of 2. Goals
  (`user_goals`) still drive load recommendations by exercise-name match, so a goal named
  like a catalog exercise produces a recommendation inside a custom day too.
- **Protected routes:** `/goals` and `/routine-builder` were added to the proxy matcher and
  `PROTECTED_PREFIXES`. `/goals` was previously guarded only by its page-level check.

## 5. Verification

| Check | Result |
| :--- | :--- |
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | 0 errors |
| `npm run test:coverage` | 415 tests pass; 99.17% statements, 95.32% branches, 99.46% functions, 99.80% lines |
| `npm run build` | Compiles; `/routine-builder` listed as a partial-prerender route |
| Workflows | YAML parses; **not** checked with `actionlint` (could not be installed) |
| Browser | **Not tested.** No browser or Supabase connection was available |

## 6. What the Product Owner must do

1. Run `supabase/seed/exercises_catalog.sql` if `exercises_catalog` is empty.
2. Confirm the RLS on the three new tables (query in `PROJECT_STATE.md` section 2.1).
3. Enable required status checks on `develop`, or the auto-merge will not wait for the CI.
4. Open `/routine-builder`, load each template, save, and press "Iniciar Sesión" on one day.
5. Review the catalog's `muscle_weights` / `joint_stress` and the landmark constants.

## 7. Known gaps

- Only the Sprint 3 components (`RoutineBuilder`, `AuditPanel`, `GoalForm`) are rendered by tests.
  `WorkoutLogger`, `OnboardingForm` and the server pages are still untested.
- Catalog exercises are matched to goals and set logs by name, not id (`FUTURE_IMPROVEMENTS.md` #2).
- A template slot whose exercise is missing from the catalog is skipped and reported, not created.
- The seed uses English exercise names; the UI shows them as stored.
