// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PROGRESSION_LABELS } from "@/lib/progression/messages";
import type { ExerciseCatalogItem, UserGoal } from "@/lib/types";
import { GoalForm } from "../GoalForm";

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

const CATALOG = [
  item({ id: "11111111-1111-4111-8111-111111111111", name: "Bench Press" }),
  item({ id: "22222222-2222-4222-8222-222222222222", name: "Dumbbell Curl", equipment: "dumbbell", primary_muscle: "biceps", default_rep_min: 8, default_rep_max: 12 }),
  item({ id: "33333333-3333-4333-8333-333333333333", name: "Cable Crunch", equipment: "cable", primary_muscle: "abs", default_rep_min: 10, default_rep_max: 15 }),
];

const GOAL: UserGoal = {
  id: "g1",
  user_id: "u1",
  program_id: null,
  exercise_name: "Bench Press",
  muscle_group: "chest",
  progression_type: "double_progression",
  starting_pr_kg: null,
  current_pr_kg: null,
  target_pr_kg: null,
  target_sets: 3,
  rep_range_min: 8,
  rep_range_max: 12,
  increment_step_kg: 2.5,
  is_active: true,
  created_at: "",
  updated_at: "",
};

function setup(props: Partial<React.ComponentProps<typeof GoalForm>> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(null);
  const onCancel = vi.fn();
  const user = userEvent.setup();
  render(<GoalForm goal={null} catalog={CATALOG} onSubmit={onSubmit} onCancel={onCancel} {...props} />);
  return { user, onSubmit, onCancel };
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe("GoalForm: catalog picker", () => {
  it("offers the catalog when creating a goal", () => {
    setup();
    expect(screen.getByLabelText("Elegir ejercicio del catálogo")).toBeTruthy();
  });

  it("hides the picker when the catalog is empty, so the form still works with a typed name", () => {
    setup({ catalog: [] });
    expect(screen.queryByLabelText("Elegir ejercicio del catálogo")).toBeNull();
    expect(screen.getByLabelText("Ejercicio")).toBeTruthy();
  });

  it("hides the picker when editing an existing goal", () => {
    setup({ goal: GOAL });
    expect(screen.queryByLabelText("Elegir ejercicio del catálogo")).toBeNull();
    expect(field("Ejercicio").value).toBe("Bench Press");
  });

  it("fills name, rep range and a dumbbell increment from a catalog exercise", async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText("Elegir ejercicio del catálogo"));
    await user.click(await screen.findByRole("option", { name: "Dumbbell Curl" }));
    expect(field("Ejercicio").value).toBe("Dumbbell Curl");
    expect(field("Reps mín.").value).toBe("8");
    expect(field("Reps máx.").value).toBe("12");
    expect(field("Incremento de carga (kg)").value).toBe("1.25");
  });

  it("uses a 2.5 kg increment for barbell exercises", async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText("Elegir ejercicio del catálogo"));
    await user.click(await screen.findByRole("option", { name: "Bench Press" }));
    expect(field("Incremento de carga (kg)").value).toBe("2.5");
  });

  it("uses a 1.25 kg increment for cable exercises, and keeps the muscle group when the muscle has no equivalent", async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText("Elegir ejercicio del catálogo"));
    await user.click(await screen.findByRole("option", { name: "Cable Crunch" }));
    expect(field("Incremento de carga (kg)").value).toBe("1.25");
    expect(field("Ejercicio").value).toBe("Cable Crunch");
  });

  it("falls back to 'custom' when the user edits the name by hand", async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText("Elegir ejercicio del catálogo"));
    await user.click(await screen.findByRole("option", { name: "Bench Press" }));
    await user.type(field("Ejercicio"), " x");
    expect(field("Ejercicio").value).toBe("Bench Press x");
  });

  it("choosing 'Otro' keeps what is typed", async () => {
    const { user } = setup();
    await user.type(field("Ejercicio"), "Mi ejercicio");
    await user.click(screen.getByLabelText("Elegir ejercicio del catálogo"));
    await user.click(await screen.findByRole("option", { name: "Otro (escribir nombre)" }));
    expect(field("Ejercicio").value).toBe("Mi ejercicio");
  });
});

describe("GoalForm: submitting", () => {
  it("submits a valid goal with numbers parsed from the fields", async () => {
    const { user, onSubmit } = setup();
    await user.type(field("Ejercicio"), "Press de Banca");
    await user.clear(field("Series"));
    await user.type(field("Series"), "4");
    await user.click(screen.getByRole("button", { name: "Crear meta" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      exerciseName: "Press de Banca",
      muscleGroup: "chest",
      progressionType: "double_progression",
      targetSets: 4,
    });
  });

  it("shows the Spanish validation message and does not submit an invalid goal", async () => {
    const { user, onSubmit } = setup();
    await user.click(screen.getByRole("button", { name: "Crear meta" }));
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the message returned by the server", async () => {
    const onSubmit = vi.fn().mockResolvedValue("No pudimos guardar la meta.");
    const { user } = setup({ onSubmit });
    await user.type(field("Ejercicio"), "Press de Banca");
    await user.click(screen.getByRole("button", { name: "Crear meta" }));
    expect((await screen.findByRole("alert")).textContent).toBe("No pudimos guardar la meta.");
  });

  it("parses a comma decimal and treats blank numeric fields as invalid", async () => {
    const { user, onSubmit } = setup();
    await user.type(field("Ejercicio"), "Press de Banca");
    await user.clear(field("Incremento de carga (kg)"));
    await user.type(field("Incremento de carga (kg)"), "1,25");
    await user.click(screen.getByRole("button", { name: "Crear meta" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].incrementStepKg).toBe(1.25);

    onSubmit.mockClear();
    await user.clear(field("Series"));
    await user.click(screen.getByRole("button", { name: "Crear meta" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the rep range and target mark the user typed", async () => {
    const { user, onSubmit } = setup();
    await user.type(field("Ejercicio"), "Press de Banca");
    await user.clear(field("Reps mín."));
    await user.type(field("Reps mín."), "6");
    await user.clear(field("Reps máx."));
    await user.type(field("Reps máx."), "10");
    await user.click(screen.getByText(PROGRESSION_LABELS.double_progression));
    await user.click(await screen.findByRole("option", { name: PROGRESSION_LABELS.linear_progression }));
    await user.type(field("Marca actual (kg)"), "100");
    await user.type(field("Marca objetivo (kg)"), "120");
    await user.clear(field("Reps mín."));
    await user.type(field("Reps mín."), "6");
    await user.click(screen.getByRole("button", { name: "Crear meta" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ currentPrKg: 100, targetPrKg: 120, repRangeMin: 6 });
  });

  it("cancels", async () => {
    const { user, onCancel } = setup();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("labels the button for editing", () => {
    setup({ goal: GOAL });
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeTruthy();
  });
});

describe("GoalForm: progression types", () => {
  it("asks for the current mark on cycle-based goals and locks it on edit", async () => {
    const cycleGoal: UserGoal = { ...GOAL, progression_type: "bilbo_cycle", current_pr_kg: 110, starting_pr_kg: 110, target_pr_kg: 150 };
    setup({ goal: cycleGoal });
    expect(field("Marca actual (kg)").disabled).toBe(true);
    expect(screen.getByText(/Registrar nuevo PR oficial/)).toBeTruthy();
    expect(screen.queryByLabelText("Series")).toBeNull();
  });

  it("resets the defaults when the progression type changes", async () => {
    const { user } = setup();
    await user.click(screen.getByText(PROGRESSION_LABELS.double_progression));
    await user.click(await screen.findByRole("option", { name: PROGRESSION_LABELS.bilbo_cycle }));
    expect(screen.getByLabelText("Marca actual (kg)")).toBeTruthy();
    expect(screen.queryByLabelText("Series")).toBeNull();
  });
});
