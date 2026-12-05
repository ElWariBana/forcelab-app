import { describe, expect, it } from "vitest";
import { MAX_ROUTINE_EXERCISES, firstError, routineExerciseSchema, routineSchema } from "../schemas";

const A = "123e4567-e89b-12d3-a456-426614174000";
const B = "123e4567-e89b-12d3-a456-426614174001";

const row = {
  exerciseId: A,
  dayNumber: 1,
  dayLabel: "Push",
  orderIndex: 0,
  targetSets: 3,
  repRangeMin: 8,
  repRangeMax: 12,
};

describe("routineExerciseSchema", () => {
  it("accepts a valid row, including strings typed in a form", () => {
    expect(routineExerciseSchema.safeParse(row).success).toBe(true);
    expect(routineExerciseSchema.safeParse({ ...row, dayNumber: "2", targetSets: "4" }).success).toBe(true);
  });

  it("accepts a missing or null day label", () => {
    expect(routineExerciseSchema.safeParse({ ...row, dayLabel: null }).success).toBe(true);
    expect(routineExerciseSchema.safeParse({ ...row, dayLabel: undefined }).success).toBe(true);
  });

  it.each([
    ["day 0", { dayNumber: 0 }, "al menos 1"],
    ["day 8", { dayNumber: 8 }, "no puede superar 7"],
    ["fractional day", { dayNumber: 1.5 }, "entero"],
    ["0 sets", { targetSets: 0 }, "al menos 1"],
    ["11 sets", { targetSets: 11 }, "no puede superar 10"],
    ["0 min reps", { repRangeMin: 0 }, "al menos 1"],
    ["51 max reps", { repRangeMax: 51 }, "no puede superar 50"],
    ["negative order", { orderIndex: -1 }, "al menos 0"],
    ["order 50", { orderIndex: 50 }, "no puede superar 49"],
    ["bad uuid", { exerciseId: "bench" }, "Ejercicio no válido"],
    ["markup label", { dayLabel: "<b>x</b>" }, "solo puede tener"],
    ["long label", { dayLabel: "a".repeat(41) }, "Máximo 40"],
  ])("rejects %s with a Spanish message", (_label, over, text) => {
    const result = routineExerciseSchema.safeParse({ ...row, ...over });
    expect(result.success).toBe(false);
    expect(firstError(result)).toContain(text);
  });

  it("requires max reps >= min reps, and allows equality", () => {
    expect(firstError(routineExerciseSchema.safeParse({ ...row, repRangeMin: 10, repRangeMax: 9 }))).toContain("máximas");
    expect(routineExerciseSchema.safeParse({ ...row, repRangeMin: 10, repRangeMax: 10 }).success).toBe(true);
  });

  it("accepts the boundary values", () => {
    expect(routineExerciseSchema.safeParse({ ...row, dayNumber: 1, targetSets: 1, repRangeMin: 1 }).success).toBe(true);
    expect(routineExerciseSchema.safeParse({ ...row, dayNumber: 7, targetSets: 10, repRangeMax: 50, orderIndex: 49 }).success).toBe(true);
  });
});

describe("routineSchema", () => {
  const valid = { name: "Mi rutina", exercises: [row] };

  it("accepts a valid routine and trims the name", () => {
    const result = routineSchema.safeParse({ ...valid, name: "  Mi rutina  " });
    expect(result.success && result.data.name).toBe("Mi rutina");
  });

  it("requires a name without markup", () => {
    expect(firstError(routineSchema.safeParse({ ...valid, name: "  " }))).toContain("obligatorio");
    expect(firstError(routineSchema.safeParse({ ...valid, name: "<img src=x>" }))).toContain("solo puede tener");
    expect(firstError(routineSchema.safeParse({ ...valid, name: "a".repeat(61) }))).toContain("Máximo 60");
  });

  it("requires at least one exercise", () => {
    expect(firstError(routineSchema.safeParse({ ...valid, exercises: [] }))).toBe("Agrega al menos un ejercicio a tu rutina.");
  });

  it("limits the number of exercises", () => {
    const many = Array.from({ length: MAX_ROUTINE_EXERCISES }, (_, i) => ({ ...row, dayNumber: (i % 7) + 1, exerciseId: `123e4567-e89b-12d3-a456-${String(i).padStart(12, "0")}` }));
    expect(routineSchema.safeParse({ ...valid, exercises: many }).success).toBe(true);
    const tooMany = [...many, { ...row, dayNumber: 2, exerciseId: B }];
    expect(firstError(routineSchema.safeParse({ ...valid, exercises: tooMany }))).toContain("como máximo");
  });

  it("rejects the same exercise twice on one day, and points at the second row", () => {
    const result = routineSchema.safeParse({ ...valid, exercises: [row, { ...row, orderIndex: 1 }] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(["exercises", 1, "exerciseId"]);
  });

  it("allows the same exercise on different days and different exercises on one day", () => {
    expect(routineSchema.safeParse({ ...valid, exercises: [row, { ...row, dayNumber: 4 }] }).success).toBe(true);
    expect(routineSchema.safeParse({ ...valid, exercises: [row, { ...row, exerciseId: B, orderIndex: 1 }] }).success).toBe(true);
  });
});
