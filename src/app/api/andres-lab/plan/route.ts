import { NextResponse } from "next/server";
import {
  LAB_DAYS_META,
  PLANNER_SYSTEM_PROMPT,
  PlanRequestSchema,
  PlanResponseSchema,
  type PlanRequest,
  type PlanResponse,
} from "@/lib/andresLabSchemas";
import {
  requireAndresLabUser,
  runStructuredGemini,
} from "@/lib/andresLabServer";
import type {
  ExerciseCatalogItem,
  HealthMetric,
  MuscleGroup,
  WorkoutLog,
} from "@/types/database";

const MUSCLE_LABEL_TO_GROUP: Record<string, MuscleGroup> = {
  Pecho: "pecho",
  Espalda: "espalda",
  Hombros: "hombros",
  Bíceps: "biceps",
  Tríceps: "triceps",
  Piernas: "piernas",
  Glúteos: "gluteos",
  "Core / Abs": "core",
};

function filterCatalogByEquipment(
  catalog: ExerciseCatalogItem[],
  equipment: PlanRequest["equipment"]
): ExerciseCatalogItem[] {
  if (equipment === "gym_completo") return catalog;
  if (equipment === "casa_mancuernas_bandas") {
    return catalog.filter((c) =>
      ["mancuernas", "peso_corporal", "kettlebell", "banco", "otro"].includes(
        c.equipment
      )
    );
  }
  return catalog.filter((c) => c.equipment === "peso_corporal");
}

function buildLocalAcsmPlan(
  req: PlanRequest,
  catalog: ExerciseCatalogItem[],
  latestWeightsByExId: Map<string, number>,
  weeklyTrainedSets: Record<string, number>,
  nextAvailableDayNum: number
): PlanResponse {
  const usableCatalog = filterCatalogByEquipment(catalog, req.equipment);
  const selectedDays = [...req.selectedDayIndices].sort((a, b) => a - b);
  const dayCount = selectedDays.length;
  const todayMeta = LAB_DAYS_META[req.todayIdx] || LAB_DAYS_META[0];

  const mappedTargetGroups: MuscleGroup[] = req.selectedMuscles
    .map((m) => MUSCLE_LABEL_TO_GROUP[m])
    .filter((g): g is MuscleGroup => Boolean(g));
  const targetGroups: MuscleGroup[] =
    mappedTargetGroups.length > 0 ? mappedTargetGroups : ["piernas", "core"];

  // Assign split name per ACSM 2026 rules
  let splitName = "Sesión personalizada (Circuitos ACSM 2026)";
  if (req.mode === "single" || dayCount === 1) {
    splitName = `Día puntual · ${req.selectedMuscles.join(" + ")}`;
  } else if (req.mode === "rest") {
    splitName = `Plan corto (${dayCount} días restantes L–V)`;
  } else if (dayCount <= 3) {
    splitName = `Full Body (Frecuencia ${dayCount}× semana)`;
  } else if (dayCount === 4) {
    splitName = "Upper / Lower (Frecuencia 2× semana)";
  } else if (dayCount === 5) {
    splitName = "Híbrido Upper/Lower + PPL (Frecuencia 2× semana)";
  } else {
    splitName = "Push / Pull / Legs 6 días (Frecuencia 2×)";
  }

  const targetRepsBase =
    req.goal === "fuerza_maxima"
      ? 8
      : req.goal === "hipertrofia"
        ? 12
        : req.goal === "recomposicion"
          ? 12
          : 15;
  const rirBase =
    req.goal === "fuerza_maxima"
      ? "RIR 2 (≥80% 1RM)"
      : req.goal === "hipertrofia"
        ? "RIR 2–3 · excéntrica 2–3s"
        : "RIR 2–3 controlado";
  const sessionType =
    req.goal === "fuerza_maxima" || req.goal === "hipertrofia"
      ? "carga_alta"
      : "carga_baja";

  // Helper to pick exercises for a muscle group prioritizing compounds (barra/maquina/mancuernas)
  const pickForMuscle = (
    mg: MuscleGroup,
    count: number,
    usedIds: Set<string>
  ): ExerciseCatalogItem[] => {
    const pool = usableCatalog.filter(
      (c) => c.muscle_group === mg && !usedIds.has(c.id)
    );
    // Prioritize compound/classic gym equipment first
    const equipRank: Record<string, number> = {
      barra: 1,
      maquina: 2,
      mancuernas: 3,
      polea: 4,
      barra_z: 5,
      peso_corporal: 6,
      kettlebell: 7,
      banco: 8,
      otro: 9,
    };
    const sorted = [...pool].sort(
      (a, b) => (equipRank[a.equipment] ?? 9) - (equipRank[b.equipment] ?? 9)
    );
    const chosen = sorted.slice(0, count);
    chosen.forEach((x) => usedIds.add(x.id));
    return chosen;
  };

  // Distribute muscle groups across selected days
  const dayGroupPlan: { title: string; groups: MuscleGroup[] }[] = [];
  if (req.mode === "single" || dayCount === 1) {
    dayGroupPlan.push({
      title: req.selectedMuscles.slice(0, 2).join(" y ") || "Entrenamiento Lab",
      groups: targetGroups,
    });
  } else if (dayCount === 2) {
    dayGroupPlan.push(
      {
        title: "Tren Superior + Core",
        groups: targetGroups.includes("pecho")
          ? ["pecho", "espalda", "hombros"]
          : ["piernas", "gluteos", "core"],
      },
      {
        title: "Tren Inferior + Brazos",
        groups: ["piernas", "gluteos", "biceps", "triceps"],
      }
    );
  } else if (dayCount === 3) {
    dayGroupPlan.push(
      { title: "Piernas y Core (Prioridad)", groups: ["piernas", "gluteos", "core"] },
      { title: "Empuje (Pecho, Hombro, Tríceps)", groups: ["pecho", "hombros", "triceps"] },
      { title: "Tracción (Espalda y Bíceps)", groups: ["espalda", "biceps", "core"] }
    );
  } else if (dayCount === 4) {
    dayGroupPlan.push(
      { title: "Upper A — Fuerza Pecho/Espalda", groups: ["pecho", "espalda", "hombros"] },
      { title: "Lower A — Piernas y Core", groups: ["piernas", "gluteos", "core"] },
      { title: "Upper B — Hipertrofia Superior", groups: ["espalda", "pecho", "biceps", "triceps"] },
      { title: "Lower B — Posterior y Core", groups: ["piernas", "gluteos", "pantorrillas", "core"] }
    );
  } else if (dayCount === 5) {
    dayGroupPlan.push(
      { title: "Upper A — Compuestos", groups: ["pecho", "espalda", "hombros"] },
      { title: "Lower A — Cuádriceps y Core", groups: ["piernas", "gluteos", "core"] },
      { title: "Push — Pecho, Hombro, Tríceps", groups: ["pecho", "hombros", "triceps"] },
      { title: "Pull — Espalda y Bíceps", groups: ["espalda", "biceps"] },
      { title: "Lower B — Femoral, Glúteo y Abs", groups: ["piernas", "gluteos", "core"] }
    );
  } else {
    dayGroupPlan.push(
      { title: "Push A — Pecho y Hombro", groups: ["pecho", "hombros", "triceps"] },
      { title: "Pull A — Espalda y Bíceps", groups: ["espalda", "biceps"] },
      { title: "Legs A — Piernas y Core", groups: ["piernas", "gluteos", "core"] },
      { title: "Push B — Inclinado y Deltoides", groups: ["pecho", "hombros", "triceps"] },
      { title: "Pull B — Remo y Brazos", groups: ["espalda", "biceps"] },
      { title: "Legs B — Posterior y Abs", groups: ["piernas", "gluteos", "core"] }
    );
  }

  const muscleVolumeMap: Record<string, number> = { ...weeklyTrainedSets };
  const days = selectedDays.map((dayIdx, i) => {
    const dayMeta = LAB_DAYS_META[dayIdx] || LAB_DAYS_META[0];
    const spec = dayGroupPlan[i % dayGroupPlan.length];
    const usedIds = new Set<string>();

    // Build 3 circuits × 3 exercises (or 2 circuits if low energy readiness)
    const lowReadiness =
      (req.readiness?.energyLevel ?? 8) <= 4 ||
      (req.readiness?.sleepHours != null && req.readiness.sleepHours < 5.5);
    const circuitCount = lowReadiness ? 2 : 3;

    const pickedAll: ExerciseCatalogItem[] = [];
    const perGroup = Math.max(2, Math.ceil((circuitCount * 3) / spec.groups.length));
    for (const g of spec.groups) {
      pickedAll.push(...pickForMuscle(g, perGroup, usedIds));
    }

    const circuits = Array.from({ length: circuitCount }, (_, cIdx) => {
      const slice = pickedAll.slice(cIdx * 3, cIdx * 3 + 3);
      const fallbackSlice =
        slice.length > 0
          ? slice
          : pickForMuscle(spec.groups[0] || "piernas", 3, usedIds);
      const rounds = 3;
      for (const ex of fallbackSlice) {
        muscleVolumeMap[ex.muscle_group] =
          (muscleVolumeMap[ex.muscle_group] || 0) + rounds;
      }
      return {
        name:
          cIdx === 0
            ? `Circuito 1 — Compuestos base${req.supersets ? " (Superserie)" : ""}`
            : cIdx === 1
              ? `Circuito 2 — Volumen efectivo${req.supersets ? " (Superserie)" : ""}`
              : "Circuito 3 — Aislamiento y remate",
        rounds,
        rest_seconds: req.supersets ? 60 : 90,
        exercises: fallbackSlice.map((ex, eIdx) => {
          const lastW = latestWeightsByExId.get(ex.id) ?? null;
          const reps =
            cIdx === 0 && eIdx === 0
              ? Math.max(8, targetRepsBase - 2)
              : cIdx === 2
                ? Math.min(18, targetRepsBase + 3)
                : targetRepsBase;
          return {
            exercise_name: ex.name,
            catalog_id: ex.id,
            muscle_group: ex.muscle_group,
            target_reps: reps,
            suggested_weight_kg: lastW,
            weight_unit: "kg" as const,
            rir_target: rirBase,
            notes: `${rirBase}${cIdx === 0 && eIdx === 0 ? " · Básico principal al inicio" : ""}`,
          };
        }),
      };
    });

    const isLegDay = spec.groups.includes("piernas") || spec.groups.includes("gluteos");
    const cardioRecommendation = isLegDay
      ? req.doubleSessionAmPm
        ? "Cardio PM (≥4–6 h después): 20–30 min suaves en caminadora 5%–8% o bici Zona 2."
        : "Post-fuerza bajo impacto: 20–25 min suaves caminadora inclinada 5%–8% Zona 2."
      : req.doubleSessionAmPm
        ? "Cardio PM (≥3–6 h después con comida intermedia): 30–40 min caminadora 4.8 km/h · 5%–12% Zona 2."
        : "Siempre fuerza primero; luego 30 min caminadora inclinada 5%–10% Zona 2.";

    return {
      day_label: dayMeta.short,
      day_number:
        req.mode === "next"
          ? i + 1
          : Math.min(7, nextAvailableDayNum + i),
      title: `${spec.title} (${dayMeta.short})`,
      session_type: sessionType as "carga_alta" | "carga_baja",
      focus_muscles: spec.groups,
      circuits,
      cardio_recommendation: cardioRecommendation,
    };
  });

  const calendarNote =
    req.mode === "rest"
      ? `Hoy es ${todayMeta.full}: se programaron solo los ${dayCount} días restantes (${selectedDays.map((i) => LAB_DAYS_META[i].short).join(", ")}) sin incluir días pasados de esta semana.`
      : req.mode === "next"
        ? `Semana nueva (${selectedDays.map((i) => LAB_DAYS_META[i].short).join(", ")}): distribución completa equilibrada para alcanzar ≥10 series semanales por músculo.`
        : `Sesión puntual para ${LAB_DAYS_META[selectedDays[0]].full} enfocada en ${req.selectedMuscles.join(" + ")}, complementando lo ya entrenado esta semana.`;

  return {
    plan_title:
      req.mode === "single"
        ? `${days[0]?.title || "Sesión Lab"} · Lab`
        : `${splitName} · Lab`,
    split_name: splitName,
    calendar_note: calendarNote,
    acsm_rules_applied: [
      "Compuestos pesados siempre al inicio del Circuito 1 antes de aislados.",
      req.goal === "fuerza_maxima"
        ? "Fuerza máxima (ACSM 2026): cargas ≥80% 1RM, 2–3 series y rango completo (ROM)."
        : "Hipertrofia (ACSM 2026): piso ≥10 series efectivas semanales/músculo, énfasis excéntrico y RIR 2–3.",
      req.doubleSessionAmPm
        ? "Doble jornada AM/PM: separación ≥3–6 horas con comida intermedia; bajo impacto en días de pierna."
        : "Misma sesión: fuerza primero y caminadora inclinada Zona 2 después.",
    ],
    progression_rule:
      "Doble progresión: si completas todas las vueltas al tope de reps con RIR 2, sube +2.5 kg (o +5 lb). Si caes en rendimiento 2 sesiones seguidas, aplica descarga ligera (-10% carga o -1 vuelta).",
    missed_day_fallback:
      "Degradación elegante: si pierdes 1 día esta semana, suma 1 circuito de los músculos faltantes a la siguiente sesión para sostener el piso de ≥10 series semanales.",
    muscle_volume_map: muscleVolumeMap,
    days,
  };
}

export async function POST(request: Request) {
  const auth = await requireAndresLabUser();
  if (!auth.ok) return auth.response;

  try {
    const raw = await request.json();
    const parsedReq = PlanRequestSchema.safeParse(raw);
    if (!parsedReq.success) {
      return NextResponse.json(
        { ok: false, error: "Parámetros inválidos", details: parsedReq.error.flatten() },
        { status: 400 }
      );
    }
    const req = parsedReq.data;
    const { supabase, profile } = auth;

    // Fetch real Supabase context for Andrés
    const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [
      { data: catalogData },
      { data: recentLogsData },
      { data: routinesData },
      { data: healthData },
    ] = await Promise.all([
      supabase
        .from("exercise_catalog")
        .select("*")
        .eq("is_archived", false)
        .not("model_3d_id", "is", null),
      supabase
        .from("workout_logs")
        .select("*")
        .eq("student_id", profile.id)
        .eq("completed", true)
        .gte("performed_at", since7d)
        .order("performed_at", { ascending: false })
        .limit(300),
      supabase
        .from("routines")
        .select("id, day_number, title")
        .eq("student_id", profile.id)
        .eq("is_active", true)
        .eq("is_template", false),
      supabase
        .from("health_metrics")
        .select("*")
        .eq("student_id", profile.id)
        .order("measured_at", { ascending: false })
        .limit(7),
    ]);

    const catalog = (catalogData as ExerciseCatalogItem[]) || [];
    const recentLogs = (recentLogsData as WorkoutLog[]) || [];
    const healthMetrics = (healthData as HealthMetric[]) || [];

    const maxDayNum = Math.max(
      0,
      ...((routinesData || []) as { day_number: number | null }[]).map(
        (r) => r.day_number || 0
      )
    );
    const nextAvailableDayNum = Math.min(7, maxDayNum + 1);

    const catalogById = new Map<string, ExerciseCatalogItem>();
    for (const c of catalog) catalogById.set(c.id, c);

    const latestWeightsByExId = new Map<string, number>();
    const weeklyTrainedSets: Record<string, number> = {};
    for (const l of recentLogs) {
      if (l.exercise_id && !latestWeightsByExId.has(l.exercise_id) && Number(l.weight_kg) > 0) {
        latestWeightsByExId.set(l.exercise_id, Number(l.weight_kg));
      }
      const mg = l.exercise_id ? catalogById.get(l.exercise_id)?.muscle_group : null;
      if (mg) {
        weeklyTrainedSets[mg] = (weeklyTrainedSets[mg] || 0) + 1;
      }
    }

    // Compact exercise catalog context for Gemini (filtered by equipment & target muscles)
    const usableCatalog = filterCatalogByEquipment(catalog, req.equipment);
    const compactCatalog = usableCatalog.slice(0, 140).map((c) => ({
      id: c.id,
      name: c.name,
      muscle: c.muscle_group,
      equip: c.equipment,
      last_kg: latestWeightsByExId.get(c.id) ?? null,
    }));

    const latestHealth = healthMetrics[0] || null;
    const promptPayload = {
      today: LAB_DAYS_META[req.todayIdx]?.full || "Hoy",
      plan_mode: req.mode,
      selected_days: req.selectedDayIndices.map((i) => LAB_DAYS_META[i]?.full),
      next_available_day_number: nextAvailableDayNum,
      equipment: req.equipment,
      goal: req.goal,
      selected_muscles: req.selectedMuscles,
      supersets: req.supersets,
      double_session_am_pm: req.doubleSessionAmPm,
      readiness: req.readiness,
      apple_watch_latest: latestHealth
        ? {
            sleep_hours: latestHealth.sleep_hours,
            resting_hr: latestHealth.resting_heart_rate,
            hrv_ms: latestHealth.hrv_ms,
            weight_kg: latestHealth.weight_kg,
          }
        : null,
      already_trained_sets_last_7_days: weeklyTrainedSets,
      available_3d_catalog: compactCatalog,
    };

    const result = await runStructuredGemini({
      model: "gemini-helium",
      systemInstruction: PLANNER_SYSTEM_PROMPT,
      input: JSON.stringify(promptPayload),
      schema: PlanResponseSchema,
      fallback: () =>
        buildLocalAcsmPlan(
          req,
          catalog,
          latestWeightsByExId,
          weeklyTrainedSets,
          nextAvailableDayNum
        ),
    });

    return NextResponse.json({
      ok: true,
      plan: result.data,
      engine: result.engine,
      modelUsed: result.modelUsed,
      fallbackReason: result.fallbackReason,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Error generando planificación",
      },
      { status: 500 }
    );
  }
}
