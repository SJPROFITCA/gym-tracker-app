"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  BarChart3,
  BookOpen,
  BookmarkPlus,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dumbbell,
  Eye,
  Flame,
  HeartPulse,
  Layers,
  Link2,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Shuffle,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useProfile } from "@/lib/useProfile";
import {
  CARDIO_DURATION_PRESETS,
  CARDIO_INTENSITY_META,
  CARDIO_MODALITIES,
  CARDIO_MODALITY_LABELS,
  clampTargetReps,
  EQUIPMENT_LABELS,
  EXPERIENCE_LEVEL_LABELS,
  ROUTINE_LIMITS,
  SESSION_TYPE_META,
  STUDENT_SEX_LABELS,
} from "@/lib/labels";
import {
  getSmartExerciseVariants,
  pickBestVariationForDay,
} from "@/lib/exerciseVariants";
import { displayToKg, kgToDisplay } from "@/lib/units";
import {
  formatShortSpanishDate,
  getPaymentStatus,
} from "@/lib/paymentStatus";
import { AppShell } from "@/components/AppShell";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import { ExercisePickerModal } from "@/components/ExercisePickerModal";
import { StudentAnalyticsPanel } from "@/components/trainer/StudentAnalyticsPanel";
import { WeeklyProgressCircles } from "@/components/WeeklyProgressCircles";
import { ProgresoProOverview } from "@/components/progress/ProgresoProOverview";
import { MiniDayBodyMap } from "@/components/MiniBodySilhouette";
import {
  DEFAULT_UI_FEATURES,
  type BlockExercise,
  type CardioIntensity,
  type CardioModality,
  type EquipmentType,
  type ExerciseCatalogItem,
  type HistoryAccess,
  type HealthMetric,
  type MuscleGroup,
  type Profile,
  type Routine,
  type RoutineAbsFinisher,
  type RoutineAbsFinisherExercise,
  type RoutineBlock,
  type RoutineCardioFinisher,
  type SessionType,
  type UiFeatures,
  type WeightUnit,
  type WorkoutLog,
} from "@/types/database";

interface BlockWithExercises extends RoutineBlock {
  block_exercises: BlockExercise[];
}

interface RoutineWithBlocks extends Routine {
  routine_blocks: BlockWithExercises[];
}

const TEMPLATE_GROUPS = ["Hombres", "Mujeres", "General"] as const;

function normalizeRoutines(data: RoutineWithBlocks[] | null): RoutineWithBlocks[] {
  return (data || []).map((r) => ({
    ...r,
    routine_blocks: [...(r.routine_blocks || [])]
      .sort((a, b) => a.order_index - b.order_index)
      .map((b) => ({
        ...b,
        block_exercises: [...(b.block_exercises || [])].sort(
          (a, b) => a.order_index - b.order_index
        ),
      })),
  }));
}

export default function TrainerDashboardPage() {
  const router = useRouter();
  const {
    profile,
    loading: authLoading,
    updateWeightUnit,
    updateUiFeatures,
    signOut,
  } = useProfile();

  const [students, setStudents] = useState<Profile[]>([]);
  const [studentRoutineCounts, setStudentRoutineCounts] = useState<
    Record<string, number>
  >({});
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [catalog, setCatalog] = useState<ExerciseCatalogItem[]>([]);
  const [routines, setRoutines] = useState<RoutineWithBlocks[]>([]);
  const [templates, setTemplates] = useState<RoutineWithBlocks[]>([]);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [healthMetrics, setHealthMetrics] = useState<HealthMetric[]>([]);
  const [activeTab, setActiveTab] = useState<
    "routines" | "templates" | "analytics"
  >("routines");
  const [templateFilter, setTemplateFilter] = useState<string>("Todos");
  const [loadingData, setLoadingData] = useState(false);

  // Invite link & assign by email
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [studentEmail, setStudentEmail] = useState("");
  const [assignMsg, setAssignMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [updatingHistoryAccess, setUpdatingHistoryAccess] = useState(false);
  const [updatingPaymentId, setUpdatingPaymentId] = useState<string | null>(null);

  // Quick "+ Nuevo alumno" inline creator for trainer
  const [showNewStudent, setShowNewStudent] = useState(false);
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentPin, setNewStudentPin] = useState("1234");
  const [creatingStudent, setCreatingStudent] = useState(false);

  // Inline edit existing routine day
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [editRoutineTitle, setEditRoutineTitle] = useState("");
  const [editRoutineDay, setEditRoutineDay] = useState("1");
  const [editRoutineType, setEditRoutineType] =
    useState<SessionType>("carga_alta");
  const [editRoutineNotes, setEditRoutineNotes] = useState("");
  const [savingRoutineEdit, setSavingRoutineEdit] = useState(false);

  // Toast banner for bulk actions
  const [actionToast, setActionToast] = useState<string | null>(null);

  // New routine / template form
  const [showNewRoutine, setShowNewRoutine] = useState(false);
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineDay, setRoutineDay] = useState("1");
  const [routineType, setRoutineType] = useState<SessionType>("carga_alta");
  const [routineNotes, setRoutineNotes] = useState("");
  const [newTemplateGroup, setNewTemplateGroup] = useState<string>("Hombres");
  const [creatingRoutine, setCreatingRoutine] = useState(false);

  // Bulk Multi-Student Assignment Modal (1 routine OR full plan of multiple routines)
  const [bulkModal, setBulkModal] = useState<{
    title: string;
    sourceRoutines: RoutineWithBlocks[];
  } | null>(null);
  const [bulkSelectedStudentIds, setBulkSelectedStudentIds] = useState<
    string[]
  >([]);
  const [bulkAssigning, setBulkAssigning] = useState(false);

  // Save routine as Base Template modal
  const [saveAsTemplateSource, setSaveAsTemplateSource] =
    useState<RoutineWithBlocks | null>(null);
  const [saveAsTemplateGroup, setSaveAsTemplateGroup] =
    useState<string>("Hombres");
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Expanded routine & modals
  const [expandedRoutineId, setExpandedRoutineId] = useState<string | null>(
    null
  );
  const [pickerBlockId, setPickerBlockId] = useState<string | null>(null);
  const [absPickerRoutineId, setAbsPickerRoutineId] = useState<string | null>(
    null
  );
  const [browseCatalogOpen, setBrowseCatalogOpen] = useState(false);
  const [previewExercise, setPreviewExercise] =
    useState<ExerciseCatalogItem | null>(null);

  // Smart exercise variation modals (single exercise OR whole day)
  const [varyExerciseTarget, setVaryExerciseTarget] =
    useState<BlockExercise | null>(null);
  const [varyEquipFilter, setVaryEquipFilter] = useState<EquipmentType | "all">(
    "all"
  );
  const [varyDayModal, setVaryDayModal] = useState<{
    routine: RoutineWithBlocks;
    proposals: Record<string, ExerciseCatalogItem | null>;
  } | null>(null);
  const [applyingDayVariation, setApplyingDayVariation] = useState(false);

  useEffect(() => {
    if (!authLoading && profile && profile.role !== "entrenador") {
      router.replace(profile.role === "admin" ? "/admin" : "/alumno");
    }
  }, [authLoading, profile, router]);

  function flashToast(text: string) {
    setActionToast(text);
    setTimeout(() => setActionToast(null), 3500);
  }

  const loadBaseData = useCallback(async () => {
    if (!profile || profile.role !== "entrenador") return;
    const supabase = createClient();

    const [
      { data: studentsData },
      { data: catalogData },
      { data: templatesData },
      { data: studentRoutinesSummary },
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("trainer_id", profile.id)
        .order("full_name", { ascending: true }),
      supabase
        .from("exercise_catalog")
        .select("*")
        .eq("is_archived", false)
        .order("muscle_group", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("routines")
        .select(
          `*, routine_blocks(*, block_exercises(*, exercise:exercise_catalog(*)))`
        )
        .eq("trainer_id", profile.id)
        .eq("is_template", true)
        .order("template_group", { ascending: true })
        .order("day_number", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("routines")
        .select("student_id")
        .eq("trainer_id", profile.id)
        .eq("is_template", false),
    ]);

    const list = (studentsData as Profile[]) || [];
    const counts: Record<string, number> = {};
    for (const row of (studentRoutinesSummary as { student_id: string }[]) ||
      []) {
      counts[row.student_id] = (counts[row.student_id] || 0) + 1;
    }
    setStudents(list);
    setStudentRoutineCounts(counts);
    setCatalog((catalogData as ExerciseCatalogItem[]) || []);
    setTemplates(normalizeRoutines(templatesData as RoutineWithBlocks[] | null));

    setSelectedStudentId((prev) => {
      if (prev) return prev;
      return list.length > 0 ? list[0].id : profile.id;
    });
  }, [profile]);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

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
            .eq("is_template", false)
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

      const normalized = normalizeRoutines(
        routinesData as RoutineWithBlocks[] | null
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

  async function refreshAllLists() {
    await Promise.all([loadBaseData(), loadStudentDetails()]);
  }

  function getInviteUrl() {
    if (!profile || typeof window === "undefined") return "";
    return `${window.location.origin}/login?trainer=${profile.id}`;
  }

  function handleInviteWhatsApp() {
    if (!profile) return;
    const url = getInviteUrl();
    const trainerName = profile.full_name || "tu entrenador";
    const text = `¡Hola! Te invito a unirte a HYPRO ULTRA con ${trainerName} para ver tus rutinas, pesos y progreso. Crea tu cuenta desde este enlace para quedar vinculado automáticamente:\n\n${url}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function handleCopyInviteLink() {
    const url = getInviteUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      // ignore
    }
  }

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
      const res = data as {
        ok: boolean;
        error?: string;
        student_id?: string;
        full_name?: string;
        already_linked?: boolean;
      };
      if (!res.ok) {
        setAssignMsg({
          type: "err",
          text: res.error || "No se pudo vincular el alumno.",
        });
      } else {
        setAssignMsg({
          type: "ok",
          text: res.already_linked
            ? `${res.full_name || "Este alumno"} ya está en tu lista y quedó seleccionado.`
            : `${res.full_name || "Alumno"} vinculado correctamente.`,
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

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!newStudentName.trim()) return;
    setCreatingStudent(true);
    setAssignMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("create_student_for_trainer", {
        p_name: newStudentName.trim(),
        p_pin: newStudentPin.trim() || "1234",
      });
      if (error) throw error;
      const res = data as {
        ok: boolean;
        created?: boolean;
        error?: string;
        student_id?: string;
        full_name?: string;
      };
      if (!res.ok) {
        setAssignMsg({
          type: "err",
          text: res.error || "No se pudo crear el alumno.",
        });
        return;
      }
      const createdName = res.full_name || newStudentName.trim().toUpperCase();
      setNewStudentName("");
      setNewStudentPin("1234");
      setShowNewStudent(false);
      await loadBaseData();
      if (res.student_id) {
        setSelectedStudentId(res.student_id);
        setActiveTab("routines");
      }
      flashToast(
        res.created
          ? `¡Alumno ${createdName} creado y vinculado! Entra con "${createdName}" y clave ${newStudentPin.trim() || "1234"}.`
          : `${createdName} ya existía y quedó vinculado a tu lista.`
      );
    } catch (err) {
      setAssignMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Error al crear alumno",
      });
    } finally {
      setCreatingStudent(false);
    }
  }

  function handleStartEditRoutine(routine: RoutineWithBlocks) {
    setEditingRoutineId(routine.id);
    setEditRoutineTitle(routine.title);
    setEditRoutineDay(String(routine.day_number || 1));
    setEditRoutineType(routine.session_type);
    setEditRoutineNotes(routine.notes || "");
  }

  async function handleSaveRoutineEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRoutineId || !editRoutineTitle.trim()) return;
    setSavingRoutineEdit(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("routines")
        .update({
          title: editRoutineTitle.trim(),
          day_number: Math.min(7, Math.max(1, Number(editRoutineDay) || 1)),
          session_type: editRoutineType,
          notes: editRoutineNotes.trim() || null,
        })
        .eq("id", editingRoutineId);
      if (error) throw error;
      setEditingRoutineId(null);
      await refreshAllLists();
      flashToast("Día actualizado correctamente.");
    } finally {
      setSavingRoutineEdit(false);
    }
  }

  async function handleSetStudentHistoryAccess(
    studentId: string,
    access: HistoryAccess
  ) {
    setUpdatingHistoryAccess(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("set_student_history_access", {
        p_student_id: studentId,
        p_access: access,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) throw new Error(res.error || "No se pudo actualizar");

      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId ? { ...s, history_access: access } : s
        )
      );
      flashToast(
        access === "last_10_days"
          ? "Este alumno ahora solo verá los últimos 10 días en su app (tú sigues viendo todo)."
          : "Este alumno ahora tiene acceso a todo su historial completo."
      );
    } finally {
      setUpdatingHistoryAccess(false);
    }
  }

  async function handleSetPaymentDay(studentId: string, dayValue: string) {
    setUpdatingPaymentId(studentId);
    try {
      const supabase = createClient();
      const dueDay = dayValue ? Number(dayValue) : null;
      const { data, error } = await supabase.rpc("set_student_payment_schedule", {
        p_student_id: studentId,
        p_due_day: dueDay,
        p_next_due_date: null,
      });
      if (error) throw error;
      const res = data as {
        ok: boolean;
        error?: string;
        payment_due_day?: number | null;
        payment_next_due_date?: string | null;
      };
      if (!res?.ok) {
        flashToast(res?.error || "No se pudo guardar el día de pago.");
        return;
      }
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId
            ? {
                ...s,
                payment_due_day: res.payment_due_day ?? null,
                payment_next_due_date: res.payment_next_due_date ?? null,
              }
            : s
        )
      );
      flashToast(
        res.payment_next_due_date
          ? `Fecha de pago configurada: día ${res.payment_due_day} (próx. ${formatShortSpanishDate(res.payment_next_due_date)}).`
          : "Fecha de pago eliminada."
      );
    } catch (err) {
      flashToast(
        err instanceof Error ? err.message : "Error al guardar fecha de pago."
      );
    } finally {
      setUpdatingPaymentId(null);
    }
  }

  async function handleSetPaymentExactDate(studentId: string, isoDate: string) {
    setUpdatingPaymentId(studentId);
    try {
      const supabase = createClient();
      const dueDay = isoDate ? Number(isoDate.split("-")[2]) : null;
      const { data, error } = await supabase.rpc("set_student_payment_schedule", {
        p_student_id: studentId,
        p_due_day: dueDay,
        p_next_due_date: isoDate || null,
      });
      if (error) throw error;
      const res = data as {
        ok: boolean;
        error?: string;
        payment_due_day?: number | null;
        payment_next_due_date?: string | null;
      };
      if (!res?.ok) {
        flashToast(res?.error || "No se pudo actualizar la fecha de pago.");
        return;
      }
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId
            ? {
                ...s,
                payment_due_day: res.payment_due_day ?? null,
                payment_next_due_date: res.payment_next_due_date ?? null,
              }
            : s
        )
      );
      flashToast(
        res.payment_next_due_date
          ? `Fecha de pago actualizada: ${formatShortSpanishDate(res.payment_next_due_date)} (día ${res.payment_due_day}).`
          : "Fecha de pago eliminada."
      );
    } catch (err) {
      flashToast(
        err instanceof Error ? err.message : "Error al actualizar fecha de pago."
      );
    } finally {
      setUpdatingPaymentId(null);
    }
  }

  async function handleMarkStudentPaid(studentId: string, studentName: string) {
    setUpdatingPaymentId(studentId);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("mark_student_paid", {
        p_student_id: studentId,
      });
      if (error) throw error;
      const res = data as {
        ok: boolean;
        error?: string;
        payment_due_day?: number | null;
        payment_next_due_date?: string | null;
        payment_last_paid_at?: string | null;
      };
      if (!res?.ok) {
        flashToast(res?.error || "No se pudo registrar el pago.");
        return;
      }
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId
            ? {
                ...s,
                payment_due_day: res.payment_due_day ?? s.payment_due_day,
                payment_next_due_date:
                  res.payment_next_due_date ?? s.payment_next_due_date,
                payment_last_paid_at:
                  res.payment_last_paid_at ?? new Date().toISOString(),
              }
            : s
        )
      );
      flashToast(
        res.payment_next_due_date
          ? `Pago registrado (${studentName}) · Al día hasta ${formatShortSpanishDate(res.payment_next_due_date)}.`
          : `Pago registrado para ${studentName}.`
      );
    } catch (err) {
      flashToast(
        err instanceof Error ? err.message : "Error al registrar pago."
      );
    } finally {
      setUpdatingPaymentId(null);
    }
  }

  async function handleCreateRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !routineTitle.trim()) return;
    const creatingTemplate = activeTab === "templates";
    const targetStudent = creatingTemplate ? profile.id : selectedStudentId;
    if (!targetStudent) return;

    setCreatingRoutine(true);
    try {
      const supabase = createClient();
      const { data: newRoutine, error } = await supabase
        .from("routines")
        .insert({
          student_id: targetStudent,
          trainer_id: profile.id,
          title: routineTitle.trim(),
          day_number: Number(routineDay) || 1,
          session_type: routineType,
          notes: routineNotes.trim() || null,
          is_active: true,
          is_template: creatingTemplate,
          template_group: creatingTemplate ? newTemplateGroup : null,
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

      setRoutineTitle("");
      setRoutineNotes("");
      setShowNewRoutine(false);
      setExpandedRoutineId(newRoutine.id);
      await refreshAllLists();
    } finally {
      setCreatingRoutine(false);
    }
  }

  async function cloneRoutineRecord(
    source: RoutineWithBlocks,
    targetStudentId: string,
    opts?: { asTemplate?: boolean; templateGroup?: string | null; appendCopySuffix?: boolean }
  ) {
    if (!profile) return;
    const supabase = createClient();
    const { data: newRoutine, error } = await supabase
      .from("routines")
      .insert({
        student_id: targetStudentId,
        trainer_id: profile.id,
        title: opts?.appendCopySuffix ? `${source.title} (Copia)` : source.title,
        day_number: source.day_number,
        session_type: source.session_type,
        notes: source.notes,
        is_active: true,
        is_template: opts?.asTemplate ?? false,
        template_group: opts?.asTemplate ? (opts.templateGroup || "General") : null,
        finisher_abs: source.finisher_abs ?? null,
        finisher_cardio: source.finisher_cardio ?? null,
      })
      .select("*")
      .single();

    if (error || !newRoutine) throw error || new Error("No se pudo copiar la rutina");

    for (const block of source.routine_blocks.slice(
      0,
      ROUTINE_LIMITS.MAX_CIRCUITS
    )) {
      const { data: newBlock } = await supabase
        .from("routine_blocks")
        .insert({
          routine_id: newRoutine.id,
          name: block.name,
          order_index: block.order_index,
          rounds: block.rounds,
          rest_seconds: block.rest_seconds,
          notes: block.notes,
        })
        .select("*")
        .single();

      const slicedExercises = block.block_exercises.slice(
        0,
        ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
      );
      if (newBlock && slicedExercises.length > 0) {
        await supabase.from("block_exercises").insert(
          slicedExercises.map((ex) => ({
            block_id: newBlock.id,
            exercise_id: ex.exercise_id,
            exercise_name: ex.exercise_name,
            muscle_group: ex.muscle_group,
            order_index: ex.order_index,
            target_reps: clampTargetReps(ex.target_reps),
            suggested_weight_kg: ex.suggested_weight_kg,
            notes: ex.notes,
          }))
        );
      }
    }
  }

  function openBulkAssignModal(
    title: string,
    sourceRoutines: RoutineWithBlocks[]
  ) {
    // Pre-select all assigned students by default if assigning a template, or current student otherwise
    const defaultIds =
      activeTab === "templates"
        ? students.map((s) => s.id)
        : students.filter((s) => s.id !== selectedStudentId).map((s) => s.id);
    setBulkSelectedStudentIds(defaultIds);
    setBulkModal({ title, sourceRoutines });
  }

  function toggleBulkStudent(id: string) {
    setBulkSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleConfirmBulkAssign() {
    if (!bulkModal || bulkSelectedStudentIds.length === 0) return;
    setBulkAssigning(true);
    try {
      for (const studentId of bulkSelectedStudentIds) {
        for (const source of bulkModal.sourceRoutines) {
          const isSameStudentNonTemplate =
            !source.is_template && source.student_id === studentId;
          await cloneRoutineRecord(source, studentId, {
            asTemplate: false,
            appendCopySuffix: isSameStudentNonTemplate,
          });
        }
      }
      const totalDays = bulkModal.sourceRoutines.length;
      const totalStudents = bulkSelectedStudentIds.length;
      setBulkModal(null);
      await refreshAllLists();
      flashToast(
        `¡Listo! Se asignaron ${totalDays} día(s) a ${totalStudents} alumno(s). Cada uno lleva sus propios pesos.`
      );
    } finally {
      setBulkAssigning(false);
    }
  }

  async function handleConfirmSaveAsTemplate() {
    if (!profile || !saveAsTemplateSource) return;
    setSavingTemplate(true);
    try {
      await cloneRoutineRecord(saveAsTemplateSource, profile.id, {
        asTemplate: true,
        templateGroup: saveAsTemplateGroup,
      });
      setSaveAsTemplateSource(null);
      await loadBaseData();
      flashToast(
        `Guardada en Plantillas Base (${saveAsTemplateGroup}). Ya puedes asignarla a varios alumnos.`
      );
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteRoutine(routineId: string) {
    if (!confirm("¿Eliminar este día y todos sus circuitos?")) return;
    const supabase = createClient();
    await supabase.from("routines").delete().eq("id", routineId);
    await refreshAllLists();
  }

  async function handleAddBlock(routine: RoutineWithBlocks) {
    const currentCount = routine.routine_blocks?.length || 0;
    if (currentCount >= ROUTINE_LIMITS.MAX_CIRCUITS) {
      flashToast(
        `Cada día permite un máximo de ${ROUTINE_LIMITS.MAX_CIRCUITS} circuitos.`
      );
      return;
    }
    const supabase = createClient();
    const nextIndex = currentCount + 1;
    const { error } = await supabase.from("routine_blocks").insert({
      routine_id: routine.id,
      name: `Circuito ${nextIndex}`,
      order_index: nextIndex,
      rounds: 4,
      rest_seconds: 90,
    });
    if (error) {
      flashToast(error.message);
      return;
    }
    await refreshAllLists();
  }

  async function handleMoveBlock(
    routine: RoutineWithBlocks,
    index: number,
    direction: -1 | 1
  ) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= routine.routine_blocks.length) return;
    const current = routine.routine_blocks[index];
    const swap = routine.routine_blocks[targetIdx];
    const supabase = createClient();
    await Promise.all([
      supabase
        .from("routine_blocks")
        .update({ order_index: swap.order_index })
        .eq("id", current.id),
      supabase
        .from("routine_blocks")
        .update({ order_index: current.order_index })
        .eq("id", swap.id),
    ]);
    await refreshAllLists();
  }

  async function handleUpdateBlock(
    blockId: string,
    patch: Partial<Pick<RoutineBlock, "name" | "rounds" | "rest_seconds">>
  ) {
    const supabase = createClient();
    await supabase.from("routine_blocks").update(patch).eq("id", blockId);
    await refreshAllLists();
  }

  async function handleDeleteBlock(routine: RoutineWithBlocks, blockId: string) {
    if (routine.routine_blocks.length <= ROUTINE_LIMITS.MIN_CIRCUITS) {
      flashToast(
        `Cada día debe tener mínimo ${ROUTINE_LIMITS.MIN_CIRCUITS} circuito.`
      );
      return;
    }
    const supabase = createClient();
    await supabase.from("routine_blocks").delete().eq("id", blockId);
    await refreshAllLists();
  }

  async function handleAddExerciseToBlock(
    blockId: string,
    exercise: ExerciseCatalogItem
  ) {
    const supabase = createClient();
    const allBlocks = [...routines, ...templates].flatMap(
      (r) => r.routine_blocks
    );
    const block = allBlocks.find((b) => b.id === blockId);
    const currentCount = block?.block_exercises?.length || 0;
    if (currentCount >= ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT) {
      flashToast(
        `Cada circuito permite un máximo de ${ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT} ejercicios.`
      );
      setPickerBlockId(null);
      return;
    }
    const nextOrder = currentCount + 1;

    const { error } = await supabase.from("block_exercises").insert({
      block_id: blockId,
      exercise_id: exercise.id,
      exercise_name: exercise.name,
      muscle_group: exercise.muscle_group,
      order_index: nextOrder,
      target_reps: 12,
      suggested_weight_kg: null,
    });
    if (error) {
      flashToast(error.message);
      return;
    }

    setPickerBlockId(null);
    await refreshAllLists();
  }

  async function handleMoveExercise(
    block: BlockWithExercises,
    index: number,
    direction: -1 | 1
  ) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= block.block_exercises.length) return;
    const current = block.block_exercises[index];
    const swap = block.block_exercises[targetIdx];
    const supabase = createClient();
    await Promise.all([
      supabase
        .from("block_exercises")
        .update({ order_index: swap.order_index })
        .eq("id", current.id),
      supabase
        .from("block_exercises")
        .update({ order_index: current.order_index })
        .eq("id", swap.id),
    ]);
    await refreshAllLists();
  }

  async function handleUpdateBlockExercise(
    id: string,
    patch: Partial<
      Pick<
        BlockExercise,
        "target_reps" | "suggested_weight_kg" | "weight_unit" | "notes" | "exercise_id" | "exercise_name" | "muscle_group"
      >
    >
  ) {
    const safePatch =
      patch.target_reps !== undefined
        ? { ...patch, target_reps: clampTargetReps(patch.target_reps) }
        : patch;
    const supabase = createClient();
    await supabase.from("block_exercises").update(safePatch).eq("id", id);
    await refreshAllLists();
  }

  function handleOpenVaryDay(routine: RoutineWithBlocks) {
    const allEx = routine.routine_blocks.flatMap((b) =>
      b.block_exercises.map((ex) => ({
        id: ex.id,
        exercise_id: ex.exercise_id,
        exercise_name: ex.exercise_name,
        muscle_group: ex.exercise?.muscle_group || ex.muscle_group,
        equipment: ex.exercise?.equipment || null,
      }))
    );
    const proposals = pickBestVariationForDay(catalog, allEx);
    setVaryDayModal({ routine, proposals });
  }

  async function handleApplyDayVariation(mode: "replace" | "create_copy") {
    if (!profile || !varyDayModal) return;
    setApplyingDayVariation(true);
    try {
      const supabase = createClient();
      const { routine, proposals } = varyDayModal;

      if (mode === "replace") {
        const updates: PromiseLike<unknown>[] = [];
        for (const block of routine.routine_blocks) {
          for (const ex of block.block_exercises) {
            const replacement = proposals[ex.id];
            if (replacement) {
              updates.push(
                supabase
                  .from("block_exercises")
                  .update({
                    exercise_id: replacement.id,
                    exercise_name: replacement.name,
                    muscle_group: replacement.muscle_group,
                  })
                  .eq("id", ex.id)
              );
            }
          }
        }
        await Promise.all(updates);
        setVaryDayModal(null);
        await refreshAllLists();
        flashToast(
          `¡Rutina "${routine.title}" variada con ejercicios equivalentes manteniendo la misma base!`
        );
      } else {
        // Create a brand-new rotated version (e.g. "Tren Superior — Fuerza (Variante B)")
        const { data: newRoutine, error } = await supabase
          .from("routines")
          .insert({
            student_id: routine.student_id,
            trainer_id: profile.id,
            title: `${routine.title} (Variante B)`,
            day_number: (routine.day_number || 1) + 1,
            session_type: routine.session_type,
            notes: routine.notes,
            is_active: true,
            is_template: routine.is_template,
            template_group: routine.template_group,
            finisher_abs: routine.finisher_abs ?? null,
            finisher_cardio: routine.finisher_cardio ?? null,
          })
          .select("*")
          .single();

        if (error || !newRoutine) throw error || new Error("No se pudo crear la variante");

        for (const block of routine.routine_blocks.slice(
          0,
          ROUTINE_LIMITS.MAX_CIRCUITS
        )) {
          const { data: newBlock } = await supabase
            .from("routine_blocks")
            .insert({
              routine_id: newRoutine.id,
              name: block.name,
              order_index: block.order_index,
              rounds: block.rounds,
              rest_seconds: block.rest_seconds,
              notes: block.notes,
            })
            .select("*")
            .single();

          const slicedExercises = block.block_exercises.slice(
            0,
            ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
          );
          if (newBlock && slicedExercises.length > 0) {
            await supabase.from("block_exercises").insert(
              slicedExercises.map((ex) => {
                const rep = proposals[ex.id];
                return {
                  block_id: newBlock.id,
                  exercise_id: rep ? rep.id : ex.exercise_id,
                  exercise_name: rep ? rep.name : ex.exercise_name,
                  muscle_group: rep ? rep.muscle_group : ex.muscle_group,
                  order_index: ex.order_index,
                  target_reps: clampTargetReps(ex.target_reps),
                  suggested_weight_kg: ex.suggested_weight_kg,
                  notes: ex.notes,
                };
              })
            );
          }
        }

        setVaryDayModal(null);
        setExpandedRoutineId(newRoutine.id);
        await refreshAllLists();
        flashToast(
          `¡Creada "${newRoutine.title}" con variantes equivalentes manteniendo intacta la rutina original!`
        );
      }
    } finally {
      setApplyingDayVariation(false);
    }
  }

  async function handleDeleteBlockExercise(id: string) {
    const supabase = createClient();
    await supabase.from("block_exercises").delete().eq("id", id);
    await refreshAllLists();
  }

  async function handleUpdateRoutineFinishers(
    routineId: string,
    patch: {
      finisher_abs?: RoutineAbsFinisher | null;
      finisher_cardio?: RoutineCardioFinisher | null;
    }
  ) {
    const supabase = createClient();
    const { error } = await supabase
      .from("routines")
      .update(patch)
      .eq("id", routineId);
    if (error) {
      flashToast(error.message);
      return;
    }
    await refreshAllLists();
  }

  async function handleEnableAbsFinisher(routine: RoutineWithBlocks) {
    await handleUpdateRoutineFinishers(routine.id, {
      finisher_abs: {
        rounds: 3,
        rest_seconds: 45,
        exercises: [],
      },
    });
  }

  async function handleAddAbsExercise(
    routineId: string,
    exercise: ExerciseCatalogItem
  ) {
    const targetRoutine = [...routines, ...templates].find(
      (r) => r.id === routineId
    );
    if (!targetRoutine) return;
    const current: RoutineAbsFinisher = targetRoutine.finisher_abs || {
      rounds: 3,
      rest_seconds: 45,
      exercises: [],
    };
    if (current.exercises.length >= 6) {
      flashToast("Máximo 6 ejercicios en el cierre de abdominales.");
      setAbsPickerRoutineId(null);
      return;
    }
    const isIsometric = /plancha|bridge|isométric|isometric/i.test(
      exercise.name
    );
    const nextEx: RoutineAbsFinisherExercise = {
      id: crypto.randomUUID(),
      exercise_id: exercise.id,
      exercise_name: exercise.name,
      metric: isIsometric ? "seconds" : "reps",
      target_value: isIsometric ? 45 : 15,
      notes: null,
    };
    await handleUpdateRoutineFinishers(routineId, {
      finisher_abs: {
        ...current,
        exercises: [...current.exercises, nextEx],
      },
    });
    setAbsPickerRoutineId(null);
  }

  async function handleUpdateAbsExercise(
    routine: RoutineWithBlocks,
    absExId: string,
    patch: Partial<RoutineAbsFinisherExercise>
  ) {
    if (!routine.finisher_abs) return;
    const updated: RoutineAbsFinisher = {
      ...routine.finisher_abs,
      exercises: routine.finisher_abs.exercises.map((item) =>
        item.id === absExId ? { ...item, ...patch } : item
      ),
    };
    await handleUpdateRoutineFinishers(routine.id, { finisher_abs: updated });
  }

  async function handleDeleteAbsExercise(
    routine: RoutineWithBlocks,
    absExId: string
  ) {
    if (!routine.finisher_abs) return;
    const updated: RoutineAbsFinisher = {
      ...routine.finisher_abs,
      exercises: routine.finisher_abs.exercises.filter(
        (item) => item.id !== absExId
      ),
    };
    await handleUpdateRoutineFinishers(routine.id, { finisher_abs: updated });
  }

  async function handleEnableCardioFinisher(routine: RoutineWithBlocks) {
    await handleUpdateRoutineFinishers(routine.id, {
      finisher_cardio: {
        modality: "caminadora",
        duration_minutes: 20,
        intensity: "zona_2",
        notes: "",
      },
    });
  }

  const filteredTemplates = useMemo(() => {
    if (templateFilter === "Todos") return templates;
    return templates.filter(
      (t) => (t.template_group || "General") === templateFilter
    );
  }, [templates, templateFilter]);

  if (authLoading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      </div>
    );
  }

  const unit = profile.weight_unit;

  const allTargets: {
    id: string;
    label: string;
    sub: string;
    student?: Profile;
  }[] = [
    ...students.map((s) => ({
      id: s.id,
      label: s.full_name || s.email || "Alumno",
      sub: s.email || "",
      student: s,
    })),
    {
      id: profile.id,
      label: `${profile.full_name || "Yo"} (Mis rutinas)`,
      sub: "Auto-entrenamiento",
    },
  ];

  const activeTarget = allTargets.find((t) => t.id === selectedStudentId);
  const selectedStudentObj =
    students.find((s) => s.id === selectedStudentId) || null;
  const displayedRoutines =
    activeTab === "templates" ? filteredTemplates : routines;

  const uiFeatures: UiFeatures = {
    ...DEFAULT_UI_FEATURES,
    ...(profile.ui_features || {}),
  };

  return (
    <AppShell
      profile={profile}
      onSignOut={signOut}
      onChangeUnit={updateWeightUnit}
      onUpdateUiFeatures={updateUiFeatures}
    >
      <div className="space-y-6">
        {actionToast && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/15 px-4 py-3 text-xs font-semibold text-amber-200">
            <Check className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{actionToast}</span>
          </div>
        )}

        {/* Top bar: Student Selector + Invite + Catalog */}
        <section className="luxury-card rounded-3xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#E6C76B]" />
              <h1 className="font-display text-xl font-bold uppercase tracking-wide text-[#F4F2ED]">
                Panel de Entrenador
              </h1>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowNewStudent((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E6C76B] px-3.5 py-2 text-xs font-bold text-[#0B0C0E] hover:bg-[#F0D98E] transition"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>+ Nuevo alumno</span>
              </button>

              <button
                type="button"
                onClick={handleInviteWhatsApp}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Invitar por WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={handleCopyInviteLink}
                title="Copiar enlace de invitación"
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#2E323B] bg-[#0B0C0E] px-3 py-2 text-xs font-semibold text-[#D1D4DC] hover:border-[#E6C76B]/50 hover:text-[#F4F2ED] transition"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                <span>{copiedInvite ? "¡Copiado!" : "Copiar link"}</span>
              </button>

              <button
                type="button"
                onClick={() => setBrowseCatalogOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition"
              >
                <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                <span>Catálogo ({catalog.length}) + Subir</span>
              </button>
            </div>
          </div>

          {showNewStudent && (
            <form
              onSubmit={handleCreateStudent}
              className="rounded-2xl border border-amber-400/40 bg-zinc-950/90 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-amber-300">
                  Crear alumno nuevo directo en tu lista
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewStudent(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  required
                  type="text"
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  placeholder="Nombre (ej: CARLOS) o correo..."
                  className="sm:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
                <input
                  type="text"
                  value={newStudentPin}
                  onChange={(e) => setNewStudentPin(e.target.value)}
                  placeholder="Clave (ej: 1234)"
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-zinc-400">
                  Entrará con su nombre (mayúscula o minúscula) y clave{" "}
                  <strong className="text-white">
                    {newStudentPin.trim() || "1234"}
                  </strong>
                  .
                </p>
                <button
                  type="submit"
                  disabled={creatingStudent}
                  className="shrink-0 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
                >
                  {creatingStudent ? "Creando..." : "Crear alumno"}
                </button>
              </div>
            </form>
          )}

          {/* Student grid selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="font-semibold uppercase tracking-wide text-zinc-300">
                Lista de alumnos ({students.length}) — toca un nombre para llenar o editar su rutina
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {allTargets.map((t) => {
                const isSelected =
                  selectedStudentId === t.id && activeTab !== "templates";
                const daysCount = studentRoutineCounts[t.id] || 0;
                const initial = (t.label.trim()[0] || "A").toUpperCase();
                const payInfo = t.student
                  ? getPaymentStatus(
                      t.student.payment_next_due_date,
                      t.student.payment_due_day
                    )
                  : null;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(t.id);
                      setExpandedRoutineId(null);
                      if (activeTab === "templates") setActiveTab("routines");
                    }}
                    className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                      isSelected
                        ? "border-[#E6C76B]/80 bg-[#E6C76B]/10 text-[#F4F2ED] shadow-[0_6px_18px_rgba(0,0,0,0.4)]"
                        : "border-[#24272E] bg-[#0B0C0E]/85 text-[#D1D4DC] hover:border-[#3A352E]"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        isSelected
                          ? "bg-[#E6C76B] text-[#0B0C0E]"
                          : "border border-[#24272E] bg-[#131519] text-[#E6C76B]"
                      }`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">
                        {t.label}
                      </p>
                      <p
                        className={`text-[10px] font-semibold ${
                          daysCount > 0 ? "text-emerald-300" : "text-zinc-500"
                        }`}
                      >
                        {daysCount === 0
                          ? "Sin días aún"
                          : `${daysCount} día${daysCount === 1 ? "" : "s"}`}
                      </p>
                      {t.student && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {t.student.age ||
                          t.student.sex ||
                          t.student.experience_level ||
                          t.student.gym_name ? (
                            <>
                              {t.student.age && (
                                <span className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-300">
                                  {t.student.age}a
                                </span>
                              )}
                              {t.student.sex && STUDENT_SEX_LABELS[t.student.sex] && (
                                <span className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-300">
                                  {STUDENT_SEX_LABELS[t.student.sex].short}
                                </span>
                              )}
                              {t.student.experience_level && (
                                <span className="rounded bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                  {EXPERIENCE_LEVEL_LABELS[t.student.experience_level]}
                                </span>
                              )}
                              {t.student.gym_name && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/12 border border-sky-500/30 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300 max-w-full truncate">
                                  <MapPin className="h-2.5 w-2.5 shrink-0" />
                                  <span className="truncate">{t.student.gym_name}</span>
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-[9px] text-zinc-500">
                              Ficha pendiente
                            </span>
                          )}
                          {payInfo && (
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${payInfo.badgeClass}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${payInfo.dotClass}`}
                              />
                              {payInfo.shortLabel} · {payInfo.formattedDate}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Per-student history visibility & monthly payment controls */}
          {selectedStudentObj && activeTab !== "templates" && (() => {
            const selectedPayInfo = getPaymentStatus(
              selectedStudentObj.payment_next_due_date,
              selectedStudentObj.payment_due_day
            );
            const isSavingPay = updatingPaymentId === selectedStudentObj.id;
            const needsPayHighlight =
              selectedPayInfo?.status === "proximo" ||
              selectedPayInfo?.status === "vencido";
            return (
              <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 px-3.5 py-3 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-semibold text-white">
                        {selectedStudentObj.full_name || selectedStudentObj.email}
                      </p>
                      {selectedStudentObj.age && (
                        <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                          {selectedStudentObj.age} años
                        </span>
                      )}
                      {selectedStudentObj.sex &&
                        STUDENT_SEX_LABELS[selectedStudentObj.sex] && (
                          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                            {STUDENT_SEX_LABELS[selectedStudentObj.sex].label}
                          </span>
                        )}
                      {selectedStudentObj.experience_level && (
                        <span className="rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Nivel:{" "}
                          {
                            EXPERIENCE_LEVEL_LABELS[
                              selectedStudentObj.experience_level
                            ]
                          }
                        </span>
                      )}
                      {selectedStudentObj.gym_name && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>{selectedStudentObj.gym_name}</span>
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Historial visible para el alumno (tú siempre ves todo).
                    </p>
                  </div>
                  <div className="inline-flex shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 p-1 text-xs">
                    <button
                      type="button"
                      disabled={updatingHistoryAccess}
                      onClick={() =>
                        handleSetStudentHistoryAccess(
                          selectedStudentObj.id,
                          "last_10_days"
                        )
                      }
                      className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                        selectedStudentObj.history_access === "last_10_days"
                          ? "bg-amber-400 text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Últimos 10 días
                    </button>
                    <button
                      type="button"
                      disabled={updatingHistoryAccess}
                      onClick={() =>
                        handleSetStudentHistoryAccess(selectedStudentObj.id, "full")
                      }
                      className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                        selectedStudentObj.history_access !== "last_10_days"
                          ? "bg-[#E6C76B] text-[#0B0C0E]"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Historial completo
                    </button>
                  </div>
                </div>

                {/* Discreet monthly payment row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-zinc-800/80 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                      <CalendarDays className="h-3.5 w-3.5 text-zinc-500" />
                      Fecha de pago:
                    </span>
                    {selectedPayInfo ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${selectedPayInfo.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${selectedPayInfo.dotClass}`}
                        />
                        <span>{selectedPayInfo.label}</span>
                        <span className="opacity-80">
                          · Día {selectedPayInfo.dueDay} ({selectedPayInfo.formattedDate})
                        </span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        Sin fecha asignada
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Día de pago mensual"
                      disabled={isSavingPay}
                      value={selectedStudentObj.payment_due_day ?? ""}
                      onChange={(e) =>
                        handleSetPaymentDay(selectedStudentObj.id, e.target.value)
                      }
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 outline-none focus:border-emerald-500 disabled:opacity-60"
                    >
                      <option value="">Sin día</option>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          Día {d}
                        </option>
                      ))}
                    </select>

                    <input
                      type="date"
                      aria-label="Próxima fecha de pago"
                      disabled={isSavingPay}
                      value={selectedStudentObj.payment_next_due_date ?? ""}
                      onChange={(e) =>
                        handleSetPaymentExactDate(
                          selectedStudentObj.id,
                          e.target.value
                        )
                      }
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500 disabled:opacity-60 [color-scheme:dark]"
                    />

                    <button
                      type="button"
                      disabled={isSavingPay}
                      onClick={() =>
                        handleMarkStudentPaid(
                          selectedStudentObj.id,
                          selectedStudentObj.full_name || "alumno"
                        )
                      }
                      title="Marcar pago recibido (efectivo) — pasa directo a Al día en verde"
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:opacity-60 ${
                        needsPayHighlight
                          ? "bg-green-500 text-zinc-950 hover:bg-green-400 shadow-[0_0_12px_rgba(34,197,94,0.3)]"
                          : "border border-green-500/40 bg-green-500/12 text-green-300 hover:bg-green-500/20"
                      }`}
                    >
                      {isSavingPay ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Banknote className="h-3.5 w-3.5" />
                      )}
                      <span>Pagó</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Link existing student by email */}
          <form
            onSubmit={handleAssignStudent}
            className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-zinc-800/80"
          >
            <div className="relative flex-1">
              <UserPlus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={studentEmail}
                onChange={(e) => setStudentEmail(e.target.value)}
                placeholder="Nombre del alumno (ej: MANUEL) o correo..."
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

        {/* Main Tabs: Rutinas del alumno | Plantillas Base (Hombres/Mujeres) | Análisis */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="grid grid-cols-3 sm:inline-flex rounded-full border border-[#24272E] bg-[#131519] p-1 text-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab("routines");
                setShowNewRoutine(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 font-bold transition ${
                activeTab === "routines"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-[#F4F2ED]"
              }`}
            >
              <Dumbbell className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Rutinas ({routines.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("templates");
                setShowNewRoutine(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 font-bold transition ${
                activeTab === "templates"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-[#F4F2ED]"
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden truncate">
                Bases ({templates.length})
              </span>
              <span className="hidden sm:inline">
                Plantillas Base ({templates.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("analytics")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-2 font-bold transition ${
                activeTab === "analytics"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-[#F4F2ED]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden truncate">Análisis</span>
              <span className="hidden sm:inline">Análisis y Balanza</span>
            </button>
          </div>

          {activeTab !== "analytics" && (
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === "routines" && routines.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openBulkAssignModal(
                      `Plan completo de ${activeTarget?.label} (${routines.length} días)`,
                      routines
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Copiar plan a varios</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowNewRoutine((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition"
              >
                <Plus className="h-4 w-4" />
                <span>
                  {activeTab === "templates" ? "Nueva Base (Día)" : "Nuevo Día"}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Template Group Filter Bar & Bulk Assign Base CTA */}
        {activeTab === "templates" && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3.5">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-white">
                Bases reutilizables (Hombres / Mujeres / General)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {["Todos", ...TEMPLATE_GROUPS].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setTemplateFilter(g)}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                      templateFilter === g
                        ? "border-emerald-500 bg-emerald-500/20 text-white"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {filteredTemplates.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  openBulkAssignModal(
                    templateFilter === "Todos"
                      ? `Todas las Plantillas Base (${filteredTemplates.length} días)`
                      : `Base "${templateFilter}" completa (${filteredTemplates.length} días)`,
                    filteredTemplates
                  )
                }
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  Asignar{" "}
                  {templateFilter === "Todos"
                    ? "Bases"
                    : `Base ${templateFilter}`}{" "}
                  ({filteredTemplates.length}d) a alumnos
                </span>
              </button>
            )}
          </div>
        )}

        {loadingData ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
          </div>
        ) : activeTab === "analytics" ? (
          <div className="space-y-4">
            <WeeklyProgressCircles
              logs={logs}
              catalog={catalog}
              goalGym={selectedStudentObj?.weekly_goal_gym ?? profile.weekly_goal_gym}
              goalCardio={
                selectedStudentObj?.weekly_goal_cardio ??
                profile.weekly_goal_cardio
              }
              goalAbs={
                selectedStudentObj?.weekly_goal_abs ?? profile.weekly_goal_abs
              }
              ringStyle={
                selectedStudentObj?.weekly_ring_style ??
                profile.weekly_ring_style
              }
              readOnly
            />
            <ProgresoProOverview
              studentId={selectedStudentId}
              studentName={
                selectedStudentObj?.full_name ||
                profile.full_name ||
                "Alumno"
              }
              logs={logs}
              healthMetrics={healthMetrics}
              catalog={catalog}
              weightUnit={unit}
              weeklyGoalGym={
                selectedStudentObj?.weekly_goal_gym ?? profile.weekly_goal_gym
              }
              personalGoalTitle={
                selectedStudentObj?.personal_goal_title ??
                profile.personal_goal_title
              }
              personalGoalDate={
                selectedStudentObj?.personal_goal_date ??
                profile.personal_goal_date
              }
              personalGoalStartDate={
                selectedStudentObj?.personal_goal_start_date ??
                profile.personal_goal_start_date
              }
              personalGoalTargetWeightKg={
                selectedStudentObj?.personal_goal_target_weight_kg ??
                profile.personal_goal_target_weight_kg
              }
              enableBodyMap3Modes={uiFeatures.body_map_3modes}
              enableStrengthMetricsPro={uiFeatures.strength_metrics_pro}
              readOnly
            />
            <StudentAnalyticsPanel
              studentId={selectedStudentId}
              logs={logs}
              healthMetrics={healthMetrics}
              weightUnit={unit}
              catalog={catalog}
              canEditBodyProgress={selectedStudentId === profile.id}
              showPhotoCompareSlider={uiFeatures.photo_compare_slider}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Create Routine / Template Form */}
            {showNewRoutine && (
              <form
                onSubmit={handleCreateRoutine}
                className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">
                    {activeTab === "templates"
                      ? "Nuevo Día en Plantillas Base"
                      : `Nuevo Día personalizado para ${activeTarget?.label}`}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowNewRoutine(false)}
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {activeTab === "templates" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-zinc-400">Grupo base:</span>
                    {TEMPLATE_GROUPS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setNewTemplateGroup(g)}
                        className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                          newTemplateGroup === g
                            ? "border-amber-400 bg-amber-400/20 text-amber-300"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Nombre de la sesión *
                    </label>
                    <input
                      required
                      value={routineTitle}
                      onChange={(e) => setRoutineTitle(e.target.value)}
                      placeholder="Ej: Tren Inferior — Fuerza"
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
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {creatingRoutine ? "Creando..." : "Crear Día y Circuito 1"}
                  </button>
                </div>
              </form>
            )}

            {/* Routines / Templates list */}
            {displayedRoutines.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-8 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-300">
                  {activeTab === "templates"
                    ? `Todavía no creaste Plantillas Base${templateFilter !== "Todos" ? ` para "${templateFilter}"` : ""}.`
                    : `Todavía no hay rutinas asignadas a ${activeTarget?.label || "este alumno"}.`}
                </p>
                <p className="text-xs text-zinc-500">
                  {activeTab === "templates"
                    ? "Arma una vez tus circuitos de Base Hombres y Base Mujeres, y luego asígnalos a todos tus alumnos en 1 clic."
                    : 'Crea un "Nuevo Día" personalizado o ve a "Plantillas Base" para asignarle una base en 1 clic.'}
                </p>
              </div>
            ) : (
              displayedRoutines.map((routine) => {
                const isOpen = expandedRoutineId === routine.id;
                const meta = SESSION_TYPE_META[routine.session_type];
                const dayMuscles: MuscleGroup[] = uiFeatures.body_map_3modes
                  ? Array.from(
                      new Set(
                        routine.routine_blocks
                          .flatMap((b) => b.block_exercises)
                          .map(
                            (ex) =>
                              (ex.exercise?.muscle_group ||
                                ex.muscle_group) as MuscleGroup | null
                          )
                          .filter((m): m is MuscleGroup => Boolean(m))
                      )
                    )
                  : [];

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
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/10 text-xs font-bold text-amber-300">
                          D{routine.day_number || 1}
                        </div>
                        {uiFeatures.body_map_3modes && dayMuscles.length > 0 && (
                          <MiniDayBodyMap muscles={dayMuscles} active={isOpen} />
                        )}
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
                            {routine.is_template && routine.template_group && (
                              <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                Base: {routine.template_group}
                              </span>
                            )}
                            {routine.finisher_abs && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                <Flame className="h-2.5 w-2.5" />
                                Abs
                              </span>
                            )}
                            {routine.finisher_cardio && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                                <HeartPulse className="h-2.5 w-2.5" />
                                Cardio {routine.finisher_cardio.duration_minutes}m
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400">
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

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenVaryDay(routine)}
                          title="Variar ejercicios del día (mismo músculo, otro equipo)"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20 transition"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Variar</span>
                        </button>
                        {!routine.is_template && (
                          <button
                            type="button"
                            onClick={() => {
                              setSaveAsTemplateSource(routine);
                              setSaveAsTemplateGroup("Hombres");
                            }}
                            title="Guardar como Plantilla Base (Hombres/Mujeres)"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-amber-300"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openBulkAssignModal(routine.title, [routine])
                          }
                          title="Asignar / copiar este día a uno o varios alumnos"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-emerald-400"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditRoutine(routine)}
                          title="Editar nombre, día o tipo de sesión"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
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

                    {/* Inline Edit Routine Day Form */}
                    {editingRoutineId === routine.id && (
                      <form
                        onSubmit={handleSaveRoutineEdit}
                        className="border-t border-amber-400/30 bg-zinc-950/90 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-amber-300">
                            Editar Día / Sesión
                          </p>
                          <button
                            type="button"
                            onClick={() => setEditingRoutineId(null)}
                            className="text-zinc-400 hover:text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <input
                            required
                            value={editRoutineTitle}
                            onChange={(e) =>
                              setEditRoutineTitle(e.target.value)
                            }
                            placeholder="Nombre de la sesión"
                            className="sm:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                          />
                          <input
                            type="number"
                            min={1}
                            max={7}
                            value={editRoutineDay}
                            onChange={(e) => setEditRoutineDay(e.target.value)}
                            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                          />
                          <select
                            value={editRoutineType}
                            onChange={(e) =>
                              setEditRoutineType(e.target.value as SessionType)
                            }
                            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                          >
                            <option value="carga_alta">Carga Alta</option>
                            <option value="carga_baja">Carga Baja</option>
                            <option value="tecnica">Técnica</option>
                          </select>
                        </div>
                        <input
                          value={editRoutineNotes}
                          onChange={(e) => setEditRoutineNotes(e.target.value)}
                          placeholder="Notas generales del día (opcional)..."
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingRoutineId(null)}
                            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            disabled={savingRoutineEdit}
                            className="rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
                          >
                            {savingRoutineEdit ? "Guardando..." : "Guardar cambios"}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Routine blocks */}
                    {isOpen && (
                      <div className="border-t border-zinc-800 bg-zinc-950/60 p-4 space-y-4">
                        {routine.routine_blocks.map((block, blockIdx) => (
                          <div
                            key={block.id}
                            className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white">
                                  {block.name}
                                </span>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                                    block.block_exercises.length === 0
                                      ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                                      : block.block_exercises.length >=
                                          ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
                                        ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                                        : "border-zinc-800 bg-zinc-950 text-zinc-400"
                                  }`}
                                >
                                  {block.block_exercises.length}/
                                  {ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT} ej.
                                  {block.block_exercises.length === 0
                                    ? " · Mín. 1"
                                    : block.block_exercises.length >=
                                        ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
                                      ? " · Máx"
                                      : ""}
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
                                    className="w-10 bg-transparent text-center font-bold text-amber-300 outline-none"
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

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={blockIdx === 0}
                                  onClick={() =>
                                    handleMoveBlock(routine, blockIdx, -1)
                                  }
                                  title="Subir circuito"
                                  className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:text-white disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    blockIdx ===
                                    routine.routine_blocks.length - 1
                                  }
                                  onClick={() =>
                                    handleMoveBlock(routine, blockIdx, 1)
                                  }
                                  title="Bajar circuito"
                                  className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:text-white disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    routine.routine_blocks.length <=
                                    ROUTINE_LIMITS.MIN_CIRCUITS
                                  }
                                  title={
                                    routine.routine_blocks.length <=
                                    ROUTINE_LIMITS.MIN_CIRCUITS
                                      ? "Cada día debe tener mínimo 1 circuito"
                                      : "Quitar circuito"
                                  }
                                  onClick={() =>
                                    handleDeleteBlock(routine, block.id)
                                  }
                                  className="ml-1 text-xs text-zinc-500 hover:text-rose-400 disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  Quitar
                                </button>
                              </div>
                            </div>

                            {/* Exercises */}
                            <div className="space-y-2">
                              {block.block_exercises.map((ex, exIdx) => {
                                const exUnit: WeightUnit =
                                  ex.weight_unit === "lb" ||
                                  ex.weight_unit === "kg"
                                    ? ex.weight_unit
                                    : unit;
                                const suggestedDisplay =
                                  ex.suggested_weight_kg != null
                                    ? kgToDisplay(
                                        ex.suggested_weight_kg,
                                        exUnit
                                      )
                                    : "";

                                return (
                                  <div
                                    key={`${ex.id}-${ex.target_reps}-${exUnit}`}
                                    className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2.5 space-y-2"
                                  >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                                              model3dId={ex.exercise.model_3d_id}
                                              model3dMuscles={
                                                ex.exercise.model_3d_muscles
                                              }
                                              initialSex={
                                                selectedStudentObj?.sex ===
                                                "femenino"
                                                  ? "female"
                                                  : "male"
                                              }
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
                                              Reps (8–20):
                                            </span>
                                            {ROUTINE_LIMITS.QUICK_REPS.map((r) => (
                                              <button
                                                key={r}
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateBlockExercise(
                                                    ex.id,
                                                    { target_reps: r }
                                                  )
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
                                              min={ROUTINE_LIMITS.MIN_REPS}
                                              max={ROUTINE_LIMITS.MAX_REPS}
                                              defaultValue={clampTargetReps(
                                                ex.target_reps
                                              )}
                                              onBlur={(e) => {
                                                const clamped = clampTargetReps(
                                                  Number(e.target.value)
                                                );
                                                e.target.value = String(clamped);
                                                if (clamped !== ex.target_reps) {
                                                  handleUpdateBlockExercise(
                                                    ex.id,
                                                    { target_reps: clamped }
                                                  );
                                                }
                                              }}
                                              className="w-12 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center text-[11px] text-white outline-none focus:border-emerald-500"
                                            />
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center justify-end gap-1.5">
                                        <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-400">
                                          <span>Sug:</span>
                                          <input
                                            type="number"
                                            min={0}
                                            step={exUnit === "lb" ? 5 : 0.5}
                                            placeholder="—"
                                            defaultValue={suggestedDisplay}
                                            onBlur={(e) => {
                                              const raw = e.target.value.trim();
                                              const valKg =
                                                raw === ""
                                                  ? null
                                                  : displayToKg(
                                                      Number(raw),
                                                      exUnit
                                                    );
                                              if (
                                                valKg !== ex.suggested_weight_kg
                                              ) {
                                                handleUpdateBlockExercise(
                                                  ex.id,
                                                  {
                                                    suggested_weight_kg: valKg,
                                                  }
                                                );
                                              }
                                            }}
                                            className="w-12 bg-transparent text-right font-semibold text-white outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdateBlockExercise(ex.id, {
                                                weight_unit:
                                                  exUnit === "kg" ? "lb" : "kg",
                                              })
                                            }
                                            title="Cambiar unidad de este ejercicio (kg / lb)"
                                            className="rounded-md border border-[#E6C76B]/45 bg-[#E6C76B]/12 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#E6C76B] hover:bg-[#E6C76B]/25 transition"
                                          >
                                            {exUnit}
                                          </button>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setVaryEquipFilter("all");
                                            setVaryExerciseTarget(ex);
                                          }}
                                          title="Cambiar por otro ejercicio equivalente (ej. barra → mancuernas)"
                                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2 text-[11px] font-semibold text-amber-300 hover:bg-amber-400/20 transition"
                                        >
                                          <Shuffle className="h-3.5 w-3.5" />
                                          <span className="hidden sm:inline">
                                            Variar
                                          </span>
                                        </button>

                                        <button
                                          type="button"
                                          disabled={exIdx === 0}
                                          onClick={() =>
                                            handleMoveExercise(block, exIdx, -1)
                                          }
                                          title="Subir ejercicio"
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white disabled:opacity-30"
                                        >
                                          <ArrowUp className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={
                                            exIdx ===
                                            block.block_exercises.length - 1
                                          }
                                          onClick={() =>
                                            handleMoveExercise(block, exIdx, 1)
                                          }
                                          title="Bajar ejercicio"
                                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white disabled:opacity-30"
                                        >
                                          <ArrowDown className="h-3.5 w-3.5" />
                                        </button>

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

                                    <input
                                      type="text"
                                      defaultValue={ex.notes || ""}
                                      placeholder="Nota técnica para el alumno (ej: pausa 2s abajo, bajar en 3s)..."
                                      onBlur={(e) => {
                                        const val = e.target.value.trim() || null;
                                        if (val !== (ex.notes || null)) {
                                          handleUpdateBlockExercise(ex.id, {
                                            notes: val,
                                          });
                                        }
                                      }}
                                      className="w-full rounded-lg border border-zinc-800/70 bg-zinc-900/60 px-2.5 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-600 outline-none focus:border-emerald-500/60"
                                    />
                                  </div>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              disabled={
                                block.block_exercises.length >=
                                ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
                              }
                              onClick={() => setPickerBlockId(block.id)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-500/5 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 disabled:border-zinc-800 disabled:bg-zinc-950/40 disabled:text-zinc-500 disabled:cursor-not-allowed transition"
                            >
                              <Plus className="h-4 w-4" />
                              <span>
                                {block.block_exercises.length >=
                                ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT
                                  ? `Máximo alcanzado (${ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT}/${ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT} ejercicios en este circuito)`
                                  : `Agregar ejercicio al ${block.name} (${block.block_exercises.length}/${ROUTINE_LIMITS.MAX_EXERCISES_PER_CIRCUIT})`}
                              </span>
                            </button>
                          </div>
                        ))}

                        <button
                          type="button"
                          disabled={
                            routine.routine_blocks.length >=
                            ROUTINE_LIMITS.MAX_CIRCUITS
                          }
                          onClick={() => handleAddBlock(routine)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:border-zinc-800 disabled:bg-zinc-950/50 disabled:text-zinc-500 disabled:cursor-not-allowed transition"
                        >
                          <Plus className="h-4 w-4" />
                          <span>
                            {routine.routine_blocks.length >=
                            ROUTINE_LIMITS.MAX_CIRCUITS
                              ? `Máximo alcanzado (${ROUTINE_LIMITS.MAX_CIRCUITS}/${ROUTINE_LIMITS.MAX_CIRCUITS} circuitos por día)`
                              : `Agregar otro Circuito (${routine.routine_blocks.length}/${ROUTINE_LIMITS.MAX_CIRCUITS})`}
                          </span>
                        </button>

                        {/* Optional End-of-Day Finishers: Abdominales + Cardio */}
                        <div className="space-y-3 border-t border-zinc-800/90 pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                              Cierre opcional al final del día
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {!routine.finisher_abs && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleEnableAbsFinisher(routine)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/20 transition"
                                >
                                  <Flame className="h-3.5 w-3.5" />
                                  <span>+ Programar Abdominales (opcional)</span>
                                </button>
                              )}
                              {!routine.finisher_cardio && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleEnableCardioFinisher(routine)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 transition"
                                >
                                  <HeartPulse className="h-3.5 w-3.5" />
                                  <span>+ Programar Cardio (opcional)</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Optional Abs Finisher Editor */}
                          {routine.finisher_abs && (
                            <div className="rounded-2xl border border-amber-400/35 bg-amber-400/[0.04] p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Flame className="h-4 w-4 text-amber-400" />
                                  <span className="text-sm font-bold text-white">
                                    Abdominales al final
                                  </span>
                                  <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                    Opcional
                                  </span>
                                  <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300">
                                    <span>Vueltas:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={8}
                                      defaultValue={routine.finisher_abs.rounds}
                                      onBlur={(e) => {
                                        const val = Math.min(
                                          8,
                                          Math.max(1, Number(e.target.value) || 3)
                                        );
                                        if (val !== routine.finisher_abs?.rounds) {
                                          handleUpdateRoutineFinishers(
                                            routine.id,
                                            {
                                              finisher_abs: {
                                                ...routine.finisher_abs!,
                                                rounds: val,
                                              },
                                            }
                                          );
                                        }
                                      }}
                                      className="w-10 bg-transparent text-center font-bold text-amber-300 outline-none"
                                    />
                                  </label>
                                  <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300">
                                    <span>Descanso:</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={180}
                                      step={15}
                                      defaultValue={
                                        routine.finisher_abs.rest_seconds
                                      }
                                      onBlur={(e) => {
                                        const val = Math.max(
                                          0,
                                          Number(e.target.value) || 0
                                        );
                                        if (
                                          val !==
                                          routine.finisher_abs?.rest_seconds
                                        ) {
                                          handleUpdateRoutineFinishers(
                                            routine.id,
                                            {
                                              finisher_abs: {
                                                ...routine.finisher_abs!,
                                                rest_seconds: val,
                                              },
                                            }
                                          );
                                        }
                                      }}
                                      className="w-12 bg-transparent text-center font-semibold text-zinc-200 outline-none"
                                    />
                                    <span className="text-zinc-500">s</span>
                                  </label>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateRoutineFinishers(routine.id, {
                                      finisher_abs: null,
                                    })
                                  }
                                  className="text-xs text-zinc-400 hover:text-rose-400"
                                >
                                  Quitar
                                </button>
                              </div>

                              <div className="space-y-2">
                                {routine.finisher_abs.exercises.map((absEx) => {
                                  const catalogItem = absEx.exercise_id
                                    ? catalog.find(
                                        (c) => c.id === absEx.exercise_id
                                      )
                                    : null;
                                  const presets =
                                    absEx.metric === "seconds"
                                      ? [30, 45, 60]
                                      : [12, 15, 20, 25];
                                  return (
                                    <div
                                      key={`${absEx.id}-${absEx.metric}-${absEx.target_value}`}
                                      className="rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-2.5 space-y-2"
                                    >
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div className="flex items-center gap-3 min-w-0">
                                          {catalogItem && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPreviewExercise(catalogItem)
                                              }
                                              className="shrink-0"
                                              title="Ver Foto / Animación"
                                            >
                                              <ExerciseMediaPreview
                                                name={absEx.exercise_name}
                                                imageStartUrl={
                                                  catalogItem.image_start_url
                                                }
                                                imageEndUrl={
                                                  catalogItem.image_end_url
                                                }
                                                gifUrl={catalogItem.gif_url}
                                                model3dId={
                                                  catalogItem.model_3d_id
                                                }
                                                compact
                                              />
                                            </button>
                                          )}
                                          <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-white">
                                              {absEx.exercise_name}
                                            </p>
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                              <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-900 p-0.5 text-[10px]">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateAbsExercise(
                                                      routine,
                                                      absEx.id,
                                                      {
                                                        metric: "reps",
                                                        target_value:
                                                          absEx.metric ===
                                                          "seconds"
                                                            ? 15
                                                            : absEx.target_value,
                                                      }
                                                    )
                                                  }
                                                  className={`rounded px-1.5 py-0.5 font-semibold ${
                                                    absEx.metric === "reps"
                                                      ? "bg-emerald-500/25 text-emerald-300"
                                                      : "text-zinc-400"
                                                  }`}
                                                >
                                                  Reps
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateAbsExercise(
                                                      routine,
                                                      absEx.id,
                                                      {
                                                        metric: "seconds",
                                                        target_value:
                                                          absEx.metric ===
                                                          "reps"
                                                            ? 45
                                                            : absEx.target_value,
                                                      }
                                                    )
                                                  }
                                                  className={`rounded px-1.5 py-0.5 font-semibold ${
                                                    absEx.metric === "seconds"
                                                      ? "bg-amber-400/25 text-amber-300"
                                                      : "text-zinc-400"
                                                  }`}
                                                >
                                                  Seg
                                                </button>
                                              </div>
                                              {presets.map((val) => (
                                                <button
                                                  key={val}
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateAbsExercise(
                                                      routine,
                                                      absEx.id,
                                                      { target_value: val }
                                                    )
                                                  }
                                                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                                                    absEx.target_value === val
                                                      ? "border-amber-400 bg-amber-400/20 text-amber-300"
                                                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                                                  }`}
                                                >
                                                  {val}
                                                  {absEx.metric === "seconds"
                                                    ? "s"
                                                    : ""}
                                                </button>
                                              ))}
                                              <input
                                                type="number"
                                                min={5}
                                                max={180}
                                                defaultValue={absEx.target_value}
                                                onBlur={(e) => {
                                                  const v = Math.min(
                                                    180,
                                                    Math.max(
                                                      5,
                                                      Number(e.target.value) ||
                                                        15
                                                    )
                                                  );
                                                  if (v !== absEx.target_value) {
                                                    handleUpdateAbsExercise(
                                                      routine,
                                                      absEx.id,
                                                      { target_value: v }
                                                    );
                                                  }
                                                }}
                                                className="w-12 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center text-[11px] text-white outline-none focus:border-amber-400"
                                              />
                                            </div>
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-end gap-1.5">
                                          {catalogItem && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPreviewExercise(catalogItem)
                                              }
                                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                                            >
                                              <Eye className="h-3.5 w-3.5" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleDeleteAbsExercise(
                                                routine,
                                                absEx.id
                                              )
                                            }
                                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-rose-400"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      <input
                                        type="text"
                                        defaultValue={absEx.notes || ""}
                                        placeholder="Nota técnica opcional (ej: exhalar al subir, sin jalar el cuello)..."
                                        onBlur={(e) => {
                                          const val =
                                            e.target.value.trim() || null;
                                          if (val !== (absEx.notes || null)) {
                                            handleUpdateAbsExercise(
                                              routine,
                                              absEx.id,
                                              { notes: val }
                                            );
                                          }
                                        }}
                                        className="w-full rounded-lg border border-zinc-800/70 bg-zinc-900/60 px-2.5 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-600 outline-none focus:border-amber-400/60"
                                      />
                                    </div>
                                  );
                                })}
                              </div>

                              <button
                                type="button"
                                disabled={
                                  routine.finisher_abs.exercises.length >= 6
                                }
                                onClick={() =>
                                  setAbsPickerRoutineId(routine.id)
                                }
                                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-400/45 bg-amber-400/5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-400/15 disabled:opacity-40 transition"
                              >
                                <Plus className="h-4 w-4" />
                                <span>
                                  Elegir ejercicio de abdominales (
                                  {routine.finisher_abs.exercises.length}/6)
                                </span>
                              </button>
                            </div>
                          )}

                          {/* Optional Cardio Finisher Editor */}
                          {routine.finisher_cardio && (
                            <div
                              key={`${routine.id}-cardio-${routine.finisher_cardio.modality}-${routine.finisher_cardio.duration_minutes}-${routine.finisher_cardio.intensity}`}
                              className="rounded-2xl border border-sky-500/35 bg-sky-500/[0.05] p-3.5 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <HeartPulse className="h-4 w-4 text-sky-400" />
                                  <span className="text-sm font-bold text-white">
                                    Cardio al final
                                  </span>
                                  <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                                    Opcional
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateRoutineFinishers(routine.id, {
                                      finisher_cardio: null,
                                    })
                                  }
                                  className="text-xs text-zinc-400 hover:text-rose-400"
                                >
                                  Quitar
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="mb-1 block text-[11px] text-zinc-400">
                                    Modalidad / Máquina
                                  </label>
                                  <select
                                    value={routine.finisher_cardio.modality}
                                    onChange={(e) =>
                                      handleUpdateRoutineFinishers(routine.id, {
                                        finisher_cardio: {
                                          ...routine.finisher_cardio!,
                                          modality: e.target
                                            .value as CardioModality,
                                        },
                                      })
                                    }
                                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                                  >
                                    {CARDIO_MODALITIES.map((m) => (
                                      <option key={m} value={m}>
                                        {CARDIO_MODALITY_LABELS[m]}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <label className="mb-1 block text-[11px] text-zinc-400">
                                    Duración (minutos)
                                  </label>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {CARDIO_DURATION_PRESETS.map((mins) => (
                                      <button
                                        key={mins}
                                        type="button"
                                        onClick={() =>
                                          handleUpdateRoutineFinishers(
                                            routine.id,
                                            {
                                              finisher_cardio: {
                                                ...routine.finisher_cardio!,
                                                duration_minutes: mins,
                                              },
                                            }
                                          )
                                        }
                                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                          routine.finisher_cardio
                                            ?.duration_minutes === mins
                                            ? "border-sky-500 bg-sky-500/20 text-sky-200"
                                            : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                                        }`}
                                      >
                                        {mins}m
                                      </button>
                                    ))}
                                    <input
                                      type="number"
                                      min={5}
                                      max={120}
                                      defaultValue={
                                        routine.finisher_cardio.duration_minutes
                                      }
                                      onBlur={(e) => {
                                        const v = Math.min(
                                          120,
                                          Math.max(
                                            5,
                                            Number(e.target.value) || 20
                                          )
                                        );
                                        if (
                                          v !==
                                          routine.finisher_cardio
                                            ?.duration_minutes
                                        ) {
                                          handleUpdateRoutineFinishers(
                                            routine.id,
                                            {
                                              finisher_cardio: {
                                                ...routine.finisher_cardio!,
                                                duration_minutes: v,
                                              },
                                            }
                                          );
                                        }
                                      }}
                                      className="w-14 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-center text-xs font-bold text-white outline-none focus:border-sky-500"
                                    />
                                  </div>
                                </div>
                              </div>

                              <div>
                                <label className="mb-1 block text-[11px] text-zinc-400">
                                  Intensidad objetivo
                                </label>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(
                                    ["zona_2", "moderado", "hiit"] as CardioIntensity[]
                                  ).map((lvl) => (
                                    <button
                                      key={lvl}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateRoutineFinishers(
                                          routine.id,
                                          {
                                            finisher_cardio: {
                                              ...routine.finisher_cardio!,
                                              intensity: lvl,
                                            },
                                          }
                                        )
                                      }
                                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                                        routine.finisher_cardio?.intensity ===
                                        lvl
                                          ? "border-sky-500 bg-sky-500/20 text-white"
                                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                                      }`}
                                    >
                                      {CARDIO_INTENSITY_META[lvl].label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <input
                                type="text"
                                defaultValue={
                                  routine.finisher_cardio.notes || ""
                                }
                                placeholder="Indicación opcional (ej: inclinación 10–12%, velocidad 4.5 km/h o 1 min fuerte / 1 min suave)..."
                                onBlur={(e) => {
                                  const val = e.target.value.trim();
                                  if (
                                    val !==
                                    (routine.finisher_cardio?.notes || "")
                                  ) {
                                    handleUpdateRoutineFinishers(routine.id, {
                                      finisher_cardio: {
                                        ...routine.finisher_cardio!,
                                        notes: val || null,
                                      },
                                    });
                                  }
                                }}
                                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-sky-500"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Multi-Student Bulk Assignment Modal */}
      {bulkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setBulkModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Asignar a varios alumnos
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {bulkModal.title} · cada alumno recibirá su propia copia para
                  llevar sus pesos aparte.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkModal(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">
                Seleccionados:{" "}
                <strong className="text-amber-300">
                  {bulkSelectedStudentIds.length}
                </strong>{" "}
                de {allTargets.length}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setBulkSelectedStudentIds(allTargets.map((t) => t.id))
                  }
                  className="font-semibold text-emerald-400 hover:underline"
                >
                  Seleccionar todos
                </button>
                <button
                  type="button"
                  onClick={() => setBulkSelectedStudentIds([])}
                  className="text-zinc-500 hover:text-zinc-300"
                >
                  Ninguno
                </button>
              </div>
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {allTargets.map((t) => {
                const checked = bulkSelectedStudentIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleBulkStudent(t.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      checked
                        ? "border-emerald-500 bg-emerald-500/15"
                        : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {t.label}
                      </p>
                      <p className="truncate text-[10px] text-zinc-400">
                        {t.sub}
                      </p>
                    </div>
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        checked
                          ? "border-emerald-400 bg-emerald-500 text-white"
                          : "border-zinc-700 bg-zinc-950"
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBulkModal(null)}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={bulkAssigning || bulkSelectedStudentIds.length === 0}
                onClick={handleConfirmBulkAssign}
                className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
              >
                {bulkAssigning
                  ? "Asignando..."
                  : `Asignar a ${bulkSelectedStudentIds.length} alumno(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Routine as Base Template Modal */}
      {saveAsTemplateSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSaveAsTemplateSource(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Guardar como Plantilla Base
              </h3>
              <button
                type="button"
                onClick={() => setSaveAsTemplateSource(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Guarda{" "}
              <strong className="text-white">
                {saveAsTemplateSource.title}
              </strong>{" "}
              en tus Plantillas Base para reutilizarla con varios alumnos.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {TEMPLATE_GROUPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSaveAsTemplateGroup(g)}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    saveAsTemplateGroup === g
                      ? "border-amber-400 bg-amber-400/20 text-amber-300"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={savingTemplate}
              onClick={handleConfirmSaveAsTemplate}
              className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
            >
              {savingTemplate
                ? "Guardando..."
                : `Guardar en Base ${saveAsTemplateGroup}`}
            </button>
          </div>
        </div>
      )}

      {/* Single-Exercise Smart Variant Modal */}
      {varyExerciseTarget && (() => {
        const allVariants = getSmartExerciseVariants(catalog, {
          exerciseId: varyExerciseTarget.exercise_id,
          name: varyExerciseTarget.exercise_name,
          muscleGroup:
            varyExerciseTarget.exercise?.muscle_group ||
            varyExerciseTarget.muscle_group,
          equipment: varyExerciseTarget.exercise?.equipment || null,
        });
        const equipCounts = new Map<EquipmentType, number>();
        for (const item of allVariants) {
          equipCounts.set(
            item.exercise.equipment,
            (equipCounts.get(item.exercise.equipment) || 0) + 1
          );
        }
        const availableEquips = Array.from(equipCounts.entries()).sort(
          (a, b) => b[1] - a[1]
        );
        const visibleVariants =
          varyEquipFilter === "all"
            ? allVariants
            : allVariants.filter(
                (v) => v.exercise.equipment === varyEquipFilter
              );

        return (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
          onClick={() => setVaryExerciseTarget(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
                  <Shuffle className="h-4 w-4 text-amber-400" />
                  <span>Variar ejercicio (mismo músculo, otro estilo)</span>
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Reemplazar{" "}
                  <strong className="text-zinc-200">
                    {varyExerciseTarget.exercise_name}
                  </strong>{" "}
                  manteniendo reps y circuito
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVaryExerciseTarget(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Equipment Filter Pills */}
            {availableEquips.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto border-b border-zinc-800/80 bg-zinc-950/90 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setVaryEquipFilter("all")}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    varyEquipFilter === "all"
                      ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                  }`}
                >
                  Todos ({allVariants.length})
                </button>
                {availableEquips.map(([eq, count]) => (
                  <button
                    key={eq}
                    type="button"
                    onClick={() => setVaryEquipFilter(eq)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                      varyEquipFilter === eq
                        ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                        : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white"
                    }`}
                  >
                    {EQUIPMENT_LABELS[eq]} ({count})
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {visibleVariants.map((v) => (
                <button
                  key={v.exercise.id}
                  type="button"
                  onClick={async () => {
                    await handleUpdateBlockExercise(varyExerciseTarget.id, {
                      exercise_id: v.exercise.id,
                      exercise_name: v.exercise.name,
                      muscle_group: v.exercise.muscle_group,
                    });
                    setVaryExerciseTarget(null);
                    flashToast(`Cambiado a "${v.exercise.name}".`);
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                    v.tier === "exact_other_equip"
                      ? "border-amber-400/40 bg-amber-400/5 hover:border-amber-400"
                      : "border-zinc-800 bg-zinc-900/70 hover:border-emerald-500/60"
                  }`}
                >
                  <ExerciseMediaPreview
                    name={v.exercise.name}
                    imageStartUrl={v.exercise.image_start_url}
                    imageEndUrl={v.exercise.image_end_url}
                    gifUrl={v.exercise.gif_url}
                    model3dId={v.exercise.model_3d_id}
                    model3dMuscles={v.exercise.model_3d_muscles}
                    initialSex={
                      selectedStudentObj?.sex === "femenino" ? "female" : "male"
                    }
                    compact
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {v.exercise.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`rounded-md px-2 py-0.5 font-bold ${
                          v.tier === "exact_other_equip"
                            ? "bg-amber-400/20 text-amber-300 border border-amber-400/40"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {v.tier === "exact_other_equip" ? "★ " : ""}
                        {v.badgeLabel}
                      </span>
                      <span className="rounded-md bg-zinc-950 border border-zinc-800 px-2 py-0.5 text-zinc-400">
                        {EQUIPMENT_LABELS[v.exercise.equipment]}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Full-Day Smart Variation Modal */}
      {varyDayModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4 backdrop-blur-sm"
          onClick={() => setVaryDayModal(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-amber-400/40 bg-zinc-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <span>Variar Día manteniendo la misma base</span>
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Mismos músculos y circuitos de{" "}
                  <strong className="text-white">
                    {varyDayModal.routine.title}
                  </strong>
                  , rotando el equipo (barra ↔ mancuernas ↔ máquina ↔ polea).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVaryDayModal(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {varyDayModal.routine.routine_blocks.map((block) => (
                <div
                  key={block.id}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2"
                >
                  <p className="text-xs font-bold text-amber-300">
                    {block.name} ({block.rounds} vueltas)
                  </p>
                  {block.block_exercises.map((ex) => {
                    const prop = varyDayModal.proposals[ex.id];
                    return (
                      <div
                        key={ex.id}
                        className="flex items-center gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2.5 text-xs"
                      >
                        {prop && (
                          <ExerciseMediaPreview
                            name={prop.name}
                            imageStartUrl={prop.image_start_url}
                            imageEndUrl={prop.image_end_url}
                            gifUrl={prop.gif_url}
                            model3dId={prop.model_3d_id}
                            model3dMuscles={prop.model_3d_muscles}
                            initialSex={
                              selectedStudentObj?.sex === "femenino"
                                ? "female"
                                : "male"
                            }
                            compact
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="truncate text-zinc-500 line-through">
                            {ex.exercise_name}
                          </p>
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate font-bold text-white">
                              → {prop ? prop.name : ex.exercise_name}
                            </p>
                            {prop && (
                              <span className="shrink-0 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                {EQUIPMENT_LABELS[prop.equipment]}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 border-t border-zinc-800 p-4">
              <button
                type="button"
                disabled={applyingDayVariation}
                onClick={() => handleApplyDayVariation("create_copy")}
                className="flex-1 rounded-xl bg-amber-400 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
              >
                {applyingDayVariation
                  ? "Creando..."
                  : "Crear como Día Variante B (conservar original)"}
              </button>
              <button
                type="button"
                disabled={applyingDayVariation}
                onClick={() => handleApplyDayVariation("replace")}
                className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
              >
                {applyingDayVariation
                  ? "Aplicando..."
                  : "Reemplazar en este mismo Día"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Picker Modal (adding to a block) */}
      <ExercisePickerModal
        open={Boolean(pickerBlockId)}
        catalog={catalog}
        allowCreate
        trainerId={profile.id}
        initialSex={selectedStudentObj?.sex === "femenino" ? "female" : "male"}
        showVisualMusclePicker={uiFeatures.visual_muscle_picker}
        onClose={() => setPickerBlockId(null)}
        onCreated={(ex) => setCatalog((prev) => [ex, ...prev])}
        onSelect={(ex) => {
          if (pickerBlockId) handleAddExerciseToBlock(pickerBlockId, ex);
        }}
      />

      {/* Exercise Picker Modal (adding to optional Abs finisher — pre-filtered to Core/Abdomen) */}
      <ExercisePickerModal
        open={Boolean(absPickerRoutineId)}
        catalog={catalog}
        allowCreate
        trainerId={profile.id}
        initialMuscle="core"
        initialSex={selectedStudentObj?.sex === "femenino" ? "female" : "male"}
        showVisualMusclePicker={uiFeatures.visual_muscle_picker}
        selectLabel="Agregar a abdominales"
        onClose={() => setAbsPickerRoutineId(null)}
        onCreated={(ex) => setCatalog((prev) => [ex, ...prev])}
        onSelect={(ex) => {
          if (absPickerRoutineId) handleAddAbsExercise(absPickerRoutineId, ex);
        }}
      />

      {/* Browse / Create Catalog Modal */}
      <ExercisePickerModal
        open={browseCatalogOpen}
        catalog={catalog}
        allowCreate
        trainerId={profile.id}
        initialSex={selectedStudentObj?.sex === "femenino" ? "female" : "male"}
        showVisualMusclePicker={uiFeatures.visual_muscle_picker}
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
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4"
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
              model3dId={previewExercise.model_3d_id}
              model3dMuscles={previewExercise.model_3d_muscles}
              model3dMistakes={previewExercise.model_3d_mistakes}
              initialSex={
                selectedStudentObj?.sex === "femenino" ? "female" : "male"
              }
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
