"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Dumbbell,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Timer,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useProfile } from "@/lib/useProfile";
import { SESSION_TYPE_META } from "@/lib/labels";
import { AppShell } from "@/components/AppShell";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import { StudentAnalyticsPanel } from "@/components/trainer/StudentAnalyticsPanel";
import { AppleHealthPanel } from "@/components/student/AppleHealthPanel";
import type {
  BlockExercise,
  ExerciseCatalogItem,
  HealthMetric,
  Routine,
  RoutineBlock,
  WorkoutLog,
} from "@/types/database";

interface BlockWithExercises extends RoutineBlock {
  block_exercises: BlockExercise[];
}

interface RoutineWithBlocks extends Routine {
  routine_blocks: BlockWithExercises[];
}

interface LatestWeightRow {
  block_exercise_id: string;
  last_weight_kg: number;
  last_reps_completed: number;
  last_performed_at: string;
}

export default function StudentGymPage() {
  const { profile, loading: authLoading, signOut } = useProfile();

  const [activeTab, setActiveTab] = useState<"gym" | "progress" | "health">(
    "gym"
  );
  const [routines, setRoutines] = useState<RoutineWithBlocks[]>([]);
  const [latestWeights, setLatestWeights] = useState<
    Record<string, LatestWeightRow>
  >({});
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [healthMetrics, setHealthMetrics] = useState<HealthMetric[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Active workout state
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>("");
  const [activeBlockIdx, setActiveBlockIdx] = useState(0);
  const [currentRound, setCurrentRound] = useState(1);
  const [sessionId, setSessionId] = useState<string>("");

  useEffect(() => {
    setSessionId(crypto.randomUUID());
  }, []);

  // Per-exercise live inputs & completion in current round
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [reps, setReps] = useState<Record<string, number>>({});
  const [checkedInRound, setCheckedInRound] = useState<Record<string, boolean>>(
    {}
  );
  const [savingExerciseId, setSavingExerciseId] = useState<string | null>(null);
  const [roundToast, setRoundToast] = useState<string | null>(null);

  // Rest timer
  const [restSecondsLeft, setRestSecondsLeft] = useState<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Exercise photo/GIF modal
  const [previewExercise, setPreviewExercise] =
    useState<ExerciseCatalogItem | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoadingData(true);
    try {
      const supabase = createClient();
      const [
        { data: routinesData },
        { data: latestData },
        { data: logsData },
        { data: healthData },
      ] = await Promise.all([
        supabase
          .from("routines")
          .select(
            `*, routine_blocks(*, block_exercises(*, exercise:exercise_catalog(*)))`
          )
          .eq("student_id", profile.id)
          .eq("is_active", true)
          .order("day_number", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("latest_exercise_weights")
          .select("*")
          .eq("student_id", profile.id),
        supabase
          .from("workout_logs")
          .select("*")
          .eq("student_id", profile.id)
          .order("performed_at", { ascending: false })
          .limit(400),
        supabase
          .from("health_metrics")
          .select("*")
          .eq("student_id", profile.id)
          .order("measured_at", { ascending: false })
          .limit(120),
      ]);

      const normalized = ((routinesData as RoutineWithBlocks[]) || []).map(
        (r) => ({
          ...r,
          routine_blocks: [...(r.routine_blocks || [])]
            .sort((a, b) => a.order_index - b.order_index)
            .map((b) => ({
              ...b,
              block_exercises: [...(b.block_exercises || [])].sort(
                (a, b) => a.order_index - b.order_index
              ),
            })),
        })
      );

      const latestMap: Record<string, LatestWeightRow> = {};
      for (const row of (latestData as LatestWeightRow[]) || []) {
        latestMap[row.block_exercise_id] = row;
      }

      setRoutines(normalized);
      setLatestWeights(latestMap);
      setLogs((logsData as WorkoutLog[]) || []);
      setHealthMetrics((healthData as HealthMetric[]) || []);

      // Pre-load weights & target reps from last session (or suggested weight)
      const initialWeights: Record<string, number> = {};
      const initialReps: Record<string, number> = {};
      for (const r of normalized) {
        for (const b of r.routine_blocks) {
          for (const ex of b.block_exercises) {
            const last = latestMap[ex.id];
            initialWeights[ex.id] =
              last?.last_weight_kg ?? ex.suggested_weight_kg ?? 0;
            initialReps[ex.id] = ex.target_reps;
          }
        }
      }

      setWeights((prev) => ({ ...initialWeights, ...prev }));
      setReps((prev) => ({ ...initialReps, ...prev }));
      setSelectedRoutineId((prev) => prev || normalized[0]?.id || "");
    } finally {
      setLoadingData(false);
    }
  }, [profile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Countdown rest timer
  useEffect(() => {
    if (restSecondsLeft <= 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = setInterval(() => {
      setRestSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [restSecondsLeft]);

  const activeRoutine = useMemo(
    () => routines.find((r) => r.id === selectedRoutineId) || routines[0] || null,
    [routines, selectedRoutineId]
  );

  const activeBlock =
    activeRoutine?.routine_blocks[activeBlockIdx] ||
    activeRoutine?.routine_blocks[0] ||
    null;

  function adjustWeight(exerciseId: string, delta: number) {
    setWeights((prev) => ({
      ...prev,
      [exerciseId]: Math.max(0, Math.round(((prev[exerciseId] || 0) + delta) * 2) / 2),
    }));
  }

  async function handleQuickCheck(ex: BlockExercise) {
    if (!profile || !activeRoutine || !activeBlock) return;
    if (checkedInRound[ex.id]) return;

    setSavingExerciseId(ex.id);
    try {
      const weightKg = Number(weights[ex.id] ?? 0);
      const repsCompleted = Number(reps[ex.id] ?? ex.target_reps);

      const activeSessionId = sessionId || crypto.randomUUID();
      if (!sessionId) setSessionId(activeSessionId);

      const supabase = createClient();
      const { data: insertedLog, error } = await supabase
        .from("workout_logs")
        .insert({
          student_id: profile.id,
          routine_id: activeRoutine.id,
          block_id: activeBlock.id,
          block_exercise_id: ex.id,
          exercise_id: ex.exercise_id,
          exercise_name: ex.exercise_name,
          session_type: activeRoutine.session_type,
          workout_session_id: activeSessionId,
          round_number: currentRound,
          weight_kg: weightKg,
          reps_completed: repsCompleted,
          completed: true,
        })
        .select("*")
        .single();

      if (error) throw error;

      // Update local history & latest weight cache immediately
      if (insertedLog) {
        setLogs((prev) => [insertedLog as WorkoutLog, ...prev]);
        setLatestWeights((prev) => ({
          ...prev,
          [ex.id]: {
            block_exercise_id: ex.id,
            last_weight_kg: weightKg,
            last_reps_completed: repsCompleted,
            last_performed_at: insertedLog.performed_at,
          },
        }));
      }

      const nextChecked = { ...checkedInRound, [ex.id]: true };
      setCheckedInRound(nextChecked);

      // Check if ALL exercises in this block are completed for the current round
      const allDoneInRound = activeBlock.block_exercises.every(
        (item) => nextChecked[item.id]
      );

      if (allDoneInRound) {
        const isLastRound = currentRound >= activeBlock.rounds;
        const hasNextBlock =
          activeBlockIdx + 1 < activeRoutine.routine_blocks.length;

        if (!isLastRound) {
          setRoundToast(
            `¡Vuelta ${currentRound} de ${activeBlock.rounds} completada! Pasando a Vuelta ${currentRound + 1}...`
          );
          if (activeBlock.rest_seconds && activeBlock.rest_seconds > 0) {
            setRestSecondsLeft(activeBlock.rest_seconds);
          }
          setTimeout(() => {
            setCurrentRound((r) => r + 1);
            setCheckedInRound({});
            setRoundToast(null);
          }, 900);
        } else if (hasNextBlock) {
          const nextBlock = activeRoutine.routine_blocks[activeBlockIdx + 1];
          setRoundToast(
            `¡${activeBlock.name} terminado! Avanzando a ${nextBlock.name}...`
          );
          setTimeout(() => {
            setActiveBlockIdx((i) => i + 1);
            setCurrentRound(1);
            setCheckedInRound({});
            setRoundToast(null);
          }, 1200);
        } else {
          setRoundToast(
            `¡Entrenamiento "${activeRoutine.title}" completado al 100%!`
          );
          setTimeout(() => {
            setRoundToast(null);
          }, 3500);
        }
      }
    } finally {
      setSavingExerciseId(null);
    }
  }

  function handleResetSession() {
    setSessionId(crypto.randomUUID());
    setActiveBlockIdx(0);
    setCurrentRound(1);
    setCheckedInRound({});
    setRestSecondsLeft(0);
    setRoundToast(null);
  }

  if (authLoading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      </div>
    );
  }

  const completedCountInRound = activeBlock
    ? activeBlock.block_exercises.filter((ex) => checkedInRound[ex.id]).length
    : 0;

  return (
    <AppShell profile={profile} onSignOut={signOut}>
      <div className="space-y-5 pb-16">
        {/* Main Navigation Tabs */}
        <div className="grid grid-cols-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab("gym")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-semibold transition ${
              activeTab === "gym"
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Dumbbell className="h-4 w-4" />
            <span>Modo Gym</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("progress")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-semibold transition ${
              activeTab === "progress"
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            <span>Mi Progreso</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("health")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-semibold transition ${
              activeTab === "health"
                ? "bg-sky-500 text-zinc-950"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>Apple Health</span>
          </button>
        </div>

        {loadingData ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
          </div>
        ) : activeTab === "progress" ? (
          <StudentAnalyticsPanel logs={logs} healthMetrics={healthMetrics} />
        ) : activeTab === "health" ? (
          <AppleHealthPanel profile={profile} onSaved={loadData} />
        ) : routines.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center space-y-3">
            <Dumbbell className="mx-auto h-10 w-10 text-zinc-600" />
            <h2 className="text-base font-bold text-white">
              Todavía no tienes rutinas asignadas
            </h2>
            <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              {profile.role === "entrenador"
                ? "Ve al botón 'Panel' arriba para crear tu primer Día de rutina y bloques, luego vuelve aquí para entrenarlo en Modo Gym."
                : "Pide a tu entrenador que vincule tu correo y te asigne tus días y bloques de entrenamiento."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Day / Routine Selector */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {routines.map((r) => {
                const meta = SESSION_TYPE_META[r.session_type];
                const isSelected = activeRoutine?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRoutineId(r.id);
                      setActiveBlockIdx(0);
                      setCurrentRound(1);
                      setCheckedInRound({});
                      setSessionId(crypto.randomUUID());
                    }}
                    className={`shrink-0 rounded-2xl border px-4 py-2.5 text-left transition ${
                      isSelected
                        ? "border-emerald-500 bg-emerald-500/15"
                        : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">
                        Día {r.day_number || 1}: {r.title}
                      </span>
                    </div>
                    <span
                      className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Rest Timer Banner (when active) */}
            {restSecondsLeft > 0 && (
              <div className="flex items-center justify-between rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
                <div className="flex items-center gap-2.5 text-amber-200">
                  <Timer className="h-5 w-5 animate-pulse" />
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-amber-300/80">
                      Descanso entre vueltas
                    </p>
                    <p className="text-lg font-black tabular-nums">
                      {Math.floor(restSecondsLeft / 60)}:
                      {String(restSecondsLeft % 60).padStart(2, "0")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRestSecondsLeft((s) => s + 30)}
                    className="rounded-xl border border-amber-500/40 bg-zinc-950/60 px-3 py-1.5 text-xs font-semibold text-amber-200"
                  >
                    +30s
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestSecondsLeft(0)}
                    className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950"
                  >
                    Saltar
                  </button>
                </div>
              </div>
            )}

            {/* Round transition celebration banner */}
            {roundToast && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/50 bg-emerald-500/20 px-4 py-3 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                <span>{roundToast}</span>
              </div>
            )}

            {/* Active Block Header Card */}
            {activeRoutine && activeBlock && (
              <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      {activeBlock.name} — Vuelta {currentRound} de{" "}
                      {activeBlock.rounds}
                    </p>
                    <h2 className="text-lg font-bold text-white">
                      {activeRoutine.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={handleResetSession}
                    title="Reiniciar sesión"
                    className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-400 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Reiniciar</span>
                  </button>
                </div>

                {/* Round progress bars */}
                <div className="flex gap-1.5">
                  {Array.from({ length: activeBlock.rounds }).map((_, i) => {
                    const roundNum = i + 1;
                    const isPast = roundNum < currentRound;
                    const isCurrent = roundNum === currentRound;
                    return (
                      <button
                        key={roundNum}
                        type="button"
                        onClick={() => {
                          setCurrentRound(roundNum);
                          setCheckedInRound({});
                        }}
                        className={`h-2 flex-1 rounded-full transition ${
                          isPast
                            ? "bg-emerald-500"
                            : isCurrent
                              ? "bg-emerald-400/70"
                              : "bg-zinc-800"
                        }`}
                        title={`Ir a Vuelta ${roundNum}`}
                      />
                    );
                  })}
                </div>

                {/* Block switcher pills */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex gap-1.5 overflow-x-auto">
                    {activeRoutine.routine_blocks.map((b, idx) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setActiveBlockIdx(idx);
                          setCurrentRound(1);
                          setCheckedInRound({});
                        }}
                        className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold border transition ${
                          idx === activeBlockIdx
                            ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400"
                        }`}
                      >
                        {b.name} ({b.rounds}v)
                      </button>
                    ))}
                  </div>
                  <span className="shrink-0 text-xs text-zinc-400">
                    {completedCountInRound}/{activeBlock.block_exercises.length}{" "}
                    listos
                  </span>
                </div>
              </section>
            )}

            {/* Big One-Handed Gym Exercise Cards */}
            {activeBlock && (
              <div className="space-y-3">
                {activeBlock.block_exercises.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    Este bloque todavía no tiene ejercicios cargados.
                  </p>
                ) : (
                  activeBlock.block_exercises.map((ex) => {
                    const isDone = Boolean(checkedInRound[ex.id]);
                    const isSaving = savingExerciseId === ex.id;
                    const last = latestWeights[ex.id];
                    const currentWeight = weights[ex.id] ?? 0;
                    const currentReps = reps[ex.id] ?? ex.target_reps;

                    return (
                      <div
                        key={ex.id}
                        className={`rounded-3xl border p-4 transition ${
                          isDone
                            ? "border-emerald-500/50 bg-emerald-950/25"
                            : "border-zinc-800 bg-zinc-900/80"
                        }`}
                      >
                        {/* Top row: Thumbnail + Title + Check button */}
                        <div className="flex items-center gap-3">
                          {ex.exercise && (
                            <button
                              type="button"
                              onClick={() => setPreviewExercise(ex.exercise!)}
                              title="Ver foto / animación del movimiento"
                              className="shrink-0"
                            >
                              <ExerciseMediaPreview
                                name={ex.exercise_name}
                                imageStartUrl={ex.exercise.image_start_url}
                                imageEndUrl={ex.exercise.image_end_url}
                                gifUrl={ex.exercise.gif_url}
                                compact
                              />
                            </button>
                          )}

                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-bold text-white leading-snug">
                              {ex.exercise_name}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-semibold text-emerald-300">
                                Obj: {ex.target_reps} reps
                              </span>
                              {last ? (
                                <span className="text-zinc-400">
                                  Última vez:{" "}
                                  <strong className="text-zinc-200">
                                    {last.last_weight_kg} kg
                                  </strong>
                                </span>
                              ) : ex.suggested_weight_kg != null ? (
                                <span className="text-zinc-400">
                                  Sugerido:{" "}
                                  <strong className="text-zinc-200">
                                    {ex.suggested_weight_kg} kg
                                  </strong>
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {/* Giant Quick Check Button */}
                          <button
                            type="button"
                            disabled={isDone || isSaving}
                            onClick={() => handleQuickCheck(ex)}
                            aria-label={`Completar ${ex.exercise_name}`}
                            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 font-bold transition active:scale-95 ${
                              isDone
                                ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                                : "border-emerald-500/60 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500 hover:text-zinc-950"
                            }`}
                          >
                            {isSaving ? (
                              <Loader2 className="h-6 w-6 animate-spin" />
                            ) : (
                              <Check className="h-7 w-7 stroke-[2.75]" />
                            )}
                          </button>
                        </div>

                        {/* Bottom row: Big Weight Controls + Reps */}
                        <div className="mt-4 grid grid-cols-12 gap-2.5">
                          <div className="col-span-8 flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-1.5">
                            <button
                              type="button"
                              disabled={isDone}
                              onClick={() => adjustWeight(ex.id, -2.5)}
                              className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <div className="flex items-baseline gap-1">
                              <input
                                type="number"
                                min={0}
                                step={0.5}
                                disabled={isDone}
                                value={currentWeight}
                                onChange={(e) =>
                                  setWeights((prev) => ({
                                    ...prev,
                                    [ex.id]: Math.max(
                                      0,
                                      Number(e.target.value) || 0
                                    ),
                                  }))
                                }
                                className="w-16 bg-transparent text-center text-xl font-black text-white outline-none tabular-nums"
                              />
                              <span className="text-xs font-semibold text-zinc-500">
                                kg
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={isDone}
                              onClick={() => adjustWeight(ex.id, 2.5)}
                              className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="col-span-4 flex flex-col items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 px-2 py-1">
                            <span className="text-[10px] uppercase text-zinc-500">
                              Reps
                            </span>
                            <input
                              type="number"
                              min={0}
                              disabled={isDone}
                              value={currentReps}
                              onChange={(e) =>
                                setReps((prev) => ({
                                  ...prev,
                                  [ex.id]: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                }))
                              }
                              className="w-full bg-transparent text-center text-lg font-extrabold text-white outline-none tabular-nums"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Exercise Photo / GIF Modal */}
      {previewExercise && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreviewExercise(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-white">
                {previewExercise.name}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewExercise(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ExerciseMediaPreview
              name={previewExercise.name}
              imageStartUrl={previewExercise.image_start_url}
              imageEndUrl={previewExercise.image_end_url}
              gifUrl={previewExercise.gif_url}
            />
            {previewExercise.instructions && (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 text-xs text-zinc-300 leading-relaxed">
                {previewExercise.instructions}
              </p>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
