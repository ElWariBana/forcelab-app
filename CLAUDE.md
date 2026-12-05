# CLAUDE.md - ForceLab Architecture & Engineering Rules

## 1. Project Overview
ForceLab is a science-based, multi-tenant strength & hypertrophy SaaS web application (PWA-ready). It supports multiple periodization methodologies (Hybrid Bilbo + Heavy Strength, Pure Bilbo, Daily Undulating Periodization, Linear Progression) and includes a biomechanical audit & predictive analytics engine.

## 2. Tech Stack & Conventions
- **Framework:** Next.js 14+ (App Router), TypeScript (strict mode).
- **Styling:** Tailwind CSS + Shadcn/UI (Lucide icons). Mobile-first dark/clean gym UI.
- **Backend / Auth:** Supabase (`@supabase/ssr` + `@supabase/supabase-js`) with PostgreSQL and strict Row Level Security (RLS).
- **Language Rule:**
  - All code, file names, variables, TypeScript interfaces, database tables/columns, and git commits MUST be in **English**.
  - All user-facing UI text, labels, alerts, and fitness terminology MUST be in **Spanish** (Chilean/neutral Spanish).

## 3. Git Workflow Rules (strict Gitflow)
- **Never push directly to `main` or `develop`.** Every sprint, feature or fix is built on a short branch
  created from `develop`, with one of these prefixes: `feat/*`, `feature/*`, `fix/*`, `bugfix/*`,
  `hotfix/*`, `chore/*`, `docs/*`.
- **Flow:** push the branch -> the `Auto PR to develop` workflow opens a pull request into `develop` and
  enables auto-merge -> the quality and security checks run -> it merges into `develop`. `develop` is
  promoted to `main` through a separate pull request, by the Product Owner.
- **Commit Convention:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`).
- **Versioning:** each merged sprint gets a semantic version tag (`v0.3.0`, ...). Fixes get a patch bump.
- **Architect handoff protocol.** When a sprint closes, or after any structural change, update
  `docs/PROJECT_STATE.md` (`src/` tree, full Supabase schema and RLS policies, signatures of the
  scientific and Zod functions, test coverage, pending work) and write `docs/sprints/SPRINT_<N>_HANDOFF.md`
  with the technical detail for the Product Owner and the Architect to review.

## 4. Directory Structure
```text
/src
  /app
    /(auth)            # Login & Register pages
    /dashboard         # Main progress hub & routine overview
    /onboarding        # Initial profile, PR & methodology setup
    /goals             # Multi-exercise goal manager (create/edit/close, register official PR)
    /routine-builder   # Weekly routine builder with the live scientific audit panel (Sprint 3)
    /workout/[day]     # Active mobile-first gym logger; day = preset key or `routine-N` (custom routine)
  /components
    /ui                # Shadcn components
    /workout           # Rest timer, set logger cards, RIR selectors, recommendation card
    /routine           # Audit panel (MEV/MAV/MRV bars, joint and balance alerts)
  /lib
    /supabase          # client.ts, server.ts, middleware.ts
    /math
      e1rm.ts              # Hybrid e1RM calculator (Brzycki + high-rep dampening)
      progressionEngine.ts # Pure dual progression engine (see section 5)
    /progression           # Data + Spanish text around the engine (matching, messages, actions, analytics)
    /science-engine
      volumeAndRisk.ts     # Fractional weekly volume, MEV/MAV/MRV audit, joint overlap, antagonist balance
    /routines              # Routine model (templates, filters, conversions) and Supabase actions
    /presets
      defaultSplit.ts  # Pre-configured UP-X-P-P-L template
/supabase/migrations   # SQL migrations (documentation; run by hand in the Supabase editor)
/docs                  # FUTURE_IMPROVEMENTS.md: deferred ideas, review at project end
```

## 5. Database Tables (public schema, RLS on every table)
- `profiles`: extends `auth.users`; body weight and training start date.
- `training_methodologies`: public read catalog.
- `user_programs`: routine in `split_structure` (JSONB) plus the Sprint 1 main-lift PRs.
- `workout_logs` / `set_logs`: sessions and per-set telemetry (`set_category`, `bar_speed`, `calculated_e1rm`).
- `user_goals` (Sprint 2): one row per exercise goal. `progression_type` is one of
  `bilbo_cycle`, `heavy_blocks`, `double_progression`, `linear_progression`; also holds
  `muscle_group`, `starting/current/target_pr_kg`, `target_sets`, `rep_range_min/max`, `increment_step_kg`, `is_active`.
- `exercise_cycles` (Sprint 2): Bilbo ladders and 4-week heavy blocks per goal
  (`cycle_number`, `base_1rm_kg`, `current_prescribed_weight_kg`, `current_week_or_session`,
  `status`: `active` | `deload_recommended` | `pr_test_ready` | `completed`).

- `exercises_catalog` (Sprint 3): biomechanical profile per exercise (`category`, `equipment`, `primary_muscle`,
  `muscle_weights` JSONB, `joint_stress` JSONB, default rep range). Read-only for users.
- `user_routines` (Sprint 3): weekly routines; one active per user.
- `routine_exercises` (Sprint 3): exercises of a routine by `day_number` (1..7), `order_index`, `target_sets`, rep range.

## 5.1 Science Engine (`src/lib/science-engine/volumeAndRisk.ts`)
Pure functions. Fractional weekly sets per muscle = `target_sets x muscle_weights[muscle]`.
Status against MEV / MAV / MRV: `under_mev`, `optimal_mav`, `high_approaching_mrv`, `over_mrv`.
Joint overlap: two consecutive days (including day 7 -> day 1) that both hold an exercise with
`joint_stress >= 6` on the same joint. Antagonist balance alert above 1.4:1 (push/pull and quads/posterior).
The landmark numbers are constants in that file: change them there and update the tests.

## 6. Progression Engine (`src/lib/math/progressionEngine.ts`)
Pure functions (no I/O, no clock); Spanish text lives in `src/lib/progression/messages.ts`.
- `bilbo_cycle`: starts at `roundTo2_5(PR * 0.50)`; reps >= 15 and RIR >= 1 -> +2.5 kg and show the rep mark;
  reps < 15 -> status `pr_test_ready` ("fin de ciclo", rest 3-5 days, then pyramid test for +5 kg).
- `heavy_blocks`: week 1 77% 4x4, week 2 80% 5x3, week 3 83% 4x2, week 4 70% 3x3 (deload), rounded to 2.5 kg.
- `double_progression`: every set at `rep_range_max` with RIR >= 1 -> add `increment_step_kg`
  (2.5 kg barbells/machines, 1.25 kg dumbbells/cables) and restart at `rep_range_min`.
- `linear_progression`: target sets x `rep_range_max` completed -> +2.5 kg.
- Goals and sets are linked by normalized exercise name (`src/lib/progression/matching.ts`).
- Tests: `npm test` (Vitest). Every change to the engine needs a test.

## 7. Quality & Security Standards (ISO/IEC 25010 and DevSecOps)

These rules are mandatory. A change that breaks one of them is not done.

### 7.1 ISO/IEC 25010 product quality
The product is measured against the eight quality characteristics of ISO/IEC 25010:
functional suitability, performance efficiency, compatibility, usability, reliability,
security, maintainability and portability. The mapping to concrete controls and evidence
lives in `docs/ISO_25010_AND_SECURITY.md`; keep it up to date when a control changes.

### 7.2 Security rules (OWASP)
- **Validate every user input with Zod** (`src/lib/validation/schemas.ts`) before it reaches
  Supabase. Limits mirror the database (`numeric(5,2)`, CHECK constraints). New forms need a schema and tests.
- **Never use `dangerouslySetInnerHTML`.** Render user text as React text nodes only.
- **Strict RLS on every table.** A new table ships with `ENABLE ROW LEVEL SECURITY` and a policy
  scoped to `auth.uid()` in the same migration. Never use the service-role key in client code.
- **No hardcoded secrets.** Keys come from environment variables (`.env.local`, Vercel, GitHub Secrets).
  Only `NEXT_PUBLIC_*` values may reach the browser. `.env*` and `ApiKeys.txt` stay out of git.
- **Security headers live in `next.config.ts`** (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy,
  Permissions-Policy). Loosening one needs a written reason in `docs/ISO_25010_AND_SECURITY.md`.
- Server code validates the session with `supabase.auth.getUser()`, never with `getSession()` alone.

### 7.3 Testing rules
- **All mathematical and scientific logic has unit tests** (`src/lib/math/**`, validation, analytics).
  Tests for `src/lib/math` live in `src/lib/math/__tests__/`.
- Cover the edge cases of each rule: both sides of every threshold (e.g. 14 vs 15 Bilbo reps,
  RIR 0 vs 1, 10 vs 11 effective reps), invalid input and empty history.
- Coverage thresholds are enforced by `vitest.config.mts` (95% lines/functions/statements, 90% branches).
  Never lower a threshold to make a build pass.

### 7.4 Quality gates (CI: `.github/workflows/devsecops-ci.yml`)
Runs on every push to `main`, `develop` and the work branches (`feature/**`, `feat/**`, `bugfix/**`, `fix/**`,
`hotfix/**`, `chore/**`, `docs/**`) and on every pull request to `develop` and `main`.
All of these must pass locally before a commit:
`npm run lint`, `npm run typecheck`, `npm run test:coverage`, `npm run build`.
CI also runs `npm audit --audit-level=high`, gitleaks (secrets), Semgrep (SAST) and SonarCloud.