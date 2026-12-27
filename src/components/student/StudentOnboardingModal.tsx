"use client";

import { useEffect, useState } from "react";
import { Check, Dumbbell, Loader2, MapPin, ShieldCheck, User, Users, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  EXPERIENCE_LEVEL_LABELS,
  EXPERIENCE_LEVELS,
  STUDENT_SEX_LABELS,
} from "@/lib/labels";
import type {
  ExperienceLevel,
  Profile,
  StudentSex,
  TrainingMode,
} from "@/types/database";

interface AvailableTrainer {
  id: string;
  full_name: string;
}

interface StudentOnboardingModalProps {
  open: boolean;
  profile: Profile;
  canClose?: boolean;
  onClose?: () => void;
  onSaved: () => Promise<void>;
}

export function StudentOnboardingModal({
  open,
  profile,
  canClose = false,
  onClose,
  onSaved,
}: StudentOnboardingModalProps) {
  const [age, setAge] = useState<string>(profile.age ? String(profile.age) : "");
  const [sex, setSex] = useState<StudentSex>(
    profile.sex === "femenino" ? "femenino" : "masculino"
  );
  const [level, setLevel] = useState<ExperienceLevel>(
    profile.experience_level || "base"
  );
  const [gymName, setGymName] = useState<string>(
    profile.gym_name || "Avila Spa"
  );
  const [trainingMode, setTrainingMode] = useState<TrainingMode>(
    profile.training_mode || "con_entrenador"
  );
  const [selectedTrainerId, setSelectedTrainerId] = useState<string>(
    profile.trainer_id || ""
  );
  const [trainers, setTrainers] = useState<AvailableTrainer[]>([]);
  const [loadingTrainers, setLoadingTrainers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAge(profile.age ? String(profile.age) : "");
    setSex(profile.sex === "femenino" ? "femenino" : "masculino");
    setLevel(profile.experience_level || "base");
    setGymName(profile.gym_name || "Avila Spa");
    setTrainingMode(profile.training_mode || "con_entrenador");
    setSelectedTrainerId(profile.trainer_id || "");
    setError(null);

    let active = true;
    (async () => {
      setLoadingTrainers(true);
      try {
        const supabase = createClient();
        const { data } = await supabase.rpc("list_available_trainers");
        if (!active) return;
        const list = (data as AvailableTrainer[]) || [];
        setTrainers(list);
        setSelectedTrainerId((prev) => {
          if (prev && list.some((t) => t.id === prev)) return prev;
          return list[0]?.id || "";
        });
      } finally {
        if (active) setLoadingTrainers(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, profile]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericAge = Number(age);
    if (!Number.isFinite(numericAge) || numericAge < 12 || numericAge > 100) {
      setError("Ingresa una edad válida (entre 12 y 100 años).");
      return;
    }
    if (trainingMode === "con_entrenador" && !selectedTrainerId) {
      setError("Elige un entrenador de la lista o selecciona entrenar por tu cuenta.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc(
        "save_student_onboarding",
        {
          p_age: Math.round(numericAge),
          p_sex: sex,
          p_level: level,
          p_training_mode: trainingMode,
          p_trainer_id:
            trainingMode === "con_entrenador" ? selectedTrainerId : null,
          p_gym_name: gymName.trim() || null,
        }
      );
      if (rpcErr) throw rpcErr;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) {
        setError(res.error || "No se pudo guardar tu ficha.");
        return;
      }
      await onSaved();
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar ficha");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 pt-safe p-0 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#3A352E] bg-[#0B0C0E] shadow-2xl pb-safe">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/10 text-amber-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                ¡Bienvenido, {profile.full_name}!
              </h2>
              <p className="text-xs text-zinc-400">
                Completa tu perfil rápido para personalizar tu entrenamiento
              </p>
            </div>
          </div>
          {canClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-5"
        >
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* 1. Edad + Sexo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                1. Edad (años) *
              </label>
              <input
                required
                type="number"
                min={12}
                max={100}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Ej: 28"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                2. Sexo *
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["masculino", "femenino"] as StudentSex[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSex(opt)}
                    className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                      sex === opt
                        ? "border-emerald-500 bg-emerald-500/20 text-white"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {STUDENT_SEX_LABELS[opt].label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Nivel */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              3. Nivel actual *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {EXPERIENCE_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevel(lvl)}
                  className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                    level === lvl
                      ? "border-amber-400 bg-amber-400/20 text-amber-300"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                  }`}
                >
                  {EXPERIENCE_LEVEL_LABELS[lvl]}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Nombre del Gym */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              4. Nombre del Gym donde entrenas
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                maxLength={80}
                value={gymName}
                onChange={(e) => setGymName(e.target.value)}
                placeholder="Ej: Avila Spa, Gold's Gym..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-10 pr-3.5 py-2.5 text-sm font-medium text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* 5. Entrenar con entrenador o por su cuenta */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-zinc-300">
              5. ¿Cómo vas a entrenar? *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTrainingMode("con_entrenador")}
                className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition ${
                  trainingMode === "con_entrenador"
                    ? "border-emerald-500 bg-emerald-500/15"
                    : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
                }`}
              >
                <Users className="h-4 w-4 text-emerald-400" />
                <p className="text-xs font-bold text-white">Con entrenador</p>
                <p className="text-[10px] text-zinc-400">
                  Recibes tus rutinas y seguimiento personalizado
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTrainingMode("solo")}
                className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition ${
                  trainingMode === "solo"
                    ? "border-amber-400 bg-amber-400/15"
                    : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
                }`}
              >
                <Dumbbell className="h-4 w-4 text-amber-400" />
                <p className="text-xs font-bold text-white">Por mi cuenta</p>
                <p className="text-[10px] text-zinc-400">
                  Armas tus propios días, circuitos y ejercicios
                </p>
              </button>
            </div>

            {trainingMode === "con_entrenador" && (
              <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3">
                <p className="text-[11px] font-semibold text-zinc-300">
                  Elige tu entrenador registrado:
                </p>
                {loadingTrainers ? (
                  <div className="flex items-center gap-2 py-2 text-xs text-zinc-400">
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                    <span>Cargando entrenadores...</span>
                  </div>
                ) : trainers.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    No hay entrenadores disponibles todavía. Puedes elegir
                    &ldquo;Por mi cuenta&rdquo;.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {trainers.map((t) => {
                      const active = selectedTrainerId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTrainerId(t.id)}
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                            active
                              ? "border-emerald-500 bg-emerald-500/20 text-white"
                              : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-xs font-black text-amber-300 border border-zinc-800">
                              <User className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-xs font-bold">{t.full_name}</p>
                              <p className="text-[10px] text-zinc-400">
                                Entrenador registrado
                              </p>
                            </div>
                          </div>
                          {active && (
                            <Check className="h-4 w-4 text-emerald-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#E6C76B] py-3 text-sm font-bold text-[#0B0C0E] hover:bg-[#F0D98E] disabled:opacity-60 transition"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Guardar y empezar a entrenar</span>
          </button>
        </form>
      </div>
    </div>
  );
}
