"use client";

import { useMemo, useState } from "react";
import { Activity, Flame, HeartPulse, Scale, TrendingUp } from "lucide-react";
import { SESSION_TYPE_META } from "@/lib/labels";
import { SimpleLineChart, type ChartPoint } from "@/components/SimpleLineChart";
import type { HealthMetric, SessionType, WorkoutLog } from "@/types/database";

interface StudentAnalyticsPanelProps {
  logs: WorkoutLog[];
  healthMetrics: HealthMetric[];
}

function formatShortDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function StudentAnalyticsPanel({
  logs,
  healthMetrics,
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

  // Group logs by day for the active exercise (max weight per day)
  const { exerciseChartPoints, bySessionType } = useMemo(() => {
    const filtered = logs
      .filter((l) => l.exercise_name === activeExercise && l.completed)
      .sort(
        (a, b) =>
          new Date(a.performed_at).getTime() - new Date(b.performed_at).getTime()
      );

    const byDay = new Map<
      string,
      { dateIso: string; maxWeight: number; sessionType: SessionType | null }
    >();

    const stats: Record<
      SessionType,
      { count: number; maxWeight: number; sumWeight: number }
    > = {
      carga_alta: { count: 0, maxWeight: 0, sumWeight: 0 },
      carga_baja: { count: 0, maxWeight: 0, sumWeight: 0 },
      tecnica: { count: 0, maxWeight: 0, sumWeight: 0 },
    };

    for (const log of filtered) {
      const w = Number(log.weight_kg) || 0;
      const dayKey = log.performed_at.slice(0, 10);
      const prev = byDay.get(dayKey);
      if (!prev || w >= prev.maxWeight) {
        byDay.set(dayKey, {
          dateIso: log.performed_at,
          maxWeight: w,
          sessionType: log.session_type,
        });
      }

      if (log.session_type && stats[log.session_type]) {
        const s = stats[log.session_type];
        s.count += 1;
        s.sumWeight += w;
        if (w > s.maxWeight) s.maxWeight = w;
      }
    }

    const points: ChartPoint[] = Array.from(byDay.values()).map((entry) => ({
      label: formatShortDate(entry.dateIso),
      value: entry.maxWeight,
      color: entry.sessionType
        ? SESSION_TYPE_META[entry.sessionType].dotColor
        : "#10b981",
      sublabel: entry.sessionType
        ? SESSION_TYPE_META[entry.sessionType].label
        : undefined,
    }));

    return { exerciseChartPoints: points, bySessionType: stats };
  }, [logs, activeExercise]);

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
          value: Number(h.weight_kg),
        })),
    [sortedHealth]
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

  return (
    <div className="space-y-6">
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
                Peso máximo por sesión (color según tipo de día)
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
          unit="kg"
          lineColor="#10b981"
          emptyMessage="Aún no hay entrenamientos registrados para graficar evolución de cargas."
        />

        {/* Comparativa Carga Alta vs Baja vs Técnica */}
        {activeExercise && (
          <div className="grid grid-cols-3 gap-2.5">
            {(["carga_alta", "carga_baja", "tecnica"] as SessionType[]).map(
              (st) => {
                const info = bySessionType[st];
                const meta = SESSION_TYPE_META[st];
                const avg =
                  info.count > 0 ? (info.sumWeight / info.count).toFixed(1) : "—";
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
                      {info.count > 0 ? `${info.maxWeight} kg` : "—"}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Prom: {avg} {info.count > 0 ? "kg" : ""} · {info.count} ser.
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
                ? `${latestHealth.weight_kg} kg`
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
                ? ` · ${latestHealth.muscle_mass_kg}kg`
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
              Evolución de peso corporal (kg)
            </p>
            <SimpleLineChart
              points={weightPoints}
              unit="kg"
              lineColor="#38bdf8"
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
              lineColor="#f59e0b"
              emptyMessage="Sin registros de % grasa todavía."
            />
          </div>
        </div>
      </section>
    </div>
  );
}
