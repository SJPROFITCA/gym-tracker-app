"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Eye,
  Flame,
  HeartPulse,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  CARDIO_DURATION_PRESETS,
  CARDIO_INTENSITY_META,
  CARDIO_MODALITIES,
  CARDIO_MODALITY_LABELS,
  clampTargetReps,
  ROUTINE_LIMITS,
  SESSION_TYPE_META,
} from "@/lib/labels";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import { ExercisePickerModal } from "@/components/ExercisePickerModal";
import type {
  BlockExercise,
  CardioIntensity,
  CardioModality,
  ExerciseCatalogItem,
  Routine,
  RoutineBlock,
  SessionType,
} from "@/types/database";

interface BlockWithExercises extends RoutineBlock {
  block_exercises: BlockExercise[];
}

export interface SoloRoutineWithBlocks extends Routine {
  routine_blocks: BlockWithExercises[];
}

interface SoloRoutineBuilderProps {
  studentId: string;
  routines: SoloRoutineWithBlocks[];
  catalog: ExerciseCatalogItem[];
  initialSex?: "male" | "female";
  showVisualMusclePicker?: boolean;
  onUpdated: () => Promise<void>;
  onPreviewExercise: (ex: ExerciseCatalogItem) => void;
}

export function SoloRoutineBuilder({
  studentId,
  routines,
  catalog,
  initialSex = "male",
  showVisualMusclePicker = false,
  onUpdated,
  onPreviewExercise,
}: SoloRoutineBuilderProps) {
  const [showNew, setShowNew] = useState(routines.length === 0);
  const [title, setTitle] = useState("");
  const [dayNum, setDayNum] = useState("1");
  const [sessionType, setSessionType] = useState<SessionType>("carga_alta");
  const [creating, setCreating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(
    routines[0]?.id || null
  );
  const [pickerBlockId, setPickerBlockId] = useState<string | null>(null);
  const [absPickerRoutineId, setAbsPickerRoutineId] = useState<string | null>(
    null
  );
  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  async function handleCreateDay(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const supabase = createClient();
      const { data: newRoutine, error } = await supabase
        .from("routines")
        .insert({
          student_id: studentId,
          trainer_id: null,
          title: title.trim(),
          day_number: Math.min(7, Math.max(1, Number(dayNum) || 1)),
          session_type: sessionType,
          is_active: true,
          is_template: false,
        })
        .select("*")
        .single();
      if (error) throw error;

      await supabase.from("routine_blocks").insert({
        routine_id: newRoutine.id,
        name: "Circuito 1",
        order_index: 1,
        rounds: 4,
        rest_seconds: 90,
      });

      setTitle("");
      setShowNew(false);
      setExpandedId(newRoutine.id);
      await onUpdated();
      notify("Día y Circuito 1 creados.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Error al crear día");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteDay(routineId: string) {
    if (!confirm("¿Eliminar este día y sus circuitos?")) return;
    const supabase = createClient();
    await supabase.from("routines").delete().eq("id", routineId);
    await onUpdated();
  }

  async function handleAddCircuit(routine: SoloRoutineWithBlocks) {
    if (routine.routine_blocks.length >= ROUTINE_LIMITS.MAX_CIRCUITS) {
      notify(`Máximo ${ROUTINE_LIMITS.MAX_CIRCUITS} circuitos por día.`);
      return;
    }
    const supabase = createClient();
    const nextIdx = routine.routine_blocks.length + 1;
    await supabase.from("routine_blocks").insert({
      routine_id: routine.id,
      name: `Circuito ${nextIdx}`,
      order_index: nextIdx,
      rounds: 4,
      rest_seconds: 90,
    });
    await onUpdated();
  }

  async function handleDeleteCircuit(
    routine: SoloRoutineWithBlocks,
    blockId: string
  ) {
    if (routine.routine_blocks.length <= ROUTINE_LIMITS.MIN_CIRCUITS) {
      notify("Cada día debe tener mínimo 1 circuito.");
      return;
    }
    const supabase = createClient();
    await supabase.from("routine_blocks").delete().eq("id", blockId);
    await onUpdated();
  }

  async function handleAddExercise(
    blockId: string,
    exercise: ExerciseCatalogItem
  ) {
    const block = routines
      .flatMap((r) => r.routine_blocks)
      .find((b) => b.id === blockId);
    const count = block?.block_exercises.length || 0;
    if (count >= ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT) {
      notify(`Máximo ${ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT} ejercicios por circuito.`);
      setPickerBlockId(null);
      return;
    }
    const supabase = createClient();
    await supabase.from("block_exercises").insert({
      block_id: blockId,
      exercise_id: exercise.id,
      exercise_name: exercise.name,
      muscle_group: exercise.muscle_group,
      order_index: count + 1,
      target_reps: 12,
    });
    setPickerBlockId(null);
    await onUpdated();
  }

  async function handleUpdateReps(exId: string, repsVal: number) {
    const supabase = createClient();
    await supabase
      .from("block_exercises")
      .update({ target_reps: clampTargetReps(repsVal) })
      .eq("id", exId);
    await onUpdated();
  }

  async function handleDeleteExercise(exId: string) {
    const supabase = createClient();
    await supabase.from("block_exercises").delete().eq("id", exId);
    await onUpdated();
  }

  async function handleUpdateFinishers(
    routineId: string,
    patch: {
      finisher_abs?: Routine["finisher_abs"];
      finisher_cardio?: Routine["finisher_cardio"];
    }
  ) {
    const supabase = createClient();
    await supabase.from("routines").update(patch).eq("id", routineId);
    await onUpdated();
  }

  async function handleAddAbsEx(
    routineId: string,
    exercise: ExerciseCatalogItem
  ) {
    const r = routines.find((x) => x.id === routineId);
    if (!r) return;
    const current = r.finisher_abs || {
      rounds: 3,
      rest_seconds: 45,
      exercises: [],
    };
    if (current.exercises.length >= 6) {
      setAbsPickerRoutineId(null);
      return;
    }
    const isIso = /plancha|bridge|isométric/i.test(exercise.name);
    await handleUpdateFinishers(routineId, {
      finisher_abs: {
        ...current,
        exercises: [
          ...current.exercises,
          {
            id: crypto.randomUUID(),
            exercise_id: exercise.id,
            exercise_name: exercise.name,
            metric: isIso ? "seconds" : "reps",
            target_value: isIso ? 45 : 15,
            notes: null,
          },
        ],
      },
    });
    setAbsPickerRoutineId(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-bold text-white">
            <Dumbbell className="h-4 w-4 text-amber-400" />
            <span>Mi Rutina (Modo por tu cuenta)</span>
          </p>
          <p className="text-xs text-zinc-300">
            Arma tus días (1–4 circuitos, 1–6 ejercicios, 8–20 reps) y luego
            entrena desde la pestaña <strong>Modo Gym</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300"
        >
          <Plus className="h-4 w-4" />
          <span>Nuevo Día</span>
        </button>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200">
          {toast}
        </div>
      )}

      {showNew && (
        <form
          onSubmit={handleCreateDay}
          className="rounded-2xl border border-emerald-500/35 bg-zinc-900/80 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white">Crear nuevo día</h3>
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej: Pecho y Espalda"
              className="sm:col-span-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
            <input
              type="number"
              min={1}
              max={7}
              value={dayNum}
              onChange={(e) => setDayNum(e.target.value)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
            <select
              value={sessionType}
              onChange={(e) => setSessionType(e.target.value as SessionType)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            >
              <option value="carga_alta">Carga Alta</option>
              <option value="carga_baja">Carga Baja</option>
              <option value="tecnica">Técnica</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
            >
              {creating ? "Creando..." : "Crear Día y Circuito 1"}
            </button>
          </div>
        </form>
      )}

      {routines.map((routine) => {
        const open = expandedId === routine.id;
        const meta = SESSION_TYPE_META[routine.session_type];
        return (
          <div
            key={routine.id}
            className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60"
          >
            <div className="flex items-center justify-between gap-2 p-4">
              <button
                type="button"
                onClick={() => setExpandedId(open ? null : routine.id)}
                className="flex flex-1 items-center gap-3 text-left min-w-0"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/10 text-xs font-bold text-amber-300">
                  D{routine.day_number || 1}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="truncate text-sm font-bold text-white">
                      {routine.title}
                    </h4>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {routine.routine_blocks.length}/{ROUTINE_LIMITS.MAX_CIRCUITS}{" "}
                    circuito(s) ·{" "}
                    {routine.routine_blocks.reduce(
                      (acc, b) => acc + b.block_exercises.length,
                      0
                    )}{" "}
                    ejercicios
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleDeleteDay(routine.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? null : routine.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300"
                >
                  {open ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {open && (
              <div className="border-t border-zinc-800 bg-zinc-950/60 p-4 space-y-3.5">
                {routine.routine_blocks.map((block) => (
                  <div
                    key={block.id}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {block.name}
                        </span>
                        <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                          {block.block_exercises.length}/
                          {ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT} ej.
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={
                          routine.routine_blocks.length <=
                          ROUTINE_LIMITS.MIN_CIRCUITS
                        }
                        onClick={() => handleDeleteCircuit(routine, block.id)}
                        className="text-xs text-zinc-500 hover:text-rose-400 disabled:opacity-30"
                      >
                        Quitar
                      </button>
                    </div>

                    <div className="space-y-2">
                      {block.block_exercises.map((ex) => (
                        <div
                          key={`${ex.id}-${ex.target_reps}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {ex.exercise && (
                              <button
                                type="button"
                                onClick={() => onPreviewExercise(ex.exercise!)}
                                className="shrink-0"
                              >
                                <ExerciseMediaPreview
                                  name={ex.exercise_name}
                                  imageStartUrl={ex.exercise.image_start_url}
                                  imageEndUrl={ex.exercise.image_end_url}
                                  gifUrl={ex.exercise.gif_url}
                                  model3dId={ex.exercise.model_3d_id}
                                  model3dMuscles={ex.exercise.model_3d_muscles}
                                  initialSex={initialSex}
                                  compact
                                />
                              </button>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-white">
                                {ex.exercise_name}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {ROUTINE_LIMITS.QUICK_REPS.map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    onClick={() => handleUpdateReps(ex.id, r)}
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      ex.target_reps === r
                                        ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                                    }`}
                                  >
                                    {r}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {ex.exercise && (
                              <button
                                type="button"
                                onClick={() => onPreviewExercise(ex.exercise!)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteExercise(ex.id)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={
                        block.block_exercises.length >=
                        ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
                      }
                      onClick={() => setPickerBlockId(block.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        Agregar ejercicio ({block.block_exercises.length}/
                        {ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT})
                      </span>
                    </button>
                  </div>
                ))}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={
                      routine.routine_blocks.length >=
                      ROUTINE_LIMITS.MAX_CIRCUITS
                    }
                    onClick={() => handleAddCircuit(routine)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      + Circuito ({routine.routine_blocks.length}/
                      {ROUTINE_LIMITS.MAX_CIRCUITS})
                    </span>
                  </button>

                  {!routine.finisher_abs && (
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateFinishers(routine.id, {
                          finisher_abs: {
                            rounds: 3,
                            rest_seconds: 45,
                            exercises: [],
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-300"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      <span>+ Abdominales</span>
                    </button>
                  )}

                  {!routine.finisher_cardio && (
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateFinishers(routine.id, {
                          finisher_cardio: {
                            modality: "caminadora",
                            duration_minutes: 20,
                            intensity: "zona_2",
                            notes: null,
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300"
                    >
                      <HeartPulse className="h-3.5 w-3.5" />
                      <span>+ Cardio</span>
                    </button>
                  )}
                </div>

                {routine.finisher_abs && (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-400/5 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-300">
                        Abdominales al final ({routine.finisher_abs.exercises.length}/6)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateFinishers(routine.id, {
                            finisher_abs: null,
                          })
                        }
                        className="text-zinc-400 hover:text-rose-400"
                      >
                        Quitar
                      </button>
                    </div>
                    {routine.finisher_abs.exercises.map((ae) => (
                      <div
                        key={ae.id}
                        className="flex items-center justify-between rounded-lg bg-zinc-950/80 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate text-white">
                          {ae.exercise_name} ({ae.target_value}
                          {ae.metric === "seconds" ? "s" : " reps"})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateFinishers(routine.id, {
                              finisher_abs: {
                                ...routine.finisher_abs!,
                                exercises: routine.finisher_abs!.exercises.filter(
                                  (x) => x.id !== ae.id
                                ),
                              },
                            })
                          }
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setAbsPickerRoutineId(routine.id)}
                      className="w-full rounded-lg border border-dashed border-amber-400/40 py-1.5 text-xs font-semibold text-amber-300"
                    >
                      + Elegir ejercicio abdominal
                    </button>
                  </div>
                )}

                {routine.finisher_cardio && (
                  <div className="rounded-xl border border-sky-500/35 bg-sky-500/5 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-sky-300">
                        Cardio al final (Opcional)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateFinishers(routine.id, {
                            finisher_cardio: null,
                          })
                        }
                        className="text-zinc-400 hover:text-rose-400"
                      >
                        Quitar
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={routine.finisher_cardio.modality}
                        onChange={(e) =>
                          handleUpdateFinishers(routine.id, {
                            finisher_cardio: {
                              ...routine.finisher_cardio!,
                              modality: e.target.value as CardioModality,
                            },
                          })
                        }
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        {CARDIO_MODALITIES.map((m) => (
                          <option key={m} value={m}>
                            {CARDIO_MODALITY_LABELS[m]}
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap gap-1">
                        {CARDIO_DURATION_PRESETS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              handleUpdateFinishers(routine.id, {
                                finisher_cardio: {
                                  ...routine.finisher_cardio!,
                                  duration_minutes: m,
                                },
                              })
                            }
                            className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                              routine.finisher_cardio?.duration_minutes === m
                                ? "border-sky-500 bg-sky-500/20 text-sky-200"
                                : "border-zinc-800 bg-zinc-950 text-zinc-400"
                            }`}
                          >
                            {m}m
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        ["zona_2", "moderado", "hiit"] as CardioIntensity[]
                      ).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            handleUpdateFinishers(routine.id, {
                              finisher_cardio: {
                                ...routine.finisher_cardio!,
                                intensity: lvl,
                              },
                            })
                          }
                          className={`rounded-lg border py-1 text-[10px] font-semibold ${
                            routine.finisher_cardio?.intensity === lvl
                              ? "border-sky-500 bg-sky-500/20 text-white"
                              : "border-zinc-800 bg-zinc-950 text-zinc-400"
                          }`}
                        >
                          {CARDIO_INTENSITY_META[lvl].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      <ExercisePickerModal
        open={Boolean(pickerBlockId)}
        catalog={catalog}
        initialSex={initialSex}
        showVisualMusclePicker={showVisualMusclePicker}
        onClose={() => setPickerBlockId(null)}
        onSelect={(ex) => {
          if (pickerBlockId) handleAddExercise(pickerBlockId, ex);
        }}
      />

      <ExercisePickerModal
        open={Boolean(absPickerRoutineId)}
        catalog={catalog}
        initialMuscle="core"
        initialSex={initialSex}
        showVisualMusclePicker={showVisualMusclePicker}
        selectLabel="Agregar a abdominales"
        onClose={() => setAbsPickerRoutineId(null)}
        onSelect={(ex) => {
          if (absPickerRoutineId) handleAddAbsEx(absPickerRoutineId, ex);
        }}
      />
    </div>
  );
}
