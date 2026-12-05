// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExerciseCatalogItem } from "@/lib/types";
import type { DraftExercise } from "@/lib/routines/model";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ marker: "client" }) }));

const saveRoutine = vi.fn();
vi.mock("@/lib/routines/routineActions", () => ({
  saveRoutine: (...args: unknown[]) => saveRoutine(...args),
}));

import { RoutineBuilder } from "../RoutineBuilder";

const BENCH = "11111111-1111-4111-8111-111111111111";
const ROW = "22222222-2222-4222-8222-222222222222";
const CURL = "33333333-3333-4333-8333-333333333333";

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
  item({ id: BENCH, name: "Bench Press", muscle_weights: { chest: 1, triceps: 0.5 }, joint_stress: { shoulder: 7 } }),
  item({ id: ROW, name: "Barbell Row", primary_muscle: "upper_back", muscle_weights: { upper_back: 1, lats: 0.5 } }),
  item({ id: CURL, name: "Dumbbell Curl", equipment: "dumbbell", primary_muscle: "biceps", category: "isolation", muscle_weights: { biceps: 1 }, default_rep_min: 8, default_rep_max: 12 }),
];

function row(over: Partial<DraftExercise> = {}): DraftExercise {
  return { key: "r1", exerciseId: BENCH, dayNumber: 1, dayLabel: "Push", targetSets: 3, repRangeMin: 8, repRangeMax: 12, ...over };
}

function setup(props: Partial<React.ComponentProps<typeof RoutineBuilder>> = {}) {
  const user = userEvent.setup();
  render(
    <RoutineBuilder
      userId="u1"
      catalog={CATALOG}
      initialName=""
      initialExercises={[]}
      routineId={null}
      {...props}
    />,
  );
  return user;
}

beforeEach(() => {
  saveRoutine.mockReset();
  refresh.mockReset();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("RoutineBuilder: catalog", () => {
  it("lists the catalog and filters by name", async () => {
    const user = setup();
    expect(screen.getByText("Bench Press")).toBeTruthy();
    await user.type(screen.getByLabelText("Buscar ejercicio"), "curl");
    expect(screen.queryByText("Bench Press")).toBeNull();
    expect(screen.getByText("Dumbbell Curl")).toBeTruthy();
  });

  it("filters by muscle", async () => {
    const user = setup();
    await user.click(screen.getByLabelText("Filtrar por músculo"));
    await user.click(await screen.findByRole("option", { name: "Bíceps" }));
    expect(screen.getByText("Dumbbell Curl")).toBeTruthy();
    expect(screen.queryByText("Bench Press")).toBeNull();
    expect(screen.queryByText("Barbell Row")).toBeNull();
  });

  it("filters by equipment, and 'all' clears the filter", async () => {
    const user = setup();
    await user.click(screen.getByLabelText("Filtrar por equipamiento"));
    await user.click(await screen.findByRole("option", { name: "Mancuernas" }));
    expect(screen.getByText("Dumbbell Curl")).toBeTruthy();
    expect(screen.queryByText("Bench Press")).toBeNull();

    await user.click(screen.getByLabelText("Filtrar por equipamiento"));
    await user.click(await screen.findByRole("option", { name: "Todo el equipamiento" }));
    expect(screen.getByText("Bench Press")).toBeTruthy();
  });

  it("combines the muscle and equipment filters", async () => {
    const user = setup();
    await user.click(screen.getByLabelText("Filtrar por músculo"));
    await user.click(await screen.findByRole("option", { name: "Pecho" }));
    await user.click(screen.getByLabelText("Filtrar por equipamiento"));
    await user.click(await screen.findByRole("option", { name: "Mancuernas" }));
    expect(screen.getByText("Ningún ejercicio coincide con tu búsqueda.")).toBeTruthy();
  });

  it("explains when nothing matches the search", async () => {
    const user = setup();
    await user.type(screen.getByLabelText("Buscar ejercicio"), "zzzz");
    expect(screen.getByText("Ningún ejercicio coincide con tu búsqueda.")).toBeTruthy();
  });

  it("tells the user how to seed an empty catalog", () => {
    setup({ catalog: [] });
    expect(screen.getByText(/El catálogo de ejercicios está vacío/)).toBeTruthy();
  });
});

describe("RoutineBuilder: editing", () => {
  it("adds an exercise to the active day with the catalog's default rep range", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Añadir Dumbbell Curl al día 1" }));
    expect(screen.getByLabelText("Reps mín.")).toBeTruthy();
    expect((screen.getByLabelText("Reps mín.") as HTMLInputElement).value).toBe("8");
    expect((screen.getByLabelText("Reps máx.") as HTMLInputElement).value).toBe("12");
    expect((screen.getByLabelText("Series") as HTMLInputElement).value).toBe("3");
  });

  it("adds to the day that is selected", async () => {
    const user = setup();
    await user.click(screen.getByRole("tab", { name: "4" }));
    await user.click(screen.getByRole("button", { name: "Añadir Bench Press al día 4" }));
    expect(screen.getByRole("tab", { name: /4/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Quitar Bench Press" })).toBeTruthy();
  });

  it("refuses to add the same exercise twice on one day", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Añadir Bench Press al día 1" }));
    await user.click(screen.getByRole("button", { name: "Añadir Bench Press al día 1" }));
    // The audit panel raises its own alerts too (push/pull), so match the message itself.
    expect(screen.getByText("Ese ejercicio ya está en este día.").getAttribute("role")).toBe("alert");
    expect(screen.getAllByRole("button", { name: "Quitar Bench Press" })).toHaveLength(1);
  });

  it("removes an exercise", async () => {
    const user = setup({ initialExercises: [row()] });
    await user.click(screen.getByRole("button", { name: "Quitar Bench Press" }));
    expect(screen.queryByRole("button", { name: "Quitar Bench Press" })).toBeNull();
    expect(screen.getByText(/Día de descanso/)).toBeTruthy();
  });

  it("edits sets and reps", async () => {
    const user = setup({ initialExercises: [row()] });
    const sets = screen.getByLabelText("Series") as HTMLInputElement;
    await user.clear(sets);
    await user.type(sets, "5");
    expect(sets.value).toBe("5");
  });

  it("edits the rep range", async () => {
    const user = setup({ initialExercises: [row()] });
    const min = screen.getByLabelText("Reps mín.") as HTMLInputElement;
    const max = screen.getByLabelText("Reps máx.") as HTMLInputElement;
    await user.clear(min);
    await user.type(min, "5");
    await user.clear(max);
    await user.type(max, "8");
    expect([min.value, max.value]).toEqual(["5", "8"]);
  });

  it("treats a cleared number field as 0 instead of crashing", async () => {
    const user = setup({ initialExercises: [row()] });
    const sets = screen.getByLabelText("Series") as HTMLInputElement;
    await user.clear(sets);
    expect(sets.value).toBe("0");
  });

  it("renames the day", async () => {
    const user = setup({ initialExercises: [row()] });
    const label = screen.getByLabelText("Nombre del día 1") as HTMLInputElement;
    await user.clear(label);
    await user.type(label, "Torso");
    expect(label.value).toBe("Torso");
  });

  it("disables the day name on a rest day", async () => {
    const user = setup({ initialExercises: [row()] });
    await user.click(screen.getByRole("tab", { name: "2" }));
    expect((screen.getByLabelText("Nombre del día 2") as HTMLInputElement).disabled).toBe(true);
  });

  it("shows a placeholder for an exercise that is no longer in the catalog", () => {
    setup({ initialExercises: [row({ exerciseId: "99999999-9999-4999-8999-999999999999" })] });
    expect(screen.getByText("Ejercicio no disponible")).toBeTruthy();
  });

  it("badges the days that have exercises", () => {
    setup({ initialExercises: [row(), row({ key: "r2", exerciseId: ROW })] });
    expect(within(screen.getByRole("tab", { name: /1/ })).getByText("2")).toBeTruthy();
  });
});

describe("RoutineBuilder: templates", () => {
  it("fills the draft from a template and reports slots missing from the catalog", async () => {
    const user = setup({ initialName: "x" });
    await user.click(screen.getByRole("button", { name: "Upper / Lower (4 días)" }));
    expect(screen.getByText(/faltan en tu catálogo/).getAttribute("role")).toBe("alert");
    expect(screen.getByRole("button", { name: "Quitar Bench Press" })).toBeTruthy();
  });

  it("names an unnamed routine after the template", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Upper / Lower (4 días)" }));
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Upper / Lower (4 días)");
  });

  it("keeps a name the user already typed", async () => {
    const user = setup({ initialName: "Mía" });
    await user.click(screen.getByRole("button", { name: "Upper / Lower (4 días)" }));
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Mía");
  });

  it("asks before replacing an existing draft, and keeps it when the user declines", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = setup({ initialExercises: [row({ exerciseId: CURL })] });
    await user.click(screen.getByRole("button", { name: "Upper / Lower (4 días)" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Quitar Dumbbell Curl" })).toBeTruthy();
  });

  it("confirms silently when the template is complete", async () => {
    const full = [
      item({ id: BENCH, name: "Bench Press" }),
      item({ id: ROW, name: "Barbell Row" }),
      item({ id: "44444444-4444-4444-8444-444444444444", name: "Overhead Press" }),
      item({ id: "55555555-5555-4555-8555-555555555555", name: "Lat Pulldown" }),
      item({ id: "66666666-6666-4666-8666-666666666666", name: "Barbell Curl" }),
      item({ id: "77777777-7777-4777-8777-777777777777", name: "Triceps Pushdown" }),
      item({ id: "88888888-8888-4888-8888-888888888888", name: "Back Squat" }),
      item({ id: "99999999-9999-4999-8999-999999999999", name: "Romanian Deadlift" }),
      item({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Leg Curl" }),
      item({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Standing Calf Raise" }),
    ];
    const user = setup({ catalog: full });
    await user.click(screen.getByRole("button", { name: "Upper / Lower (4 días)" }));
    expect(screen.getByRole("status").textContent).toContain("Plantilla cargada");
  });
});

describe("RoutineBuilder: live audit", () => {
  it("recomputes the audit as exercises are added", async () => {
    const user = setup();
    expect(screen.getByText(/Agrega ejercicios o elige una plantilla/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Añadir Bench Press al día 1" }));
    const chest = screen.getByRole("meter", { name: "Volumen semanal de Pecho" });
    expect(chest.getAttribute("aria-valuetext")).toContain("3 series por semana");
  });

  it("warns about heavy joint load on consecutive days", async () => {
    const user = setup({ initialExercises: [row({ key: "a", dayNumber: 1 }), row({ key: "b", dayNumber: 2 })] });
    expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("Hombro"))).toBe(true);
    await user.click(screen.getByRole("tab", { name: /2/ }));
    await user.click(screen.getByRole("button", { name: "Quitar Bench Press" }));
    expect(screen.queryAllByRole("alert").some((a) => a.textContent?.includes("Hombro"))).toBe(false);
  });
});

describe("RoutineBuilder: saving and starting a session", () => {
  it("saves with the user, the previous routine id, the name and the draft", async () => {
    saveRoutine.mockResolvedValue({ ok: true, data: { routineId: "r9" } });
    const user = setup({ initialName: "Mi rutina", initialExercises: [row()], routineId: "r1" });
    await user.click(screen.getByRole("button", { name: /Guardar/ }));
    await waitFor(() => expect(saveRoutine).toHaveBeenCalled());
    const [, userId, replaceId, name, draft] = saveRoutine.mock.calls[0];
    expect([userId, replaceId, name]).toEqual(["u1", "r1", "Mi rutina"]);
    expect(draft).toHaveLength(1);
    expect(await screen.findByText("Rutina guardada.")).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the error message when saving fails and does not refresh", async () => {
    saveRoutine.mockResolvedValue({ ok: false, message: "Agrega al menos un ejercicio a tu rutina." });
    const user = setup();
    await user.click(screen.getByRole("button", { name: /Guardar/ }));
    expect((await screen.findByText("Agrega al menos un ejercicio a tu rutina.")).getAttribute("role")).toBe("alert");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("only offers 'Iniciar Sesión' once the routine is saved and unchanged", async () => {
    saveRoutine.mockResolvedValue({ ok: true, data: { routineId: "r9" } });
    const user = setup({ initialName: "Mi rutina", initialExercises: [row()] });
    expect(screen.queryByRole("link", { name: /Iniciar Sesión/ })).toBeNull();
    expect(screen.getByText("Guarda tu rutina para poder iniciar una sesión.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Guardar/ }));
    const link = await screen.findByRole("link", { name: /Iniciar Sesión/ });
    expect(link.getAttribute("href")).toBe("/workout/routine-1");
    expect(link.textContent).toContain("Día 1 · Push");
  });

  it("offers the session link straight away for an already saved routine, and hides it after an edit", async () => {
    const user = setup({ initialName: "Mi rutina", initialExercises: [row()], routineId: "r1" });
    expect(screen.getByRole("link", { name: /Iniciar Sesión/ })).toBeTruthy();
    await user.type(screen.getByLabelText("Nombre"), "!");
    expect(screen.queryByRole("link", { name: /Iniciar Sesión/ })).toBeNull();
    expect(screen.getByText("Guarda primero")).toBeTruthy();
  });

  it("says so when there are no training days yet", () => {
    setup();
    expect(screen.getByText("Aún no hay días con ejercicios.")).toBeTruthy();
  });
});
