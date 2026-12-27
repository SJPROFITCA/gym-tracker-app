"use client";

import { MUSCLE_GROUP_LABELS } from "@/lib/labels";
import type { MuscleGroup } from "@/types/database";

const BASE_FILL = "#1B1F29";
const ACTIVE_RED = "#ff5a4e";
const ACTIVE_GOLD = "#E6C76B";

interface MiniDayBodyMapProps {
  muscles: MuscleGroup[];
  active?: boolean;
}

/**
 * Tiny front + back body map shown on Day cards when `body_map_3modes` is enabled.
 * Highlights the muscle groups worked in that routine at a glance.
 */
export function MiniDayBodyMap({
  muscles,
  active = false,
}: MiniDayBodyMapProps) {
  const set = new Set<MuscleGroup>(muscles);
  const fill = (m: MuscleGroup | MuscleGroup[]) => {
    const arr = Array.isArray(m) ? m : [m];
    const hit = arr.some((x) => set.has(x));
    if (!hit) return BASE_FILL;
    return active ? ACTIVE_RED : ACTIVE_GOLD;
  };

  return (
    <div
      className="flex items-center gap-1 rounded-xl border border-[#24272E] bg-[#0B0C0E]/90 px-1.5 py-1 shrink-0"
      aria-hidden="true"
    >
      {/* Mini Front */}
      <svg viewBox="0 0 180 320" className="h-9 w-5">
        <circle cx="90" cy="28" r="16" fill="#232834" />
        {/* Shoulders */}
        <path d="M56 60 Q40 64 37 86 L53 90 L61 68 Z" fill={fill("hombros")} />
        <path d="M124 60 Q140 64 143 86 L127 90 L119 68 Z" fill={fill("hombros")} />
        {/* Chest */}
        <path d="M61 64 L88 64 L88 100 Q69 102 58 92 Z" fill={fill("pecho")} />
        <path d="M119 64 L92 64 L92 100 Q111 102 122 92 Z" fill={fill("pecho")} />
        {/* Biceps */}
        <path d="M38 89 L53 92 L50 129 L36 127 Z" fill={fill("biceps")} />
        <path d="M142 89 L127 92 L130 129 L144 127 Z" fill={fill("biceps")} />
        {/* Forearms */}
        <path d="M36 130 L27 178 L39 180 L48 134 Z" fill={fill("antebrazos")} />
        <path d="M144 130 L153 178 L141 180 L132 134 Z" fill={fill("antebrazos")} />
        {/* Core */}
        <path d="M67 104 L113 104 L110 156 L70 156 Z" fill={fill("core")} />
        {/* Quads */}
        <path d="M64 162 L88 164 L84 242 L61 242 Q56 202 64 162 Z" fill={fill("piernas")} />
        <path d="M116 162 L92 164 L96 242 L119 242 Q124 202 116 162 Z" fill={fill("piernas")} />
        {/* Calves */}
        <path d="M62 246 L59 306 L74 306 L79 246 Z" fill={fill("pantorrillas")} />
        <path d="M118 246 L121 306 L106 306 L101 246 Z" fill={fill("pantorrillas")} />
      </svg>

      {/* Mini Back */}
      <svg viewBox="0 0 180 320" className="h-9 w-5">
        <circle cx="90" cy="28" r="16" fill="#232834" />
        {/* Rear Delts */}
        <path d="M56 60 Q40 64 37 86 L53 90 L61 68 Z" fill={fill("hombros")} />
        <path d="M124 60 Q140 64 143 86 L127 90 L119 68 Z" fill={fill("hombros")} />
        {/* Back */}
        <path d="M63 58 L90 54 L117 58 L122 92 L110 144 L90 150 L70 144 L58 92 Z" fill={fill("espalda")} />
        {/* Triceps */}
        <path d="M38 89 L53 92 L50 129 L36 127 Z" fill={fill("triceps")} />
        <path d="M142 89 L127 92 L130 129 L144 127 Z" fill={fill("triceps")} />
        {/* Forearms */}
        <path d="M36 130 L27 178 L39 180 L48 134 Z" fill={fill("antebrazos")} />
        <path d="M144 130 L153 178 L141 180 L132 134 Z" fill={fill("antebrazos")} />
        {/* Glutes */}
        <path d="M64 152 L89 152 L89 192 Q66 196 60 175 Z" fill={fill(["gluteos", "piernas"])} />
        <path d="M116 152 L91 152 L91 192 Q114 196 120 175 Z" fill={fill(["gluteos", "piernas"])} />
        {/* Hamstrings */}
        <path d="M62 195 L87 195 L83 245 L61 245 Z" fill={fill("piernas")} />
        <path d="M118 195 L93 195 L97 245 L119 245 Z" fill={fill("piernas")} />
        {/* Calves */}
        <path d="M62 248 L79 248 L75 306 L60 306 Z" fill={fill("pantorrillas")} />
        <path d="M118 248 L101 248 L105 306 L120 306 Z" fill={fill("pantorrillas")} />
      </svg>
    </div>
  );
}

interface VisualMuscleFilterSvgProps {
  selected: MuscleGroup | "all";
  onSelect: (muscle: MuscleGroup | "all") => void;
}

/**
 * Interactive front + back anatomical picker for ExercisePickerModal.
 * Tapping any muscle zone filters the 680 3D exercises immediately.
 */
export function VisualMuscleFilterSvg({
  selected,
  onSelect,
}: VisualMuscleFilterSvgProps) {
  const toggle = (m: MuscleGroup) => {
    onSelect(selected === m ? "all" : m);
  };

  const zoneProps = (m: MuscleGroup) => {
    const isHit = selected === m;
    return {
      onClick: () => toggle(m),
      fill: isHit ? ACTIVE_RED : "#202532",
      stroke: isHit ? "#ffffff" : "#0B0C0E",
      strokeWidth: isHit ? 2 : 1.3,
      className: "cursor-pointer transition-all duration-150 hover:opacity-90",
      style: isHit
        ? { filter: "drop-shadow(0 0 8px rgba(255, 90, 78, 0.7))" }
        : undefined,
    };
  };

  return (
    <div className="rounded-2xl border border-[#24272E] bg-[#0B0C0E]/90 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold text-[#F4F2ED]">
          Toca un músculo para filtrar los 680 ejercicios 3D
        </p>
        {selected !== "all" ? (
          <button
            type="button"
            onClick={() => onSelect("all")}
            className="rounded-full border border-[#ff5a4e]/60 bg-[#ff5a4e]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#ff867d] hover:bg-[#ff5a4e]/25"
          >
            {MUSCLE_GROUP_LABELS[selected]} ×
          </button>
        ) : (
          <span className="text-[10px] text-[#A2A8B4]">Todos activos</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 max-w-xs mx-auto">
        {/* FRONT */}
        <div className="flex flex-col items-center">
          <span className="text-[9px] font-bold uppercase tracking-widest text-[#A2A8B4]">
            Frente
          </span>
          <svg viewBox="0 0 180 320" className="h-44 w-auto">
            <circle cx="90" cy="28" r="16" fill="#171B24" stroke="#2A303E" strokeWidth="1.2" />
            <rect x="81" y="44" width="18" height="14" rx="5" fill="#171B24" />
            {/* Hombros */}
            <path d="M56 60 Q40 64 37 86 L53 90 L61 68 Z" {...zoneProps("hombros")}><title>Hombros</title></path>
            <path d="M124 60 Q140 64 143 86 L127 90 L119 68 Z" {...zoneProps("hombros")}><title>Hombros</title></path>
            {/* Pecho */}
            <path d="M61 64 L88 64 L88 100 Q69 102 58 92 Z" {...zoneProps("pecho")}><title>Pecho</title></path>
            <path d="M119 64 L92 64 L92 100 Q111 102 122 92 Z" {...zoneProps("pecho")}><title>Pecho</title></path>
            {/* Bíceps */}
            <path d="M38 89 L53 92 L50 129 L36 127 Z" {...zoneProps("biceps")}><title>Bíceps</title></path>
            <path d="M142 89 L127 92 L130 129 L144 127 Z" {...zoneProps("biceps")}><title>Bíceps</title></path>
            {/* Antebrazos */}
            <path d="M36 130 L27 178 L39 180 L48 134 Z" {...zoneProps("antebrazos")}><title>Antebrazos</title></path>
            <path d="M144 130 L153 178 L141 180 L132 134 Z" {...zoneProps("antebrazos")}><title>Antebrazos</title></path>
            {/* Core */}
            <path d="M67 104 L113 104 L110 156 L70 156 Z" {...zoneProps("core")}><title>Abdomen / Core</title></path>
            {/* Piernas */}
            <path d="M64 162 L88 164 L84 242 L61 242 Q56 202 64 162 Z" {...zoneProps("piernas")}><title>Piernas</title></path>
            <path d="M116 162 L92 164 L96 242 L119 242 Q124 202 116 162 Z" {...zoneProps("piernas")}><title>Piernas</title></path>
            {/* Pantorrillas */}
            <path d="M62 246 L59 306 L74 306 L79 246 Z" {...zoneProps("pantorrillas")}><title>Pantorrillas</title></path>
            <path d="M118 246 L121 306 L106 306 L101 246 Z" {...zoneProps("pantorrillas")}><title>Pantorrillas</title></path>
          </svg>
        </div>

        {/* BACK */}
        <div className="flex flex-col items-center">
          <span className="text-[9px] font-bold uppercase tracking-widest text-[#A2A8B4]">
            Espalda
          </span>
          <svg viewBox="0 0 180 320" className="h-44 w-auto">
            <circle cx="90" cy="28" r="16" fill="#171B24" stroke="#2A303E" strokeWidth="1.2" />
            <rect x="81" y="44" width="18" height="14" rx="5" fill="#171B24" />
            {/* Hombros */}
            <path d="M56 60 Q40 64 37 86 L53 90 L61 68 Z" {...zoneProps("hombros")}><title>Hombros</title></path>
            <path d="M124 60 Q140 64 143 86 L127 90 L119 68 Z" {...zoneProps("hombros")}><title>Hombros</title></path>
            {/* Espalda */}
            <path d="M63 58 L90 54 L117 58 L122 92 L110 144 L90 150 L70 144 L58 92 Z" {...zoneProps("espalda")}><title>Espalda</title></path>
            {/* Tríceps */}
            <path d="M38 89 L53 92 L50 129 L36 127 Z" {...zoneProps("triceps")}><title>Tríceps</title></path>
            <path d="M142 89 L127 92 L130 129 L144 127 Z" {...zoneProps("triceps")}><title>Tríceps</title></path>
            {/* Antebrazos */}
            <path d="M36 130 L27 178 L39 180 L48 134 Z" {...zoneProps("antebrazos")}><title>Antebrazos</title></path>
            <path d="M144 130 L153 178 L141 180 L132 134 Z" {...zoneProps("antebrazos")}><title>Antebrazos</title></path>
            {/* Glúteos */}
            <path d="M64 152 L89 152 L89 192 Q66 196 60 175 Z" {...zoneProps("gluteos")}><title>Glúteos</title></path>
            <path d="M116 152 L91 152 L91 192 Q114 196 120 175 Z" {...zoneProps("gluteos")}><title>Glúteos</title></path>
            {/* Isquios (Piernas) */}
            <path d="M62 195 L87 195 L83 245 L61 245 Z" {...zoneProps("piernas")}><title>Piernas</title></path>
            <path d="M118 195 L93 195 L97 245 L119 245 Z" {...zoneProps("piernas")}><title>Piernas</title></path>
            {/* Pantorrillas */}
            <path d="M62 248 L79 248 L75 306 L60 306 Z" {...zoneProps("pantorrillas")}><title>Pantorrillas</title></path>
            <path d="M118 248 L101 248 L105 306 L120 306 Z" {...zoneProps("pantorrillas")}><title>Pantorrillas</title></path>
          </svg>
        </div>
      </div>
    </div>
  );
}
