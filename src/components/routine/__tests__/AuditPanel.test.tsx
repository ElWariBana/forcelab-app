// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuditPanel } from "../AuditPanel";
import { auditRoutine, type PlannedExercise } from "@/lib/science-engine/volumeAndRisk";

function ex(over: Partial<PlannedExercise> & { name: string }): PlannedExercise {
  return { dayNumber: 1, targetSets: 3, muscleWeights: {}, jointStress: {}, ...over };
}

const bench = (day: number, sets: number) =>
  ex({
    name: "Bench Press",
    dayNumber: day,
    targetSets: sets,
    muscleWeights: { chest: 1, front_delt: 0.5, triceps: 0.5 },
    jointStress: { shoulder: 7, elbow: 6 },
  });

const renderAudit = (planned: PlannedExercise[]) =>
  render(<AuditPanel audit={auditRoutine(planned)} hasExercises={planned.length > 0} />);

describe("AuditPanel", () => {
  it("shows a prompt instead of bars when the routine is empty", () => {
    renderAudit([]);
    expect(screen.getByText(/Agrega ejercicios o elige una plantilla/)).toBeTruthy();
    expect(screen.queryAllByRole("meter")).toHaveLength(0);
  });

  it("renders a meter per relevant muscle with its weekly volume", () => {
    renderAudit([bench(1, 10)]);
    const chest = screen.getByRole("meter", { name: "Volumen semanal de Pecho" });
    expect(chest.getAttribute("aria-valuetext")).toContain("10 series por semana");
    expect(chest.getAttribute("aria-valuetext")).toContain("Zona óptima");
  });

  it("writes the status out, so colour is never the only signal", () => {
    renderAudit([bench(1, 10)]);
    // chest 10 -> optimal; biceps 0 -> under MEV
    expect(screen.getAllByText("Zona óptima").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Sub-estimulado").length).toBeGreaterThan(0);
  });

  it("labels each of the four volume states", () => {
    // chest MEV 8, MAV max 20, MRV 22
    for (const [sets, label] of [
      [4, "Sub-estimulado"],
      [12, "Zona óptima"],
      [21, "Precaución: cerca del MRV"],
      [30, "Volumen basura: riesgo de sobreentrenamiento"],
    ] as const) {
      const { unmount } = renderAudit([bench(1, sets)]);
      const meter = screen.getByRole("meter", { name: "Volumen semanal de Pecho" });
      expect(meter.getAttribute("aria-valuetext")).toContain(label);
      unmount();
    }
  });

  it("caps the meter value at the MRV while still reporting the real volume", () => {
    renderAudit([bench(1, 40)]);
    const chest = screen.getByRole("meter", { name: "Volumen semanal de Pecho" });
    expect(chest.getAttribute("aria-valuenow")).toBe("22");
    expect(chest.getAttribute("aria-valuetext")).toContain("40 series por semana");
  });

  it("lists the landmarks of each muscle", () => {
    renderAudit([bench(1, 10)]);
    expect(screen.getAllByText(/MEV 8 · MAV 12-20 · MRV 22/).length).toBeGreaterThan(0);
  });

  it("raises a joint alert for consecutive heavy days", () => {
    renderAudit([bench(1, 4), bench(2, 4)]);
    const alerts = screen.getAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("Hombro"))).toBe(true);
  });

  it("raises no joint alert when a rest day separates the sessions", () => {
    renderAudit([bench(1, 3), bench(3, 3), ex({ name: "Row", dayNumber: 2, muscleWeights: { lats: 1 } })]);
    expect(screen.queryAllByRole("alert").some((a) => a.textContent?.includes("Hombro"))).toBe(false);
  });

  it("reports the push/pull imbalance", () => {
    renderAudit([bench(1, 10)]);
    expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("ninguna de tracción"))).toBe(true);
    expect(screen.getAllByText("Desbalance").length).toBeGreaterThan(0);
  });

  it("shows the all-clear message and balanced badges when nothing is wrong", () => {
    renderAudit([
      ex({ name: "Bench", dayNumber: 1, targetSets: 10, muscleWeights: { chest: 1 } }),
      ex({ name: "Row", dayNumber: 3, targetSets: 10, muscleWeights: { lats: 1 } }),
      ex({ name: "Squat", dayNumber: 5, targetSets: 8, muscleWeights: { quads: 1, hamstrings: 0.5, glutes: 0.5 } }),
    ]);
    expect(screen.getByText(/Sin alertas de articulaciones ni de equilibrio/)).toBeTruthy();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    expect(screen.getAllByText("Equilibrado")).toHaveLength(2);
  });

  it("shows each ratio with both volumes, and a dash when one side is empty", () => {
    renderAudit([
      ex({ name: "Bench", dayNumber: 1, targetSets: 12, muscleWeights: { chest: 1 } }),
      ex({ name: "Row", dayNumber: 3, targetSets: 8, muscleWeights: { lats: 1 } }),
    ]);
    const balance = screen.getByRole("region", { name: "Equilibrio antagonista" });
    expect(within(balance).getByText("1.5:1")).toBeTruthy();
    expect(within(balance).getByText("12 vs 8 series")).toBeTruthy();
    expect(within(balance).getByText("—")).toBeTruthy(); // quads vs posterior: both empty
  });

  it("hides muscles with no work and no minimum, but keeps those below their MEV", () => {
    renderAudit([bench(1, 10)]);
    expect(screen.queryByRole("meter", { name: "Volumen semanal de Abdominales" })).toBeNull(); // MEV 0, no work
    expect(screen.getByRole("meter", { name: "Volumen semanal de Bíceps" })).toBeTruthy(); // MEV 8, no work
  });
});
