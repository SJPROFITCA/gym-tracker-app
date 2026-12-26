import { estimate1RMKg, formatWeight } from "@/lib/units";
import type {
  ExerciseCatalogItem,
  HealthMetric,
  MuscleGroup,
  WeightUnit,
  WorkoutLog,
} from "@/types/database";

export type BodyMapMuscleKey =
  | "pecho"
  | "espalda"
  | "biceps"
  | "triceps"
  | "hombro"
  | "piernas"
  | "abdomen";

export interface BodyMapMuscleStat {
  key: BodyMapMuscleKey;
  name: string;
  setsThisWeek: number;
  lastTrainedLabel: string;
  recoveryPct: number;
  topExerciseLabel: string;
}

export interface MonthCalendarDay {
  dayNumber: number;
  dateKey: string;
  isToday: boolean;
  isFuture: boolean;
  gym: boolean;
  cardio: boolean;
  abs: boolean;
  setsCount: number;
  muscles: string[];
  summaryLabel: string;
}

export interface MonthCalendarData {
  year: number;
  monthIndex: number;
  monthTitle: string;
  leadingBlanks: number;
  days: MonthCalendarDay[];
  totalGymDays: number;
  totalCardioDays: number;
  totalAbsDays: number;
}

export interface HeatmapCell {
  dateKey: string;
  dayNumber: number;
  monthShort: string;
  level: 0 | 1 | 2 | 3;
  setsCount: number;
  summaryText: string;
}

export interface AnnualHeatmapData {
  weeks: HeatmapCell[][];
  monthLabels: string[];
  totalActiveDays: number;
  avgDaysPerWeek: number;
  bestStreakDays: number;
  currentStreakDays: number;
  totalVolumeKg: number;
  bestPR: {
    exerciseName: string;
    est1RMKg: number;
    weightKg: number;
    reps: number;
  } | null;
}

export const BODY_MAP_ORDER: { key: BodyMapMuscleKey; name: string }[] = [
  { key: "pecho", name: "Pecho" },
  { key: "espalda", name: "Espalda" },
  { key: "biceps", name: "Bíceps" },
  { key: "triceps", name: "Tríceps" },
  { key: "hombro", name: "Hombro" },
  { key: "piernas", name: "Piernas" },
  { key: "abdomen", name: "Abdominales" },
];

const MONTHS_FULL = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

const MONTHS_SHORT = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
] as const;

const MUSCLE_SHORT_NAMES: Record<BodyMapMuscleKey, string> = {
  pecho: "Pecho",
  espalda: "Espalda",
  biceps: "Bíceps",
  triceps: "Tríceps",
  hombro: "Hombro",
  piernas: "Piernas",
  abdomen: "Abs",
};

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function isCardioLog(log: WorkoutLog): boolean {
  const name = normalizeText(log.exercise_name || "");
  const notes = normalizeText(log.notes || "");
  return (
    name.startsWith("cardio") ||
    notes.startsWith("cardio") ||
    /\b(caminadora|bicicleta|eliptica|escaladora|stairmaster|hiit|sprint|trotar|caminata|saltar la cuerda)\b/.test(
      name
    )
  );
}

function classifyBodyMapMuscle(
  log: WorkoutLog,
  catalogById: Map<string, MuscleGroup>,
  catalogByName: Map<string, MuscleGroup>
): BodyMapMuscleKey | null {
  if (isCardioLog(log)) return null;

  const mg =
    (log.exercise_id ? catalogById.get(log.exercise_id) : undefined) ??
    catalogByName.get(normalizeText(log.exercise_name || "")) ??
    null;

  if (mg === "pecho") return "pecho";
  if (mg === "espalda") return "espalda";
  if (mg === "biceps") return "biceps";
  if (mg === "triceps") return "triceps";
  if (mg === "hombros") return "hombro";
  if (mg === "piernas" || mg === "gluteos" || mg === "pantorrillas") {
    return "piernas";
  }
  if (mg === "core") return "abdomen";

  const name = normalizeText(log.exercise_name || "");
  const notes = normalizeText(log.notes || "");
  if (
    notes.includes("abdominal") ||
    notes.includes("abdomen") ||
    /\b(abdomen|abdominal|crunch|plancha|plank|elevacion de piernas|rueda abdominal|oblicuo|russian twist)\b/.test(
      name
    )
  ) {
    return "abdomen";
  }
  if (
    /\b(pecho|press banca|banco plano|press inclinado|press declinado|apertura|fondos en paralelas|cruces en polea|pectoral|bench press)\b/.test(
      name
    )
  ) {
    return "pecho";
  }
  if (/\b(espalda|jalon|dominada|remo|pullover|lat pulldown|dorsal|trapecio)\b/.test(name)) {
    return "espalda";
  }
  if (/\b(bicep|curl|martillo|predicador|concentrado)\b/.test(name)) {
    return "biceps";
  }
  if (/\b(tricep|press frances|extension en polea|patada|rompecraneos)\b/.test(name)) {
    return "triceps";
  }
  if (/\b(hombro|press militar|elevacion lateral|elevacion frontal|pajaros|deltoide|arnold|face pull)\b/.test(name)) {
    return "hombro";
  }
  if (
    /\b(pierna|sentadilla|prensa|zancada|bulgara|femoral|cuadricep|extension de pierna|curl femoral|gluteo|hip thrust|gemelo|pantorrilla|peso muerto|squat|lunge)\b/.test(
      name
    )
  ) {
    return "piernas";
  }
  return null;
}

function buildCatalogMaps(catalog: ExerciseCatalogItem[]) {
  const byId = new Map<string, MuscleGroup>();
  const byName = new Map<string, MuscleGroup>();
  for (const item of catalog) {
    byId.set(item.id, item.muscle_group);
    byName.set(normalizeText(item.name), item.muscle_group);
  }
  return { byId, byName };
}

function getMondayStart(ref: Date): Date {
  const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const jsDay = today.getDay();
  const diff = jsDay === 0 ? -6 : 1 - jsDay;
  const mon = new Date(today);
  mon.setDate(today.getDate() + diff);
  return mon;
}

function relativeDayLabel(lastTs: number | null, ref: Date): string {
  if (!lastTs) return "Sin registro reciente";
  const todayStart = new Date(
    ref.getFullYear(),
    ref.getMonth(),
    ref.getDate()
  ).getTime();
  const d = new Date(lastTs);
  const logDayStart = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate()
  ).getTime();
  const diffDays = Math.round((todayStart - logDayStart) / 86_400_000);
  if (diffDays <= 0) return "Hoy";
  if (diffDays === 1) return "Ayer";
  if (diffDays < 7) return `Hace ${diffDays} días`;
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function computeBodyMapStats(
  logs: WorkoutLog[],
  catalog: ExerciseCatalogItem[],
  unit: WeightUnit,
  refDate: Date
): Record<BodyMapMuscleKey, BodyMapMuscleStat> {
  const { byId, byName } = buildCatalogMaps(catalog);
  const mondayMs = getMondayStart(refDate).getTime();
  const sundayEndMs = mondayMs + 7 * 86_400_000;
  const nowMs = refDate.getTime();

  const setsWeek: Record<BodyMapMuscleKey, number> = {
    pecho: 0,
    espalda: 0,
    biceps: 0,
    triceps: 0,
    hombro: 0,
    piernas: 0,
    abdomen: 0,
  };
  const lastMs: Record<BodyMapMuscleKey, number | null> = {
    pecho: null,
    espalda: null,
    biceps: null,
    triceps: null,
    hombro: null,
    piernas: null,
    abdomen: null,
  };
  const topEx: Record<
    BodyMapMuscleKey,
    { name: string; weightKg: number; reps: number } | null
  > = {
    pecho: null,
    espalda: null,
    biceps: null,
    triceps: null,
    hombro: null,
    piernas: null,
    abdomen: null,
  };

  for (const log of logs) {
    if (!log.completed) continue;
    const ts = new Date(log.performed_at).getTime();
    if (!Number.isFinite(ts)) continue;

    const muscle = classifyBodyMapMuscle(log, byId, byName);
    if (!muscle) continue;

    if (ts >= mondayMs && ts < sundayEndMs) {
      setsWeek[muscle] += 1;
    }
    if (!lastMs[muscle] || ts > lastMs[muscle]!) {
      lastMs[muscle] = ts;
    }

    const w = Number(log.weight_kg) || 0;
    const r = Number(log.reps_completed) || 0;
    const curTop = topEx[muscle];
    if (
      !curTop ||
      w > curTop.weightKg ||
      (w === curTop.weightKg && r > curTop.reps)
    ) {
      topEx[muscle] = { name: log.exercise_name, weightKg: w, reps: r };
    }
  }

  const out = {} as Record<BodyMapMuscleKey, BodyMapMuscleStat>;
  for (const { key, name } of BODY_MAP_ORDER) {
    const last = lastMs[key];
    const hoursSince = last ? Math.max(0, (nowMs - last) / 3_600_000) : 999;
    const recoveryHours = key === "piernas" || key === "espalda" ? 72 : 48;
    const recoveryPct = last
      ? Math.min(100, Math.max(25, Math.round((hoursSince / recoveryHours) * 100)))
      : 100;

    const top = topEx[key];
    const topExerciseLabel = top
      ? top.weightKg > 0
        ? `${top.name} · ${formatWeight(top.weightKg, unit)}`
        : `${top.name} · ${top.reps} reps`
      : "Aún sin registros";

    out[key] = {
      key,
      name,
      setsThisWeek: setsWeek[key],
      lastTrainedLabel: relativeDayLabel(last, refDate),
      recoveryPct,
      topExerciseLabel,
    };
  }

  return out;
}

export function computeMonthCalendar(
  logs: WorkoutLog[],
  catalog: ExerciseCatalogItem[],
  year: number,
  monthIndex: number,
  refDate: Date
): MonthCalendarData {
  const { byId, byName } = buildCatalogMaps(catalog);
  const firstOfMonth = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const jsDow = firstOfMonth.getDay(); // 0=Sun..6=Sat
  const leadingBlanks = jsDow === 0 ? 6 : jsDow - 1; // Monday-first

  const todayKey = toLocalDateKey(refDate);
  const todayStart = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  ).getTime();

  const dayMap = new Map<
    string,
    {
      gym: boolean;
      cardio: boolean;
      abs: boolean;
      setsCount: number;
      muscles: Set<string>;
    }
  >();

  for (const log of logs) {
    if (!log.completed) continue;
    const dt = new Date(log.performed_at);
    if (Number.isNaN(dt.getTime())) continue;
    if (dt.getFullYear() !== year || dt.getMonth() !== monthIndex) continue;

    const key = toLocalDateKey(dt);
    let bucket = dayMap.get(key);
    if (!bucket) {
      bucket = {
        gym: false,
        cardio: false,
        abs: false,
        setsCount: 0,
        muscles: new Set<string>(),
      };
      dayMap.set(key, bucket);
    }

    if (isCardioLog(log)) {
      bucket.cardio = true;
      continue;
    }

    const muscle = classifyBodyMapMuscle(log, byId, byName);
    if (muscle === "abdomen") {
      bucket.abs = true;
      bucket.gym = true;
      bucket.setsCount += 1;
    } else {
      bucket.gym = true;
      bucket.setsCount += 1;
      if (muscle) {
        bucket.muscles.add(MUSCLE_SHORT_NAMES[muscle]);
      }
    }
  }

  const days: MonthCalendarDay[] = [];
  let totalGymDays = 0;
  let totalCardioDays = 0;
  let totalAbsDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIndex, d);
    const key = toLocalDateKey(dt);
    const isToday = key === todayKey;
    const isFuture = dt.getTime() > todayStart;
    const bucket = dayMap.get(key);

    const gym = Boolean(bucket?.gym);
    const cardio = Boolean(bucket?.cardio);
    const abs = Boolean(bucket?.abs);
    const setsCount = bucket?.setsCount || 0;
    const muscles = bucket ? Array.from(bucket.muscles) : [];

    if (gym) totalGymDays += 1;
    if (cardio) totalCardioDays += 1;
    if (abs) totalAbsDays += 1;

    let summaryLabel = isFuture ? "Día próximo" : "Descanso";
    if (gym || cardio || abs) {
      const parts: string[] = [];
      if (muscles.length > 0) parts.push(muscles.join(" + "));
      else if (gym) parts.push("Entrenamiento");
      if (setsCount > 0) parts.push(`${setsCount} serie${setsCount === 1 ? "" : "s"}`);
      if (cardio) parts.push("Cardio");
      if (abs) parts.push("Abdominales");
      summaryLabel = parts.join(" · ");
    } else if (isToday) {
      summaryLabel = "Hoy · Sesión pendiente o descanso";
    }

    days.push({
      dayNumber: d,
      dateKey: key,
      isToday,
      isFuture,
      gym,
      cardio,
      abs,
      setsCount,
      muscles,
      summaryLabel,
    });
  }

  return {
    year,
    monthIndex,
    monthTitle: `${MONTHS_FULL[monthIndex]} ${year}`,
    leadingBlanks,
    days,
    totalGymDays,
    totalCardioDays,
    totalAbsDays,
  };
}

export function computeAnnualHeatmap(
  logs: WorkoutLog[],
  catalog: ExerciseCatalogItem[],
  refDate: Date
): AnnualHeatmapData {
  const { byId, byName } = buildCatalogMaps(catalog);

  // Aggregate all logs by local date key
  const byDate = new Map<
    string,
    { sets: number; hasCardio: boolean; hasAbs: boolean; muscles: Set<string> }
  >();

  let totalVolumeKg = 0;
  let bestPR: AnnualHeatmapData["bestPR"] = null;

  for (const log of logs) {
    if (!log.completed) continue;
    const dt = new Date(log.performed_at);
    if (Number.isNaN(dt.getTime())) continue;
    const key = toLocalDateKey(dt);

    let entry = byDate.get(key);
    if (!entry) {
      entry = { sets: 0, hasCardio: false, hasAbs: false, muscles: new Set() };
      byDate.set(key, entry);
    }

    if (isCardioLog(log)) {
      entry.hasCardio = true;
    } else {
      entry.sets += 1;
      const muscle = classifyBodyMapMuscle(log, byId, byName);
      if (muscle === "abdomen") entry.hasAbs = true;
      else if (muscle) entry.muscles.add(MUSCLE_SHORT_NAMES[muscle]);

      const w = Number(log.weight_kg) || 0;
      const r = Number(log.reps_completed) || 0;
      if (w > 0 && r > 0) {
        totalVolumeKg += w * r;
        const est1RM = estimate1RMKg(w, r);
        if (!bestPR || est1RM > bestPR.est1RMKg) {
          bestPR = {
            exerciseName: log.exercise_name,
            est1RMKg: Math.round(est1RM * 10) / 10,
            weightKg: w,
            reps: r,
          };
        }
      }
    }
  }

  // Build 26 Monday-aligned weeks ending on the current week
  const totalWeeks = 26;
  const currentMonday = getMondayStart(refDate);
  const startMonday = new Date(currentMonday);
  startMonday.setDate(currentMonday.getDate() - (totalWeeks - 1) * 7);

  const weeks: HeatmapCell[][] = [];
  const monthLabels: string[] = [];
  const seenMonths = new Set<string>();

  for (let w = 0; w < totalWeeks; w++) {
    const col: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(startMonday);
      dt.setDate(startMonday.getDate() + w * 7 + d);
      const key = toLocalDateKey(dt);
      const mShort = MONTHS_SHORT[dt.getMonth()];
      const mUnique = `${dt.getFullYear()}-${dt.getMonth()}`;
      if (d === 0 && !seenMonths.has(mUnique)) {
        seenMonths.add(mUnique);
        monthLabels.push(mShort);
      }

      const info = byDate.get(key);
      let level: 0 | 1 | 2 | 3 = 0;
      let summaryText = `${dt.getDate()} ${mShort} · Descanso`;

      if (info) {
        const extraCombo = info.hasCardio || info.hasAbs;
        if (info.sets >= 16 || (info.sets >= 8 && extraCombo)) level = 3;
        else if (info.sets >= 6) level = 2;
        else level = 1;

        const parts: string[] = [];
        if (info.muscles.size > 0) parts.push(Array.from(info.muscles).slice(0, 3).join(" + "));
        if (info.sets > 0) parts.push(`${info.sets} series`);
        if (info.hasCardio) parts.push("Cardio");
        if (info.hasAbs) parts.push("Abs");
        summaryText = `${dt.getDate()} ${mShort} · ${parts.join(" · ") || "Actividad"}`;
      }

      col.push({
        dateKey: key,
        dayNumber: dt.getDate(),
        monthShort: mShort,
        level,
        setsCount: info?.sets || 0,
        summaryText,
      });
    }
    weeks.push(col);
  }

  // Compute streaks across all active dates
  const sortedDates = Array.from(byDate.keys()).sort();
  let bestStreak = 0;
  let running = 0;
  let prevMs: number | null = null;
  for (const key of sortedDates) {
    const [y, m, d] = key.split("-").map(Number);
    const ms = new Date(y, m - 1, d).getTime();
    if (prevMs !== null && Math.round((ms - prevMs) / 86_400_000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevMs = ms;
  }

  // Current active streak (ending today or yesterday)
  let currentStreak = 0;
  const cursor = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  );
  if (!byDate.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (byDate.has(toLocalDateKey(cursor))) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const totalActiveDays = byDate.size;
  const weeksSpan = Math.max(
    1,
    sortedDates.length >= 2
      ? Math.max(
          1,
          (new Date(sortedDates[sortedDates.length - 1]).getTime() -
            new Date(sortedDates[0]).getTime()) /
            (7 * 86_400_000)
        )
      : 1
  );

  return {
    weeks,
    monthLabels: monthLabels.slice(-6),
    totalActiveDays,
    avgDaysPerWeek: Math.round((totalActiveDays / Math.min(26, weeksSpan)) * 10) / 10,
    bestStreakDays: bestStreak,
    currentStreakDays: currentStreak,
    totalVolumeKg: Math.round(totalVolumeKg),
    bestPR,
  };
}

export function computeGoalCountdown(
  goalDate: string | null | undefined,
  startDate: string | null | undefined,
  refDate: Date
): { daysLeft: number; progressPct: number; formattedTargetDate: string } | null {
  if (!goalDate) return null;
  const parts = goalDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;

  const [y, m, d] = parts;
  const targetLocal = new Date(y, m - 1, d);
  const todayLocal = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  );
  const daysLeft = Math.round(
    (targetLocal.getTime() - todayLocal.getTime()) / 86_400_000
  );

  let progressPct = 0;
  if (startDate) {
    const sp = startDate.split("-").map(Number);
    if (sp.length === 3 && sp.every((n) => Number.isFinite(n))) {
      const startLocal = new Date(sp[0], sp[1] - 1, sp[2]);
      const totalSpan = Math.max(
        1,
        Math.round((targetLocal.getTime() - startLocal.getTime()) / 86_400_000)
      );
      const elapsed = Math.round(
        (todayLocal.getTime() - startLocal.getTime()) / 86_400_000
      );
      progressPct = Math.min(
        100,
        Math.max(0, Math.round((elapsed / totalSpan) * 100))
      );
    }
  }

  return {
    daysLeft,
    progressPct,
    formattedTargetDate: `${d} ${MONTHS_SHORT[m - 1]} ${y}`,
  };
}

export function getLatestWeightKg(healthMetrics: HealthMetric[]): number | null {
  for (const hm of healthMetrics) {
    if (hm.weight_kg !== null && Number(hm.weight_kg) > 0) {
      return Number(hm.weight_kg);
    }
  }
  return null;
}
