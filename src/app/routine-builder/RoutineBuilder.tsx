"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Play, Plus, Save, Search, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  DAY_NUMBERS,
  EQUIPMENT_LABELS,
  ROUTINE_TEMPLATES,
  applyTemplate,
  defaultDayLabel,
  filterCatalog,
  labelOfDay,
  routineDayKey,
  toPlanned,
  trainingDays,
  type DraftExercise,
} from "@/lib/routines/model";
import { saveRoutine } from "@/lib/routines/routineActions";
import { MUSCLE_LABELS, MUSCLES, auditRoutine } from "@/lib/science-engine/volumeAndRisk";
import type { Equipment, ExerciseCatalogItem } from "@/lib/types";
import { AuditPanel } from "@/components/routine/AuditPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ANY = "all";
const muscleItems = [{ value: ANY, label: "Todos los músculos" }, ...MUSCLES.map((m) => ({ value: m, label: MUSCLE_LABELS[m] }))];
const equipmentItems = [
  { value: ANY, label: "Todo el equipamiento" },
  ...(Object.keys(EQUIPMENT_LABELS) as Equipment[]).map((e) => ({ value: e, label: EQUIPMENT_LABELS[e] })),
];

function toInt(value: string, fallback: number): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

let rowCounter = 0;
const newKey = () => `new-${Date.now()}-${rowCounter++}`;

export function RoutineBuilder({
  userId,
  catalog,
  initialName,
  initialExercises,
  routineId,
}: {
  userId: string;
  catalog: ExerciseCatalogItem[];
  initialName: string;
  initialExercises: DraftExercise[];
  routineId: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [draft, setDraft] = useState<DraftExercise[]>(initialExercises);
  const [activeDay, setActiveDay] = useState<number>(initialExercises[0]?.dayNumber ?? 1);
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState(ANY);
  const [equipment, setEquipment] = useState(ANY);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [savedRoutineId, setSavedRoutineId] = useState(routineId);
  const [dirty, setDirty] = useState(false);

  const catalogById = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const audit = useMemo(() => auditRoutine(toPlanned(draft, catalog)), [draft, catalog]);
  const results = useMemo(
    () =>
      filterCatalog(catalog, {
        query,
        muscle: muscle === ANY ? "" : muscle,
        equipment: equipment === ANY ? "" : (equipment as Equipment),
      }).slice(0, 40),
    [catalog, query, muscle, equipment],
  );
  const dayRows = draft.filter((d) => d.dayNumber === activeDay);
  const usedDays = trainingDays(draft);

  function change(next: DraftExercise[]) {
    setDraft(next);
    setDirty(true);
    setMessage(null);
  }

  function addExercise(item: ExerciseCatalogItem) {
    if (draft.some((d) => d.dayNumber === activeDay && d.exerciseId === item.id)) {
      setMessage({ kind: "error", text: "Ese ejercicio ya está en este día." });
      return;
    }
    change([
      ...draft,
      {
        key: newKey(),
        exerciseId: item.id,
        dayNumber: activeDay,
        dayLabel: dayRows[0]?.dayLabel ?? "",
        targetSets: 3,
        repRangeMin: item.default_rep_min,
        repRangeMax: item.default_rep_max,
      },
    ]);
  }

  function patch(key: string, values: Partial<DraftExercise>) {
    change(draft.map((d) => (d.key === key ? { ...d, ...values } : d)));
  }

  function setDayLabel(label: string) {
    change(draft.map((d) => (d.dayNumber === activeDay ? { ...d, dayLabel: label } : d)));
  }

  function remove(key: string) {
    change(draft.filter((d) => d.key !== key));
  }

  function loadTemplate(slug: string) {
    const template = ROUTINE_TEMPLATES.find((t) => t.slug === slug);
    if (!template) return;
    if (draft.length > 0 && !window.confirm("Esto reemplaza los ejercicios que tienes en el borrador. ¿Continuar?")) return;
    const applied = applyTemplate(template, catalog);
    setDraft(applied.exercises);
    setDirty(true);
    setActiveDay(applied.exercises[0]?.dayNumber ?? 1);
    if (!name.trim()) setName(template.name);
    setMessage(
      applied.missing.length > 0
        ? {
            kind: "error",
            text: `Plantilla cargada, pero faltan en tu catálogo: ${applied.missing.join(", ")}.`,
          }
        : { kind: "ok", text: "Plantilla cargada. Ajusta lo que quieras y guarda." },
    );
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    const result = await saveRoutine(createClient(), userId, savedRoutineId, name, draft);
    setSaving(false);
    if (!result.ok) return setMessage({ kind: "error", text: result.message });
    setSavedRoutineId(result.data.routineId);
    setDirty(false);
    setMessage({ kind: "ok", text: "Rutina guardada." });
    router.refresh();
  }

  const canStart = savedRoutineId !== null && !dirty;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6">
      <header className="flex items-center gap-2">
        <Link href="/dashboard" aria-label="Volver al panel" className="rounded-lg p-2 hover:bg-secondary">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">Constructor de rutinas</h1>
          <p className="text-xs text-muted-foreground">Arma tu semana y revisa el volumen antes de entrenar.</p>
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />}
          Guardar
        </Button>
      </header>

      {message ? (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={
            message.kind === "error"
              ? "rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              : "rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-400"
          }
        >
          {message.text}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        {/* ---------- Editor ---------- */}
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Tu rutina</CardTitle>
              <CardDescription>Empieza con una plantilla o arma tu semana desde cero.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="routine-name">Nombre</Label>
                <Input
                  id="routine-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Ej: Mi semana de hipertrofia"
                  maxLength={60}
                  className="h-10"
                />
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Plantillas de inicio rápido">
                {ROUTINE_TEMPLATES.map((t) => (
                  <Button key={t.slug} type="button" size="sm" variant="outline" onClick={() => loadTemplate(t.slug)} title={t.description}>
                    {t.name}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Días de la semana</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Días de la semana">
                {DAY_NUMBERS.map((d) => {
                  const count = draft.filter((x) => x.dayNumber === d).length;
                  return (
                    <Button
                      key={d}
                      type="button"
                      role="tab"
                      aria-selected={activeDay === d}
                      size="sm"
                      variant={activeDay === d ? "default" : "outline"}
                      onClick={() => setActiveDay(d)}
                    >
                      {d}
                      {count > 0 ? <Badge variant="secondary">{count}</Badge> : null}
                    </Button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="day-label">Nombre del día {activeDay}</Label>
                <Input
                  id="day-label"
                  value={dayRows[0]?.dayLabel ?? ""}
                  onChange={(e) => setDayLabel(e.target.value)}
                  placeholder={defaultDayLabel(activeDay)}
                  disabled={dayRows.length === 0}
                  maxLength={40}
                  className="h-10"
                />
              </div>

              {dayRows.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                  Día de descanso. Busca un ejercicio abajo para entrenar este día.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {dayRows.map((row) => {
                    const item = catalogById.get(row.exerciseId);
                    return (
                      <li key={row.key} className="flex flex-col gap-2 rounded-lg border p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item?.name ?? "Ejercicio no disponible"}</p>
                            {item ? (
                              <p className="text-xs text-muted-foreground">
                                {MUSCLE_LABELS[item.primary_muscle as keyof typeof MUSCLE_LABELS] ?? item.primary_muscle} ·{" "}
                                {EQUIPMENT_LABELS[item.equipment]}
                              </p>
                            ) : null}
                          </div>
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Quitar ${item?.name ?? "ejercicio"}`} onClick={() => remove(row.key)}>
                            <Trash2 />
                          </Button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={`sets-${row.key}`} className="text-xs">Series</Label>
                            <Input id={`sets-${row.key}`} inputMode="numeric" value={row.targetSets} onChange={(e) => patch(row.key, { targetSets: toInt(e.target.value, 0) })} className="h-9" />
                          </div>
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={`min-${row.key}`} className="text-xs">Reps mín.</Label>
                            <Input id={`min-${row.key}`} inputMode="numeric" value={row.repRangeMin} onChange={(e) => patch(row.key, { repRangeMin: toInt(e.target.value, 0) })} className="h-9" />
                          </div>
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={`max-${row.key}`} className="text-xs">Reps máx.</Label>
                            <Input id={`max-${row.key}`} inputMode="numeric" value={row.repRangeMax} onChange={(e) => patch(row.key, { repRangeMax: toInt(e.target.value, 0) })} className="h-9" />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Catálogo biomecánico</CardTitle>
              <CardDescription>Se añade al día {activeDay}.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="relative">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  aria-label="Buscar ejercicio"
                  placeholder="Buscar ejercicio…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-10 pl-9"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select items={muscleItems} value={muscle} onValueChange={(v) => setMuscle(v ?? ANY)}>
                  <SelectTrigger className="h-10 w-full" aria-label="Filtrar por músculo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {muscleItems.map((i) => (
                      <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select items={equipmentItems} value={equipment} onValueChange={(v) => setEquipment(v ?? ANY)}>
                  <SelectTrigger className="h-10 w-full" aria-label="Filtrar por equipamiento">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {equipmentItems.map((i) => (
                      <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {catalog.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  El catálogo de ejercicios está vacío. Carga los datos iniciales (supabase/seed/exercises_catalog.sql) para empezar.
                </p>
              ) : results.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ningún ejercicio coincide con tu búsqueda.</p>
              ) : (
                <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
                  {results.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-secondary/60">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {MUSCLE_LABELS[item.primary_muscle as keyof typeof MUSCLE_LABELS] ?? item.primary_muscle} · {EQUIPMENT_LABELS[item.equipment]}
                        </p>
                      </div>
                      <Button type="button" size="sm" variant="outline" aria-label={`Añadir ${item.name} al día ${activeDay}`} onClick={() => addExercise(item)}>
                        <Plus /> Añadir
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ---------- Audit + start ---------- */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
          <AuditPanel audit={audit} hasExercises={draft.length > 0} />

          <Card>
            <CardHeader>
              <CardTitle>Iniciar sesión</CardTitle>
              <CardDescription>
                {canStart ? "Abre el registro de un día con sus ejercicios cargados." : "Guarda tu rutina para poder iniciar una sesión."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {usedDays.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aún no hay días con ejercicios.</p>
              ) : (
                usedDays.map((d) =>
                  canStart ? (
                    <Link
                      key={d}
                      href={`/workout/${routineDayKey(d)}`}
                      className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium hover:bg-secondary/60"
                    >
                      <span>
                        Día {d} · {labelOfDay(draft, d)}
                      </span>
                      <span className="flex items-center gap-1 text-primary">
                        <Play className="size-4" aria-hidden /> Iniciar Sesión
                      </span>
                    </Link>
                  ) : (
                    <div key={d} aria-disabled className="flex items-center justify-between rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                      <span>
                        Día {d} · {labelOfDay(draft, d)}
                      </span>
                      <span>Guarda primero</span>
                    </div>
                  ),
                )
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
