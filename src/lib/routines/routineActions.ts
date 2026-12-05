/**
 * Supabase access for routines (Sprint 3). Every write is validated with Zod
 * first; RLS enforces ownership on the server side.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { firstError, routineSchema } from "@/lib/validation/schemas";
import type { ExerciseCatalogItem, RoutineExercise, UserRoutine } from "@/lib/types";
import { trainingDays, type DraftExercise } from "./model";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; message: string };

function dbMessage(action: string, error: { message: string; details?: string | null }): string {
  console.error(`${action} failed`, error);
  return `${action} (${error.message}${error.details ? ` — ${error.details}` : ""})`;
}

export async function loadCatalog(supabase: SupabaseClient): Promise<ActionResult<ExerciseCatalogItem[]>> {
  const { data, error } = await supabase.from("exercises_catalog").select("*").order("name", { ascending: true });
  if (error) return { ok: false, message: dbMessage("No pudimos cargar el catálogo de ejercicios.", error) };
  return { ok: true, data: (data ?? []) as ExerciseCatalogItem[] };
}

export interface ActiveRoutine {
  routine: UserRoutine;
  exercises: RoutineExercise[];
}

/** The user's active routine with its exercises, or null when there is none. */
export async function loadActiveRoutine(
  supabase: SupabaseClient,
  userId: string,
): Promise<ActionResult<ActiveRoutine | null>> {
  const { data: routine, error } = await supabase
    .from("user_routines")
    .select("*")
    .eq("user_id", userId)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, message: dbMessage("No pudimos cargar tu rutina.", error) };
  if (!routine) return { ok: true, data: null };

  const { data: rows, error: rowsError } = await supabase
    .from("routine_exercises")
    .select("*")
    .eq("routine_id", (routine as UserRoutine).id)
    .order("day_number", { ascending: true })
    .order("order_index", { ascending: true });
  if (rowsError) return { ok: false, message: dbMessage("No pudimos cargar los ejercicios de tu rutina.", rowsError) };

  return { ok: true, data: { routine: routine as UserRoutine, exercises: (rows ?? []) as RoutineExercise[] } };
}

/** Assigns `order_index` per day in draft order. */
function withOrder(draft: DraftExercise[]) {
  const counters = new Map<number, number>();
  return draft.map((d) => {
    const index = counters.get(d.dayNumber) ?? 0;
    counters.set(d.dayNumber, index + 1);
    return { ...d, orderIndex: index };
  });
}

/**
 * Saves a routine as the user's active one.
 *
 * The new routine is written first and the previous one is removed only after
 * that succeeds, so a failure in the middle never leaves the user without a routine.
 */
export async function saveRoutine(
  supabase: SupabaseClient,
  userId: string,
  replaceRoutineId: string | null,
  name: string,
  draft: DraftExercise[],
): Promise<ActionResult<{ routineId: string }>> {
  const ordered = withOrder(draft);
  const parsed = routineSchema.safeParse({
    name,
    exercises: ordered.map((d) => ({
      exerciseId: d.exerciseId,
      dayNumber: d.dayNumber,
      dayLabel: d.dayLabel.trim() === "" ? null : d.dayLabel,
      orderIndex: d.orderIndex,
      targetSets: d.targetSets,
      repRangeMin: d.repRangeMin,
      repRangeMax: d.repRangeMax,
    })),
  });
  if (!parsed.success) return { ok: false, message: firstError(parsed) ?? "Datos no válidos." };
  const valid = parsed.data;

  // 1. New routine, inactive until its exercises are stored.
  const { data: created, error: createError } = await supabase
    .from("user_routines")
    .insert({
      user_id: userId,
      name: valid.name,
      days_per_week: trainingDays(draft).length,
      is_active: false,
    })
    .select("id")
    .single();
  if (createError || !created) {
    return { ok: false, message: dbMessage("No pudimos guardar tu rutina.", createError ?? { message: "sin datos" }) };
  }
  const routineId = (created as { id: string }).id;

  // 2. Its exercises. On failure the half-written routine is removed.
  const { error: rowsError } = await supabase.from("routine_exercises").insert(
    valid.exercises.map((e) => ({
      user_id: userId,
      routine_id: routineId,
      exercise_id: e.exerciseId,
      day_number: e.dayNumber as number,
      day_label: e.dayLabel ?? null,
      order_index: e.orderIndex as number,
      target_sets: e.targetSets as number,
      rep_range_min: e.repRangeMin as number,
      rep_range_max: e.repRangeMax as number,
    })),
  );
  if (rowsError) {
    await supabase.from("routine_exercises").delete().eq("routine_id", routineId);
    await supabase.from("user_routines").delete().eq("id", routineId);
    return { ok: false, message: dbMessage("No pudimos guardar los ejercicios de tu rutina.", rowsError) };
  }

  // 3. Swap: the user's other routines go inactive, the new one becomes active.
  const { error: deactivateError } = await supabase
    .from("user_routines")
    .update({ is_active: false })
    .eq("user_id", userId)
    .neq("id", routineId);
  if (deactivateError) return { ok: false, message: dbMessage("No pudimos activar tu rutina.", deactivateError) };

  const { error: activateError } = await supabase.from("user_routines").update({ is_active: true }).eq("id", routineId);
  if (activateError) return { ok: false, message: dbMessage("No pudimos activar tu rutina.", activateError) };

  // 4. The replaced routine is no longer needed. A failure here is harmless (it stays inactive).
  if (replaceRoutineId && replaceRoutineId !== routineId) {
    const { error: cleanupError } = await supabase.from("routine_exercises").delete().eq("routine_id", replaceRoutineId);
    if (!cleanupError) await supabase.from("user_routines").delete().eq("id", replaceRoutineId);
  }

  return { ok: true, data: { routineId } };
}
