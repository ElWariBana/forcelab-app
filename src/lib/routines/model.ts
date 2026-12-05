/**
 * Pure routine model (Sprint 3): templates, catalog filters and the conversions
 * between a routine draft, the science engine and the workout logger.
 * No I/O. Spanish text is user-facing, identifiers are English.
 */

import type { PresetDay, PresetExercise } from "@/lib/presets/defaultSplit";
import type { PlannedExercise } from "@/lib/science-engine/volumeAndRisk";
import { normalizeName } from "@/lib/progression/matching";
import type { Equipment, ExerciseCatalogItem, MuscleGroup, RoutineExercise } from "@/lib/types";

// ---------------------------------------------------------------------------
// Draft
// ---------------------------------------------------------------------------

/** One exercise of the routine being edited. `key` is a client-only React key. */
export interface DraftExercise {
  key: string;
  exerciseId: string;
  dayNumber: number;
  dayLabel: string;
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
}

export const DAY_NUMBERS = [1, 2, 3, 4, 5, 6, 7] as const;

/** URL key used by `/workout/[day]` for a day of the custom routine. */
export function routineDayKey(dayNumber: number): string {
  return `routine-${dayNumber}`;
}

/** Inverse of `routineDayKey`; null when the key is not a routine day. */
export function parseRoutineDayKey(key: string): number | null {
  const match = /^routine-([1-7])$/.exec(key);
  return match ? Number(match[1]) : null;
}

export function defaultDayLabel(dayNumber: number): string {
  return `Día ${dayNumber}`;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

interface TemplateExercise {
  /** Catalog names accepted for this slot (first match wins). */
  names: string[];
  sets: number;
  repMin: number;
  repMax: number;
}

interface TemplateDay {
  dayNumber: number;
  label: string;
  exercises: TemplateExercise[];
}

export interface RoutineTemplate {
  slug: string;
  name: string;
  description: string;
  days: TemplateDay[];
}

const ex = (names: string | string[], sets: number, repMin: number, repMax: number): TemplateExercise => ({
  names: Array.isArray(names) ? names : [names],
  sets,
  repMin,
  repMax,
});

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    slug: "up-x-p-p-l",
    name: "UP-X-P-P-L (6 días)",
    description: "Upper, Lower, descanso, Push, Push pesado, Pull y Leg.",
    days: [
      {
        dayNumber: 1,
        label: "Upper",
        exercises: [
          ex("Incline Dumbbell Press", 3, 8, 12),
          ex(["Chest-Supported Row", "Seated Cable Row"], 3, 8, 12),
          ex("Overhead Press", 3, 6, 10),
          ex("Lat Pulldown", 3, 8, 12),
          ex("Cable Lateral Raise", 3, 12, 15),
        ],
      },
      {
        dayNumber: 2,
        label: "Lower",
        exercises: [
          ex("Back Squat", 4, 6, 8),
          ex("Romanian Deadlift", 3, 8, 10),
          ex("Leg Press", 3, 10, 12),
          ex("Standing Calf Raise", 4, 10, 15),
        ],
      },
      {
        dayNumber: 4,
        label: "Push 1",
        exercises: [
          ex("Bench Press", 3, 8, 12),
          ex("Dip", 3, 8, 12),
          ex(["Triceps Pushdown", "Cable Triceps Pushdown"], 3, 10, 15),
        ],
      },
      {
        dayNumber: 5,
        label: "Push 2",
        exercises: [
          ex("Bench Press", 4, 2, 4),
          ex("Incline Dumbbell Press", 3, 6, 10),
          ex(["Lateral Raise", "Dumbbell Lateral Raise"], 3, 12, 15),
        ],
      },
      {
        dayNumber: 6,
        label: "Pull",
        exercises: [
          ex("Barbell Row", 4, 6, 10),
          ex("Pull-Up", 3, 6, 10),
          ex("Face Pull", 3, 12, 20),
          ex("Barbell Curl", 3, 8, 12),
        ],
      },
      {
        dayNumber: 7,
        label: "Leg",
        exercises: [
          ex("Front Squat", 3, 6, 8),
          ex("Hip Thrust", 3, 8, 12),
          ex("Leg Curl", 3, 10, 12),
          ex("Seated Calf Raise", 4, 10, 15),
        ],
      },
    ],
  },
  {
    slug: "ppl-6",
    name: "Push / Pull / Legs (6 días)",
    description: "Empuje, tracción y piernas, dos veces por semana.",
    days: [1, 4].flatMap((start, round) => [
      {
        dayNumber: start,
        label: `Push ${round + 1}`,
        exercises: [
          ex("Bench Press", 3, 6, 10),
          ex("Overhead Press", 3, 8, 12),
          ex(["Lateral Raise", "Cable Lateral Raise"], 3, 12, 15),
          ex(["Triceps Pushdown", "Cable Triceps Pushdown"], 3, 10, 15),
        ],
      },
      {
        dayNumber: start + 1,
        label: `Pull ${round + 1}`,
        exercises: [
          ex("Barbell Row", 3, 6, 10),
          ex("Lat Pulldown", 3, 8, 12),
          ex("Face Pull", 3, 12, 20),
          ex("Barbell Curl", 3, 8, 12),
        ],
      },
      {
        dayNumber: start + 2,
        label: `Legs ${round + 1}`,
        exercises: [
          ex("Back Squat", 4, 6, 8),
          ex("Romanian Deadlift", 3, 8, 10),
          ex("Leg Curl", 3, 10, 12),
          ex("Standing Calf Raise", 4, 10, 15),
        ],
      },
    ]),
  },
  {
    slug: "upper-lower-4",
    name: "Upper / Lower (4 días)",
    description: "Tren superior e inferior, dos veces por semana.",
    days: [1, 4].flatMap((start, round) => [
      {
        dayNumber: start,
        label: `Upper ${round + 1}`,
        exercises: [
          ex("Bench Press", 3, 6, 10),
          ex("Barbell Row", 3, 6, 10),
          ex("Overhead Press", 3, 8, 12),
          ex("Lat Pulldown", 3, 8, 12),
          ex("Barbell Curl", 2, 8, 12),
          ex(["Triceps Pushdown", "Cable Triceps Pushdown"], 2, 10, 15),
        ],
      },
      {
        dayNumber: start + 1,
        label: `Lower ${round + 1}`,
        exercises: [
          ex("Back Squat", 4, 6, 8),
          ex("Romanian Deadlift", 3, 8, 10),
          ex("Leg Curl", 3, 10, 12),
          ex("Standing Calf Raise", 4, 10, 15),
        ],
      },
    ]),
  },
];

export interface AppliedTemplate {
  exercises: DraftExercise[];
  /** Template slots whose exercise is not in the user's catalog. */
  missing: string[];
}

/**
 * Fills a draft from a template using the catalog. A slot whose exercise is
 * missing from the catalog is skipped and reported instead of failing the whole template.
 */
export function applyTemplate(template: RoutineTemplate, catalog: ExerciseCatalogItem[]): AppliedTemplate {
  const byName = new Map(catalog.map((c) => [normalizeName(c.name), c]));
  const exercises: DraftExercise[] = [];
  const missing: string[] = [];

  for (const day of template.days) {
    day.exercises.forEach((slot, index) => {
      const found = slot.names.map((n) => byName.get(normalizeName(n))).find(Boolean);
      if (!found) {
        missing.push(slot.names[0]);
        return;
      }
      exercises.push({
        key: `${template.slug}-${day.dayNumber}-${index}`,
        exerciseId: found.id,
        dayNumber: day.dayNumber,
        dayLabel: day.label,
        targetSets: slot.sets,
        repRangeMin: slot.repMin,
        repRangeMax: slot.repMax,
      });
    });
  }
  return { exercises, missing: [...new Set(missing)] };
}

// ---------------------------------------------------------------------------
// Catalog filters
// ---------------------------------------------------------------------------

export interface CatalogFilter {
  query: string;
  /** Muscle key (`chest`, `lats`...) or "" for any. */
  muscle: string;
  equipment: Equipment | "";
}

export function filterCatalog(catalog: ExerciseCatalogItem[], filter: CatalogFilter): ExerciseCatalogItem[] {
  const query = normalizeName(filter.query);
  return catalog.filter((item) => {
    if (filter.equipment && item.equipment !== filter.equipment) return false;
    if (filter.muscle && item.primary_muscle !== filter.muscle) return false;
    if (query && !normalizeName(item.name).includes(query)) return false;
    return true;
  });
}

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barbell: "Barra",
  dumbbell: "Mancuernas",
  machine: "Máquina",
  cable: "Polea",
  bodyweight: "Peso corporal",
};

/** Maps a catalog muscle to the coarse goal muscle group; null when it has no equivalent. */
export function muscleGroupFor(primaryMuscle: string): MuscleGroup | null {
  switch (primaryMuscle) {
    case "chest":
      return "chest";
    case "lats":
    case "upper_back":
      return "back";
    case "front_delt":
    case "side_delt":
    case "rear_delt":
      return "shoulders";
    case "biceps":
    case "triceps":
      return "arms";
    case "quads":
    case "hamstrings":
    case "glutes":
    case "calves":
      return "legs";
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Conversions
// ---------------------------------------------------------------------------

/** Rows read from `routine_exercises`, as editable draft rows. */
export function draftFromRows(rows: RoutineExercise[]): DraftExercise[] {
  return rows.map((r) => ({
    key: r.id,
    exerciseId: r.exercise_id,
    dayNumber: r.day_number,
    dayLabel: r.day_label ?? "",
    targetSets: r.target_sets,
    repRangeMin: r.rep_range_min,
    repRangeMax: r.rep_range_max,
  }));
}

/** Draft rows joined with the catalog; rows whose exercise is unknown are dropped. */
export function toPlanned(draft: DraftExercise[], catalog: ExerciseCatalogItem[]): PlannedExercise[] {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const planned: PlannedExercise[] = [];
  for (const d of draft) {
    const item = byId.get(d.exerciseId);
    if (!item) continue;
    planned.push({
      name: item.name,
      dayNumber: d.dayNumber,
      targetSets: d.targetSets,
      muscleWeights: item.muscle_weights ?? {},
      jointStress: item.joint_stress ?? {},
    });
  }
  return planned;
}

/** Day numbers that have at least one exercise, ascending. */
export function trainingDays(draft: DraftExercise[]): number[] {
  return [...new Set(draft.map((d) => d.dayNumber))].sort((a, b) => a - b);
}

/** Label of a day: the first non-empty label among its rows, else "Día N". */
export function labelOfDay(draft: DraftExercise[], dayNumber: number): string {
  const row = draft.find((d) => d.dayNumber === dayNumber && d.dayLabel.trim() !== "");
  return row ? row.dayLabel.trim() : defaultDayLabel(dayNumber);
}

/**
 * Builds the logger's day for a routine day. The logger keys everything by
 * exercise name, so two entries of the same exercise on one day are merged by
 * the validation (no duplicates per day) and never reach this function.
 */
export function toPresetDay(
  dayNumber: number,
  rows: Array<Pick<DraftExercise, "exerciseId" | "targetSets" | "repRangeMin" | "repRangeMax" | "dayLabel">>,
  catalog: ExerciseCatalogItem[],
): PresetDay | null {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const exercises: PresetExercise[] = [];
  for (const row of rows) {
    const item = byId.get(row.exerciseId);
    if (!item) continue;
    exercises.push({
      name: item.name,
      label: item.name,
      scheme: { sets: row.targetSets, reps: `${row.repRangeMin}-${row.repRangeMax}`, targetRir: 2 },
    });
  }
  if (exercises.length === 0) return null;

  const label = rows.find((r) => r.dayLabel.trim() !== "")?.dayLabel.trim() ?? defaultDayLabel(dayNumber);
  return {
    key: routineDayKey(dayNumber),
    order: dayNumber,
    type: "custom",
    label,
    focus: `${exercises.length} ejercicios de tu rutina`,
    exercises,
  };
}
