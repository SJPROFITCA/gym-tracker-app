import type { EquipmentType, MuscleGroup, SessionType } from "@/types/database";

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
