"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Flame,
  HeartPulse,
  MessageSquare,
  Scale,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { MUSCLE_GROUP_LABELS, SESSION_TYPE_META } from "@/lib/labels";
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
}: StudentAnalyticsPanelProps) {
  const exerciseNames = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => set.add(l.exercise_name));
    return Array.from(set).sort();
  }, [logs]);

  const [selectedExercise, setSelectedExercise] = useState<string>("");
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
            {topPRs.map((pr) => (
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
              </div>
            ))}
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

      {/* Fotos de progreso privadas (Antes / Después) + Medidas corporales */}
      <BodyProgressSection
        studentId={studentId}
        weightUnit={weightUnit}
        readOnly={!canEditBodyProgress}
      />
    </div>
  );
}
