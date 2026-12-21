"use client";

import { useState } from "react";
import { Check, Flame, X } from "lucide-react";
import { getWeightStep } from "@/lib/units";
import type { WeightUnit } from "@/types/database";

interface WarmupCalculatorModalProps {
  open: boolean;
  exerciseName: string;
  workingWeightDisplay: number;
  unit: WeightUnit;
  onClose: () => void;
}

function roundToStep(value: number, step: number) {
  return Math.max(0, Math.round(value / step) * step);
}

export function WarmupCalculatorModal({
  open,
  exerciseName,
  workingWeightDisplay,
  unit,
  onClose,
}: WarmupCalculatorModalProps) {
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});

  if (!open) return null;

  const barWeight = unit === "lb" ? 45 : 20;
  const step = getWeightStep(unit);
  const target = Math.max(workingWeightDisplay, barWeight);

  const sets = [
    {
      label: "Serie 1 · Movilidad / Barra",
      pct: "Barra",
      weight: Math.min(barWeight, target),
      reps: "10–12 reps",
      rest: "45s",
    },
    {
      label: "Serie 2 · Aproximación suave",
      pct: "50%",
      weight: roundToStep(target * 0.5, step),
      reps: "8 reps",
      rest: "60s",
    },
    {
      label: "Serie 3 · Activación media",
      pct: "70%",
      weight: roundToStep(target * 0.7, step),
      reps: "5 reps",
      rest: "90s",
    },
    {
      label: "Serie 4 · Potenciación (sin fatigar)",
      pct: "85%",
      weight: roundToStep(target * 0.85, step),
      reps: "2–3 reps",
      rest: "2 min",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Flame className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Series de calentamiento
              </h3>
              <p className="text-xs text-zinc-400">
                {exerciseName} · Peso de trabajo:{" "}
                <strong className="text-amber-300">
                  {workingWeightDisplay} {unit}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-[11px] text-zinc-400">
          Prepara articulaciones y sistema nervioso antes de tu primera vuelta
          pesada sin acumular fatiga.
        </p>

        <div className="space-y-2">
          {sets.map((s, idx) => {
            const done = Boolean(checkedSteps[idx]);
            return (
              <button
                key={s.label}
                type="button"
                onClick={() =>
                  setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                }
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition ${
                  done
                    ? "border-emerald-500/50 bg-emerald-500/15"
                    : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-amber-300 border border-zinc-800">
                      {s.pct}
                    </span>
                    <span className="text-xs font-semibold text-zinc-200 truncate">
                      {s.label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    <strong className="text-white text-sm">
                      {s.weight} {unit}
                    </strong>{" "}
                    × {s.reps} · Descanso {s.rest}
                  </p>
                </div>

                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                    done
                      ? "border-emerald-400 bg-emerald-500 text-white"
                      : "border-zinc-700 bg-zinc-950 text-zinc-500"
                  }`}
                >
                  <Check className="h-4 w-4" />
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white hover:bg-emerald-400"
        >
          Listo, empezar Circuito
        </button>
      </div>
    </div>
  );
}
