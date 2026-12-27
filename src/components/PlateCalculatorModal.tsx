"use client";

import { useEffect, useState } from "react";
import { Disc3, X } from "lucide-react";
import { calculatePlates } from "@/lib/units";
import type { WeightUnit } from "@/types/database";

interface PlateCalculatorModalProps {
  open: boolean;
  initialWeight: number;
  unit: WeightUnit;
  onClose: () => void;
}

export function PlateCalculatorModal({
  open,
  initialWeight,
  unit,
  onClose,
}: PlateCalculatorModalProps) {
  const defaultBar = unit === "lb" ? 45 : 20;
  const [targetWeight, setTargetWeight] = useState(initialWeight);
  const [barWeight, setBarWeight] = useState(defaultBar);

  useEffect(() => {
    if (open) {
      setTargetWeight(initialWeight);
      setBarWeight(unit === "lb" ? 45 : 20);
    }
  }, [open, initialWeight, unit]);

  if (!open) return null;

  const breakdown = calculatePlates(targetWeight, unit, barWeight);
  const barOptions = unit === "lb" ? [45, 35, 25, 15] : [20, 15, 10, 8];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[#24272E] bg-[#131519] p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Disc3 className="h-5 w-5 text-[#E6C76B]" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Calculadora de discos en barra
              </h3>
              <p className="text-[11px] text-zinc-400">
                Discos a cargar <strong>por cada lado</strong> ({unit})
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Peso total ({unit})
            </label>
            <input
              type="number"
              min={0}
              step={unit === "lb" ? 5 : 2.5}
              value={targetWeight}
              onChange={(e) => setTargetWeight(Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-base font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Peso de la barra ({unit})
            </label>
            <div className="flex gap-1">
              {barOptions.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBarWeight(b)}
                  className={`flex-1 rounded-xl border py-2 text-xs font-bold transition ${
                    barWeight === b
                      ? "border-[#E6C76B] bg-[#E6C76B]/20 text-[#E6C76B]"
                      : "border-[#24272E] bg-[#0B0C0E] text-zinc-400"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Visual bar representation */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
          {breakdown.perSide.length === 0 ? (
            <p className="text-center text-xs text-zinc-400 py-3">
              {targetWeight <= barWeight
                ? `Solo la barra vacía (${barWeight} ${unit}).`
                : `Peso muy cercano a la barra (${barWeight} ${unit}).`}
            </p>
          ) : (
            <>
              <div className="flex items-center justify-center gap-1 py-2 overflow-x-auto">
                <div className="h-2.5 w-8 rounded-l bg-zinc-500" />
                {breakdown.perSide.flatMap((p) =>
                  Array.from({ length: p.count }).map((_, i) => (
                    <div
                      key={`${p.weight}-${i}`}
                      className={`flex h-14 min-w-[30px] items-center justify-center rounded-md border px-1.5 text-[11px] font-black shadow ${p.colorClass}`}
                    >
                      {p.weight}
                    </div>
                  ))
                )}
                <div className="h-3 w-12 rounded-r bg-zinc-400" />
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  Cargar en CADA lado de la barra:
                </p>
                <div className="flex flex-wrap gap-2">
                  {breakdown.perSide.map((p) => (
                    <span
                      key={p.weight}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${p.colorClass}`}
                    >
                      {p.count}× {p.weight} {unit}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-between border-t border-zinc-800 pt-2.5 text-xs">
            <span className="text-zinc-400">Total real en barra:</span>
            <span className="font-bold text-emerald-400">
              {breakdown.achievableWeight} {unit}
            </span>
          </div>
          {breakdown.remainderPerSide > 0 && (
            <p className="text-[11px] text-amber-300">
              Diferencia restante: {breakdown.remainderPerSide} {unit} por lado (sin disco más pequeño).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
