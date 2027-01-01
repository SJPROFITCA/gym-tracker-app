import { NextResponse } from "next/server";
import {
  WEEKLY_AUDITOR_SYSTEM_PROMPT,
  WeeklyAuditResponseSchema,
  type WeeklyAuditResponse,
} from "@/lib/andresLabSchemas";
import {
  requireAndresLabUser,
  runStructuredGemini,
} from "@/lib/andresLabServer";
import type { ExerciseCatalogItem, HealthMetric, WorkoutLog } from "@/types/database";

const MAIN_MUSCLES: { key: string; label: string; groups: string[] }[] = [
  { key: "pecho", label: "Pecho", groups: ["pecho"] },
  { key: "espalda", label: "Espalda", groups: ["espalda"] },
  { key: "hombros", label: "Hombros", groups: ["hombros"] },
  { key: "biceps", label: "Bíceps", groups: ["biceps"] },
  { key: "triceps", label: "Tríceps", groups: ["triceps"] },
  { key: "piernas", label: "Piernas / Glúteos", groups: ["piernas", "gluteos", "pantorrillas"] },
];

function localDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isCardio(l: WorkoutLog): boolean {
  return /(cardio|caminadora|bicicleta|eliptica|elíptica|escaladora|hiit|caminata)/i.test(
    l.exercise_name || ""
  );
}

function buildLocalWeeklyAudit(params: {
  logs7d: WorkoutLog[];
  catalogById: Map<string, ExerciseCatalogItem>;
  health7d: HealthMetric[];
}): WeeklyAuditResponse {
  const { logs7d, catalogById, health7d } = params;

  const strengthDays = new Set<string>();
  let cardioMin = 0;
  const setsByMain = new Map<string, number>();
  const daysByMain = new Map<string, Set<string>>();

  for (const m of MAIN_MUSCLES) {
    setsByMain.set(m.key, 0);
    daysByMain.set(m.key, new Set());
  }

  for (const l of logs7d) {
    const dk = localDateKey(l.performed_at);
    if (isCardio(l)) {
      cardioMin += Number(l.reps_completed) || 20;
      continue;
    }
    if (dk) strengthDays.add(dk);
    const mg = l.exercise_id ? catalogById.get(l.exercise_id)?.muscle_group : null;
    if (!mg) continue;
    const main = MAIN_MUSCLES.find((m) => m.groups.includes(mg));
    if (main) {
      setsByMain.set(main.key, (setsByMain.get(main.key) || 0) + 1);
      if (dk) daysByMain.get(main.key)?.add(dk);
    }
  }

  const muscleBalance = MAIN_MUSCLES.map((m) => {
    const sets = setsByMain.get(m.key) || 0;
    const freq = daysByMain.get(m.key)?.size || 0;
    const status: "subentrenado" | "optimo" | "exceso" =
      sets < 10 ? "subentrenado" : sets > 20 ? "exceso" : "optimo";
    return { muscle: m.label, sets, frequency: freq, status };
  });

  const under = muscleBalance.filter((m) => m.status === "subentrenado");
  const over = muscleBalance.filter((m) => m.status === "exceso");
  const lowFreq = muscleBalance.filter((m) => m.sets > 0 && m.frequency < 2);

  const avgSleep =
    health7d.filter((h) => h.sleep_hours != null).length > 0
      ? health7d.reduce((s, h) => s + (Number(h.sleep_hours) || 0), 0) /
        health7d.filter((h) => h.sleep_hours != null).length
      : null;

  let semaforo: "Verde" | "Amarillo" | "Rojo" = "Verde";
  let motivo = "Buena adherencia, progresión y balance semanal.";

  if (strengthDays.size <= 1) {
    semaforo = "Rojo";
    motivo = `Solo ${strengthDays.size} día(s) de fuerza en los últimos 7 días (2+ ausencias respecto a tu meta).`;
  } else if (under.length >= 2 || lowFreq.length >= 2 || over.length > 0) {
    semaforo = "Amarillo";
    motivo = `${under.length} grupo(s) bajo el piso de 10 series y ${lowFreq.length} grupo(s) en frecuencia 1×/sem.`;
  }

  const bien: string[] = [];
  const corregir: string[] = [];
  const agregar: string[] = [];

  if (strengthDays.size >= 3) {
    bien.push(
      `Buena adherencia: completaste ${strengthDays.size} días de entrenamiento en los últimos 7 días.`
    );
  }
  const optimalList = muscleBalance.filter((m) => m.status === "optimo");
  if (optimalList.length > 0) {
    bien.push(
      `Volumen semanal efectivo (≥10 series) logrado en: ${optimalList.map((m) => `${m.muscle} (${m.sets}s)`).join(", ")}.`
    );
  }
  if (avgSleep !== null && avgSleep >= 7) {
    bien.push(
      `Descanso promedio del Apple Watch sólido (${avgSleep.toFixed(1)} h/noche), favoreciendo la recuperación.`
    );
  }
  if (bien.length === 0) {
    bien.push("Tienes el registro activo y ordenado para comenzar a corregir el balance semanal.");
  }

  if (over.length > 0) {
    corregir.push(
      `Exceso de volumen concentrado en: ${over.map((m) => `${m.muscle} (${m.sets} series en ${m.frequency} día)`).join(", ")}. Recortar volumen basura y repartir mejor.`
    );
  }
  if (lowFreq.length > 0) {
    corregir.push(
      `Frecuencia inferior a 2×/semana en ${lowFreq.map((m) => m.muscle).join(", ")}: concentrar todo en 1 solo día aumenta la fatiga y reduce la calidad de las últimas series.`
    );
  }
  if (avgSleep !== null && avgSleep < 6.5) {
    corregir.push(
      `Sueño promedio bajo (${avgSleep.toFixed(1)} h según Apple Watch): limita el volumen máximo tolerable a ~10–12 series por músculo.`
    );
  }
  if (corregir.length === 0) {
    corregir.push("Vigila no encadenar sesiones pesadas de pecho y hombros en días consecutivos para cuidar articulaciones.");
  }

  if (under.length > 0) {
    agregar.push(
      `Subir a ≥10 series semanales los grupos rezagados: ${under.map((m) => `${m.muscle} (${m.sets}/10)`).join(", ")}.`
    );
  }
  if (cardioMin < 150) {
    agregar.push(
      `Cardio semanal acumulado: ${cardioMin} min frente a la referencia ACSM de 150–300 min/sem en Zona 2. Agregar 2–3 sesiones de 30–35 min en caminadora inclinada (5%–12%).`
    );
  } else {
    bien.push(
      `Meta aeróbica ACSM cumplida (${cardioMin} min de cardio moderado esta semana).`
    );
  }
  agregar.push(
    "Repartir los músculos principales en frecuencia 2× semanal (ej. 6–8 series por sesión en vez de 15+ en un solo día)."
  );

  // Mental recharge estimate: active gym/cardio disconnect minutes
  const mentalRechargeMin = strengthDays.size * 55 + cardioMin;

  return {
    resumen_ejecutivo:
      `En los últimos 7 días registraste ${strengthDays.size} sesión(es) de fuerza y ${cardioMin} min de cardio. ` +
      (under.length > 0
        ? `Quedan ${under.length} grupo(s) por debajo del piso ACSM de 10 series (${under.map((u) => u.muscle).join(", ")}), y conviene pasar de frecuencia 1× a 2× en tus grupos prioritarios.`
        : "El volumen global alcanzó el piso ACSM; el siguiente salto está en pulir la frecuencia 2× y la progresión en básicos."),
    semaforo,
    semaforo_motivo: motivo,
    cardio_minutes_week: cardioMin,
    mental_recharge_minutes: mentalRechargeMin,
    muscle_balance: muscleBalance,
    que_estuvo_bien: bien,
    que_corregir_o_quitar: corregir,
    que_agregar_proxima_semana: agregar,
  };
}

export async function POST() {
  const auth = await requireAndresLabUser();
  if (!auth.ok) return auth.response;

  try {
    const { supabase, profile } = auth;
    const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [{ data: logsData }, { data: catalogData }, { data: healthData }] =
      await Promise.all([
        supabase
          .from("workout_logs")
          .select("*")
          .eq("student_id", profile.id)
          .eq("completed", true)
          .gte("performed_at", since7d)
          .order("performed_at", { ascending: true })
          .limit(500),
        supabase.from("exercise_catalog").select("*").eq("is_archived", false),
        supabase
          .from("health_metrics")
          .select("*")
          .eq("student_id", profile.id)
          .gte("measured_at", since7d)
          .order("measured_at", { ascending: false })
          .limit(10),
      ]);

    const logs7d = (logsData as WorkoutLog[]) || [];
    const health7d = (healthData as HealthMetric[]) || [];
    const catalogById = new Map<string, ExerciseCatalogItem>();
    for (const c of (catalogData as ExerciseCatalogItem[]) || []) {
      catalogById.set(c.id, c);
    }

    const inputPayload = {
      student: "Andrés (entrena con Rubén)",
      window: "últimos 7 días",
      apple_watch_7d: health7d.map((h) => ({
        date: localDateKey(h.measured_at),
        sleep_hours: h.sleep_hours,
        resting_hr: h.resting_heart_rate,
        hrv_ms: h.hrv_ms,
        steps: h.steps,
        weight_kg: h.weight_kg,
      })),
      workout_logs_7d: logs7d.map((l) => ({
        date: localDateKey(l.performed_at),
        exercise: l.exercise_name,
        muscle: l.exercise_id ? catalogById.get(l.exercise_id)?.muscle_group : null,
        round: l.round_number,
        weight_kg: l.weight_kg,
        reps: l.reps_completed,
        rpe: l.rpe,
      })),
    };

    const result = await runStructuredGemini({
      model: "gemini-4-neon",
      systemInstruction: WEEKLY_AUDITOR_SYSTEM_PROMPT,
      input: JSON.stringify(inputPayload),
      schema: WeeklyAuditResponseSchema,
      fallback: () => buildLocalWeeklyAudit({ logs7d, catalogById, health7d }),
    });

    return NextResponse.json({
      ok: true,
      audit: result.data,
      engine: result.engine,
      modelUsed: result.modelUsed,
      fallbackReason: result.fallbackReason,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Error en auditoría semanal",
      },
      { status: 500 }
    );
  }
}
