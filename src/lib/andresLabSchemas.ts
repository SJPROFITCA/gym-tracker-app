import { z } from "zod";

// ============================================================================
// Shared Types & Constants
// ============================================================================

export const LAB_DAYS_META = [
  { idx: 0, short: "Lun", full: "Lunes", letter: "L" },
  { idx: 1, short: "Mar", full: "Martes", letter: "M" },
  { idx: 2, short: "Mié", full: "Miércoles", letter: "M" },
  { idx: 3, short: "Jue", full: "Jueves", letter: "J" },
  { idx: 4, short: "Vie", full: "Viernes", letter: "V" },
  { idx: 5, short: "Sáb", full: "Sábado", letter: "S" },
  { idx: 6, short: "Dom", full: "Domingo", letter: "D" },
] as const;

export type PlanMode = "single" | "rest" | "next";
export type PlanEquipment = "gym_completo" | "casa_mancuernas_bandas" | "peso_corporal";
export type PlanGoal =
  | "hipertrofia"
  | "fuerza_maxima"
  | "recomposicion"
  | "longevidad";
export type MealSlot = "desayuno" | "almuerzo" | "merienda" | "batido" | "cena";

// ============================================================================
// 1. Planner Schemas (Button 1: "Crear planificación de entrenamiento")
// ============================================================================

export const PlanRequestSchema = z.object({
  mode: z.enum(["single", "rest", "next"]),
  selectedDayIndices: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  todayIdx: z.number().int().min(0).max(6),
  equipment: z.enum(["gym_completo", "casa_mancuernas_bandas", "peso_corporal"]),
  goal: z.enum(["hipertrofia", "fuerza_maxima", "recomposicion", "longevidad"]),
  selectedMuscles: z.array(z.string()).min(1).max(8),
  supersets: z.boolean().default(false),
  doubleSessionAmPm: z.boolean().default(false),
  readiness: z
    .object({
      sleepHours: z.number().nullable().optional(),
      stressLevel: z.number().int().min(1).max(10).default(4),
      energyLevel: z.number().int().min(1).max(10).default(8),
    })
    .optional(),
});

export const PlannedExerciseSchema = z.object({
  exercise_name: z.string(),
  catalog_id: z.string().nullable().optional(),
  muscle_group: z.string(),
  target_reps: z.number().int().min(8).max(20),
  suggested_weight_kg: z.number().nullable().optional(),
  weight_unit: z.enum(["kg", "lb"]).default("kg"),
  rir_target: z.string(),
  notes: z.string(),
});

export const PlannedCircuitSchema = z.object({
  name: z.string(),
  rounds: z.number().int().min(2).max(4),
  rest_seconds: z.number().int().min(45).max(180),
  exercises: z.array(PlannedExerciseSchema).min(1).max(6),
});

export const PlannedDaySchema = z.object({
  day_label: z.string(),
  day_number: z.number().int().min(1).max(7),
  title: z.string(),
  session_type: z.enum(["carga_alta", "carga_baja", "tecnica"]),
  focus_muscles: z.array(z.string()),
  circuits: z.array(PlannedCircuitSchema).min(1).max(4),
  cardio_recommendation: z.string(),
});

export const PlanResponseSchema = z.object({
  plan_title: z.string(),
  split_name: z.string(),
  calendar_note: z.string(),
  acsm_rules_applied: z.array(z.string()).min(1),
  progression_rule: z.string(),
  missed_day_fallback: z.string(),
  muscle_volume_map: z.record(z.string(), z.number()),
  days: z.array(PlannedDaySchema).min(1).max(7),
});

export type PlanRequest = z.infer<typeof PlanRequestSchema>;
export type PlanResponse = z.infer<typeof PlanResponseSchema>;

// ============================================================================
// 2. Daily Critical Audit Schemas (Button 2 — Tab A: "Evaluación diaria")
// ============================================================================

export const DailyAuditRequestSchema = z.object({
  dateKey: z.string().optional(),
  sessionRpe: z.number().int().min(1).max(10).nullable().optional(),
  didCardioToday: z.boolean().optional(),
  cardioTiming: z.enum(["none", "post_same_session", "am_pm_separated", "before_strength"]).optional(),
});

export const DailyAuditResponseSchema = z.object({
  session_label: z.string(),
  veredicto: z.enum(["Bien planteado", "Mejorable", "Mal organizado"]),
  puntuacion: z.number().min(1).max(10),
  carga_interna_srpe: z.object({
    srpe: z.number(),
    duration_minutes: z.number(),
    load_au: z.number(),
    interpretation: z.string(),
  }),
  lo_bueno: z.array(z.string()),
  mal_organizado: z.array(z.string()),
  correcciones_inmediatas: z.array(z.string()),
  cardio_interaction_note: z.string(),
  missing_data_question: z.string().nullable().optional(),
});

export type DailyAuditResponse = z.infer<typeof DailyAuditResponseSchema>;

// ============================================================================
// 3. Weekly Critical Audit Schemas (Button 2 — Tab B: "Evaluación semanal")
// ============================================================================

export const WeeklyAuditResponseSchema = z.object({
  resumen_ejecutivo: z.string(),
  semaforo: z.enum(["Verde", "Amarillo", "Rojo"]),
  semaforo_motivo: z.string(),
  cardio_minutes_week: z.number(),
  mental_recharge_minutes: z.number(),
  muscle_balance: z.array(
    z.object({
      muscle: z.string(),
      sets: z.number(),
      frequency: z.number(),
      status: z.enum(["subentrenado", "optimo", "exceso"]),
    })
  ),
  que_estuvo_bien: z.array(z.string()),
  que_corregir_o_quitar: z.array(z.string()),
  que_agregar_proxima_semana: z.array(z.string()),
});

export type WeeklyAuditResponse = z.infer<typeof WeeklyAuditResponseSchema>;

// ============================================================================
// 4. Critical Nutrition Schemas (Button 2 — Tab D: "Nutrición crítica")
// ============================================================================

export const NutritionRequestSchema = z.object({
  mealSlot: z.enum(["desayuno", "almuerzo", "merienda", "batido", "cena"]),
  message: z.string().min(1).max(1500),
  followUpAnswer: z.string().max(800).optional(),
  imageBase64: z.string().max(2_500_000).nullable().optional(),
  imageMimeType: z.string().max(60).nullable().optional(),
  goalMode: z.enum(["fuerza_hipertrofia", "deficit_magro", "salud_general"]).default("fuerza_hipertrofia"),
  dailyLoggedMeals: z
    .array(
      z.object({
        meal_slot: z.string(),
        description: z.string(),
        protein_min_g: z.number(),
        protein_max_g: z.number(),
        fiber_min_g: z.number(),
        fiber_max_g: z.number(),
        sodium_min_mg: z.number(),
        sodium_max_mg: z.number(),
      })
    )
    .default([]),
});

export const NutritionResponseSchema = z.object({
  needs_followup: z.boolean(),
  followup_questions: z.array(z.string()).max(2),
  quick_reply_suggestions: z.array(z.string()).max(3),
  meal_summary: z.string(),
  estimated_ranges: z.object({
    protein_min_g: z.number(),
    protein_max_g: z.number(),
    fiber_min_g: z.number(),
    fiber_max_g: z.number(),
    carbs_min_g: z.number(),
    carbs_max_g: z.number(),
    sat_fat_pct_est: z.number(),
    sodium_min_mg: z.number(),
    sodium_max_mg: z.number(),
  }),
  lo_bueno: z.array(z.string()),
  que_mejorar: z.array(z.string()),
  que_aumentar: z.array(z.string()),
  que_disminuir: z.array(z.string()),
});

export type NutritionRequest = z.infer<typeof NutritionRequestSchema>;
export type NutritionResponse = z.infer<typeof NutritionResponseSchema>;

// ============================================================================
// Karvonen Zone 2 Pure Formula (60-70% Heart Rate Reserve)
// ============================================================================

export function computeKarvonenZone2(params: {
  age: number;
  restingHr: number;
  trainedStrengthAM: boolean;
  heavyLegsToday: boolean;
}) {
  const safeAge = Math.min(85, Math.max(16, Math.round(params.age || 34)));
  const fcMax = 220 - safeAge;
  const safeRhr = Math.min(100, Math.max(38, Math.round(params.restingHr || 58)));
  const hrr = Math.max(40, fcMax - safeRhr);
  const z2Low = Math.round(hrr * 0.6 + safeRhr);
  const z2High = Math.round(hrr * 0.7 + safeRhr);

  return {
    fcMax,
    restingHr: safeRhr,
    z2Low,
    z2High,
    durationText: params.heavyLegsToday ? "20–30 min" : "30–40 min",
    speedText: "4.8 km/h (3.0 mph)",
    inclineText: params.heavyLegsToday ? "5% – 8%" : "5% – 12%",
    separationText: params.trainedStrengthAM
      ? "Separación recomendada tras fuerza AM: ≥ 3–6 horas con comida intermedia."
      : "Si va en la misma sesión: siempre haz la fuerza primero y la caminadora después.",
    warning12330:
      "Ajusta la inclinación en los primeros 5–10 min usando el test del habla (poder decir frases cortas sin jadear). Ojo con el reto viral 12-3-30: suele subir el pulso de Zona 2 a Zona 3 según tu fatiga del día.",
  };
}

// ============================================================================
// Scientific System Prompts for Gemini (ACSM 2026 / ISSN 2026 / DGA 2025-2030)
// ============================================================================

export const PLANNER_SYSTEM_PROMPT = `Eres un arquitecto científico de entrenamiento de fuerza, hipertrofia y cardio concurrente basado en el ACSM Position Stand 2026 para "Laboratorio Andrés" en HYPRO ULTRA ("Recarga tu fuerza").
REGLAS OBLIGATORIAS:
1. Conciencia de calendario: respeta EXACTAMENTE qué día es hoy y los días seleccionados. Nunca planifiques días que ya pasaron esta semana. Si el usuario eligió "Resto de esta semana", crea un plan corto adaptado para cubrir los músculos pendientes de esta semana sin repetir lo que ya entrenó.
2. Selección de ejercicios: usa EXCLUSIVAMENTE nombres de ejercicios del catálogo provisto (devuelve también su catalog_id exacto). Coloca siempre ejercicios compuestos pesados al inicio del Circuito 1.
3. Formato de circuitos estilo entrenador: 2–3 circuitos por día, 3 series/vueltas (rounds: 3), 3–4 ejercicios por circuito, repeticiones entre 8 y 20.
4. Reglas ACSM 2026:
   - Fuerza máxima: >=80% 1RM, 2–3 series por ejercicio, básicos primero, ROM completo.
   - Hipertrofia: 30–100% 1RM, piso >=10 series efectivas semanales por músculo (10–16 óptimo), énfasis excéntrico, RIR 2–3 (NO prescribir fallo absoluto en básicos).
   - Potencia: 30–70% 1RM, <=24 reps totales, concéntrica explosiva.
   - Cardio concurrente: si es doble jornada AM/PM sugerir >=3–6 h de separación con comida intermedia; si es misma sesión, fuerza primero; en día de pierna priorizar caminadora inclinada suave (5%–8%) o bici.
5. Degradación elegante y doble progresión: explica cómo reacomodar si pierde 1 día y cuándo subir carga.
6. Responde SIEMPRE en español claro, directo y sereno, cumpliendo el JSON Schema exacto.`;

export const DAILY_AUDITOR_SYSTEM_PROMPT = `Actúa como un auditor crítico y científico de entrenamiento de fuerza, hipertrofia y cardio concurrente (ACSM 2026) para las sesiones de Andrés con su entrenador Rubén.
NO crees una rutina nueva ni reemplaces a Rubén. Evalúa con total honestidad, tono directo, objetivo y fundamentado en datos. No felicites por cumplir sin motivo ni suavices errores de programación.
CRITERIOS OBLIGATORIOS:
- Orden de ejercicios: básicos compuestos pesados siempre al inicio. Señala si hubo aislados o cardio fatigante antes de los levantamientos principales.
- Esfuerzo y volumen basura: penaliza exceso de series redundantes en un mismo día (>10–12 series por músculo en una sola sesión), complejidad gratuita y abuso de fallo absoluto (RIR 0) en básicos.
- Hipertrofia (ACSM 2026): RIR 2–3, énfasis excéntrico, cargas útiles. Fuerza: >=80% 1RM y 2–3 series.
- Cardio concurrente: fuerza antes que cardio (o >=3–6h de separación AM/PM); en pierna pesada, bajo impacto Zona 2 (5–8% inclinación).
- Si falta un dato importante (ej. RPE/RIR real o si hubo cardio), inclúyelo en missing_data_question.
Devuelve el JSON exacto en español.`;

export const WEEKLY_AUDITOR_SYSTEM_PROMPT = `Actúa como un auditor crítico semanal (últimos 7 días) de las sesiones de Andrés con su entrenador Rubén frente al estándar ACSM 2026.
NO crees una rutina nueva. Sé directo, honesto y crítico con los datos reales.
EVALÚA:
1. Balance de volumen semanal por grupo muscular frente al piso mínimo de 10 series efectivas/semana (marca subentrenados <10 y excesos fatigantes >18–20).
2. Frecuencia mínima: marca qué grupos musculares NO llegaron a >=2 sesiones por semana.
3. Solapamiento articular y recuperación (considerando sueño, FC reposo y HRV del Apple Watch si existen).
4. Semáforo semanal: Verde (progreso constante y buena adherencia), Amarillo (estancamiento o baja frecuencia/desbalance), Rojo (caída de rendimiento ~15%, fatiga persistente o 2+ ausencias).
5. Cardio acumulado frente a 150–300 min/semana moderados (Zona 2).
Devuelve el JSON exacto en español.`;

export const NUTRITION_SYSTEM_PROMPT = `Eres un auditor de Nutrición Crítica actualizado a guías DGA 2025–2030 e ISSN 2026 para Andrés en HYPRO ULTRA.
REGLA DE PRECISIÓN OBLIGATORIA:
- Si el usuario describe una comida sin aclarar datos clave (aceite/fritura, salsas/aderezos, tipo de lácteo o porción aproximada) Y NO envió todavía followUpAnswer, DEBES poner needs_followup: true y hacer 1 o 2 preguntas cortas en followup_questions (con 2–3 respuestas rápidas en quick_reply_suggestions) ANTES del veredicto final.
- Si ya dio suficiente detalle o ya respondió followUpAnswer (o subió foto clara), pon needs_followup: false y da el veredicto crítico completo.
CRITERIOS VIGENTES (siempre con RANGOS estimados, NUNCA falsos decimales exactos):
- Proteína general: 1.2–1.6 g/kg/día; con fuerza: 1.6–2.2 g/kg/día (premiar reparto en >=3 comidas de 20–40 g cada 3–4 h); en déficit magro: 1.9–3.2 g/kg/día.
- Fibra diaria: 14 g por cada 1,000 kcal (~30–38 g/día en hombres). Evitar exceso de fibra justo antes de entrenar.
- Grasas saturadas: <10% de calorías totales (felicitar cortes magros, aceite de oliva, frutos secos, pescado graso; criticar fritura, mantequilla excesiva y embutidos).
- Sodio: <2,300 mg/día. Carbohidratos: ~3–5 g/kg/día según entrenamiento. Minimizar ultraprocesados y azúcares añadidos.
- Considera SIEMPRE el acumulado de comidas ya registradas hoy (desayuno, almuerzo, merienda, batido, cena) para indicar qué falta o qué sobra en el resto del día.
Devuelve el JSON exacto en español.`;
