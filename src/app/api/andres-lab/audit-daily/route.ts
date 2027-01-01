import { NextResponse } from "next/server";
import {
  DAILY_AUDITOR_SYSTEM_PROMPT,
  DailyAuditRequestSchema,
  DailyAuditResponseSchema,
  type DailyAuditResponse,
} from "@/lib/andresLabSchemas";
import {
  requireAndresLabUser,
  runStructuredGemini,
} from "@/lib/andresLabServer";
import type { ExerciseCatalogItem, HealthMetric, WorkoutLog } from "@/types/database";

function localDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isCompoundName(name: string): boolean {
  return /(press|sentadilla|squat|peso muerto|deadlift|remo|row|jalon|jalón|pulldown|dominada|prensa|hip thrust|fondos|dips|barra t)/i.test(
    name
  );
}

function isCardioName(name: string): boolean {
  return /(cardio|caminadora|bicicleta|eliptica|elíptica|escaladora|hiit|trotar|caminata)/i.test(
    name
  );
}

function buildLocalDailyAudit(params: {
  sessionLogs: WorkoutLog[];
  dateKey: string;
  catalogById: Map<string, ExerciseCatalogItem>;
  sessionRpe: number | null;
  cardioTiming?: string;
}): DailyAuditResponse {
  const { sessionLogs, dateKey, catalogById, sessionRpe, cardioTiming } = params;
  const chrono = [...sessionLogs].sort(
    (a, b) => new Date(a.performed_at).getTime() - new Date(b.performed_at).getTime()
  );

  const cardioLogs = chrono.filter((l) => isCardioName(l.exercise_name));
  const strengthLogs = chrono.filter((l) => !isCardioName(l.exercise_name));

  // Duration estimate from first to last set
  let durationMin = 50;
  if (chrono.length >= 2) {
    const spanMin = Math.round(
      (new Date(chrono[chrono.length - 1].performed_at).getTime() -
        new Date(chrono[0].performed_at).getTime()) /
        60000
    );
    durationMin = Math.min(130, Math.max(25, spanMin + 10));
  }

  const loggedRpes = strengthLogs
    .map((l) => l.rpe)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const effectiveSrpe =
    sessionRpe ??
    (loggedRpes.length > 0
      ? Math.round(loggedRpes.reduce((a, b) => a + b, 0) / loggedRpes.length)
      : 8);
  const loadAu = effectiveSrpe * durationMin;

  // Sets per muscle & exercise order
  const setsByMuscle = new Map<string, number>();
  const uniqueOrder: string[] = [];
  for (const l of strengthLogs) {
    if (!uniqueOrder.includes(l.exercise_name)) uniqueOrder.push(l.exercise_name);
    const mg =
      (l.exercise_id ? catalogById.get(l.exercise_id)?.muscle_group : null) ||
      "general";
    setsByMuscle.set(mg, (setsByMuscle.get(mg) || 0) + 1);
  }

  const loBueno: string[] = [];
  const malOrganizado: string[] = [];
  const correcciones: string[] = [];
  let score = 8.0;

  // 1. Order check
  const firstEx = uniqueOrder[0] || "";
  const firstIsUnilateralOrIso =
    firstEx &&
    (/(unilateral|single arm|apertura|fly|curl|extensión|extension|elevación|elevacion|pec deck)/i.test(
      firstEx
    ) ||
      !isCompoundName(firstEx));

  if (firstIsUnilateralOrIso && uniqueOrder.some(isCompoundName)) {
    score -= 1.2;
    malOrganizado.push(
      `Orden subóptimo: empezaste con "${firstEx}" antes de tus levantamientos compuestos más pesados, acumulando fatiga previa.`
    );
    correcciones.push(
      "Mover el ejercicio compuesto bilateral más pesado al inicio del Circuito 1 cuando el SNC está fresco (ACSM 2026)."
    );
  } else if (firstEx) {
    loBueno.push(
      `Buen arranque con "${firstEx}" al inicio de la sesión respetando el principio de compuestos primero.`
    );
  }

  // 2. Behind-the-neck or high-risk movement check
  if (uniqueOrder.some((n) => /tras nuca|behind-the-neck/i.test(n))) {
    score -= 0.6;
    malOrganizado.push(
      "Incluiste jalón/press tras nuca: aporta poco estímulo extra frente a la versión al pecho y aumenta estrés en la cápsula anterior del hombro."
    );
    correcciones.push(
      "Cambiar el movimiento tras nuca por jalón ancho al pecho para proteger los hombros."
    );
  }

  // 3. Single-session junk volume check (>12 sets per muscle in 1 day)
  const excessMuscles = Array.from(setsByMuscle.entries()).filter(
    ([mg, sets]) => mg !== "general" && sets > 12
  );
  if (excessMuscles.length > 0) {
    score -= 1.2;
    const summary = excessMuscles
      .map(([mg, s]) => `${mg} (${s} series)`)
      .join(", ");
    malOrganizado.push(
      `Posible volumen basura en una sola sesión: ${summary}. Por encima de ~10–12 series por músculo en un mismo día cae la calidad del estímulo y sube la fatiga.`
    );
    correcciones.push(
      "Recortar a 9–12 series efectivas por músculo en la sesión y mover las series sobrantes a un 2º día en la semana (frecuencia 2×)."
    );
  } else if (strengthLogs.length >= 9) {
    loBueno.push(
      `Volumen diario bien contenido (${strengthLogs.length} series efectivas) sin caer en fatiga excesiva.`
    );
  }

  // 4. RIR / RPE check
  const rpe10Count = loggedRpes.filter((r) => r >= 10).length;
  if (rpe10Count >= 3) {
    score -= 0.8;
    malOrganizado.push(
      `Se registraron ${rpe10Count} series al fallo absoluto (RPE 10 / RIR 0). En básicos genera fatiga extra sin mejorar hipertrofia frente a RIR 2–3.`
    );
    correcciones.push(
      "Dejar 2–3 repeticiones en reserva (RIR 2–3) en los primeros circuitos y reservar el fallo solo para el último ejercicio aislado si hace falta."
    );
  } else if (loggedRpes.length > 0) {
    loBueno.push(
      `Esfuerzo controlado (RPE promedio ${(loggedRpes.reduce((a, b) => a + b, 0) / loggedRpes.length).toFixed(1)}), alineado con RIR 2–3.`
    );
  }

  // 5. Cardio interaction
  let cardioNote =
    "Sin cardio registrado hoy. Si haces caminadora inclinada Zona 2 más tarde, deja ≥3–6 h desde tu sesión de fuerza.";
  if (cardioLogs.length > 0) {
    const firstCardioMs = new Date(cardioLogs[0].performed_at).getTime();
    const lastStrengthMs =
      strengthLogs.length > 0
        ? new Date(strengthLogs[strengthLogs.length - 1].performed_at).getTime()
        : 0;
    if (cardioTiming === "before_strength" || (lastStrengthMs > 0 && firstCardioMs < lastStrengthMs)) {
      score -= 1.0;
      malOrganizado.push(
        "El cardio quedó antes o en medio de la fuerza, lo que interfiere con la producción de fuerza máxima."
      );
      cardioNote =
        "Error de orden concurrente: pasar la caminadora siempre después de la fuerza o separarla ≥3–6 h.";
    } else {
      loBueno.push(
        "Orden concurrente correcto: fuerza ejecutada primero y cardio al cierre sin interferencia previa."
      );
      cardioNote =
        "Cardio bien ubicado tras la fuerza. Verifica haber mantenido Zona 2 (60–70% Karvonen) con el test del habla.";
    }
  }

  if (loBueno.length === 0) {
    loBueno.push(
      `Cumpliste ${strengthLogs.length} series registradas en ${uniqueOrder.length} ejercicios con buena consistencia.`
    );
  }
  if (malOrganizado.length === 0) {
    malOrganizado.push(
      "No se detectaron errores graves de orden; vigila únicamente no quedarte lejos del RIR 2–3 en las series finales."
    );
  }
  if (correcciones.length === 0) {
    correcciones.push(
      "Mantén esta estructura e intenta subir +1 rep o +2.5 kg en el primer compuesto la próxima semana."
    );
  }

  const clampedScore = Math.round(Math.min(10, Math.max(1, score)) * 10) / 10;
  const veredicto: DailyAuditResponse["veredicto"] =
    clampedScore >= 7.8
      ? "Bien planteado"
      : clampedScore >= 5.8
        ? "Mejorable"
        : "Mal organizado";

  return {
    session_label: `${dateKey} · ${uniqueOrder.slice(0, 2).join(" / ") || "Sesión"} (${strengthLogs.length} series)`,
    veredicto,
    puntuacion: clampedScore,
    carga_interna_srpe: {
      srpe: effectiveSrpe,
      duration_minutes: durationMin,
      load_au: loadAu,
      interpretation:
        loadAu >= 650
          ? "Carga interna alta — prioriza sueño (≥7.5 h) y proteína hoy."
          : loadAu >= 380
            ? "Carga interna óptima para estímulo de hipertrofia."
            : "Carga interna moderada/suave — ideal para recuperación o técnica.",
    },
    lo_bueno: loBueno,
    mal_organizado: malOrganizado,
    correcciones_inmediatas: correcciones,
    cardio_interaction_note: cardioNote,
    missing_data_question:
      loggedRpes.length === 0 && sessionRpe == null
        ? "No registraste RPE/RIR en las series: ajusta tu esfuerzo global arriba (1–10) para afinar la carga interna."
        : null,
  };
}

export async function POST(request: Request) {
  const auth = await requireAndresLabUser();
  if (!auth.ok) return auth.response;

  try {
    const raw = await request.json();
    const parsedReq = DailyAuditRequestSchema.safeParse(raw);
    if (!parsedReq.success) {
      return NextResponse.json(
        { ok: false, error: "Parámetros inválidos" },
        { status: 400 }
      );
    }
    const { supabase, profile } = auth;
    const since14d = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

    const [{ data: logsData }, { data: catalogData }, { data: healthData }] =
      await Promise.all([
        supabase
          .from("workout_logs")
          .select("*")
          .eq("student_id", profile.id)
          .eq("completed", true)
          .gte("performed_at", since14d)
          .order("performed_at", { ascending: false })
          .limit(300),
        supabase.from("exercise_catalog").select("*").eq("is_archived", false),
        supabase
          .from("health_metrics")
          .select("*")
          .eq("student_id", profile.id)
          .order("measured_at", { ascending: false })
          .limit(3),
      ]);

    const allLogs = (logsData as WorkoutLog[]) || [];
    if (allLogs.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Todavía no hay entrenamientos registrados en los últimos 14 días para auditar.",
        },
        { status: 404 }
      );
    }

    const availableDates = Array.from(
      new Set(allLogs.map((l) => localDateKey(l.performed_at)).filter(Boolean))
    );
    const targetDateKey =
      parsedReq.data.dateKey && availableDates.includes(parsedReq.data.dateKey)
        ? parsedReq.data.dateKey
        : availableDates[0];

    const sessionLogs = allLogs.filter(
      (l) => localDateKey(l.performed_at) === targetDateKey
    );
    const catalogById = new Map<string, ExerciseCatalogItem>();
    for (const c of (catalogData as ExerciseCatalogItem[]) || []) {
      catalogById.set(c.id, c);
    }
    const latestHealth = ((healthData as HealthMetric[]) || [])[0] || null;

    const inputPayload = {
      student: "Andrés (entrena con Rubén)",
      session_date: targetDateKey,
      reported_session_rpe: parsedReq.data.sessionRpe ?? null,
      cardio_timing: parsedReq.data.cardioTiming ?? "auto",
      apple_watch_latest: latestHealth
        ? {
            sleep_hours: latestHealth.sleep_hours,
            resting_hr: latestHealth.resting_heart_rate,
            hrv_ms: latestHealth.hrv_ms,
            weight_kg: latestHealth.weight_kg,
          }
        : null,
      sets_in_chronological_order: [...sessionLogs]
        .sort(
          (a, b) =>
            new Date(a.performed_at).getTime() - new Date(b.performed_at).getTime()
        )
        .map((l, idx) => ({
          seq: idx + 1,
          time: l.performed_at,
          exercise: l.exercise_name,
          muscle: l.exercise_id ? catalogById.get(l.exercise_id)?.muscle_group : null,
          round: l.round_number,
          weight_kg: l.weight_kg,
          reps: l.reps_completed,
          rpe: l.rpe,
          notes: l.notes,
        })),
    };

    const result = await runStructuredGemini({
      model: "gemini-4-neon",
      systemInstruction: DAILY_AUDITOR_SYSTEM_PROMPT,
      input: JSON.stringify(inputPayload),
      schema: DailyAuditResponseSchema,
      fallback: () =>
        buildLocalDailyAudit({
          sessionLogs,
          dateKey: targetDateKey,
          catalogById,
          sessionRpe: parsedReq.data.sessionRpe ?? null,
          cardioTiming: parsedReq.data.cardioTiming,
        }),
    });

    return NextResponse.json({
      ok: true,
      audit: result.data,
      availableDates,
      auditedDate: targetDateKey,
      engine: result.engine,
      modelUsed: result.modelUsed,
      fallbackReason: result.fallbackReason,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Error en auditoría diaria",
      },
      { status: 500 }
    );
  }
}
