"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Pencil,
  Sparkles,
  Target,
  Trophy,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  computeACWR,
  computeMuscleRecovery,
  computeReadinessScore,
  getRelativeStrengthLabel,
} from "@/lib/analyticsPro";
import { computeWeeklySummary } from "@/lib/weeklySummary";
import {
  BODY_MAP_ORDER,
  computeAnnualHeatmap,
  computeBodyMapStats,
  computeGoalCountdown,
  computeMonthCalendar,
  getLatestWeightKg,
  toLocalDateKey,
  type BodyMapMuscleKey,
  type BodyMapMuscleStat,
} from "@/lib/progressProStats";
import { displayToKg, estimate1RMKg, formatWeight, kgToDisplay } from "@/lib/units";
import type {
  DailyHabitLog,
  ExerciseCatalogItem,
  HealthMetric,
  MuscleGroup,
  WeightUnit,
  WorkoutLog,
} from "@/types/database";

interface ProgresoProOverviewProps {
  studentId: string;
  studentName: string;
  logs: WorkoutLog[];
  healthMetrics: HealthMetric[];
  catalog: ExerciseCatalogItem[];
  weightUnit: WeightUnit;
  weeklyGoalGym: number;
  personalGoalTitle: string | null;
  personalGoalDate: string | null;
  personalGoalStartDate: string | null;
  personalGoalTargetWeightKg: number | null;
  readOnly?: boolean;
  enableBodyMap3Modes?: boolean;
  enableStrengthMetricsPro?: boolean;
  onSavePersonalGoal?: (patch: {
    personal_goal_title: string | null;
    personal_goal_date: string | null;
    personal_goal_start_date: string | null;
    personal_goal_target_weight_kg: number | null;
  }) => Promise<void> | void;
}

function CountUpNumber({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let rafId = 0;
    const duration = 780;
    const start = performance.now();
    const target = Number.isFinite(value) ? value : 0;

    function tick(now: number) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(target * eased));
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      }
    }
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  return (
    <span className="tabular-nums">
      {display}
      {suffix}
    </span>
  );
}

type BodyMapViewMode = "volume" | "recovery" | "untrained";

function muscleFillColor(sets: number): string {
  if (sets <= 0) return "#1a243b";
  if (sets <= 5) return "#1b4d96";
  if (sets <= 11) return "#007bff";
  return "#ffd100";
}

function muscleGlowFilter(sets: number): string | undefined {
  if (sets >= 12) return "drop-shadow(0 0 8px rgba(255, 209, 0, 0.55))";
  if (sets >= 6) return "drop-shadow(0 0 7px rgba(0, 123, 255, 0.55))";
  return undefined;
}

function bodyMapFill(stat: BodyMapMuscleStat, mode: BodyMapViewMode): string {
  if (mode === "recovery") {
    if (stat.recoveryPct < 55) return "#ff5a4e";
    if (stat.recoveryPct < 85) return "#E6C76B";
    return "#34D399";
  }
  if (mode === "untrained") {
    return stat.setsThisWeek === 0 ? "#ff5a4e" : "#1C2926";
  }
  return muscleFillColor(stat.setsThisWeek);
}

function bodyMapGlow(
  stat: BodyMapMuscleStat,
  mode: BodyMapViewMode
): string | undefined {
  if (mode === "recovery") {
    if (stat.recoveryPct < 55) return "drop-shadow(0 0 8px rgba(255, 90, 78, 0.6))";
    if (stat.recoveryPct < 85) return "drop-shadow(0 0 7px rgba(230, 199, 107, 0.45))";
    return "drop-shadow(0 0 6px rgba(52, 211, 153, 0.35))";
  }
  if (mode === "untrained") {
    return stat.setsThisWeek === 0
      ? "drop-shadow(0 0 8px rgba(255, 90, 78, 0.65))"
      : undefined;
  }
  return muscleGlowFilter(stat.setsThisWeek);
}

const HEAT_COLORS = ["#131b2e", "#164a96", "#007bff", "#ffd100"] as const;

export function ProgresoProOverview({
  studentId,
  studentName,
  logs,
  healthMetrics,
  catalog,
  weightUnit,
  weeklyGoalGym,
  personalGoalTitle,
  personalGoalDate,
  personalGoalStartDate,
  personalGoalTargetWeightKg,
  readOnly = false,
  enableBodyMap3Modes = false,
  enableStrengthMetricsPro = false,
  onSavePersonalGoal,
}: ProgresoProOverviewProps) {
  const [refDate, setRefDate] = useState<Date | null>(null);
  const [calYear, setCalYear] = useState<number>(2026);
  const [calMonth, setCalMonth] = useState<number>(0);
  const [selectedCalDay, setSelectedCalDay] = useState<number>(1);
  const [selectedMuscle, setSelectedMuscle] = useState<BodyMapMuscleKey>("pecho");
  const [bodyMapMode, setBodyMapMode] = useState<BodyMapViewMode>("volume");
  const [activeHeatTip, setActiveHeatTip] = useState<string | null>(null);

  // Daily habits state (synced with public.daily_habit_logs)
  const [habitRow, setHabitRow] = useState<{
    water_done: boolean;
    protein_done: boolean;
    creatine_done: boolean;
    sleep_done: boolean;
  }>({
    water_done: false,
    protein_done: false,
    creatine_done: false,
    sleep_done: false,
  });
  const [savingHabitKey, setSavingHabitKey] = useState<string | null>(null);

  // Personal goal inline editor
  const [editingGoal, setEditingGoal] = useState(false);
  const [draftTitle, setDraftTitle] = useState(personalGoalTitle || "");
  const [draftDate, setDraftDate] = useState(personalGoalDate || "");
  const [draftTargetWeight, setDraftTargetWeight] = useState<string>(
    personalGoalTargetWeightKg != null
      ? String(kgToDisplay(personalGoalTargetWeightKg, weightUnit))
      : ""
  );
  const [savingGoal, setSavingGoal] = useState(false);

  useEffect(() => {
    const now = new Date();
    setRefDate(now);
    setCalYear(now.getFullYear());
    setCalMonth(now.getMonth());
    setSelectedCalDay(now.getDate());
  }, []);

  useEffect(() => {
    setDraftTitle(personalGoalTitle || "");
    setDraftDate(personalGoalDate || "");
    setDraftTargetWeight(
      personalGoalTargetWeightKg != null
        ? String(kgToDisplay(personalGoalTargetWeightKg, weightUnit))
        : ""
    );
  }, [personalGoalTitle, personalGoalDate, personalGoalTargetWeightKg, weightUnit]);

  const todayKey = useMemo(
    () => (refDate ? toLocalDateKey(refDate) : ""),
    [refDate]
  );

  // Load today's daily_habit_logs row from Supabase
  useEffect(() => {
    if (!studentId || !todayKey) return;
    let active = true;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("daily_habit_logs")
        .select("*")
        .eq("student_id", studentId)
        .eq("log_date", todayKey)
        .maybeSingle();

      if (!active) return;
      if (data) {
        const row = data as DailyHabitLog;
        setHabitRow({
          water_done: Boolean(row.water_done),
          protein_done: Boolean(row.protein_done),
          creatine_done: Boolean(row.creatine_done),
          sleep_done: Boolean(row.sleep_done),
        });
      } else {
        setHabitRow({
          water_done: false,
          protein_done: false,
          creatine_done: false,
          sleep_done: false,
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [studentId, todayKey]);

  const trainedToday = useMemo(() => {
    if (!todayKey) return false;
    return logs.some((l) => {
      if (!l.completed) return false;
      const d = new Date(l.performed_at);
      return !Number.isNaN(d.getTime()) && toLocalDateKey(d) === todayKey;
    });
  }, [logs, todayKey]);

  const muscleByExercise = useMemo(() => {
    const map = new Map<string, MuscleGroup>();
    for (const ex of catalog) {
      map.set(ex.id, ex.muscle_group);
      map.set(ex.name.toLowerCase(), ex.muscle_group);
    }
    return map;
  }, [catalog]);

  const readiness = useMemo(() => {
    if (!refDate) return null;
    const nowMs = refDate.getTime();
    const recovery = computeMuscleRecovery(logs, muscleByExercise, nowMs);
    const acwr = computeACWR(logs, nowMs);
    return computeReadinessScore(recovery, healthMetrics, acwr);
  }, [logs, muscleByExercise, healthMetrics, refDate]);

  const weekly = useMemo(
    () => (refDate ? computeWeeklySummary(logs, catalog, refDate) : null),
    [logs, catalog, refDate]
  );

  const bodyStats = useMemo(
    () =>
      refDate ? computeBodyMapStats(logs, catalog, weightUnit, refDate) : null,
    [logs, catalog, weightUnit, refDate]
  );

  const monthCal = useMemo(
    () =>
      refDate
        ? computeMonthCalendar(logs, catalog, calYear, calMonth, refDate)
        : null,
    [logs, catalog, calYear, calMonth, refDate]
  );

  const heatmap = useMemo(
    () => (refDate ? computeAnnualHeatmap(logs, catalog, refDate) : null),
    [logs, catalog, refDate]
  );

  const countdown = useMemo(
    () =>
      refDate
        ? computeGoalCountdown(personalGoalDate, personalGoalStartDate, refDate)
        : null,
    [personalGoalDate, personalGoalStartDate, refDate]
  );

  const latestWeightKg = useMemo(
    () => getLatestWeightKg(healthMetrics),
    [healthMetrics]
  );

  const strengthMetricsPro = useMemo(() => {
    let totalTonnageKg = 0;
    let totalCompletedSets = 0;
    const bestByExercise = new Map<
      string,
      { name: string; best1RMKg: number; maxWeightKg: number; bestReps: number }
    >();

    for (const log of logs) {
      if (!log.completed) continue;
      totalCompletedSets += 1;
      const w = Number(log.weight_kg) || 0;
      const r = Number(log.reps_completed) || 0;
      if (w <= 0 || r <= 0) continue;
      totalTonnageKg += w * r;
      const est = estimate1RMKg(w, r);
      const prev = bestByExercise.get(log.exercise_name);
      if (!prev || est > prev.best1RMKg) {
        bestByExercise.set(log.exercise_name, {
          name: log.exercise_name,
          best1RMKg: Math.round(est * 10) / 10,
          maxWeightKg: w,
          bestReps: r,
        });
      }
    }

    const topLifts = Array.from(bestByExercise.values())
      .sort((a, b) => b.best1RMKg - a.best1RMKg)
      .slice(0, 4)
      .map((item) => {
        const bwRatio =
          latestWeightKg && latestWeightKg > 25
            ? Math.round((item.best1RMKg / latestWeightKg) * 100) / 100
            : null;
        const bwPct = bwRatio !== null ? Math.round(bwRatio * 100) : null;
        return { ...item, bwRatio, bwPct };
      });

    return {
      totalTonnageKg: Math.round(totalTonnageKg),
      totalTons: Math.round((totalTonnageKg / 1000) * 10) / 10,
      carEquivalent: Math.round((totalTonnageKg / 1400) * 10) / 10,
      totalCompletedSets,
      topLifts,
    };
  }, [logs, latestWeightKg]);

  async function handleToggleHabit(
    field: "water_done" | "protein_done" | "creatine_done" | "sleep_done"
  ) {
    if (readOnly || !todayKey) return;
    const nextVal = !habitRow[field];
    const nextState = { ...habitRow, [field]: nextVal };
    setHabitRow(nextState);
    setSavingHabitKey(field);
    try {
      const supabase = createClient();
      await supabase.from("daily_habit_logs").upsert(
        {
          student_id: studentId,
          log_date: todayKey,
          ...nextState,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "student_id,log_date" }
      );
    } finally {
      setSavingHabitKey(null);
    }
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!onSavePersonalGoal || !todayKey) return;
    setSavingGoal(true);
    try {
      const cleanTitle = draftTitle.trim() || null;
      const cleanDate = draftDate.trim() || null;
      const numWeight = Number(draftTargetWeight);
      const targetKg =
        draftTargetWeight.trim() !== "" &&
        Number.isFinite(numWeight) &&
        numWeight > 0
          ? displayToKg(numWeight, weightUnit)
          : null;

      await onSavePersonalGoal({
        personal_goal_title: cleanTitle,
        personal_goal_date: cleanDate,
        personal_goal_start_date:
          cleanDate
            ? personalGoalStartDate && personalGoalDate === cleanDate
              ? personalGoalStartDate
              : todayKey
            : null,
        personal_goal_target_weight_kg: targetKg,
      });
      setEditingGoal(false);
    } finally {
      setSavingGoal(false);
    }
  }

  function handleShiftMonth(delta: -1 | 1) {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
    if (
      refDate &&
      next.getFullYear() === refDate.getFullYear() &&
      next.getMonth() === refDate.getMonth()
    ) {
      setSelectedCalDay(refDate.getDate());
    } else {
      setSelectedCalDay(1);
    }
  }

  if (!refDate || !weekly || !bodyStats || !monthCal || !heatmap || !readiness) {
    return (
      <div className="hypro-glass rounded-3xl p-6 h-48 animate-pulse" />
    );
  }

  const goalGymSafe = Math.max(1, weeklyGoalGym || 5);
  const headlineBright =
    weekly.gymDaysCount >= goalGymSafe
      ? `¡Cumpliste ${weekly.gymDaysCount} de ${goalGymSafe} días esta semana!`
      : weekly.gymDaysCount === 0
        ? `Arranca tu semana (${goalGymSafe} días meta)`
        : `Llevas ${weekly.gymDaysCount} de ${goalGymSafe} días esta semana`;

  const headlineSoft =
    readiness.score >= 80
      ? ` y tu recuperación está al ${readiness.score}% — ideal para carga alta.`
      : readiness.score >= 60
        ? ` y tu recuperación está al ${readiness.score}% — ritmo firme y controlado.`
        : ` con recuperación en ${readiness.score}% — conviene priorizar técnica o descarga.`;

  // Checklist items (5 total: 1 auto + 4 persisted 1-tap)
  const checklistItems = [
    {
      key: "gym",
      label: "Entrenamiento completado",
      sub: trainedToday ? "Detectado automáticamente hoy" : "Se marca al completar series",
      done: trainedToday,
      auto: true,
    },
    {
      key: "water_done" as const,
      label: "Agua 3 litros",
      sub: "Hidratación diaria",
      done: habitRow.water_done,
      auto: false,
    },
    {
      key: "protein_done" as const,
      label: "Meta de proteína",
      sub: "Recuperación muscular",
      done: habitRow.protein_done,
      auto: false,
    },
    {
      key: "creatine_done" as const,
      label: "Creatina / Suplementos",
      sub: "Constancia diaria",
      done: habitRow.creatine_done,
      auto: false,
    },
    {
      key: "sleep_done" as const,
      label: "Dormir 7+ horas",
      sub: "Descanso nocturno",
      done: habitRow.sleep_done,
      auto: false,
    },
  ];
  const habitsDoneCount = checklistItems.filter((h) => h.done).length;
  const habitRingCirc = 125.66;
  const habitRingOffset = habitRingCirc * (1 - habitsDoneCount / checklistItems.length);

  const activeBodyMode: BodyMapViewMode = enableBodyMap3Modes
    ? bodyMapMode
    : "volume";
  const untrainedCount = BODY_MAP_ORDER.filter(
    ({ key }) => bodyStats[key].setsThisWeek === 0
  ).length;
  const curMuscle = bodyStats[selectedMuscle];
  const activeDayObj =
    monthCal.days.find((d) => d.dayNumber === selectedCalDay) || monthCal.days[0];

  const volumeDisplay =
    weightUnit === "lb"
      ? {
          value: Math.round((heatmap.totalVolumeKg * 2.20462) / 1000),
          unitLabel: "k lb",
        }
      : {
          value: Math.round(heatmap.totalVolumeKg / 1000),
          unitLabel: "t",
        };

  return (
    <div className="space-y-4">
      {/* 1. SMART TWO-TONE HEADLINE */}
      <header className="hypro-rise space-y-1.5 px-1" style={{ animationDelay: "0ms" }}>
        <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
          Progreso Inteligente · {studentName}
        </p>
        <h2 className="text-xl sm:text-2xl font-black tracking-tight leading-tight">
          <span className="text-white">{headlineBright}</span>
          <span className="text-zinc-400 font-semibold">{headlineSoft}</span>
        </h2>
        <p className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            <strong className="text-white">{heatmap.totalActiveDays} días</strong>{" "}
            entrenados
          </span>
          <span className="text-zinc-700">/</span>
          <span>
            <strong className="text-amber-300">
              Racha actual: {heatmap.currentStreakDays}d
            </strong>
          </span>
          <span className="text-zinc-700">/</span>
          <span>
            {weekly.extraMuscles.length > 0 ? (
              <strong className="text-sky-300">
                Extra activo:{" "}
                {weekly.extraMuscles
                  .map((m) => `${m.label} ×${m.daysCount}`)
                  .join(", ")}
              </strong>
            ) : (
              <strong className="text-zinc-300">
                {weekly.musclesCompletedCount}/6 músculos esta semana
              </strong>
            )}
          </span>
        </p>
      </header>

      {/* 2. ROW: PERSONAL GOAL COUNTDOWN + DAILY HABITS CHECKLIST */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Personal Goal Card */}
        <section
          className="hypro-rise hypro-glass rounded-3xl p-4 sm:p-5 lg:col-span-5 flex flex-col justify-between gap-3.5"
          style={{ animationDelay: "60ms" }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                <Target className="h-3 w-3" />
                Meta personal
              </span>
              <h3 className="mt-2 text-sm sm:text-base font-black text-white truncate">
                {personalGoalTitle || "Sin meta personal definida"}
              </h3>
              {countdown ? (
                <p className="text-xs text-zinc-400 mt-0.5">
                  Fecha objetivo:{" "}
                  <strong className="text-white">
                    {countdown.formattedTargetDate}
                  </strong>
                </p>
              ) : (
                <p className="text-xs text-zinc-400 mt-0.5">
                  {readOnly
                    ? "El alumno aún no configura su cuenta regresiva."
                    : "Pon una meta con fecha para activar tu cuenta regresiva."}
                </p>
              )}
            </div>

            <div className="flex items-start gap-2 shrink-0">
              {countdown && !editingGoal && (
                <div className="text-right">
                  <div className="text-2xl sm:text-3xl font-black text-amber-400 leading-none">
                    <CountUpNumber value={Math.max(0, countdown.daysLeft)} />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-400">
                    {countdown.daysLeft < 0
                      ? "Cumplida"
                      : countdown.daysLeft === 1
                        ? "día rest."
                        : "días rest."}
                  </span>
                </div>
              )}

              {!readOnly && onSavePersonalGoal && (
                <button
                  type="button"
                  onClick={() => setEditingGoal((v) => !v)}
                  title={editingGoal ? "Cerrar editor" : "Editar meta personal"}
                  className="rounded-xl border border-white/10 bg-black/30 p-2 text-zinc-300 hover:border-amber-400 hover:text-amber-300 transition"
                >
                  {editingGoal ? (
                    <X className="h-3.5 w-3.5" />
                  ) : (
                    <Pencil className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>

          {editingGoal && !readOnly ? (
            <form onSubmit={handleSaveGoal} className="space-y-2.5 pt-1">
              <input
                type="text"
                maxLength={80}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Ej: Definición 78 kg · Press Banca 100 kg"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950/90 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-400">
                    Fecha objetivo
                  </label>
                  <input
                    type="date"
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950/90 px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400 [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-zinc-400">
                    Peso meta ({weightUnit}, opcional)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="30"
                    max="250"
                    value={draftTargetWeight}
                    onChange={(e) => setDraftTargetWeight(e.target.value)}
                    placeholder={weightUnit === "lb" ? "Ej: 172" : "Ej: 78"}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950/90 px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingGoal(false)}
                  className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingGoal}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{savingGoal ? "Guardando..." : "Guardar meta"}</span>
                </button>
              </div>
            </form>
          ) : countdown ? (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400">Avance hacia la fecha</span>
                  <span className="font-bold text-white tabular-nums">
                    {countdown.progressPct}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#007bff] via-[#38bdf8] to-[#ffd100] transition-all duration-700"
                    style={{ width: `${Math.max(4, countdown.progressPct)}%` }}
                  />
                </div>
              </div>

              {(personalGoalTargetWeightKg != null || latestWeightKg != null) && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">
                    <p className="text-[10px] text-zinc-400">Peso actual</p>
                    <p className="font-black text-white mt-0.5">
                      {latestWeightKg != null
                        ? formatWeight(latestWeightKg, weightUnit)
                        : "Sin balanza"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">
                    <p className="text-[10px] text-zinc-400">Peso objetivo</p>
                    <p className="font-black text-amber-300 mt-0.5">
                      {personalGoalTargetWeightKg != null
                        ? formatWeight(personalGoalTargetWeightKg, weightUnit)
                        : "—"}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            !readOnly &&
            onSavePersonalGoal && (
              <button
                type="button"
                onClick={() => setEditingGoal(true)}
                className="w-full rounded-xl border border-amber-400/40 bg-amber-400/12 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20 transition"
              >
                + Configurar mi meta personal con fecha
              </button>
            )
          )}
        </section>

        {/* Daily Habits Checklist Card */}
        <section
          className="hypro-rise hypro-glass rounded-3xl p-4 sm:p-5 lg:col-span-7 flex flex-col justify-between gap-3"
          style={{ animationDelay: "120ms" }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Checklist de hoy
              </p>
              <h3 className="text-sm sm:text-base font-black text-white">
                Hábitos diarios de 1 toque
              </h3>
            </div>
            <svg viewBox="0 0 52 52" className="w-11 h-11 shrink-0">
              <circle
                cx="26"
                cy="26"
                r="20"
                fill="none"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="5"
              />
              <circle
                cx="26"
                cy="26"
                r="20"
                fill="none"
                stroke={habitsDoneCount === checklistItems.length ? "#22c55e" : "#ffd100"}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={habitRingCirc}
                strokeDashoffset={habitRingOffset}
                transform="rotate(-90 26 26)"
                style={{
                  transition: "stroke-dashoffset 0.55s cubic-bezier(0.22,1,0.36,1)",
                  filter: "drop-shadow(0 0 5px rgba(255,209,0,0.5))",
                }}
              />
              <text
                x="26"
                y="30"
                textAnchor="middle"
                fontSize="12"
                fontWeight="900"
                fill="#ffffff"
              >
                {habitsDoneCount}/{checklistItems.length}
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {checklistItems.map((item) => {
              const clickable = !readOnly && !item.auto;
              const isSaving = savingHabitKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={!clickable || isSaving}
                  onClick={() => {
                    if (
                      clickable &&
                      (item.key === "water_done" ||
                        item.key === "protein_done" ||
                        item.key === "creatine_done" ||
                        item.key === "sleep_done")
                    ) {
                      handleToggleHabit(item.key);
                    }
                  }}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                    item.done
                      ? "border-emerald-500/45 bg-emerald-500/15 text-white"
                      : "border-white/8 bg-black/25 text-zinc-300"
                  } ${clickable ? "hover:border-white/25 cursor-pointer" : "cursor-default"}`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-black transition ${
                      item.done
                        ? "bg-amber-400 text-zinc-950"
                        : "border border-white/20 bg-white/5 text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate text-white">
                      {item.label}
                    </p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {item.sub}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 3. INTERACTIVE BODY MAP (FRONT & BACK SVG) */}
      <section
        className="hypro-rise hypro-glass rounded-3xl p-4 sm:p-5 space-y-4"
        style={{ animationDelay: "180ms" }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              {activeBodyMode === "recovery"
                ? "Mapa Corporal · Recuperación Muscular"
                : activeBodyMode === "untrained"
                  ? `Mapa Corporal · Zonas Sin Entrenar (${untrainedCount})`
                  : "Mapa Corporal Semanal · Series Reales"}
            </p>
            <h3 className="text-base sm:text-lg font-black text-white">
              {activeBodyMode === "recovery"
                ? "Frente y Espalda por nivel de recuperación"
                : activeBodyMode === "untrained"
                  ? "Músculos sin estímulo esta semana"
                  : "Frente y Espalda iluminados por intensidad"}
            </h3>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-2">
            {enableBodyMap3Modes && (
              <div className="inline-flex rounded-xl border border-[#24272E] bg-[#0B0C0E]/90 p-0.5 text-[11px] font-bold">
                {(
                  [
                    ["volume", "Volumen"],
                    ["recovery", "Recuperación"],
                    ["untrained", "Sin entrenar"],
                  ] as const
                ).map(([modeKey, label]) => (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => setBodyMapMode(modeKey)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      activeBodyMode === modeKey
                        ? "bg-[#E6C76B] text-[#0B0C0E]"
                        : "text-[#A2A8B4] hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {activeBodyMode === "volume" ? (
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1a243b]" />0
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1b4d96]" />1–5
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#007bff]" />6–11
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#ffd100]" />
                  12+ series
                </span>
              </div>
            ) : activeBodyMode === "recovery" ? (
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#ff5a4e]" />
                  Fatigado (&lt;55%)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#E6C76B]" />
                  Recuperando
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#34D399]" />
                  Listo (85%+)
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#ff5a4e]" />
                  Sin entrenar esta semana
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1C2926]" />
                  Ya trabajado
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Dual Silhouettes */}
          <div className="lg:col-span-7 grid grid-cols-2 gap-3 rounded-2xl border border-white/8 bg-black/25 p-3.5">
            {/* FRONT */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Frente
              </span>
              <svg viewBox="0 0 180 330" className="w-full max-w-[155px] h-auto">
                <circle cx="90" cy="28" r="17" fill="#131c30" stroke="#283654" strokeWidth="1.2" />
                <rect x="81" y="45" width="18" height="14" rx="5" fill="#131c30" />
                <path d="M36 130 L27 178 L39 180 L48 134 Z" fill="#121a2d" stroke="#22304d" strokeWidth="1" />
                <path d="M144 130 L153 178 L141 180 L132 134 Z" fill="#121a2d" stroke="#22304d" strokeWidth="1" />
                <path d="M62 246 L59 306 L74 306 L79 246 Z" fill="#121a2d" stroke="#22304d" strokeWidth="1" />
                <path d="M118 246 L121 306 L106 306 L101 246 Z" fill="#121a2d" stroke="#22304d" strokeWidth="1" />

                {/* HOMBRO */}
                {["M56 60 Q40 64 37 86 L53 90 L61 68 Z", "M124 60 Q140 64 143 86 L127 90 L119 68 Z"].map(
                  (d, idx) => (
                    <path
                      key={`fh-${idx}`}
                      d={d}
                      onClick={() => setSelectedMuscle("hombro")}
                      className="hypro-muscle-zone"
                      fill={bodyMapFill(bodyStats.hombro, activeBodyMode)}
                      stroke={selectedMuscle === "hombro" ? "#ffffff" : "#0b101d"}
                      strokeWidth={selectedMuscle === "hombro" ? 1.6 : 1.2}
                      style={{ filter: bodyMapGlow(bodyStats.hombro, activeBodyMode) }}
                    />
                  )
                )}

                {/* PECHO */}
                {["M61 64 L88 64 L88 100 Q69 102 58 92 Z", "M119 64 L92 64 L92 100 Q111 102 122 92 Z"].map(
                  (d, idx) => (
                    <path
                      key={`fp-${idx}`}
                      d={d}
                      onClick={() => setSelectedMuscle("pecho")}
                      className="hypro-muscle-zone"
                      fill={bodyMapFill(bodyStats.pecho, activeBodyMode)}
                      stroke={selectedMuscle === "pecho" ? "#ffffff" : "#0b101d"}
                      strokeWidth={selectedMuscle === "pecho" ? 1.6 : 1.2}
                      style={{ filter: bodyMapGlow(bodyStats.pecho, activeBodyMode) }}
                    />
                  )
                )}

                {/* BÍCEPS */}
                {["M38 89 L53 92 L50 129 L36 127 Z", "M142 89 L127 92 L130 129 L144 127 Z"].map(
                  (d, idx) => (
                    <path
                      key={`fb-${idx}`}
                      d={d}
                      onClick={() => setSelectedMuscle("biceps")}
                      className="hypro-muscle-zone"
                      fill={bodyMapFill(bodyStats.biceps, activeBodyMode)}
                      stroke={selectedMuscle === "biceps" ? "#ffffff" : "#0b101d"}
                      strokeWidth={selectedMuscle === "biceps" ? 1.6 : 1.2}
                      style={{ filter: bodyMapGlow(bodyStats.biceps, activeBodyMode) }}
                    />
                  )
                )}

                {/* ABDOMEN */}
                <path
                  d="M67 104 L113 104 L110 156 L70 156 Z"
                  onClick={() => setSelectedMuscle("abdomen")}
                  className="hypro-muscle-zone"
                  fill={bodyMapFill(bodyStats.abdomen, activeBodyMode)}
                  stroke={selectedMuscle === "abdomen" ? "#ffffff" : "#0b101d"}
                  strokeWidth={selectedMuscle === "abdomen" ? 1.6 : 1.2}
                  style={{ filter: bodyMapGlow(bodyStats.abdomen, activeBodyMode) }}
                />
                <line x1="90" y1="106" x2="90" y2="154" stroke="#07090f" strokeWidth="1.4" pointerEvents="none" />
                <line x1="72" y1="122" x2="108" y2="122" stroke="#07090f" strokeWidth="1.2" pointerEvents="none" />
                <line x1="73" y1="138" x2="107" y2="138" stroke="#07090f" strokeWidth="1.2" pointerEvents="none" />

                {/* PIERNAS (CUÁDRICEPS) */}
                {[
                  "M64 162 L88 164 L84 242 L61 242 Q56 202 64 162 Z",
                  "M116 162 L92 164 L96 242 L119 242 Q124 202 116 162 Z",
                ].map((d, idx) => (
                  <path
                    key={`fl-${idx}`}
                    d={d}
                    onClick={() => setSelectedMuscle("piernas")}
                    className="hypro-muscle-zone"
                    fill={bodyMapFill(bodyStats.piernas, activeBodyMode)}
                    stroke={selectedMuscle === "piernas" ? "#ffffff" : "#0b101d"}
                    strokeWidth={selectedMuscle === "piernas" ? 1.6 : 1.2}
                    style={{ filter: bodyMapGlow(bodyStats.piernas, activeBodyMode) }}
                  />
                ))}
              </svg>
            </div>

            {/* BACK */}
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Espalda
              </span>
              <svg viewBox="0 0 180 330" className="w-full max-w-[155px] h-auto">
                <circle cx="90" cy="28" r="17" fill="#131c30" stroke="#283654" strokeWidth="1.2" />
                <rect x="81" y="45" width="18" height="14" rx="5" fill="#131c30" />
                <path d="M36 130 L27 178 L39 180 L48 134 Z" fill="#121a2d" stroke="#22304d" strokeWidth="1" />
                <path d="M144 130 L153 178 L141 180 L132 134 Z" fill="#121a2d" stroke="#22304d" strokeWidth="1" />

                {/* HOMBRO POSTERIOR */}
                {["M56 60 Q40 64 37 86 L53 90 L61 68 Z", "M124 60 Q140 64 143 86 L127 90 L119 68 Z"].map(
                  (d, idx) => (
                    <path
                      key={`bh-${idx}`}
                      d={d}
                      onClick={() => setSelectedMuscle("hombro")}
                      className="hypro-muscle-zone"
                      fill={bodyMapFill(bodyStats.hombro, activeBodyMode)}
                      stroke={selectedMuscle === "hombro" ? "#ffffff" : "#0b101d"}
                      strokeWidth={selectedMuscle === "hombro" ? 1.6 : 1.2}
                      style={{ filter: bodyMapGlow(bodyStats.hombro, activeBodyMode) }}
                    />
                  )
                )}

                {/* ESPALDA */}
                <path
                  d="M63 58 L90 54 L117 58 L122 92 L110 144 L90 150 L70 144 L58 92 Z"
                  onClick={() => setSelectedMuscle("espalda")}
                  className="hypro-muscle-zone"
                  fill={bodyMapFill(bodyStats.espalda, activeBodyMode)}
                  stroke={selectedMuscle === "espalda" ? "#ffffff" : "#0b101d"}
                  strokeWidth={selectedMuscle === "espalda" ? 1.6 : 1.2}
                  style={{ filter: bodyMapGlow(bodyStats.espalda, activeBodyMode) }}
                />
                <line x1="90" y1="58" x2="90" y2="148" stroke="#07090f" strokeWidth="1.4" pointerEvents="none" />

                {/* TRÍCEPS */}
                {["M38 89 L53 92 L50 129 L36 127 Z", "M142 89 L127 92 L130 129 L144 127 Z"].map(
                  (d, idx) => (
                    <path
                      key={`bt-${idx}`}
                      d={d}
                      onClick={() => setSelectedMuscle("triceps")}
                      className="hypro-muscle-zone"
                      fill={bodyMapFill(bodyStats.triceps, activeBodyMode)}
                      stroke={selectedMuscle === "triceps" ? "#ffffff" : "#0b101d"}
                      strokeWidth={selectedMuscle === "triceps" ? 1.6 : 1.2}
                      style={{ filter: bodyMapGlow(bodyStats.triceps, activeBodyMode) }}
                    />
                  )
                )}

                {/* PIERNAS POSTERIORES */}
                {[
                  "M64 152 L89 154 L89 188 L62 186 Z",
                  "M116 152 L91 154 L91 188 L118 186 Z",
                  "M63 190 L87 190 L83 244 L61 244 Z",
                  "M117 190 L93 190 L97 244 L119 244 Z",
                  "M62 248 L80 248 L75 305 L60 305 Z",
                  "M118 248 L100 248 L105 305 L120 305 Z",
                ].map((d, idx) => (
                  <path
                    key={`bl-${idx}`}
                    d={d}
                    onClick={() => setSelectedMuscle("piernas")}
                    className="hypro-muscle-zone"
                    fill={bodyMapFill(bodyStats.piernas, activeBodyMode)}
                    stroke={selectedMuscle === "piernas" ? "#ffffff" : "#0b101d"}
                    strokeWidth={selectedMuscle === "piernas" ? 1.6 : 1.2}
                    style={{ filter: bodyMapGlow(bodyStats.piernas, activeBodyMode) }}
                  />
                ))}
              </svg>
            </div>
          </div>

          {/* Selected Muscle Inspector */}
          <div className="lg:col-span-5 space-y-3">
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                      activeBodyMode === "untrained" && curMuscle.setsThisWeek === 0
                        ? "border-[#ff5a4e]/60 bg-[#ff5a4e]/15 text-[#ff867d]"
                        : activeBodyMode === "recovery"
                          ? curMuscle.recoveryPct >= 85
                            ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                            : curMuscle.recoveryPct >= 55
                              ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                              : "border-[#ff5a4e]/60 bg-[#ff5a4e]/15 text-[#ff867d]"
                          : curMuscle.setsThisWeek >= 12
                            ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                            : curMuscle.setsThisWeek >= 6
                              ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                              : "border-white/15 bg-white/5 text-zinc-300"
                    }`}
                  >
                    {activeBodyMode === "recovery"
                      ? curMuscle.recoveryPct >= 85
                        ? "Listo para entrenar"
                        : curMuscle.recoveryPct >= 55
                          ? "En recuperación"
                          : "Fatiga reciente"
                      : activeBodyMode === "untrained"
                        ? curMuscle.setsThisWeek === 0
                          ? "Sin entrenar esta semana"
                          : "Trabajado esta semana"
                        : curMuscle.setsThisWeek >= 12
                          ? "Volumen Alto / Óptimo"
                          : curMuscle.setsThisWeek >= 6
                            ? "En Progreso"
                            : curMuscle.setsThisWeek > 0
                              ? "Estímulo Ligero"
                              : "Sin series esta semana"}
                  </span>
                  <h4 className="mt-1.5 text-lg font-black text-white">
                    {curMuscle.name}
                  </h4>
                  <p className="text-xs text-zinc-400">
                    Última vez:{" "}
                    <strong className="text-white">
                      {curMuscle.lastTrainedLabel}
                    </strong>
                  </p>
                </div>
                <div className="text-right">
                  {activeBodyMode === "recovery" ? (
                    <>
                      <p className="text-3xl font-black tabular-nums text-white leading-none">
                        {curMuscle.recoveryPct}%
                      </p>
                      <span className="text-[10px] text-zinc-400">recuperado</span>
                    </>
                  ) : (
                    <>
                      <p className="text-3xl font-black tabular-nums text-white leading-none">
                        {curMuscle.setsThisWeek}
                      </p>
                      <span className="text-[10px] text-zinc-400">series / sem</span>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-white/8 bg-black/30 px-3 py-2">
                  <p className="text-[10px] text-zinc-400">Recuperación</p>
                  <p
                    className={`font-black mt-0.5 ${
                      curMuscle.recoveryPct >= 85
                        ? "text-green-400"
                        : curMuscle.recoveryPct >= 55
                          ? "text-amber-300"
                          : "text-rose-400"
                    }`}
                  >
                    {curMuscle.recoveryPct}% listo
                  </p>
                </div>
                <div className="rounded-xl border border-white/8 bg-black/30 px-3 py-2">
                  <p className="text-[10px] text-zinc-400">Top ejercicio</p>
                  <p className="font-bold text-white mt-0.5 truncate">
                    {curMuscle.topExerciseLabel}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BODY_MAP_ORDER.map(({ key, name }) => {
                const st = bodyStats[key];
                const active = key === selectedMuscle;
                const badgeText =
                  activeBodyMode === "recovery"
                    ? `${st.recoveryPct}%`
                    : activeBodyMode === "untrained"
                      ? st.setsThisWeek === 0
                        ? "0"
                        : "✓"
                      : `${st.setsThisWeek}`;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedMuscle(key)}
                    className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                      active
                        ? "border-amber-400 bg-amber-400/15 text-amber-300"
                        : activeBodyMode === "untrained" && st.setsThisWeek === 0
                          ? "border-[#ff5a4e]/45 bg-[#ff5a4e]/10 text-[#ff9b93]"
                          : "border-white/10 bg-black/25 text-zinc-300 hover:border-white/25"
                    }`}
                  >
                    {name}{" "}
                    <span className="opacity-75">({badgeText})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3B. OPTIONAL PRO: STRENGTH % BODY WEIGHT + TOTAL TONNAGE */}
      {enableStrengthMetricsPro && (
        <section
          className="hypro-rise hypro-glass rounded-3xl p-4 sm:p-5 space-y-4 border border-[#E6C76B]/25"
          style={{ animationDelay: "210ms" }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#E6C76B]">
                Fuerza Relativa y Tonelaje Acumulado
              </p>
              <h3 className="text-base sm:text-lg font-black text-white">
                Tus levantamientos como % de tu peso corporal
              </h3>
            </div>
            {latestWeightKg != null && (
              <span className="inline-flex items-center rounded-full border border-white/10 bg-black/35 px-3 py-1 text-[11px] font-bold text-[#F4F2ED]">
                Peso base: {formatWeight(latestWeightKg, weightUnit)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-[#E6C76B]/30 bg-gradient-to-br from-[#E6C76B]/12 to-black/30 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#E6C76B]">
                Toneladas levantadas
              </p>
              <p className="mt-1 text-2xl sm:text-3xl font-black text-white tabular-nums">
                {weightUnit === "lb"
                  ? `${Math.round(strengthMetricsPro.totalTonnageKg * 2.20462).toLocaleString()} lb`
                  : `${strengthMetricsPro.totalTons} t`}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {strengthMetricsPro.carEquivalent > 0
                  ? `≈ ${strengthMetricsPro.carEquivalent} carros compactos movidos`
                  : "Completa series con peso para sumar tonelaje"}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Peso histórico exacto
              </p>
              <p className="mt-1 text-2xl sm:text-3xl font-black text-white tabular-nums">
                {weightUnit === "lb"
                  ? `${(Math.round((strengthMetricsPro.totalTonnageKg * 2.20462) / 100) / 10).toLocaleString()}k`
                  : `${strengthMetricsPro.totalTonnageKg.toLocaleString()}`}
                <span className="ml-1 text-sm font-bold text-zinc-400">
                  {weightUnit === "lb" ? "lb" : "kg"}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-300 font-semibold">
                {strengthMetricsPro.totalCompletedSets} series completadas
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Mejor fuerza relativa
              </p>
              <p className="mt-1 text-2xl sm:text-3xl font-black text-[#E6C76B] tabular-nums">
                {strengthMetricsPro.topLifts[0]?.bwPct != null
                  ? `${strengthMetricsPro.topLifts[0].bwPct}%`
                  : strengthMetricsPro.topLifts[0]
                    ? formatWeight(strengthMetricsPro.topLifts[0].best1RMKg, weightUnit)
                    : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400 truncate">
                {strengthMetricsPro.topLifts[0]?.bwRatio != null
                  ? `${strengthMetricsPro.topLifts[0].bwRatio}× tu peso · ${getRelativeStrengthLabel(strengthMetricsPro.topLifts[0].bwRatio)}`
                  : strengthMetricsPro.topLifts[0]?.name || "Registra peso corporal en Salud"}
              </p>
            </div>
          </div>

          {strengthMetricsPro.topLifts.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {strengthMetricsPro.topLifts.map((lift) => {
                const barWidth =
                  lift.bwPct != null
                    ? Math.min(100, Math.max(12, Math.round((lift.bwPct / 200) * 100)))
                    : 50;
                return (
                  <div
                    key={lift.name}
                    className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">
                          {lift.name}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          1RM est.{" "}
                          <strong className="text-zinc-200">
                            {formatWeight(lift.best1RMKg, weightUnit)}
                          </strong>{" "}
                          ({formatWeight(lift.maxWeightKg, weightUnit)} × {lift.bestReps})
                        </p>
                      </div>
                      {lift.bwPct != null && lift.bwRatio != null ? (
                        <span className="shrink-0 rounded-lg border border-[#E6C76B]/40 bg-[#E6C76B]/15 px-2 py-0.5 text-xs font-black text-[#E6C76B] tabular-nums">
                          {lift.bwPct}% · {lift.bwRatio}×
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                          Sin peso corp.
                        </span>
                      )}
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#34D399] via-[#E6C76B] to-[#ff5a4e]"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/10 py-4 text-center text-xs text-zinc-400">
              Completa tus primeras series con carga en Modo Gym para calcular tus % de peso corporal y toneladas.
            </p>
          )}
        </section>
      )}

      {/* 4. FULL MONTHLY CALENDAR (L M M J V S D) */}
      <section
        className="hypro-rise hypro-glass rounded-3xl p-4 sm:p-5 space-y-3.5"
        style={{ animationDelay: "240ms" }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-sky-400 shrink-0" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                Calendario Mensual · L M M J V S D
              </p>
              <h3 className="text-base font-black text-white">
                {monthCal.monthTitle}
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            <div className="flex items-center gap-2.5 text-[10px]">
              <span className="inline-flex items-center gap-1 text-zinc-200">
                <span className="h-2 w-2 rounded-full bg-[#007bff]" />
                Gym ({monthCal.totalGymDays})
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-200">
                <span className="h-2 w-2 rounded-full bg-[#38bdf8]" />
                Cardio ({monthCal.totalCardioDays})
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-200">
                <span className="h-2 w-2 rounded-full bg-[#a78bfa]" />
                Abs ({monthCal.totalAbsDays})
              </span>
            </div>

            <div className="inline-flex items-center rounded-xl border border-white/10 bg-black/35 p-0.5">
              <button
                type="button"
                onClick={() => handleShiftMonth(-1)}
                aria-label="Mes anterior"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleShiftMonth(1)}
                aria-label="Mes siguiente"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-zinc-400">
          <span>L</span>
          <span>M</span>
          <span>M</span>
          <span>J</span>
          <span>V</span>
          <span>S</span>
          <span>D</span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: monthCal.leadingBlanks }).map((_, i) => (
            <div key={`blank-${i}`} className="h-11 sm:h-12" />
          ))}
          {monthCal.days.map((d) => {
            const hasAny = d.gym || d.cardio || d.abs;
            const isSel = d.dayNumber === activeDayObj.dayNumber;
            return (
              <button
                key={d.dateKey}
                type="button"
                onClick={() => setSelectedCalDay(d.dayNumber)}
                className={`h-11 sm:h-12 rounded-xl border p-1.5 flex flex-col items-center justify-between transition ${
                  isSel
                    ? "border-amber-400 bg-amber-400/15 shadow-[0_0_12px_rgba(255,209,0,0.18)]"
                    : d.isToday
                      ? "border-amber-400/55 bg-emerald-500/15"
                      : hasAny
                        ? "border-white/10 bg-emerald-500/10 hover:border-emerald-500/50"
                        : d.isFuture
                          ? "border-white/5 bg-black/15 opacity-55 hover:opacity-80"
                          : "border-white/5 bg-black/25 hover:border-white/15"
                }`}
              >
                <span
                  className={`text-xs font-bold ${
                    d.isToday
                      ? "text-amber-300"
                      : hasAny
                        ? "text-white"
                        : "text-zinc-500"
                  }`}
                >
                  {d.dayNumber}
                </span>
                <div className="flex items-center gap-0.5">
                  {d.gym && <span className="h-1.5 w-1.5 rounded-full bg-[#007bff]" />}
                  {d.cardio && <span className="h-1.5 w-1.5 rounded-full bg-[#38bdf8]" />}
                  {d.abs && <span className="h-1.5 w-1.5 rounded-full bg-[#a78bfa]" />}
                  {!hasAny && !d.isFuture && (
                    <span className="h-1.5 w-1.5 rounded-full bg-zinc-800" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Day Detail Bar */}
        <div className="rounded-2xl border border-white/10 bg-black/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs font-black text-white">
              {activeDayObj.dayNumber}
            </span>
            <div className="min-w-0">
              <p className="font-bold text-white">
                {activeDayObj.dayNumber} de {monthCal.monthTitle}
              </p>
              <p className="text-[11px] text-zinc-400 truncate">
                {activeDayObj.summaryLabel}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 shrink-0">
            {activeDayObj.gym && (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                Gym
              </span>
            )}
            {activeDayObj.cardio && (
              <span className="rounded-full border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                Cardio
              </span>
            )}
            {activeDayObj.abs && (
              <span className="rounded-full border border-violet-400/40 bg-violet-400/15 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                Abs
              </span>
            )}
            {!activeDayObj.gym && !activeDayObj.cardio && !activeDayObj.abs && (
              <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                {activeDayObj.isFuture ? "Próximo" : "Descanso"}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 5. ANNUAL HEATMAP (26 WEEKS) + 4 COUNT-UP HIGHLIGHTS */}
      <section
        className="hypro-rise hypro-glass rounded-3xl p-4 sm:p-5 space-y-4"
        style={{ animationDelay: "300ms" }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Constancia · Heatmap 6 Meses
            </p>
            <h3 className="text-base font-black text-white">
              Tu historial diario de entrenamiento
            </h3>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
            <span>Menos</span>
            {HEAT_COLORS.map((c) => (
              <span
                key={c}
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ backgroundColor: c }}
              />
            ))}
            <span>Más</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[500px] space-y-1.5">
            <div className="flex justify-between text-[10px] font-semibold text-zinc-400 px-0.5">
              {heatmap.monthLabels.map((m, i) => (
                <span key={`${m}-${i}`}>{m}</span>
              ))}
            </div>
            <div className="flex justify-between gap-1">
              {heatmap.weeks.map((week, wi) => (
                <div key={wi} className="flex flex-col gap-1">
                  {week.map((cell) => (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onMouseEnter={() => setActiveHeatTip(cell.summaryText)}
                      onFocus={() => setActiveHeatTip(cell.summaryText)}
                      onClick={() => setActiveHeatTip(cell.summaryText)}
                      title={cell.summaryText}
                      className="h-3.5 w-3.5 rounded-[3.5px] transition-transform hover:scale-125 focus:scale-125 outline-none"
                      style={{
                        backgroundColor: HEAT_COLORS[cell.level],
                        boxShadow:
                          cell.level === 3
                            ? "0 0 6px rgba(255,209,0,0.45)"
                            : undefined,
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-400 border-t border-white/8 pt-2">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="truncate">
              {activeHeatTip || "Toca o pasa el cursor sobre cualquier cuadrito para ver el día"}
            </span>
          </span>
        </div>

        {/* 4 Year Highlights with Count-Up */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-2xl border border-white/8 bg-black/30 p-3">
            <p className="text-[10px] font-semibold text-zinc-400">
              Días entrenados
            </p>
            <p className="mt-1 text-2xl font-black text-white">
              <CountUpNumber value={heatmap.totalActiveDays} />
            </p>
            <p className="text-[10px] text-emerald-300 font-semibold">
              ~{heatmap.avgDaysPerWeek} días / sem
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-black/30 p-3">
            <p className="text-[10px] font-semibold text-zinc-400 flex items-center gap-1">
              <Flame className="h-3 w-3 text-amber-400" />
              Mejor racha
            </p>
            <p className="mt-1 text-2xl font-black text-amber-400">
              <CountUpNumber value={heatmap.bestStreakDays} suffix="d" />
            </p>
            <p className="text-[10px] text-zinc-400">
              Actual: {heatmap.currentStreakDays}d
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-black/30 p-3">
            <p className="text-[10px] font-semibold text-zinc-400">
              Volumen total
            </p>
            <p className="mt-1 text-2xl font-black text-white">
              <CountUpNumber
                value={volumeDisplay.value}
                suffix={` ${volumeDisplay.unitLabel}`}
              />
            </p>
            <p className="text-[10px] text-sky-300 font-semibold">
              Peso acumulado
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-black/30 p-3">
            <p className="text-[10px] font-semibold text-zinc-400 flex items-center gap-1">
              <Trophy className="h-3 w-3 text-amber-400" />
              Mejor PR (1RM)
            </p>
            <p className="mt-1 text-xl sm:text-2xl font-black text-white truncate">
              {heatmap.bestPR
                ? formatWeight(heatmap.bestPR.est1RMKg, weightUnit)
                : "—"}
            </p>
            <p className="text-[10px] text-amber-300 font-semibold truncate">
              {heatmap.bestPR?.exerciseName || "Sin series aún"}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
