import { describe, expect, it } from "vitest";
import {
  BALANCE_RATIO_LIMIT,
  JOINT_STRESS_THRESHOLD,
  MUSCLES,
  VOLUME_LANDMARKS,
  auditBalance,
  auditRoutine,
  auditVolume,
  calculateWeeklyVolume,
  classifyVolume,
  detectJointOverlaps,
  type Muscle,
  type PlannedExercise,
} from "../volumeAndRisk";

function exercise(over: Partial<PlannedExercise> & { name: string }): PlannedExercise {
  return { dayNumber: 1, targetSets: 3, muscleWeights: {}, jointStress: {}, ...over };
}

const bench = (dayNumber = 1, targetSets = 4) =>
  exercise({
    name: "Bench Press",
    dayNumber,
    targetSets,
    muscleWeights: { chest: 1, front_delt: 0.5, triceps: 0.5 },
    jointStress: { shoulder: 7, elbow: 6, lower_back: 2, knee: 0 },
  });

function zeroVolumes(over: Partial<Record<Muscle, number>> = {}): Record<Muscle, number> {
  return { ...(Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>), ...over };
}

describe("calculateWeeklyVolume", () => {
  it("returns zero for every muscle with an empty routine", () => {
    const v = calculateWeeklyVolume([]);
    expect(Object.keys(v)).toHaveLength(MUSCLES.length);
    expect(Object.values(v).every((n) => n === 0)).toBe(true);
  });

  it("credits the primary mover fully and the synergists fractionally", () => {
    const v = calculateWeeklyVolume([bench()]); // 4 sets
    expect(v.chest).toBe(4);
    expect(v.front_delt).toBe(2);
    expect(v.triceps).toBe(2);
    expect(v.biceps).toBe(0);
  });

  it("adds direct work and synergist work from different exercises", () => {
    const pushdown = exercise({
      name: "Pushdown",
      dayNumber: 2,
      targetSets: 3,
      muscleWeights: { triceps: 1 },
    });
    const v = calculateWeeklyVolume([bench(), pushdown]);
    // 4 sets * 0.5 (bench synergist) + 3 sets * 1 (direct) = 5
    expect(v.triceps).toBe(5);
  });

  it("rounds away floating point noise", () => {
    const e = exercise({ name: "x", targetSets: 3, muscleWeights: { chest: 0.1 } });
    expect(calculateWeeklyVolume([e, e, e]).chest).toBe(0.9);
  });

  it("ignores muscle keys that are not tracked", () => {
    const e = exercise({ name: "x", targetSets: 5, muscleWeights: { chest: 1, forearms: 1 } });
    const v = calculateWeeklyVolume([e]);
    expect(v.chest).toBe(5);
    expect("forearms" in v).toBe(false);
  });

  it.each([
    ["negative", -1],
    ["string", "1"],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["null", null],
  ])("treats a %s weight as zero", (_label, weight) => {
    const e = exercise({ name: "x", targetSets: 4, muscleWeights: { chest: weight } });
    expect(calculateWeeklyVolume([e]).chest).toBe(0);
  });

  it("treats invalid sets as zero", () => {
    const e = exercise({ name: "x", targetSets: Number.NaN, muscleWeights: { chest: 1 } });
    expect(calculateWeeklyVolume([e]).chest).toBe(0);
  });
});

describe("classifyVolume (both sides of every threshold)", () => {
  const chest = VOLUME_LANDMARKS.chest; // mev 8, mavMax 20, mrv 22

  it("is under_mev just below the MEV and optimal exactly at it", () => {
    expect(classifyVolume("chest", chest.mev - 0.5)).toBe("under_mev");
    expect(classifyVolume("chest", chest.mev)).toBe("optimal_mav");
  });

  it("is optimal up to and including the top of the MAV range", () => {
    expect(classifyVolume("chest", chest.mavMax)).toBe("optimal_mav");
    expect(classifyVolume("chest", chest.mavMax + 0.5)).toBe("high_approaching_mrv");
  });

  it("is high up to and including the MRV, and over_mrv above it", () => {
    expect(classifyVolume("chest", chest.mrv)).toBe("high_approaching_mrv");
    expect(classifyVolume("chest", chest.mrv + 0.5)).toBe("over_mrv");
  });

  it("treats zero volume as under_mev for muscles that need work", () => {
    expect(classifyVolume("chest", 0)).toBe("under_mev");
  });

  it("does not flag zero volume for muscles whose MEV is 0 (front delts, glutes, abs)", () => {
    expect(classifyVolume("front_delt", 0)).toBe("optimal_mav");
    expect(classifyVolume("glutes", 0)).toBe("optimal_mav");
  });

  it("keeps every landmark set ordered: mev <= mavMin <= mavMax <= mrv", () => {
    for (const muscle of MUSCLES) {
      const l = VOLUME_LANDMARKS[muscle];
      expect(l.mev).toBeLessThanOrEqual(l.mavMin);
      expect(l.mavMin).toBeLessThanOrEqual(l.mavMax);
      expect(l.mavMax).toBeLessThanOrEqual(l.mrv);
    }
  });
});

describe("auditVolume", () => {
  it("returns one row per muscle with Spanish labels and the matching status", () => {
    const rows = auditVolume(zeroVolumes({ chest: 25, biceps: 14 }));
    expect(rows).toHaveLength(MUSCLES.length);
    const chest = rows.find((r) => r.muscle === "chest")!;
    expect(chest.label).toBe("Pecho");
    expect(chest.status).toBe("over_mrv");
    expect(rows.find((r) => r.muscle === "biceps")!.status).toBe("optimal_mav");
  });
});

describe("detectJointOverlaps", () => {
  it("raises an alert when two consecutive days both load a joint at the threshold", () => {
    const alerts = detectJointOverlaps([bench(1), bench(2)]);
    const shoulder = alerts.find((a) => a.joint === "shoulder");
    expect(shoulder).toMatchObject({ dayA: 1, dayB: 2 });
    expect(shoulder!.message).toContain("Hombro");
    expect(shoulder!.message).toContain("Día 1");
    expect(shoulder!.message).toContain("Día 2");
    // elbow stress is exactly 6, which is the threshold
    expect(alerts.some((a) => a.joint === "elbow")).toBe(true);
  });

  it("does not alert when stress is one point below the threshold", () => {
    const soft = (day: number) =>
      exercise({ name: "Soft", dayNumber: day, jointStress: { shoulder: JOINT_STRESS_THRESHOLD - 1 } });
    expect(detectJointOverlaps([soft(1), soft(2)])).toEqual([]);
  });

  it("alerts at exactly the threshold", () => {
    const at = (day: number) =>
      exercise({ name: "At", dayNumber: day, jointStress: { knee: JOINT_STRESS_THRESHOLD } });
    expect(detectJointOverlaps([at(3), at(4)])).toHaveLength(1);
  });

  it("does not alert when a rest day separates the sessions", () => {
    expect(detectJointOverlaps([bench(1), bench(3)])).toEqual([]);
  });

  it("does not alert when only one of two consecutive days is heavy", () => {
    const light = exercise({ name: "Curl", dayNumber: 2, jointStress: { elbow: 3 } });
    expect(detectJointOverlaps([bench(1), light])).toEqual([]);
  });

  it("wraps the week: day 7 followed by day 1", () => {
    const alerts = detectJointOverlaps([bench(7), bench(1)]);
    const shoulder = alerts.find((a) => a.joint === "shoulder");
    expect(shoulder).toMatchObject({ dayA: 7, dayB: 1 });
  });

  it("does not treat day 1 and day 7 as consecutive in the other direction", () => {
    // 7 -> 1 is one pair. Without day 7 work there is nothing to flag.
    expect(detectJointOverlaps([bench(1), bench(5)])).toEqual([]);
  });

  it("lists the exercises responsible on both days", () => {
    const squat = exercise({ name: "Squat", dayNumber: 1, jointStress: { knee: 8, lower_back: 7 } });
    const deadlift = exercise({ name: "Deadlift", dayNumber: 2, jointStress: { lower_back: 9 } });
    const alerts = detectJointOverlaps([squat, deadlift]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ joint: "lower_back", exercisesA: ["Squat"], exercisesB: ["Deadlift"] });
    expect(alerts[0].message).toContain("Zona lumbar");
  });

  it("reports one alert per joint and pair of days", () => {
    const multi = (day: number) =>
      exercise({ name: `M${day}`, dayNumber: day, jointStress: { shoulder: 8, elbow: 8 } });
    const alerts = detectJointOverlaps([multi(2), multi(3)]);
    expect(alerts.map((a) => a.joint).sort()).toEqual(["elbow", "shoulder"]);
  });

  it("ignores malformed stress values", () => {
    const bad = (day: number) =>
      exercise({ name: "Bad", dayNumber: day, jointStress: { shoulder: "9", knee: Number.NaN, elbow: -9 } });
    expect(detectJointOverlaps([bad(1), bad(2)])).toEqual([]);
  });

  it("returns nothing for an empty routine", () => {
    expect(detectJointOverlaps([])).toEqual([]);
  });
});

describe("auditBalance", () => {
  const byId = (volumes: Record<Muscle, number>, id: string) => auditBalance(volumes).find((b) => b.id === id)!;

  it("sums push and pull from their muscles", () => {
    const b = byId(zeroVolumes({ chest: 10, front_delt: 2, side_delt: 4, triceps: 6, lats: 8, upper_back: 8, rear_delt: 4, biceps: 6 }), "push_pull");
    expect(b.volumeA).toBe(22);
    expect(b.volumeB).toBe(26);
    expect(b.alert).toBeNull();
  });

  it("flags push dominance above 1.4:1", () => {
    const b = byId(zeroVolumes({ chest: 15, lats: 10 }), "push_pull"); // 1.5
    expect(b.ratio).toBe(1.5);
    expect(b.dominant).toBe("A");
    expect(b.alert).toContain("empuje");
    expect(b.alert).toContain("1.5:1");
  });

  it("does not flag exactly 1.4:1", () => {
    const b = byId(zeroVolumes({ chest: 14, lats: 10 }), "push_pull");
    expect(b.ratio).toBe(1.4);
    expect(BALANCE_RATIO_LIMIT).toBe(1.4);
    expect(b.alert).toBeNull();
  });

  it("flags pull dominance too (the ratio is symmetric)", () => {
    const b = byId(zeroVolumes({ chest: 10, lats: 16 }), "push_pull");
    expect(b.dominant).toBe("B");
    expect(b.alert).toContain("tracción supera a empuje");
  });

  it("flags quads over posterior chain", () => {
    const b = byId(zeroVolumes({ quads: 16, hamstrings: 6, glutes: 4 }), "quads_posterior"); // 16 / 10
    expect(b.volumeB).toBe(10);
    expect(b.ratio).toBe(1.6);
    expect(b.alert).toContain("cuádriceps");
  });

  it("flags posterior chain over quads", () => {
    const b = byId(zeroVolumes({ quads: 6, hamstrings: 8, glutes: 8 }), "quads_posterior");
    expect(b.dominant).toBe("B");
    expect(b.alert).toContain("cadena posterior supera a cuádriceps");
  });

  it("gives a clear message when one side has no work at all", () => {
    const b = byId(zeroVolumes({ chest: 12 }), "push_pull");
    expect(b.ratio).toBeNull();
    expect(b.alert).toContain("ninguna de tracción");
  });

  it("is silent when both sides are empty", () => {
    const b = byId(zeroVolumes(), "push_pull");
    expect(b.ratio).toBeNull();
    expect(b.dominant).toBeNull();
    expect(b.alert).toBeNull();
  });

  it("has no dominant side when both are equal", () => {
    const b = byId(zeroVolumes({ chest: 10, lats: 10 }), "push_pull");
    expect(b.ratio).toBe(1);
    expect(b.dominant).toBeNull();
    expect(b.alert).toBeNull();
  });
});

describe("auditRoutine", () => {
  it("combines volume, status, joint alerts and balance", () => {
    const audit = auditRoutine([bench(1, 12), bench(2, 12)]);
    expect(audit.volumes.chest).toBe(24);
    expect(audit.muscles.find((m) => m.muscle === "chest")!.status).toBe("over_mrv");
    expect(audit.jointAlerts.length).toBeGreaterThan(0);
    expect(audit.balances).toHaveLength(2);
    expect(audit.balances[0].alert).not.toBeNull();
  });

  it("is deterministic: the same input gives the same output", () => {
    const input = [bench(1), bench(2)];
    expect(auditRoutine(input)).toEqual(auditRoutine(input));
  });

  it("does not mutate its input", () => {
    const input = [bench(1)];
    const copy = JSON.parse(JSON.stringify(input));
    auditRoutine(input);
    expect(input).toEqual(copy);
  });
});
