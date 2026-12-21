import type { WeightUnit } from "@/types/database";

const LB_PER_KG = 2.2046226218;

export function kgToDisplay(kg: number, unit: WeightUnit): number {
  if (!Number.isFinite(kg)) return 0;
  if (unit === "lb") {
    return Math.round(kg * LB_PER_KG * 2) / 2; // round to nearest 0.5 lb
  }
  return Math.round(kg * 2) / 2; // round to nearest 0.5 kg
}

export function displayToKg(value: number, unit: WeightUnit): number {
  if (!Number.isFinite(value)) return 0;
  if (unit === "lb") {
    return Math.round((value / LB_PER_KG) * 100) / 100;
  }
  return Math.round(value * 100) / 100;
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  const val = kgToDisplay(kg, unit);
  return `${val} ${unit}`;
}

export function getWeightStep(unit: WeightUnit): number {
  return unit === "lb" ? 5 : 2.5;
}

/** Epley 1RM formula in kg */
export function estimate1RMKg(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export interface PlateBreakdown {
  barWeight: number;
  targetWeight: number;
  achievableWeight: number;
  perSide: { weight: number; count: number; colorClass: string }[];
  remainderPerSide: number;
}

const KG_PLATES = [
  { weight: 25, colorClass: "bg-rose-500 text-white border-rose-400" },
  { weight: 20, colorClass: "bg-blue-500 text-white border-blue-400" },
  { weight: 15, colorClass: "bg-amber-400 text-zinc-950 border-amber-300" },
  { weight: 10, colorClass: "bg-emerald-500 text-zinc-950 border-emerald-400" },
  { weight: 5, colorClass: "bg-zinc-100 text-zinc-950 border-white" },
  { weight: 2.5, colorClass: "bg-zinc-600 text-white border-zinc-500" },
  { weight: 1.25, colorClass: "bg-zinc-800 text-zinc-200 border-zinc-600" },
];

const LB_PLATES = [
  { weight: 45, colorClass: "bg-blue-500 text-white border-blue-400" },
  { weight: 35, colorClass: "bg-amber-400 text-zinc-950 border-amber-300" },
  { weight: 25, colorClass: "bg-emerald-500 text-zinc-950 border-emerald-400" },
  { weight: 10, colorClass: "bg-zinc-100 text-zinc-950 border-white" },
  { weight: 5, colorClass: "bg-zinc-600 text-white border-zinc-500" },
  { weight: 2.5, colorClass: "bg-zinc-800 text-zinc-200 border-zinc-600" },
];

export function calculatePlates(
  targetDisplayWeight: number,
  unit: WeightUnit,
  customBarWeight?: number
): PlateBreakdown {
  const barWeight = customBarWeight ?? (unit === "lb" ? 45 : 20);
  const catalog = unit === "lb" ? LB_PLATES : KG_PLATES;

  if (targetDisplayWeight <= barWeight) {
    return {
      barWeight,
      targetWeight: targetDisplayWeight,
      achievableWeight: barWeight,
      perSide: [],
      remainderPerSide: 0,
    };
  }

  let remainingPerSide = (targetDisplayWeight - barWeight) / 2;
  const perSide: { weight: number; count: number; colorClass: string }[] = [];

  for (const plate of catalog) {
    const count = Math.floor((remainingPerSide + 0.001) / plate.weight);
    if (count > 0) {
      perSide.push({ ...plate, count });
      remainingPerSide = Math.max(0, remainingPerSide - count * plate.weight);
    }
  }

  const loadedPerSide = perSide.reduce((sum, p) => sum + p.weight * p.count, 0);
  return {
    barWeight,
    targetWeight: targetDisplayWeight,
    achievableWeight: Math.round((barWeight + loadedPerSide * 2) * 100) / 100,
    perSide,
    remainderPerSide: Math.round(remainingPerSide * 100) / 100,
  };
}
