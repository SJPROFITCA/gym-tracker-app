"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Dumbbell,
  Flame,
  FlaskConical,
  HeartPulse,
  Loader2,
  Lock,
  Moon,
  RotateCcw,
  Send,
  Shield,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Trash2,
  TrendingUp,
  Utensils,
  Watch,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  computeKarvonenZone2,
  LAB_DAYS_META,
  type DailyAuditResponse,
  type MealSlot,
  type NutritionResponse,
  type PlanEquipment,
  type PlanGoal,
  type PlanMode,
  type PlanResponse,
  type WeeklyAuditResponse,
} from "@/lib/andresLabSchemas";
import { computeWeeklySummary } from "@/lib/weeklySummary";
import { AndresMobility3DPanel } from "@/components/student/AndresMobility3DPanel";
import type {
  ExerciseCatalogItem,
  HealthMetric,
  MuscleGroup,
  Profile,
  WorkoutLog,
} from "@/types/database";

interface AndresLabPanelProps {
  profile: Profile;
  logs: WorkoutLog[];
  healthMetrics: HealthMetric[];
  catalog: ExerciseCatalogItem[];
  onGoToHealthTab: () => void;
  onReloadData: () => Promise<void>;
}

interface DailyNutritionEntry {
  id: string;
  dateKey: string;
  meal_slot: MealSlot;
  description: string;
  protein_min_g: number;
  protein_max_g: number;
  fiber_min_g: number;
  fiber_max_g: number;
  carbs_min_g: number;
  carbs_max_g: number;
  sat_fat_pct_est: number;
  sodium_min_mg: number;
  sodium_max_mg: number;
  verdict: NutritionResponse;
}

interface SavedLabPlan {
  id: string;
  createdAt: string;
  plan: PlanResponse;
  loadedToGym: boolean;
}

const NUTRITION_STORAGE_KEY = "hypro_andres_lab_nutrition_v1";
const PLANS_STORAGE_KEY = "hypro_andres_lab_plans_v1";

const MEAL_SLOTS: { id: MealSlot; label: string }[] = [
  { id: "desayuno", label: "Desayuno" },
  { id: "almuerzo", label: "Almuerzo" },
  { id: "merienda", label: "Merienda" },
  { id: "batido", label: "Batido" },
  { id: "cena", label: "Cena" },
];

const MUSCLE_OPTIONS: { label: string; group: MuscleGroup }[] = [
  { label: "Piernas", group: "piernas" },
  { label: "Glúteos", group: "gluteos" },
  { label: "Core / Abs", group: "core" },
  { label: "Pecho", group: "pecho" },
  { label: "Espalda", group: "espalda" },
  { label: "Hombros", group: "hombros" },
  { label: "Bíceps", group: "biceps" },
  { label: "Tríceps", group: "triceps" },
];

function getLocalDateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getMondayBasedTodayIdx(d: Date = new Date()): number {
  const jsDay = d.getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
}

async function compressImageToBase64(
  file: File,
  maxWidth = 820
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Imagen no compatible"));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas no disponible"));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ base64, mimeType: "image/jpeg", previewUrl: dataUrl });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const SHOPPING_STORAGE_KEY = "hypro_andres_shopping_v1";

const ANDRES_SHOPPING_GROUPS: Array<{
  title: string;
  accent: string;
  items: Array<{ id: string; label: string; note: string }>;
}> = [
  {
    title: "Proteínas base (500 g crudos / día)",
    accent: "text-[#E6C76B]",
    items: [
      { id: "pechuga", label: "Pechuga de pollo milanesa", note: "Ideal para almuerzo o cenas ligeras" },
      { id: "solomo", label: "Solomo magro (bistec)", note: "Mejor en almuerzo (1–2 pm)" },
      { id: "cerdo", label: "Pulpa de cerdo magra", note: "Mejor en almuerzo" },
      { id: "molida1", label: "Carne molida de primera", note: "Evitar de segunda por exceso de grasa saturada" },
      { id: "huevos", label: "Huevos + claras (o apartar yemas)", note: "Para hacer 3 enteros + 4 claras en la mañana" },
      { id: "cenaligera", label: "Atún / pescado blanco / yogur griego", note: "Proteína rápida de digerir para cenas 9–10 pm" },
    ],
  },
  {
    title: "Vegetales (fibra real · meta 30 g/día)",
    accent: "text-emerald-300",
    items: [
      { id: "vainitas", label: "Vainitas", note: "Almuerzo y/o cena al vapor o salteadas" },
      { id: "espinacas", label: "Espinacas frescas", note: "Salteadas con huevos AM + almuerzo/cena" },
      { id: "otrosveg", label: "Brócoli / pepino / tomate / calabacín", note: "Para variar ensalada diaria" },
    ],
  },
  {
    title: "Carbohidratos limpios (200 g cocidos)",
    accent: "text-sky-300",
    items: [
      { id: "platano", label: "Plátano maduro", note: "Plancha / horno / airfryer (potasio + fibra)" },
      { id: "papa", label: "Papa", note: "Alta saciedad · ideal almuerzo y cena suave" },
      { id: "arroz", label: "Arroz", note: "Alternativa para días de más volumen" },
      { id: "avena", label: "Avena en hojuelas", note: "Pre-entreno 5:15 am (60–90 min antes) o desayuno" },
      { id: "harina", label: "Harina de maíz (arepa)", note: "1 arepa mediana (~60–70 g) en desayuno post-entreno" },
    ],
  },
  {
    title: "Frutas y grasas buenas",
    accent: "text-amber-300",
    items: [
      { id: "cambur", label: "Cambures (bananas)", note: "Pre-entreno rápido 5:45 am (digiere en 25–40 min) o pre-cardio" },
      { id: "frutas", label: "Manzana / kiwi / piña / lechosa", note: "1–2 frutas al día (kiwi ayuda al sueño)" },
      { id: "aguacate", label: "Aguacate", note: "¼–½ unidad en desayuno o cena" },
      { id: "nueces", label: "Nueces o almendras", note: "10–12 unidades en merienda" },
      { id: "aceite", label: "Aceite de oliva extra virgen", note: "Poco para cocinar + 1 cdita crudo en ensalada" },
      { id: "queso", label: "Queso blanco fresco / paisa ligero", note: "1–2 rebanadas si haces arepa" },
    ],
  },
];

export function AndresLabPanel({
  profile,
  logs,
  healthMetrics,
  catalog,
  onGoToHealthTab,
  onReloadData,
}: AndresLabPanelProps) {
  const [view, setView] = useState<
    "home" | "planner" | "auditor" | "mealplan" | "mobility"
  >("home");
  const [mealPlanTab, setMealPlanTab] = useState<
    "day" | "shopping" | "digestion"
  >("day");
  const [checkedShopping, setCheckedShopping] = useState<
    Record<string, boolean>
  >({});
  const [auditTab, setAuditTab] = useState<
    "daily" | "weekly" | "cardio" | "nutrition"
  >("daily");
  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [showWatchHelp, setShowWatchHelp] = useState(false);
  const [showWatchHistory, setShowWatchHistory] = useState(true);
  const [copiedSyncField, setCopiedSyncField] = useState<"url" | "token" | null>(
    null
  );
  const [syncOrigin, setSyncOrigin] = useState(
    "https://gym-tracker-app-bice.vercel.app"
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSyncOrigin(window.location.origin);
      try {
        const raw = window.localStorage.getItem(SHOPPING_STORAGE_KEY);
        if (raw) setCheckedShopping(JSON.parse(raw));
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  function toggleShoppingItem(id: string) {
    setCheckedShopping((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem(SHOPPING_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function resetShoppingList() {
    setCheckedShopping({});
    try {
      window.localStorage.removeItem(SHOPPING_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  async function copySyncText(text: string, field: "url" | "token") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSyncField(field);
      setTimeout(() => setCopiedSyncField(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  // ---------------- Apple Watch live biometrics + 30d/365d trends ----------------
  const latestBio = useMemo(() => {
    const findVal = <K extends keyof HealthMetric>(key: K) => {
      for (const h of healthMetrics) {
        if (h[key] !== null && h[key] !== undefined) return h[key];
      }
      return null;
    };
    const avgOf = (vals: number[]) =>
      vals.length > 0
        ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
        : null;

    const last30 = healthMetrics.slice(0, 30);
    const last14Asc = [...healthMetrics.slice(0, 14)].reverse();

    const sleep30 = last30
      .map((h) => h.sleep_hours)
      .filter((v): v is number => v !== null && v !== undefined && v >= 3.5);
    const rhr30 = last30
      .map((h) => h.resting_heart_rate)
      .filter((v): v is number => v !== null && v !== undefined);
    const hrv30 = last30
      .map((h) => h.hrv_ms)
      .filter((v): v is number => v !== null && v !== undefined);
    const steps30 = last30
      .map((h) => h.steps)
      .filter((v): v is number => v !== null && v !== undefined);

    const allWeights = healthMetrics
      .map((h) => h.weight_kg)
      .filter((v): v is number => v !== null && v !== undefined && v > 40 && v < 150);
    const allFats = healthMetrics
      .map((h) => h.body_fat_pct)
      .filter((v): v is number => v !== null && v !== undefined && v > 5 && v < 50);
    const allLeans = healthMetrics
      .map((h) => h.muscle_mass_kg)
      .filter((v): v is number => v !== null && v !== undefined && v > 25 && v < 100);
    const allVo2 = healthMetrics
      .map((h) => h.vo2_max)
      .filter((v): v is number => v !== null && v !== undefined);

    const sleepHours = findVal("sleep_hours") as number | null;
    const restingHr = findVal("resting_heart_rate") as number | null;
    const hrvMs = findVal("hrv_ms") as number | null;
    const weightKg = findVal("weight_kg") as number | null;
    const bodyFatPct = findVal("body_fat_pct") as number | null;
    const muscleMassKg = findVal("muscle_mass_kg") as number | null;
    const vo2Max = findVal("vo2_max") as number | null;
    const steps = findVal("steps") as number | null;
    const activeKcal = findVal("active_energy_kcal") as number | null;

    const avgSleep30 = avgOf(sleep30);
    const avgRhr30 = avgOf(rhr30);
    const avgHrv30 = avgOf(hrv30);
    const avgSteps30 =
      steps30.length > 0
        ? Math.round(steps30.reduce((a, b) => a + b, 0) / steps30.length)
        : null;
    const pctUnder6h30 =
      sleep30.length > 0
        ? Math.round(
            (sleep30.filter((h) => h < 6).length / sleep30.length) * 100
          )
        : null;
    const avgVo2Year = avgOf(allVo2);
    const peakWeightYear = allWeights.length > 0 ? Math.max(...allWeights) : null;
    const peakFatYear = allFats.length > 0 ? Math.max(...allFats) : null;
    const peakLeanYear = allLeans.length > 0 ? Math.max(...allLeans) : null;

    // Simple evidence-based readiness status vs personal 30d baseline
    let readinessLabel: "Óptima" | "Moderada" | "Fatiga" | "Sin datos" =
      "Sin datos";
    let readinessTone: "emerald" | "amber" | "rose" | "zinc" = "zinc";
    if (hrvMs !== null || sleepHours !== null || restingHr !== null) {
      let score = 0;
      if (sleepHours !== null) score += sleepHours >= 7 ? 2 : sleepHours >= 6 ? 1 : -1;
      if (hrvMs !== null && avgHrv30 !== null) {
        score += hrvMs >= avgHrv30 ? 2 : hrvMs >= avgHrv30 * 0.8 ? 0 : -2;
      }
      if (restingHr !== null && avgRhr30 !== null) {
        score += restingHr <= avgRhr30 ? 1 : restingHr <= avgRhr30 + 4 ? 0 : -1;
      }
      if (score >= 3) {
        readinessLabel = "Óptima";
        readinessTone = "emerald";
      } else if (score >= 0) {
        readinessLabel = "Moderada";
        readinessTone = "amber";
      } else {
        readinessLabel = "Fatiga";
        readinessTone = "rose";
      }
    }

    return {
      totalDays: healthMetrics.length,
      sleepHours,
      restingHr,
      hrvMs,
      weightKg,
      bodyFatPct,
      muscleMassKg,
      vo2Max,
      steps,
      activeKcal,
      lastMeasuredAt: healthMetrics[0]?.measured_at ?? null,
      avgSleep30,
      avgRhr30,
      avgHrv30,
      avgSteps30,
      pctUnder6h30,
      avgVo2Year,
      peakWeightYear,
      peakFatYear,
      peakLeanYear,
      readinessLabel,
      readinessTone,
      last14Asc,
    };
  }, [healthMetrics]);

  // ---------------- Weekly history context for smart suggestions ----------------
  const weeklyContext = useMemo(() => {
    if (!nowDate) return null;
    const summary = computeWeeklySummary(logs, catalog, nowDate);
    const catalogById = new Map<string, MuscleGroup>();
    for (const c of catalog) catalogById.set(c.id, c.muscle_group);

    // Count sets per MuscleGroup in current week (Mon..Sun)
    const jsDay = nowDate.getDay();
    const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() + diffToMon
    );
    const mondayMs = monday.getTime();

    const setsByGroup: Record<string, number> = {};
    for (const l of logs) {
      if (!l.completed) continue;
      if (new Date(l.performed_at).getTime() < mondayMs) continue;
      const mg = l.exercise_id ? catalogById.get(l.exercise_id) : null;
      if (mg) setsByGroup[mg] = (setsByGroup[mg] || 0) + 1;
    }

    const trainedDayIndices = summary.days
      .filter((d) => d.gymDone)
      .map((d) => d.index);

    // Smart muscle suggestion: prioritize muscles with 0 sets (esp. Piernas/Core/Hombros)
    const pendingOptions = MUSCLE_OPTIONS.filter(
      (m) => (setsByGroup[m.group] || 0) < 10
    ).sort((a, b) => (setsByGroup[a.group] || 0) - (setsByGroup[b.group] || 0));

    const suggestedLabels = pendingOptions.slice(0, 2).map((m) => m.label);
    return {
      summary,
      setsByGroup,
      trainedDayIndices,
      suggestedLabels:
        suggestedLabels.length > 0 ? suggestedLabels : ["Piernas", "Core / Abs"],
    };
  }, [nowDate, logs, catalog]);

  // ---------------- Planner (Button 1) state ----------------
  const [planStep, setPlanStep] = useState<1 | 2 | 3 | 4>(1);
  const [planMode, setPlanMode] = useState<PlanMode>("rest");
  const [selectedDayIndices, setSelectedDayIndices] = useState<number[]>([2, 3, 4]);
  const [equipment, setEquipment] = useState<PlanEquipment>("gym_completo");
  const [selectedMuscles, setSelectedMuscles] = useState<string[]>([
    "Piernas",
    "Core / Abs",
  ]);
  const [goal, setGoal] = useState<PlanGoal>("hipertrofia");
  const [supersets, setSupersets] = useState(false);
  const [doubleSessionAmPm, setDoubleSessionAmPm] = useState(true);
  const [energyLevel, setEnergyLevel] = useState(8);
  const [stressLevel, setStressLevel] = useState(4);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState<PlanResponse | null>(null);
  const [planEngineTag, setPlanEngineTag] = useState<string>("");
  const [planError, setPlanError] = useState<string | null>(null);
  const [loadingToGym, setLoadingToGym] = useState(false);
  const [planActionMsg, setPlanActionMsg] = useState<string | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedLabPlan[]>([]);

  // ---------------- Auditor Daily (Button 2A) state ----------------
  const [dailyDateKey, setDailyDateKey] = useState<string>("");
  const [dailySrpe, setDailySrpe] = useState<number>(8);
  const [dailyCardioTiming, setDailyCardioTiming] = useState<
    "none" | "post_same_session" | "am_pm_separated" | "before_strength"
  >("post_same_session");
  const [loadingDailyAudit, setLoadingDailyAudit] = useState(false);
  const [dailyAudit, setDailyAudit] = useState<DailyAuditResponse | null>(null);
  const [dailyEngineTag, setDailyEngineTag] = useState<string>("");
  const [dailyError, setDailyError] = useState<string | null>(null);

  // ---------------- Auditor Weekly (Button 2B) state ----------------
  const [loadingWeeklyAudit, setLoadingWeeklyAudit] = useState(false);
  const [weeklyAudit, setWeeklyAudit] = useState<WeeklyAuditResponse | null>(null);
  const [weeklyEngineTag, setWeeklyEngineTag] = useState<string>("");
  const [weeklyError, setWeeklyError] = useState<string | null>(null);

  // ---------------- Cardio Z2 Karvonen (Button 2C) state ----------------
  const [trainedStrengthAM, setTrainedStrengthAM] = useState(true);
  const [heavyLegsToday, setHeavyLegsToday] = useState(false);
  const [customRhr, setCustomRhr] = useState<number>(58);
  const [customAge, setCustomAge] = useState<number>(34);

  // ---------------- Critical Nutrition (Button 2D) state ----------------
  const [mealSlot, setMealSlot] = useState<MealSlot>("almuerzo");
  const [nutGoalMode, setNutGoalMode] = useState<
    "fuerza_hipertrofia" | "deficit_magro" | "salud_general"
  >("fuerza_hipertrofia");
  const [mealInput, setMealInput] = useState("");
  const [mealPhoto, setMealPhoto] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [pendingFollowUpMeal, setPendingFollowUpMeal] = useState<string | null>(
    null
  );
  const [pendingQuestions, setPendingQuestions] = useState<string[]>([]);
  const [pendingQuickReplies, setPendingQuickReplies] = useState<string[]>([]);
  const [followUpInput, setFollowUpInput] = useState("");
  const [loadingNutrition, setLoadingNutrition] = useState(false);
  const [latestVerdict, setLatestVerdict] = useState<NutritionResponse | null>(
    null
  );
  const [nutEngineTag, setNutEngineTag] = useState<string>("");
  const [nutError, setNutError] = useState<string | null>(null);
  const [dailyMeals, setDailyMeals] = useState<DailyNutritionEntry[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Client-side mount hydration (avoid prerender new Date() issues in Next 16)
  useEffect(() => {
    const now = new Date();
    setNowDate(now);
    const todayIdx = getMondayBasedTodayIdx(now);
    // Default "rest" mode = remaining Mon-Fri days from today onwards
    const rem: number[] = [];
    for (let i = todayIdx; i <= 4; i++) rem.push(i);
    setSelectedDayIndices(rem.length > 0 ? rem : [todayIdx]);

    // Load saved Lab drafts & today's meals from localStorage
    try {
      const rawPlans = window.localStorage.getItem(PLANS_STORAGE_KEY);
      if (rawPlans) setSavedPlans(JSON.parse(rawPlans) as SavedLabPlan[]);
    } catch {
      // ignore
    }
    try {
      const rawNut = window.localStorage.getItem(NUTRITION_STORAGE_KEY);
      if (rawNut) {
        const all = JSON.parse(rawNut) as DailyNutritionEntry[];
        const todayKey = getLocalDateKey(now);
        setDailyMeals(all.filter((m) => m.dateKey === todayKey));
      }
    } catch {
      // ignore
    }
  }, []);

  // Sync Karvonen defaults from Apple Watch + Profile
  useEffect(() => {
    if (latestBio.restingHr) setCustomRhr(Math.round(latestBio.restingHr));
    if (profile.age) setCustomAge(profile.age);
  }, [latestBio.restingHr, profile.age]);

  // Pre-fill suggested muscles once weeklyContext loads
  useEffect(() => {
    if (weeklyContext?.suggestedLabels.length) {
      setSelectedMuscles(weeklyContext.suggestedLabels);
    }
  }, [weeklyContext?.suggestedLabels.join(",")]);

  // Available logged training dates for Daily Auditor
  const availableLoggedDates = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      if (!l.completed) continue;
      const d = new Date(l.performed_at);
      if (!Number.isNaN(d.getTime())) set.add(getLocalDateKey(d));
    }
    return Array.from(set).sort().reverse().slice(0, 10);
  }, [logs]);

  useEffect(() => {
    if (!dailyDateKey && availableLoggedDates.length > 0) {
      setDailyDateKey(availableLoggedDates[0]);
    }
  }, [availableLoggedDates, dailyDateKey]);

  const todayIdx = nowDate ? getMondayBasedTodayIdx(nowDate) : 0;
  const todayMeta = LAB_DAYS_META[todayIdx] || LAB_DAYS_META[0];
  const remainingLVCount = Math.max(0, 5 - todayIdx);

  function handleSelectPlanMode(nextMode: PlanMode) {
    setPlanMode(nextMode);
    if (nextMode === "single") {
      setSelectedDayIndices([todayIdx]);
    } else if (nextMode === "rest") {
      const rem: number[] = [];
      for (let i = todayIdx; i <= 4; i++) rem.push(i);
      setSelectedDayIndices(rem.length > 0 ? rem : [todayIdx]);
    } else {
      setSelectedDayIndices([0, 1, 2, 3, 4]);
    }
  }

  function toggleDayChoice(idx: number) {
    if (planMode !== "next" && idx < todayIdx) return;
    if (planMode === "single") {
      setSelectedDayIndices([idx]);
      return;
    }
    setSelectedDayIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.length > 1 ? prev.filter((d) => d !== idx) : prev;
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  }

  function toggleMuscleChoice(label: string) {
    setSelectedMuscles((prev) => {
      if (prev.includes(label)) {
        return prev.length > 1 ? prev.filter((m) => m !== label) : prev;
      }
      return [...prev, label];
    });
  }

  async function handleGeneratePlan() {
    setGeneratingPlan(true);
    setPlanError(null);
    setPlanActionMsg(null);
    try {
      const res = await fetch("/api/andres-lab/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: planMode,
          selectedDayIndices,
          todayIdx,
          equipment,
          goal,
          selectedMuscles,
          supersets,
          doubleSessionAmPm,
          readiness: {
            sleepHours: latestBio.sleepHours,
            stressLevel,
            energyLevel,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "No se pudo generar el plan");
      }
      setGeneratedPlan(json.plan as PlanResponse);
      setPlanEngineTag(
        json.engine === "gemini"
          ? `Gemini (${json.modelUsed})`
          : "Motor ACSM 2026 (sin GEMINI_API_KEY aún)"
      );
      setPlanStep(4);
    } catch (err) {
      setPlanError(
        err instanceof Error ? err.message : "Error al generar la planificación"
      );
    } finally {
      setGeneratingPlan(false);
    }
  }

  function savePlanDraftLocally(plan: PlanResponse, loadedToGym: boolean) {
    const entry: SavedLabPlan = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      plan,
      loadedToGym,
    };
    const next = [entry, ...savedPlans].slice(0, 8);
    setSavedPlans(next);
    try {
      window.localStorage.setItem(PLANS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  async function handleLoadPlanToModoGym() {
    if (!generatedPlan) return;
    setLoadingToGym(true);
    setPlanActionMsg(null);
    try {
      const supabase = createClient();
      let insertedDays = 0;

      for (const day of generatedPlan.days) {
        const { data: newR, error: rErr } = await supabase
          .from("routines")
          .insert({
            student_id: profile.id,
            trainer_id: profile.trainer_id,
            title: day.title,
            day_number: day.day_number,
            session_type: day.session_type,
            notes: `Generado en Laboratorio Andrés · ${generatedPlan.split_name}. ${day.cardio_recommendation}`,
            is_active: true,
            is_template: false,
          })
          .select("id")
          .single();

        if (rErr) throw rErr;

        for (let cIdx = 0; cIdx < day.circuits.length; cIdx++) {
          const circuit = day.circuits[cIdx];
          const { data: blk, error: bErr } = await supabase
            .from("routine_blocks")
            .insert({
              routine_id: newR.id,
              order_index: cIdx + 1,
              name: circuit.name,
              rounds: circuit.rounds,
              rest_seconds: circuit.rest_seconds,
              notes: `${circuit.rounds} series completas`,
            })
            .select("id")
            .single();
          if (bErr) throw bErr;

          const exRows = circuit.exercises.map((ex, eIdx) => {
            const matchedCatalog =
              (ex.catalog_id
                ? catalog.find((c) => c.id === ex.catalog_id)
                : null) ||
              catalog.find(
                (c) =>
                  c.name.toLowerCase() === ex.exercise_name.toLowerCase()
              ) ||
              null;
            return {
              block_id: blk.id,
              order_index: eIdx + 1,
              exercise_id: matchedCatalog?.id ?? null,
              exercise_name: ex.exercise_name,
              muscle_group: matchedCatalog?.muscle_group ?? ex.muscle_group,
              target_reps: Math.min(20, Math.max(8, ex.target_reps)),
              suggested_weight_kg: ex.suggested_weight_kg ?? null,
              weight_unit: ex.weight_unit,
              notes: ex.notes,
            };
          });
          const { error: eErr } = await supabase
            .from("block_exercises")
            .insert(exRows);
          if (eErr) throw eErr;
        }
        insertedDays += 1;
      }

      savePlanDraftLocally(generatedPlan, true);
      await onReloadData();
      setPlanActionMsg(
        `¡Listo! Se cargó ${insertedDays} día(s) directo a tu Modo Gym con visor 3D (tus rutinas con Rubén siguen intactas).`
      );
    } catch (err) {
      savePlanDraftLocally(generatedPlan, false);
      const rawMsg = err instanceof Error ? err.message : "";
      if (rawMsg.toLowerCase().includes("row-level security")) {
        setPlanActionMsg(
          "Guardado en borradores del Lab. Para activar la carga directa a Modo Gym mientras entrenas con Rubén, falta aplicar la migración SQL 20270101_andres_lab.sql en Supabase."
        );
      } else {
        setPlanActionMsg(
          `Guardado en borradores del Lab (${rawMsg || "error al insertar"}).`
        );
      }
    } finally {
      setLoadingToGym(false);
    }
  }

  async function handleRunDailyAudit() {
    setLoadingDailyAudit(true);
    setDailyError(null);
    try {
      const res = await fetch("/api/andres-lab/audit-daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey: dailyDateKey || undefined,
          sessionRpe: dailySrpe,
          cardioTiming: dailyCardioTiming,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "No se pudo auditar la sesión");
      }
      setDailyAudit(json.audit as DailyAuditResponse);
      setDailyEngineTag(
        json.engine === "gemini"
          ? `Gemini (${json.modelUsed})`
          : "Motor ACSM 2026 (sin GEMINI_API_KEY aún)"
      );
    } catch (err) {
      setDailyError(
        err instanceof Error ? err.message : "Error auditando sesión diaria"
      );
    } finally {
      setLoadingDailyAudit(false);
    }
  }

  async function handleRunWeeklyAudit() {
    setLoadingWeeklyAudit(true);
    setWeeklyError(null);
    try {
      const res = await fetch("/api/andres-lab/audit-weekly", {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "No se pudo auditar la semana");
      }
      setWeeklyAudit(json.audit as WeeklyAuditResponse);
      setWeeklyEngineTag(
        json.engine === "gemini"
          ? `Gemini (${json.modelUsed})`
          : "Motor ACSM 2026 (sin GEMINI_API_KEY aún)"
      );
    } catch (err) {
      setWeeklyError(
        err instanceof Error ? err.message : "Error auditando la semana"
      );
    } finally {
      setLoadingWeeklyAudit(false);
    }
  }

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToBase64(file);
      setMealPhoto(compressed);
    } catch (err) {
      setNutError(err instanceof Error ? err.message : "Error cargando foto");
    } finally {
      e.target.value = "";
    }
  }

  async function submitNutrition(followUpText?: string) {
    const baseMessage = pendingFollowUpMeal ?? mealInput.trim();
    if (!baseMessage && !mealPhoto) return;
    setLoadingNutrition(true);
    setNutError(null);
    try {
      const res = await fetch("/api/andres-lab/nutrition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealSlot,
          message: baseMessage || "Foto de comida subida",
          followUpAnswer: followUpText,
          imageBase64: mealPhoto?.base64 ?? null,
          imageMimeType: mealPhoto?.mimeType ?? null,
          goalMode: nutGoalMode,
          dailyLoggedMeals: dailyMeals.map((m) => ({
            meal_slot: m.meal_slot,
            description: m.description,
            protein_min_g: m.protein_min_g,
            protein_max_g: m.protein_max_g,
            fiber_min_g: m.fiber_min_g,
            fiber_max_g: m.fiber_max_g,
            sodium_min_mg: m.sodium_min_mg,
            sodium_max_mg: m.sodium_max_mg,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "No se pudo evaluar la comida");
      }
      const ev = json.evaluation as NutritionResponse;
      setNutEngineTag(
        json.engine === "gemini"
          ? `Gemini (${json.modelUsed})`
          : "Motor ISSN 2026 (sin GEMINI_API_KEY aún)"
      );

      if (ev.needs_followup && ev.followup_questions.length > 0) {
        setPendingFollowUpMeal(baseMessage || "Foto de comida");
        setPendingQuestions(ev.followup_questions);
        setPendingQuickReplies(ev.quick_reply_suggestions || []);
        setFollowUpInput("");
        return;
      }

      // Final verdict -> save into today's accumulator
      setLatestVerdict(ev);
      setPendingFollowUpMeal(null);
      setPendingQuestions([]);
      setPendingQuickReplies([]);
      setFollowUpInput("");
      setMealInput("");
      setMealPhoto(null);

      const todayKey = getLocalDateKey(nowDate || new Date());
      const newEntry: DailyNutritionEntry = {
        id: crypto.randomUUID(),
        dateKey: todayKey,
        meal_slot: mealSlot,
        description: ev.meal_summary || baseMessage,
        protein_min_g: ev.estimated_ranges.protein_min_g,
        protein_max_g: ev.estimated_ranges.protein_max_g,
        fiber_min_g: ev.estimated_ranges.fiber_min_g,
        fiber_max_g: ev.estimated_ranges.fiber_max_g,
        carbs_min_g: ev.estimated_ranges.carbs_min_g,
        carbs_max_g: ev.estimated_ranges.carbs_max_g,
        sat_fat_pct_est: ev.estimated_ranges.sat_fat_pct_est,
        sodium_min_mg: ev.estimated_ranges.sodium_min_mg,
        sodium_max_mg: ev.estimated_ranges.sodium_max_mg,
        verdict: ev,
      };
      const updated = [...dailyMeals, newEntry];
      setDailyMeals(updated);
      try {
        window.localStorage.setItem(
          NUTRITION_STORAGE_KEY,
          JSON.stringify(updated)
        );
      } catch {
        // ignore
      }
    } catch (err) {
      setNutError(
        err instanceof Error ? err.message : "Error en Nutrición Crítica"
      );
    } finally {
      setLoadingNutrition(false);
    }
  }

  function removeDailyMeal(id: string) {
    const next = dailyMeals.filter((m) => m.id !== id);
    setDailyMeals(next);
    try {
      window.localStorage.setItem(NUTRITION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  const karvonen = useMemo(
    () =>
      computeKarvonenZone2({
        age: customAge,
        restingHr: customRhr,
        trainedStrengthAM,
        heavyLegsToday,
      }),
    [customAge, customRhr, trainedStrengthAM, heavyLegsToday]
  );

  // Daily nutrition accumulated totals
  const dailyTotals = useMemo(() => {
    const weightKg = latestBio.weightKg ?? 80;
    const protMin = dailyMeals.reduce((s, m) => s + m.protein_min_g, 0);
    const protMax = dailyMeals.reduce((s, m) => s + m.protein_max_g, 0);
    const fibMin = dailyMeals.reduce((s, m) => s + m.fiber_min_g, 0);
    const fibMax = dailyMeals.reduce((s, m) => s + m.fiber_max_g, 0);
    const sodMin = dailyMeals.reduce((s, m) => s + m.sodium_min_mg, 0);
    const sodMax = dailyMeals.reduce((s, m) => s + m.sodium_max_mg, 0);
    const avgSatFat =
      dailyMeals.length > 0
        ? Math.round(
            dailyMeals.reduce((s, m) => s + m.sat_fat_pct_est, 0) /
              dailyMeals.length
          )
        : 0;
    const protTargetLow = Math.round(
      weightKg *
        (nutGoalMode === "deficit_magro"
          ? 1.9
          : nutGoalMode === "salud_general"
            ? 1.2
            : 1.6)
    );
    const protTargetHigh = Math.round(
      weightKg *
        (nutGoalMode === "deficit_magro"
          ? 2.8
          : nutGoalMode === "salud_general"
            ? 1.6
            : 2.2)
    );
    return {
      weightKg,
      protMin,
      protMax,
      fibMin,
      fibMax,
      sodMin,
      sodMax,
      avgSatFat,
      protTargetLow,
      protTargetHigh,
    };
  }, [dailyMeals, latestBio.weightKg, nutGoalMode]);

  return (
    <div className="space-y-4">
      {/* Apple Watch Live Biometrics Header + Expandable Real History Dashboard */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-1 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#F4F2ED]">
            <Watch className="h-3.5 w-3.5 text-[#E6C76B]" />
            <span>Apple Watch</span>
            {latestBio.totalDays > 0 && (
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300 tabular-nums">
                {latestBio.totalDays}d
              </span>
            )}
            <span className="rounded-full border border-[#E6C76B]/35 bg-[#E6C76B]/10 px-2 py-0.5 text-[9px] font-bold text-[#E6C76B]">
              <Lock className="mr-0.5 inline h-2.5 w-2.5" />
              Solo Andrés
            </span>
          </span>
          <div className="flex items-center gap-2">
            {latestBio.totalDays > 0 && (
              <button
                type="button"
                onClick={() => setShowWatchHistory((v) => !v)}
                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#E6C76B] hover:text-[#F0D98E]"
              >
                <span>{showWatchHistory ? "Ocultar historial" : "Ver historial"}</span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform ${
                    showWatchHistory ? "rotate-180" : ""
                  }`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowWatchHelp((v) => !v)}
              className="text-[10px] font-bold text-sky-300 hover:text-sky-200"
            >
              {latestBio.lastMeasuredAt ? "Sync iPhone ▾" : "Conectar iPhone ›"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-[#24272E] bg-[#131519] p-2.5 text-center">
          <div>
            <p className="text-[9px] font-bold uppercase text-[#A2A8B4]">
              Sueño
            </p>
            <p className="mt-0.5 text-xs font-black text-emerald-300 tabular-nums">
              {latestBio.sleepHours != null
                ? `${latestBio.sleepHours.toFixed(1)}h`
                : "—"}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase text-[#A2A8B4]">
              FC Rep.
            </p>
            <p className="mt-0.5 text-xs font-black text-white tabular-nums">
              {latestBio.restingHr != null ? `${latestBio.restingHr} lpm` : "—"}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase text-[#A2A8B4]">HRV</p>
            <p className="mt-0.5 text-xs font-black text-sky-300 tabular-nums">
              {latestBio.hrvMs != null ? `${Math.round(latestBio.hrvMs)} ms` : "—"}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase text-[#A2A8B4]">
              Peso
            </p>
            <p className="mt-0.5 text-xs font-black text-[#E6C76B] tabular-nums">
              {latestBio.weightKg != null
                ? `${Number(latestBio.weightKg).toFixed(1)} kg`
                : "—"}
            </p>
          </div>
        </div>

        {/* Full Real Apple Watch History & Trends Panel inside Lab */}
        {showWatchHistory && latestBio.totalDays > 0 && (
          <div className="rounded-2xl border border-[#24272E] bg-[#111318] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#E6C76B]">
                  Biometría Real Apple Watch · {latestBio.totalDays} días cargados
                </p>
                <p className="text-[10px] text-zinc-400">
                  Última lectura:{" "}
                  {latestBio.lastMeasuredAt
                    ? latestBio.lastMeasuredAt.slice(0, 10)
                    : "—"}
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                  latestBio.readinessTone === "emerald"
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                    : latestBio.readinessTone === "amber"
                      ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                      : latestBio.readinessTone === "rose"
                        ? "border-rose-400/50 bg-rose-500/15 text-rose-300"
                        : "border-zinc-700 bg-zinc-800 text-zinc-300"
                }`}
              >
                Readiness hoy: {latestBio.readinessLabel}
              </span>
            </div>

            {/* Extended Metrics Grid (Real 30d & 365d data) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
                <p className="text-[9px] font-bold uppercase text-zinc-500">
                  Grasa / Masa Magra
                </p>
                <p className="mt-0.5 font-black text-white tabular-nums">
                  {latestBio.bodyFatPct != null
                    ? `${latestBio.bodyFatPct.toFixed(1)}%`
                    : "—"}{" "}
                  ·{" "}
                  <span className="text-emerald-300">
                    {latestBio.muscleMassKg != null
                      ? `${latestBio.muscleMassKg.toFixed(1)} kg`
                      : "—"}
                  </span>
                </p>
                {latestBio.peakWeightYear != null &&
                  latestBio.weightKg != null &&
                  latestBio.peakWeightYear - latestBio.weightKg > 0.5 && (
                    <p className="text-[9px] text-emerald-400">
                      -{(latestBio.peakWeightYear - latestBio.weightKg).toFixed(1)} kg vs pico año
                    </p>
                  )}
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
                <p className="text-[9px] font-bold uppercase text-zinc-500">
                  VO2 Max
                </p>
                <p className="mt-0.5 font-black text-sky-300 tabular-nums">
                  {latestBio.vo2Max != null ? latestBio.vo2Max.toFixed(1) : "—"}
                  {latestBio.avgVo2Year != null && (
                    <span className="ml-1 text-[10px] font-semibold text-zinc-400">
                      (año {latestBio.avgVo2Year.toFixed(1)})
                    </span>
                  )}
                </p>
                <p className="text-[9px] text-zinc-500">
                  Meta Z2: {karvonen.z2Low}–{karvonen.z2High} lpm
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
                <p className="text-[9px] font-bold uppercase text-zinc-500">
                  Sueño 30d
                </p>
                <p className="mt-0.5 font-black text-white tabular-nums">
                  {latestBio.avgSleep30 != null
                    ? `${latestBio.avgSleep30.toFixed(1)}h prom.`
                    : "—"}
                </p>
                <p className="text-[9px] text-amber-300">
                  {latestBio.pctUnder6h30 != null
                    ? `${latestBio.pctUnder6h30}% noches < 6h`
                    : "Meta ≥ 7.0h"}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2">
                <p className="text-[9px] font-bold uppercase text-zinc-500">
                  Basal 30d
                </p>
                <p className="mt-0.5 font-black text-white tabular-nums">
                  {latestBio.avgHrv30 != null
                    ? `${Math.round(latestBio.avgHrv30)} ms`
                    : "—"}{" "}
                  ·{" "}
                  {latestBio.avgRhr30 != null
                    ? `${Math.round(latestBio.avgRhr30)} lpm`
                    : "—"}
                </p>
                <p className="text-[9px] text-zinc-400">
                  Pasos:{" "}
                  {latestBio.avgSteps30 != null
                    ? `${latestBio.avgSteps30.toLocaleString()}/d`
                    : "—"}
                </p>
              </div>
            </div>

            {/* 14-Day Compact Real Bars: Sleep & HRV */}
            {latestBio.last14Asc.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-zinc-800/70 bg-zinc-950/60 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[10px]">
                    <span className="inline-flex items-center gap-1 font-bold text-zinc-300">
                      <Moon className="h-3 w-3 text-emerald-300" />
                      Sueño (14d)
                    </span>
                    <span className="text-[9px] text-zinc-500">Meta 7h</span>
                  </div>
                  <div className="flex h-11 items-end gap-1">
                    {latestBio.last14Asc.map((h) => {
                      const val = h.sleep_hours ?? 0;
                      const pct = Math.min(100, Math.round((val / 9) * 100));
                      const barColor =
                        val === 0
                          ? "bg-zinc-800/60"
                          : val >= 7
                            ? "bg-emerald-400"
                            : val >= 6
                              ? "bg-[#E6C76B]"
                              : "bg-rose-400/85";
                      return (
                        <div
                          key={h.measured_at}
                          title={`${h.measured_at.slice(5, 10)}: ${val ? val.toFixed(1) + "h" : "sin lectura"}`}
                          className="flex-1 flex flex-col justify-end h-full"
                        >
                          <div
                            className={`w-full rounded-t-sm ${barColor}`}
                            style={{ height: `${Math.max(val ? 14 : 6, pct)}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800/70 bg-zinc-950/60 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[10px]">
                    <span className="inline-flex items-center gap-1 font-bold text-zinc-300">
                      <TrendingUp className="h-3 w-3 text-sky-300" />
                      HRV ms (14d)
                    </span>
                    <span className="text-[9px] text-zinc-500">
                      Base {latestBio.avgHrv30 ? Math.round(latestBio.avgHrv30) : 35}
                    </span>
                  </div>
                  <div className="flex h-11 items-end gap-1">
                    {latestBio.last14Asc.map((h) => {
                      const val = h.hrv_ms ?? 0;
                      const base = latestBio.avgHrv30 ?? 35;
                      const pct = Math.min(100, Math.round((val / 65) * 100));
                      const barColor =
                        val === 0
                          ? "bg-zinc-800/60"
                          : val >= base
                            ? "bg-sky-400"
                            : val >= base * 0.78
                              ? "bg-[#E6C76B]"
                              : "bg-rose-400/85";
                      return (
                        <div
                          key={h.measured_at}
                          title={`${h.measured_at.slice(5, 10)}: ${val ? Math.round(val) + " ms" : "sin lectura"}`}
                          className="flex-1 flex flex-col justify-end h-full"
                        >
                          <div
                            className={`w-full rounded-t-sm ${barColor}`}
                            style={{ height: `${Math.max(val ? 14 : 6, pct)}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Real Scientific Insights Banner */}
            <div className="rounded-xl border border-[#E6C76B]/25 bg-[#E6C76B]/8 px-3 py-2 text-[11px] text-zinc-200 space-y-1">
              <p className="font-bold text-[#E6C76B]">
                Calibración automática activa con tu Apple Watch:
              </p>
              <p className="text-[10.5px] text-zinc-300 leading-relaxed">
                • Proteína objetivo ISSN 2026:{" "}
                <strong className="text-white">
                  {dailyTotals.protTargetLow}–
                  {dailyTotals.protTargetHigh} g/día
                </strong>{" "}
                (para preservar/recuperar masa magra).
                {latestBio.pctUnder6h30 != null && latestBio.pctUnder6h30 >= 35
                  ? ` • Alerta sueño: ${latestBio.pctUnder6h30}% de tus noches recientes están bajo 6h — priorizar ≥7h dispara recuperación y HRV.`
                  : ""}
              </p>
            </div>
          </div>
        )}

        {showWatchHelp && (
          <div className="rounded-2xl border border-sky-500/35 bg-sky-950/25 p-3.5 text-xs text-zinc-200 space-y-2.5">
            <p className="font-bold text-sky-300">
              Sincronización automática desde iPhone (sin volver a pasar ZIPs):
            </p>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              Configúralo una sola vez con <strong>Health Auto Export</strong>{" "}
              (recomendado, automático en segundo plano) o con la app nativa{" "}
              <strong>Atajos (Shortcuts)</strong> de tu iPhone usando estos dos
              datos:
            </p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-2.5 py-2">
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                    URL Endpoint (POST JSON)
                  </p>
                  <p className="truncate font-mono text-[10.5px] text-sky-200">
                    {`${syncOrigin}/api/health-sync`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copySyncText(`${syncOrigin}/api/health-sync`, "url")
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-800 px-2 py-1 text-[10px] font-bold text-white hover:bg-zinc-700"
                >
                  {copiedSyncField === "url" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedSyncField === "url" ? "Copiado" : "Copiar"}</span>
                </button>
              </div>
              {profile.health_sync_token && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-2.5 py-2">
                  <div className="min-w-0">
                    <p className="text-[9px] font-bold uppercase text-zinc-500">
                      Header Authorization
                    </p>
                    <p className="truncate font-mono text-[10.5px] text-emerald-200">
                      {`Bearer ${profile.health_sync_token}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copySyncText(
                        `Bearer ${profile.health_sync_token}`,
                        "token"
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-800 px-2 py-1 text-[10px] font-bold text-white hover:bg-zinc-700"
                  >
                    {copiedSyncField === "token" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>
                      {copiedSyncField === "token" ? "Copiado" : "Copiar"}
                    </span>
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onGoToHealthTab}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-sky-400"
            >
              <Activity className="h-3.5 w-3.5" />
              <span>Abrir pestaña Salud / Carga manual</span>
            </button>
          </div>
        )}
      </div>

      {/* ======================== HOME: 2 BIG BUTTONS ======================== */}
      {view === "home" && (
        <div className="space-y-3">
          <section className="luxury-card rounded-3xl p-4 space-y-3.5">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#E6C76B]">
                Laboratorio Andrés · Recarga tu fuerza
              </p>
              <h2 className="mt-1 text-lg font-black text-[#F4F2ED] leading-tight">
                Planificación científica & Auditor crítico ACSM 2026
              </h2>
              <p className="mt-1 text-xs text-[#A2A8B4] leading-relaxed">
                Tus rutinas con <strong className="text-white">Rubén</strong>{" "}
                siguen intactas en <em>Modo Gym</em>. Aquí puedes generar planes
                propios por día o semana y auditar tus entrenamientos, cardio y
                comidas con evidencia real.
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Button 1: Crear planificación de entrenamiento */}
              <button
                type="button"
                onClick={() => {
                  setView("planner");
                  setPlanStep(1);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E6C76B]/55 bg-gradient-to-br from-[#E6C76B]/18 to-[#E6C76B]/5 p-4 text-left transition hover:border-[#E6C76B] active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E6C76B] text-[#0B0C0E]">
                    <Compass className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-[#F4F2ED]">
                      Crear planificación de entrenamiento
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#A2A8B4] leading-snug">
                      Calendario inteligente (hoy + L–V), sugerencia según lo ya
                      entrenado, ACSM 2026 y carga a Modo Gym.
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[#E6C76B]" />
              </button>

              {/* Button 2: Auditor crítico */}
              <button
                type="button"
                onClick={() => {
                  setView("auditor");
                  setAuditTab("daily");
                }}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-400/50 bg-gradient-to-br from-emerald-500/16 to-sky-500/5 p-4 text-left transition hover:border-emerald-400 active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400 text-[#0B0C0E]">
                    <FlaskConical className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-[#F4F2ED]">
                      Auditor crítico
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#A2A8B4] leading-snug">
                      Evalúa sesiones reales con Rubén (Diaria y Semanal),
                      Cardio Zona 2 Karvonen y Nutrición Crítica.
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-emerald-400" />
              </button>
            </div>
          </section>

          {/* Quick shortcuts inside Home for Cardio Z2 + Nutrition */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setView("auditor");
                setAuditTab("cardio");
              }}
              className="flex items-center justify-center gap-2 rounded-2xl border border-sky-500/35 bg-sky-500/10 py-3 px-3 text-xs font-bold text-sky-300 hover:bg-sky-500/20 transition"
            >
              <HeartPulse className="h-4 w-4 shrink-0" />
              <span>Cardio Zona 2 (AM)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setView("auditor");
                setAuditTab("nutrition");
              }}
              className="flex items-center justify-center gap-2 rounded-2xl border border-[#E6C76B]/35 bg-[#E6C76B]/10 py-3 px-3 text-xs font-bold text-[#E6C76B] hover:bg-[#E6C76B]/20 transition"
            >
              <Utensils className="h-4 w-4 shrink-0" />
              <span>Nutrición Crítica</span>
            </button>
          </div>

          {/* Dedicated 1-Tap Personal Meal Plan & Supermarket Checklist Card */}
          <button
            type="button"
            onClick={() => {
              setView("mealplan");
              setMealPlanTab("day");
            }}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-[#13171C] p-3.5 text-left transition hover:border-emerald-400 active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black text-[#F4F2ED]">
                  Mi Plan de Comidas & Lista de Compras
                </h3>
                <p className="mt-0.5 text-[11px] text-[#A2A8B4] leading-snug">
                  Horario 5:00 AM → 10:00 PM (avena, cambur, 500 g, vainitas,
                  espinacas) + checklist de mercado.
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-emerald-300" />
          </button>

          {/* Dedicated 1-Tap 3D Mobility & Joint Care Section */}
          <button
            type="button"
            onClick={() => setView("mobility")}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-sky-400/45 bg-[#12161E] p-3.5 text-left transition hover:border-sky-400 active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 border border-sky-400/35">
                <Shield className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black text-[#F4F2ED]">
                  Movilidad 3D · Cadera, Hombros y Antebrazos
                </h3>
                <p className="mt-0.5 text-[11px] text-[#A2A8B4] leading-snug">
                  3 bloques con modelos 3D en vivo (90/90, World&apos;s Greatest,
                  manguito rotador y excéntricos de antebrazo).
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-sky-300" />
          </button>

          {/* Saved Drafts preview if any */}
          {savedPlans.length > 0 && (
            <div className="rounded-2xl border border-[#24272E] bg-[#131519] p-3.5 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#A2A8B4]">
                Planes guardados en el Lab ({savedPlans.length})
              </p>
              {savedPlans.slice(0, 3).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    setGeneratedPlan(sp.plan);
                    setView("planner");
                    setPlanStep(4);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-left text-xs hover:border-[#E6C76B]/50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">
                      {sp.plan.plan_title}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {sp.plan.days.length} día(s) ·{" "}
                      {sp.loadedToGym ? "Cargado en Modo Gym ✓" : "Borrador Lab"}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================== BUTTON 1: 4-STEP PLANNER ======================== */}
      {view === "planner" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setView("home")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#24272E] bg-[#131519] px-3 py-1.5 text-xs font-bold text-white hover:border-[#E6C76B]/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al Lab</span>
            </button>
            <span className="rounded-full border border-[#E6C76B]/35 bg-[#E6C76B]/10 px-2.5 py-0.5 text-[10px] font-bold text-[#E6C76B]">
              Hoy: {todayMeta.full}
            </span>
          </div>

          {/* 4-Step indicator */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { n: 1, label: "1. Días" },
                { n: 2, label: "2. Músc." },
                { n: 3, label: "3. Meta" },
                { n: 4, label: "4. Plan" },
              ] as const
            ).map((st) => (
              <button
                key={st.n}
                type="button"
                disabled={st.n === 4 && !generatedPlan}
                onClick={() => setPlanStep(st.n)}
                className={`rounded-xl border py-2 text-[11px] font-extrabold transition ${
                  planStep === st.n
                    ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                    : planStep > st.n
                      ? "border-emerald-500/45 bg-emerald-500/12 text-emerald-300"
                      : "border-[#24272E] bg-[#131519] text-[#A2A8B4] disabled:opacity-45"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {planError && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
              {planError}
            </div>
          )}

          {/* STEP 1: Calendar-aware days + Equipment */}
          {planStep === 1 && (
            <div className="luxury-card rounded-3xl p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black text-white">
                  Paso 1 · Calendario inteligente (L–V)
                </h3>
                <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                  {todayMeta.full}
                </span>
              </div>

              <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 px-3 py-2.5 text-[11px] text-zinc-200 leading-relaxed">
                {planMode === "next" ? (
                  <>
                    <strong className="text-sky-300">
                      Próxima semana (L–V):
                    </strong>{" "}
                    plan completo de 5 días desde el lunes que viene (puedes
                    sumar Sáb/Dom si quieres).
                  </>
                ) : todayIdx === 0 ? (
                  <>
                    <strong className="text-sky-300">Hoy es Lunes:</strong>{" "}
                    tienes los 5 días completos de L–V disponibles esta semana.
                  </>
                ) : remainingLVCount > 0 ? (
                  <>
                    <strong className="text-sky-300">
                      Hoy es {todayMeta.full}:
                    </strong>{" "}
                    los días anteriores ya pasaron. De tu semana habitual{" "}
                    <strong>L–V</strong> quedan{" "}
                    <strong>
                      {remainingLVCount} día{remainingLVCount === 1 ? "" : "s"}
                    </strong>{" "}
                    — ajustaremos el plan a tu tiempo real.
                  </>
                ) : (
                  <>
                    <strong className="text-sky-300">
                      Hoy es {todayMeta.full} (fin de semana):
                    </strong>{" "}
                    puedes planificar un día extra hoy o armar la{" "}
                    <strong>próxima semana L–V completa</strong>.
                  </>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectPlanMode("single")}
                  className={`rounded-xl border p-2.5 text-center transition ${
                    planMode === "single"
                      ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400"
                  }`}
                >
                  <p className="text-xs font-extrabold">1 día</p>
                  <p className="text-[9.5px] opacity-80">Hoy u otro</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPlanMode("rest")}
                  className={`rounded-xl border p-2.5 text-center transition ${
                    planMode === "rest"
                      ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400"
                  }`}
                >
                  <p className="text-xs font-extrabold">Resto sem.</p>
                  <p className="text-[9.5px] opacity-80">
                    {remainingLVCount > 0 ? `${remainingLVCount}d L–V` : "Fin sem."}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPlanMode("next")}
                  className={`rounded-xl border p-2.5 text-center transition ${
                    planMode === "next"
                      ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400"
                  }`}
                >
                  <p className="text-xs font-extrabold">Próx. L–V</p>
                  <p className="text-[9.5px] opacity-80">5 días full</p>
                </button>
              </div>

              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Días a programar (verde = ya entrenaste esta semana)
                </p>
                <div className="grid grid-cols-7 gap-1">
                  {LAB_DAYS_META.map((d) => {
                    const isPast = planMode !== "next" && d.idx < todayIdx;
                    const trained =
                      planMode !== "next" &&
                      Boolean(weeklyContext?.trainedDayIndices.includes(d.idx));
                    const selected = selectedDayIndices.includes(d.idx);
                    return (
                      <button
                        key={d.idx}
                        type="button"
                        disabled={isPast}
                        onClick={() => toggleDayChoice(d.idx)}
                        className={`rounded-xl border py-2 text-center transition ${
                          selected
                            ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                            : trained
                              ? "border-emerald-500/45 bg-emerald-500/12 text-emerald-300"
                              : isPast
                                ? "border-dashed border-zinc-800 bg-zinc-950/40 text-zinc-600 opacity-50"
                                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600"
                        }`}
                      >
                        <span className="block text-xs font-black">
                          {d.letter}
                        </span>
                        <span className="block text-[8px] font-bold opacity-85">
                          {trained
                            ? "✓"
                            : planMode !== "next" && d.idx === todayIdx
                              ? "Hoy"
                              : selected
                                ? "Plan"
                                : isPast
                                  ? "Pasó"
                                  : "—"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Equipo disponible
                </p>
                {(
                  [
                    {
                      id: "gym_completo",
                      label: "Gimnasio completo (Ávila Spa)",
                    },
                    {
                      id: "casa_mancuernas_bandas",
                      label: "Casa con mancuernas y bandas",
                    },
                    {
                      id: "peso_corporal",
                      label: "Solo peso corporal (calistenia)",
                    },
                  ] as const
                ).map((eq) => (
                  <button
                    key={eq.id}
                    type="button"
                    onClick={() => setEquipment(eq.id)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${
                      equipment === eq.id
                        ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300"
                    }`}
                  >
                    {eq.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setPlanStep(2)}
                className="w-full rounded-2xl bg-[#E6C76B] py-3 text-xs font-black uppercase tracking-wide text-[#0B0C0E] hover:bg-[#F0D98E]"
              >
                Siguiente · Elegir músculos ›
              </button>
            </div>
          )}

          {/* STEP 2: Smart Muscle Suggestion + Manual Picker */}
          {planStep === 2 && (
            <div className="luxury-card rounded-3xl p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-white">
                  Paso 2 · ¿Qué músculos entrenamos?
                </h3>
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {selectedDayIndices.map((i) => LAB_DAYS_META[i].short).join(", ")}
                </span>
              </div>

              {weeklyContext && (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-3 space-y-2">
                  <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Sugerencia según lo que ya entrenaste esta semana</span>
                  </p>
                  <p className="text-xs text-zinc-200 leading-relaxed">
                    Te toca priorizar{" "}
                    <strong className="text-emerald-300">
                      {weeklyContext.suggestedLabels.join(" + ")}
                    </strong>{" "}
                    para completar tu balance semanal ACSM (≥10 series por grupo
                    muscular).
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedMuscles(weeklyContext.suggestedLabels)
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-black text-zinc-950 hover:bg-emerald-300"
                  >
                    <Check className="h-3 w-3" />
                    <span>
                      Usar sugerencia ({weeklyContext.suggestedLabels.join(" + ")})
                    </span>
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  O selecciona manualmente (series realizadas esta semana)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {MUSCLE_OPTIONS.map((m) => {
                    const setsDone = weeklyContext?.setsByGroup[m.group] || 0;
                    const isPicked = selectedMuscles.includes(m.label);
                    const needsWork = setsDone < 10;
                    return (
                      <button
                        key={m.label}
                        type="button"
                        onClick={() => toggleMuscleChoice(m.label)}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                          isPicked
                            ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                            : needsWork
                              ? "border-sky-500/35 bg-zinc-950 text-zinc-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-400"
                        }`}
                      >
                        <span>{m.label}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            isPicked
                              ? "text-[#E6C76B]"
                              : setsDone >= 10
                                ? "text-emerald-400"
                                : "text-sky-300"
                          }`}
                        >
                          {setsDone}s{setsDone >= 10 ? " ✓" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPlanStep(3)}
                className="w-full rounded-2xl bg-[#E6C76B] py-3 text-xs font-black uppercase tracking-wide text-[#0B0C0E] hover:bg-[#F0D98E]"
              >
                Siguiente · Objetivo y Cardio ›
              </button>
            </div>
          )}

          {/* STEP 3: Goal, Supersets, Double Session, Readiness */}
          {planStep === 3 && (
            <div className="luxury-card rounded-3xl p-4 space-y-3.5">
              <h3 className="text-sm font-black text-white">
                Paso 3 · Objetivo ACSM 2026 y Readiness
              </h3>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: "hipertrofia",
                      title: "Hipertrofia estética",
                      sub: "≥10s · RIR 2–3 · excéntrica",
                    },
                    {
                      id: "fuerza_maxima",
                      title: "Fuerza máxima",
                      sub: "≥80% 1RM · básicos 1º",
                    },
                    {
                      id: "recomposicion",
                      title: "Recomposición",
                      sub: "Masa magra + déficit",
                    },
                    {
                      id: "longevidad",
                      title: "Longevidad / Salud",
                      sub: "Funcional + Zona 2",
                    },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGoal(g.id)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      goal === g.id
                        ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300"
                    }`}
                  >
                    <p className="text-xs font-extrabold">{g.title}</p>
                    <p className="mt-0.5 text-[10px] text-zinc-400">{g.sub}</p>
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setSupersets((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <span className="font-semibold text-zinc-200">
                    Superseries agonista–antagonista (ahorra tiempo)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      supersets
                        ? "bg-emerald-400 text-zinc-950"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {supersets ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDoubleSessionAmPm((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <span className="font-semibold text-zinc-200">
                    Doble jornada (Fuerza AM / Cardio PM ≥3–6 h)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      doubleSessionAmPm
                        ? "bg-emerald-400 text-zinc-950"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {doubleSessionAmPm ? "ON" : "OFF"}
                  </span>
                </button>
              </div>

              {/* Readiness check-in */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-3 space-y-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Check-in previo (Readiness de hoy)
                </p>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Energía hoy:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEnergyLevel((v) => Math.max(1, v - 1))}
                      className="h-7 w-7 rounded-lg border border-zinc-700 bg-zinc-900 font-bold text-white"
                    >
                      −
                    </button>
                    <span className="w-10 text-center font-black text-[#E6C76B]">
                      {energyLevel}/10
                    </span>
                    <button
                      type="button"
                      onClick={() => setEnergyLevel((v) => Math.min(10, v + 1))}
                      className="h-7 w-7 rounded-lg border border-zinc-700 bg-zinc-900 font-bold text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Nivel de estrés:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStressLevel((v) => Math.max(1, v - 1))}
                      className="h-7 w-7 rounded-lg border border-zinc-700 bg-zinc-900 font-bold text-white"
                    >
                      −
                    </button>
                    <span className="w-10 text-center font-black text-sky-300">
                      {stressLevel}/10
                    </span>
                    <button
                      type="button"
                      onClick={() => setStressLevel((v) => Math.min(10, v + 1))}
                      className="h-7 w-7 rounded-lg border border-zinc-700 bg-zinc-900 font-bold text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={generatingPlan}
                onClick={handleGeneratePlan}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E6C76B] py-3 text-xs font-black uppercase tracking-wide text-[#0B0C0E] hover:bg-[#F0D98E] disabled:opacity-60"
              >
                {generatingPlan ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Armando planificación ACSM 2026...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Generar planificación lista</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* STEP 4: Generated Plan Preview + Load to Modo Gym */}
          {planStep === 4 && generatedPlan && (
            <div className="space-y-3">
              <div className="luxury-card rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                      {generatedPlan.split_name}
                    </p>
                    <h3 className="text-base font-black text-white">
                      {generatedPlan.plan_title}
                    </h3>
                  </div>
                  {planEngineTag && (
                    <span className="shrink-0 rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[9px] font-bold text-sky-300">
                      {planEngineTag}
                    </span>
                  )}
                </div>

                <p className="rounded-xl border border-sky-500/30 bg-sky-950/20 px-3 py-2 text-[11px] text-zinc-200 leading-relaxed">
                  {generatedPlan.calendar_note}
                </p>

                {/* Planned Muscle Volume Summary */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-3 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Volumen semanal proyectado (piso ACSM ≥10 series)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(generatedPlan.muscle_volume_map).map(
                      ([mg, sets]) => (
                        <span
                          key={mg}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-bold capitalize ${
                            sets >= 10
                              ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-200"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                          }`}
                        >
                          {mg}: {sets}s
                        </span>
                      )
                    )}
                  </div>
                </div>

                {/* Days & Circuits preview */}
                <div className="space-y-3">
                  {generatedPlan.days.map((day) => (
                    <div
                      key={`${day.day_number}-${day.day_label}`}
                      className="rounded-2xl border border-[#24272E] bg-[#0D0F14] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-black text-[#E6C76B]">
                          Día {day.day_number} ({day.day_label}) · {day.title}
                        </p>
                        <span className="text-[10px] font-semibold text-zinc-400">
                          {day.circuits.length} circuitos
                        </span>
                      </div>

                      {day.circuits.map((c, cIdx) => (
                        <div
                          key={cIdx}
                          className="rounded-xl border border-zinc-800/80 bg-zinc-950/90 p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between text-[10.5px]">
                            <strong className="text-white">{c.name}</strong>
                            <span className="text-zinc-400">
                              {c.rounds} vueltas · {c.rest_seconds}s
                            </span>
                          </div>
                          {c.exercises.map((ex, eIdx) => (
                            <p
                              key={eIdx}
                              className="text-[11px] text-zinc-300 leading-snug"
                            >
                              {eIdx + 1}.{" "}
                              <strong className="text-zinc-100">
                                {ex.exercise_name}
                              </strong>{" "}
                              — {ex.target_reps} reps{" "}
                              {ex.suggested_weight_kg
                                ? `· ~${ex.suggested_weight_kg} ${ex.weight_unit}`
                                : ""}{" "}
                              <span className="text-zinc-400">
                                ({ex.rir_target})
                              </span>
                            </p>
                          ))}
                        </div>
                      ))}

                      <p className="text-[10.5px] text-sky-300">
                        🏃 {day.cardio_recommendation}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Progression + Missed day fallback */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-3 space-y-1.5 text-[11px] text-zinc-300">
                  <p>
                    <strong className="text-[#E6C76B]">
                      Doble progresión:
                    </strong>{" "}
                    {generatedPlan.progression_rule}
                  </p>
                  <p>
                    <strong className="text-emerald-300">
                      Si pierdes 1 día:
                    </strong>{" "}
                    {generatedPlan.missed_day_fallback}
                  </p>
                </div>

                {planActionMsg && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                    {planActionMsg}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={loadingToGym}
                    onClick={handleLoadPlanToModoGym}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E6C76B] py-3 text-xs font-black uppercase tracking-wide text-[#0B0C0E] hover:bg-[#F0D98E] disabled:opacity-60"
                  >
                    {loadingToGym ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Dumbbell className="h-4 w-4" />
                    )}
                    <span>Cargar a mi Modo Gym (como Rubén)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      savePlanDraftLocally(generatedPlan, false);
                      setPlanActionMsg(
                        "Borrador guardado dentro de tu Laboratorio Andrés (sin tocar Modo Gym)."
                      );
                    }}
                    className="w-full rounded-2xl border border-zinc-700 bg-zinc-950 py-2.5 text-xs font-bold text-zinc-200 hover:border-zinc-500"
                  >
                    Solo guardar borrador en Laboratorio
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================== BUTTON 2: AUDITOR CRÍTICO ======================== */}
      {view === "auditor" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setView("home")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#24272E] bg-[#131519] px-3 py-1.5 text-xs font-bold text-white hover:border-emerald-400/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al Lab</span>
            </button>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              Segunda opinión · Rubén
            </span>
          </div>

          {/* 4 Sub-Tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-2xl border border-[#24272E] bg-[#0B0C0E] p-1">
            {(
              [
                { id: "daily", label: "Diaria" },
                { id: "weekly", label: "Semanal" },
                { id: "cardio", label: "Cardio Z2" },
                { id: "nutrition", label: "Nutrición" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAuditTab(t.id)}
                className={`rounded-xl py-2 text-[11px] font-extrabold transition ${
                  auditTab === t.id
                    ? "bg-emerald-400 text-[#0B0C0E]"
                    : "text-[#A2A8B4] hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* ---------------- SUBTAB A: DIARIA ---------------- */}
          {auditTab === "daily" && (
            <div className="space-y-3">
              <div className="luxury-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-white">
                    Evaluación diaria (sesión con Rubén)
                  </h3>
                  {dailyEngineTag && (
                    <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[9px] font-bold text-sky-300">
                      {dailyEngineTag}
                    </span>
                  )}
                </div>

                {availableLoggedDates.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label className="text-zinc-400 font-semibold">
                        Fecha de sesión:
                      </label>
                      <select
                        value={dailyDateKey}
                        onChange={(e) => setDailyDateKey(e.target.value)}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-white outline-none"
                      >
                        {availableLoggedDates.map((dk) => (
                          <option key={dk} value={dk}>
                            {dk}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-400 font-semibold">
                        Esfuerzo global (sRPE):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDailySrpe((v) => Math.max(4, v - 1))}
                          className="h-7 w-7 rounded-lg border border-zinc-700 bg-zinc-950 font-bold text-white"
                        >
                          −
                        </button>
                        <span className="w-10 text-center font-black text-[#E6C76B]">
                          {dailySrpe}/10
                        </span>
                        <button
                          type="button"
                          onClick={() => setDailySrpe((v) => Math.min(10, v + 1))}
                          className="h-7 w-7 rounded-lg border border-zinc-700 bg-zinc-950 font-bold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label className="text-zinc-400 font-semibold">
                        Cardio ese día:
                      </label>
                      <select
                        value={dailyCardioTiming}
                        onChange={(e) =>
                          setDailyCardioTiming(
                            e.target.value as typeof dailyCardioTiming
                          )
                        }
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-bold text-white outline-none"
                      >
                        <option value="post_same_session">
                          Después de fuerza
                        </option>
                        <option value="am_pm_separated">
                          Doble jornada (≥3–6 h)
                        </option>
                        <option value="none">Sin cardio</option>
                        <option value="before_strength">
                          Antes de fuerza
                        </option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={loadingDailyAudit}
                      onClick={handleRunDailyAudit}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3 text-xs font-black uppercase tracking-wide text-[#0B0C0E] hover:bg-emerald-300 disabled:opacity-60"
                    >
                      {loadingDailyAudit ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <FlaskConical className="h-4 w-4" />
                      )}
                      <span>Auditar esta sesión con rigor ACSM</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400">
                    Registra al menos una sesión en Modo Gym para poder auditarla.
                  </p>
                )}

                {dailyError && (
                  <p className="text-xs text-rose-300">{dailyError}</p>
                )}
              </div>

              {dailyAudit && (
                <div className="space-y-3">
                  {/* Verdict + Score + sRPE load */}
                  <div className="rounded-3xl border border-amber-400/40 bg-[#131519] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                          Veredicto del día · {dailyAudit.session_label}
                        </p>
                        <p className="mt-0.5 text-lg font-black text-white">
                          {dailyAudit.veredicto}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Carga interna:{" "}
                          <strong className="text-white">
                            {dailyAudit.carga_interna_srpe.load_au} u.a.
                          </strong>{" "}
                          (sRPE {dailyAudit.carga_interna_srpe.srpe} ×{" "}
                          {dailyAudit.carga_interna_srpe.duration_minutes} min)
                        </p>
                      </div>
                      <div
                        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 text-lg font-black ${
                          dailyAudit.puntuacion >= 7.8
                            ? "border-emerald-400 text-emerald-300"
                            : dailyAudit.puntuacion >= 5.8
                              ? "border-amber-400 text-amber-300"
                              : "border-rose-400 text-rose-300"
                        }`}
                      >
                        {dailyAudit.puntuacion}
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-300">
                      {dailyAudit.carga_interna_srpe.interpretation}
                    </p>
                  </div>

                  {/* Lo bueno */}
                  <div className="rounded-2xl border border-emerald-500/35 bg-[#131519] p-3.5 space-y-1.5">
                    <h4 className="text-xs font-black text-emerald-300">
                      ✓ Lo que estuvo bien
                    </h4>
                    <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
                      {dailyAudit.lo_bueno.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Mal organizado */}
                  <div className="rounded-2xl border border-rose-500/35 bg-[#131519] p-3.5 space-y-1.5">
                    <h4 className="text-xs font-black text-rose-300">
                      ✕ Mal organizado / Volumen basura
                    </h4>
                    <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
                      {dailyAudit.mal_organizado.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Correcciones inmediatas */}
                  <div className="rounded-2xl border border-[#E6C76B]/35 bg-[#131519] p-3.5 space-y-1.5">
                    <h4 className="text-xs font-black text-[#E6C76B]">
                      → Cambios puntuales para la próxima vez
                    </h4>
                    <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
                      {dailyAudit.correcciones_inmediatas.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 p-3 text-[11px] text-sky-200">
                    🏃 <strong>Cardio:</strong>{" "}
                    {dailyAudit.cardio_interaction_note}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- SUBTAB B: SEMANAL ---------------- */}
          {auditTab === "weekly" && (
            <div className="space-y-3">
              <div className="luxury-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-white">
                    Auditoría semanal (últimos 7 días)
                  </h3>
                  {weeklyEngineTag && (
                    <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[9px] font-bold text-sky-300">
                      {weeklyEngineTag}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400">
                  Cruza tus sesiones con Rubén + Apple Watch frente al piso de{" "}
                  <strong className="text-white">≥10 series/músculo</strong>,{" "}
                  <strong className="text-white">frecuencia ≥2×/sem</strong> y{" "}
                  <strong className="text-white">150–300 min cardio</strong>.
                </p>
                <button
                  type="button"
                  disabled={loadingWeeklyAudit}
                  onClick={handleRunWeeklyAudit}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3 text-xs font-black uppercase tracking-wide text-[#0B0C0E] hover:bg-emerald-300 disabled:opacity-60"
                >
                  {loadingWeeklyAudit ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FlaskConical className="h-4 w-4" />
                  )}
                  <span>Ejecutar auditoría semanal crítica</span>
                </button>
                {weeklyError && (
                  <p className="text-xs text-rose-300">{weeklyError}</p>
                )}
              </div>

              {weeklyAudit && (
                <div className="space-y-3">
                  {/* Executive summary + Traffic Light */}
                  <div className="rounded-3xl border border-[#24272E] bg-[#131519] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                        Resumen ejecutivo
                      </h4>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          weeklyAudit.semaforo === "Verde"
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                            : weeklyAudit.semaforo === "Amarillo"
                              ? "border-amber-400 bg-amber-500/20 text-amber-300"
                              : "border-rose-400 bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        ● Semáforo {weeklyAudit.semaforo}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-200 leading-relaxed">
                      {weeklyAudit.resumen_ejecutivo}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      <strong>Motivo:</strong> {weeklyAudit.semaforo_motivo}
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                        <p className="text-[9px] font-bold uppercase text-zinc-500">
                          Cardio semanal
                        </p>
                        <p className="text-sm font-black text-sky-300">
                          {weeklyAudit.cardio_minutes_week} / 150 min
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                        <p className="text-[9px] font-bold uppercase text-zinc-500">
                          Recarga mental
                        </p>
                        <p className="text-sm font-black text-emerald-300">
                          {Math.floor(weeklyAudit.mental_recharge_minutes / 60)}h{" "}
                          {weeklyAudit.mental_recharge_minutes % 60}m
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Muscle volume bars */}
                  <div className="rounded-2xl border border-[#24272E] bg-[#131519] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-white">
                        Volumen por músculo (piso 10s)
                      </span>
                      <span className="text-zinc-400">Meta ≥2×/sem</span>
                    </div>
                    {weeklyAudit.muscle_balance.map((m) => {
                      const pct = Math.min(100, Math.round((m.sets / 20) * 100));
                      return (
                        <div key={m.muscle} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-zinc-200">
                              {m.muscle}{" "}
                              <span
                                className={`text-[10px] ${
                                  m.frequency >= 2
                                    ? "text-emerald-400"
                                    : "text-amber-300"
                                }`}
                              >
                                ({m.frequency}×/sem)
                              </span>
                            </span>
                            <span
                              className={`font-bold ${
                                m.status === "optimo"
                                  ? "text-emerald-300"
                                  : m.status === "exceso"
                                    ? "text-rose-300"
                                    : "text-amber-300"
                              }`}
                            >
                              {m.sets} series
                            </span>
                          </div>
                          <div className="relative h-2 overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className={`h-full rounded-full ${
                                m.status === "optimo"
                                  ? "bg-emerald-400"
                                  : m.status === "exceso"
                                    ? "bg-rose-400"
                                    : "bg-amber-400"
                              }`}
                              style={{ width: `${Math.max(3, pct)}%` }}
                            />
                            <div
                              title="Piso mínimo ACSM: 10 series"
                              className="absolute inset-y-0 left-1/2 w-0.5 bg-white/50"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 3 Fixed Cards */}
                  <div className="rounded-2xl border border-emerald-500/35 bg-[#131519] p-3.5 space-y-1.5">
                    <h4 className="text-xs font-black text-emerald-300">
                      ✓ Qué estuvo bien en la semana
                    </h4>
                    <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
                      {weeklyAudit.que_estuvo_bien.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl border border-rose-500/35 bg-[#131519] p-3.5 space-y-1.5">
                    <h4 className="text-xs font-black text-rose-300">
                      ✕ Qué corregir o quitar
                    </h4>
                    <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
                      {weeklyAudit.que_corregir_o_quitar.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl border border-sky-500/35 bg-[#131519] p-3.5 space-y-1.5">
                    <h4 className="text-xs font-black text-sky-300">
                      + Qué agregar o reordenar la próxima semana
                    </h4>
                    <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
                      {weeklyAudit.que_agregar_proxima_semana.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- SUBTAB C: CARDIO ZONA 2 (KARVONEN) ---------------- */}
          {auditTab === "cardio" && (
            <div className="luxury-card rounded-3xl p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-white">
                  Caminadora Inclinada · Zona 2
                </h3>
                <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold text-sky-300">
                  Karvonen 60–70%
                </span>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setTrainedStrengthAM((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <span className="font-semibold text-zinc-200">
                    Entrené fuerza hoy en la mañana (AM)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      trainedStrengthAM
                        ? "bg-emerald-400 text-zinc-950"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {trainedStrengthAM ? "SÍ" : "NO"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setHeavyLegsToday((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs"
                >
                  <span className="font-semibold text-zinc-200">
                    Hice pierna pesada hoy
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      heavyLegsToday
                        ? "bg-amber-400 text-zinc-950"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {heavyLegsToday ? "SÍ" : "NO"}
                  </span>
                </button>
              </div>

              {/* Editable Edad & FC Reposo (pre-filled from Apple Watch) */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs">
                  <span className="text-zinc-400">Edad</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCustomAge((a) => Math.max(18, a - 1))}
                      className="h-6 w-6 rounded bg-zinc-800 font-bold text-white"
                    >
                      −
                    </button>
                    <span className="w-6 text-center font-black text-white">
                      {customAge}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCustomAge((a) => Math.min(80, a + 1))}
                      className="h-6 w-6 rounded bg-zinc-800 font-bold text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs">
                  <span className="text-zinc-400">FC Rep.</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCustomRhr((r) => Math.max(40, r - 2))}
                      className="h-6 w-6 rounded bg-zinc-800 font-bold text-white"
                    >
                      −
                    </button>
                    <span className="w-7 text-center font-black text-sky-300">
                      {customRhr}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCustomRhr((r) => Math.min(95, r + 2))}
                      className="h-6 w-6 rounded bg-zinc-800 font-bold text-white"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Karvonen Output Hero */}
              <div className="rounded-2xl border border-sky-400/45 bg-gradient-to-br from-sky-500/15 to-emerald-500/10 p-4 text-center space-y-2">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                  Pulso objetivo Zona 2 (FC máx est. {karvonen.fcMax} lpm)
                </p>
                <p className="text-3xl font-black text-sky-300 tabular-nums">
                  {karvonen.z2Low} – {karvonen.z2High} lpm
                </p>
                <p className="text-[11px] text-zinc-200">
                  {karvonen.separationText}
                </p>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 py-2 px-1">
                    <p className="text-[9px] uppercase text-zinc-400">
                      Duración
                    </p>
                    <p className="text-xs font-black text-white">
                      {karvonen.durationText}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 py-2 px-1">
                    <p className="text-[9px] uppercase text-zinc-400">
                      Velocidad
                    </p>
                    <p className="text-xs font-black text-white">4.8 km/h</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 py-2 px-1">
                    <p className="text-[9px] uppercase text-zinc-400">
                      Inclinación
                    </p>
                    <p className="text-xs font-black text-emerald-300">
                      {karvonen.inclineText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 text-[11px] text-amber-100 leading-relaxed flex gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
                <div>
                  <strong className="text-amber-300">
                    Test del habla & alerta 12-3-30:
                  </strong>{" "}
                  {karvonen.warning12330}
                  <p className="mt-1 text-zinc-300">
                    Referencia semanal ACSM: <strong>150–300 min</strong>{" "}
                    moderados (o 75–150 vigorosos).
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SUBTAB D: NUTRICIÓN CRÍTICA ---------------- */}
          {auditTab === "nutrition" && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setView("mealplan");
                  setMealPlanTab("day");
                }}
                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/15 transition"
              >
                <span className="inline-flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-emerald-300" />
                  <span>Ver Mi Plan Diario (5am→10pm) & Lista de Compras</span>
                </span>
                <ChevronRight className="h-4 w-4 text-emerald-300" />
              </button>

              {/* Daily Accumulator Card */}
              <div className="luxury-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-white">
                      Acumulado de hoy (~{Math.round(dailyTotals.weightKg)} kg)
                    </h3>
                    <p className="text-[10px] text-zinc-400">
                      Guías DGA 2025–2030 · ISSN 2026 (rangos estimados)
                    </p>
                  </div>
                  <select
                    value={nutGoalMode}
                    onChange={(e) =>
                      setNutGoalMode(e.target.value as typeof nutGoalMode)
                    }
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] font-bold text-[#E6C76B] outline-none"
                  >
                    <option value="fuerza_hipertrofia">Fuerza (1.6–2.2)</option>
                    <option value="deficit_magro">Déficit (1.9–3.2)</option>
                    <option value="salud_general">Base (1.2–1.6)</option>
                  </select>
                </div>

                {/* Meal Slots */}
                <div className="grid grid-cols-5 gap-1">
                  {MEAL_SLOTS.map((slot) => {
                    const hasLogged = dailyMeals.some(
                      (m) => m.meal_slot === slot.id
                    );
                    const isActive = mealSlot === slot.id;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setMealSlot(slot.id)}
                        className={`rounded-xl border py-1.5 text-[10px] font-extrabold transition ${
                          isActive
                            ? "border-[#E6C76B] bg-[#E6C76B]/20 text-[#E6C76B]"
                            : hasLogged
                              ? "border-emerald-500/45 bg-emerald-500/12 text-emerald-300"
                              : "border-zinc-800 bg-zinc-950 text-zinc-400"
                        }`}
                      >
                        {hasLogged ? "✓ " : ""}
                        {slot.label}
                      </button>
                    );
                  })}
                </div>

                {/* Accumulated Macro Ranges */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[9px] font-bold uppercase text-zinc-500">
                      Proteína hoy
                    </p>
                    <p className="text-sm font-black text-emerald-300">
                      ~{dailyTotals.protMin}–{dailyTotals.protMax} g
                    </p>
                    <p className="text-[9.5px] text-zinc-400">
                      Meta: {dailyTotals.protTargetLow}–
                      {dailyTotals.protTargetHigh} g/día
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[9px] font-bold uppercase text-zinc-500">
                      Fibra diaria
                    </p>
                    <p className="text-sm font-black text-amber-300">
                      ~{dailyTotals.fibMin}–{dailyTotals.fibMax} g
                    </p>
                    <p className="text-[9.5px] text-zinc-400">
                      Meta: 30–38 g/día
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[9px] font-bold uppercase text-zinc-500">
                      Grasa saturada
                    </p>
                    <p
                      className={`text-sm font-black ${
                        dailyTotals.avgSatFat >= 10
                          ? "text-rose-300"
                          : "text-emerald-300"
                      }`}
                    >
                      ~{dailyTotals.avgSatFat}% kcal
                    </p>
                    <p className="text-[9.5px] text-zinc-400">Tope: &lt;10%</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[9px] font-bold uppercase text-zinc-500">
                      Sodio hoy
                    </p>
                    <p
                      className={`text-sm font-black ${
                        dailyTotals.sodMax > 2300
                          ? "text-rose-300"
                          : "text-sky-300"
                      }`}
                    >
                      ~{dailyTotals.sodMin}–{dailyTotals.sodMax} mg
                    </p>
                    <p className="text-[9.5px] text-zinc-400">
                      Tope: &lt;2,300 mg
                    </p>
                  </div>
                </div>
              </div>

              {/* Conversational Meal Input + Photo + Follow-up */}
              <div className="rounded-3xl border border-[#24272E] bg-[#131519] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-white">
                    Registrar {MEAL_SLOTS.find((s) => s.id === mealSlot)?.label}
                  </h4>
                  {nutEngineTag && (
                    <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[9px] font-bold text-sky-300">
                      {nutEngineTag}
                    </span>
                  )}
                </div>

                {/* Mandatory Follow-up Question Box */}
                {pendingQuestions.length > 0 ? (
                  <div className="rounded-2xl border border-[#E6C76B]/45 bg-[#E6C76B]/10 p-3 space-y-2.5">
                    <p className="text-[11px] font-extrabold text-[#E6C76B]">
                      Antes del veredicto (para no inventar datos):
                    </p>
                    <ul className="space-y-1 text-xs text-zinc-100 list-decimal pl-4">
                      {pendingQuestions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                    {pendingQuickReplies.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {pendingQuickReplies.map((qr, i) => (
                          <button
                            key={i}
                            type="button"
                            disabled={loadingNutrition}
                            onClick={() => submitNutrition(qr)}
                            className="rounded-full border border-[#E6C76B]/50 bg-zinc-950 px-2.5 py-1 text-[10.5px] font-bold text-[#E6C76B] hover:bg-[#E6C76B] hover:text-[#0B0C0E]"
                          >
                            {qr}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={followUpInput}
                        onChange={(e) => setFollowUpInput(e.target.value)}
                        placeholder="Responde breve (ej. 200g a la plancha, poco aceite)..."
                        className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-[#E6C76B]"
                      />
                      <button
                        type="button"
                        disabled={loadingNutrition || !followUpInput.trim()}
                        onClick={() => submitNutrition(followUpInput.trim())}
                        className="rounded-xl bg-[#E6C76B] px-3 py-2 text-xs font-black text-[#0B0C0E] disabled:opacity-50"
                      >
                        {loadingNutrition ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          "Enviar"
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {mealPhoto && (
                      <div className="relative inline-block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={mealPhoto.previewUrl}
                          alt="Foto comida"
                          className="h-20 w-20 rounded-xl border border-[#E6C76B]/50 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setMealPhoto(null)}
                          className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white"
                        >
                          ×
                        </button>
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handlePhotoPick}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Tomar o subir foto de tu comida"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-950 text-[#E6C76B] hover:border-[#E6C76B]"
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                      <input
                        type="text"
                        value={mealInput}
                        onChange={(e) => setMealInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            submitNutrition();
                          }
                        }}
                        placeholder={`Ej: carne a la plancha, arroz, aguacate...`}
                        className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-[#E6C76B]"
                      />
                      <button
                        type="button"
                        disabled={
                          loadingNutrition || (!mealInput.trim() && !mealPhoto)
                        }
                        onClick={() => submitNutrition()}
                        className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-[#E6C76B] px-3 text-xs font-black text-[#0B0C0E] disabled:opacity-50"
                      >
                        {loadingNutrition ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {nutError && (
                  <p className="text-xs text-rose-300">{nutError}</p>
                )}

                {/* Fixed 4-card verdict */}
                {latestVerdict && !latestVerdict.needs_followup && (
                  <div className="space-y-2 border-t border-zinc-800 pt-3">
                    <p className="text-[11px] font-bold text-zinc-300">
                      Última evaluación: {latestVerdict.meal_summary}
                    </p>
                    <div className="grid grid-cols-1 gap-2 text-xs">
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5">
                        <p className="font-black text-emerald-300">✓ Lo bueno</p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-zinc-200">
                          {latestVerdict.lo_bueno.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5">
                        <p className="font-black text-amber-300">
                          △ Qué mejorar
                        </p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-zinc-200">
                          {latestVerdict.que_mejorar.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-2.5">
                        <p className="font-black text-sky-300">↑ Qué aumentar</p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-zinc-200">
                          {latestVerdict.que_aumentar.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-2.5">
                        <p className="font-black text-rose-300">
                          ↓ Qué disminuir
                        </p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-zinc-200">
                          {latestVerdict.que_disminuir.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {/* Today's meal log list */}
                {dailyMeals.length > 0 && (
                  <div className="space-y-1.5 border-t border-zinc-800 pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Comidas registradas hoy ({dailyMeals.length})
                    </p>
                    {dailyMeals.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-extrabold uppercase text-[#E6C76B]">
                            {m.meal_slot}
                          </span>
                          <p className="truncate text-zinc-200">
                            {m.description}
                          </p>
                          <p className="text-[10px] text-zinc-400">
                            Prot ~{m.protein_min_g}–{m.protein_max_g}g · Fibra ~
                            {m.fiber_min_g}–{m.fiber_max_g}g
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeDailyMeal(m.id)}
                          className="shrink-0 rounded-lg p-1.5 text-zinc-500 hover:text-rose-400"
                          title="Eliminar comida"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================== PERSONAL MEAL PLAN & SUPERMARKET CHECKLIST ======================== */}
      {view === "mealplan" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setView("home")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#24272E] bg-[#131519] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al Lab</span>
            </button>
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold text-emerald-300">
              ~2,050–2,250 kcal · 145–160 g prot
            </span>
          </div>

          {/* Sub-tabs: Mi Día / Lista de Compras / Digestión */}
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#24272E] bg-[#111318] p-1">
            {(
              [
                { id: "day", label: "🍽 Mi Día" },
                { id: "shopping", label: "🛒 Compras" },
                { id: "digestion", label: "⏱ Digestión" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMealPlanTab(t.id)}
                className={`rounded-xl py-2 text-[11px] font-extrabold transition ${
                  mealPlanTab === t.id
                    ? "bg-[#E6C76B] text-[#0B0C0E]"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: HORARIO COMPLETO 5:00 AM -> 10:00 PM */}
          {mealPlanTab === "day" && (
            <div className="space-y-2.5">
              <div className="luxury-card rounded-3xl p-4 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#E6C76B]">
                  Tu Día Reestructurado · Despertar 5:00 AM · Pesas 6:30 AM
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Diseñado con lo mismo que ya compras (<strong>500 g</strong>{" "}
                  crudos, plátano maduro, papa, arroz, huevos, arepa,{" "}
                  <strong className="text-emerald-300">vainitas</strong> y{" "}
                  <strong className="text-emerald-300">espinacas</strong>) para
                  bajar grasa hacia 18%, recuperar masa magra (58+ kg) y dormir{" "}
                  <strong>7+ horas</strong>.
                </p>
              </div>

              {/* Pre-entreno 5:15 - 5:45 AM */}
              <div className="rounded-2xl border border-amber-400/40 bg-[#131519] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-amber-300">
                    ⚡ Pre-entreno · 5:15 – 5:45 AM
                  </span>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    Antes de las 6:30 AM
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong>Si eliges Avena (40–50 g con agua):</strong> tómala
                    a las <strong>5:15 AM</strong> (digiere en{" "}
                    <strong>60–90 min</strong> → llegas liviano y con energía a
                    las 6:30 AM).
                  </li>
                  <li>
                    <strong>Si eliges Cambur (más rápido):</strong>{" "}
                    <strong>1 cambur grande a las 5:45–6:00 AM</strong> (digiere
                    en solo <strong>25–40 min</strong> + potasio) + café negro +
                    agua.
                  </li>
                  <li className="text-zinc-400">
                    Evita huevos enteros o queso antes de las 6:30 AM porque la
                    grasa tarda 2–3 h en vaciar el estómago.
                  </li>
                </ul>
              </div>

              {/* 1. Desayuno Post-entreno */}
              <div className="rounded-2xl border border-[#24272E] bg-[#131519] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#E6C76B]">
                    1. Desayuno Post-Pesas · 8:00 – 8:30 AM
                  </span>
                  <span className="text-[10px] font-bold text-zinc-400">
                    ~38–42 g prot
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong>3 huevos enteros + 4 claras</strong> con{" "}
                    <strong className="text-emerald-300">
                      espinacas salteadas
                    </strong>{" "}
                    (poco aceite de oliva).
                  </li>
                  <li>
                    <strong>1 arepa mediana</strong> (~60–70 g harina) con queso
                    blanco fresco/paisa ligero o ¼ aguacate{" "}
                    <em>(o 50–60 g de avena + fruta si no la comiste a las 5:15)</em>.
                  </li>
                </ul>
              </div>

              {/* 2. Almuerzo */}
              <div className="rounded-2xl border border-[#24272E] bg-[#131519] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#E6C76B]">
                    2. Almuerzo · 1:00 – 2:00 PM
                  </span>
                  <span className="text-[10px] font-bold text-zinc-400">
                    ~50–55 g prot
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong>Primera mitad de tus 500 g crudos (250 g crudo):</strong>{" "}
                    el <strong>mejor momento del día</strong> para{" "}
                    <strong>solomo, pulpa de cerdo o carne molida de 1ra</strong>{" "}
                    (o pechuga).
                  </li>
                  <li>
                    <strong>200 g cocidos</strong> de{" "}
                    <strong>plátano maduro</strong> (plancha/horno/airfryer),{" "}
                    <strong>papa</strong> o arroz.
                  </li>
                  <li>
                    <strong>Bowl generoso de vainitas y espinacas</strong> (o
                    ensalada fresca) + 1 cdita de aceite de oliva crudo.
                  </li>
                </ul>
              </div>

              {/* 3. Media tarde / Pre-Cardio */}
              <div className="rounded-2xl border border-sky-500/35 bg-[#131519] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-sky-300">
                    3. Media tarde / Pre-Cardio · 5:00 – 5:30 PM
                  </span>
                  <span className="text-[10px] font-bold text-sky-200">
                    60–90 min antes
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-zinc-200 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-emerald-300">
                      Opción A (Mejor para tu sueño/HRV):
                    </strong>{" "}
                    segunda mitad de tus <strong>500 g crudos</strong> +{" "}
                    <strong>150–200 g de papa o plátano maduro</strong>{" "}
                    <em>(sin ensalada pesada aquí para ir ligero al cardio)</em>.
                  </li>
                  <li>
                    <strong>Opción B (Merienda rápida si cenas el pollo):</strong>{" "}
                    <strong>1 cambur o manzana</strong> +{" "}
                    <strong>1 yogur griego natural</strong> (o 1 scoop whey) +
                    10–12 almendras/nueces.
                  </li>
                </ul>
              </div>

              {/* 4. Cardio PM */}
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3 text-xs text-emerald-100 leading-relaxed">
                <strong className="text-emerald-300">
                  4. Cardio PM · 6:30 – 7:30 PM:
                </strong>{" "}
                <strong>30–40 min</strong> caminadora inclinada (6%–11% a 4.8
                km/h) en tu <strong>Zona 2 (136–145 lpm)</strong>. Día de pierna:
                20–25 min suaves al 5%–7%.
              </div>

              {/* 5. Cena pro-sueño */}
              <div className="rounded-2xl border border-[#24272E] bg-[#131519] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#E6C76B]">
                    5. Cena Ligera · 9:00 – 9:30 PM
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    Dormir 10 PM → 7 h
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-zinc-200 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong>Si usaste Opción A a media tarde:</strong> tortilla
                    de <strong>4 claras + 1 huevo</strong> con{" "}
                    <strong className="text-emerald-300">espinacas</strong> (o
                    150 g de <strong>pechuga / atún / pescado blanco</strong>) +{" "}
                    <strong className="text-emerald-300">vainitas</strong> o
                    ensalada con ¼ aguacate + 100–120 g de papa o 1 fruta
                    (kiwi/cambur).
                  </li>
                  <li>
                    <strong>Si usaste Opción B a media tarde:</strong> segunda
                    mitad de los 500 g, pero{" "}
                    <strong>solo pechuga o pescado</strong> (nunca carne molida
                    de 2da ni cerdo a las 9–10 pm) + 150 g papa/plátano +
                    vainitas/espinacas cocidas.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {/* TAB 2: LISTA DE COMPRAS INTERACTIVA */}
          {mealPlanTab === "shopping" && (
            <div className="space-y-3">
              {(() => {
                const totalItems = ANDRES_SHOPPING_GROUPS.reduce(
                  (acc, g) => acc + g.items.length,
                  0
                );
                const checkedCount = ANDRES_SHOPPING_GROUPS.reduce(
                  (acc, g) =>
                    acc + g.items.filter((it) => checkedShopping[it.id]).length,
                  0
                );
                return (
                  <div className="flex items-center justify-between rounded-2xl border border-[#24272E] bg-[#131519] px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-zinc-200">
                      En el carrito:{" "}
                      <strong className="text-emerald-300 tabular-nums">
                        {checkedCount} / {totalItems}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={resetShoppingList}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-300 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Limpiar lista</span>
                    </button>
                  </div>
                );
              })()}

              {ANDRES_SHOPPING_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className="rounded-2xl border border-[#24272E] bg-[#131519] p-3.5 space-y-2"
                >
                  <h4
                    className={`text-[11px] font-black uppercase tracking-wider ${group.accent}`}
                  >
                    {group.title}
                  </h4>
                  <div className="space-y-1.5">
                    {group.items.map((item) => {
                      const done = Boolean(checkedShopping[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleShoppingItem(item.id)}
                          className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                            done
                              ? "border-emerald-500/40 bg-emerald-500/10 opacity-70"
                              : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-black ${
                              done
                                ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                                : "border-zinc-600 bg-zinc-900 text-transparent"
                            }`}
                          >
                            ✓
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-bold ${
                                done
                                  ? "line-through text-emerald-200"
                                  : "text-white"
                              }`}
                            >
                              {item.label}
                            </p>
                            <p className="text-[10.5px] text-zinc-400 leading-snug">
                              {item.note}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: GUÍA RÁPIDA DE DIGESTIÓN & REGLAS */}
          {mealPlanTab === "digestion" && (
            <div className="space-y-2.5">
              <div className="rounded-2xl border border-[#24272E] bg-[#131519] p-3.5 space-y-2">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-black text-[#E6C76B]">
                  <Clock className="h-4 w-4" />
                  <span>Tiempos de digestión (Rutina 5:00 AM → 6:30 AM)</span>
                </h4>
                <div className="space-y-2 text-xs text-zinc-200 leading-relaxed">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5">
                    <p className="font-bold text-amber-300">
                      🍌 Cambur (banana): 25 – 40 minutos
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-300">
                      Energía rápida + potasio. Ideal a las{" "}
                      <strong>5:45–6:00 AM</strong> antes de entrenar pesas a
                      las 6:30 AM, o 30–45 min antes del cardio PM.
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5">
                    <p className="font-bold text-sky-300">
                      🥣 Avena (40–60 g con agua): 60 – 90 minutos
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-300">
                      Carbohidrato complejo de liberación sostenida. Si la comes
                      antes de entrenar, tómala a las{" "}
                      <strong>5:15–5:20 AM</strong> (sin mucha grasa encima). Si
                      no te da hambre tan temprano, pásala al desayuno
                      post-entreno (8:00 AM).
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5">
                    <p className="font-bold text-rose-300">
                      🥩 Carne roja / cerdo / huevos enteros: 2.5 – 4 horas
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-300">
                      Por eso <strong>NO</strong> convienen a las 5:30 AM antes
                      de entrenar ni a las 10:00 PM antes de dormir (mantienen
                      tu pulso nocturno alto y cortan el sueño profundo / HRV).
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 text-xs text-zinc-200 space-y-1.5">
                <p className="font-black text-emerald-300">
                  Regla de oro para levantarte a las 5:00 AM con energía:
                </p>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  Para cumplir <strong>≥ 7 horas de sueño</strong> despertándote
                  a las 5:00 AM necesitas estar dormido a más tardar a las{" "}
                  <strong>10:00 PM</strong>. Cenar ligero a las{" "}
                  <strong>9:00–9:15 PM</strong> (sin carnes grasosas) hace que
                  tu FC reposo baje rápido y tu HRV suba por encima de 35–40 ms.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================== DEDICATED 3D MOBILITY & JOINT CARE SECTION ======================== */}
      {view === "mobility" && (
        <AndresMobility3DPanel
          initialSex={profile.sex === "femenino" ? "female" : "male"}
          onBack={() => setView("home")}
        />
      )}
    </div>
  );
}
