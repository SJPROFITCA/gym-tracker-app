import type {
  CardioIntensity,
  CardioModality,
  EquipmentType,
  ExperienceLevel,
  MuscleGroup,
  SessionType,
  StudentSex,
} from "@/types/database";

export const SESSION_TYPE_META: Record<
  SessionType,
  { label: string; shortLabel: string; badgeClass: string; dotColor: string }
> = {
  carga_alta: {
    label: "Carga Alta",
    shortLabel: "Pesado",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    dotColor: "#fb7185",
  },
  carga_baja: {
    label: "Carga Baja",
    shortLabel: "Liviano",
    badgeClass: "border-sky-500/40 bg-sky-500/15 text-sky-300",
    dotColor: "#38bdf8",
  },
  tecnica: {
    label: "Técnica",
    shortLabel: "Técnica",
    badgeClass: "border-violet-500/40 bg-violet-500/15 text-violet-300",
    dotColor: "#a78bfa",
  },
};

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  pecho: "Pecho",
  espalda: "Espalda",
  piernas: "Piernas",
  gluteos: "Glúteos",
  hombros: "Hombros",
  biceps: "Bíceps",
  triceps: "Tríceps",
  core: "Core / Abdomen",
  pantorrillas: "Pantorrillas",
  antebrazos: "Antebrazos",
};

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  mancuernas: "Mancuernas",
  barra: "Barra con discos",
  barra_z: "Barra Z",
  polea: "Polea",
  maquina: "Máquina",
  banco: "Banco",
  kettlebell: "Kettlebell (Pesa rusa)",
  peso_corporal: "Peso corporal",
  otro: "Otro",
};

export const MUSCLE_GROUPS: MuscleGroup[] = [
  "pecho",
  "espalda",
  "piernas",
  "gluteos",
  "hombros",
  "biceps",
  "triceps",
  "core",
  "pantorrillas",
  "antebrazos",
];

export const EQUIPMENT_TYPES: EquipmentType[] = [
  "mancuernas",
  "barra",
  "barra_z",
  "polea",
  "maquina",
  "banco",
  "kettlebell",
  "peso_corporal",
  "otro",
];

export const ROUTINE_LIMITS = {
  MIN_CIRCUITS: 1,
  MAX_CIRCUITS: 4,
  MIN_EXERCISES_PER_CIRCUIT: 1,
  MAX_EXERCISES_PER_CIRCUIT: 6,
  MIN_REPS: 8,
  MAX_REPS: 15,
  QUICK_REPS: [8, 10, 12, 15] as const,
} as const;

export function clampTargetReps(value: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 12;
  return Math.min(ROUTINE_LIMITS.MAX_REPS, Math.max(ROUTINE_LIMITS.MIN_REPS, n));
}

export const CARDIO_MODALITY_LABELS: Record<CardioModality, string> = {
  caminadora: "Caminadora (inclinada / trote)",
  bicicleta: "Bicicleta estática / Spinning",
  eliptica: "Elíptica",
  escaladora: "Escaladora (StairMaster)",
  remo: "Remo ergómetro",
  cuerda: "Saltar la cuerda",
  hiit: "Intervalos HIIT / Sprints",
  caminata: "Caminata libre",
};

export const CARDIO_MODALITIES: CardioModality[] = [
  "caminadora",
  "escaladora",
  "bicicleta",
  "eliptica",
  "remo",
  "cuerda",
  "hiit",
  "caminata",
];

export const CARDIO_INTENSITY_META: Record<
  CardioIntensity,
  { label: string; shortLabel: string; hint: string }
> = {
  zona_2: {
    label: "Zona 2 · Quema grasa",
    shortLabel: "Zona 2",
    hint: "Ritmo constante donde puedes hablar (60–70% FC máx)",
  },
  moderado: {
    label: "Moderado constante",
    shortLabel: "Moderado",
    hint: "Ritmo aeróbico firme y sostenido (70–80% FC máx)",
  },
  hiit: {
    label: "HIIT · Intervalos",
    shortLabel: "HIIT",
    hint: "Picos intensos alternados con recuperación activa",
  },
};

export const CARDIO_DURATION_PRESETS = [10, 15, 20, 30, 45] as const;

export const EXPERIENCE_LEVEL_LABELS: Record<ExperienceLevel, string> = {
  base: "Base",
  intermedio: "Intermedio",
  avanzado: "Avanzado",
  elite: "Élite",
};

export const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  "base",
  "intermedio",
  "avanzado",
  "elite",
];

export const STUDENT_SEX_LABELS: Record<StudentSex, { label: string; short: string }> = {
  masculino: { label: "Masculino", short: "H" },
  femenino: { label: "Femenino", short: "M" },
  otro: { label: "Otro", short: "Otro" },
};
