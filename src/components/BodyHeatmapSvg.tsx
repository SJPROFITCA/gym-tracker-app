"use client";

import { useState } from "react";
import { MUSCLE_GROUP_LABELS } from "@/lib/labels";
import type { MuscleGroup } from "@/types/database";

interface BodyHeatmapSvgProps {
  setsByMuscle: Partial<Record<MuscleGroup, number>>;
}

function getHeatFill(sets: number) {
  if (sets <= 0) return "#162038";
  if (sets <= 4) return "#0056b3";
  if (sets <= 10) return "#007bff";
  return "#ffd100";
}

function getHeatStroke(sets: number, active: boolean) {
  if (active) return "#ffffff";
  if (sets >= 11) return "#ffe666";
  if (sets > 0) return "#66b0ff";
  return "#263654";
}

export function BodyHeatmapSvg({ setsByMuscle }: BodyHeatmapSvgProps) {
  const [focused, setFocused] = useState<MuscleGroup | null>(null);

  const s = (m: MuscleGroup) => setsByMuscle[m] || 0;
  const fill = (m: MuscleGroup) => getHeatFill(s(m));
  const stroke = (m: MuscleGroup) => getHeatStroke(s(m), focused === m);

  const untrained = (
    [
      "pecho",
      "espalda",
      "piernas",
      "gluteos",
      "hombros",
      "biceps",
      "triceps",
      "core",
    ] as MuscleGroup[]
  ).filter((m) => s(m) === 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 items-center justify-items-center rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
        {/* FRONT VIEW */}
        <div className="flex flex-col items-center">
          <span className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Frontal
          </span>
          <svg
            viewBox="0 0 180 340"
            className="h-60 w-auto select-none"
            role="img"
            aria-label="Mapa muscular frontal"
          >
            {/* Head & Neck */}
            <circle cx="90" cy="26" r="16" fill="#121a2d" stroke="#263654" strokeWidth="1.5" />
            <rect x="82" y="42" width="16" height="10" rx="4" fill="#121a2d" />

            {/* Shoulders (Hombros) */}
            <ellipse
              cx="54"
              cy="68"
              rx="14"
              ry="13"
              fill={fill("hombros")}
              stroke={stroke("hombros")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("hombros")}
            />
            <ellipse
              cx="126"
              cy="68"
              rx="14"
              ry="13"
              fill={fill("hombros")}
              stroke={stroke("hombros")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("hombros")}
            />

            {/* Chest (Pecho) */}
            <path
              d="M62 56 Q90 62 118 56 L116 92 Q90 98 64 92 Z"
              fill={fill("pecho")}
              stroke={stroke("pecho")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("pecho")}
            />

            {/* Biceps */}
            <rect
              x="38"
              y="80"
              width="16"
              height="40"
              rx="8"
              fill={fill("biceps")}
              stroke={stroke("biceps")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("biceps")}
            />
            <rect
              x="126"
              y="80"
              width="16"
              height="40"
              rx="8"
              fill={fill("biceps")}
              stroke={stroke("biceps")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("biceps")}
            />

            {/* Forearms (Antebrazos) */}
            <rect
              x="34"
              y="123"
              width="14"
              height="42"
              rx="7"
              fill={fill("antebrazos")}
              stroke={stroke("antebrazos")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("antebrazos")}
            />
            <rect
              x="132"
              y="123"
              width="14"
              height="42"
              rx="7"
              fill={fill("antebrazos")}
              stroke={stroke("antebrazos")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("antebrazos")}
            />

            {/* Core / Abdomen */}
            <rect
              x="67"
              y="98"
              width="46"
              height="62"
              rx="10"
              fill={fill("core")}
              stroke={stroke("core")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("core")}
            />

            {/* Quads / Legs (Piernas) */}
            <path
              d="M64 166 L87 166 L84 246 L60 246 Z"
              fill={fill("piernas")}
              stroke={stroke("piernas")}
              strokeWidth="1.8"
              strokeLinejoin="round"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("piernas")}
            />
            <path
              d="M93 166 L116 166 L120 246 L96 246 Z"
              fill={fill("piernas")}
              stroke={stroke("piernas")}
              strokeWidth="1.8"
              strokeLinejoin="round"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("piernas")}
            />

            {/* Calves front (Pantorrillas) */}
            <rect
              x="62"
              y="252"
              width="20"
              height="62"
              rx="9"
              fill={fill("pantorrillas")}
              stroke={stroke("pantorrillas")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("pantorrillas")}
            />
            <rect
              x="98"
              y="252"
              width="20"
              height="62"
              rx="9"
              fill={fill("pantorrillas")}
              stroke={stroke("pantorrillas")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("pantorrillas")}
            />
          </svg>
        </div>

        {/* BACK VIEW */}
        <div className="flex flex-col items-center">
          <span className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Posterior
          </span>
          <svg
            viewBox="0 0 180 340"
            className="h-60 w-auto select-none"
            role="img"
            aria-label="Mapa muscular posterior"
          >
            {/* Head & Neck */}
            <circle cx="90" cy="26" r="16" fill="#121a2d" stroke="#263654" strokeWidth="1.5" />
            <rect x="82" y="42" width="16" height="10" rx="4" fill="#121a2d" />

            {/* Rear Shoulders */}
            <ellipse
              cx="54"
              cy="68"
              rx="14"
              ry="13"
              fill={fill("hombros")}
              stroke={stroke("hombros")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("hombros")}
            />
            <ellipse
              cx="126"
              cy="68"
              rx="14"
              ry="13"
              fill={fill("hombros")}
              stroke={stroke("hombros")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("hombros")}
            />

            {/* Back (Espalda: Trapecio + Dorsales + Lumbar) */}
            <path
              d="M64 52 L116 52 L120 105 L108 152 L72 152 L60 105 Z"
              fill={fill("espalda")}
              stroke={stroke("espalda")}
              strokeWidth="1.8"
              strokeLinejoin="round"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("espalda")}
            />

            {/* Triceps */}
            <rect
              x="38"
              y="80"
              width="16"
              height="40"
              rx="8"
              fill={fill("triceps")}
              stroke={stroke("triceps")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("triceps")}
            />
            <rect
              x="126"
              y="80"
              width="16"
              height="40"
              rx="8"
              fill={fill("triceps")}
              stroke={stroke("triceps")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("triceps")}
            />

            {/* Forearms */}
            <rect
              x="34"
              y="123"
              width="14"
              height="42"
              rx="7"
              fill={fill("antebrazos")}
              stroke={stroke("antebrazos")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("antebrazos")}
            />
            <rect
              x="132"
              y="123"
              width="14"
              height="42"
              rx="7"
              fill={fill("antebrazos")}
              stroke={stroke("antebrazos")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("antebrazos")}
            />

            {/* Glutes (Glúteos) */}
            <rect
              x="64"
              y="156"
              width="24"
              height="30"
              rx="11"
              fill={fill("gluteos")}
              stroke={stroke("gluteos")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("gluteos")}
            />
            <rect
              x="92"
              y="156"
              width="24"
              height="30"
              rx="11"
              fill={fill("gluteos")}
              stroke={stroke("gluteos")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("gluteos")}
            />

            {/* Hamstrings (Piernas) */}
            <rect
              x="63"
              y="190"
              width="23"
              height="56"
              rx="9"
              fill={fill("piernas")}
              stroke={stroke("piernas")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("piernas")}
            />
            <rect
              x="94"
              y="190"
              width="23"
              height="56"
              rx="9"
              fill={fill("piernas")}
              stroke={stroke("piernas")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("piernas")}
            />

            {/* Calves back (Pantorrillas) */}
            <rect
              x="63"
              y="252"
              width="20"
              height="62"
              rx="9"
              fill={fill("pantorrillas")}
              stroke={stroke("pantorrillas")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("pantorrillas")}
            />
            <rect
              x="97"
              y="252"
              width="20"
              height="62"
              rx="9"
              fill={fill("pantorrillas")}
              stroke={stroke("pantorrillas")}
              strokeWidth="1.8"
              className="cursor-pointer transition-colors"
              onClick={() => setFocused("pantorrillas")}
            />
          </svg>
        </div>
      </div>

      {/* Interactive selection & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#162038] border border-zinc-700" />
            0 ser.
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0056b3]" />
            1–4
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#007bff]" />
            5–10
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ffd100]" />
            11+ ser.
          </span>
        </div>

        {focused && (
          <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-semibold text-white">
            {MUSCLE_GROUP_LABELS[focused]}:{" "}
            <strong className="text-amber-300">{s(focused)} series</strong> (7d)
          </span>
        )}
      </div>

      {untrained.length > 0 && untrained.length < 8 && (
        <p className="text-[11px] text-zinc-400">
          Sin estímulo esta semana:{" "}
          <span className="text-zinc-200">
            {untrained.map((m) => MUSCLE_GROUP_LABELS[m]).join(", ")}
          </span>
        </p>
      )}
    </div>
  );
}
