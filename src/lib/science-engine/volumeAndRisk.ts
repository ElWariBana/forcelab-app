/**
 * Fractional weekly volume, MEV/MAV/MRV audit, joint-overlap detector and
 * antagonist balance (Sprint 3).
 *
 * Pure and deterministic: no I/O, no clock. Spanish user-facing text is built
 * here from small templates so the audit panel only has to render it.
 *
 * Scientific basis:
 *  - Fractional set counting (a set counts fully for the primary mover and as a
 *    fraction for synergists): Pelland et al. 2024, Schoenfeld et al. 2017.
 *  - Volume landmarks (MEV, MAV, MRV): Israetel et al., Renaissance Periodization.
 *    The numeric landmarks below are a practical reading of those published
 *    ranges, not a measurement. They are constants on purpose so the Product
 *    Owner can tune them in one place (see docs/sprints/SPRINT_3_HANDOFF.md).
 */

// ---------------------------------------------------------------------------
// Muscles and landmarks
// ---------------------------------------------------------------------------

export const MUSCLES = [
  "chest",
  "lats",
  "upper_back",
  "front_delt",
  "side_delt",
  "rear_delt",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "abs",
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_LABELS: Record<Muscle, string> = {
  chest: "Pecho",
  lats: "Dorsales",
  upper_back: "Espalda alta",
  front_delt: "Deltoides frontal",
  side_delt: "Deltoides lateral",
  rear_delt: "Deltoides posterior",
  biceps: "Bíceps",
  triceps: "Tríceps",
  quads: "Cuádriceps",
  hamstrings: "Isquiotibiales",
  glutes: "Glúteos",
  calves: "Pantorrillas",
  abs: "Abdominales",
};

export interface VolumeLandmarks {
  /** Minimum effective volume: below it the stimulus is too small to grow. */
  mev: number;
  /** Lower edge of the maximum adaptive volume range. */
  mavMin: number;
  /** Upper edge of the maximum adaptive volume range. */
  mavMax: number;
  /** Maximum recoverable volume: above it recovery is not keeping up. */
  mrv: number;
}

/** Fractional sets per week. */
export const VOLUME_LANDMARKS: Record<Muscle, VolumeLandmarks> = {
  chest: { mev: 8, mavMin: 12, mavMax: 20, mrv: 22 },
  lats: { mev: 8, mavMin: 14, mavMax: 22, mrv: 25 },
  upper_back: { mev: 8, mavMin: 14, mavMax: 22, mrv: 25 },
  front_delt: { mev: 0, mavMin: 6, mavMax: 8, mrv: 12 },
  side_delt: { mev: 8, mavMin: 16, mavMax: 22, mrv: 26 },
  rear_delt: { mev: 6, mavMin: 16, mavMax: 22, mrv: 26 },
  biceps: { mev: 8, mavMin: 14, mavMax: 20, mrv: 26 },
  triceps: { mev: 6, mavMin: 10, mavMax: 14, mrv: 18 },
  quads: { mev: 8, mavMin: 12, mavMax: 18, mrv: 20 },
  hamstrings: { mev: 6, mavMin: 10, mavMax: 16, mrv: 20 },
  glutes: { mev: 0, mavMin: 4, mavMax: 12, mrv: 16 },
  calves: { mev: 8, mavMin: 12, mavMax: 16, mrv: 20 },
  abs: { mev: 0, mavMin: 16, mavMax: 20, mrv: 25 },
};

export type VolumeStatus = "under_mev" | "optimal_mav" | "high_approaching_mrv" | "over_mrv";

export const VOLUME_STATUS_LABELS: Record<VolumeStatus, string> = {
  under_mev: "Sub-estimulado",
  optimal_mav: "Zona óptima",
  high_approaching_mrv: "Precaución: cerca del MRV",
  over_mrv: "Volumen basura: riesgo de sobreentrenamiento",
};

// ---------------------------------------------------------------------------
// Input model
// ---------------------------------------------------------------------------

export const JOINTS = ["shoulder", "elbow", "lower_back", "knee"] as const;
export type Joint = (typeof JOINTS)[number];

export const JOINT_LABELS: Record<Joint, string> = {
  shoulder: "Hombro",
  elbow: "Codo",
  lower_back: "Zona lumbar",
  knee: "Rodilla",
};

/** One exercise placed in the week, with its catalog biomechanics. */
export interface PlannedExercise {
  name: string;
  /** 1..7 */
  dayNumber: number;
  targetSets: number;
  /** Fraction of each set credited to a muscle, e.g. `{ chest: 1, triceps: 0.5 }`. */
  muscleWeights: Record<string, unknown>;
  /** 0..10 stress per joint. */
  jointStress: Record<string, unknown>;
}

/** Accepts only finite numbers >= 0; catalog JSON is untrusted-shaped data. */
function cleanNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// 1. Fractional weekly volume
// ---------------------------------------------------------------------------

/** Weekly fractional sets per muscle: sum of `targetSets * muscleWeight`. Unknown muscle keys are ignored. */
export function calculateWeeklyVolume(planned: PlannedExercise[]): Record<Muscle, number> {
  const totals = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  for (const exercise of planned) {
    const sets = cleanNumber(exercise.targetSets);
    for (const muscle of MUSCLES) {
      totals[muscle] += sets * cleanNumber(exercise.muscleWeights[muscle]);
    }
  }
  for (const muscle of MUSCLES) totals[muscle] = round2(totals[muscle]);
  return totals;
}

// ---------------------------------------------------------------------------
// 2. Audit against MEV / MAV / MRV
// ---------------------------------------------------------------------------

/**
 * Classifies a weekly volume:
 *  - below MEV                      -> under_mev
 *  - MEV up to and including MAV max -> optimal_mav
 *  - above MAV max, up to MRV        -> high_approaching_mrv
 *  - above MRV                       -> over_mrv
 */
export function classifyVolume(muscle: Muscle, volume: number): VolumeStatus {
  const l = VOLUME_LANDMARKS[muscle];
  if (volume < l.mev) return "under_mev";
  if (volume <= l.mavMax) return "optimal_mav";
  if (volume <= l.mrv) return "high_approaching_mrv";
  return "over_mrv";
}

export interface MuscleAudit {
  muscle: Muscle;
  label: string;
  volume: number;
  status: VolumeStatus;
  landmarks: VolumeLandmarks;
}

export function auditVolume(volumes: Record<Muscle, number>): MuscleAudit[] {
  return MUSCLES.map((muscle) => ({
    muscle,
    label: MUSCLE_LABELS[muscle],
    volume: volumes[muscle],
    status: classifyVolume(muscle, volumes[muscle]),
    landmarks: VOLUME_LANDMARKS[muscle],
  }));
}

// ---------------------------------------------------------------------------
// 3. Joint overlap in consecutive days (< 48 h)
// ---------------------------------------------------------------------------

/** A joint stress at or above this value counts as a heavy load on that joint. */
export const JOINT_STRESS_THRESHOLD = 6;

export interface JointOverlapAlert {
  joint: Joint;
  dayA: number;
  dayB: number;
  /** Exercises of each day that load the joint at or above the threshold. */
  exercisesA: string[];
  exercisesB: string[];
  message: string;
}

/** Exercises of one day that load `joint` at or above the threshold. */
function heavyOnJoint(planned: PlannedExercise[], day: number, joint: Joint): string[] {
  return planned
    .filter((e) => e.dayNumber === day && cleanNumber(e.jointStress[joint]) >= JOINT_STRESS_THRESHOLD)
    .map((e) => e.name);
}

/**
 * Looks at every pair of consecutive days, including the week wrap (day 7 -> day 1).
 * A pair raises an alert for a joint when BOTH days contain at least one exercise
 * that loads it at `JOINT_STRESS_THRESHOLD` or more. A day with no exercises is a
 * rest day, so it breaks the chain.
 */
export function detectJointOverlaps(planned: PlannedExercise[]): JointOverlapAlert[] {
  const alerts: JointOverlapAlert[] = [];
  for (let dayA = 1; dayA <= 7; dayA++) {
    const dayB = (dayA % 7) + 1;
    for (const joint of JOINTS) {
      const exercisesA = heavyOnJoint(planned, dayA, joint);
      const exercisesB = heavyOnJoint(planned, dayB, joint);
      if (exercisesA.length === 0 || exercisesB.length === 0) continue;
      alerts.push({
        joint,
        dayA,
        dayB,
        exercisesA,
        exercisesB,
        message:
          `${JOINT_LABELS[joint]}: el Día ${dayA} y el Día ${dayB} se entrenan seguidos y los dos cargan esta articulación ` +
          `(${exercisesA.join(", ")} / ${exercisesB.join(", ")}). Deja al menos 48 h entre ambos o baja la carga de uno.`,
      });
    }
  }
  return alerts;
}

// ---------------------------------------------------------------------------
// 4. Antagonist balance
// ---------------------------------------------------------------------------

/** Above this larger:smaller ratio the imbalance is reported. */
export const BALANCE_RATIO_LIMIT = 1.4;

const PUSH: Muscle[] = ["chest", "front_delt", "side_delt", "triceps"];
const PULL: Muscle[] = ["lats", "upper_back", "rear_delt", "biceps"];
const QUADS: Muscle[] = ["quads"];
const POSTERIOR: Muscle[] = ["hamstrings", "glutes"];

export interface BalanceAudit {
  id: "push_pull" | "quads_posterior";
  title: string;
  labelA: string;
  labelB: string;
  volumeA: number;
  volumeB: number;
  /** Larger side divided by the smaller side; null when one side has no work (or both). */
  ratio: number | null;
  /** The larger side, or null when both are equal or empty. */
  dominant: "A" | "B" | null;
  alert: string | null;
}

function sum(volumes: Record<Muscle, number>, muscles: Muscle[]): number {
  return round2(muscles.reduce((n, m) => n + volumes[m], 0));
}

function balance(
  id: BalanceAudit["id"],
  title: string,
  labelA: string,
  labelB: string,
  volumeA: number,
  volumeB: number,
): BalanceAudit {
  const larger = Math.max(volumeA, volumeB);
  const smaller = Math.min(volumeA, volumeB);
  const dominant: BalanceAudit["dominant"] = volumeA === volumeB ? null : volumeA > volumeB ? "A" : "B";
  const ratio = smaller > 0 ? round2(larger / smaller) : null;

  let alert: string | null = null;
  if (larger > 0) {
    const bigLabel = dominant === "A" ? labelA : labelB;
    const smallLabel = dominant === "A" ? labelB : labelA;
    if (smaller === 0) {
      alert = `${title}: tienes ${larger} series de ${bigLabel} y ninguna de ${smallLabel}. Añade trabajo de ${smallLabel}.`;
    } else if (ratio !== null && ratio > BALANCE_RATIO_LIMIT) {
      alert = `${title}: ${bigLabel} supera a ${smallLabel} en ${ratio}:1 (el límite es ${BALANCE_RATIO_LIMIT}:1). Sube el volumen de ${smallLabel} o baja el de ${bigLabel}.`;
    }
  }
  return { id, title, labelA, labelB, volumeA, volumeB, ratio, dominant, alert };
}

export function auditBalance(volumes: Record<Muscle, number>): BalanceAudit[] {
  return [
    balance("push_pull", "Empuje vs. tracción", "empuje", "tracción", sum(volumes, PUSH), sum(volumes, PULL)),
    balance(
      "quads_posterior",
      "Cuádriceps vs. cadena posterior",
      "cuádriceps",
      "cadena posterior",
      sum(volumes, QUADS),
      sum(volumes, POSTERIOR),
    ),
  ];
}

// ---------------------------------------------------------------------------
// Everything at once
// ---------------------------------------------------------------------------

export interface RoutineAudit {
  volumes: Record<Muscle, number>;
  muscles: MuscleAudit[];
  jointAlerts: JointOverlapAlert[];
  balances: BalanceAudit[];
}

export function auditRoutine(planned: PlannedExercise[]): RoutineAudit {
  const volumes = calculateWeeklyVolume(planned);
  return {
    volumes,
    muscles: auditVolume(volumes),
    jointAlerts: detectJointOverlaps(planned),
    balances: auditBalance(volumes),
  };
}
