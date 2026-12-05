import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { draftFromRows } from "@/lib/routines/model";
import { loadActiveRoutine, loadCatalog } from "@/lib/routines/routineActions";
import { RoutineBuilder } from "./RoutineBuilder";

// Authenticated route: it reads the session, so it is allowed to block navigation.
export const instant = false;

export const metadata = { title: "Constructor de rutinas · ForceLab" };

export default function RoutineBuilderPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Cargando el constructor…</p>}>
      <RoutineBuilderContent />
    </Suspense>
  );
}

async function RoutineBuilderContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [catalog, active] = await Promise.all([loadCatalog(supabase), loadActiveRoutine(supabase, user.id)]);

  if (!catalog.ok || !active.ok) {
    const message = !catalog.ok ? catalog.message : !active.ok ? active.message : "";
    return (
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {message}
        </p>
      </main>
    );
  }

  return (
    <RoutineBuilder
      userId={user.id}
      catalog={catalog.data}
      initialName={active.data?.routine.name ?? ""}
      initialExercises={active.data ? draftFromRows(active.data.exercises) : []}
      routineId={active.data?.routine.id ?? null}
    />
  );
}
