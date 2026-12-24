import type {
  ExerciseCatalogItem,
  MuscleGroup,
  WorkoutLog,
} from "@/types/database";

export type SixMuscleKey =
  | "pecho"
  | "espalda"
  | "biceps"
  | "triceps"
  | "hombro"
  | "piernas";

export interface SixMuscleMeta {
  key: SixMuscleKey;
  label: string;
  short3: string;
  short2: string;
}

export const SIX_MUSCLES: SixMuscleMeta[] = [
  { key: "pecho", label: "Pecho", short3: "PEC", short2: "PE" },
  { key: "espalda", label: "Espalda", short3: "ESP", short2: "ES" },
  { key: "biceps", label: "Bíceps", short3: "BÍC", short2: "BI" },
  { key: "triceps", label: "Tríceps", short3: "TRÍ", short2: "TR" },
  { key: "hombro", label: "Hombro", short3: "HOM", short2: "HO" },
  { key: "piernas", label: "Piernas", short3: "PIE", short2: "PI" },
];

// Monday to Sunday: L M M J V S D (exact user preference)
export const WEEK_DAYS_META = [
  { index: 0, letter: "L", short: "Lun" },
  { index: 1, letter: "M", short: "Mar" },
  { index: 2, letter: "M", short: "Mié" },
  { index: 3, letter: "J", short: "Jue" },
  { index: 4, letter: "V", short: "Vie" },
  { index: 5, letter: "S", short: "Sáb" },
  { index: 6, letter: "D", short: "Dom" },
] as const;

export interface WeeklyDaySummary {
  index: number; // 0 = Lun .. 6 = Dom
  letter: string;
  short: string;
  dateKey: string;
  isToday: boolean;
  gymDone: boolean;
  cardioDone: boolean;
  absDone: boolean;
  muscles: SixMuscleKey[];
}

export interface WeeklyMuscleSummary extends SixMuscleMeta {
  daysCount: number;
  dayIndices: number[];
  done: boolean;
  extraCount: number;
  isRepeated: boolean;
}

export interface WeeklySummaryData {
  weekRangeLabel: string;
  days: WeeklyDaySummary[];
  gymDaysCount: number;
  cardioDaysCount: number;
  absDaysCount: number;
  muscles: WeeklyMuscleSummary[];
  musclesCompletedCount: number;
  extraMuscles: WeeklyMuscleSummary[];
  totalExtraSessions: number;
}

const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

function localDateKey(d: Date): string {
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

function isAbsLog(
  log: WorkoutLog,
  catalogMuscle: MuscleGroup | null
): boolean {
  if (catalogMuscle === "core") return true;
  const name = normalizeText(log.exercise_name || "");
  const notes = normalizeText(log.notes || "");
  if (notes.includes("abdominal") || notes.includes("abdomen")) return true;
  return /\b(abdomen|abdominal|crunch|plancha|plank|elevacion de piernas|rueda abdominal|oblicuo|russian twist|sit up|leg raise)\b/.test(
    name
  );
}

function mapMuscleGroupToSix(
  mg: MuscleGroup | null,
  exerciseName: string
): SixMuscleKey | null {
  if (mg === "pecho") return "pecho";
  if (mg === "espalda") return "espalda";
  if (mg === "biceps") return "biceps";
  if (mg === "triceps") return "triceps";
  if (mg === "hombros") return "hombro";
  if (mg === "piernas" || mg === "gluteos" || mg === "pantorrillas") {
    return "piernas";
  }

  // Fallback keyword classification for custom or renamed exercises
  const name = normalizeText(exerciseName);
  if (/\b(pecho|press banca|banco plano|press inclinado|press declinado|apertura|fondos en paralelas|cruces en polea|pectoral|chest|bench press)\b/.test(name)) {
    return "pecho";
  }
  if (/\b(espalda|jalon|dominada|remo|peso muerto rumano espalda|pullover|facepull espalda|lat pulldown|dorsal|trapecio)\b/.test(name)) {
    return "espalda";
  }
  if (/\b(bicep|curl|martillo|predicador|concentrado)\b/.test(name)) {
    return "biceps";
  }
  if (/\b(tricep|press frances|extension en polea|patada|rompecraneos|fondos entre bancos)\b/.test(name)) {
    return "triceps";
  }
  if (/\b(hombro|press militar|elevacion lateral|elevacion frontal|pajaros|deltoide|arnold|face pull)\b/.test(name)) {
    return "hombro";
  }
  if (/\b(pierna|sentadilla|prensa|zancada|bulgara|femoral|cuadricep|extension de pierna|curl femoral|gluteo|hip thrust|gemelo|pantorrilla|peso muerto|squat|lunge)\b/.test(name)) {
    return "piernas";
  }
  return null;
}

export function computeWeeklySummary(
  logs: WorkoutLog[],
  catalog: ExerciseCatalogItem[],
  referenceDate: Date = new Date()
): WeeklySummaryData {
  // Start of current week (Monday 00:00 local time)
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const jsDay = today.getDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(today);
  monday.setDate(today.getDate() + diffToMonday);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const todayKey = localDateKey(today);

  const dayIndexByDateKey = new Map<string, number>();
  const days: WeeklyDaySummary[] = WEEK_DAYS_META.map((meta) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + meta.index);
    const key = localDateKey(d);
    dayIndexByDateKey.set(key, meta.index);
    return {
      index: meta.index,
      letter: meta.letter,
      short: meta.short,
      dateKey: key,
      isToday: key === todayKey,
      gymDone: false,
      cardioDone: false,
      absDone: false,
      muscles: [],
    };
  });

  // Build fast catalog lookups
  const catalogById = new Map<string, MuscleGroup>();
  const catalogByName = new Map<string, MuscleGroup>();
  for (const item of catalog) {
    catalogById.set(item.id, item.muscle_group);
    catalogByName.set(normalizeText(item.name), item.muscle_group);
  }

  const muscleDaySets: Record<SixMuscleKey, Set<number>> = {
    pecho: new Set<number>(),
    espalda: new Set<number>(),
    biceps: new Set<number>(),
    triceps: new Set<number>(),
    hombro: new Set<number>(),
    piernas: new Set<number>(),
  };

  for (const log of logs) {
    if (!log.completed) continue;
    const dt = new Date(log.performed_at);
    if (Number.isNaN(dt.getTime())) continue;
    const key = localDateKey(dt);
    const dayIdx = dayIndexByDateKey.get(key);
    if (dayIdx === undefined) continue;

    const dayEntry = days[dayIdx];

    if (isCardioLog(log)) {
      dayEntry.cardioDone = true;
      continue;
    }

    const mg =
      (log.exercise_id ? catalogById.get(log.exercise_id) : undefined) ??
      catalogByName.get(normalizeText(log.exercise_name || "")) ??
      null;

    if (isAbsLog(log, mg)) {
      dayEntry.absDone = true;
      dayEntry.gymDone = true;
      continue;
    }

    // Regular strength exercise
    dayEntry.gymDone = true;
    const six = mapMuscleGroupToSix(mg, log.exercise_name || "");
    if (six) {
      muscleDaySets[six].add(dayIdx);
      if (!dayEntry.muscles.includes(six)) {
        dayEntry.muscles.push(six);
      }
    }
  }

  const muscles: WeeklyMuscleSummary[] = SIX_MUSCLES.map((m) => {
    const indices = Array.from(muscleDaySets[m.key]).sort((a, b) => a - b);
    return {
      ...m,
      daysCount: indices.length,
      dayIndices: indices,
      done: indices.length >= 1,
      extraCount: Math.max(0, indices.length - 1),
      isRepeated: indices.length >= 2,
    };
  });

  const extraMuscles = muscles
    .filter((m) => m.isRepeated)
    .sort((a, b) => {
      const aLast = a.dayIndices[a.dayIndices.length - 1] ?? -1;
      const bLast = b.dayIndices[b.dayIndices.length - 1] ?? -1;
      return bLast - aLast || b.daysCount - a.daysCount;
    });

  const weekRangeLabel = `${monday.getDate()} ${MONTHS_SHORT[monday.getMonth()]} – ${sunday.getDate()} ${MONTHS_SHORT[sunday.getMonth()]}`;

  return {
    weekRangeLabel,
    days,
    gymDaysCount: days.filter((d) => d.gymDone).length,
    cardioDaysCount: days.filter((d) => d.cardioDone).length,
    absDaysCount: days.filter((d) => d.absDone).length,
    muscles,
    musclesCompletedCount: muscles.filter((m) => m.done).length,
    extraMuscles,
    totalExtraSessions: extraMuscles.reduce((sum, m) => sum + m.extraCount, 0),
  };
}
