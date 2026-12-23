"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileUp,
  HeartPulse,
  PlusCircle,
  Smartphone,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { displayToKg } from "@/lib/units";
import {
  parseHealthAutoExportPayload,
  parseHealthCsv,
} from "@/lib/healthExportParser";
import type { Profile } from "@/types/database";

interface AppleHealthPanelProps {
  profile: Profile;
  onSaved: () => Promise<void>;
}

export function AppleHealthPanel({ profile, onSaved }: AppleHealthPanelProps) {
  const [weight, setWeight] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [muscleMass, setMuscleMass] = useState("");
  const [rhr, setRhr] = useState("");
  const [steps, setSteps] = useState("");
  const [kcal, setKcal] = useState("");
  const [sleep, setSleep] = useState("");
  const [hrvMs, setHrvMs] = useState("");
  const [vo2Max, setVo2Max] = useState("");
  const [measuredDate, setMeasuredDate] = useState("");
  const [origin, setOrigin] = useState("https://tu-app.vercel.app");

  useEffect(() => {
    setMeasuredDate(new Date().toISOString().slice(0, 10));
    setOrigin(window.location.origin);
  }, []);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<"url" | "header" | null>(null);

  const webhookUrl = `${origin}/api/health-sync`;
  const authHeaderValue = `Bearer ${profile.health_sync_token}`;

  async function copyText(text: string, field: "url" | "header") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore clipboard failures
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const supabase = createClient();
      const numOrNull = (v: string) =>
        v.trim() === "" ? null : Number(v.replace(",", "."));

      const unit = profile.weight_unit || "kg";
      const rawWeight = numOrNull(weight);
      const rawMuscle = numOrNull(muscleMass);

      const payload = {
        student_id: profile.id,
        measured_at: new Date(`${measuredDate}T12:00:00.000Z`).toISOString(),
        source: "manual" as const,
        weight_kg: rawWeight !== null ? displayToKg(rawWeight, unit) : null,
        body_fat_pct: numOrNull(bodyFat),
        muscle_mass_kg: rawMuscle !== null ? displayToKg(rawMuscle, unit) : null,
        resting_heart_rate:
          numOrNull(rhr) !== null ? Math.round(numOrNull(rhr)!) : null,
        steps: numOrNull(steps) !== null ? Math.round(numOrNull(steps)!) : null,
        active_energy_kcal: numOrNull(kcal),
        sleep_hours: numOrNull(sleep),
        hrv_ms: numOrNull(hrvMs),
        vo2_max: numOrNull(vo2Max),
      };

      const { error } = await supabase
        .from("health_metrics")
        .upsert(payload, { onConflict: "student_id,measured_at,source" });

      if (error) throw error;

      setWeight("");
      setBodyFat("");
      setMuscleMass("");
      setRhr("");
      setSteps("");
      setKcal("");
      setSleep("");
      setHrvMs("");
      setVo2Max("");
      setStatusMsg({
        type: "ok",
        text: "Métricas de salud guardadas correctamente.",
      });
      await onSaved();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Error al guardar métricas",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setStatusMsg(null);

    try {
      const text = await file.text();
      const entries = file.name.toLowerCase().endsWith(".csv")
        ? parseHealthCsv(text)
        : parseHealthAutoExportPayload(JSON.parse(text), "health_auto_export");

      if (entries.length === 0) {
        throw new Error(
          "No se detectaron métricas compatibles en el archivo."
        );
      }

      const supabase = createClient();
      const rows = entries.map((entry) => ({
        student_id: profile.id,
        measured_at: entry.measured_at,
        source: entry.source,
        weight_kg: entry.weight_kg ?? null,
        body_fat_pct: entry.body_fat_pct ?? null,
        muscle_mass_kg: entry.muscle_mass_kg ?? null,
        bmi: entry.bmi ?? null,
        resting_heart_rate: entry.resting_heart_rate ?? null,
        active_energy_kcal: entry.active_energy_kcal ?? null,
        steps: entry.steps ?? null,
        sleep_hours: entry.sleep_hours ?? null,
        hrv_ms: entry.hrv_ms ?? null,
        vo2_max: entry.vo2_max ?? null,
      }));

      const { error } = await supabase
        .from("health_metrics")
        .upsert(rows, { onConflict: "student_id,measured_at,source" });

      if (error) throw error;

      setStatusMsg({
        type: "ok",
        text: `¡Listo! Se importaron ${rows.length} día(s) desde Apple Health.`,
      });
      await onSaved();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "No se pudo importar el archivo",
      });
    } finally {
      setSaving(false);
      e.target.value = "";
    }
  }

  return (
    <div className="space-y-5">
      {/* Architecture banner */}
      <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 p-4 space-y-1.5">
        <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
          <HeartPulse className="h-4 w-4" />
          <span>Flujo unificado Apple Health (iOS)</span>
        </div>
        <p className="text-xs text-zinc-300 leading-relaxed">
          <strong className="text-white">Balanza Xiaomi</strong> → Zepp Life / Mi
          Fitness → <strong className="text-sky-300">Apple Health</strong> ←{" "}
          <strong className="text-white">Apple Watch</strong>. Todo entra aquí
          sin conectar directamente con la app de Xiaomi.
        </p>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            statusMsg.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-300"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Manual quick log */}
      <form
        onSubmit={handleManualSubmit}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-4"
      >
        <div className="flex items-center gap-2">
          <PlusCircle className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">
            Carga rápida de balanza / Apple Watch
          </h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">Fecha</label>
            <input
              type="date"
              value={measuredDate}
              onChange={(e) => setMeasuredDate(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Peso ({profile.weight_unit})
            </label>
            <input
              type="number"
              step="0.1"
              placeholder={profile.weight_unit === "lb" ? "Ej: 172.5" : "Ej: 78.4"}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              % Grasa
            </label>
            <input
              type="number"
              step="0.1"
              placeholder="Ej: 16.5"
              value={bodyFat}
              onChange={(e) => setBodyFat(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Masa muscular ({profile.weight_unit})
            </label>
            <input
              type="number"
              step="0.1"
              placeholder={profile.weight_unit === "lb" ? "Ej: 135.0" : "Ej: 61.2"}
              value={muscleMass}
              onChange={(e) => setMuscleMass(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              FC reposo (bpm)
            </label>
            <input
              type="number"
              placeholder="Ej: 58"
              value={rhr}
              onChange={(e) => setRhr(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">Pasos</label>
            <input
              type="number"
              placeholder="Ej: 9500"
              value={steps}
              onChange={(e) => setSteps(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Kcal activas
            </label>
            <input
              type="number"
              placeholder="Ej: 620"
              value={kcal}
              onChange={(e) => setKcal(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Sueño (hrs)
            </label>
            <input
              type="number"
              step="0.1"
              placeholder="Ej: 7.5"
              value={sleep}
              onChange={(e) => setSleep(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              HRV (ms · Apple Watch)
            </label>
            <input
              type="number"
              step="1"
              placeholder="Ej: 62"
              value={hrvMs}
              onChange={(e) => setHrvMs(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              VO₂ Max (ml/kg/min)
            </label>
            <input
              type="number"
              step="0.1"
              placeholder="Ej: 46.5"
              value={vo2Max}
              onChange={(e) => setVo2Max(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
        >
          {saving ? "Guardando..." : "Guardar registro de hoy"}
        </button>
      </form>

      {/* File Import (JSON / CSV from Health Auto Export) */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <FileUp className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">
            Importar archivo JSON / CSV (Health Auto Export)
          </h3>
        </div>
        <p className="text-xs text-zinc-400">
          Si exportaste tus datos desde <strong>Health Auto Export</strong> en
          iPhone en formato JSON o CSV, súbelo aquí para sincronizar tu historial
          sin duplicados.
        </p>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:border-sky-500/50">
          <FileUp className="h-4 w-4 text-sky-400" />
          <span>Seleccionar archivo .json o .csv</span>
          <input
            type="file"
            accept=".json,.csv,application/json,text/csv"
            className="hidden"
            onChange={handleFileImport}
          />
        </label>
      </div>

      {/* Automatic Webhook config for Health Auto Export */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">
            Sincronización automática (Webhook para Health Auto Export)
          </h3>
        </div>
        <p className="text-xs text-zinc-400">
          En tu iPhone abre <strong>Health Auto Export → Automations → REST API</strong>{" "}
          y pega esta URL y el header de autorización:
        </p>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase text-zinc-500">URL (POST JSON)</p>
              <p className="truncate font-mono text-zinc-200">{webhookUrl}</p>
            </div>
            <button
              type="button"
              onClick={() => copyText(webhookUrl, "url")}
              className="shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:text-white"
            >
              {copiedField === "url" ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase text-zinc-500">
                Header: Authorization
              </p>
              <p className="truncate font-mono text-zinc-200">
                {authHeaderValue}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText(authHeaderValue, "header")}
              className="shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:text-white"
            >
              {copiedField === "header" ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
