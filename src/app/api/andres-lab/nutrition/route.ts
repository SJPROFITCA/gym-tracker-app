import { NextResponse } from "next/server";
import {
  NUTRITION_SYSTEM_PROMPT,
  NutritionRequestSchema,
  NutritionResponseSchema,
  type NutritionRequest,
  type NutritionResponse,
} from "@/lib/andresLabSchemas";
import {
  requireAndresLabUser,
  runStructuredGemini,
} from "@/lib/andresLabServer";
import type { HealthMetric } from "@/types/database";

function buildLocalNutritionEvaluation(
  req: NutritionRequest,
  bodyWeightKg: number
): NutritionResponse {
  const combined = `${req.message} ${req.followUpAnswer || ""}`.toLowerCase();
  const hasPortionHint =
    /(\d+\s?(g|gr|oz|ml|taza|cucharada|huevos?|scoop|rebanada|tajada|filete|pechuga|lata))/i.test(
      combined
    );
  const hasPrepHint =
    /(plancha|horno|airfryer|frit|aceite|mantequilla|hervid|asado|crudo|agua|leche|descremada|entera|batido|whey|prote)/i.test(
      combined
    );

  // Mandatory precision rule: ask 1–2 short follow-up questions BEFORE verdict if missing details
  if (!req.followUpAnswer && !req.imageBase64 && (!hasPortionHint || !hasPrepHint)) {
    const questions: string[] = [];
    if (!hasPortionHint) {
      questions.push(
        "¿Qué tamaño aproximado tenía la porción principal de proteína (ej. 150–250 g, 3 huevos, 1 scoop)?"
      );
    }
    if (!hasPrepHint) {
      questions.push(
        "¿Cómo estuvo preparado (a la plancha/airfryer vs frito en aceite o mantequilla) y llevó salsas o queso?"
      );
    }
    return {
      needs_followup: true,
      followup_questions: questions.slice(0, 2),
      quick_reply_suggestions: [
        "~200 g a la plancha, poco aceite, sin salsa",
        "~180 g con aceite/fritura y algo de salsa",
        "Porción mediana casera, sin fritura",
      ],
      meal_summary: req.message,
      estimated_ranges: {
        protein_min_g: 0,
        protein_max_g: 0,
        fiber_min_g: 0,
        fiber_max_g: 0,
        carbs_min_g: 0,
        carbs_max_g: 0,
        sat_fat_pct_est: 0,
        sodium_min_mg: 0,
        sodium_max_mg: 0,
      },
      lo_bueno: [],
      que_mejorar: [],
      que_aumentar: [],
      que_disminuir: [],
    };
  }

  // Heuristic range estimation (never false exact decimals)
  const hasLeanMeat = /(pollo|pechuga|pavo|pescado|atun|atún|salmon|salmón|solomo|lomo|carne|res)/i.test(combined);
  const hasEggs = /(huevo|clara|tortilla)/i.test(combined);
  const hasShake = /(batido|whey|proteina|proteína|scoop|yogur|griego)/i.test(combined);
  const hasFriedOrHeavy = /(frit|tajada|embutido|tocineta|salchicha|mantequilla|hamburguesa|pizza|mayonesa|salsa|queso amarillo)/i.test(combined);
  const hasVeggiesOrFiber = /(ensalada|brocoli|brócoli|aguacate|avena|lenteja|caraota|frijol|fruta|vegetal|espinaca|integral|chia)/i.test(combined);
  const hasCarbs = /(arroz|pasta|papa|yuca|arepa|pan|platano|plátano|avena|banana|cambur)/i.test(combined);

  let pMin = 12;
  let pMax = 20;
  if (hasLeanMeat) { pMin = 35; pMax = 48; }
  else if (hasShake) { pMin = 22; pMax = 30; }
  else if (hasEggs) { pMin = 18; pMax = 26; }

  const fMin = hasVeggiesOrFiber ? 6 : 1;
  const fMax = hasVeggiesOrFiber ? 11 : 4;
  const cMin = hasCarbs ? 35 : 10;
  const cMax = hasCarbs ? 60 : 25;
  const satFatPct = hasFriedOrHeavy ? 13 : 6;
  const sodMin = hasFriedOrHeavy ? 850 : 400;
  const sodMax = hasFriedOrHeavy ? 1300 : 700;

  const prevProtMin = req.dailyLoggedMeals.reduce((s, m) => s + m.protein_min_g, 0);
  const totalProtMax = prevProtMin + pMax;
  const targetProtLow = Math.round(bodyWeightKg * (req.goalMode === "deficit_magro" ? 1.9 : 1.6));
  const targetProtHigh = Math.round(bodyWeightKg * (req.goalMode === "deficit_magro" ? 2.6 : 2.2));
  const remainingProt = Math.max(0, targetProtLow - totalProtMax);

  const loBueno: string[] = [];
  const queMejorar: string[] = [];
  const queAumentar: string[] = [];
  const queDisminuir: string[] = [];

  if (pMin >= 22) {
    loBueno.push(
      `Buen aporte proteico (~${pMin}–${pMax} g), dentro del rango óptimo de 20–40 g por toma para síntesis muscular (ISSN 2026).`
    );
  } else {
    queAumentar.push(
      `Proteína en esta toma (~${pMin}–${pMax} g): agrega una fuente magra (pollo, huevos, yogur griego o batido) para llegar a 25–40 g.`
    );
  }

  if (hasVeggiesOrFiber) {
    loBueno.push("Incluye fibra real (vegetales/legumbres/frutas), apoyando saciedad y salud metabólica.");
  } else {
    queAumentar.push("Fibra (meta ~30–38 g/día): suma vegetales verdes, aguacate o legumbres lejos del pre-entreno inmediato.");
  }

  if (hasCarbs) {
    loBueno.push(`Carbohidratos útiles (~${cMin}–${cMax} g) para recargar glucógeno alrededor del entrenamiento.`);
  }

  if (hasFriedOrHeavy) {
    queMejorar.push("Cambiar frituras/salsas pesadas por plancha, horno o airfryer con aceite de oliva en crudo.");
    queDisminuir.push("Grasas saturadas (mantener <10% kcal diarias) y sodio oculto en salsas/embutidos (<2,300 mg/día).");
  } else {
    loBueno.push("Preparación limpia con grasas saturadas estimadas por debajo del tope del 10%.");
    queMejorar.push("Mantén el reparto en ≥3–4 tomas de proteína separadas cada 3–4 horas.");
    queDisminuir.push("Ultraprocesados y azúcares añadidos en el resto del día.");
  }

  if (remainingProt > 15) {
    queAumentar.push(
      `Para tu peso (~${Math.round(bodyWeightKg)} kg, meta ${targetProtLow}–${targetProtHigh} g/día), todavía necesitas ~${remainingProt} g más de proteína en lo que queda del día.`
    );
  }

  return {
    needs_followup: false,
    followup_questions: [],
    quick_reply_suggestions: [],
    meal_summary: `${req.message}${req.followUpAnswer ? ` (${req.followUpAnswer})` : ""}`,
    estimated_ranges: {
      protein_min_g: pMin,
      protein_max_g: pMax,
      fiber_min_g: fMin,
      fiber_max_g: fMax,
      carbs_min_g: cMin,
      carbs_max_g: cMax,
      sat_fat_pct_est: satFatPct,
      sodium_min_mg: sodMin,
      sodium_max_mg: sodMax,
    },
    lo_bueno: loBueno,
    que_mejorar: queMejorar,
    que_aumentar: queAumentar,
    que_disminuir: queDisminuir,
  };
}

export async function POST(request: Request) {
  const auth = await requireAndresLabUser();
  if (!auth.ok) return auth.response;

  try {
    const raw = await request.json();
    const parsedReq = NutritionRequestSchema.safeParse(raw);
    if (!parsedReq.success) {
      return NextResponse.json(
        { ok: false, error: "Datos de comida inválidos" },
        { status: 400 }
      );
    }
    const req = parsedReq.data;
    const { supabase, profile } = auth;

    const { data: healthData } = await supabase
      .from("health_metrics")
      .select("weight_kg, active_energy_kcal, steps")
      .eq("student_id", profile.id)
      .order("measured_at", { ascending: false })
      .limit(5);

    const latestWeight =
      ((healthData as HealthMetric[]) || []).find((h) => h.weight_kg != null)
        ?.weight_kg ?? 80;

    const textPrompt = JSON.stringify({
      athlete: "Andrés",
      age: profile.age ?? 34,
      sex: profile.sex ?? "masculino",
      weight_kg: latestWeight,
      goal_mode: req.goalMode,
      meal_slot: req.mealSlot,
      meal_description: req.message,
      followup_answer: req.followUpAnswer || null,
      already_logged_today: req.dailyLoggedMeals,
    });

    const input: string | Array<Record<string, unknown>> = req.imageBase64
      ? [
          {
            type: "image",
            mime_type: req.imageMimeType || "image/jpeg",
            data: req.imageBase64,
          },
          { type: "text", text: textPrompt },
        ]
      : textPrompt;

    const result = await runStructuredGemini({
      model: "gemini-4-neon",
      systemInstruction: NUTRITION_SYSTEM_PROMPT,
      input,
      schema: NutritionResponseSchema,
      fallback: () => buildLocalNutritionEvaluation(req, latestWeight),
    });

    return NextResponse.json({
      ok: true,
      evaluation: result.data,
      weightKgUsed: latestWeight,
      engine: result.engine,
      modelUsed: result.modelUsed,
      fallbackReason: result.fallbackReason,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Error evaluando nutrición",
      },
      { status: 500 }
    );
  }
}
