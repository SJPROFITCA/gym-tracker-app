import type { ExerciseCatalogItem, MuscleGroup } from "@/types/database";

export type MovementPattern =
  | "press_plano"
  | "press_inclinado"
  | "press_declinado"
  | "aperturas"
  | "jalon_vertical"
  | "remo_horizontal"
  | "sentadilla"
  | "bisagra_femoral"
  | "curl_femoral"
  | "unilateral_pierna"
  | "gluteo_empuje"
  | "press_hombro"
  | "vuelos_laterales"
  | "deltoide_posterior"
  | "trapecio"
  | "curl_biceps"
  | "ext_triceps"
  | "gemelos"
  | "core_flexion"
  | "core_estabilidad"
  | "antebrazos"
  | "general";

export function detectMovementPattern(
  name: string,
  muscleGroup?: MuscleGroup | string | null
): MovementPattern {
  const n = name.toLowerCase();

  if (muscleGroup === "pecho") {
    if (n.includes("inclinad")) return n.includes("apertura") ? "aperturas" : "press_inclinado";
    if (n.includes("declinad")) return "press_declinado";
    if (n.includes("apertura") || n.includes("cruce") || n.includes("mariposa") || n.includes("pec deck")) {
      return "aperturas";
    }
    if (n.includes("press") || n.includes("flexion") || n.includes("fondo")) {
      return "press_plano";
    }
  }

  if (muscleGroup === "espalda") {
    if (n.includes("jalón") || n.includes("jalon") || n.includes("dominada") || n.includes("pullover")) {
      return "jalon_vertical";
    }
    if (n.includes("remo")) return "remo_horizontal";
    if (n.includes("hiperextensi") || n.includes("rack pull")) return "bisagra_femoral";
  }

  if (muscleGroup === "piernas") {
    if (n.includes("sentadilla") || n.includes("prensa") || n.includes("hack") || n.includes("sillón")) {
      return n.includes("búlgara") || n.includes("bulgara") || n.includes("split")
        ? "unilateral_pierna"
        : "sentadilla";
    }
    if (n.includes("zancada") || n.includes("estocada") || n.includes("step-up") || n.includes("subida")) {
      return "unilateral_pierna";
    }
    if (n.includes("peso muerto") || n.includes("buenos días") || n.includes("buenos dias")) {
      return "bisagra_femoral";
    }
    if (n.includes("femoral") || n.includes("camilla")) {
      return "curl_femoral";
    }
  }

  if (muscleGroup === "gluteos") {
    return "gluteo_empuje";
  }

  if (muscleGroup === "hombros") {
    if (n.includes("press")) return "press_hombro";
    if (n.includes("lateral")) return "vuelos_laterales";
    if (n.includes("posterior") || n.includes("pájaro") || n.includes("pajaro") || n.includes("face pull")) {
      return "deltoide_posterior";
    }
    if (n.includes("trapecio") || n.includes("encogimiento")) return "trapecio";
  }

  if (muscleGroup === "biceps") return "curl_biceps";
  if (muscleGroup === "triceps") return "ext_triceps";
  if (muscleGroup === "pantorrillas") return "gemelos";
  if (muscleGroup === "antebrazos") return "antebrazos";

  if (muscleGroup === "core") {
    if (n.includes("plancha") || n.includes("pallof") || n.includes("rueda")) {
      return "core_estabilidad";
    }
    return "core_flexion";
  }

  return "general";
}

export interface RankedVariant {
  exercise: ExerciseCatalogItem;
  tier: "exact_other_equip" | "exact_same_equip" | "same_muscle_other_equip" | "same_muscle";
  badgeLabel: string;
}

/**
 * Ranks catalog exercises that work the same muscle/pattern in a different way
 * (e.g., Flat Barbell Bench Press -> Flat Dumbbell Bench Press, Machine Chest Press, Cable Chest Press).
 */
export function getSmartExerciseVariants(
  catalog: ExerciseCatalogItem[],
  current: {
    exerciseId?: string | null;
    name: string;
    muscleGroup?: MuscleGroup | string | null;
    equipment?: string | null;
  }
): RankedVariant[] {
  const currentCatalogItem = current.exerciseId
    ? catalog.find((c) => c.id === current.exerciseId)
    : catalog.find((c) => c.name.toLowerCase() === current.name.toLowerCase());

  const targetMuscle = currentCatalogItem?.muscle_group || current.muscleGroup;
  const currentEquip = currentCatalogItem?.equipment || current.equipment || null;
  const targetPattern = detectMovementPattern(current.name, targetMuscle);

  const candidates = catalog.filter((c) => {
    if (currentCatalogItem && c.id === currentCatalogItem.id) return false;
    if (c.name.toLowerCase() === current.name.toLowerCase()) return false;
    if (targetMuscle && c.muscle_group !== targetMuscle) return false;
    return true;
  });

  const ranked: RankedVariant[] = candidates.map((c) => {
    const p = detectMovementPattern(c.name, c.muscle_group);
    const samePattern = targetPattern !== "general" && p === targetPattern;
    const otherEquip = Boolean(currentEquip && c.equipment !== currentEquip);

    if (samePattern && otherEquip) {
      return {
        exercise: c,
        tier: "exact_other_equip",
        badgeLabel: "Equivalente · Otro equipo",
      };
    }
    if (samePattern) {
      return {
        exercise: c,
        tier: "exact_same_equip",
        badgeLabel: "Mismo patrón",
      };
    }
    if (otherEquip) {
      return {
        exercise: c,
        tier: "same_muscle_other_equip",
        badgeLabel: "Mismo músculo · Otro equipo",
      };
    }
    return {
      exercise: c,
      tier: "same_muscle",
      badgeLabel: "Mismo músculo",
    };
  });

  const order: Record<RankedVariant["tier"], number> = {
    exact_other_equip: 0,
    exact_same_equip: 1,
    same_muscle_other_equip: 2,
    same_muscle: 3,
  };

  return ranked.sort((a, b) => {
    const diff = order[a.tier] - order[b.tier];
    if (diff !== 0) return diff;
    return a.exercise.name.localeCompare(b.exercise.name);
  });
}

/**
 * Picks the best non-duplicate equivalent variant (preferring different equipment)
 * for rotating an entire day's exercises while preserving its base structure.
 */
export function pickBestVariationForDay(
  catalog: ExerciseCatalogItem[],
  exercises: {
    id: string;
    exercise_id: string | null;
    exercise_name: string;
    muscle_group: string | null;
    equipment?: string | null;
  }[]
): Record<string, ExerciseCatalogItem | null> {
  const usedIds = new Set<string>();
  const result: Record<string, ExerciseCatalogItem | null> = {};

  for (const ex of exercises) {
    const variants = getSmartExerciseVariants(catalog, {
      exerciseId: ex.exercise_id,
      name: ex.exercise_name,
      muscleGroup: ex.muscle_group,
      equipment: ex.equipment,
    });
    const best = variants.find((v) => !usedIds.has(v.exercise.id)) || variants[0] || null;
    if (best) {
      usedIds.add(best.exercise.id);
      result[ex.id] = best.exercise;
    } else {
      result[ex.id] = null;
    }
  }

  return result;
}
