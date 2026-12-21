import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseHealthAutoExportPayload } from "@/lib/healthExportParser";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization") || "";
    const tokenFromHeader = authHeader.replace(/^Bearer\s+/i, "").trim();
    const urlObj = new URL(request.url);
    const token =
      tokenFromHeader || urlObj.searchParams.get("token")?.trim() || "";

    if (!UUID_REGEX.test(token)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Falta un token válido. Envíalo en el header 'Authorization: Bearer TU_TOKEN' o ?token=TU_TOKEN.",
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const normalized = parseHealthAutoExportPayload(body, "health_auto_export");

    if (normalized.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No se encontraron métricas reconocidas (peso, grasa, masa muscular, FC reposo, calorías, pasos o sueño).",
        },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { ok: false, error: "Supabase no configurado en el servidor." },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error } = await supabase.rpc(
      "ingest_health_metrics_by_token",
      {
        p_token: token,
        p_metrics: normalized,
      }
    );

    if (error) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 500 }
      );
    }

    const result = data as { ok: boolean; error?: string; inserted?: number };
    if (!result.ok) {
      return NextResponse.json(result, { status: 401 });
    }

    return NextResponse.json({
      ok: true,
      synced_days: result.inserted ?? normalized.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Error procesando datos de Apple Health.",
      },
      { status: 400 }
    );
  }
}
