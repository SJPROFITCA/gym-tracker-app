import { displayToKg, getWeightStep, kgToDisplay } from "@/lib/units";
import type { WeightUnit, WorkoutLog } from "@/types/database";

export interface ProgressionSuggestion {
  action: "increase" | "hold";
  suggestedWeightKg: number;
  suggestedDisplay: number;
  reason: string;
}

export interface ExerciseSessionSummary {
  dateIso: string;
  dateLabel: string;
  sets: {
    round: number;
    weightKg: number;
    reps: number;
    rpe: number | null;
    notes: string | null;
  }[];
  maxWeightKg: number;
}

export interface TrainerAlert {
  type: "fatigue" | "plateau";
  exerciseName: string;
  message: string;
}

export function getExerciseHistorySessions(
  logs: WorkoutLog[],
  exerciseName: string,
  limit = 5
): ExerciseSessionSummary[] {
  const filtered = logs
    .filter((l) => l.exercise_name === exerciseName && l.completed)
    .sort(
      (a, b) =>
        new Date(b.performed_at).getTime() - new Date(a.performed_at).getTime()
    );

  const byDay = new Map<string, ExerciseSessionSummary>();

  for (const log of filtered) {
    const dayKey = log.performed_at.slice(0, 10);
    let bucket = byDay.get(dayKey);
    if (!bucket) {
      const d = new Date(log.performed_at);
      bucket = {
        dateIso: log.performed_at,
        dateLabel: `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`,
        sets: [],
        maxWeightKg: 0,
      };
      byDay.set(dayKey, bucket);
    }
    const w = Number(log.weight_kg) || 0;
    bucket.sets.push({
      round: log.round_number,
      weightKg: w,
      reps: log.reps_completed,
      rpe: log.rpe,
      notes: log.notes,
    });
    if (w > bucket.maxWeightKg) bucket.maxWeightKg = w;
  }

  return Array.from(byDay.values())
    .map((s) => ({
      ...s,
      sets: s.sets.sort((a, b) => a.round - b.round),
    }))
    .slice(0, limit);
}

/**
 * Progressive overload suggestion based on the student's previous session for this exercise:
 * - If they hit >= targetReps on their working sets with RPE <= 8 (or no RPE logged) -> suggest +2.5 kg / +5 lb
 * - If they hit RPE >= 9.5 or missed targetReps -> suggest holding weight to consolidate technique
 */
export function getProgressiveOverloadSuggestion(
  logs: WorkoutLog[],
  exerciseName: string,
  targetReps: number,
  unit: WeightUnit
): ProgressionSuggestion | null {
  const sessions = getExerciseHistorySessions(logs, exerciseName, 2);
  if (sessions.length === 0) return null;

  const latest = sessions[0];
  if (latest.maxWeightKg <= 0 || latest.sets.length === 0) return null;

  const allMetReps = latest.sets.every((s) => s.reps >= targetReps);
  const maxRpe = Math.max(
    ...latest.sets.map((s) => (s.rpe !== null ? Number(s.rpe) : 0))
  );
  const hasHighFatigue = maxRpe >= 9.5;

  const currentDisplay = kgToDisplay(latest.maxWeightKg, unit);
  const step = getWeightStep(unit);

  if (allMetReps && !hasHighFatigue && maxRpe <= 8.5) {
    const nextDisplay = currentDisplay + step;
    return {
      action: "increase",
      suggestedWeightKg: displayToKg(nextDisplay, unit),
      suggestedDisplay: nextDisplay,
      reason:
        maxRpe > 0
          ? `Cumpliste ${targetReps} reps con RPE ${maxRpe} · listo para subir +${step} ${unit}`
          : `Cumpliste todas las reps objetivo · listo para subir +${step} ${unit}`,
    };
  }

  if (hasHighFatigue || !allMetReps) {
    return {
      action: "hold",
      suggestedWeightKg: latest.maxWeightKg,
      suggestedDisplay: currentDisplay,
      reason: hasHighFatigue
        ? `RPE ${maxRpe} en la última sesión · mantén ${currentDisplay} ${unit} y consolida`
        : `Faltaron reps para ${targetReps} · mantén ${currentDisplay} ${unit} hoy`,
    };
  }

  return null;
}

/**
 * Detects plateau (3+ sessions with same max weight) or repeated high fatigue (RPE >= 9.5)
 * for the Trainer Analytics dashboard.
 */
export function detectTrainerAlerts(logs: WorkoutLog[]): TrainerAlert[] {
  const exerciseNames = Array.from(new Set(logs.map((l) => l.exercise_name)));
  const alerts: TrainerAlert[] = [];

  for (const name of exerciseNames) {
    const sessions = getExerciseHistorySessions(logs, name, 4);
    if (sessions.length < 2) continue;

    // Fatigue alert: 2+ of last 3 sessions had RPE >= 9.5
    const recent3 = sessions.slice(0, 3);
    const highRpeCount = recent3.filter((s) =>
      s.sets.some((set) => set.rpe !== null && Number(set.rpe) >= 9.5)
    ).length;

    if (highRpeCount >= 2) {
      alerts.push({
        type: "fatigue",
        exerciseName: name,
        message: `RPE 9.5–10 repetido en ${highRpeCount} de las últimas ${recent3.length} sesiones. Considerar descarga o bajar carga.`,
      });
      continue;
    }

    // Plateau alert: 3+ consecutive sessions with identical max weight (>0)
    if (sessions.length >= 3) {
      const w0 = sessions[0].maxWeightKg;
      const w1 = sessions[1].maxWeightKg;
      const w2 = sessions[2].maxWeightKg;
      if (w0 > 0 && Math.abs(w0 - w1) < 0.25 && Math.abs(w1 - w2) < 0.25) {
        alerts.push({
          type: "plateau",
          exerciseName: name,
          message: `3 sesiones seguidas con el mismo peso máximo. Evaluar micro-carga, cambio de reps o variante.`,
        });
      }
    }
  }

  return alerts.slice(0, 5);
}
