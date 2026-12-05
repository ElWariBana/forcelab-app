import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadActiveRoutine, loadCatalog, saveRoutine } from "../routineActions";
import type { DraftExercise } from "../model";

type Call = { table: string; op: string; payload?: unknown; filters: unknown[][] };

interface FakeOptions {
  errors?: Record<string, { message: string; details?: string | null }>;
  rows?: Record<string, unknown>;
}

/** In-memory stand-in for the Supabase query builder that records every call in order. */
function fakeSupabase({ errors = {}, rows = {} }: FakeOptions = {}) {
  const calls: Call[] = [];

  const client = {
    from(table: string) {
      const call: Call = { table, op: "select", filters: [] };
      calls.push(call);
      const builder: Record<string, unknown> = {};
      const result = () => {
        const key = `${table}.${call.op}`;
        return { data: rows[key] ?? null, error: errors[key] ?? null };
      };
      builder.insert = (payload: unknown) => {
        call.op = "insert";
        call.payload = payload;
        return builder;
      };
      builder.update = (payload: unknown) => {
        call.op = "update";
        call.payload = payload;
        return builder;
      };
      builder.delete = () => {
        call.op = "delete";
        return builder;
      };
      for (const name of ["select", "eq", "neq", "order", "limit"]) {
        builder[name] = (...args: unknown[]) => {
          if (name !== "select") call.filters.push([name, ...args]);
          return builder;
        };
      }
      builder.single = () => Promise.resolve(result());
      builder.maybeSingle = () => Promise.resolve(result());
      builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve);
      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, calls };
}

const BENCH = "11111111-1111-4111-8111-111111111111";
const ROW = "22222222-2222-4222-8222-222222222222";

function draft(over: Partial<DraftExercise> = {}): DraftExercise {
  return { key: "k", exerciseId: BENCH, dayNumber: 1, dayLabel: "", targetSets: 3, repRangeMin: 8, repRangeMax: 12, ...over };
}

const ops = (calls: Call[]) => calls.map((c) => `${c.table}.${c.op}`);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("loadCatalog", () => {
  it("returns the catalog rows", async () => {
    const { client } = fakeSupabase({ rows: { "exercises_catalog.select": [{ id: "a" }] } });
    expect(await loadCatalog(client)).toEqual({ ok: true, data: [{ id: "a" }] });
  });

  it("returns an empty list when the table has no rows", async () => {
    const { client } = fakeSupabase();
    expect(await loadCatalog(client)).toEqual({ ok: true, data: [] });
  });

  it("returns a Spanish message when the query fails", async () => {
    const { client } = fakeSupabase({ errors: { "exercises_catalog.select": { message: "boom" } } });
    const result = await loadCatalog(client);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain("No pudimos cargar el catálogo");
    expect(!result.ok && result.message).toContain("boom");
  });
});

describe("loadActiveRoutine", () => {
  it("returns null when the user has no active routine", async () => {
    const { client } = fakeSupabase();
    expect(await loadActiveRoutine(client, "u1")).toEqual({ ok: true, data: null });
  });

  it("returns the routine with its exercises", async () => {
    const { client, calls } = fakeSupabase({
      rows: { "user_routines.select": { id: "r1", name: "Mi rutina" }, "routine_exercises.select": [{ id: "e1" }] },
    });
    const result = await loadActiveRoutine(client, "u1");
    expect(result).toEqual({ ok: true, data: { routine: { id: "r1", name: "Mi rutina" }, exercises: [{ id: "e1" }] } });
    expect(calls[0].filters).toContainEqual(["eq", "user_id", "u1"]);
    expect(calls[0].filters).toContainEqual(["eq", "is_active", true]);
    expect(calls[1].filters).toContainEqual(["eq", "routine_id", "r1"]);
  });

  it("returns an empty exercise list when the routine has no rows", async () => {
    const { client } = fakeSupabase({ rows: { "user_routines.select": { id: "r1" } } });
    const result = await loadActiveRoutine(client, "u1");
    expect(result.ok && result.data?.exercises).toEqual([]);
  });

  it("reports a failure loading the routine", async () => {
    const { client } = fakeSupabase({ errors: { "user_routines.select": { message: "denied" } } });
    const result = await loadActiveRoutine(client, "u1");
    expect(!result.ok && result.message).toContain("No pudimos cargar tu rutina");
  });

  it("reports a failure loading its exercises", async () => {
    const { client } = fakeSupabase({
      rows: { "user_routines.select": { id: "r1" } },
      errors: { "routine_exercises.select": { message: "denied", details: "rls" } },
    });
    const result = await loadActiveRoutine(client, "u1");
    expect(!result.ok && result.message).toContain("ejercicios de tu rutina");
    expect(!result.ok && result.message).toContain("rls");
  });
});

describe("saveRoutine validation", () => {
  it("rejects an empty routine without touching the database", async () => {
    const { client, calls } = fakeSupabase();
    const result = await saveRoutine(client, "u1", null, "Mi rutina", []);
    expect(result).toEqual({ ok: false, message: "Agrega al menos un ejercicio a tu rutina." });
    expect(calls).toHaveLength(0);
  });

  it("rejects a blank or markup name", async () => {
    const { client, calls } = fakeSupabase();
    expect((await saveRoutine(client, "u1", null, "   ", [draft()])).ok).toBe(false);
    expect((await saveRoutine(client, "u1", null, "<script>x</script>", [draft()])).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("rejects the same exercise twice on one day", async () => {
    const { client, calls } = fakeSupabase();
    const result = await saveRoutine(client, "u1", null, "Mi rutina", [draft({ key: "a" }), draft({ key: "b" })]);
    expect(!result.ok && result.message).toContain("repetir el mismo ejercicio");
    expect(calls).toHaveLength(0);
  });

  it("allows the same exercise on different days", async () => {
    const { client } = fakeSupabase({ rows: { "user_routines.insert": { id: "r2" } } });
    const result = await saveRoutine(client, "u1", null, "Mi rutina", [draft({ dayNumber: 1 }), draft({ dayNumber: 4 })]);
    expect(result.ok).toBe(true);
  });

  it.each([
    ["day 0", { dayNumber: 0 }],
    ["day 8", { dayNumber: 8 }],
    ["0 sets", { targetSets: 0 }],
    ["11 sets", { targetSets: 11 }],
    ["max reps below min", { repRangeMin: 10, repRangeMax: 8 }],
    ["not a uuid", { exerciseId: "bench" }],
  ])("rejects %s", async (_label, over) => {
    const { client, calls } = fakeSupabase();
    const result = await saveRoutine(client, "u1", null, "Mi rutina", [draft(over)]);
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("accepts the boundary values (day 7, 10 sets, equal reps)", async () => {
    const { client } = fakeSupabase({ rows: { "user_routines.insert": { id: "r2" } } });
    const result = await saveRoutine(client, "u1", null, "Mi rutina", [
      draft({ dayNumber: 7, targetSets: 10, repRangeMin: 5, repRangeMax: 5 }),
    ]);
    expect(result.ok).toBe(true);
  });

  it("rejects more exercises than the limit", async () => {
    const { client } = fakeSupabase();
    const many = Array.from({ length: 61 }, (_, i) => draft({ key: `k${i}`, dayNumber: (i % 7) + 1, exerciseId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));
    const result = await saveRoutine(client, "u1", null, "Mi rutina", many);
    expect(!result.ok && result.message).toContain("como máximo");
  });
});

describe("saveRoutine writes", () => {
  const rows = { "user_routines.insert": { id: "r2" } };

  it("writes the new routine first, then activates it, then removes the old one", async () => {
    const { client, calls } = fakeSupabase({ rows });
    const result = await saveRoutine(client, "u1", "old", "Mi rutina", [draft({ dayNumber: 1 }), draft({ dayNumber: 3, dayLabel: "Torso" })]);
    expect(result).toEqual({ ok: true, data: { routineId: "r2" } });
    expect(ops(calls)).toEqual([
      "user_routines.insert",
      "routine_exercises.insert",
      "user_routines.update", // deactivate the others
      "user_routines.update", // activate the new one
      "routine_exercises.delete", // old exercises
      "user_routines.delete", // old routine
    ]);
  });

  it("creates the routine inactive with the training-day count", async () => {
    const { client, calls } = fakeSupabase({ rows });
    await saveRoutine(client, "u1", null, "  Mi rutina  ", [draft({ dayNumber: 1 }), draft({ dayNumber: 1, exerciseId: ROW }), draft({ dayNumber: 4 })]);
    expect(calls[0].payload).toEqual({ user_id: "u1", name: "Mi rutina", days_per_week: 2, is_active: false });
  });

  it("stores each exercise with owner, routine, per-day order and a null empty label", async () => {
    const { client, calls } = fakeSupabase({ rows });
    await saveRoutine(client, "u1", null, "Mi rutina", [
      draft({ dayNumber: 1, exerciseId: BENCH }),
      draft({ dayNumber: 1, exerciseId: ROW, dayLabel: "Push" }),
      draft({ dayNumber: 2, exerciseId: BENCH }),
    ]);
    const payload = calls[1].payload as Array<Record<string, unknown>>;
    expect(payload.map((p) => p.order_index)).toEqual([0, 1, 0]);
    expect(payload.map((p) => p.day_label)).toEqual([null, "Push", null]);
    expect(payload.every((p) => p.user_id === "u1" && p.routine_id === "r2")).toBe(true);
    expect(payload[0]).toMatchObject({ exercise_id: BENCH, day_number: 1, target_sets: 3, rep_range_min: 8, rep_range_max: 12 });
  });

  it("deactivates only the user's other routines", async () => {
    const { client, calls } = fakeSupabase({ rows });
    await saveRoutine(client, "u1", null, "Mi rutina", [draft()]);
    const deactivate = calls[2];
    expect(deactivate.payload).toEqual({ is_active: false });
    expect(deactivate.filters).toContainEqual(["eq", "user_id", "u1"]);
    expect(deactivate.filters).toContainEqual(["neq", "id", "r2"]);
    expect(calls[3].payload).toEqual({ is_active: true });
    expect(calls[3].filters).toContainEqual(["eq", "id", "r2"]);
  });

  it("does not delete anything when there was no previous routine", async () => {
    const { client, calls } = fakeSupabase({ rows });
    await saveRoutine(client, "u1", null, "Mi rutina", [draft()]);
    expect(ops(calls).some((o) => o.endsWith(".delete"))).toBe(false);
  });

  it("never deletes the routine it just created", async () => {
    const { client, calls } = fakeSupabase({ rows });
    await saveRoutine(client, "u1", "r2", "Mi rutina", [draft()]);
    expect(ops(calls).some((o) => o.endsWith(".delete"))).toBe(false);
  });

  it("keeps the old routine when removing its exercises fails", async () => {
    const { client, calls } = fakeSupabase({ rows, errors: { "routine_exercises.delete": { message: "x" } } });
    const result = await saveRoutine(client, "u1", "old", "Mi rutina", [draft()]);
    expect(result.ok).toBe(true);
    expect(ops(calls)).not.toContain("user_routines.delete");
  });
});

describe("saveRoutine failures", () => {
  it("stops when the routine cannot be created", async () => {
    const { client, calls } = fakeSupabase({ errors: { "user_routines.insert": { message: "denied" } } });
    const result = await saveRoutine(client, "u1", "old", "Mi rutina", [draft()]);
    expect(!result.ok && result.message).toContain("No pudimos guardar tu rutina");
    expect(ops(calls)).toEqual(["user_routines.insert"]);
  });

  it("reports a missing id after creating", async () => {
    const { client } = fakeSupabase();
    const result = await saveRoutine(client, "u1", null, "Mi rutina", [draft()]);
    expect(!result.ok && result.message).toContain("sin datos");
  });

  it("rolls back the half-written routine when its exercises fail, leaving the old one untouched", async () => {
    const { client, calls } = fakeSupabase({
      rows: { "user_routines.insert": { id: "r2" } },
      errors: { "routine_exercises.insert": { message: "bad", details: "constraint" } },
    });
    const result = await saveRoutine(client, "u1", "old", "Mi rutina", [draft()]);
    expect(!result.ok && result.message).toContain("constraint");
    expect(ops(calls)).toEqual([
      "user_routines.insert",
      "routine_exercises.insert",
      "routine_exercises.delete",
      "user_routines.delete",
    ]);
    expect(calls[2].filters).toContainEqual(["eq", "routine_id", "r2"]);
    expect(calls[3].filters).toContainEqual(["eq", "id", "r2"]);
    // the previous routine was never targeted
    expect(calls.flatMap((c) => c.filters).some((f) => f[2] === "old")).toBe(false);
  });

  it("reports a failure while deactivating the other routines", async () => {
    const { client, calls } = fakeSupabase({
      rows: { "user_routines.insert": { id: "r2" } },
      errors: { "user_routines.update": { message: "nope" } },
    });
    const result = await saveRoutine(client, "u1", "old", "Mi rutina", [draft()]);
    expect(!result.ok && result.message).toContain("No pudimos activar tu rutina");
    expect(ops(calls).some((o) => o.endsWith(".delete"))).toBe(false);
  });
});
