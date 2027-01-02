"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudOff,
  CloudUpload,
  Disc3,
  Dumbbell,
  Flag,
  Flame,
  FlaskConical,
  HeartPulse,
  History,
  Loader2,
  MessageSquare,
  Minus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Timer,
  Trophy,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useProfile } from "@/lib/useProfile";
import {
  CARDIO_INTENSITY_META,
  CARDIO_MODALITY_LABELS,
  clampTargetReps,
  EQUIPMENT_LABELS,
  MUSCLE_GROUP_LABELS,
  ROUTINE_LIMITS,
  SESSION_TYPE_META,
} from "@/lib/labels";
import { getSmartExerciseVariants } from "@/lib/exerciseVariants";
import {
  enqueueOfflineLog,
  flushOfflineQueue,
  readOfflineQueue,
  removeOfflineLog,
} from "@/lib/offlineQueue";
import {
  getExerciseHistorySessions,
  getProgressiveOverloadSuggestion,
} from "@/lib/progression";
import {
  displayToKg,
  estimate1RMKg,
  formatWeight,
  getWeightStep,
  kgToDisplay,
} from "@/lib/units";
import { getPaymentStatus } from "@/lib/paymentStatus";
import {
  computeACWR,
  computeMuscleRecovery,
  computeReadinessScore,
} from "@/lib/analyticsPro";
import { computeWeeklySummary } from "@/lib/weeklySummary";
import { computeAnnualHeatmap } from "@/lib/progressProStats";
import { AppShell } from "@/components/AppShell";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import { PlateCalculatorModal } from "@/components/PlateCalculatorModal";
import { WarmupCalculatorModal } from "@/components/WarmupCalculatorModal";
import { StudentAnalyticsPanel } from "@/components/trainer/StudentAnalyticsPanel";
import { AppleHealthPanel } from "@/components/student/AppleHealthPanel";
import { AndresLabPanel } from "@/components/student/AndresLabPanel";
import { StudentOnboardingModal } from "@/components/student/StudentOnboardingModal";
import { SoloRoutineBuilder } from "@/components/student/SoloRoutineBuilder";
import { isAndresLabProfile } from "@/lib/andresLabAccess";
import { WeeklyProgressCircles } from "@/components/WeeklyProgressCircles";
import { ProgresoProOverview } from "@/components/progress/ProgresoProOverview";
import { MiniDayBodyMap } from "@/components/MiniBodySilhouette";
import {
  DEFAULT_UI_FEATURES,
  type BlockExercise,
  type CardioModality,
  type EquipmentType,
  type ExerciseCatalogItem,
  type HealthMetric,
  type MuscleGroup,
  type Routine,
  type RoutineBlock,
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

interface LatestWeightRow {
  block_exercise_id: string;
  last_weight_kg: number;
  last_reps_completed: number;
  last_performed_at: string;
}

interface SessionPR {
  exerciseName: string;
  weightKg: number;
  reps: number;
  est1RMKg: number;
}

const FINALIZED_STORAGE_KEY = "hypro_finalized_routines_v1";

interface FinalizedRoutineRecord {
  dateKey: string;
  weekStartMs: number;
  finalizedAtMs: number;
}

function readFinalizedRoutinesForCurrentWeek(): Record<
  string,
  FinalizedRoutineRecord
> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(FINALIZED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FinalizedRoutineRecord>;
    const currentWeekStart = getCurrentWeekStartMs(new Date());
    const valid: Record<string, FinalizedRoutineRecord> = {};
    for (const [id, rec] of Object.entries(parsed || {})) {
      if (rec && rec.weekStartMs === currentWeekStart && rec.dateKey) {
        valid[id] = rec;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function writeFinalizedRoutines(
  map: Record<string, FinalizedRoutineRecord>
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FINALIZED_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function setKey(blockId: string, round: number, blockExerciseId: string) {
  return `${blockId}:${round}:${blockExerciseId}`;
}

function toLocalDateKey(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getCurrentWeekStartMs(referenceDate: Date = new Date()): number {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const jsDay = today.getDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMonday);
  return monday.getTime();
}

const WEEKDAY_SHORT_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;

function formatRelativeWeekDayLabel(dateKey: string): string {
  if (!dateKey) return "";
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  if (dateKey === todayKey) return "Hoy";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dateKey === toLocalDateKey(yesterday)) {
    return `Ayer (${WEEKDAY_SHORT_ES[yesterday.getDay()]})`;
  }
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return WEEKDAY_SHORT_ES[dt.getDay()] || dateKey;
}

function isCardioLogEntry(log: WorkoutLog): boolean {
  const name = (log.exercise_name || "").toLowerCase();
  const notes = (log.notes || "").toLowerCase();
  return name.startsWith("cardio") || notes.startsWith("cardio");
}

function isAbsFinisherLogEntry(log: WorkoutLog): boolean {
  const name = (log.exercise_name || "").toLowerCase();
  const notes = (log.notes || "").toLowerCase();
  return (
    notes.includes("abdominales final") ||
    name.startsWith("abdominales")
  );
}

function buildCompletionFromLogs(
  routine: RoutineWithBlocks,
  dayLogs: WorkoutLog[]
) {
  const completedSets: Record<string, boolean> = {};
  const completedSetMeta: Record<
    string,
    { logId: string; offlineLocalId?: string }
  > = {};

  for (const l of dayLogs) {
    if (l.block_id && l.block_exercise_id && l.round_number) {
      const k = setKey(l.block_id, l.round_number, l.block_exercise_id);
      if (!completedSets[k]) {
        completedSets[k] = true;
        completedSetMeta[k] = { logId: l.id };
      }
    }
  }

  const allBlocksDone =
    routine.routine_blocks.length > 0 &&
    routine.routine_blocks.every((blk) => {
      if (blk.block_exercises.length === 0) return true;
      for (let r = 1; r <= blk.rounds; r++) {
        const done = blk.block_exercises.every((ex) =>
          Boolean(completedSets[setKey(blk.id, r, ex.id)])
        );
        if (!done) return false;
      }
      return true;
    });

  return { completedSets, completedSetMeta, allBlocksDone };
}

function computeHydratedRoutineState(
  routine: RoutineWithBlocks,
  allLogs: WorkoutLog[],
  resetAfterMs: number,
  referenceDate: Date = new Date()
) {
  const now = referenceDate;
  const todayKey = toLocalDateKey(now);
  const weekStartMs = getCurrentWeekStartMs(now);
  const cutoffMs = Math.max(weekStartMs, resetAfterMs);

  const weekRoutineLogs = allLogs.filter((l) => {
    if (!l.completed) return false;
    if (l.routine_id !== routine.id) return false;
    const ts = new Date(l.performed_at).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) return false;
    return true;
  });

  // Group this week's logs for this routine by local calendar day
  const byDay = new Map<string, WorkoutLog[]>();
  for (const l of weekRoutineLogs) {
    const dk = toLocalDateKey(l.performed_at);
    if (!dk) continue;
    const arr = byDay.get(dk);
    if (arr) arr.push(l);
    else byDay.set(dk, [l]);
  }

  // Priority:
  // 1) If there are logs TODAY -> hydrate today's session (in-progress or completed)
  // 2) Else check earlier days THIS WEEK (newest first) -> if a prior day completed ALL circuits,
  //    hydrate it so the routine stays visibly "Completado" all week (not empty ready to mark)!
  let activeDayKey: string | null = null;
  let activeDayLogs: WorkoutLog[] = [];
  let completedOnPriorDay = false;

  const todayLogs = byDay.get(todayKey);
  if (todayLogs && todayLogs.length > 0) {
    activeDayKey = todayKey;
    activeDayLogs = todayLogs;
  } else {
    const priorDays = Array.from(byDay.keys())
      .filter((dk) => dk !== todayKey)
      .sort()
      .reverse();
    for (const dk of priorDays) {
      const candidateLogs = byDay.get(dk) || [];
      const { allBlocksDone } = buildCompletionFromLogs(routine, candidateLogs);
      if (allBlocksDone) {
        activeDayKey = dk;
        activeDayLogs = candidateLogs;
        completedOnPriorDay = true;
        break;
      }
    }
  }

  const { completedSets, completedSetMeta, allBlocksDone } =
    buildCompletionFromLogs(routine, activeDayLogs);

  const completedAbsMap: Record<string, boolean> = {};
  if (routine.finisher_abs && routine.finisher_abs.exercises.length > 0) {
    for (const absEx of routine.finisher_abs.exercises) {
      const matched = activeDayLogs.some(
        (l) =>
          (absEx.exercise_id && l.exercise_id === absEx.exercise_id) ||
          l.exercise_name.toLowerCase() === absEx.exercise_name.toLowerCase()
      );
      if (matched) completedAbsMap[absEx.id] = true;
    }
  }

  const freeAbsDone = activeDayLogs.some(isAbsFinisherLogEntry);
  const cardioDone = activeDayLogs.some(isCardioLogEntry);

  // Determine initial activeBlockIdx & currentRound:
  // - Jump to first incomplete block/round if workout is in progress
  // - If ALL blocks & rounds are complete, stay on last block & last round (so V1/V2/V3 stay green!)
  let activeBlockIdx = 0;
  let currentRound = 1;
  if (routine.routine_blocks.length > 0) {
    let foundPending = false;
    for (let bIdx = 0; bIdx < routine.routine_blocks.length; bIdx++) {
      const blk = routine.routine_blocks[bIdx];
      if (blk.block_exercises.length === 0) continue;
      for (let r = 1; r <= blk.rounds; r++) {
        const done = blk.block_exercises.every((ex) =>
          Boolean(completedSets[setKey(blk.id, r, ex.id)])
        );
        if (!done) {
          activeBlockIdx = bIdx;
          currentRound = r;
          foundPending = true;
          break;
        }
      }
      if (foundPending) break;
    }
    if (!foundPending) {
      const lastIdx = routine.routine_blocks.length - 1;
      activeBlockIdx = lastIdx;
      currentRound = Math.max(1, routine.routine_blocks[lastIdx].rounds);
    }
  }

  const chronologicalSessionLogs = [...activeDayLogs].sort(
    (a, b) =>
      new Date(a.performed_at).getTime() - new Date(b.performed_at).getTime()
  );

  return {
    completedSets,
    completedSetMeta,
    completedAbsMap,
    freeAbsDone,
    cardioDone,
    activeBlockIdx,
    currentRound,
    sessionLogs: chronologicalSessionLogs,
    allBlocksDone,
    completedOnPriorDay,
    completedDateKey: allBlocksDone ? activeDayKey : null,
    completedDayLabel:
      allBlocksDone && activeDayKey
        ? formatRelativeWeekDayLabel(activeDayKey)
        : null,
  };
}

export default function StudentGymPage() {
  const {
    profile,
    loading: authLoading,
    refresh: refreshProfile,
    updateWeightUnit,
    updateWeeklyPreferences,
    updatePersonalGoal,
    updateUiFeatures,
    signOut,
  } = useProfile();

  const [activeTab, setActiveTab] = useState<
    "gym" | "builder" | "progress" | "health" | "lab"
  >("gym");
  const [editOnboardingOpen, setEditOnboardingOpen] = useState(false);
  const [routines, setRoutines] = useState<RoutineWithBlocks[]>([]);
  const [catalog, setCatalog] = useState<ExerciseCatalogItem[]>([]);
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
  const [sessionStartedAt, setSessionStartedAt] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Persistent round & set completion across blocks (hydrated from today's logs so V1/V2/V3 never vanish!)
  const [completedSets, setCompletedSets] = useState<Record<string, boolean>>(
    {}
  );
  const completedSetsRef = useRef<Record<string, boolean>>({});
  const [completedSetMeta, setCompletedSetMeta] = useState<
    Record<string, { logId: string; offlineLocalId?: string }>
  >({});
  const completedSetMetaRef = useRef<
    Record<string, { logId: string; offlineLocalId?: string }>
  >({});
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetAfterByRoutineRef = useRef<Record<string, number>>({});
  const [resetVersion, setResetVersion] = useState(0);
  const [finalizedRoutines, setFinalizedRoutines] = useState<
    Record<string, FinalizedRoutineRecord>
  >({});
  const finalizedRoutinesRef = useRef<Record<string, FinalizedRoutineRecord>>(
    {}
  );
  const profileWeightUnitRef = useRef<WeightUnit>("kg");
  const selectedRoutineIdRef = useRef<string>("");
  const [sessionLogs, setSessionLogs] = useState<WorkoutLog[]>([]);
  const [sessionPRs, setSessionPRs] = useState<SessionPR[]>([]);
  const [prKeys, setPrKeys] = useState<Record<string, boolean>>({});
  const [showSummary, setShowSummary] = useState(false);

  // Live exercise inputs (stored internally in kg for seamless kg <-> lb switching)
  const [weightsKg, setWeightsKg] = useState<Record<string, number>>({});
  const [exerciseUnits, setExerciseUnits] = useState<Record<string, WeightUnit>>(
    {}
  );
  const [reps, setReps] = useState<Record<string, number>>({});
  const [rpeByEx, setRpeByEx] = useState<Record<string, number | null>>({});
  const [noteByEx, setNoteByEx] = useState<Record<string, string>>({});
  const [openExtrasExId, setOpenExtrasExId] = useState<string | null>(null);
  // Inline 3D drawers open by default; user can collapse any exercise individually
  const [collapsed3dMap, setCollapsed3dMap] = useState<Record<string, boolean>>(
    {}
  );
  function toggleInline3d(key: string) {
    setCollapsed3dMap((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Temporary exercise swaps ("Máquina ocupada") -> maps block_exercise.id -> swapped catalog item
  const [swappedExercises, setSwappedExercises] = useState<
    Record<string, ExerciseCatalogItem>
  >({});
  const [swapTargetEx, setSwapTargetEx] = useState<BlockExercise | null>(null);
  const [swapEquipFilter, setSwapEquipFilter] = useState<EquipmentType | "all">(
    "all"
  );

  // Plate calculator, Warm-up calculator & Inline Exercise History modals
  const [plateCalcTarget, setPlateCalcTarget] = useState<{
    weight: number;
    unit: WeightUnit;
  } | null>(null);
  const [warmupTarget, setWarmupTarget] = useState<{
    name: string;
    weightDisplay: number;
    unit: WeightUnit;
  } | null>(null);
  const [historyExerciseName, setHistoryExerciseName] = useState<string | null>(
    null
  );

  // Offline queue state
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineCount, setOfflineCount] = useState<number>(0);
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);

  const [savingExerciseId, setSavingExerciseId] = useState<string | null>(null);
  const [markingWholeRound, setMarkingWholeRound] = useState(false);
  const [markingWholeCircuit, setMarkingWholeCircuit] = useState(false);
  const [undoingCircuitBatch, setUndoingCircuitBatch] = useState(false);
  const [circuitUndoBatch, setCircuitUndoBatch] = useState<{
    message: string;
    prevBlockIdx: number;
    prevRound: number;
    addedKeys: string[];
    addedMeta: Record<string, { logId: string; offlineLocalId?: string }>;
  } | null>(null);
  const circuitUndoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const [roundToast, setRoundToast] = useState<string | null>(null);

  // Silent rest timer (NO sound per user preference)
  const [restSecondsLeft, setRestSecondsLeft] = useState<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Exercise photo/GIF modal
  const [previewExercise, setPreviewExercise] =
    useState<ExerciseCatalogItem | null>(null);
  const [crownNow, setCrownNow] = useState<Date | null>(null);

  useEffect(() => {
    setCrownNow(new Date());
  }, []);

  // Optional end-of-day finishers (Abs + Cardio) state
  const [completedAbsMap, setCompletedAbsMap] = useState<
    Record<string, boolean>
  >({});
  const [freeAbsDone, setFreeAbsDone] = useState(false);
  const [savingAbsId, setSavingAbsId] = useState<string | null>(null);
  const [cardioDone, setCardioDone] = useState(false);
  const [cardioMinutesInput, setCardioMinutesInput] = useState(20);
  const [freeCardioModality, setFreeCardioModality] =
    useState<CardioModality>("caminadora");
  const [savingCardio, setSavingCardio] = useState(false);

  useEffect(() => {
    setSessionId(crypto.randomUUID());
    setSessionStartedAt(Date.now());
    setIsOnline(navigator.onLine);
    setOfflineCount(readOfflineQueue().length);
    const savedFinalized = readFinalizedRoutinesForCurrentWeek();
    finalizedRoutinesRef.current = savedFinalized;
    setFinalizedRoutines(savedFinalized);

    const handleOnline = async () => {
      setIsOnline(true);
      const pending = readOfflineQueue();
      if (pending.length > 0) {
        setSyncingOffline(true);
        const { syncedLogs, remaining } = await flushOfflineQueue();
        if (syncedLogs.length > 0) {
          setLogs((prev) => [...syncedLogs, ...prev]);
        }
        setOfflineCount(remaining.length);
        setSyncingOffline(false);
      }
    };

    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    if (navigator.onLine && readOfflineQueue().length > 0) {
      handleOnline();
    }
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Session duration clock
  useEffect(() => {
    if (!sessionStartedAt || showSummary) return;
    const id = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - sessionStartedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [sessionStartedAt, showSummary]);

  const profileId = profile?.id ?? null;
  profileWeightUnitRef.current = profile?.weight_unit || "kg";
  selectedRoutineIdRef.current = selectedRoutineId;

  const applyHydratedProgress = useCallback(
    (routine: RoutineWithBlocks | null, allLogs: WorkoutLog[]) => {
      if (!routine) return;
      const resetAfter = resetAfterByRoutineRef.current[routine.id] ?? 0;
      const hydrated = computeHydratedRoutineState(
        routine,
        allLogs,
        resetAfter
      );
      completedSetsRef.current = hydrated.completedSets;
      completedSetMetaRef.current = hydrated.completedSetMeta;
      setCompletedSets(hydrated.completedSets);
      setCompletedSetMeta(hydrated.completedSetMeta);
      setCompletedAbsMap(hydrated.completedAbsMap);
      setFreeAbsDone(hydrated.freeAbsDone);
      setCardioDone(hydrated.cardioDone);
      setCardioMinutesInput(routine.finisher_cardio?.duration_minutes ?? 20);
      setActiveBlockIdx(hydrated.activeBlockIdx);
      setCurrentRound(hydrated.currentRound);
      setSessionLogs(hydrated.sessionLogs);
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoadingData(true);
    try {
      const supabase = createClient();
      const [
        { data: routinesData },
        { data: latestData },
        { data: logsData },
        { data: healthData },
        { data: catalogData },
      ] = await Promise.all([
        supabase
          .from("routines")
          .select(
            `*, routine_blocks(*, block_exercises(*, exercise:exercise_catalog(*)))`
          )
          .eq("student_id", profileId)
          .eq("is_active", true)
          .eq("is_template", false)
          .order("day_number", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("latest_exercise_weights")
          .select("*")
          .eq("student_id", profileId),
        supabase
          .from("workout_logs")
          .select("*")
          .eq("student_id", profileId)
          .order("performed_at", { ascending: false })
          .limit(500),
        supabase
          .from("health_metrics")
          .select("*")
          .eq("student_id", profileId)
          .order("measured_at", { ascending: false })
          .limit(366),
        supabase
          .from("exercise_catalog")
          .select("*")
          .eq("is_archived", false)
          .order("name", { ascending: true }),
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

      const loadedLogs = (logsData as WorkoutLog[]) || [];
      setRoutines(normalized);
      setCatalog((catalogData as ExerciseCatalogItem[]) || []);
      setLatestWeights(latestMap);
      setLogs(loadedLogs);
      setHealthMetrics((healthData as HealthMetric[]) || []);

      const initialWeights: Record<string, number> = {};
      const initialUnits: Record<string, WeightUnit> = {};
      const initialReps: Record<string, number> = {};
      const latestByExIdOrName = new Map<string, number>();
      for (const l of loadedLogs.filter((x) => x.completed)) {
        if (l.exercise_id && !latestByExIdOrName.has(`id:${l.exercise_id}`)) {
          latestByExIdOrName.set(`id:${l.exercise_id}`, Number(l.weight_kg) || 0);
        }
        const nk = `name:${l.exercise_name.toLowerCase()}`;
        if (!latestByExIdOrName.has(nk)) {
          latestByExIdOrName.set(nk, Number(l.weight_kg) || 0);
        }
      }

      const fallbackUnit = profileWeightUnitRef.current;
      for (const r of normalized) {
        for (const b of r.routine_blocks) {
          for (const ex of b.block_exercises) {
            const byRealExercise =
              (ex.exercise_id
                ? latestByExIdOrName.get(`id:${ex.exercise_id}`)
                : undefined) ??
              latestByExIdOrName.get(`name:${ex.exercise_name.toLowerCase()}`);
            const last = latestMap[ex.id];
            initialWeights[ex.id] =
              byRealExercise ??
              last?.last_weight_kg ??
              ex.suggested_weight_kg ??
              0;
            initialUnits[ex.id] =
              ex.weight_unit === "lb" || ex.weight_unit === "kg"
                ? ex.weight_unit
                : fallbackUnit;
            initialReps[ex.id] = clampTargetReps(ex.target_reps);
          }
        }
      }

      setWeightsKg((prev) => ({ ...initialWeights, ...prev }));
      setExerciseUnits((prev) => ({ ...initialUnits, ...prev }));
      setReps((prev) => ({ ...initialReps, ...prev }));

      const alreadySelected = normalized.find(
        (r) => r.id === selectedRoutineIdRef.current
      );
      const savedFin = readFinalizedRoutinesForCurrentWeek();
      const firstPendingThisWeek = normalized.find((r) => {
        const resetAfter = resetAfterByRoutineRef.current[r.id] ?? 0;
        const st = computeHydratedRoutineState(r, loadedLogs, resetAfter);
        const isFin = Boolean(
          savedFin[r.id] && savedFin[r.id].finalizedAtMs >= resetAfter
        );
        return !st.allBlocksDone && !isFin;
      });
      const targetRoutine =
        alreadySelected || firstPendingThisWeek || normalized[0] || null;
      if (targetRoutine) {
        setSelectedRoutineId(targetRoutine.id);
        applyHydratedProgress(targetRoutine, loadedLogs);
      }
    } finally {
      setLoadingData(false);
    }
  }, [profileId, applyHydratedProgress]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Silent countdown rest timer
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
    () =>
      routines.find((r) => r.id === selectedRoutineId) || routines[0] || null,
    [routines, selectedRoutineId]
  );

  const activeBlock =
    activeRoutine?.routine_blocks[activeBlockIdx] ||
    activeRoutine?.routine_blocks[0] ||
    null;

  useEffect(() => {
    setCardioMinutesInput(
      activeRoutine?.finisher_cardio?.duration_minutes ?? 20
    );
  }, [activeRoutine?.id, activeRoutine?.finisher_cardio?.duration_minutes]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    };
  }, []);

  // Latest real weight per exercise (by exercise_id & exercise_name) so varying an exercise
  // automatically loads THAT exercise's own last lifted weight!
  const latestByExerciseKey = useMemo(() => {
    const map = new Map<
      string,
      { weightKg: number; reps: number; performedAt: string }
    >();
    const sorted = [...logs]
      .filter((l) => l.completed)
      .sort(
        (a, b) =>
          new Date(b.performed_at).getTime() - new Date(a.performed_at).getTime()
      );
    for (const l of sorted) {
      const entry = {
        weightKg: Number(l.weight_kg) || 0,
        reps: l.reps_completed,
        performedAt: l.performed_at,
      };
      if (l.exercise_id && !map.has(`id:${l.exercise_id}`)) {
        map.set(`id:${l.exercise_id}`, entry);
      }
      const nameKey = `name:${l.exercise_name.toLowerCase()}`;
      if (!map.has(nameKey)) {
        map.set(nameKey, entry);
      }
    }
    return map;
  }, [logs]);

  function getLastKnownWeightKg(
    exerciseId: string | null | undefined,
    exerciseName: string,
    blockExerciseId?: string
  ): number | null {
    if (exerciseId) {
      const byId = latestByExerciseKey.get(`id:${exerciseId}`);
      if (byId) return byId.weightKg;
    }
    const byName = latestByExerciseKey.get(`name:${exerciseName.toLowerCase()}`);
    if (byName) return byName.weightKg;
    if (blockExerciseId && latestWeights[blockExerciseId]) {
      return latestWeights[blockExerciseId].last_weight_kg;
    }
    return null;
  }

  // Historical bests by exercise name for PR detection
  const historicalBests = useMemo(() => {
    const map = new Map<string, { maxWeightKg: number; max1RMKg: number }>();
    for (const l of logs) {
      if (!l.completed) continue;
      const w = Number(l.weight_kg) || 0;
      const est = estimate1RMKg(w, Number(l.reps_completed) || 0);
      const prev = map.get(l.exercise_name);
      if (!prev) {
        map.set(l.exercise_name, { maxWeightKg: w, max1RMKg: est });
      } else {
        map.set(l.exercise_name, {
          maxWeightKg: Math.max(prev.maxWeightKg, w),
          max1RMKg: Math.max(prev.max1RMKg, est),
        });
      }
    }
    return map;
  }, [logs]);

  const unit = profile?.weight_unit || "kg";
  const weightStep = getWeightStep(unit);
  const isLimitedTo10Days =
    profile?.role !== "entrenador" &&
    profile?.history_access === "last_10_days";

  const visibleLogsForHistory = useMemo(() => {
    if (!isLimitedTo10Days) return logs;
    const cutoff = Date.now() - 10 * 24 * 60 * 60 * 1000;
    return logs.filter((l) => new Date(l.performed_at).getTime() >= cutoff);
  }, [logs, isLimitedTo10Days]);

  const visibleHealthForHistory = useMemo(() => {
    if (!isLimitedTo10Days) return healthMetrics;
    const cutoff = Date.now() - 10 * 24 * 60 * 60 * 1000;
    return healthMetrics.filter(
      (h) => new Date(h.measured_at).getTime() >= cutoff
    );
  }, [healthMetrics, isLimitedTo10Days]);

  function isRoundCompleted(block: BlockWithExercises, roundNum: number) {
    if (block.block_exercises.length === 0) return false;
    return block.block_exercises.every((ex) =>
      Boolean(completedSets[setKey(block.id, roundNum, ex.id)])
    );
  }

  function countCompletedRounds(block: BlockWithExercises) {
    let count = 0;
    for (let r = 1; r <= block.rounds; r++) {
      if (isRoundCompleted(block, r)) count += 1;
    }
    return count;
  }

  function adjustDisplayWeight(
    exerciseId: string,
    deltaDisplay: number,
    targetUnit: WeightUnit
  ) {
    setWeightsKg((prev) => {
      const currentDisplay = kgToDisplay(prev[exerciseId] || 0, targetUnit);
      const nextDisplay = Math.max(0, currentDisplay + deltaDisplay);
      return {
        ...prev,
        [exerciseId]: displayToKg(nextDisplay, targetUnit),
      };
    });
  }

  function setDisplayWeight(
    exerciseId: string,
    displayVal: number,
    targetUnit: WeightUnit
  ) {
    const safe = Math.max(0, Number(displayVal) || 0);
    setWeightsKg((prev) => ({
      ...prev,
      [exerciseId]: displayToKg(safe, targetUnit),
    }));
  }

  async function toggleExerciseUnit(exId: string, currentUnit: WeightUnit) {
    const nextUnit: WeightUnit = currentUnit === "kg" ? "lb" : "kg";
    setExerciseUnits((prev) => ({ ...prev, [exId]: nextUnit }));
    try {
      const supabase = createClient();
      await supabase.rpc("set_block_exercise_unit", {
        p_block_exercise_id: exId,
        p_unit: nextUnit,
      });
    } catch {
      // Keep local choice even when offline
    }
  }

  async function saveExerciseSet(
    ex: BlockExercise,
    block: BlockWithExercises,
    roundNum: number,
    sessionIdOverride?: string
  ) {
    if (!profile || !activeRoutine) return null;
    const key = setKey(block.id, roundNum, ex.id);
    if (completedSetsRef.current[key]) return null;

    const swapped = swappedExercises[ex.id];
    const effectiveName = swapped ? swapped.name : ex.exercise_name;
    const effectiveExerciseId = swapped ? swapped.id : ex.exercise_id;

    const wKg = Number(weightsKg[ex.id] ?? 0);
    const repsCompleted = clampTargetReps(
      Number(reps[ex.id] ?? ex.target_reps)
    );
    const rpeVal = rpeByEx[ex.id] ?? null;
    const noteVal = noteByEx[ex.id]?.trim() || null;

    const activeSessionId = sessionIdOverride || sessionId || crypto.randomUUID();
    if (!sessionId) setSessionId(activeSessionId);

    // Check PR against historical best before updating logs
    const prevBest = historicalBests.get(effectiveName);
    const est1RM = estimate1RMKg(wKg, repsCompleted);
    const isPR =
      wKg > 0 &&
      Boolean(prevBest) &&
      (wKg > prevBest!.maxWeightKg || est1RM > prevBest!.max1RMKg + 0.5);

    const logPayload = {
      student_id: profile.id,
      routine_id: activeRoutine.id,
      block_id: block.id,
      block_exercise_id: ex.id,
      exercise_id: effectiveExerciseId,
      exercise_name: effectiveName,
      session_type: activeRoutine.session_type,
      workout_session_id: activeSessionId,
      round_number: roundNum,
      weight_kg: wKg,
      reps_completed: repsCompleted,
      rpe: rpeVal,
      notes: noteVal,
      completed: true,
    };

    let savedRow: WorkoutLog | null = null;
    let offlineLocalId: string | undefined;
    const nowIso = new Date().toISOString();

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      offlineLocalId = crypto.randomUUID();
      const queued = enqueueOfflineLog({
        ...logPayload,
        localId: offlineLocalId,
        performed_at: nowIso,
      });
      setOfflineCount(queued.length);
      savedRow = { ...logPayload, id: `offline-${offlineLocalId}`, performed_at: nowIso };
    } else {
      try {
        const supabase = createClient();
        const { data: insertedLog, error } = await supabase
          .from("workout_logs")
          .insert(logPayload)
          .select("*")
          .single();

        if (error) throw error;
        savedRow = insertedLog as WorkoutLog;
      } catch {
        // Fallback to offline queue if network drops mid-request
        offlineLocalId = crypto.randomUUID();
        const queued = enqueueOfflineLog({
          ...logPayload,
          localId: offlineLocalId,
          performed_at: nowIso,
        });
        setOfflineCount(queued.length);
        savedRow = { ...logPayload, id: `offline-${offlineLocalId}`, performed_at: nowIso };
      }
    }

    if (savedRow) {
      setLogs((prev) => [savedRow!, ...prev]);
      setSessionLogs((prev) => [...prev, savedRow!]);
      setLatestWeights((prev) => ({
        ...prev,
        [ex.id]: {
          block_exercise_id: ex.id,
          last_weight_kg: wKg,
          last_reps_completed: repsCompleted,
          last_performed_at: savedRow!.performed_at,
        },
      }));
    }

    if (isPR) {
      setPrKeys((prev) => ({ ...prev, [key]: true }));
      setSessionPRs((prev) => [
        ...prev.filter((p) => p.exerciseName !== effectiveName),
        {
          exerciseName: effectiveName,
          weightKg: wKg,
          reps: repsCompleted,
          est1RMKg: est1RM,
        },
      ]);
    }

    return {
      key,
      isPR,
      logId: savedRow?.id || "",
      offlineLocalId,
    };
  }

  function clearTransitionTimer() {
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }

  function advanceAfterRoundDone(
    block: BlockWithExercises,
    roundNum: number,
    nextCompleted: Record<string, boolean>
  ) {
    if (!activeRoutine) return;
    clearTransitionTimer();

    // Find next incomplete round in current block (check after roundNum first, then wrap around)
    let nextIncompleteRound: number | null = null;
    for (let offset = 1; offset < block.rounds; offset++) {
      const r = ((roundNum - 1 + offset) % block.rounds) + 1;
      const done = block.block_exercises.every((item) =>
        Boolean(nextCompleted[setKey(block.id, r, item.id)])
      );
      if (!done) {
        nextIncompleteRound = r;
        break;
      }
    }

    if (nextIncompleteRound !== null) {
      setRoundToast(
        `¡Vuelta ${roundNum} de ${block.rounds} completada! Pasando a Vuelta ${nextIncompleteRound}...`
      );
      if (block.rest_seconds && block.rest_seconds > 0) {
        setRestSecondsLeft(block.rest_seconds);
      }
      transitionTimerRef.current = setTimeout(() => {
        transitionTimerRef.current = null;
        setCurrentRound(nextIncompleteRound!);
        setRoundToast(null);
      }, 850);
      return;
    }

    // Current block complete -> look for next incomplete block
    const nextBlockIdx = activeRoutine.routine_blocks.findIndex((b, idx) => {
      if (idx === activeBlockIdx) return false;
      if (b.block_exercises.length === 0) return false;
      for (let r = 1; r <= b.rounds; r++) {
        const done = b.block_exercises.every((item) =>
          Boolean(nextCompleted[setKey(b.id, r, item.id)])
        );
        if (!done) return true;
      }
      return false;
    });

    if (nextBlockIdx !== -1) {
      const nextBlock = activeRoutine.routine_blocks[nextBlockIdx];
      let nextBlockFirstPending = 1;
      for (let r = 1; r <= nextBlock.rounds; r++) {
        const done = nextBlock.block_exercises.every((item) =>
          Boolean(nextCompleted[setKey(nextBlock.id, r, item.id)])
        );
        if (!done) {
          nextBlockFirstPending = r;
          break;
        }
      }
      setRoundToast(
        `¡${block.name} terminado (${block.rounds}/${block.rounds})! Avanzando a ${nextBlock.name}...`
      );
      transitionTimerRef.current = setTimeout(() => {
        transitionTimerRef.current = null;
        setActiveBlockIdx(nextBlockIdx);
        setCurrentRound(nextBlockFirstPending);
        setRoundToast(null);
      }, 1100);
    } else {
      // ALL circuits & rounds (V1..Vn) are completed -> keep them ALL visibly completed
      // and wait for optional Cardio and/or Abdominales below!
      const hasPrescribedAbs = Boolean(
        activeRoutine.finisher_abs &&
          activeRoutine.finisher_abs.exercises.length > 0
      );
      const absDoneNow = hasPrescribedAbs
        ? activeRoutine.finisher_abs!.exercises.every(
            (ae) => completedAbsMap[ae.id]
          )
        : freeAbsDone;
      const hasPendingCardio = !cardioDone;
      const hasPendingAbs = !absDoneNow;

      if (hasPendingCardio || hasPendingAbs) {
        const pendingLabel =
          hasPendingCardio && hasPendingAbs
            ? "Cardio y/o Abdominales"
            : hasPendingCardio
              ? "tu Cardio"
              : "tus Abdominales";
        setRoundToast(
          `¡Todos los circuitos completados! Quedan las vueltas en verde esperando solo por ${pendingLabel} abajo (o toca Finalizar).`
        );
        transitionTimerRef.current = setTimeout(() => {
          transitionTimerRef.current = null;
          document
            .getElementById("cierre-opcional")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 450);
        return;
      }

      setRoundToast(null);
      setShowSummary(true);
    }
  }

  async function handleQuickCheck(ex: BlockExercise) {
    if (!activeBlock) return;
    const key = setKey(activeBlock.id, currentRound, ex.id);
    if (completedSetsRef.current[key]) {
      await handleUndoCheck(ex);
      return;
    }

    setSavingExerciseId(ex.id);
    try {
      const res = await saveExerciseSet(ex, activeBlock, currentRound);
      if (!res) return;

      const nextCompleted = { ...completedSetsRef.current, [res.key]: true };
      completedSetsRef.current = nextCompleted;
      setCompletedSets(nextCompleted);
      if (res.logId) {
        const nextMeta = {
          ...completedSetMetaRef.current,
          [res.key]: { logId: res.logId, offlineLocalId: res.offlineLocalId },
        };
        completedSetMetaRef.current = nextMeta;
        setCompletedSetMeta(nextMeta);
      }

      const allDoneInRound = activeBlock.block_exercises.every((item) =>
        Boolean(nextCompleted[setKey(activeBlock.id, currentRound, item.id)])
      );
      if (allDoneInRound) {
        advanceAfterRoundDone(activeBlock, currentRound, nextCompleted);
      }
    } finally {
      setSavingExerciseId(null);
    }
  }

  async function handleUndoCheck(ex: BlockExercise) {
    if (!activeBlock) return;
    const key = setKey(activeBlock.id, currentRound, ex.id);
    if (!completedSetsRef.current[key]) return;

    clearTransitionTimer();
    setSavingExerciseId(ex.id);
    try {
      const meta = completedSetMetaRef.current[key];
      if (meta?.offlineLocalId) {
        const remaining = removeOfflineLog(meta.offlineLocalId);
        setOfflineCount(remaining.length);
      } else if (meta?.logId && !meta.logId.startsWith("offline-")) {
        const supabase = createClient();
        await supabase.from("workout_logs").delete().eq("id", meta.logId);
      }

      if (meta?.logId) {
        setLogs((prev) => prev.filter((l) => l.id !== meta.logId));
        setSessionLogs((prev) => prev.filter((l) => l.id !== meta.logId));
      }

      const nextCompleted = { ...completedSetsRef.current };
      delete nextCompleted[key];
      completedSetsRef.current = nextCompleted;
      setCompletedSets(nextCompleted);

      const nextMeta = { ...completedSetMetaRef.current };
      delete nextMeta[key];
      completedSetMetaRef.current = nextMeta;
      setCompletedSetMeta(nextMeta);

      setPrKeys((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setRoundToast("Serie desmarcada — puedes corregir peso o repeticiones.");
      setTimeout(() => setRoundToast(null), 1800);
    } finally {
      setSavingExerciseId(null);
    }
  }

  async function handleMarkWholeRoundDone() {
    if (!activeBlock || markingWholeRound || markingWholeCircuit) return;
    clearTransitionTimer();
    setMarkingWholeRound(true);
    try {
      const batchSessionId = sessionId || crypto.randomUUID();
      if (!sessionId) setSessionId(batchSessionId);
      const nextCompleted = { ...completedSetsRef.current };
      const nextMeta = { ...completedSetMetaRef.current };
      for (const ex of activeBlock.block_exercises) {
        const key = setKey(activeBlock.id, currentRound, ex.id);
        if (!nextCompleted[key]) {
          const res = await saveExerciseSet(
            ex,
            activeBlock,
            currentRound,
            batchSessionId
          );
          if (res) {
            nextCompleted[res.key] = true;
            if (res.logId) {
              nextMeta[res.key] = {
                logId: res.logId,
                offlineLocalId: res.offlineLocalId,
              };
            }
          }
        }
      }
      completedSetsRef.current = nextCompleted;
      completedSetMetaRef.current = nextMeta;
      setCompletedSets(nextCompleted);
      setCompletedSetMeta(nextMeta);
      advanceAfterRoundDone(activeBlock, currentRound, nextCompleted);
    } finally {
      setMarkingWholeRound(false);
    }
  }

  function clearCircuitUndoTimer() {
    if (circuitUndoTimerRef.current) {
      clearTimeout(circuitUndoTimerRef.current);
      circuitUndoTimerRef.current = null;
    }
  }

  async function handleMarkWholeCircuitDone() {
    if (
      !activeBlock ||
      !activeRoutine ||
      markingWholeRound ||
      markingWholeCircuit ||
      undoingCircuitBatch
    ) {
      return;
    }
    clearTransitionTimer();
    clearCircuitUndoTimer();
    setMarkingWholeCircuit(true);

    const prevBlockIdx = activeBlockIdx;
    const prevRound = currentRound;
    const targetBlock = activeBlock;

    try {
      const batchSessionId = sessionId || crypto.randomUUID();
      if (!sessionId) setSessionId(batchSessionId);

      const missingTasks: Array<{ ex: BlockExercise; roundNum: number }> = [];
      for (let r = 1; r <= targetBlock.rounds; r++) {
        for (const ex of targetBlock.block_exercises) {
          const key = setKey(targetBlock.id, r, ex.id);
          if (!completedSetsRef.current[key]) {
            missingTasks.push({ ex, roundNum: r });
          }
        }
      }

      if (missingTasks.length === 0) return;

      const results = await Promise.all(
        missingTasks.map((t) =>
          saveExerciseSet(t.ex, targetBlock, t.roundNum, batchSessionId)
        )
      );

      const nextCompleted = { ...completedSetsRef.current };
      const nextMeta = { ...completedSetMetaRef.current };
      const addedKeys: string[] = [];
      const addedMeta: Record<
        string,
        { logId: string; offlineLocalId?: string }
      > = {};

      for (const res of results) {
        if (!res) continue;
        nextCompleted[res.key] = true;
        addedKeys.push(res.key);
        if (res.logId) {
          const entry = {
            logId: res.logId,
            offlineLocalId: res.offlineLocalId,
          };
          nextMeta[res.key] = entry;
          addedMeta[res.key] = entry;
        }
      }

      completedSetsRef.current = nextCompleted;
      completedSetMetaRef.current = nextMeta;
      setCompletedSets(nextCompleted);
      setCompletedSetMeta(nextMeta);

      // Jump straight to the next incomplete circuit (or highlight Cardio/Abs closing)
      const nextBlockIdx = activeRoutine.routine_blocks.findIndex((b, idx) => {
        if (idx === prevBlockIdx) return false;
        if (b.block_exercises.length === 0) return false;
        for (let r = 1; r <= b.rounds; r++) {
          const done = b.block_exercises.every((item) =>
            Boolean(nextCompleted[setKey(b.id, r, item.id)])
          );
          if (!done) return true;
        }
        return false;
      });

      let toastMessage = "";
      if (nextBlockIdx !== -1) {
        const nextBlock = activeRoutine.routine_blocks[nextBlockIdx];
        let nextBlockFirstPending = 1;
        for (let r = 1; r <= nextBlock.rounds; r++) {
          const done = nextBlock.block_exercises.every((item) =>
            Boolean(nextCompleted[setKey(nextBlock.id, r, item.id)])
          );
          if (!done) {
            nextBlockFirstPending = r;
            break;
          }
        }
        setActiveBlockIdx(nextBlockIdx);
        setCurrentRound(nextBlockFirstPending);
        setRoundToast(null);
        toastMessage = `⚡ ${targetBlock.name} (${targetBlock.rounds}/${targetBlock.rounds}) listo → Directo a ${nextBlock.name}`;
      } else {
        setCurrentRound(targetBlock.rounds);
        const hasPrescribedAbs = Boolean(
          activeRoutine.finisher_abs &&
            activeRoutine.finisher_abs.exercises.length > 0
        );
        const absDoneNow = hasPrescribedAbs
          ? activeRoutine.finisher_abs!.exercises.every(
              (ae) => completedAbsMap[ae.id]
            )
          : freeAbsDone;
        const hasPendingCardio = !cardioDone;
        const hasPendingAbs = !absDoneNow;

        if (hasPendingCardio || hasPendingAbs) {
          toastMessage = `⚡ ¡Todos los circuitos completos! Te espera el cierre abajo.`;
          transitionTimerRef.current = setTimeout(() => {
            transitionTimerRef.current = null;
            document
              .getElementById("cierre-opcional")
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 420);
        } else {
          toastMessage = `⚡ ¡Todos los circuitos completados (${targetBlock.rounds}/${targetBlock.rounds})!`;
          setShowSummary(true);
        }
      }

      setCircuitUndoBatch({
        message: toastMessage,
        prevBlockIdx,
        prevRound,
        addedKeys,
        addedMeta,
      });
      circuitUndoTimerRef.current = setTimeout(() => {
        circuitUndoTimerRef.current = null;
        setCircuitUndoBatch(null);
      }, 6000);
    } finally {
      setMarkingWholeCircuit(false);
    }
  }

  async function handleUndoWholeCircuit() {
    if (!circuitUndoBatch || undoingCircuitBatch) return;
    const batch = circuitUndoBatch;
    clearTransitionTimer();
    clearCircuitUndoTimer();
    setUndoingCircuitBatch(true);

    try {
      const onlineIdsToDelete: string[] = [];
      const allDeletedIds = new Set<string>();

      for (const meta of Object.values(batch.addedMeta)) {
        if (meta.offlineLocalId) {
          const remaining = removeOfflineLog(meta.offlineLocalId);
          setOfflineCount(remaining.length);
        } else if (meta.logId && !meta.logId.startsWith("offline-")) {
          onlineIdsToDelete.push(meta.logId);
        }
        if (meta.logId) allDeletedIds.add(meta.logId);
      }

      if (onlineIdsToDelete.length > 0) {
        const supabase = createClient();
        await supabase
          .from("workout_logs")
          .delete()
          .in("id", onlineIdsToDelete);
      }

      if (allDeletedIds.size > 0) {
        setLogs((prev) => prev.filter((l) => !allDeletedIds.has(l.id)));
        setSessionLogs((prev) => prev.filter((l) => !allDeletedIds.has(l.id)));
      }

      const nextCompleted = { ...completedSetsRef.current };
      const nextMeta = { ...completedSetMetaRef.current };
      for (const k of batch.addedKeys) {
        delete nextCompleted[k];
        delete nextMeta[k];
      }
      completedSetsRef.current = nextCompleted;
      completedSetMetaRef.current = nextMeta;
      setCompletedSets(nextCompleted);
      setCompletedSetMeta(nextMeta);

      setPrKeys((prev) => {
        const next = { ...prev };
        for (const k of batch.addedKeys) delete next[k];
        return next;
      });

      setShowSummary(false);
      setActiveBlockIdx(batch.prevBlockIdx);
      setCurrentRound(batch.prevRound);
      setCircuitUndoBatch(null);
      setRoundToast("Circuito revertido — tus vueltas volvieron como estaban.");
      setTimeout(() => setRoundToast(null), 2200);
    } finally {
      setUndoingCircuitBatch(false);
    }
  }

  function handleFinalizeWorkout() {
    if (activeRoutine) {
      const hasAnyProgress =
        sessionLogs.length > 0 ||
        cardioDone ||
        absFinisherCompleted ||
        Object.keys(completedSetsRef.current).length > 0;
      if (hasAnyProgress) {
        const now = new Date();
        const next: Record<string, FinalizedRoutineRecord> = {
          ...finalizedRoutinesRef.current,
          [activeRoutine.id]: {
            dateKey: toLocalDateKey(now),
            weekStartMs: getCurrentWeekStartMs(now),
            finalizedAtMs: now.getTime(),
          },
        };
        finalizedRoutinesRef.current = next;
        setFinalizedRoutines(next);
        writeFinalizedRoutines(next);
      }
    }
    setRoundToast(null);
    clearCircuitUndoTimer();
    setCircuitUndoBatch(null);
    setShowSummary(true);
  }

  function handleResetSession() {
    clearTransitionTimer();
    clearCircuitUndoTimer();
    setCircuitUndoBatch(null);
    if (activeRoutine) {
      resetAfterByRoutineRef.current[activeRoutine.id] = Date.now();
      if (finalizedRoutinesRef.current[activeRoutine.id]) {
        const next = { ...finalizedRoutinesRef.current };
        delete next[activeRoutine.id];
        finalizedRoutinesRef.current = next;
        setFinalizedRoutines(next);
        writeFinalizedRoutines(next);
      }
      setResetVersion((v) => v + 1);
    }
    setSessionId(crypto.randomUUID());
    setSessionStartedAt(Date.now());
    setElapsedSeconds(0);
    setActiveBlockIdx(0);
    setCurrentRound(1);
    completedSetsRef.current = {};
    completedSetMetaRef.current = {};
    setCompletedSets({});
    setCompletedSetMeta({});
    setCompletedAbsMap({});
    setFreeAbsDone(false);
    setCardioDone(false);
    setCardioMinutesInput(
      activeRoutine?.finisher_cardio?.duration_minutes ?? 20
    );
    setSessionLogs([]);
    setSessionPRs([]);
    setPrKeys({});
    setSwappedExercises({});
    setRestSecondsLeft(0);
    setRoundToast(null);
    setShowSummary(false);
  }

  async function saveOptionalFinisherLog(payload: {
    exercise_id: string | null;
    exercise_name: string;
    round_number: number;
    reps_completed: number;
    notes: string | null;
  }) {
    if (!profile || !activeRoutine) return;
    const activeSessionId = sessionId || crypto.randomUUID();
    if (!sessionId) setSessionId(activeSessionId);

    const logPayload = {
      student_id: profile.id,
      routine_id: activeRoutine.id,
      block_id: null,
      block_exercise_id: null,
      exercise_id: payload.exercise_id,
      exercise_name: payload.exercise_name,
      session_type: activeRoutine.session_type,
      workout_session_id: activeSessionId,
      round_number: payload.round_number,
      weight_kg: 0,
      reps_completed: payload.reps_completed,
      rpe: null,
      notes: payload.notes,
      completed: true,
    };

    const nowIso = new Date().toISOString();
    let savedRow: WorkoutLog | null = null;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const queued = enqueueOfflineLog({
        ...logPayload,
        localId: crypto.randomUUID(),
        performed_at: nowIso,
      });
      setOfflineCount(queued.length);
      savedRow = {
        ...logPayload,
        id: `offline-${Date.now()}`,
        performed_at: nowIso,
      };
    } else {
      try {
        const supabase = createClient();
        const { data: inserted, error } = await supabase
          .from("workout_logs")
          .insert(logPayload)
          .select("*")
          .single();
        if (error) throw error;
        savedRow = inserted as WorkoutLog;
      } catch {
        const queued = enqueueOfflineLog({
          ...logPayload,
          localId: crypto.randomUUID(),
          performed_at: nowIso,
        });
        setOfflineCount(queued.length);
        savedRow = {
          ...logPayload,
          id: `offline-${Date.now()}`,
          performed_at: nowIso,
        };
      }
    }

    if (savedRow) {
      setLogs((prev) => [savedRow!, ...prev]);
      setSessionLogs((prev) => [...prev, savedRow!]);
    }
  }

  async function handleCompleteAbsExercise(
    absEx: NonNullable<Routine["finisher_abs"]>["exercises"][number],
    rounds: number
  ) {
    if (!activeRoutine || completedAbsMap[absEx.id] || savingAbsId) return;
    setSavingAbsId(absEx.id);
    try {
      for (let r = 1; r <= rounds; r++) {
        await saveOptionalFinisherLog({
          exercise_id: absEx.exercise_id,
          exercise_name: absEx.exercise_name,
          round_number: r,
          reps_completed: absEx.target_value,
          notes:
            absEx.metric === "seconds"
              ? `Abdominales final · ${absEx.target_value}s`
              : `Abdominales final · ${absEx.target_value} reps`,
        });
      }
      setCompletedAbsMap((prev) => {
        const nextMap = { ...prev, [absEx.id]: true };
        const allBlocksDone = Boolean(
          activeRoutine &&
            activeRoutine.routine_blocks.length > 0 &&
            activeRoutine.routine_blocks.every((b) => {
              for (let r = 1; r <= b.rounds; r++) {
                if (
                  !b.block_exercises.every((item) =>
                    Boolean(completedSetsRef.current[setKey(b.id, r, item.id)])
                  )
                ) {
                  return false;
                }
              }
              return true;
            })
        );
        const allAbsDoneNow = Boolean(
          activeRoutine?.finisher_abs?.exercises.every((ae) => nextMap[ae.id])
        );
        const cardioPending = !cardioDone;
        if (allBlocksDone && allAbsDoneNow && !cardioPending) {
          setRoundToast(null);
          setTimeout(() => setShowSummary(true), 650);
        }
        return nextMap;
      });
    } finally {
      setSavingAbsId(null);
    }
  }

  async function handleCompleteFreeAbs() {
    if (!activeRoutine || freeAbsDone || savingAbsId) return;
    setSavingAbsId("free-abs");
    try {
      await saveOptionalFinisherLog({
        exercise_id: null,
        exercise_name: "Abdominales · Circuito final",
        round_number: 1,
        reps_completed: 20,
        notes: "Abdominales final · Completado",
      });
      setFreeAbsDone(true);
      setRoundToast("¡Abdominales registrados ✓!");
      setTimeout(() => setRoundToast(null), 2200);
    } finally {
      setSavingAbsId(null);
    }
  }

  async function handleCompleteCardioFinisher() {
    if (!activeRoutine || cardioDone || savingCardio) return;
    setSavingCardio(true);
    try {
      const c = activeRoutine.finisher_cardio;
      const modality: CardioModality = c ? c.modality : freeCardioModality;
      const mins = Math.max(
        1,
        Number(cardioMinutesInput) || (c?.duration_minutes ?? 20)
      );
      await saveOptionalFinisherLog({
        exercise_id: null,
        exercise_name: `Cardio · ${CARDIO_MODALITY_LABELS[modality]}`,
        round_number: 1,
        reps_completed: mins,
        notes: c
          ? `${mins} min · ${CARDIO_INTENSITY_META[c.intensity].label}${c.notes ? ` · ${c.notes}` : ""}`
          : `${mins} min · Cardio final`,
      });
      setCardioDone(true);

      const allBlocksDone =
        activeRoutine.routine_blocks.length > 0 &&
        activeRoutine.routine_blocks.every((b) => {
          if (b.block_exercises.length === 0) return true;
          for (let r = 1; r <= b.rounds; r++) {
            if (
              !b.block_exercises.every((item) =>
                Boolean(completedSetsRef.current[setKey(b.id, r, item.id)])
              )
            ) {
              return false;
            }
          }
          return true;
        });

      if (c) {
        const absPending = Boolean(
          activeRoutine.finisher_abs &&
            activeRoutine.finisher_abs.exercises.length > 0 &&
            activeRoutine.finisher_abs.exercises.some(
              (ae) => !completedAbsMap[ae.id]
            )
        );
        if (allBlocksDone && !absPending) {
          setRoundToast(null);
          setTimeout(() => setShowSummary(true), 700);
        }
      } else {
        setRoundToast("¡Cardio registrado ✓!");
        setTimeout(() => setRoundToast(null), 2200);
      }
    } finally {
      setSavingCardio(false);
    }
  }

  // Candidate smart variants for "Variar / Máquina ocupada" modal (same pattern + other equipment first!)
  const swapCandidates = useMemo(() => {
    if (!swapTargetEx) return [];
    const currentSwapped = swappedExercises[swapTargetEx.id];
    return getSmartExerciseVariants(catalog, {
      exerciseId: currentSwapped?.id || swapTargetEx.exercise_id,
      name: currentSwapped?.name || swapTargetEx.exercise_name,
      muscleGroup:
        currentSwapped?.muscle_group ||
        swapTargetEx.exercise?.muscle_group ||
        swapTargetEx.muscle_group,
      equipment:
        currentSwapped?.equipment || swapTargetEx.exercise?.equipment || null,
    });
  }, [swapTargetEx, swappedExercises, catalog]);

  const weeklyRoutineStatusById = useMemo(() => {
    const map: Record<
      string,
      {
        allBlocksDone: boolean;
        manuallyFinalized: boolean;
        isDoneThisWeek: boolean;
        completedOnPriorDay: boolean;
        completedDayLabel: string | null;
      }
    > = {};
    if (!crownNow) return map;
    const currentWeekStart = getCurrentWeekStartMs(crownNow);
    const todayKey = toLocalDateKey(crownNow);
    for (const r of routines) {
      const resetAfter = resetAfterByRoutineRef.current[r.id] ?? 0;
      const st = computeHydratedRoutineState(r, logs, resetAfter, crownNow);
      const fin = finalizedRoutines[r.id];
      const manuallyFinalized = Boolean(
        fin &&
          fin.weekStartMs === currentWeekStart &&
          fin.finalizedAtMs >= resetAfter
      );
      const isDoneThisWeek = st.allBlocksDone || manuallyFinalized;
      const completedDateKey =
        st.completedDateKey || (manuallyFinalized ? fin.dateKey : null);
      const completedOnPriorDay = Boolean(
        isDoneThisWeek && completedDateKey && completedDateKey !== todayKey
      );
      const completedDayLabel = completedDateKey
        ? formatRelativeWeekDayLabel(completedDateKey)
        : st.completedDayLabel;
      map[r.id] = {
        allBlocksDone: st.allBlocksDone,
        manuallyFinalized,
        isDoneThisWeek,
        completedOnPriorDay,
        completedDayLabel,
      };
    }
    void resetVersion;
    return map;
  }, [routines, logs, resetVersion, finalizedRoutines, crownNow]);

  const crownMetrics = useMemo(() => {
    if (!crownNow) return null;
    const muscleMap = new Map<string, MuscleGroup>();
    for (const ex of catalog) {
      muscleMap.set(ex.id, ex.muscle_group);
      muscleMap.set(ex.name.toLowerCase(), ex.muscle_group);
    }
    const nowMs = crownNow.getTime();
    const recovery = computeMuscleRecovery(logs, muscleMap, nowMs);
    const acwr = computeACWR(logs, nowMs);
    const readiness = computeReadinessScore(recovery, healthMetrics, acwr);
    const weekly = computeWeeklySummary(logs, catalog, crownNow);
    const heat = computeAnnualHeatmap(logs, catalog, crownNow);
    return {
      readinessPct: readiness.score,
      weekGymDone: weekly.gymDaysCount,
      streakDays: heat.currentStreakDays,
    };
  }, [crownNow, logs, healthMetrics, catalog]);

  if (authLoading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      </div>
    );
  }

  const completedCountInRound = activeBlock
    ? activeBlock.block_exercises.filter((ex) =>
        Boolean(completedSets[setKey(activeBlock.id, currentRound, ex.id)])
      ).length
    : 0;
  const currentRoundAlreadyDone = activeBlock
    ? isRoundCompleted(activeBlock, currentRound)
    : false;
  const activeBlockCompleted = activeBlock
    ? activeBlock.rounds > 0 &&
      countCompletedRounds(activeBlock) === activeBlock.rounds
    : false;
  const allBlocksCompleted = Boolean(
    activeRoutine &&
      activeRoutine.routine_blocks.length > 0 &&
      activeRoutine.routine_blocks.every(
        (b) =>
          b.block_exercises.length === 0 ||
          (b.rounds > 0 && countCompletedRounds(b) === b.rounds)
      )
  );
  const absFinisherCompleted = activeRoutine?.finisher_abs?.exercises.length
    ? activeRoutine.finisher_abs.exercises.every((ae) => completedAbsMap[ae.id])
    : freeAbsDone;
  const isActiveSessionCompleted = Boolean(
    activeRoutine &&
      (allBlocksCompleted ||
        weeklyRoutineStatusById[activeRoutine.id]?.isDoneThisWeek)
  );

  const totalSessionVolumeKg = sessionLogs.reduce(
    (sum, l) => sum + (Number(l.weight_kg) || 0) * (Number(l.reps_completed) || 0),
    0
  );

  const nextBlockPreview =
    activeRoutine && activeBlockIdx + 1 < activeRoutine.routine_blocks.length
      ? activeRoutine.routine_blocks[activeBlockIdx + 1]
      : null;

  const pendingRoundsInActiveBlock: number[] = [];
  if (activeBlock && activeBlock.block_exercises.length > 0) {
    for (let r = 1; r <= activeBlock.rounds; r++) {
      if (!isRoundCompleted(activeBlock, r)) {
        pendingRoundsInActiveBlock.push(r);
      }
    }
  }
  const showWholeCircuitBtn = Boolean(
    activeBlock &&
      activeBlock.rounds > 1 &&
      pendingRoundsInActiveBlock.length > 1
  );
  const wholeCircuitTargetLabel = nextBlockPreview
    ? `Circ. ${activeBlockIdx + 2}`
    : "Cierre";
  const wholeCircuitSubLabel = activeBlock
    ? pendingRoundsInActiveBlock.length === activeBlock.rounds
      ? `${activeBlock.rounds}/${activeBlock.rounds} corridas → ${wholeCircuitTargetLabel}`
      : `V${pendingRoundsInActiveBlock[0]}–V${pendingRoundsInActiveBlock[pendingRoundsInActiveBlock.length - 1]} → ${wholeCircuitTargetLabel}`
    : "";

  const isSoloStudent =
    profile.role === "alumno" && profile.training_mode === "solo";
  const canAccessAndresLab = isAndresLabProfile(profile);
  const needsOnboarding =
    profile.role === "alumno" && !profile.onboarding_completed;
  const paymentStatus =
    profile.role === "alumno"
      ? getPaymentStatus(profile.payment_next_due_date, profile.payment_due_day)
      : null;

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
      onEditOnboarding={() => setEditOnboardingOpen(true)}
    >
      <div className="space-y-4 pb-16">
        {/* Discreet payment status bar (green / yellow / red) */}
        {paymentStatus && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] ${paymentStatus.bannerClass}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${paymentStatus.dotClass}`}
              />
              <span className="truncate font-semibold">
                {paymentStatus.status === "al_dia"
                  ? "Mensualidad al día"
                  : paymentStatus.status === "proximo"
                    ? `Pago próximo a vencer · ${paymentStatus.detailText}`
                    : `Pago vencido · ${paymentStatus.detailText}`}
              </span>
            </div>
            <span className="shrink-0 font-medium opacity-85">
              Día {paymentStatus.dueDay} · {paymentStatus.formattedDate}
            </span>
          </div>
        )}

        {/* 1) Main Navigation Tabs (Top: Modo Gym · Progreso · Salud · [Lab solo Andrés]) */}
        {(() => {
          const tabCount =
            3 + (isSoloStudent ? 1 : 0) + (canAccessAndresLab ? 1 : 0);
          const gridClass =
            tabCount >= 5
              ? "grid-cols-5"
              : tabCount === 4
                ? "grid-cols-4"
                : "grid-cols-3";
          return (
        <div
          className={`grid ${gridClass} rounded-full border border-[#24272E] bg-[#131519] p-1 text-xs`}
        >
          <button
            type="button"
            onClick={() => setActiveTab("gym")}
            className={`inline-flex items-center justify-center gap-1 rounded-full py-2 font-bold transition ${
              activeTab === "gym"
                ? "bg-[#E6C76B] text-[#0B0C0E]"
                : "text-[#A2A8B4] hover:text-[#F4F2ED]"
            }`}
          >
            <Dumbbell className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Modo Gym</span>
          </button>
          {isSoloStudent && (
            <button
              type="button"
              onClick={() => setActiveTab("builder")}
              className={`inline-flex items-center justify-center gap-1 rounded-full py-2 font-bold transition ${
                activeTab === "builder"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-[#F4F2ED]"
              }`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Mi Rutina</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("progress")}
            className={`inline-flex items-center justify-center gap-1 rounded-full py-2 font-bold transition ${
              activeTab === "progress"
                ? "bg-[#E6C76B] text-[#0B0C0E]"
                : "text-[#A2A8B4] hover:text-[#F4F2ED]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Progreso</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("health")}
            className={`inline-flex items-center justify-center gap-1 rounded-full py-2 font-bold transition ${
              activeTab === "health"
                ? "bg-[#E6C76B] text-[#0B0C0E]"
                : "text-[#A2A8B4] hover:text-[#F4F2ED]"
            }`}
          >
            <Activity className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Salud</span>
          </button>
          {canAccessAndresLab && (
            <button
              type="button"
              onClick={() => setActiveTab("lab")}
              className={`inline-flex items-center justify-center gap-1 rounded-full py-2 font-bold transition ${
                activeTab === "lab"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#E6C76B]/85 hover:text-[#E6C76B]"
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Lab</span>
            </button>
          )}
        </div>
          );
        })()}

        {/* 2) Objetivo semanal — Opción 2 (4 Micro-Anillos en 1 fila en Modo Gym; gráficas completas en Progreso) */}
        {!loadingData && activeTab === "gym" && (
          <WeeklyProgressCircles
            logs={logs}
            catalog={catalog}
            goalGym={profile.weekly_goal_gym}
            goalCardio={profile.weekly_goal_cardio}
            goalAbs={profile.weekly_goal_abs}
            ringStyle="capsules"
            allowedStyles={["capsules"]}
            compactMicroRings
            onSavePreferences={updateWeeklyPreferences}
          />
        )}

        {!loadingData && activeTab === "progress" && (
          <WeeklyProgressCircles
            logs={logs}
            catalog={catalog}
            goalGym={profile.weekly_goal_gym}
            goalCardio={profile.weekly_goal_cardio}
            goalAbs={profile.weekly_goal_abs}
            ringStyle={profile.weekly_ring_style}
            allowedStyles={["rings", "chrono", "orbit"]}
            onSavePreferences={updateWeeklyPreferences}
          />
        )}

        {/* 3) Crown Trio: Recuperación · Semana · Constancia */}
        {!loadingData && crownMetrics && activeTab !== "lab" && (
          <section className="grid grid-cols-3 gap-2 text-center">
            <div className="luxury-card rounded-2xl py-2.5 px-2">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[#A2A8B4]">
                Recuperación
              </div>
              <div
                className={`mt-0.5 text-lg font-bold leading-none tabular-nums ${
                  crownMetrics.readinessPct >= 75
                    ? "text-emerald-300"
                    : crownMetrics.readinessPct >= 55
                      ? "text-[#E6C76B]"
                      : "text-rose-300"
                }`}
              >
                {crownMetrics.readinessPct}%
              </div>
            </div>
            <div className="luxury-card rounded-2xl py-2.5 px-2">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[#A2A8B4]">
                Semana
              </div>
              <div className="mt-0.5 text-lg font-bold leading-none tabular-nums text-[#F4F2ED]">
                {crownMetrics.weekGymDone}/{profile.weekly_goal_gym || 5}
              </div>
            </div>
            <div className="luxury-card rounded-2xl py-2.5 px-2">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[#A2A8B4]">
                Constancia
              </div>
              <div className="mt-0.5 text-lg font-bold leading-none tabular-nums text-[#E6C76B]">
                {crownMetrics.streakDays}d
              </div>
            </div>
          </section>
        )}

        {loadingData ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
          </div>
        ) : activeTab === "builder" && isSoloStudent ? (
          <SoloRoutineBuilder
            studentId={profile.id}
            routines={routines}
            catalog={catalog}
            initialSex={profile.sex === "femenino" ? "female" : "male"}
            showVisualMusclePicker={uiFeatures.visual_muscle_picker}
            onUpdated={loadData}
            onPreviewExercise={(ex) => setPreviewExercise(ex)}
          />
        ) : activeTab === "progress" ? (
          <div className="space-y-5">
            <ProgresoProOverview
              studentId={profile.id}
              studentName={profile.full_name || "Atleta"}
              logs={visibleLogsForHistory}
              healthMetrics={visibleHealthForHistory}
              catalog={catalog}
              weightUnit={unit}
              weeklyGoalGym={profile.weekly_goal_gym}
              personalGoalTitle={profile.personal_goal_title}
              personalGoalDate={profile.personal_goal_date}
              personalGoalStartDate={profile.personal_goal_start_date}
              personalGoalTargetWeightKg={profile.personal_goal_target_weight_kg}
              enableBodyMap3Modes={uiFeatures.body_map_3modes}
              enableStrengthMetricsPro={uiFeatures.strength_metrics_pro}
              onSavePersonalGoal={updatePersonalGoal}
            />
            <StudentAnalyticsPanel
              studentId={profile.id}
              logs={visibleLogsForHistory}
              healthMetrics={visibleHealthForHistory}
              weightUnit={unit}
              catalog={catalog}
              canEditBodyProgress
              historyWindowDays={isLimitedTo10Days ? 10 : null}
              showPhotoCompareSlider={uiFeatures.photo_compare_slider}
            />
          </div>
        ) : activeTab === "health" ? (
          <AppleHealthPanel profile={profile} onSaved={loadData} />
        ) : activeTab === "lab" && canAccessAndresLab ? (
          <AndresLabPanel
            profile={profile}
            logs={logs}
            healthMetrics={healthMetrics}
            catalog={catalog}
            onGoToHealthTab={() => setActiveTab("health")}
            onReloadData={loadData}
          />
        ) : routines.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center space-y-3">
            <Dumbbell className="mx-auto h-10 w-10 text-zinc-600" />
            <h2 className="text-base font-bold text-white">
              Todavía no tienes rutinas asignadas
            </h2>
            <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              {profile.role === "entrenador"
                ? "Ve al botón 'Panel' arriba para crear tu primer Día de rutina y circuitos, luego vuelve aquí para entrenarlo en Modo Gym."
                : isSoloStudent
                  ? "Estás entrenando por tu cuenta: arma tus propios días y circuitos desde la pestaña Mi Rutina."
                  : "Tu entrenador aún no cargó tus circuitos, o puedes cambiar a entrenar por tu cuenta desde Configuración."}
            </p>
            {isSoloStudent && (
              <button
                type="button"
                onClick={() => setActiveTab("builder")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-300"
              >
                <Plus className="h-4 w-4" />
                <span>Armar mi primera rutina</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Offline / Pending Sync Banner */}
            {(!isOnline || offlineCount > 0) && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-amber-200">
                  {!isOnline ? (
                    <CloudOff className="h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <CloudUpload className="h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <span>
                    {!isOnline
                      ? `Sin conexión · ${offlineCount} serie(s) guardadas en tu teléfono (se subirán solas al volver la señal).`
                      : `${offlineCount} serie(s) pendientes de sincronizar con Supabase.`}
                  </span>
                </div>
                {isOnline && offlineCount > 0 && (
                  <button
                    type="button"
                    disabled={syncingOffline}
                    onClick={async () => {
                      setSyncingOffline(true);
                      const { syncedLogs, remaining } =
                        await flushOfflineQueue();
                      if (syncedLogs.length > 0) {
                        setLogs((prev) => [...syncedLogs, ...prev]);
                      }
                      setOfflineCount(remaining.length);
                      setSyncingOffline(false);
                    }}
                    className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-zinc-950"
                  >
                    {syncingOffline ? "Subiendo..." : "Sincronizar"}
                  </button>
                )}
              </div>
            )}

            {/* Day / Routine Selector */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {routines.map((r) => {
                const meta = SESSION_TYPE_META[r.session_type];
                const isSelected = activeRoutine?.id === r.id;
                const weekStatus = weeklyRoutineStatusById[r.id];
                const isDoneThisWeek = Boolean(
                  weekStatus?.isDoneThisWeek ||
                    (isSelected && allBlocksCompleted)
                );
                const dayMuscles: MuscleGroup[] = uiFeatures.body_map_3modes
                  ? Array.from(
                      new Set(
                        r.routine_blocks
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
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      if (r.id === activeRoutine?.id) return;
                      clearTransitionTimer();
                      setSelectedRoutineId(r.id);
                      setSessionPRs([]);
                      setPrKeys({});
                      setSwappedExercises({});
                      setCollapsed3dMap({});
                      setSessionId(crypto.randomUUID());
                      setSessionStartedAt(Date.now());
                      setRoundToast(null);
                      setShowSummary(false);
                      applyHydratedProgress(r, logs);
                    }}
                    className={`shrink-0 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                      isSelected
                        ? isDoneThisWeek
                          ? "border-emerald-400 bg-emerald-500/20 shadow-[0_6px_22px_rgba(16,185,129,0.3)] ring-1 ring-emerald-400/40"
                          : "border-[#E6C76B]/75 bg-[#131519] shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
                        : isDoneThisWeek
                          ? "border-emerald-500/55 bg-emerald-950/35 opacity-95 hover:opacity-100"
                          : "border-[#24272E] bg-[#131519]/65 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {uiFeatures.body_map_3modes && dayMuscles.length > 0 && (
                        <MiniDayBodyMap
                          muscles={dayMuscles}
                          active={isSelected}
                        />
                      )}
                      <div>
                        <p
                          className={`flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest ${
                            isDoneThisWeek
                              ? "text-emerald-300"
                              : isSelected
                                ? "text-[#E6C76B]"
                                : "text-[#A2A8B4]"
                          }`}
                        >
                          {isDoneThisWeek ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span>
                                Completado
                                {weekStatus?.completedDayLabel
                                  ? ` · ${weekStatus.completedDayLabel}`
                                  : ""}
                              </span>
                            </>
                          ) : isSelected ? (
                            <span>Sesión activa</span>
                          ) : (
                            <span>Día {r.day_number || 1}</span>
                          )}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs font-bold text-[#F4F2ED]">
                            Día {r.day_number || 1}: {r.title}
                          </span>
                        </div>
                        <span
                          className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            isDoneThisWeek
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : meta.badgeClass
                          }`}
                        >
                          {isDoneThisWeek ? "Listo esta semana" : meta.label}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Silent Rest Timer Banner */}
            {restSecondsLeft > 0 && (
              <div className="flex items-center justify-between rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
                <div className="flex items-center gap-2.5 text-amber-200">
                  <Timer className="h-5 w-5" />
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-amber-300/80">
                      Descanso visual (sin sonido)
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

            {/* Round transition banner */}
            {roundToast && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/50 bg-emerald-500/20 px-4 py-3 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                <span>{roundToast}</span>
              </div>
            )}

            {/* Active Block + Round Progress Checklist + Peek-Ahead Control */}
            {activeRoutine && activeBlock && (
              <section
                className={`rounded-3xl border p-4 space-y-3.5 transition ${
                  isActiveSessionCompleted
                    ? "border-emerald-400/70 bg-emerald-950/25 shadow-[0_10px_28px_rgba(16,185,129,0.18)]"
                    : "luxury-card"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p
                        className={`text-[11px] font-bold uppercase tracking-widest ${
                          isActiveSessionCompleted
                            ? "text-emerald-300"
                            : "text-[#E6C76B]"
                        }`}
                      >
                        {isActiveSessionCompleted
                          ? `✓ Completado · ${activeBlock.name}`
                          : `${activeBlock.name} · Vuelta ${currentRound} de ${activeBlock.rounds}`}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#0B0C0E] px-2.5 py-0.5 text-[10px] font-mono text-[#A2A8B4] border border-[#24272E]">
                        <Clock className="h-3 w-3" />
                        {Math.floor(elapsedSeconds / 60)}:
                        {String(elapsedSeconds % 60).padStart(2, "0")}
                      </span>
                    </div>
                    <h2 className="font-display mt-0.5 text-2xl font-bold uppercase tracking-wide text-[#F4F2ED] leading-none">
                      {activeRoutine.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {sessionLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={handleFinalizeWorkout}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                          isActiveSessionCompleted
                            ? "border-emerald-400 bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                            : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                        }`}
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">
                          {isActiveSessionCompleted ? "Finalizado ✓" : "Terminar"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleResetSession}
                      title="Reiniciar sesión"
                      className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-400 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 1) Recessed Segmented Step Bar for Circuits (visually distinct from round CTA & peek link) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    <span>Circuitos del día</span>
                    <span>
                      {
                        activeRoutine.routine_blocks.filter(
                          (b) =>
                            b.rounds > 0 && countCompletedRounds(b) === b.rounds
                        ).length
                      }
                      /{activeRoutine.routine_blocks.length} listos
                    </span>
                  </div>
                  <div className="flex gap-1 overflow-x-auto rounded-2xl border border-[#24272E] bg-[#0B0C0E] p-1">
                    {activeRoutine.routine_blocks.map((b, idx) => {
                      const doneR = countCompletedRounds(b);
                      const blockComplete = doneR === b.rounds && b.rounds > 0;
                      const isCurrentBlk = idx === activeBlockIdx;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            clearTransitionTimer();
                            setActiveBlockIdx(idx);
                            let firstPending: number | null = null;
                            for (let r = 1; r <= b.rounds; r++) {
                              if (!isRoundCompleted(b, r)) {
                                firstPending = r;
                                break;
                              }
                            }
                            setCurrentRound(
                              firstPending ?? Math.max(1, b.rounds)
                            );
                          }}
                          className={`inline-flex flex-1 min-w-[92px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
                            isCurrentBlk
                              ? blockComplete
                                ? "bg-emerald-500/25 text-emerald-200 shadow-inner ring-1 ring-emerald-400/60"
                                : "bg-[#1C1F26] text-[#F4F2ED] shadow-inner ring-1 ring-white/20"
                              : blockComplete
                                ? "text-emerald-300/90 hover:bg-emerald-950/40"
                                : "text-zinc-500 hover:text-zinc-300"
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-black ${
                              blockComplete
                                ? "bg-emerald-500 text-zinc-950"
                                : isCurrentBlk
                                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                                  : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            {blockComplete ? (
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <span className="truncate">Circ. {idx + 1}</span>
                          <span className="text-[10px] font-mono opacity-80">
                            {doneR}/{b.rounds}
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById("cierre-opcional")
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
                        absFinisherCompleted && cardioDone
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "text-sky-300/85 hover:bg-sky-500/10"
                      }`}
                    >
                      {absFinisherCompleted && cardioDone ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <HeartPulse className="h-3 w-3" />
                      )}
                      <span>Cierre</span>
                    </button>
                  </div>
                </div>

                {/* 2) Clickable Round Checklist Pills (V1, V2, V3, V4) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400 truncate pr-2">
                      Vueltas ·{" "}
                      <strong className="text-zinc-200">
                        {activeBlock.name}
                      </strong>
                    </span>
                    <span className="shrink-0 text-zinc-300 font-semibold tabular-nums">
                      {completedCountInRound}/
                      {activeBlock.block_exercises.length} en V{currentRound}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {Array.from({ length: activeBlock.rounds }).map((_, i) => {
                      const roundNum = i + 1;
                      const roundDone = isRoundCompleted(activeBlock, roundNum);
                      const isCurrent = roundNum === currentRound;
                      return (
                        <button
                          key={roundNum}
                          type="button"
                          onClick={() => {
                            clearTransitionTimer();
                            setCurrentRound(roundNum);
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-full border py-2 text-xs font-extrabold transition ${
                            roundDone
                              ? isCurrent
                                ? "border-emerald-300 bg-emerald-500 text-zinc-950 shadow-[0_4px_14px_rgba(16,185,129,0.35)]"
                                : "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                              : isCurrent
                                ? "border-sky-400 bg-sky-500/20 text-sky-200"
                                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {roundDone && (
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          )}
                          <span>V{roundNum}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 3) Primary Action CTA — Option A: Side-by-side (Single Vuelta + Whole Circuit) */}
                  {activeBlock.block_exercises.length > 0 &&
                    (!currentRoundAlreadyDone || showWholeCircuitBtn) && (
                      <div
                        className={
                          !currentRoundAlreadyDone && showWholeCircuitBtn
                            ? "grid grid-cols-[1.18fr_1fr] gap-2"
                            : "block"
                        }
                      >
                        {!currentRoundAlreadyDone && (
                          <button
                            type="button"
                            disabled={
                              markingWholeRound ||
                              markingWholeCircuit ||
                              undoingCircuitBatch
                            }
                            onClick={handleMarkWholeRoundDone}
                            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#E6C76B] px-3 py-3 text-xs sm:text-sm font-black uppercase tracking-wide text-[#0B0C0E] shadow-[0_8px_22px_rgba(230,199,107,0.28)] hover:bg-[#F0D98E] active:scale-[0.98] disabled:opacity-60 transition"
                          >
                            {markingWholeRound ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCheck className="h-4 w-4 stroke-[2.75] shrink-0" />
                            )}
                            <span>
                              {showWholeCircuitBtn
                                ? `Marcar V${currentRound} ✓`
                                : `Marcar Vuelta ${currentRound} completa ✓`}
                            </span>
                          </button>
                        )}

                        {showWholeCircuitBtn && (
                          <button
                            type="button"
                            disabled={
                              markingWholeRound ||
                              markingWholeCircuit ||
                              undoingCircuitBatch
                            }
                            onClick={handleMarkWholeCircuitDone}
                            className="flex w-full flex-col items-center justify-center rounded-2xl border border-emerald-400/55 bg-emerald-500/15 px-2.5 py-2 text-center text-emerald-200 hover:bg-emerald-500/25 active:scale-[0.98] disabled:opacity-60 transition"
                          >
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold leading-tight">
                              {markingWholeCircuit ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Zap className="h-3.5 w-3.5 fill-emerald-300 text-emerald-300 shrink-0" />
                              )}
                              <span>
                                {markingWholeCircuit
                                  ? "Guardando..."
                                  : "Todo el circ."}
                              </span>
                            </span>
                            <span className="mt-0.5 text-[10px] font-semibold text-emerald-300/90 leading-tight truncate max-w-full">
                              {wholeCircuitSubLabel}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                  {/* Completed Day / Completed Circuit Status Banner */}
                  {isActiveSessionCompleted ? (
                    <div className="space-y-2 rounded-2xl border border-emerald-400/55 bg-emerald-500/15 px-3.5 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-emerald-200">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                          <span className="font-bold">
                            {weeklyRoutineStatusById[activeRoutine.id]
                              ?.completedOnPriorDay
                              ? `¡Día ${activeRoutine.day_number || 1} completado (${weeklyRoutineStatusById[activeRoutine.id]?.completedDayLabel})!`
                              : weeklyRoutineStatusById[activeRoutine.id]
                                    ?.manuallyFinalized
                                ? `¡Sesión de hoy finalizada (${weeklyRoutineStatusById[activeRoutine.id]?.completedDayLabel || "Hoy"})!`
                                : cardioDone && absFinisherCompleted
                                  ? "¡Circuitos, Cardio y Abdominales completados!"
                                  : "¡Circuitos completados! Esperando solo por Cardio y/o Abdominales abajo."}
                          </span>
                        </div>
                        {weeklyRoutineStatusById[activeRoutine.id]
                          ?.completedOnPriorDay ||
                        weeklyRoutineStatusById[activeRoutine.id]
                          ?.manuallyFinalized ? (
                          <button
                            type="button"
                            onClick={handleResetSession}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-400/40 bg-zinc-950/70 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/20"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Repetir hoy (Extra)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              document
                                .getElementById("cierre-opcional")
                                ?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "start",
                                })
                            }
                            className="shrink-0 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400"
                          >
                            Ir al cierre ↓
                          </button>
                        )}
                      </div>
                    </div>
                  ) : activeBlockCompleted ? (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span className="font-semibold">
                          Circuito {activeBlockIdx + 1} completado (
                          {activeBlock.rounds}/{activeBlock.rounds}).
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {/* 4) Subtle Borderless Footer Peek Link (never confused with Circuit tabs or Gold CTA) */}
                  {nextBlockPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        clearTransitionTimer();
                        const nextB = nextBlockPreview;
                        let firstPending: number | null = null;
                        for (let r = 1; r <= nextB.rounds; r++) {
                          if (!isRoundCompleted(nextB, r)) {
                            firstPending = r;
                            break;
                          }
                        }
                        setActiveBlockIdx(activeBlockIdx + 1);
                        setCurrentRound(
                          firstPending ?? Math.max(1, nextB.rounds)
                        );
                      }}
                      className="flex w-full items-center justify-between border-t border-[#24272E]/80 pt-2.5 text-[11px] text-[#A2A8B4] hover:text-[#F4F2ED] transition"
                    >
                      <span className="truncate">
                        Adelantar vista · Siguiente:{" "}
                        <strong className="text-zinc-200">
                          {nextBlockPreview.name}
                        </strong>
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#E6C76B]" />
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Big One-Handed Gym Exercise Cards */}
            {activeBlock && (
              <div className="space-y-3">
                {activeBlock.block_exercises.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    Este circuito todavía no tiene ejercicios cargados.
                  </p>
                ) : (
                  activeBlock.block_exercises.map((ex) => {
                    const key = setKey(activeBlock.id, currentRound, ex.id);
                    const isDone = Boolean(completedSets[key]);
                    const isPR = Boolean(prKeys[key]);
                    const isSaving = savingExerciseId === ex.id;
                    const swapped = swappedExercises[ex.id];
                    const activeMedia = swapped || ex.exercise;
                    const displayName = swapped
                      ? swapped.name
                      : ex.exercise_name;
                    const lastWeightForActive = getLastKnownWeightKg(
                      swapped ? swapped.id : ex.exercise_id,
                      displayName,
                      swapped ? undefined : ex.id
                    );
                    const exUnit: WeightUnit =
                      exerciseUnits[ex.id] ??
                      (ex.weight_unit === "lb" || ex.weight_unit === "kg"
                        ? ex.weight_unit
                        : unit);
                    const exWeightStep = getWeightStep(exUnit);
                    const currentWeightDisplay = kgToDisplay(
                      weightsKg[ex.id] ?? 0,
                      exUnit
                    );
                    const currentReps = reps[ex.id] ?? ex.target_reps;
                    const extrasOpen = openExtrasExId === ex.id;
                    const is3dOpen = !collapsed3dMap[ex.id];
                    const currentRpe = rpeByEx[ex.id] ?? null;
                    const overloadTip = !isDone
                      ? getProgressiveOverloadSuggestion(
                          logs,
                          displayName,
                          ex.target_reps,
                          exUnit
                        )
                      : null;

                    return (
                      <div
                        key={ex.id}
                        className={`rounded-3xl border p-4 transition ${
                          isDone
                            ? "border-emerald-500/40 bg-emerald-950/25"
                            : is3dOpen
                              ? "border-[#E6C76B]/55 bg-[#131519] shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
                              : "border-[#24272E] bg-[#131519]/95"
                        }`}
                      >
                        {/* Top row: Optional custom thumbnail + Title + Inline 3D toggle + Right-side Check */}
                        <div className="flex items-start gap-3">
                          {activeMedia &&
                            (!activeMedia.model_3d_id ||
                              activeMedia.image_start_url ||
                              activeMedia.gif_url) && (
                              <button
                                type="button"
                                onClick={() => toggleInline3d(ex.id)}
                                title={
                                  is3dOpen
                                    ? "Ocultar animación"
                                    : "Desplegar animación debajo"
                                }
                                className="shrink-0"
                              >
                                <ExerciseMediaPreview
                                  name={displayName}
                                  imageStartUrl={activeMedia.image_start_url}
                                  imageEndUrl={activeMedia.image_end_url}
                                  gifUrl={activeMedia.gif_url}
                                  model3dId={activeMedia.model_3d_id}
                                  compact
                                />
                              </button>
                            )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm sm:text-base font-bold text-[#F4F2ED] leading-snug">
                                {displayName}
                              </h3>
                              {activeMedia && (
                                <button
                                  type="button"
                                  onClick={() => toggleInline3d(ex.id)}
                                  aria-expanded={is3dOpen}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide transition ${
                                    is3dOpen
                                      ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                                      : activeMedia.model_3d_id
                                        ? "border-[#ff5a4e]/55 bg-[#ff5a4e]/15 text-[#ff867d] hover:bg-[#ff5a4e]/25"
                                        : "border-[#E6C76B]/45 bg-[#E6C76B]/12 text-[#E6C76B] hover:bg-[#E6C76B]/22"
                                  }`}
                                >
                                  <Play className="h-2.5 w-2.5 fill-current" />
                                  <span>
                                    {is3dOpen
                                      ? activeMedia.model_3d_id
                                        ? "Ocultar 3D"
                                        : "Ocultar"
                                      : activeMedia.model_3d_id
                                        ? "Ver 3D"
                                        : "Ver GIF"}
                                  </span>
                                  <ChevronDown
                                    className={`h-3 w-3 transition-transform duration-200 ${
                                      is3dOpen ? "rotate-180" : ""
                                    }`}
                                  />
                                </button>
                              )}
                              {swapped && (
                                <span className="rounded-full bg-sky-500/15 border border-sky-500/40 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                                  Sustituido
                                </span>
                              )}
                              {isPR && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#E6C76B]/20 border border-[#E6C76B]/50 px-2 py-0.5 text-[10px] font-bold text-[#E6C76B]">
                                  <Trophy className="h-3 w-3" />
                                  ¡Nuevo PR!
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-semibold text-emerald-300">
                                Obj: {ex.target_reps} reps
                              </span>
                              {lastWeightForActive !== null ? (
                                <span className="text-zinc-400">
                                  Última:{" "}
                                  <strong className="text-zinc-200">
                                    {formatWeight(lastWeightForActive, exUnit)}
                                  </strong>
                                </span>
                              ) : !swapped && ex.suggested_weight_kg != null ? (
                                <span className="text-zinc-400">
                                  Sugerido:{" "}
                                  <strong className="text-zinc-200">
                                    {formatWeight(
                                      ex.suggested_weight_kg,
                                      exUnit
                                    )}
                                  </strong>
                                </span>
                              ) : null}
                            </div>

                            {ex.notes && (
                              <p className="mt-1.5 rounded-lg bg-zinc-950/70 px-2.5 py-1 text-[11px] text-amber-200/90 border border-amber-500/20">
                                Coach: {ex.notes}
                              </p>
                            )}

                            {overloadTip && (
                              <div className="mt-1.5">
                                {overloadTip.action === "increase" ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDisplayWeight(
                                        ex.id,
                                        overloadTip.suggestedDisplay,
                                        exUnit
                                      )
                                    }
                                    title={overloadTip.reason}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/25 transition"
                                  >
                                    <Zap className="h-3 w-3" />
                                    <span>
                                      Sugerencia: subir a{" "}
                                      {overloadTip.suggestedDisplay} {exUnit}
                                    </span>
                                  </button>
                                ) : (
                                  <span className="inline-block rounded-lg border border-zinc-800 bg-zinc-950/80 px-2 py-0.5 text-[10px] text-zinc-400">
                                    {overloadTip.reason}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Giant Quick Check / Undo Button */}
                          <div className="flex flex-col items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleQuickCheck(ex)}
                              aria-label={
                                isDone
                                  ? `Deshacer ${displayName}`
                                  : `Completar ${displayName}`
                              }
                              title={
                                isDone
                                  ? "Toca para deshacer si marcaste por error"
                                  : "Marcar serie completada"
                              }
                              className={`flex h-12 w-12 items-center justify-center rounded-full font-bold transition active:scale-95 ${
                                isDone
                                  ? "bg-emerald-400 text-[#0B0C0E] hover:bg-emerald-300 shadow-[0_4px_14px_rgba(52,211,153,0.3)]"
                                  : "bg-[#E6C76B] text-[#0B0C0E] hover:bg-[#F0D98E] shadow-[0_4px_14px_rgba(230,199,107,0.28)]"
                              }`}
                            >
                              {isSaving ? (
                                <Loader2 className="h-5 w-5 animate-spin" />
                              ) : (
                                <Check className="h-6 w-6 stroke-[2.75]" />
                              )}
                            </button>
                            {isDone && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleUndoCheck(ex)}
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-zinc-400 hover:text-amber-300"
                              >
                                <Undo2 className="h-2.5 w-2.5" />
                                <span>Deshacer</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Middle row: Weight (per-exercise kg/lb) + Reps (8–20) */}
                        <div className="mt-3.5 grid grid-cols-12 gap-2">
                          <div className="col-span-7 flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-1.5">
                            <button
                              type="button"
                              disabled={isDone}
                              onClick={() =>
                                adjustDisplayWeight(
                                  ex.id,
                                  -exWeightStep,
                                  exUnit
                                )
                              }
                              className="flex h-10 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                step={exUnit === "lb" ? 5 : 0.5}
                                disabled={isDone}
                                value={currentWeightDisplay}
                                onChange={(e) =>
                                  setDisplayWeight(
                                    ex.id,
                                    Number(e.target.value),
                                    exUnit
                                  )
                                }
                                className="w-14 bg-transparent text-center text-lg font-black text-white outline-none tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => toggleExerciseUnit(ex.id, exUnit)}
                                title="Cambiar unidad de este ejercicio (kg / lb)"
                                className="rounded-lg border border-[#E6C76B]/45 bg-[#E6C76B]/12 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#E6C76B] hover:bg-[#E6C76B]/25 transition"
                              >
                                {exUnit}
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={isDone}
                              onClick={() =>
                                adjustDisplayWeight(
                                  ex.id,
                                  exWeightStep,
                                  exUnit
                                )
                              }
                              className="flex h-10 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="col-span-5 flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-1.5">
                            <button
                              type="button"
                              disabled={
                                isDone || currentReps <= ROUTINE_LIMITS.MIN_REPS
                              }
                              onClick={() =>
                                setReps((prev) => ({
                                  ...prev,
                                  [ex.id]: clampTargetReps(
                                    (prev[ex.id] ?? ex.target_reps) - 1
                                  ),
                                }))
                              }
                              aria-label="Restar repetición"
                              className="flex h-10 w-8 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-35"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <div className="flex flex-col items-center">
                              <span className="text-[9px] uppercase leading-none text-zinc-500">
                                Reps
                              </span>
                              <input
                                type="number"
                                min={ROUTINE_LIMITS.MIN_REPS}
                                max={ROUTINE_LIMITS.MAX_REPS}
                                disabled={isDone}
                                value={currentReps}
                                onChange={(e) =>
                                  setReps((prev) => ({
                                    ...prev,
                                    [ex.id]: Number(e.target.value) || 0,
                                  }))
                                }
                                onBlur={(e) =>
                                  setReps((prev) => ({
                                    ...prev,
                                    [ex.id]: clampTargetReps(
                                      Number(e.target.value)
                                    ),
                                  }))
                                }
                                className="w-10 bg-transparent text-center text-base font-extrabold text-white outline-none tabular-nums"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={
                                isDone || currentReps >= ROUTINE_LIMITS.MAX_REPS
                              }
                              onClick={() =>
                                setReps((prev) => ({
                                  ...prev,
                                  [ex.id]: clampTargetReps(
                                    (prev[ex.id] ?? ex.target_reps) + 1
                                  ),
                                }))
                              }
                              aria-label="Sumar repetición"
                              className="flex h-10 w-8 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-35"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Action bar: Plate calc (optional Pro), Warm-up, History, Swap, RPE/Nota */}
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {uiFeatures.plate_calculator && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPlateCalcTarget({
                                    weight: currentWeightDisplay,
                                    unit: exUnit,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E6C76B]/35 bg-[#E6C76B]/10 px-2.5 py-1 text-[#E6C76B] hover:bg-[#E6C76B]/20"
                              >
                                <Disc3 className="h-3.5 w-3.5 text-[#E6C76B]" />
                                <span>Discos</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setWarmupTarget({
                                  name: displayName,
                                  weightDisplay: currentWeightDisplay,
                                  unit: exUnit,
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 transition ${
                                activeRoutine?.session_type === "carga_alta"
                                  ? "border-amber-400/40 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20"
                                  : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white"
                              }`}
                            >
                              <Flame className="h-3.5 w-3.5 text-amber-400" />
                              <span>Calent.</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setHistoryExerciseName(displayName)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300 hover:text-white"
                            >
                              <History className="h-3.5 w-3.5 text-sky-400" />
                              <span>Historial</span>
                            </button>

                            {!isDone && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSwapEquipFilter("all");
                                  setSwapTargetEx(ex);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-amber-300 hover:bg-amber-400/20 transition"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>Variar</span>
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setOpenExtrasExId(extrasOpen ? null : ex.id)
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 transition ${
                              currentRpe || noteByEx[ex.id]
                                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                            }`}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>
                              {currentRpe ? `RPE ${currentRpe}` : "RPE / Nota"}
                            </span>
                          </button>
                        </div>

                        {/* Collapsible RPE & Note */}
                        {extrasOpen && (
                          <div className="mt-2.5 space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-zinc-400">
                                Esfuerzo percibido (RPE):
                              </span>
                              <div className="flex gap-1">
                                {[7, 8, 9, 10].map((val) => (
                                  <button
                                    key={val}
                                    type="button"
                                    disabled={isDone}
                                    onClick={() =>
                                      setRpeByEx((prev) => ({
                                        ...prev,
                                        [ex.id]:
                                          prev[ex.id] === val ? null : val,
                                      }))
                                    }
                                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                                      currentRpe === val
                                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                                    }`}
                                  >
                                    {val}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <input
                              type="text"
                              disabled={isDone}
                              value={noteByEx[ex.id] || ""}
                              onChange={(e) =>
                                setNoteByEx((prev) => ({
                                  ...prev,
                                  [ex.id]: e.target.value,
                                }))
                              }
                              placeholder="Nota para tu entrenador (ej: subí cómodo, molestia leve...)"
                              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                            />
                          </div>
                        )}

                        {/* Inline Expandable 3D Viewer (stays open independently until user hides it) */}
                        {is3dOpen && activeMedia && (
                          <div className="mt-3 pt-3 border-t border-[#24272E] space-y-2.5">
                            <ExerciseMediaPreview
                              key={`${ex.id}-${activeMedia.id}`}
                              name={displayName}
                              imageStartUrl={activeMedia.image_start_url}
                              imageEndUrl={activeMedia.image_end_url}
                              gifUrl={activeMedia.gif_url}
                              model3dId={activeMedia.model_3d_id}
                              model3dMuscles={activeMedia.model_3d_muscles}
                              model3dMistakes={activeMedia.model_3d_mistakes}
                              initialSex={
                                profile.sex === "femenino" ? "female" : "male"
                              }
                            />
                            {activeMedia.instructions && (
                              <div className="rounded-xl border border-[#24272E] bg-[#0B0C0E]/85 p-3 text-xs text-zinc-300 leading-relaxed">
                                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#E6C76B]">
                                  Cómo ejecutarlo
                                </p>
                                <p>{activeMedia.instructions}</p>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleInline3d(ex.id)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#24272E] bg-[#0B0C0E]/90 py-2 text-[11px] font-bold text-[#A2A8B4] hover:border-[#E6C76B]/50 hover:text-[#F4F2ED] transition"
                            >
                              <ChevronDown className="h-3.5 w-3.5 rotate-180" />
                              <span>
                                Ocultar{" "}
                                {activeMedia.model_3d_id
                                  ? "técnica 3D"
                                  : "animación"}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Optional End-of-Day Finishers: Abdominales & Cardio (always available after circuits) */}
            {activeRoutine && (
              <section id="cierre-opcional" className="space-y-3 pt-2">
                <div className="flex items-center justify-between px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Cierre al final del entrenamiento
                  </p>
                  <span className="text-[10px] text-zinc-500">
                    {allBlocksCompleted
                      ? "Circuitos listos · Opcional"
                      : "Opcional"}
                  </span>
                </div>

                {activeRoutine.finisher_abs ? (
                  <div className="rounded-3xl border border-amber-400/35 bg-zinc-900/80 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400 border border-amber-400/35">
                          <Flame className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            Abdominales al final
                          </h3>
                          <p className="text-[11px] text-zinc-400">
                            {activeRoutine.finisher_abs.rounds} vueltas ·
                            Descanso {activeRoutine.finisher_abs.rest_seconds}s
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                        Opcional
                      </span>
                    </div>

                    {activeRoutine.finisher_abs.exercises.length === 0 ? (
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-zinc-400">
                          Circuito libre de abdominales al cierre.
                        </p>
                        <button
                          type="button"
                          disabled={freeAbsDone || savingAbsId === "free-abs"}
                          onClick={handleCompleteFreeAbs}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            freeAbsDone
                              ? "border border-emerald-400/60 bg-emerald-500 text-white"
                              : "bg-amber-400 text-zinc-950 hover:bg-amber-300"
                          }`}
                        >
                          {savingAbsId === "free-abs" ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Check className="h-4 w-4" />
                          )}
                          <span>
                            {freeAbsDone ? "Abs listos ✓" : "Marcar Abs ✓"}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activeRoutine.finisher_abs.exercises.map((absEx) => {
                          const done = Boolean(completedAbsMap[absEx.id]);
                          const saving = savingAbsId === absEx.id;
                          const abs3dKey = `abs:${absEx.id}`;
                          const isAbs3dOpen = !collapsed3dMap[abs3dKey];
                          const mediaItem = absEx.exercise_id
                            ? catalog.find((c) => c.id === absEx.exercise_id)
                            : null;
                          return (
                            <div
                              key={absEx.id}
                              className={`rounded-2xl border p-3 transition ${
                                done
                                  ? "border-emerald-500/50 bg-emerald-950/25"
                                  : isAbs3dOpen
                                    ? "border-[#E6C76B]/55 bg-zinc-950/90"
                                    : "border-zinc-800 bg-zinc-950/80"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  {mediaItem && (
                                    <button
                                      type="button"
                                      onClick={() => toggleInline3d(abs3dKey)}
                                      className="shrink-0"
                                      title={
                                        isAbs3dOpen
                                          ? "Ocultar 3D"
                                          : "Ver técnica 3D debajo"
                                      }
                                    >
                                      <ExerciseMediaPreview
                                        name={absEx.exercise_name}
                                        imageStartUrl={
                                          mediaItem.image_start_url
                                        }
                                        imageEndUrl={mediaItem.image_end_url}
                                        gifUrl={mediaItem.gif_url}
                                        model3dId={mediaItem.model_3d_id}
                                        compact
                                      />
                                    </button>
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="truncate text-sm font-bold text-white">
                                        {absEx.exercise_name}
                                      </p>
                                      {mediaItem && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            toggleInline3d(abs3dKey)
                                          }
                                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                                            isAbs3dOpen
                                              ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                                              : "border-[#ff5a4e]/55 bg-[#ff5a4e]/15 text-[#ff867d]"
                                          }`}
                                        >
                                          <span>
                                            {isAbs3dOpen
                                              ? "Ocultar 3D"
                                              : "Ver 3D"}
                                          </span>
                                          <ChevronDown
                                            className={`h-3 w-3 transition-transform ${
                                              isAbs3dOpen ? "rotate-180" : ""
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-amber-300 font-semibold">
                                      {activeRoutine.finisher_abs!.rounds} ×{" "}
                                      {absEx.target_value}{" "}
                                      {absEx.metric === "seconds"
                                        ? "segundos"
                                        : "reps"}
                                    </p>
                                    {absEx.notes && (
                                      <p className="mt-0.5 text-[11px] text-zinc-400">
                                        {absEx.notes}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={done || saving}
                                  onClick={() =>
                                    handleCompleteAbsExercise(
                                      absEx,
                                      activeRoutine.finisher_abs!.rounds
                                    )
                                  }
                                  aria-label={`Completar ${absEx.exercise_name}`}
                                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 transition ${
                                    done
                                      ? "border-emerald-400 bg-emerald-500 text-white"
                                      : "border-amber-400/60 bg-amber-400/15 text-amber-300 hover:bg-amber-400 hover:text-zinc-950"
                                  }`}
                                >
                                  {saving ? (
                                    <Loader2 className="h-5 w-5 animate-spin" />
                                  ) : (
                                    <Check className="h-5 w-5 stroke-[2.75]" />
                                  )}
                                </button>
                              </div>

                              {isAbs3dOpen && mediaItem && (
                                <div className="mt-3 pt-3 border-t border-[#24272E] space-y-2">
                                  <ExerciseMediaPreview
                                    key={`${absEx.id}-${mediaItem.id}`}
                                    name={absEx.exercise_name}
                                    imageStartUrl={mediaItem.image_start_url}
                                    imageEndUrl={mediaItem.image_end_url}
                                    gifUrl={mediaItem.gif_url}
                                    model3dId={mediaItem.model_3d_id}
                                    model3dMuscles={mediaItem.model_3d_muscles}
                                    model3dMistakes={
                                      mediaItem.model_3d_mistakes
                                    }
                                    initialSex={
                                      profile.sex === "femenino"
                                        ? "female"
                                        : "male"
                                    }
                                  />
                                  <button
                                    type="button"
                                    onClick={() => toggleInline3d(abs3dKey)}
                                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#24272E] bg-[#0B0C0E]/90 py-1.5 text-[11px] font-bold text-[#A2A8B4] hover:text-white"
                                  >
                                    <ChevronDown className="h-3.5 w-3.5 rotate-180" />
                                    <span>Ocultar técnica 3D</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className={`rounded-3xl border p-4 transition ${
                      freeAbsDone
                        ? "border-emerald-500/50 bg-emerald-950/25"
                        : "border-amber-400/30 bg-zinc-900/75"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400 border border-amber-400/35">
                          <Flame className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            Abdominales al final
                          </h3>
                          <p className="text-[11px] text-zinc-400">
                            Opcional · Suma a tu meta semanal de Abs
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={freeAbsDone || savingAbsId === "free-abs"}
                        onClick={handleCompleteFreeAbs}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold transition ${
                          freeAbsDone
                            ? "border border-emerald-400/60 bg-emerald-500 text-white"
                            : "bg-amber-400 text-zinc-950 hover:bg-amber-300"
                        }`}
                      >
                        {savingAbsId === "free-abs" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        <span>
                          {freeAbsDone ? "Abs registrados ✓" : "Marcar Abs ✓"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <div
                  className={`rounded-3xl border p-4 space-y-3 transition ${
                    cardioDone
                      ? "border-emerald-500/50 bg-emerald-950/25"
                      : "border-sky-500/35 bg-zinc-900/80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/35">
                        <HeartPulse className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          Cardio ·{" "}
                          {
                            CARDIO_MODALITY_LABELS[
                              activeRoutine.finisher_cardio
                                ? activeRoutine.finisher_cardio.modality
                                : freeCardioModality
                            ]
                          }
                        </h3>
                        <p className="text-[11px] text-sky-300 font-semibold">
                          {activeRoutine.finisher_cardio
                            ? CARDIO_INTENSITY_META[
                                activeRoutine.finisher_cardio.intensity
                              ].label
                            : "Opcional · Suma a tu meta semanal de Cardio"}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold text-sky-300">
                      Opcional
                    </span>
                  </div>

                  {!activeRoutine.finisher_cardio && !cardioDone && (
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          "caminadora",
                          "escaladora",
                          "bicicleta",
                          "eliptica",
                        ] as CardioModality[]
                      ).map((mod) => (
                        <button
                          key={mod}
                          type="button"
                          onClick={() => setFreeCardioModality(mod)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                            freeCardioModality === mod
                              ? "border-sky-400 bg-sky-500/20 text-sky-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {mod === "caminadora"
                            ? "Caminadora"
                            : mod === "escaladora"
                              ? "Escaladora"
                              : mod === "bicicleta"
                                ? "Bicicleta"
                                : "Elíptica"}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeRoutine.finisher_cardio?.notes && (
                    <p className="rounded-xl border border-sky-500/20 bg-zinc-950/70 px-3 py-1.5 text-xs text-zinc-300">
                      Coach: {activeRoutine.finisher_cardio.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-950 p-1">
                      <button
                        type="button"
                        disabled={cardioDone || cardioMinutesInput <= 5}
                        onClick={() =>
                          setCardioMinutesInput((m) => Math.max(5, m - 5))
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <div className="px-2 text-center">
                        <span className="text-lg font-black text-white tabular-nums">
                          {cardioMinutesInput}
                        </span>
                        <span className="ml-1 text-xs text-zinc-400">min</span>
                      </div>
                      <button
                        type="button"
                        disabled={cardioDone || cardioMinutesInput >= 120}
                        onClick={() =>
                          setCardioMinutesInput((m) => Math.min(120, m + 5))
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={cardioDone || savingCardio}
                      onClick={handleCompleteCardioFinisher}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-bold transition ${
                        cardioDone
                          ? "border border-emerald-400/60 bg-emerald-500 text-white"
                          : "bg-sky-500 text-white hover:bg-sky-400"
                      }`}
                    >
                      {savingCardio ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      <span>
                        {cardioDone
                          ? "Cardio registrado ✓"
                          : "Marcar Cardio completado ✓"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Explicit Finish Workout button after optional Abs / Cardio */}
                <button
                  type="button"
                  onClick={handleFinalizeWorkout}
                  className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-bold transition ${
                    isActiveSessionCompleted
                      ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500 hover:text-zinc-950"
                      : "border-[#E6C76B]/55 bg-[#E6C76B]/14 text-[#E6C76B] hover:bg-[#E6C76B] hover:text-[#0B0C0E]"
                  }`}
                >
                  <Flag className="h-4 w-4" />
                  <span>
                    {isActiveSessionCompleted
                      ? "Sesión finalizada ✓ · Ver resumen"
                      : cardioDone || absFinisherCompleted
                        ? "Finalizar entrenamiento y ver resumen ✓"
                        : "Finalizar entrenamiento (o saltar cierre opcional)"}
                  </span>
                </button>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Post-Workout Summary Modal */}
      {showSummary && activeRoutine && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setShowSummary(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-emerald-500/40 bg-zinc-950 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                <Trophy className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-black text-white">
                ¡Sesión Completada!
              </h2>
              <p className="text-xs text-zinc-400">{activeRoutine.title}</p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
                <p className="text-[10px] uppercase text-zinc-500">Duración</p>
                <p className="mt-1 text-base font-black text-white tabular-nums">
                  {Math.floor(elapsedSeconds / 60)}:
                  {String(elapsedSeconds % 60).padStart(2, "0")}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
                <p className="text-[10px] uppercase text-zinc-500">Series</p>
                <p className="mt-1 text-base font-black text-emerald-400">
                  {sessionLogs.length}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
                <p className="text-[10px] uppercase text-zinc-500">Volumen</p>
                <p className="mt-1 text-base font-black text-sky-400">
                  {Math.round(kgToDisplay(totalSessionVolumeKg, unit))}{" "}
                  {unit}
                </p>
              </div>
            </div>

            {sessionPRs.length > 0 && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Trophy className="h-4 w-4" />
                  <span>Récords Personales hoy ({sessionPRs.length})</span>
                </p>
                {sessionPRs.map((pr) => (
                  <div
                    key={pr.exerciseName}
                    className="flex items-center justify-between text-xs text-amber-100"
                  >
                    <span className="truncate">{pr.exerciseName}</span>
                    <span className="shrink-0 font-bold">
                      {formatWeight(pr.weightKg, unit)} × {pr.reps}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowSummary(false)}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 py-3 text-xs font-semibold text-zinc-300"
              >
                Seguir editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSummary(false);
                  setActiveTab("progress");
                }}
                className="flex-1 rounded-xl bg-emerald-500 py-3 text-xs font-bold text-white hover:bg-emerald-400"
              >
                Ver Mi Progreso
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Swap Exercise Modal ("Máquina ocupada") */}
      {swapTargetEx && (() => {
        const equipCounts = new Map<EquipmentType, number>();
        for (const item of swapCandidates) {
          equipCounts.set(
            item.exercise.equipment,
            (equipCounts.get(item.exercise.equipment) || 0) + 1
          );
        }
        const availableEquips = Array.from(equipCounts.entries()).sort(
          (a, b) => b[1] - a[1]
        );
        const visibleSwaps =
          swapEquipFilter === "all"
            ? swapCandidates
            : swapCandidates.filter(
                (v) => v.exercise.equipment === swapEquipFilter
              );
        return (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
          onClick={() => setSwapTargetEx(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Variar ejercicio (mismo músculo, otro equipo)
                </h3>
                <p className="text-xs text-zinc-400">
                  Mantiene tu base de{" "}
                  {swapTargetEx.exercise?.muscle_group
                    ? MUSCLE_GROUP_LABELS[swapTargetEx.exercise.muscle_group]
                    : "este músculo"}{" "}
                  rotando el movimiento (ej. barra → mancuernas o máquina)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTargetEx(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {availableEquips.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto border-b border-zinc-800/80 bg-zinc-950/90 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setSwapEquipFilter("all")}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    swapEquipFilter === "all"
                      ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                  }`}
                >
                  Todos ({swapCandidates.length})
                </button>
                {availableEquips.map(([eq, count]) => (
                  <button
                    key={eq}
                    type="button"
                    onClick={() => setSwapEquipFilter(eq)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                      swapEquipFilter === eq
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
              {swappedExercises[swapTargetEx.id] && (
                <button
                  type="button"
                  onClick={() => {
                    const origLast =
                      getLastKnownWeightKg(
                        swapTargetEx.exercise_id,
                        swapTargetEx.exercise_name,
                        swapTargetEx.id
                      ) ??
                      swapTargetEx.suggested_weight_kg ??
                      0;
                    setSwappedExercises((prev) => {
                      const next = { ...prev };
                      delete next[swapTargetEx.id];
                      return next;
                    });
                    setWeightsKg((prev) => ({
                      ...prev,
                      [swapTargetEx.id]: origLast,
                    }));
                    setSwapTargetEx(null);
                  }}
                  className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 py-2 text-xs font-semibold text-amber-200"
                >
                  Restaurar base original: {swapTargetEx.exercise_name}
                </button>
              )}

              {visibleSwaps.map((variant) => {
                const variantLastKg = getLastKnownWeightKg(
                  variant.exercise.id,
                  variant.exercise.name
                );
                return (
                <button
                  key={variant.exercise.id}
                  type="button"
                  onClick={() => {
                    setSwappedExercises((prev) => ({
                      ...prev,
                      [swapTargetEx.id]: variant.exercise,
                    }));
                    setWeightsKg((prev) => ({
                      ...prev,
                      [swapTargetEx.id]: variantLastKg ?? 0,
                    }));
                    setSwapTargetEx(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                    variant.tier === "exact_other_equip"
                      ? "border-amber-400/40 bg-amber-400/5 hover:border-amber-400"
                      : "border-zinc-800 bg-zinc-900/70 hover:border-emerald-500/50"
                  }`}
                >
                  <ExerciseMediaPreview
                    name={variant.exercise.name}
                    imageStartUrl={variant.exercise.image_start_url}
                    imageEndUrl={variant.exercise.image_end_url}
                    gifUrl={variant.exercise.gif_url}
                    model3dId={variant.exercise.model_3d_id}
                    model3dMuscles={variant.exercise.model_3d_muscles}
                    initialSex={profile.sex === "femenino" ? "female" : "male"}
                    compact
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {variant.exercise.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`rounded-md px-2 py-0.5 font-bold ${
                          variant.tier === "exact_other_equip"
                            ? "bg-amber-400/20 text-amber-300 border border-amber-400/40"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {variant.tier === "exact_other_equip" ? "★ " : ""}
                        {variant.badgeLabel}
                      </span>
                      <span className="rounded-md bg-zinc-950 border border-zinc-800 px-2 py-0.5 text-zinc-400">
                        {EQUIPMENT_LABELS[variant.exercise.equipment]}
                      </span>
                      {variantLastKg !== null && (
                        <span className="rounded-md bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 font-semibold text-emerald-300">
                          Último: {formatWeight(variantLastKg, unit)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
                );
              })}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Plate Calculator Modal */}
      {plateCalcTarget !== null && (
        <PlateCalculatorModal
          open={plateCalcTarget !== null}
          initialWeight={plateCalcTarget.weight}
          unit={plateCalcTarget.unit}
          onClose={() => setPlateCalcTarget(null)}
        />
      )}

      {/* Warm-up Calculator Modal */}
      {warmupTarget && (
        <WarmupCalculatorModal
          open={Boolean(warmupTarget)}
          exerciseName={warmupTarget.name}
          workingWeightDisplay={warmupTarget.weightDisplay}
          unit={warmupTarget.unit}
          onClose={() => setWarmupTarget(null)}
        />
      )}

      {/* Inline Exercise History Modal (last 5 sessions) */}
      {historyExerciseName && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setHistoryExerciseName(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Últimas 5 sesiones
                  </h3>
                  <p className="text-xs text-zinc-400">{historyExerciseName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryExerciseName(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const hist = getExerciseHistorySessions(
                visibleLogsForHistory,
                historyExerciseName,
                5
              );
              if (hist.length === 0) {
                return (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    Todavía no hay sesiones guardadas de este ejercicio.
                  </p>
                );
              }
              return (
                <div className="space-y-3">
                  {hist.map((session) => (
                    <div
                      key={session.dateIso}
                      className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-white">
                          {session.dateLabel}
                        </span>
                        <span className="rounded-md bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Máx: {formatWeight(session.maxWeightKg, unit)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {session.sets.map((s, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between text-xs text-zinc-300"
                          >
                            <span className="text-zinc-500">Vuelta {s.round}</span>
                            <span className="font-semibold text-white">
                              {formatWeight(s.weightKg, unit)} × {s.reps} reps
                              {s.rpe ? ` · RPE ${s.rpe}` : ""}
                            </span>
                          </div>
                        ))}
                        {session.sets.find((s) => s.notes)?.notes && (
                          <p className="pt-1 text-[11px] italic text-zinc-400">
                            “{session.sets.find((s) => s.notes)?.notes}”
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Exercise Photo / GIF Modal */}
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
              initialSex={profile.sex === "femenino" ? "female" : "male"}
            />
            {previewExercise.instructions && (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 text-xs text-zinc-300 leading-relaxed">
                {previewExercise.instructions}
              </p>
            )}
          </div>
        </div>
      )}
      {/* Floating Undo Toast for "Todo el circuito (3/3)" */}
      {circuitUndoBatch && (
        <div className="fixed inset-x-3 bottom-4 z-50 mx-auto max-w-md">
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-emerald-400/60 bg-[#0B1F19]/95 px-3.5 py-3 shadow-[0_14px_38px_rgba(0,0,0,0.75)] backdrop-blur-md">
            <p className="text-xs font-bold text-emerald-100 leading-snug">
              {circuitUndoBatch.message}
            </p>
            <button
              type="button"
              disabled={undoingCircuitBatch}
              onClick={handleUndoWholeCircuit}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-white/20 active:scale-95 disabled:opacity-60 transition"
            >
              {undoingCircuitBatch ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Undo2 className="h-3.5 w-3.5" />
              )}
              <span>Deshacer</span>
            </button>
          </div>
        </div>
      )}

      {/* Student Initial Onboarding / Profile Editor Modal */}
      <StudentOnboardingModal
        open={needsOnboarding || editOnboardingOpen}
        profile={profile}
        canClose={!needsOnboarding}
        onClose={() => setEditOnboardingOpen(false)}
        onSaved={async () => {
          await refreshProfile();
          await loadData();
        }}
      />
    </AppShell>
  );
}
