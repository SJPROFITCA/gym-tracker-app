import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isAndresLabProfile } from "@/lib/andresLabAccess";
import type { Profile } from "@/types/database";

export async function requireAndresLabUser(): Promise<
  | { ok: true; profile: Profile; supabase: Awaited<ReturnType<typeof createClient>> }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Debes iniciar sesión para acceder al Laboratorio." },
        { status: 401 }
      ),
    };
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error || !profile || !isAndresLabProfile(profile as Profile)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: "Acceso denegado: Laboratorio exclusivo para Andrés.",
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, profile: profile as Profile, supabase };
}

export async function runStructuredGemini<T extends z.ZodTypeAny>(params: {
  model: "gemini-helium" | "gemini-4-neon" | "gemini-3.5-flash-lite";
  systemInstruction: string;
  input: string | Array<Record<string, unknown>>;
  schema: T;
  fallback: () => z.infer<T>;
}): Promise<{
  data: z.infer<T>;
  engine: "gemini" | "local_acsm";
  modelUsed: string;
  fallbackReason?: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      data: params.fallback(),
      engine: "local_acsm",
      modelUsed: "acsm-2026-local-engine",
      fallbackReason: "GEMINI_API_KEY no configurada aún en el servidor.",
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const jsonSchema = z.toJSONSchema(params.schema) as Record<string, unknown>;
    delete jsonSchema.$schema;

    const interaction = await ai.interactions.create({
      model: params.model,
      system_instruction: params.systemInstruction,
      input: params.input as never,
      response_mime_type: "application/json",
      response_format: jsonSchema,
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("Respuesta vacía de Gemini API.");
    }

    const parsedJson = JSON.parse(rawText);
    const validated = params.schema.parse(parsedJson);
    return {
      data: validated,
      engine: "gemini",
      modelUsed: params.model,
    };
  } catch (err) {
    return {
      data: params.fallback(),
      engine: "local_acsm",
      modelUsed: "acsm-2026-local-engine",
      fallbackReason:
        err instanceof Error
          ? `Fallback local activo (${err.message})`
          : "Fallback local activo",
    };
  }
}
