import { MUSCLE_GROUPS } from "@/lib/labels";
import type { HealthMetric, MuscleGroup, WorkoutLog } from "@/types/database";

export interface MuscleRecoveryItem {
  muscle: MuscleGroup;
  recoveryPct: number; // 0..100
  hoursSinceLast: number | null;
  lastSessionSets: number;
  status: "ready" | "recovering" | "fatigued";
}

export interface ReadinessSummary {
  score: number; // 0..100
  label: string;
  recommendation: string;
  tier: "high" | "moderate" | "low";
  signals: string[];
}

export interface PushPullBalance {
  pushSets: number;
  pullSets: number;
  ratio: number | null;
  status: "balanced" | "push_heavy" | "pull_heavy" | "no_data";
  label: string;
  message: string;
}

export interface AcwrSummary {
  acuteSets7d: number;
  chronicWeeklyAvg28d: number;
  ratio: number | null;
  status: "optimal" | "undertraining" | "overload_risk" | "warming_up";
  label: string;
  message: string;
}

export interface WeightTrendSummary {
  latestKg: number | null;
  avg7dKg: number | null;
  prevAvg7dKg: number | null;
  delta7dKg: number | null;
  latestHrvMs: number | null;
  latestVo2Max: number | null;
}

// Base full-recovery hours by muscle group size
const BASE_RECOVERY_HOURS: Record<MuscleGroup, number> = {
  piernas: 72,
  espalda: 64,
  pecho: 60,
  gluteos: 60,
  hombros: 48,
  triceps: 44,
  biceps: 44,
  core: 36,
  pantorrillas: 36,
  antebrazos: 36,
};

const PUSH_MUSCLES = new Set<MuscleGroup>(["pecho", "hombros", "triceps"]);
const PULL_MUSCLES = new Set<MuscleGroup>(["espalda", "biceps"]);

function resolveMuscle(
  log: WorkoutLog,
  muscleByExercise: Map<string, MuscleGroup>
): MuscleGroup | null {
  if (log.exercise_id) {
    const byId = muscleByExercise.get(log.exercise_id);
    if (byId) return byId;
  }
  const byName = muscleByExercise.get(log.exercise_name.toLowerCase());
  if (byName) return byName;
  return null;
}

/**
 * Estimates 0-100% recovery per muscle group based on hours since last worked,
 * set volume in that session, and average RPE.
 */
export function computeMuscleRecovery(
  logs: WorkoutLog[],
  muscleByExercise: Map<string, MuscleGroup>,
  nowMs: number
): MuscleRecoveryItem[] {
  // Find the most recent day each muscle was trained + sets & avg RPE on that day
  const latestByMuscle = new Map<
    MuscleGroup,
    { lastTs: number; dayKey: string; sets: number; rpeSum: number; rpeCount: number }
  >();

  const completed = logs
    .filter((l) => l.completed)
    .sort(
      (a, b) =>
        new Date(b.performed_at).getTime() - new Date(a.performed_at).getTime()
    );

  for (const log of completed) {
    const mg = resolveMuscle(log, muscleByExercise);
    if (!mg) continue;
    const ts = new Date(log.performed_at).getTime();
    const dayKey = log.performed_at.slice(0, 10);
    const existing = latestByMuscle.get(mg);

    if (!existing) {
      latestByMuscle.set(mg, {
        lastTs: ts,
        dayKey,
        sets: 1,
        rpeSum: log.rpe ?? 0,
        rpeCount: log.rpe != null ? 1 : 0,
      });
    } else if (existing.dayKey === dayKey) {
      existing.sets += 1;
      if (log.rpe != null) {
        existing.rpeSum += log.rpe;
        existing.rpeCount += 1;
      }
    }
  }

  return MUSCLE_GROUPS.map((muscle) => {
    const info = latestByMuscle.get(muscle);
    if (!info) {
      return {
        muscle,
        recoveryPct: 100,
        hoursSinceLast: null,
        lastSessionSets: 0,
        status: "ready",
      };
    }

    const hours = Math.max(0, (nowMs - info.lastTs) / (1000 * 60 * 60));
    const avgRpe = info.rpeCount > 0 ? info.rpeSum / info.rpeCount : 8;
    // Scale required recovery time mildly by volume & RPE
    const volumeFactor = Math.min(1.3, 0.8 + info.sets * 0.05);
    const rpeFactor = avgRpe >= 9 ? 1.15 : avgRpe <= 7 ? 0.9 : 1.0;
    const neededHours = BASE_RECOVERY_HOURS[muscle] * volumeFactor * rpeFactor;

    const pct = Math.min(100, Math.max(10, Math.round((hours / neededHours) * 100)));
    const status: MuscleRecoveryItem["status"] =
      pct >= 90 ? "ready" : pct >= 60 ? "recovering" : "fatigued";

    return {
      muscle,
      recoveryPct: pct,
      hoursSinceLast: Math.round(hours),
      lastSessionSets: info.sets,
      status,
    };
  });
}

/**
 * Computes Push vs. Pull set balance over the last 14 days.
 */
export function computePushPullBalance(
  logs: WorkoutLog[],
  muscleByExercise: Map<string, MuscleGroup>,
  nowMs: number
): PushPullBalance {
  const cutoff = nowMs - 14 * 24 * 60 * 60 * 1000;
  let pushSets = 0;
  let pullSets = 0;

  for (const log of logs) {
    if (!log.completed) continue;
    const ts = new Date(log.performed_at).getTime();
    if (ts < cutoff) continue;
    const mg = resolveMuscle(log, muscleByExercise);
    if (!mg) continue;
    if (PUSH_MUSCLES.has(mg)) pushSets += 1;
    else if (PULL_MUSCLES.has(mg)) pullSets += 1;
  }

  if (pushSets + pullSets < 4) {
    return {
      pushSets,
      pullSets,
      ratio: null,
      status: "no_data",
      label: "Sin suficientes datos",
      message: "Registra sesiones de tren superior en los últimos 14 días para evaluar el balance Empuje / Jalón.",
    };
  }

  const ratio =
    pullSets === 0
      ? 2.0
      : Math.round((pushSets / pullSets) * 100) / 100;

  if (ratio > 1.35) {
    return {
      pushSets,
      pullSets,
      ratio,
      status: "push_heavy",
      label: "Predominio Empuje",
      message: `Más empuje que jalón (${pushSets} vs ${pullSets} ser.). Añade remos o jalones para proteger hombros.`,
    };
  }
  if (ratio < 0.7) {
    return {
      pushSets,
      pullSets,
      ratio,
      status: "pull_heavy",
      label: "Predominio Jalón",
      message: `Más jalón que empuje (${pullSets} vs ${pushSets} ser.). Equilibra con press de pecho u hombros.`,
    };
  }
  return {
    pushSets,
    pullSets,
    ratio,
    status: "balanced",
    label: "Equilibrado",
    message: `Excelente simetría articular (${pushSets} empuje vs ${pullSets} jalón en 14 días).`,
  };
}

/**
 * Acute:Chronic Workload Ratio (7-day sets vs 28-day weekly average).
 */
export function computeACWR(logs: WorkoutLog[], nowMs: number): AcwrSummary {
  const d7 = nowMs - 7 * 24 * 60 * 60 * 1000;
  const d28 = nowMs - 28 * 24 * 60 * 60 * 1000;

  let acuteSets7d = 0;
  let sets28d = 0;
  const distinctWeeks = new Set<number>();

  for (const log of logs) {
    if (!log.completed) continue;
    const ts = new Date(log.performed_at).getTime();
    if (ts >= d28) {
      sets28d += 1;
      const weekBucket = Math.floor((nowMs - ts) / (7 * 24 * 60 * 60 * 1000));
      distinctWeeks.add(weekBucket);
    }
    if (ts >= d7) {
      acuteSets7d += 1;
    }
  }

  const chronicWeeklyAvg28d = Math.round((sets28d / 4) * 10) / 10;

  if (sets28d < 8 || distinctWeeks.size < 2) {
    return {
      acuteSets7d,
      chronicWeeklyAvg28d,
      ratio: null,
      status: "warming_up",
      label: "Calibrando base",
      message: "Se activa tras 2+ semanas de entrenamientos para medir carga aguda vs. crónica.",
    };
  }

  const ratio =
    chronicWeeklyAvg28d > 0
      ? Math.round((acuteSets7d / chronicWeeklyAvg28d) * 100) / 100
      : 1;

  if (ratio > 1.4) {
    return {
      acuteSets7d,
      chronicWeeklyAvg28d,
      ratio,
      status: "overload_risk",
      label: "Pico de carga",
      message: `Carga aguda ${ratio}× sobre tu media mensual. Considera un día de Técnica o Carga Baja.`,
    };
  }
  if (ratio < 0.75) {
    return {
      acuteSets7d,
      chronicWeeklyAvg28d,
      ratio,
      status: "undertraining",
      label: "Carga baja / Descarga",
      message: `Semana liviana (${ratio}× de tu media). Ideal si estás en descarga; si no, sube volumen.`,
    };
  }
  return {
    acuteSets7d,
    chronicWeeklyAvg28d,
    ratio,
    status: "optimal",
    label: "Zona óptima",
    message: `Relación ${ratio}× (rango seguro 0.8–1.3×). Progresión sostenible sin sobreentrenamiento.`,
  };
}

/**
 * 7-day moving average weight trend + latest HRV / VO2 Max.
 */
export function computeWeightTrend7d(
  healthMetrics: HealthMetric[],
  nowMs: number
): WeightTrendSummary {
  const sorted = [...healthMetrics].sort(
    (a, b) =>
      new Date(b.measured_at).getTime() - new Date(a.measured_at).getTime()
  );

  const latestWeightRow = sorted.find((h) => h.weight_kg != null);
  const latestHrvRow = sorted.find((h) => h.hrv_ms != null);
  const latestVo2Row = sorted.find((h) => h.vo2_max != null);

  const d7 = nowMs - 7 * 24 * 60 * 60 * 1000;
  const d14 = nowMs - 14 * 24 * 60 * 60 * 1000;

  const recent7 = sorted.filter(
    (h) => h.weight_kg != null && new Date(h.measured_at).getTime() >= d7
  );
  const prev7 = sorted.filter((h) => {
    const ts = new Date(h.measured_at).getTime();
    return h.weight_kg != null && ts >= d14 && ts < d7;
  });

  const avg = (arr: HealthMetric[]) =>
    arr.length > 0
      ? Math.round(
          (arr.reduce((s, x) => s + Number(x.weight_kg), 0) / arr.length) * 100
        ) / 100
      : null;

  const avg7dKg = avg(recent7);
  const prevAvg7dKg = avg(prev7);
  const delta7dKg =
    avg7dKg != null && prevAvg7dKg != null
      ? Math.round((avg7dKg - prevAvg7dKg) * 100) / 100
      : null;

  return {
    latestKg: latestWeightRow ? Number(latestWeightRow.weight_kg) : null,
    avg7dKg,
    prevAvg7dKg,
    delta7dKg,
    latestHrvMs: latestHrvRow ? Number(latestHrvRow.hrv_ms) : null,
    latestVo2Max: latestVo2Row ? Number(latestVo2Row.vo2_max) : null,
  };
}

/**
 * Combined Daily Readiness Score (0-100) combining muscle recovery, sleep, HRV/RHR, and ACWR.
 */
export function computeReadinessScore(
  recoveryList: MuscleRecoveryItem[],
  healthMetrics: HealthMetric[],
  acwr: AcwrSummary
): ReadinessSummary {
  const workedRecently = recoveryList.filter((m) => m.hoursSinceLast !== null);
  const avgMuscleRecovery =
    workedRecently.length > 0
      ? workedRecently.reduce((s, m) => s + m.recoveryPct, 0) /
        workedRecently.length
      : 92;

  let score = avgMuscleRecovery * 0.65 + 35 * 0.85; // baseline around ~85-95 when fresh
  const signals: string[] = [];

  const sortedHealth = [...healthMetrics].sort(
    (a, b) =>
      new Date(b.measured_at).getTime() - new Date(a.measured_at).getTime()
  );
  const latestSleep = sortedHealth.find((h) => h.sleep_hours != null);
  const latestHrv = sortedHealth.find((h) => h.hrv_ms != null);
  const latestRhr = sortedHealth.find((h) => h.resting_heart_rate != null);

  if (latestSleep?.sleep_hours != null) {
    const hrs = Number(latestSleep.sleep_hours);
    if (hrs >= 7.5) {
      score += 5;
      signals.push(`Sueño óptimo (${hrs}h)`);
    } else if (hrs < 6) {
      score -= 14;
      signals.push(`Poco sueño (${hrs}h)`);
    } else {
      signals.push(`Sueño aceptable (${hrs}h)`);
    }
  }

  if (latestHrv?.hrv_ms != null) {
    const hrv = Number(latestHrv.hrv_ms);
    if (hrv >= 55) {
      score += 5;
      signals.push(`HRV alto (${hrv} ms)`);
    } else if (hrv < 35) {
      score -= 10;
      signals.push(`HRV bajo (${hrv} ms)`);
    } else {
      signals.push(`HRV estable (${hrv} ms)`);
    }
  } else if (latestRhr?.resting_heart_rate != null) {
    signals.push(`FC reposo ${latestRhr.resting_heart_rate} bpm`);
  }

  if (acwr.status === "overload_risk") {
    score -= 12;
    signals.push("Pico de carga semanal");
  } else if (acwr.status === "optimal") {
    score += 3;
    signals.push("Carga semanal óptima");
  }

  const fatiguedCount = recoveryList.filter((m) => m.status === "fatigued").length;
  if (fatiguedCount > 0) {
    signals.push(`${fatiguedCount} grupo(s) en fatiga`);
  } else if (workedRecently.length > 0) {
    signals.push("Musculatura recuperada");
  }

  const finalScore = Math.min(100, Math.max(25, Math.round(score)));

  if (finalScore >= 80) {
    return {
      score: finalScore,
      tier: "high",
      label: "Listo para Carga Alta",
      recommendation:
        "Excelente disposición. Buen momento para buscar progresión de peso o PRs.",
      signals,
    };
  }
  if (finalScore >= 60) {
    return {
      score: finalScore,
      tier: "moderate",
      label: "Ideal para Carga Media",
      recommendation:
        "Entrena con volumen sólido priorizando músculos con mayor % de recuperación.",
      signals,
    };
  }
  return {
    score: finalScore,
    tier: "low",
    label: "Priorizar Técnica / Descarga",
    recommendation:
      "Fatiga acumulada detectada. Reduce carga o enfócate en técnica y movilidad hoy.",
    signals,
  };
}

export function getRelativeStrengthLabel(ratio: number): string {
  if (ratio >= 1.75) return "Élite";
  if (ratio >= 1.35) return "Avanzado";
  if (ratio >= 0.95) return "Intermedio";
  return "Base";
}
