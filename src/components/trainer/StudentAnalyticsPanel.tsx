"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Flame,
  Gauge,
  HeartPulse,
  History,
  MessageSquare,
  Scale,
  Search,
  TrendingUp,
  Trophy,
  Wind,
} from "lucide-react";
import { MUSCLE_GROUP_LABELS, SESSION_TYPE_META } from "@/lib/labels";
import {
  computeACWR,
  computeMuscleRecovery,
  computePushPullBalance,
  computeReadinessScore,
  computeWeightTrend7d,
  getRelativeStrengthLabel,
} from "@/lib/analyticsPro";
import { detectTrainerAlerts } from "@/lib/progression";
import { estimate1RMKg, formatWeight, kgToDisplay } from "@/lib/units";
import { BodyHeatmapSvg } from "@/components/BodyHeatmapSvg";
import { BodyProgressSection } from "@/components/BodyProgressSection";
import { SimpleLineChart, type ChartPoint } from "@/components/SimpleLineChart";
import type {
  ExerciseCatalogItem,
  HealthMetric,
  MuscleGroup,
  SessionType,
  WeightUnit,
  WorkoutLog,
} from "@/types/database";

interface StudentAnalyticsPanelProps {
  studentId: string;
  logs: WorkoutLog[];
  healthMetrics: HealthMetric[];
  weightUnit: WeightUnit;
  catalog?: ExerciseCatalogItem[];
  canEditBodyProgress?: boolean;
  historyWindowDays?: number | null;
  showPhotoCompareSlider?: boolean;
}

function formatShortDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function StudentAnalyticsPanel({
  studentId,
  logs,
  healthMetrics,
  weightUnit,
  catalog = [],
  canEditBodyProgress = false,
  historyWindowDays = null,
  showPhotoCompareSlider = false,
}: StudentAnalyticsPanelProps) {
  const exerciseNames = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => set.add(l.exercise_name));
    return Array.from(set).sort();
  }, [logs]);

  const [selectedExercise, setSelectedExercise] = useState<string>("");
  const [historyQuery, setHistoryQuery] = useState<string>("");
  const [expandedSessionKey, setExpandedSessionKey] = useState<string | null>(
    null
  );
  const [visibleSessionsCount, setVisibleSessionsCount] = useState<number>(8);
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const activeExercise =
    selectedExercise && exerciseNames.includes(selectedExercise)
      ? selectedExercise
      : exerciseNames[0] || "";

  // Map exercise_id / exercise_name -> muscle_group for weekly muscle volume
  const muscleByExercise = useMemo(() => {
    const map = new Map<string, MuscleGroup>();
    for (const c of catalog) {
      map.set(c.id, c.muscle_group);
      map.set(c.name.toLowerCase(), c.muscle_group);
    }
    return map;
  }, [catalog]);

  // Last 7 days adherence + weekly sets per muscle group + recent notes
  const { last7Days, daysTrainedThisWeek, weeklyMuscleSets, topPRs, recentNotes } =
    useMemo(() => {
      const now = new Date();
      const dayKeysSet = new Set<string>();
      for (const l of logs) {
        if (l.completed) dayKeysSet.add(l.performed_at.slice(0, 10));
      }

      const dayNames = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
      const days: { key: string; label: string; trained: boolean }[] = [];
      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date(now);
        d.setDate(now.getDate() - offset);
        const key = d.toISOString().slice(0, 10);
        days.push({
          key,
          label: dayNames[d.getDay()],
          trained: dayKeysSet.has(key),
        });
      }

      const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
      const muscleCounts = new Map<MuscleGroup, number>();
      const prMap = new Map<
        string,
        { name: string; maxWeightKg: number; best1RMKg: number; bestReps: number }
      >();

      for (const l of logs) {
        if (!l.completed) continue;
        const ts = new Date(l.performed_at).getTime();

        if (ts >= sevenDaysAgo) {
          const mg =
            (l.exercise_id ? muscleByExercise.get(l.exercise_id) : undefined) ||
            muscleByExercise.get(l.exercise_name.toLowerCase());
          if (mg) {
            muscleCounts.set(mg, (muscleCounts.get(mg) || 0) + 1);
          }
        }

        const w = Number(l.weight_kg) || 0;
        const r = Number(l.reps_completed) || 0;
        const est = estimate1RMKg(w, r);
        const prev = prMap.get(l.exercise_name);
        if (!prev || est > prev.best1RMKg || w > prev.maxWeightKg) {
          prMap.set(l.exercise_name, {
            name: l.exercise_name,
            maxWeightKg: Math.max(prev?.maxWeightKg || 0, w),
            best1RMKg: Math.max(prev?.best1RMKg || 0, est),
            bestReps: est > (prev?.best1RMKg || 0) ? r : prev?.bestReps || r,
          });
        }
      }

      const sortedMuscles = Array.from(muscleCounts.entries())
        .map(([muscle, sets]) => ({ muscle, sets }))
        .sort((a, b) => b.sets - a.sets);

      const sortedPRs = Array.from(prMap.values())
        .filter((p) => p.maxWeightKg > 0)
        .sort((a, b) => b.best1RMKg - a.best1RMKg)
        .slice(0, 6);

      const notesList = logs
        .filter((l) => l.notes && l.notes.trim().length > 0)
        .slice(0, 5);

      return {
        last7Days: days,
        daysTrainedThisWeek: days.filter((d) => d.trained).length,
        weeklyMuscleSets: sortedMuscles,
        topPRs: sortedPRs,
        recentNotes: notesList,
      };
    }, [logs, muscleByExercise]);

  // Group logs by day for active exercise
  const { exerciseChartPoints, bySessionType } = useMemo(() => {
    const filtered = logs
      .filter((l) => l.exercise_name === activeExercise && l.completed)
      .sort(
        (a, b) =>
          new Date(a.performed_at).getTime() - new Date(b.performed_at).getTime()
      );

    const byDay = new Map<
      string,
      { dateIso: string; maxWeightKg: number; sessionType: SessionType | null }
    >();

    const stats: Record<
      SessionType,
      { count: number; maxWeightKg: number; sumWeightKg: number }
    > = {
      carga_alta: { count: 0, maxWeightKg: 0, sumWeightKg: 0 },
      carga_baja: { count: 0, maxWeightKg: 0, sumWeightKg: 0 },
      tecnica: { count: 0, maxWeightKg: 0, sumWeightKg: 0 },
    };

    for (const log of filtered) {
      const w = Number(log.weight_kg) || 0;
      const dayKey = log.performed_at.slice(0, 10);
      const prev = byDay.get(dayKey);
      if (!prev || w >= prev.maxWeightKg) {
        byDay.set(dayKey, {
          dateIso: log.performed_at,
          maxWeightKg: w,
          sessionType: log.session_type,
        });
      }

      if (log.session_type && stats[log.session_type]) {
        const s = stats[log.session_type];
        s.count += 1;
        s.sumWeightKg += w;
        if (w > s.maxWeightKg) s.maxWeightKg = w;
      }
    }

    const points: ChartPoint[] = Array.from(byDay.values()).map((entry) => ({
      label: formatShortDate(entry.dateIso),
      value: kgToDisplay(entry.maxWeightKg, weightUnit),
      color: entry.sessionType
        ? SESSION_TYPE_META[entry.sessionType].dotColor
        : "#10b981",
      sublabel: entry.sessionType
        ? SESSION_TYPE_META[entry.sessionType].label
        : undefined,
    }));

    return { exerciseChartPoints: points, bySessionType: stats };
  }, [logs, activeExercise, weightUnit]);

  const sortedHealth = useMemo(
    () =>
      [...healthMetrics].sort(
        (a, b) =>
          new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime()
      ),
    [healthMetrics]
  );

  const latestHealth =
    sortedHealth.length > 0 ? sortedHealth[sortedHealth.length - 1] : null;

  const weightPoints: ChartPoint[] = useMemo(
    () =>
      sortedHealth
        .filter((h) => h.weight_kg !== null)
        .map((h) => ({
          label: formatShortDate(h.measured_at),
          value: kgToDisplay(Number(h.weight_kg), weightUnit),
        })),
    [sortedHealth, weightUnit]
  );

  const bodyFatPoints: ChartPoint[] = useMemo(
    () =>
      sortedHealth
        .filter((h) => h.body_fat_pct !== null)
        .map((h) => ({
          label: formatShortDate(h.measured_at),
          value: Number(h.body_fat_pct),
        })),
    [sortedHealth]
  );

  const alerts = useMemo(() => detectTrainerAlerts(logs), [logs]);

  // Analítica & Recuperación Pro (v4)
  const {
    muscleRecovery,
    pushPull,
    acwr,
    weightTrend,
    readiness,
  } = useMemo(() => {
    const refNow = nowMs || 1735689600000;
    const recovery = computeMuscleRecovery(logs, muscleByExercise, refNow);
    const pp = computePushPullBalance(logs, muscleByExercise, refNow);
    const loadRatio = computeACWR(logs, refNow);
    const wt = computeWeightTrend7d(healthMetrics, refNow);
    const ready = computeReadinessScore(recovery, healthMetrics, loadRatio);
    return {
      muscleRecovery: recovery,
      pushPull: pp,
      acwr: loadRatio,
      weightTrend: wt,
      readiness: ready,
    };
  }, [logs, muscleByExercise, healthMetrics, nowMs]);

  // Full chronological session history grouped by workout_session_id (or date)
  const sessionHistory = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        dateIso: string;
        dateLabel: string;
        sessionType: SessionType | null;
        totalSets: number;
        totalVolumeKg: number;
        exercises: Map<
          string,
          {
            name: string;
            sets: { round: number; weightKg: number; reps: number; rpe: number | null; notes: string | null }[];
          }
        >;
      }
    >();

    const completedLogs = [...logs]
      .filter((l) => l.completed)
      .sort(
        (a, b) =>
          new Date(b.performed_at).getTime() - new Date(a.performed_at).getTime()
      );

    for (const l of completedLogs) {
      const dayKey = l.performed_at.slice(0, 10);
      const key = l.workout_session_id ? `${dayKey}_${l.workout_session_id}` : dayKey;
      let g = groups.get(key);
      if (!g) {
        const d = new Date(l.performed_at);
        g = {
          key,
          dateIso: l.performed_at,
          dateLabel: d.toLocaleDateString("es-ES", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
          sessionType: l.session_type,
          totalSets: 0,
          totalVolumeKg: 0,
          exercises: new Map(),
        };
        groups.set(key, g);
      }

      const w = Number(l.weight_kg) || 0;
      const r = Number(l.reps_completed) || 0;
      g.totalSets += 1;
      g.totalVolumeKg += w * r;
      if (!g.sessionType && l.session_type) g.sessionType = l.session_type;

      let exBucket = g.exercises.get(l.exercise_name);
      if (!exBucket) {
        exBucket = { name: l.exercise_name, sets: [] };
        g.exercises.set(l.exercise_name, exBucket);
      }
      exBucket.sets.push({
        round: l.round_number,
        weightKg: w,
        reps: r,
        rpe: l.rpe,
        notes: l.notes,
      });
    }

    const q = historyQuery.trim().toLowerCase();
    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        exerciseList: Array.from(g.exercises.values()).map((ex) => ({
          ...ex,
          sets: ex.sets.sort((a, b) => a.round - b.round),
        })),
      }))
      .filter((g) => {
        if (!q) return true;
        return (
          g.dateLabel.toLowerCase().includes(q) ||
          g.exerciseList.some((ex) => ex.name.toLowerCase().includes(q))
        );
      });
  }, [logs, historyQuery]);

  const setsByMuscleObj = useMemo(() => {
    const obj: Partial<Record<MuscleGroup, number>> = {};
    for (const item of weeklyMuscleSets) {
      obj[item.muscle] = item.sets;
    }
    return obj;
  }, [weeklyMuscleSets]);

  const maxMuscleSets = Math.max(...weeklyMuscleSets.map((m) => m.sets), 1);

  return (
    <div className="space-y-6">
      {historyWindowDays && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-200">
          <History className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Vista habilitada por tu entrenador:{" "}
            <strong className="text-amber-300">
              últimos {historyWindowDays} días de entrenamiento
            </strong>
            . Tu historial completo sigue guardado de forma segura.
          </span>
        </div>
      )}

      {/* Analítica y Recuperación Pro (v4): Readiness + Recuperación Muscular + Empuje/Jalón + ACWR + Tendencia 7d */}
      <section className="rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-zinc-900/90 via-zinc-950 to-zinc-900/80 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border-2 font-black ${
                readiness.tier === "high"
                  ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                  : readiness.tier === "moderate"
                    ? "border-amber-400 bg-amber-400/15 text-amber-300"
                    : "border-rose-400 bg-rose-500/15 text-rose-300"
              }`}
            >
              <span className="text-xl leading-none tabular-nums">
                {readiness.score}
              </span>
              <span className="text-[9px] uppercase tracking-wider opacity-80">
                / 100
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <BatteryCharging className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">
                  Disposición del Día · {readiness.label}
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                {readiness.recommendation}
              </p>
              {readiness.signals.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {readiness.signals.map((sig) => (
                    <span
                      key={sig}
                      className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300"
                    >
                      {sig}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recuperación muscular % por grupo */}
        <div className="space-y-2 border-t border-zinc-800/80 pt-3.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-white">
              Recuperación muscular estimada (%)
            </p>
            <div className="flex items-center gap-2 text-[10px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Listo
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Recup.
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                Fatiga
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {muscleRecovery.map((m) => (
              <div
                key={m.muscle}
                className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="truncate font-semibold text-zinc-200">
                    {MUSCLE_GROUP_LABELS[m.muscle].split(" / ")[0]}
                  </span>
                  <span
                    className={`font-black tabular-nums ${
                      m.status === "ready"
                        ? "text-emerald-300"
                        : m.status === "recovering"
                          ? "text-amber-300"
                          : "text-rose-300"
                    }`}
                  >
                    {m.recoveryPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className={`h-full rounded-full transition-all ${
                      m.status === "ready"
                        ? "bg-emerald-500"
                        : m.status === "recovering"
                          ? "bg-amber-400"
                          : "bg-rose-400"
                    }`}
                    style={{ width: `${m.recoveryPct}%` }}
                  />
                </div>
                <p className="text-[10px] text-zinc-500">
                  {m.hoursSinceLast === null
                    ? "Fresco (sin fatiga)"
                    : `Hace ${m.hoursSinceLast}h · ${m.lastSessionSets} ser.`}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 3 Tarjetas Pro: Balance Empuje/Jalón · Carga Aguda/Crónica (ACWR) · Tendencia Peso 7d + HRV/VO2 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-zinc-800/80 pt-3.5">
          {/* Empuje vs Jalón */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <Scale className="h-3.5 w-3.5 text-emerald-400" />
                Empuje vs. Jalón (14d)
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  pushPull.status === "balanced"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : pushPull.status === "no_data"
                      ? "border-zinc-800 bg-zinc-900 text-zinc-400"
                      : "border-amber-400/40 bg-amber-400/15 text-amber-300"
                }`}
              >
                {pushPull.label}
              </span>
            </div>
            {pushPull.pushSets + pushPull.pullSets > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold">
                  <span className="text-emerald-300">
                    Empuje: {pushPull.pushSets} ser.
                  </span>
                  <span className="text-amber-300">
                    Jalón: {pushPull.pullSets} ser.
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className="h-full bg-emerald-500"
                    style={{
                      width: `${Math.round((pushPull.pushSets / (pushPull.pushSets + pushPull.pullSets)) * 100)}%`,
                    }}
                  />
                  <div
                    className="h-full bg-amber-400"
                    style={{
                      width: `${Math.round((pushPull.pullSets / (pushPull.pushSets + pushPull.pullSets)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {pushPull.message}
            </p>
          </div>

          {/* Carga Aguda vs Crónica (ACWR) */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <Gauge className="h-3.5 w-3.5 text-amber-400" />
                Carga Aguda / Crónica
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  acwr.status === "optimal"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : acwr.status === "overload_risk"
                      ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400"
                }`}
              >
                {acwr.label}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-black text-white tabular-nums">
                {acwr.ratio !== null ? `${acwr.ratio}×` : "—"}
              </span>
              <span className="text-[11px] text-zinc-400">
                7d: <strong className="text-zinc-200">{acwr.acuteSets7d}</strong> ·
                Media 28d:{" "}
                <strong className="text-zinc-200">
                  {acwr.chronicWeeklyAvg28d}
                </strong>
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {acwr.message}
            </p>
          </div>

          {/* Tendencia 7d + HRV & VO2 Max */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <Wind className="h-3.5 w-3.5 text-sky-400" />
                Tendencia 7d · HRV / VO₂
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-2">
                <p className="text-[9px] uppercase text-zinc-500">Peso 7d</p>
                <p className="mt-0.5 text-xs font-black text-white tabular-nums">
                  {weightTrend.avg7dKg != null
                    ? formatWeight(weightTrend.avg7dKg, weightUnit)
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-2">
                <p className="text-[9px] uppercase text-zinc-500">HRV</p>
                <p className="mt-0.5 text-xs font-black text-emerald-300 tabular-nums">
                  {weightTrend.latestHrvMs != null
                    ? `${weightTrend.latestHrvMs} ms`
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-2">
                <p className="text-[9px] uppercase text-zinc-500">VO₂ Max</p>
                <p className="mt-0.5 text-xs font-black text-amber-300 tabular-nums">
                  {weightTrend.latestVo2Max != null
                    ? weightTrend.latestVo2Max
                    : "—"}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {weightTrend.delta7dKg != null
                ? `Cambio real semanal (media móvil): ${weightTrend.delta7dKg > 0 ? "+" : ""}${kgToDisplay(weightTrend.delta7dKg, weightUnit)} ${weightUnit}.`
                : "Registra peso, HRV o VO₂ Max desde Apple Health para ver tu tendencia filtrada."}
            </p>
          </div>
        </div>
      </section>

      {/* Alertas de fatiga / estancamiento */}
      {alerts.length > 0 && (
        <section className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            <span>Alertas inteligentes de rendimiento ({alerts.length})</span>
          </div>
          <div className="space-y-1.5">
            {alerts.map((al) => (
              <p
                key={`${al.type}-${al.exerciseName}`}
                className="rounded-xl bg-zinc-950/70 px-3 py-2 text-xs text-zinc-200"
              >
                <strong className="text-amber-300">{al.exerciseName}:</strong>{" "}
                {al.message}
              </p>
            ))}
          </div>
        </section>
      )}

      {/* Mapa de Calor Muscular Semanal (Body Heatmap SVG) */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Mapa de calor muscular (últimos 7 días)
            </h3>
            <p className="text-xs text-zinc-400">
              Toca cualquier músculo para ver las series acumuladas esta semana
            </p>
          </div>
        </div>
        <BodyHeatmapSvg setsByMuscle={setsByMuscleObj} />
      </section>

      {/* Adherencia semanal + Series por grupo muscular */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                Adherencia (últimos 7 días)
              </h3>
            </div>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
              {daysTrainedThisWeek}/7 días
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {last7Days.map((d) => (
              <div
                key={d.key}
                className={`flex flex-col items-center justify-center rounded-xl border py-2.5 text-center ${
                  d.trained
                    ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                    : "border-zinc-800 bg-zinc-950/60 text-zinc-500"
                }`}
              >
                <span className="text-[10px] font-medium">{d.label}</span>
                <span className="mt-1 text-xs font-bold">
                  {d.trained ? "✓" : "·"}
                </span>
              </div>
            ))}
          </div>

          {recentNotes.length > 0 && (
            <div className="space-y-1.5 border-t border-zinc-800 pt-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
                <span>Últimas notas / sensaciones</span>
              </p>
              {recentNotes.slice(0, 3).map((n) => (
                <p
                  key={n.id}
                  className="truncate rounded-lg bg-zinc-950/70 px-2.5 py-1.5 text-[11px] text-zinc-300"
                >
                  <strong className="text-zinc-100">{n.exercise_name}:</strong>{" "}
                  {n.notes}
                </p>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              Series semanales por músculo
            </h3>
            <span className="text-[11px] text-zinc-400">Últimos 7 días</span>
          </div>

          {weeklyMuscleSets.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              Completa entrenamientos esta semana para ver tu distribución de
              series por grupo muscular.
            </p>
          ) : (
            <div className="space-y-2">
              {weeklyMuscleSets.slice(0, 6).map((item) => (
                <div key={item.muscle} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">
                      {MUSCLE_GROUP_LABELS[item.muscle]}
                    </span>
                    <span className="font-bold text-emerald-300">
                      {item.sets} ser.
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{
                        width: `${Math.max(10, (item.sets / maxMuscleSets) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Mejores Marcas (PRs + 1RM estimado) */}
      {topPRs.length > 0 && (
        <section className="rounded-2xl border border-amber-500/25 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">
              Récords Personales (PRs y 1RM estimado)
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {topPRs.map((pr) => {
              const relRatio =
                weightTrend.latestKg && weightTrend.latestKg > 20
                  ? Math.round((pr.best1RMKg / weightTrend.latestKg) * 100) / 100
                  : null;
              return (
                <div
                  key={pr.name}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3"
                >
                  <p className="truncate text-xs font-semibold text-zinc-200">
                    {pr.name}
                  </p>
                  <div className="mt-1.5 flex items-baseline justify-between">
                    <span className="text-base font-black text-amber-300">
                      {formatWeight(pr.maxWeightKg, weightUnit)}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      1RM ~ {formatWeight(pr.best1RMKg, weightUnit)}
                    </span>
                  </div>
                  {relRatio !== null && (
                    <p className="mt-1 text-[10px] font-semibold text-emerald-300">
                      Fuerza relativa: {relRatio}× peso corp. ·{" "}
                      {getRelativeStrengthLabel(relRatio)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Evolución de cargas */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Evolución de cargas por ejercicio
              </h3>
              <p className="text-xs text-zinc-400">
                Peso máximo por sesión en {weightUnit} (color según tipo de día)
              </p>
            </div>
          </div>

          {exerciseNames.length > 0 && (
            <select
              value={activeExercise}
              onChange={(e) => setSelectedExercise(e.target.value)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            >
              {exerciseNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        <SimpleLineChart
          points={exerciseChartPoints}
          unit={weightUnit}
          lineColor="#007BFF"
          emptyMessage="Aún no hay entrenamientos registrados para graficar evolución de cargas."
        />

        {activeExercise && (
          <div className="grid grid-cols-3 gap-2.5">
            {(["carga_alta", "carga_baja", "tecnica"] as SessionType[]).map(
              (st) => {
                const info = bySessionType[st];
                const meta = SESSION_TYPE_META[st];
                const avgKg = info.count > 0 ? info.sumWeightKg / info.count : 0;
                return (
                  <div
                    key={st}
                    className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 space-y-1"
                  >
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.shortLabel}
                    </span>
                    <p className="text-base font-bold text-white">
                      {info.count > 0
                        ? formatWeight(info.maxWeightKg, weightUnit)
                        : "—"}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Prom:{" "}
                      {info.count > 0
                        ? formatWeight(avgKg, weightUnit)
                        : "—"}{" "}
                      · {info.count} ser.
                    </p>
                  </div>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* Salud y Balanza */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Scale className="h-5 w-5 text-sky-400" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Salud y Composición Corporal (Apple Health)
            </h3>
            <p className="text-xs text-zinc-400">
              Balanza Xiaomi + Apple Watch unificados vía Apple Health
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Scale className="h-3.5 w-3.5 text-sky-400" />
              <span>Peso</span>
            </div>
            <p className="mt-1 text-lg font-bold text-white">
              {latestHealth?.weight_kg != null
                ? formatWeight(Number(latestHealth.weight_kg), weightUnit)
                : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Activity className="h-3.5 w-3.5 text-amber-400" />
              <span>Grasa / Músculo</span>
            </div>
            <p className="mt-1 text-lg font-bold text-white">
              {latestHealth?.body_fat_pct != null
                ? `${latestHealth.body_fat_pct}%`
                : "—"}
              {latestHealth?.muscle_mass_kg != null
                ? ` · ${formatWeight(Number(latestHealth.muscle_mass_kg), weightUnit)}`
                : ""}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <HeartPulse className="h-3.5 w-3.5 text-rose-400" />
              <span>FC Reposo</span>
            </div>
            <p className="mt-1 text-lg font-bold text-white">
              {latestHealth?.resting_heart_rate != null
                ? `${latestHealth.resting_heart_rate} bpm`
                : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              <span>Pasos / Kcal</span>
            </div>
            <p className="mt-1 text-lg font-bold text-white">
              {latestHealth?.steps != null
                ? latestHealth.steps.toLocaleString()
                : latestHealth?.active_energy_kcal != null
                  ? `${latestHealth.active_energy_kcal} kcal`
                  : "—"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-400">
              Evolución de peso corporal ({weightUnit})
            </p>
            <SimpleLineChart
              points={weightPoints}
              unit={weightUnit}
              lineColor="#007BFF"
              emptyMessage="Sin registros de peso corporal todavía."
            />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-400">
              Evolución de % grasa corporal
            </p>
            <SimpleLineChart
              points={bodyFatPoints}
              unit="%"
              lineColor="#FFD100"
              emptyMessage="Sin registros de % grasa todavía."
            />
          </div>
        </div>
      </section>

      {/* Historial completo de sesiones */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Historial de entrenamientos ({sessionHistory.length})
              </h3>
              <p className="text-xs text-zinc-400">
                Toca cualquier sesión para revisar cada ejercicio, peso, reps y
                notas guardadas
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Filtrar por ejercicio o fecha..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-8 pr-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {sessionHistory.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 py-8 text-center text-xs text-zinc-500">
            {historyQuery
              ? "No encontramos sesiones con ese filtro."
              : "Todavía no hay sesiones registradas en el historial."}
          </p>
        ) : (
          <div className="space-y-2.5">
            {sessionHistory.slice(0, visibleSessionsCount).map((session) => {
              const isOpen = expandedSessionKey === session.key;
              const meta = session.sessionType
                ? SESSION_TYPE_META[session.sessionType]
                : null;
              return (
                <div
                  key={session.key}
                  className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950/70"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSessionKey(isOpen ? null : session.key)
                    }
                    className="flex w-full items-center justify-between gap-3 p-3.5 text-left hover:bg-zinc-900/50 transition"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold capitalize text-white">
                          {session.dateLabel}
                        </span>
                        {meta && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        {session.exerciseList.length} ejercicio(s) ·{" "}
                        {session.totalSets} serie(s) · Volumen:{" "}
                        <strong className="text-amber-300">
                          {Math.round(
                            kgToDisplay(session.totalVolumeKg, weightUnit)
                          )}{" "}
                          {weightUnit}
                        </strong>
                      </p>
                    </div>

                    <div className="shrink-0 text-zinc-400">
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-zinc-800 bg-zinc-900/40 p-3.5 space-y-3">
                      {session.exerciseList.map((ex) => (
                        <div
                          key={ex.name}
                          className="rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-3 space-y-1.5"
                        >
                          <p className="text-xs font-bold text-white">
                            {ex.name}
                          </p>
                          <div className="space-y-1">
                            {ex.sets.map((s, i) => (
                              <div
                                key={i}
                                className="flex items-center justify-between text-xs text-zinc-300"
                              >
                                <span className="text-zinc-500">
                                  Vuelta {s.round}
                                </span>
                                <span className="font-semibold text-white">
                                  {formatWeight(s.weightKg, weightUnit)} ×{" "}
                                  {s.reps} reps
                                  {s.rpe ? (
                                    <span className="ml-1.5 text-amber-300">
                                      · RPE {s.rpe}
                                    </span>
                                  ) : null}
                                </span>
                              </div>
                            ))}
                            {ex.sets.find((s) => s.notes)?.notes && (
                              <p className="pt-1 text-[11px] italic text-zinc-400">
                                “{ex.sets.find((s) => s.notes)?.notes}”
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {sessionHistory.length > visibleSessionsCount && (
              <button
                type="button"
                onClick={() => setVisibleSessionsCount((c) => c + 10)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 text-xs font-semibold text-zinc-300 hover:text-white"
              >
                Ver más sesiones ({sessionHistory.length - visibleSessionsCount}{" "}
                restantes)
              </button>
            )}
          </div>
        )}
      </section>

      {/* Fotos de progreso privadas (Antes / Después) + Medidas corporales */}
      <BodyProgressSection
        studentId={studentId}
        weightUnit={weightUnit}
        readOnly={!canEditBodyProgress}
        showCompareSlider={showPhotoCompareSlider}
      />
    </div>
  );
}
