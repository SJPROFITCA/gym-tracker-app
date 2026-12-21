"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Eye,
  Loader2,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useProfile } from "@/lib/useProfile";
import { SESSION_TYPE_META } from "@/lib/labels";
import { AppShell } from "@/components/AppShell";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import { ExercisePickerModal } from "@/components/ExercisePickerModal";
import { StudentAnalyticsPanel } from "@/components/trainer/StudentAnalyticsPanel";
import type {
  BlockExercise,
  ExerciseCatalogItem,
  HealthMetric,
  Profile,
  Routine,
  RoutineBlock,
  SessionType,
  WorkoutLog,
} from "@/types/database";

interface BlockWithExercises extends RoutineBlock {
  block_exercises: BlockExercise[];
}

interface RoutineWithBlocks extends Routine {
  routine_blocks: BlockWithExercises[];
}

export default function TrainerDashboardPage() {
  const router = useRouter();
  const { profile, loading: authLoading, signOut } = useProfile();

  const [students, setStudents] = useState<Profile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [catalog, setCatalog] = useState<ExerciseCatalogItem[]>([]);
  const [routines, setRoutines] = useState<RoutineWithBlocks[]>([]);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [healthMetrics, setHealthMetrics] = useState<HealthMetric[]>([]);
  const [activeTab, setActiveTab] = useState<"routines" | "analytics">(
    "routines"
  );
  const [loadingData, setLoadingData] = useState(false);

  // Assign student by email
  const [studentEmail, setStudentEmail] = useState("");
  const [assignMsg, setAssignMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [assigning, setAssigning] = useState(false);

  // New routine form
  const [showNewRoutine, setShowNewRoutine] = useState(false);
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineDay, setRoutineDay] = useState("1");
  const [routineType, setRoutineType] = useState<SessionType>("carga_alta");
  const [routineNotes, setRoutineNotes] = useState("");
  const [creatingRoutine, setCreatingRoutine] = useState(false);

  // Expanded routine & Exercise picker target
  const [expandedRoutineId, setExpandedRoutineId] = useState<string | null>(
    null
  );
  const [pickerBlockId, setPickerBlockId] = useState<string | null>(null);
  const [browseCatalogOpen, setBrowseCatalogOpen] = useState(false);
  const [previewExercise, setPreviewExercise] =
    useState<ExerciseCatalogItem | null>(null);

  // Guard role
  useEffect(() => {
    if (!authLoading && profile && profile.role !== "entrenador") {
      router.replace("/alumno");
    }
  }, [authLoading, profile, router]);

  // Load students + exercise catalog
  const loadBaseData = useCallback(async () => {
    if (!profile || profile.role !== "entrenador") return;
    const supabase = createClient();

    const [{ data: studentsData }, { data: catalogData }] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("trainer_id", profile.id)
        .order("full_name", { ascending: true }),
      supabase
        .from("exercise_catalog")
        .select("*")
        .order("muscle_group", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    const list = (studentsData as Profile[]) || [];
    setStudents(list);
    setCatalog((catalogData as ExerciseCatalogItem[]) || []);

    setSelectedStudentId((prev) => {
      if (prev) return prev;
      return list.length > 0 ? list[0].id : profile.id;
    });
  }, [profile]);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  // Load selected student's routines, logs, health
  const loadStudentDetails = useCallback(async () => {
    if (!selectedStudentId) return;
    setLoadingData(true);
    try {
      const supabase = createClient();
      const [{ data: routinesData }, { data: logsData }, { data: healthData }] =
        await Promise.all([
          supabase
            .from("routines")
            .select(
              `*, routine_blocks(*, block_exercises(*, exercise:exercise_catalog(*)))`
            )
            .eq("student_id", selectedStudentId)
            .order("day_number", { ascending: true })
            .order("created_at", { ascending: true }),
          supabase
            .from("workout_logs")
            .select("*")
            .eq("student_id", selectedStudentId)
            .order("performed_at", { ascending: false })
            .limit(400),
          supabase
            .from("health_metrics")
            .select("*")
            .eq("student_id", selectedStudentId)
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

      setRoutines(normalized);
      setLogs((logsData as WorkoutLog[]) || []);
      setHealthMetrics((healthData as HealthMetric[]) || []);
      if (normalized.length > 0 && !expandedRoutineId) {
        setExpandedRoutineId(normalized[0].id);
      }
    } finally {
      setLoadingData(false);
    }
  }, [selectedStudentId, expandedRoutineId]);

  useEffect(() => {
    loadStudentDetails();
  }, [loadStudentDetails]);

  async function handleAssignStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!studentEmail.trim()) return;
    setAssigning(true);
    setAssignMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("assign_student_by_email", {
        student_email: studentEmail.trim(),
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; student_id?: string };
      if (!res.ok) {
        setAssignMsg({
          type: "err",
          text: res.error || "No se pudo vincular el alumno.",
        });
      } else {
        setAssignMsg({
          type: "ok",
          text: "Alumno vinculado correctamente.",
        });
        setStudentEmail("");
        await loadBaseData();
        if (res.student_id) setSelectedStudentId(res.student_id);
      }
    } catch (err) {
      setAssignMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Error al vincular",
      });
    } finally {
      setAssigning(false);
    }
  }

  async function handleCreateRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !selectedStudentId || !routineTitle.trim()) return;
    setCreatingRoutine(true);
    try {
      const supabase = createClient();
      const { data: newRoutine, error } = await supabase
        .from("routines")
        .insert({
          student_id: selectedStudentId,
          trainer_id: profile.id,
          title: routineTitle.trim(),
          day_number: Number(routineDay) || 1,
          session_type: routineType,
          notes: routineNotes.trim() || null,
          is_active: true,
        })
        .select("*")
        .single();

      if (error) throw error;

      // Create default Bloque 1 (4 vueltas) so trainer can start adding exercises immediately
      await supabase.from("routine_blocks").insert({
        routine_id: newRoutine.id,
        name: "Bloque 1",
        order_index: 1,
        rounds: 4,
        rest_seconds: 90,
      });

      setRoutineTitle("");
      setRoutineNotes("");
      setShowNewRoutine(false);
      setExpandedRoutineId(newRoutine.id);
      await loadStudentDetails();
    } finally {
      setCreatingRoutine(false);
    }
  }

  async function handleDeleteRoutine(routineId: string) {
    if (!confirm("¿Eliminar este día de rutina y todos sus bloques?")) return;
    const supabase = createClient();
    await supabase.from("routines").delete().eq("id", routineId);
    await loadStudentDetails();
  }

  async function handleAddBlock(routine: RoutineWithBlocks) {
    const supabase = createClient();
    const nextIndex = (routine.routine_blocks?.length || 0) + 1;
    await supabase.from("routine_blocks").insert({
      routine_id: routine.id,
      name: `Bloque ${nextIndex}`,
      order_index: nextIndex,
      rounds: 4,
      rest_seconds: 90,
    });
    await loadStudentDetails();
  }

  async function handleUpdateBlock(
    blockId: string,
    patch: Partial<Pick<RoutineBlock, "name" | "rounds" | "rest_seconds">>
  ) {
    const supabase = createClient();
    await supabase.from("routine_blocks").update(patch).eq("id", blockId);
    await loadStudentDetails();
  }

  async function handleDeleteBlock(blockId: string) {
    const supabase = createClient();
    await supabase.from("routine_blocks").delete().eq("id", blockId);
    await loadStudentDetails();
  }

  async function handleAddExerciseToBlock(
    blockId: string,
    exercise: ExerciseCatalogItem
  ) {
    const supabase = createClient();
    const block = routines
      .flatMap((r) => r.routine_blocks)
      .find((b) => b.id === blockId);
    const nextOrder = (block?.block_exercises?.length || 0) + 1;

    await supabase.from("block_exercises").insert({
      block_id: blockId,
      exercise_id: exercise.id,
      exercise_name: exercise.name,
      muscle_group: exercise.muscle_group,
      order_index: nextOrder,
      target_reps: 12,
      suggested_weight_kg: null,
    });

    setPickerBlockId(null);
    await loadStudentDetails();
  }

  async function handleUpdateBlockExercise(
    id: string,
    patch: Partial<
      Pick<BlockExercise, "target_reps" | "suggested_weight_kg" | "notes">
    >
  ) {
    const supabase = createClient();
    await supabase.from("block_exercises").update(patch).eq("id", id);
    await loadStudentDetails();
  }

  async function handleDeleteBlockExercise(id: string) {
    const supabase = createClient();
    await supabase.from("block_exercises").delete().eq("id", id);
    await loadStudentDetails();
  }

  if (authLoading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      </div>
    );
  }

  const allTargets: { id: string; label: string; sub: string }[] = [
    ...students.map((s) => ({
      id: s.id,
      label: s.full_name || s.email || "Alumno",
      sub: s.email || "",
    })),
    {
      id: profile.id,
      label: `${profile.full_name || "Yo"} (Mis rutinas)`,
      sub: "Auto-entrenamiento",
    },
  ];

  const activeTarget = allTargets.find((t) => t.id === selectedStudentId);

  return (
    <AppShell profile={profile} onSignOut={signOut}>
      <div className="space-y-6">
        {/* Top bar: Student Selector + Catalog button */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-400" />
              <h1 className="text-base font-bold text-white">
                Panel de Entrenador
              </h1>
            </div>

            <button
              type="button"
              onClick={() => setBrowseCatalogOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
            >
              <BookOpen className="h-4 w-4" />
              <span>Catálogo ({catalog.length} ejercicios) + Subir</span>
            </button>
          </div>

          {/* Student pills */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {allTargets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedStudentId(t.id);
                  setExpandedRoutineId(null);
                }}
                className={`shrink-0 rounded-xl border px-3.5 py-2 text-left transition ${
                  selectedStudentId === t.id
                    ? "border-emerald-500 bg-emerald-500/15 text-white"
                    : "border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <p className="text-xs font-semibold">{t.label}</p>
                <p className="text-[10px] text-zinc-400">{t.sub}</p>
              </button>
            ))}
          </div>

          {/* Link new student by email */}
          <form
            onSubmit={handleAssignStudent}
            className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-zinc-800/80"
          >
            <div className="relative flex-1">
              <UserPlus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="email"
                value={studentEmail}
                onChange={(e) => setStudentEmail(e.target.value)}
                placeholder="Vincular alumno nuevo por correo electrónico..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={assigning}
              className="rounded-xl bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-60"
            >
              {assigning ? "Vinculando..." : "Vincular alumno"}
            </button>
          </form>

          {assignMsg && (
            <p
              className={`text-xs ${
                assignMsg.type === "ok" ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {assignMsg.text}
            </p>
          )}
        </section>

        {/* Tabs for selected student */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("routines")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition ${
                activeTab === "routines"
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Dumbbell className="h-3.5 w-3.5" />
              <span>Rutinas ({routines.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("analytics")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition ${
                activeTab === "analytics"
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Análisis y Balanza</span>
            </button>
          </div>

          {activeTab === "routines" && (
            <button
              type="button"
              onClick={() => setShowNewRoutine((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo Día</span>
            </button>
          )}
        </div>

        {loadingData ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
          </div>
        ) : activeTab === "analytics" ? (
          <StudentAnalyticsPanel logs={logs} healthMetrics={healthMetrics} />
        ) : (
          <div className="space-y-4">
            {/* Create Routine Form */}
            {showNewRoutine && (
              <form
                onSubmit={handleCreateRoutine}
                className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">
                    Nuevo Día de Rutina para {activeTarget?.label}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowNewRoutine(false)}
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Nombre de la sesión *
                    </label>
                    <input
                      required
                      value={routineTitle}
                      onChange={(e) => setRoutineTitle(e.target.value)}
                      placeholder="Ej: Día 1 — Tren Inferior Fuerza"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Día Nº
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={7}
                      value={routineDay}
                      onChange={(e) => setRoutineDay(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Tipo de sesión
                    </label>
                    <select
                      value={routineType}
                      onChange={(e) =>
                        setRoutineType(e.target.value as SessionType)
                      }
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      <option value="carga_alta">Carga Alta</option>
                      <option value="carga_baja">Carga Baja</option>
                      <option value="tecnica">Técnica</option>
                    </select>
                  </div>
                </div>

                <input
                  value={routineNotes}
                  onChange={(e) => setRoutineNotes(e.target.value)}
                  placeholder="Notas generales del día (opcional, ej: enfoque en tempo controlado)..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingRoutine}
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {creatingRoutine ? "Creando..." : "Crear Día y Bloque 1"}
                  </button>
                </div>
              </form>
            )}

            {/* Routines list */}
            {routines.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-8 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-300">
                  Todavía no hay rutinas creadas para {activeTarget?.label}.
                </p>
                <p className="text-xs text-zinc-500">
                  Presiona &quot;Nuevo Día&quot; para armar sesiones por bloques
                  y vueltas con los 133 ejercicios precargados.
                </p>
              </div>
            ) : (
              routines.map((routine) => {
                const isOpen = expandedRoutineId === routine.id;
                const meta = SESSION_TYPE_META[routine.session_type];

                return (
                  <div
                    key={routine.id}
                    className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60"
                  >
                    {/* Routine header */}
                    <div className="flex items-center justify-between gap-3 p-4">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRoutineId(isOpen ? null : routine.id)
                        }
                        className="flex flex-1 items-center gap-3 text-left min-w-0"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-bold text-emerald-400">
                          D{routine.day_number || 1}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-sm font-bold text-white">
                              {routine.title}
                            </h3>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400">
                            {routine.routine_blocks.length} bloque(s) ·{" "}
                            {routine.routine_blocks.reduce(
                              (acc, b) => acc + b.block_exercises.length,
                              0
                            )}{" "}
                            ejercicios
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteRoutine(routine.id)}
                          title="Eliminar día"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRoutineId(isOpen ? null : routine.id)
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300"
                        >
                          {isOpen ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Routine blocks */}
                    {isOpen && (
                      <div className="border-t border-zinc-800 bg-zinc-950/60 p-4 space-y-4">
                        {routine.routine_blocks.map((block) => (
                          <div
                            key={block.id}
                            className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3"
                          >
                            {/* Block header */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white">
                                  {block.name}
                                </span>
                                <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300">
                                  <span>Vueltas:</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    defaultValue={block.rounds}
                                    onBlur={(e) => {
                                      const val = Math.max(
                                        1,
                                        Number(e.target.value) || 4
                                      );
                                      if (val !== block.rounds) {
                                        handleUpdateBlock(block.id, {
                                          rounds: val,
                                        });
                                      }
                                    }}
                                    className="w-10 bg-transparent text-center font-bold text-emerald-400 outline-none"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300">
                                  <span>Descanso:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={600}
                                    step={15}
                                    defaultValue={block.rest_seconds ?? 90}
                                    onBlur={(e) => {
                                      const val = Math.max(
                                        0,
                                        Number(e.target.value) || 0
                                      );
                                      if (val !== block.rest_seconds) {
                                        handleUpdateBlock(block.id, {
                                          rest_seconds: val,
                                        });
                                      }
                                    }}
                                    className="w-12 bg-transparent text-center font-semibold text-zinc-200 outline-none"
                                  />
                                  <span className="text-zinc-500">s</span>
                                </label>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleDeleteBlock(block.id)}
                                className="text-xs text-zinc-500 hover:text-rose-400"
                              >
                                Quitar bloque
                              </button>
                            </div>

                            {/* Exercises in block */}
                            <div className="space-y-2">
                              {block.block_exercises.map((ex) => (
                                <div
                                  key={ex.id}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2.5"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    {ex.exercise && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewExercise(ex.exercise!)
                                        }
                                        title="Ver Foto / Animación"
                                        className="shrink-0"
                                      >
                                        <ExerciseMediaPreview
                                          name={ex.exercise_name}
                                          imageStartUrl={
                                            ex.exercise.image_start_url
                                          }
                                          imageEndUrl={
                                            ex.exercise.image_end_url
                                          }
                                          gifUrl={ex.exercise.gif_url}
                                          compact
                                        />
                                      </button>
                                    )}
                                    <div className="min-w-0">
                                      <p className="truncate text-sm font-semibold text-white">
                                        {ex.exercise_name}
                                      </p>
                                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] text-zinc-500">
                                          Reps obj:
                                        </span>
                                        {[8, 12, 15].map((r) => (
                                          <button
                                            key={r}
                                            type="button"
                                            onClick={() =>
                                              handleUpdateBlockExercise(ex.id, {
                                                target_reps: r,
                                              })
                                            }
                                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border transition ${
                                              ex.target_reps === r
                                                ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                                                : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                                            }`}
                                          >
                                            {r}
                                          </button>
                                        ))}
                                        <input
                                          type="number"
                                          min={1}
                                          defaultValue={ex.target_reps}
                                          onBlur={(e) => {
                                            const v = Math.max(
                                              1,
                                              Number(e.target.value) || 12
                                            );
                                            if (v !== ex.target_reps) {
                                              handleUpdateBlockExercise(ex.id, {
                                                target_reps: v,
                                              });
                                            }
                                          }}
                                          className="w-12 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center text-[11px] text-white outline-none focus:border-emerald-500"
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-end gap-2">
                                    <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-400">
                                      <span>Sug:</span>
                                      <input
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        placeholder="—"
                                        defaultValue={
                                          ex.suggested_weight_kg ?? ""
                                        }
                                        onBlur={(e) => {
                                          const raw = e.target.value.trim();
                                          const val =
                                            raw === "" ? null : Number(raw);
                                          if (val !== ex.suggested_weight_kg) {
                                            handleUpdateBlockExercise(ex.id, {
                                              suggested_weight_kg: val,
                                            });
                                          }
                                        }}
                                        className="w-14 bg-transparent text-right font-semibold text-white outline-none"
                                      />
                                      <span>kg</span>
                                    </label>

                                    {ex.exercise && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewExercise(ex.exercise!)
                                        }
                                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDeleteBlockExercise(ex.id)
                                      }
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
                              onClick={() => setPickerBlockId(block.id)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 transition"
                            >
                              <Plus className="h-4 w-4" />
                              <span>Agregar ejercicio al {block.name}</span>
                            </button>
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => handleAddBlock(routine)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Agregar otro Bloque / Tanda</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Exercise Picker Modal (adding to a block) */}
      <ExercisePickerModal
        open={Boolean(pickerBlockId)}
        catalog={catalog}
        allowCreate
        trainerId={profile.id}
        onClose={() => setPickerBlockId(null)}
        onCreated={(ex) => setCatalog((prev) => [ex, ...prev])}
        onSelect={(ex) => {
          if (pickerBlockId) handleAddExerciseToBlock(pickerBlockId, ex);
        }}
      />

      {/* Browse / Create Catalog Modal */}
      <ExercisePickerModal
        open={browseCatalogOpen}
        catalog={catalog}
        allowCreate
        trainerId={profile.id}
        onClose={() => setBrowseCatalogOpen(false)}
        onCreated={(ex) => setCatalog((prev) => [ex, ...prev])}
      />

      {/* Quick Preview Modal */}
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
