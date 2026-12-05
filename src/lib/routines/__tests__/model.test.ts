import { describe, expect, it } from "vitest";
import {
  ROUTINE_TEMPLATES,
  applyTemplate,
  defaultDayLabel,
  draftFromRows,
  filterCatalog,
  labelOfDay,
  muscleGroupFor,
  parseRoutineDayKey,
  routineDayKey,
  toPlanned,
  toPresetDay,
  trainingDays,
  type DraftExercise,
} from "../model";
import type { ExerciseCatalogItem, RoutineExercise } from "@/lib/types";

function item(over: Partial<ExerciseCatalogItem> & { id: string; name: string }): ExerciseCatalogItem {
  return {
    category: "compound",
    equipment: "barbell",
    primary_muscle: "chest",
    muscle_weights: { chest: 1 },
    joint_stress: {},
    default_rep_min: 6,
    default_rep_max: 10,
    ...over,
  };
}

const CATALOG: ExerciseCatalogItem[] = [
  item({ id: "11111111-1111-4111-8111-111111111111", name: "Bench Press", muscle_weights: { chest: 1, triceps: 0.5 }, joint_stress: { shoulder: 7 } }),
  item({ id: "22222222-2222-4222-8222-222222222222", name: "Lat Pulldown", equipment: "cable", primary_muscle: "lats", muscle_weights: { lats: 1 } }),
  item({ id: "33333333-3333-4333-8333-333333333333", name: "Dumbbell Curl", equipment: "dumbbell", primary_muscle: "biceps", category: "isolation" }),
];

function draft(over: Partial<DraftExercise> = {}): DraftExercise {
  return {
    key: "k",
    exerciseId: CATALOG[0].id,
    dayNumber: 1,
    dayLabel: "",
    targetSets: 3,
    repRangeMin: 8,
    repRangeMax: 12,
    ...over,
  };
}

describe("routine day keys", () => {
  it("round-trips days 1..7", () => {
    for (let d = 1; d <= 7; d++) expect(parseRoutineDayKey(routineDayKey(d))).toBe(d);
  });

  it.each(["routine-0", "routine-8", "routine-", "routine-12", "upper", "push-1", "", "Routine-1"])(
    "rejects %j",
    (key) => {
      expect(parseRoutineDayKey(key)).toBeNull();
    },
  );
});

describe("templates", () => {
  it("offers the three requested templates", () => {
    expect(ROUTINE_TEMPLATES.map((t) => t.slug)).toEqual(["up-x-p-p-l", "ppl-6", "upper-lower-4"]);
  });

  it("matches the advertised number of training days", () => {
    const days = Object.fromEntries(ROUTINE_TEMPLATES.map((t) => [t.slug, new Set(t.days.map((d) => d.dayNumber)).size]));
    expect(days).toEqual({ "up-x-p-p-l": 6, "ppl-6": 6, "upper-lower-4": 4 });
  });

  it("keeps UP-X-P-P-L day 3 as rest", () => {
    const numbers = ROUTINE_TEMPLATES[0].days.map((d) => d.dayNumber);
    expect(numbers).toEqual([1, 2, 4, 5, 6, 7]);
  });

  it("never repeats an exercise inside the same day", () => {
    for (const t of ROUTINE_TEMPLATES) {
      for (const d of t.days) {
        const names = d.exercises.map((e) => e.names[0]);
        expect(new Set(names).size).toBe(names.length);
      }
    }
  });

  it("uses valid ranges and set counts", () => {
    for (const t of ROUTINE_TEMPLATES) {
      for (const d of t.days) {
        for (const e of d.exercises) {
          expect(e.repMax).toBeGreaterThanOrEqual(e.repMin);
          expect(e.sets).toBeGreaterThanOrEqual(1);
          expect(e.sets).toBeLessThanOrEqual(10);
        }
      }
    }
  });
});

describe("applyTemplate", () => {
  it("fills the slots found in the catalog and reports the rest", () => {
    const upperLower = ROUTINE_TEMPLATES.find((t) => t.slug === "upper-lower-4")!;
    const result = applyTemplate(upperLower, CATALOG);
    expect(result.exercises.length).toBeGreaterThan(0);
    expect(result.exercises.every((e) => CATALOG.some((c) => c.id === e.exerciseId))).toBe(true);
    expect(result.missing).toContain("Back Squat");
    expect(result.missing).not.toContain("Bench Press");
  });

  it("copies day, label, sets and rep range from the template", () => {
    const upperLower = ROUTINE_TEMPLATES.find((t) => t.slug === "upper-lower-4")!;
    const bench = applyTemplate(upperLower, CATALOG).exercises.find((e) => e.exerciseId === CATALOG[0].id)!;
    expect(bench).toMatchObject({ dayNumber: 1, dayLabel: "Upper 1", targetSets: 3, repRangeMin: 6, repRangeMax: 10 });
  });

  it("matches catalog names ignoring case and accents", () => {
    const shouting = [item({ id: "44444444-4444-4444-8444-444444444444", name: "BENCH  PRESS" })];
    const t = ROUTINE_TEMPLATES.find((x) => x.slug === "ppl-6")!;
    expect(applyTemplate(t, shouting).exercises.length).toBeGreaterThan(0);
  });

  it("gives every produced row a unique key", () => {
    const t = ROUTINE_TEMPLATES.find((x) => x.slug === "ppl-6")!;
    const keys = applyTemplate(t, CATALOG).exercises.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("returns nothing when the catalog is empty", () => {
    const result = applyTemplate(ROUTINE_TEMPLATES[0], []);
    expect(result.exercises).toEqual([]);
    expect(result.missing.length).toBeGreaterThan(0);
  });

  it("uses an alternative name when the first one is missing", () => {
    const cat = [item({ id: "55555555-5555-4555-8555-555555555555", name: "Cable Triceps Pushdown" })];
    const t = ROUTINE_TEMPLATES.find((x) => x.slug === "ppl-6")!;
    expect(applyTemplate(t, cat).exercises.some((e) => e.exerciseId === cat[0].id)).toBe(true);
  });
});

describe("filterCatalog", () => {
  const none = { query: "", muscle: "", equipment: "" as const };

  it("returns everything with an empty filter", () => {
    expect(filterCatalog(CATALOG, none)).toHaveLength(3);
  });

  it("filters by muscle", () => {
    expect(filterCatalog(CATALOG, { ...none, muscle: "lats" }).map((c) => c.name)).toEqual(["Lat Pulldown"]);
  });

  it("filters by equipment", () => {
    expect(filterCatalog(CATALOG, { ...none, equipment: "dumbbell" }).map((c) => c.name)).toEqual(["Dumbbell Curl"]);
  });

  it("searches by name ignoring case", () => {
    expect(filterCatalog(CATALOG, { ...none, query: "BENCH" }).map((c) => c.name)).toEqual(["Bench Press"]);
  });

  it("combines every criterion", () => {
    expect(filterCatalog(CATALOG, { query: "curl", muscle: "biceps", equipment: "dumbbell" })).toHaveLength(1);
    expect(filterCatalog(CATALOG, { query: "curl", muscle: "chest", equipment: "dumbbell" })).toHaveLength(0);
  });
});

describe("muscleGroupFor", () => {
  it.each([
    ["chest", "chest"],
    ["lats", "back"],
    ["upper_back", "back"],
    ["front_delt", "shoulders"],
    ["side_delt", "shoulders"],
    ["rear_delt", "shoulders"],
    ["biceps", "arms"],
    ["triceps", "arms"],
    ["quads", "legs"],
    ["hamstrings", "legs"],
    ["glutes", "legs"],
    ["calves", "legs"],
  ])("%s -> %s", (muscle, group) => {
    expect(muscleGroupFor(muscle)).toBe(group);
  });

  it("returns null for a muscle without an equivalent group", () => {
    expect(muscleGroupFor("abs")).toBeNull();
    expect(muscleGroupFor("nope")).toBeNull();
  });
});

describe("draft helpers", () => {
  it("converts stored rows into draft rows", () => {
    const row: RoutineExercise = {
      id: "row-1",
      user_id: "u",
      routine_id: "r",
      exercise_id: CATALOG[1].id,
      day_number: 3,
      day_label: null,
      order_index: 0,
      target_sets: 4,
      rep_range_min: 6,
      rep_range_max: 8,
    };
    expect(draftFromRows([row])).toEqual([
      { key: "row-1", exerciseId: CATALOG[1].id, dayNumber: 3, dayLabel: "", targetSets: 4, repRangeMin: 6, repRangeMax: 8 },
    ]);
  });

  it("lists training days once, sorted", () => {
    expect(trainingDays([draft({ dayNumber: 5 }), draft({ dayNumber: 1 }), draft({ dayNumber: 5 })])).toEqual([1, 5]);
  });

  it("labels a day from its rows or falls back to 'Día N'", () => {
    expect(labelOfDay([draft({ dayNumber: 2, dayLabel: "  Push  " })], 2)).toBe("Push");
    expect(labelOfDay([draft({ dayNumber: 2, dayLabel: "   " })], 2)).toBe("Día 2");
    expect(labelOfDay([], 4)).toBe(defaultDayLabel(4));
  });
});

describe("toPlanned", () => {
  it("joins draft rows with catalog biomechanics", () => {
    const planned = toPlanned([draft({ dayNumber: 2, targetSets: 5 })], CATALOG);
    expect(planned).toEqual([
      {
        name: "Bench Press",
        dayNumber: 2,
        targetSets: 5,
        muscleWeights: { chest: 1, triceps: 0.5 },
        jointStress: { shoulder: 7 },
      },
    ]);
  });

  it("drops rows whose exercise is not in the catalog", () => {
    expect(toPlanned([draft({ exerciseId: "99999999-9999-4999-8999-999999999999" })], CATALOG)).toEqual([]);
  });

  it("tolerates a catalog row with null biomechanics", () => {
    const broken = [{ ...CATALOG[0], muscle_weights: null, joint_stress: null }] as unknown as ExerciseCatalogItem[];
    expect(toPlanned([draft()], broken)[0]).toMatchObject({ muscleWeights: {}, jointStress: {} });
  });
});

describe("toPresetDay", () => {
  it("builds a logger day with a stable key and the routine's label", () => {
    const day = toPresetDay(
      3,
      [
        draft({ dayNumber: 3, dayLabel: "Torso", targetSets: 4, repRangeMin: 6, repRangeMax: 8 }),
        draft({ dayNumber: 3, exerciseId: CATALOG[1].id, targetSets: 3 }),
      ],
      CATALOG,
    )!;
    expect(day.key).toBe("routine-3");
    expect(day.label).toBe("Torso");
    expect(day.type).toBe("custom");
    expect(day.order).toBe(3);
    expect(day.exercises.map((e) => e.name)).toEqual(["Bench Press", "Lat Pulldown"]);
    expect(day.exercises[0].scheme).toEqual({ sets: 4, reps: "6-8", targetRir: 2 });
  });

  it("falls back to 'Día N' without a label", () => {
    expect(toPresetDay(5, [draft()], CATALOG)!.label).toBe("Día 5");
  });

  it("skips unknown exercises and returns null when nothing is left", () => {
    const unknown = draft({ exerciseId: "99999999-9999-4999-8999-999999999999" });
    expect(toPresetDay(1, [unknown], CATALOG)).toBeNull();
    expect(toPresetDay(1, [], CATALOG)).toBeNull();
    expect(toPresetDay(1, [unknown, draft()], CATALOG)!.exercises).toHaveLength(1);
  });
});
