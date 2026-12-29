"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import {
  computeWeeklySummary,
  type WeeklySummaryData,
} from "@/lib/weeklySummary";
import type {
  ExerciseCatalogItem,
  WeeklyRingStyle,
  WorkoutLog,
} from "@/types/database";

const STYLE_ORDER: { id: WeeklyRingStyle; label: string; optionRef: string }[] =
  [
    { id: "rings", label: "Anillos", optionRef: "1/4" },
    { id: "chrono", label: "Cronógrafo", optionRef: "2/4" },
    { id: "capsules", label: "Cápsulas", optionRef: "3/4" },
    { id: "orbit", label: "Órbita", optionRef: "4/4" },
  ];

interface WeeklyProgressCirclesProps {
  logs: WorkoutLog[];
  catalog: ExerciseCatalogItem[];
  goalGym: number;
  goalCardio: number;
  goalAbs: number;
  ringStyle: WeeklyRingStyle;
  allowedStyles?: WeeklyRingStyle[];
  compactMicroRings?: boolean;
  readOnly?: boolean;
  onSavePreferences?: (patch: {
    weekly_goal_gym?: number;
    weekly_goal_cardio?: number;
    weekly_goal_abs?: number;
    weekly_ring_style?: WeeklyRingStyle;
  }) => Promise<void> | void;
}

// SVG polar geometry helpers
function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const safeEnd = Math.min(startAngle + 359.6, endAngle);
  const start = polarToCartesian(cx, cy, r, safeEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = safeEnd - startAngle <= 180 ? "0" : "1";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function SegmentedSvgRing({
  cx,
  cy,
  r,
  strokeWidth,
  segments,
  gapDeg = 9,
  showOuterLabels = false,
  labelOffset = 11,
}: {
  cx: number;
  cy: number;
  r: number;
  strokeWidth: number;
  segments: {
    label: string;
    active: boolean;
    color: string;
    highlight?: boolean;
  }[];
  gapDeg?: number;
  showOuterLabels?: boolean;
  labelOffset?: number;
}) {
  const slice = 360 / segments.length;
  return (
    <>
      {segments.map((seg, idx) => {
        const start = idx * slice + gapDeg / 2;
        const end = (idx + 1) * slice - gapDeg / 2;
        const d = describeArc(cx, cy, r, start, end);
        const mid = (start + end) / 2;
        const pos = polarToCartesian(cx, cy, r + labelOffset, mid);
        return (
          <g key={`${seg.label}-${idx}`}>
            <path
              d={d}
              fill="none"
              stroke="#182238"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
            {seg.active && (
              <path
                d={d}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                style={{
                  filter: `drop-shadow(0 0 5px ${seg.color}88)`,
                }}
              />
            )}
            {showOuterLabels && (
              <text
                x={pos.x}
                y={pos.y + 3.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight={seg.active || seg.highlight ? "800" : "600"}
                fill={
                  seg.active
                    ? "#f4f7fc"
                    : seg.highlight
                      ? "#ffd100"
                      : "#64748b"
                }
              >
                {seg.label}
              </text>
            )}
          </g>
        );
      })}
    </>
  );
}

function BezelTicks({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <>
      {Array.from({ length: 24 }, (_, i) => {
        const a = i * 15;
        const p1 = polarToCartesian(cx, cy, r, a);
        const p2 = polarToCartesian(cx, cy, r + (i % 6 === 0 ? 5 : 2.5), a);
        return (
          <line
            key={i}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={i % 6 === 0 ? "#425275" : "#1c253b"}
            strokeWidth="1.2"
          />
        );
      })}
    </>
  );
}

export function WeeklyProgressCircles({
  logs,
  catalog,
  goalGym,
  goalCardio,
  goalAbs,
  ringStyle,
  allowedStyles,
  compactMicroRings = false,
  readOnly = false,
  onSavePreferences,
}: WeeklyProgressCirclesProps) {
  const availableStyles = useMemo(() => {
    if (!allowedStyles || allowedStyles.length === 0) return STYLE_ORDER;
    const filtered = STYLE_ORDER.filter((s) => allowedStyles.includes(s.id));
    return filtered.length > 0 ? filtered : STYLE_ORDER;
  }, [allowedStyles]);

  const [nowDate, setNowDate] = useState<Date | null>(null);
  const [localStyle, setLocalStyle] = useState<WeeklyRingStyle>(() =>
    availableStyles.some((s) => s.id === ringStyle)
      ? ringStyle
      : availableStyles[0].id
  );
  const [editingGoals, setEditingGoals] = useState(false);
  const [showCompactMuscles, setShowCompactMuscles] = useState(false);
  const [draftGym, setDraftGym] = useState(goalGym);
  const [draftCardio, setDraftCardio] = useState(goalCardio);
  const [draftAbs, setDraftAbs] = useState(goalAbs);
  const [savingGoals, setSavingGoals] = useState(false);

  useEffect(() => {
    setNowDate(new Date());
  }, []);

  useEffect(() => {
    setLocalStyle(
      availableStyles.some((s) => s.id === ringStyle)
        ? ringStyle
        : availableStyles[0].id
    );
  }, [ringStyle, availableStyles]);

  useEffect(() => {
    setDraftGym(goalGym);
    setDraftCardio(goalCardio);
    setDraftAbs(goalAbs);
  }, [goalGym, goalCardio, goalAbs]);

  const summary: WeeklySummaryData | null = useMemo(() => {
    if (!nowDate) return null;
    return computeWeeklySummary(logs, catalog, nowDate);
  }, [logs, catalog, nowDate]);

  const currentStyleIdx = Math.max(
    0,
    availableStyles.findIndex((s) => s.id === localStyle)
  );
  const currentStyleMeta = availableStyles[currentStyleIdx] || availableStyles[0];
  const activeStyle = currentStyleMeta.id;

  function handleCycleStyle(delta: -1 | 1) {
    if (availableStyles.length <= 1) return;
    const nextIdx =
      (currentStyleIdx + delta + availableStyles.length) %
      availableStyles.length;
    const nextStyle = availableStyles[nextIdx].id;
    setLocalStyle(nextStyle);
    if (!readOnly && onSavePreferences) {
      onSavePreferences({ weekly_ring_style: nextStyle });
    }
  }

  async function handleSaveGoals() {
    if (!onSavePreferences) return;
    setSavingGoals(true);
    try {
      await onSavePreferences({
        weekly_goal_gym: Math.min(7, Math.max(1, draftGym)),
        weekly_goal_cardio: Math.min(7, Math.max(0, draftCardio)),
        weekly_goal_abs: Math.min(7, Math.max(0, draftAbs)),
      });
      setEditingGoals(false);
    } finally {
      setSavingGoals(false);
    }
  }

  if (!summary) {
    return (
      <section
        className={`rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 animate-pulse ${
          compactMicroRings ? "h-24" : "h-44 rounded-3xl p-4"
        }`}
      />
    );
  }

  const gymGoalSafe = Math.max(1, goalGym || 5);
  const cardioGoalSafe = Math.max(0, goalCardio ?? 3);
  const absGoalSafe = Math.max(0, goalAbs ?? 2);

  const gymMet = summary.gymDaysCount >= gymGoalSafe;
  const cardioMet =
    cardioGoalSafe > 0 && summary.cardioDaysCount >= cardioGoalSafe;
  const absMet = absGoalSafe > 0 && summary.absDaysCount >= absGoalSafe;

  const hasExtra = summary.extraMuscles.length > 0;
  const primaryExtra = summary.extraMuscles[0] || null;
  const extraCenterShort = primaryExtra
    ? summary.extraMuscles.length === 1
      ? `${primaryExtra.label} ×${primaryExtra.daysCount}`
      : `${primaryExtra.short3} +${summary.extraMuscles.length - 1}`
    : "Extra";

  const gymColor = gymMet ? "#34D399" : "#E6C76B";
  const cardioColor = cardioMet ? "#34D399" : "#38BDF8";
  const absColor = absMet ? "#34D399" : "#A78BFA";

  if (compactMicroRings) {
    const ringCircumference = 2 * Math.PI * 16; // r = 16 -> ~100.53
    const microItems = [
      {
        key: "gym",
        label: "Gym",
        valueText: `${summary.gymDaysCount}/${gymGoalSafe}`,
        pct: Math.min(1, summary.gymDaysCount / gymGoalSafe),
        color: gymColor,
        textColor: gymMet ? "#34D399" : "#F4F2ED",
        onClick: undefined as (() => void) | undefined,
      },
      {
        key: "muscles",
        label: hasExtra ? `Músc · +${summary.totalExtraSessions}×` : "Músc.",
        valueText: `${summary.musclesCompletedCount}/6`,
        pct: Math.min(1, summary.musclesCompletedCount / 6),
        color: hasExtra ? "#E6C76B" : "#34D399",
        textColor: hasExtra ? "#E6C76B" : "#34D399",
        onClick: () => setShowCompactMuscles((v) => !v),
      },
      {
        key: "cardio",
        label: "Cardio",
        valueText:
          cardioGoalSafe > 0
            ? `${summary.cardioDaysCount}/${cardioGoalSafe}`
            : `${summary.cardioDaysCount}d`,
        pct:
          cardioGoalSafe > 0
            ? Math.min(1, summary.cardioDaysCount / cardioGoalSafe)
            : summary.cardioDaysCount > 0
              ? 1
              : 0,
        color: cardioColor,
        textColor: cardioColor,
        onClick: undefined as (() => void) | undefined,
      },
      {
        key: "abs",
        label: "Abs",
        valueText:
          absGoalSafe > 0
            ? `${summary.absDaysCount}/${absGoalSafe}`
            : `${summary.absDaysCount}d`,
        pct:
          absGoalSafe > 0
            ? Math.min(1, summary.absDaysCount / absGoalSafe)
            : summary.absDaysCount > 0
              ? 1
              : 0,
        color: absColor,
        textColor: absColor,
        onClick: undefined as (() => void) | undefined,
      },
    ];

    return (
      <section className="luxury-card rounded-2xl px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Target className="h-3.5 w-3.5 text-[#E6C76B] shrink-0" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A2A8B4] truncate">
              Objetivo · {summary.weekRangeLabel}
            </span>
          </div>
          {!readOnly && onSavePreferences && (
            <button
              type="button"
              onClick={() => setEditingGoals((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                editingGoals
                  ? "border-[#E6C76B] bg-[#E6C76B]/20 text-[#E6C76B]"
                  : "border-[#E6C76B]/35 bg-[#E6C76B]/10 text-[#E6C76B] hover:bg-[#E6C76B]/20"
              }`}
            >
              {editingGoals ? (
                <X className="h-3 w-3" />
              ) : (
                <SlidersHorizontal className="h-2.5 w-2.5" />
              )}
              <span>{editingGoals ? "Cerrar" : "Meta"}</span>
            </button>
          )}
        </div>

        {/* 4 Micro-Rings in 1 Horizontal Row */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          {microItems.map((item) => {
            const dash = Math.max(0, item.pct * ringCircumference);
            const Wrapper = item.onClick ? "button" : "div";
            return (
              <Wrapper
                key={item.key}
                {...(item.onClick
                  ? {
                      type: "button" as const,
                      onClick: item.onClick,
                      title: "Toca para ver músculos trabajados",
                    }
                  : {})}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-0.5 transition ${
                  item.onClick ? "hover:bg-white/5 cursor-pointer" : ""
                }`}
              >
                <svg viewBox="0 0 42 42" className="h-11 w-11">
                  <circle
                    cx="21"
                    cy="21"
                    r="16"
                    fill="none"
                    stroke="#1E222B"
                    strokeWidth="3.8"
                  />
                  {item.pct > 0 && (
                    <circle
                      cx="21"
                      cy="21"
                      r="16"
                      fill="none"
                      stroke={item.color}
                      strokeWidth="3.8"
                      strokeDasharray={`${dash.toFixed(1)} ${ringCircumference.toFixed(1)}`}
                      strokeLinecap="round"
                      transform="rotate(-90 21 21)"
                    />
                  )}
                  <text
                    x="21"
                    y="24.5"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="900"
                    fill={item.textColor}
                  >
                    {item.valueText}
                  </text>
                </svg>
                <span className="text-[9.5px] font-bold text-[#A2A8B4] leading-none">
                  {item.label}
                </span>
              </Wrapper>
            );
          })}
        </div>

        {/* Compact 7-day strip L M M J V S D */}
        <div className="grid grid-cols-7 gap-1 pt-0.5">
          {summary.days.map((d) => (
            <span
              key={d.dateKey}
              className={`rounded-full py-1 text-center text-[9.5px] font-extrabold leading-none transition ${
                d.gymDone
                  ? gymMet
                    ? "bg-emerald-400 text-[#0B0C0E]"
                    : "bg-[#E6C76B] text-[#0B0C0E]"
                  : d.isToday
                    ? "border border-[#E6C76B]/65 bg-[#131519] text-[#E6C76B]"
                    : "bg-[#1A1D24] text-[#6B7280]"
              }`}
            >
              {d.letter}
            </span>
          ))}
        </div>

        {/* Optional expandable muscle tags when tapping the Muscles micro-ring */}
        {showCompactMuscles && (
          <div className="flex flex-wrap items-center gap-1 border-t border-[#24272E] pt-2">
            {summary.muscles.map((m) => (
              <span
                key={m.key}
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  m.isRepeated
                    ? "border border-[#E6C76B]/50 bg-[#E6C76B]/15 text-[#E6C76B]"
                    : m.done
                      ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "bg-zinc-900 text-zinc-500"
                }`}
              >
                {m.label}
                {m.isRepeated ? ` ×${m.daysCount}` : ""}
              </span>
            ))}
          </div>
        )}

        {/* Inline Editable Weekly Goal Panel */}
        {editingGoals && !readOnly && (
          <div className="rounded-2xl border border-[#E6C76B]/35 bg-zinc-950/95 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-[#E6C76B]">
                Meta semanal (L M M J V S D)
              </p>
              <button
                type="button"
                disabled={savingGoals}
                onClick={handleSaveGoals}
                className="inline-flex items-center gap-1 rounded-lg bg-[#E6C76B] px-2.5 py-1 text-[11px] font-bold text-[#0B0C0E] hover:bg-[#F0D98E] disabled:opacity-60"
              >
                <Check className="h-3 w-3" />
                <span>{savingGoals ? "Guardando..." : "Guardar"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              {[
                {
                  label: "Entrenar (días)",
                  value: draftGym,
                  min: 1,
                  max: 7,
                  accent: "text-emerald-300",
                  set: setDraftGym,
                },
                {
                  label: "Cardio (días)",
                  value: draftCardio,
                  min: 0,
                  max: 7,
                  accent: "text-sky-300",
                  set: setDraftCardio,
                },
                {
                  label: "Abdominales (días)",
                  value: draftAbs,
                  min: 0,
                  max: 7,
                  accent: "text-violet-300",
                  set: setDraftAbs,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5"
                >
                  <span className={`text-[11px] font-semibold ${item.accent}`}>
                    {item.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        item.set(Math.max(item.min, item.value - 1))
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-xs font-bold text-white hover:border-[#E6C76B]"
                    >
                      −
                    </button>
                    <span className="w-5 text-center text-xs font-black tabular-nums text-white">
                      {item.value}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        item.set(Math.min(item.max, item.value + 1))
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-xs font-bold text-white hover:border-[#E6C76B]"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="hypro-glass rounded-3xl p-3.5 sm:p-4 space-y-3">
      {/* Top Bar: Objetivo + Style Switcher (Left / Right) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Target className="h-4 w-4 text-amber-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-black tracking-tight text-white">
              Objetivo semanal
            </h2>
            <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
              {summary.weekRangeLabel}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            Meta (L–D):{" "}
            <strong className="text-zinc-200">{gymGoalSafe}d gym</strong>
            {cardioGoalSafe > 0 && (
              <>
                {" "}
                · <strong className="text-sky-300">{cardioGoalSafe}d cardio</strong>
              </>
            )}
            {absGoalSafe > 0 && (
              <>
                {" "}
                ·{" "}
                <strong className="text-violet-300">{absGoalSafe}d abs</strong>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!readOnly && onSavePreferences && (
            <button
              type="button"
              onClick={() => setEditingGoals((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                editingGoals
                  ? "border-amber-400 bg-amber-400/15 text-amber-300"
                  : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white"
              }`}
            >
              {editingGoals ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>{editingGoals ? "Cerrar" : "Objetivo"}</span>
            </button>
          )}

          {/* Left / Right Style Carousel Buttons (only when multiple styles allowed) */}
          {availableStyles.length > 1 && (
            <div className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-950 p-0.5">
              <button
                type="button"
                onClick={() => handleCycleStyle(-1)}
                aria-label="Estilo anterior"
                title="Cambiar estilo de gráfica (anterior)"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white transition"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 text-[11px] font-bold text-zinc-200 select-none min-w-[74px] text-center">
                {currentStyleMeta.label}
              </span>
              <button
                type="button"
                onClick={() => handleCycleStyle(1)}
                aria-label="Siguiente estilo"
                title="Cambiar estilo de gráfica (siguiente)"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white transition"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline Editable Weekly Goal Panel */}
      {editingGoals && !readOnly && (
        <div className="rounded-2xl border border-amber-400/35 bg-zinc-950/90 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-amber-300">
              Define tu objetivo para los 7 días (L M M J V S D)
            </p>
            <button
              type="button"
              disabled={savingGoals}
              onClick={handleSaveGoals}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{savingGoals ? "Guardando..." : "Guardar"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              {
                label: "Entrenar (días)",
                value: draftGym,
                min: 1,
                max: 7,
                accent: "text-emerald-300",
                set: setDraftGym,
              },
              {
                label: "Cardio (días)",
                value: draftCardio,
                min: 0,
                max: 7,
                accent: "text-sky-300",
                set: setDraftCardio,
              },
              {
                label: "Abdominales (días)",
                value: draftAbs,
                min: 0,
                max: 7,
                accent: "text-violet-300",
                set: setDraftAbs,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-2"
              >
                <span className={`text-xs font-semibold ${item.accent}`}>
                  {item.label}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      item.set(Math.max(item.min, item.value - 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-sm font-bold text-white hover:border-amber-400"
                  >
                    −
                  </button>
                  <span className="w-6 text-center text-sm font-black tabular-nums text-white">
                    {item.value}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      item.set(Math.min(item.max, item.value + 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-sm font-bold text-white hover:border-amber-400"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          STYLE 1: ANILLOS (OPCIÓN 1 — HYPRO RINGS)
          ======================================================== */}
      {activeStyle === "rings" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {/* 1. Entrenar L-D */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 p-2.5 flex flex-col items-center">
            <svg viewBox="0 0 132 132" className="w-full max-w-[118px]">
              <SegmentedSvgRing
                cx={66}
                cy={66}
                r={42}
                strokeWidth={8.5}
                gapDeg={9}
                showOuterLabels
                labelOffset={12.5}
                segments={summary.days.map((d) => ({
                  label: d.letter,
                  active: d.gymDone,
                  color: gymColor,
                  highlight: d.isToday,
                }))}
              />
              <text
                x="66"
                y="63"
                textAnchor="middle"
                fontSize="20"
                fontWeight="900"
                fill="#ffffff"
              >
                {summary.gymDaysCount}/{gymGoalSafe}
              </text>
              <text
                x="66"
                y="78"
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill={gymColor}
              >
                {gymMet ? "OBJETIVO" : "ENTRENAR"}
              </text>
            </svg>
            <p className="mt-0.5 text-[11px] font-bold text-white">
              Entrenar
            </p>
            <p className="text-[10px] text-zinc-400">
              {gymMet
                ? "Meta cumplida"
                : `Faltan ${Math.max(0, gymGoalSafe - summary.gymDaysCount)} día(s)`}
            </p>
          </div>

          {/* 2. Músculos (6) + Extra en el centro */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 p-2.5 flex flex-col items-center">
            <svg viewBox="0 0 132 132" className="w-full max-w-[118px]">
              <SegmentedSvgRing
                cx={66}
                cy={66}
                r={42}
                strokeWidth={8.5}
                gapDeg={10}
                showOuterLabels
                labelOffset={13}
                segments={summary.muscles.map((m) => ({
                  label: m.short2,
                  active: m.done,
                  color: m.isRepeated ? "#FFD100" : "#007BFF",
                }))}
              />
              {hasExtra ? (
                <>
                  <circle
                    cx="66"
                    cy="66"
                    r="28"
                    fill="#2b2300"
                    stroke="#FFD100"
                    strokeWidth="1.6"
                  />
                  <text
                    x="66"
                    y="61"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="900"
                    fill="#FFD100"
                  >
                    ★ EXTRA
                  </text>
                  <text
                    x="66"
                    y="75"
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    {extraCenterShort}
                  </text>
                </>
              ) : (
                <>
                  <circle
                    cx="66"
                    cy="66"
                    r="27"
                    fill="#0e1320"
                    stroke="#1c253b"
                    strokeWidth="1.2"
                  />
                  <text
                    x="66"
                    y="62"
                    textAnchor="middle"
                    fontSize="16"
                    fontWeight="900"
                    fill="#ffffff"
                  >
                    {summary.musclesCompletedCount}/6
                  </text>
                  <text
                    x="66"
                    y="76"
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fill="#7686a6"
                  >
                    EXTRA
                  </text>
                </>
              )}
            </svg>
            <p className="mt-0.5 text-[11px] font-bold text-white">Músculos</p>
            <p className="text-[10px] text-zinc-400">
              {hasExtra
                ? `${summary.musclesCompletedCount}/6 · Extra activo`
                : `${summary.musclesCompletedCount}/6 grupos`}
            </p>
          </div>

          {/* 3. Cardio */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 p-2.5 flex flex-col items-center">
            <svg viewBox="0 0 132 132" className="w-full max-w-[118px]">
              <SegmentedSvgRing
                cx={66}
                cy={66}
                r={42}
                strokeWidth={8.5}
                gapDeg={9}
                showOuterLabels
                labelOffset={12.5}
                segments={summary.days.map((d) => ({
                  label: d.letter,
                  active: d.cardioDone,
                  color: cardioColor,
                  highlight: d.isToday,
                }))}
              />
              <text
                x="66"
                y="63"
                textAnchor="middle"
                fontSize="20"
                fontWeight="900"
                fill="#ffffff"
              >
                {cardioGoalSafe > 0
                  ? `${summary.cardioDaysCount}/${cardioGoalSafe}`
                  : `${summary.cardioDaysCount}d`}
              </text>
              <text
                x="66"
                y="78"
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill={cardioColor}
              >
                {cardioMet ? "META" : "CARDIO"}
              </text>
            </svg>
            <p className="mt-0.5 text-[11px] font-bold text-white">Cardio</p>
            <p className="text-[10px] text-zinc-400">
              {cardioGoalSafe === 0
                ? "Opcional"
                : cardioMet
                  ? "Objetivo cumplido"
                  : `Meta: ${cardioGoalSafe} día(s)`}
            </p>
          </div>

          {/* 4. Abdominales */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 p-2.5 flex flex-col items-center">
            <svg viewBox="0 0 132 132" className="w-full max-w-[118px]">
              <SegmentedSvgRing
                cx={66}
                cy={66}
                r={42}
                strokeWidth={8.5}
                gapDeg={9}
                showOuterLabels
                labelOffset={12.5}
                segments={summary.days.map((d) => ({
                  label: d.letter,
                  active: d.absDone,
                  color: absColor,
                  highlight: d.isToday,
                }))}
              />
              <text
                x="66"
                y="63"
                textAnchor="middle"
                fontSize="20"
                fontWeight="900"
                fill="#ffffff"
              >
                {absGoalSafe > 0
                  ? `${summary.absDaysCount}/${absGoalSafe}`
                  : `${summary.absDaysCount}d`}
              </text>
              <text
                x="66"
                y="78"
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill={absColor}
              >
                {absMet ? "META" : "ABS"}
              </text>
            </svg>
            <p className="mt-0.5 text-[11px] font-bold text-white">
              Abdominales
            </p>
            <p className="text-[10px] text-zinc-400">
              {absGoalSafe === 0
                ? "Opcional"
                : absMet
                  ? "Objetivo cumplido"
                  : `Meta: ${absGoalSafe} día(s)`}
            </p>
          </div>
        </div>
      )}

      {/* ========================================================
          STYLE 2: CRONÓGRAFO (OPCIÓN 4 — BEZEL DE LUJO)
          ======================================================== */}
      {activeStyle === "chrono" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              title: "Entrenar",
              count: summary.gymDaysCount,
              goal: gymGoalSafe,
              color: gymColor,
              pct: Math.min(1, summary.gymDaysCount / gymGoalSafe),
              sub: `${summary.gymDaysCount}/${gymGoalSafe} días`,
            },
            {
              title: "Músculos",
              count: summary.musclesCompletedCount,
              goal: 6,
              color: "#FFD100",
              pct: Math.min(1, summary.musclesCompletedCount / 6),
              sub: hasExtra ? `Extra: ${extraCenterShort}` : `${summary.musclesCompletedCount}/6 grupos`,
              isMuscles: true,
            },
            {
              title: "Cardio",
              count: summary.cardioDaysCount,
              goal: cardioGoalSafe || 5,
              color: cardioColor,
              pct:
                cardioGoalSafe > 0
                  ? Math.min(1, summary.cardioDaysCount / cardioGoalSafe)
                  : Math.min(1, summary.cardioDaysCount / 5),
              sub:
                cardioGoalSafe > 0
                  ? `${summary.cardioDaysCount}/${cardioGoalSafe} días`
                  : `${summary.cardioDaysCount} días`,
            },
            {
              title: "Abdominales",
              count: summary.absDaysCount,
              goal: absGoalSafe || 3,
              color: absColor,
              pct:
                absGoalSafe > 0
                  ? Math.min(1, summary.absDaysCount / absGoalSafe)
                  : Math.min(1, summary.absDaysCount / 3),
              sub:
                absGoalSafe > 0
                  ? `${summary.absDaysCount}/${absGoalSafe} días`
                  : `${summary.absDaysCount} días`,
            },
          ].map((dial) => {
            const arc =
              dial.pct > 0
                ? describeArc(64, 64, 41, 0, Math.min(359.5, dial.pct * 360))
                : "";
            return (
              <div
                key={dial.title}
                className={`rounded-2xl border bg-zinc-950 p-2.5 flex flex-col items-center ${
                  dial.isMuscles && hasExtra
                    ? "border-amber-400/40"
                    : "border-zinc-800/90"
                }`}
              >
                <svg viewBox="0 0 128 128" className="w-full max-w-[116px]">
                  <BezelTicks cx={64} cy={64} r={51} />
                  <circle
                    cx="64"
                    cy="64"
                    r="41"
                    fill="none"
                    stroke="#141c2f"
                    strokeWidth="7.5"
                  />
                  {arc && (
                    <path
                      d={arc}
                      fill="none"
                      stroke={dial.color}
                      strokeWidth="7.5"
                      strokeLinecap="round"
                      style={{
                        filter: `drop-shadow(0 0 5px ${dial.color}88)`,
                      }}
                    />
                  )}
                  {dial.isMuscles ? (
                    <>
                      <polygon
                        points="64,34 89,49 89,79 64,94 39,79 39,49"
                        fill={hasExtra ? "#2b2300" : "#0e1320"}
                        stroke={hasExtra ? "#FFD100" : "#2a3654"}
                        strokeWidth="1.4"
                      />
                      {hasExtra ? (
                        <>
                          <text
                            x="64"
                            y="60"
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="900"
                            fill="#FFD100"
                          >
                            ★ EXTRA
                          </text>
                          <text
                            x="64"
                            y="74"
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="800"
                            fill="#ffffff"
                          >
                            {extraCenterShort}
                          </text>
                        </>
                      ) : (
                        <>
                          <text
                            x="64"
                            y="61"
                            textAnchor="middle"
                            fontSize="15"
                            fontWeight="900"
                            fill="#ffffff"
                          >
                            {summary.musclesCompletedCount}/6
                          </text>
                          <text
                            x="64"
                            y="75"
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="700"
                            fill="#7686a6"
                          >
                            EXTRA
                          </text>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <text
                        x="64"
                        y="61"
                        textAnchor="middle"
                        fontSize="19"
                        fontWeight="900"
                        fill="#ffffff"
                      >
                        {Math.round(dial.pct * 100)}%
                      </text>
                      <text
                        x="64"
                        y="76"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill={dial.color}
                      >
                        {dial.sub}
                      </text>
                    </>
                  )}
                </svg>
                <span className="mt-0.5 text-[11px] font-bold text-white">
                  {dial.title}
                </span>
                <span className="text-[10px] text-zinc-400 truncate max-w-full">
                  {dial.sub}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================
          STYLE 3: CÁPSULAS MODULARES (OPCIÓN 5 — ULTRA MÓVIL)
          ======================================================== */}
      {activeStyle === "capsules" && (
        <div className="space-y-2">
          {/* Row 1: Entrenar */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 px-3 py-2.5 flex items-center gap-3">
            <svg viewBox="0 0 72 72" className="w-13 h-13 shrink-0">
              <SegmentedSvgRing
                cx={36}
                cy={36}
                r={27}
                strokeWidth={6}
                gapDeg={10}
                segments={summary.days.map((d) => ({
                  label: d.letter,
                  active: d.gymDone,
                  color: gymColor,
                }))}
              />
              <text
                x="36"
                y="40"
                textAnchor="middle"
                fontSize="13"
                fontWeight="900"
                fill="#ffffff"
              >
                {summary.gymDaysCount}/{gymGoalSafe}
              </text>
            </svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">Entrenar</span>
                <span
                  className={`text-[11px] font-bold ${gymMet ? "text-amber-300" : "text-emerald-300"}`}
                >
                  {gymMet
                    ? "Objetivo cumplido"
                    : `${summary.gymDaysCount} de ${gymGoalSafe} días`}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-7 gap-1">
                {summary.days.map((d) => (
                  <span
                    key={d.dateKey}
                    className={`rounded-full py-1 text-center text-[10px] font-bold transition ${
                      d.gymDone
                        ? gymMet
                          ? "bg-emerald-400 text-[#0B0C0E]"
                          : "bg-[#E6C76B] text-[#0B0C0E]"
                        : d.isToday
                          ? "border border-[#E6C76B]/60 bg-[#131519] text-[#E6C76B]"
                          : "bg-[#1C1F26] text-[#737A8A]"
                    }`}
                  >
                    {d.letter}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: Músculos (6) + Extra */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 px-3 py-2.5 flex items-center gap-3">
            <svg viewBox="0 0 72 72" className="w-13 h-13 shrink-0">
              <SegmentedSvgRing
                cx={36}
                cy={36}
                r={27}
                strokeWidth={6}
                gapDeg={11}
                segments={summary.muscles.map((m) => ({
                  label: m.short2,
                  active: m.done,
                  color: m.isRepeated ? "#FFD100" : "#007BFF",
                }))}
              />
              {hasExtra ? (
                <>
                  <circle
                    cx="36"
                    cy="36"
                    r="17"
                    fill="#2b2300"
                    stroke="#FFD100"
                    strokeWidth="1.3"
                  />
                  <text
                    x="36"
                    y="40"
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="900"
                    fill="#FFD100"
                  >
                    +{summary.totalExtraSessions}×
                  </text>
                </>
              ) : (
                <text
                  x="36"
                  y="40"
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="900"
                  fill="#FFD100"
                >
                  {summary.musclesCompletedCount}/6
                </text>
              )}
            </svg>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-white">Músculos</span>
                {hasExtra ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    <Sparkles className="h-2.5 w-2.5" />
                    Extra:{" "}
                    {summary.extraMuscles
                      .map((m) => `${m.label} ×${m.daysCount}`)
                      .join(", ")}
                  </span>
                ) : (
                  <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                    Extra: pendiente
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {summary.muscles.map((m) => (
                  <span
                    key={m.key}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      m.isRepeated
                        ? "border border-amber-400/50 bg-amber-400/15 text-amber-300"
                        : m.done
                          ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                          : "bg-zinc-900 text-zinc-500"
                    }`}
                  >
                    {m.label}
                    {m.isRepeated ? ` ×${m.daysCount}` : ""}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Row 3: Cardio */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 px-3 py-2.5 flex items-center gap-3">
            <svg viewBox="0 0 72 72" className="w-13 h-13 shrink-0">
              <SegmentedSvgRing
                cx={36}
                cy={36}
                r={27}
                strokeWidth={6}
                gapDeg={10}
                segments={summary.days.map((d) => ({
                  label: d.letter,
                  active: d.cardioDone,
                  color: cardioColor,
                }))}
              />
              <text
                x="36"
                y="40"
                textAnchor="middle"
                fontSize="13"
                fontWeight="900"
                fill={cardioColor}
              >
                {cardioGoalSafe > 0
                  ? `${summary.cardioDaysCount}/${cardioGoalSafe}`
                  : `${summary.cardioDaysCount}d`}
              </text>
            </svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">Cardio</span>
                <span className="text-[11px] font-bold text-sky-300">
                  {cardioGoalSafe > 0
                    ? `${summary.cardioDaysCount} de ${cardioGoalSafe} días`
                    : `${summary.cardioDaysCount} días`}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-7 gap-1">
                {summary.days.map((d) => (
                  <span
                    key={d.dateKey}
                    className={`rounded-md py-1 text-center text-[10px] font-bold ${
                      d.cardioDone
                        ? "bg-sky-400 text-zinc-950"
                        : d.isToday
                          ? "border border-sky-400/40 bg-zinc-900 text-sky-300"
                          : "bg-zinc-900 text-zinc-500"
                    }`}
                  >
                    {d.letter}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Row 4: Abdominales */}
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/85 px-3 py-2.5 flex items-center gap-3">
            <svg viewBox="0 0 72 72" className="w-13 h-13 shrink-0">
              <SegmentedSvgRing
                cx={36}
                cy={36}
                r={27}
                strokeWidth={6}
                gapDeg={10}
                segments={summary.days.map((d) => ({
                  label: d.letter,
                  active: d.absDone,
                  color: absColor,
                }))}
              />
              <text
                x="36"
                y="40"
                textAnchor="middle"
                fontSize="13"
                fontWeight="900"
                fill={absColor}
              >
                {absGoalSafe > 0
                  ? `${summary.absDaysCount}/${absGoalSafe}`
                  : `${summary.absDaysCount}d`}
              </text>
            </svg>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">Abdominales</span>
                <span className="text-[11px] font-bold text-violet-300">
                  {absGoalSafe > 0
                    ? `${summary.absDaysCount} de ${absGoalSafe} días`
                    : `${summary.absDaysCount} días`}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-7 gap-1">
                {summary.days.map((d) => (
                  <span
                    key={d.dateKey}
                    className={`rounded-md py-1 text-center text-[10px] font-bold ${
                      d.absDone
                        ? "bg-violet-400 text-zinc-950"
                        : d.isToday
                          ? "border border-violet-400/40 bg-zinc-900 text-violet-300"
                          : "bg-zinc-900 text-zinc-500"
                    }`}
                  >
                    {d.letter}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          STYLE 4: ÓRBITA CON NODOS (OPCIÓN 6 — FUTURISTA)
          ======================================================== */}
      {activeStyle === "orbit" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              title: "Entrenar",
              accent: gymColor,
              centerTop: `${summary.gymDaysCount}/${gymGoalSafe}`,
              centerBottom: gymMet ? "META" : "GYM",
              pct: Math.min(1, summary.gymDaysCount / gymGoalSafe),
              nodes: summary.days.map((d) => ({
                label: d.letter,
                active: d.gymDone,
                darkText: gymMet,
              })),
            },
            {
              title: "Músculos",
              accent: "#FFD100",
              centerTop: `${summary.musclesCompletedCount}/6`,
              centerBottom: "EXTRA",
              pct: Math.min(1, summary.musclesCompletedCount / 6),
              isMuscles: true,
              nodes: summary.muscles.map((m) => ({
                label: m.short2,
                active: m.done,
                darkText: true,
                repeated: m.isRepeated,
              })),
            },
            {
              title: "Cardio",
              accent: cardioColor,
              centerTop:
                cardioGoalSafe > 0
                  ? `${summary.cardioDaysCount}/${cardioGoalSafe}`
                  : `${summary.cardioDaysCount}d`,
              centerBottom: "CARDIO",
              pct:
                cardioGoalSafe > 0
                  ? Math.min(1, summary.cardioDaysCount / cardioGoalSafe)
                  : Math.min(1, summary.cardioDaysCount / 5),
              nodes: summary.days.map((d) => ({
                label: d.letter,
                active: d.cardioDone,
                darkText: true,
              })),
            },
            {
              title: "Abdominales",
              accent: absColor,
              centerTop:
                absGoalSafe > 0
                  ? `${summary.absDaysCount}/${absGoalSafe}`
                  : `${summary.absDaysCount}d`,
              centerBottom: "ABS",
              pct:
                absGoalSafe > 0
                  ? Math.min(1, summary.absDaysCount / absGoalSafe)
                  : Math.min(1, summary.absDaysCount / 3),
              nodes: summary.days.map((d) => ({
                label: d.letter,
                active: d.absDone,
                darkText: true,
              })),
            },
          ].map((orb) => {
            const cx = 74;
            const cy = 74;
            const r = 49;
            const arc =
              orb.pct > 0
                ? describeArc(cx, cy, r, 0, Math.min(359.5, orb.pct * 360))
                : "";
            const stepDeg = 360 / orb.nodes.length;
            return (
              <div
                key={orb.title}
                className="rounded-2xl border border-zinc-800/90 bg-zinc-950/90 p-2 flex flex-col items-center"
              >
                <svg viewBox="0 0 148 148" className="w-full max-w-[126px]">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke="#182238"
                    strokeWidth="4.5"
                    strokeDasharray="4 4"
                  />
                  {arc && (
                    <path
                      d={arc}
                      fill="none"
                      stroke={orb.accent}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      style={{
                        filter: `drop-shadow(0 0 5px ${orb.accent}88)`,
                      }}
                    />
                  )}
                  {orb.isMuscles && hasExtra ? (
                    <>
                      <circle
                        cx={cx}
                        cy={cy}
                        r="28"
                        fill="#2b2300"
                        stroke="#FFD100"
                        strokeWidth="1.6"
                      />
                      <text
                        x={cx}
                        y={cy - 3}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="900"
                        fill="#FFD100"
                      >
                        ★ EXTRA
                      </text>
                      <text
                        x={cx}
                        y={cy + 11}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="800"
                        fill="#ffffff"
                      >
                        {extraCenterShort}
                      </text>
                    </>
                  ) : (
                    <>
                      <text
                        x={cx}
                        y={cy - 1}
                        textAnchor="middle"
                        fontSize="18"
                        fontWeight="900"
                        fill="#ffffff"
                      >
                        {orb.centerTop}
                      </text>
                      <text
                        x={cx}
                        y={cy + 14}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="800"
                        fill={orb.isMuscles ? "#7686a6" : orb.accent}
                      >
                        {orb.centerBottom}
                      </text>
                    </>
                  )}
                  {orb.nodes.map((node, idx) => {
                    const p = polarToCartesian(cx, cy, r, idx * stepDeg);
                    const nodeFill = node.active ? orb.accent : "#0e1320";
                    return (
                      <g key={`${node.label}-${idx}`}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={orb.nodes.length === 7 ? 10.5 : 11.5}
                          fill={nodeFill}
                          stroke={node.active ? "#ffffff" : "#2a3654"}
                          strokeWidth={node.active ? "1.5" : "1.2"}
                        />
                        <text
                          x={p.x}
                          y={p.y + 3.5}
                          textAnchor="middle"
                          fontSize="8.8"
                          fontWeight="900"
                          fill={
                            node.active
                              ? node.darkText
                                ? "#07090f"
                                : "#ffffff"
                              : "#64748b"
                          }
                        >
                          {node.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <p className="text-[11px] font-bold text-white">{orb.title}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Compact 6-Muscle Legend (shown on circular grid styles 1, 4, 6) */}
      {activeStyle !== "capsules" && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {summary.muscles.map((m) => (
              <span
                key={m.key}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                  m.isRepeated
                    ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                    : m.done
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-500"
                }`}
              >
                {m.label}
                {m.isRepeated ? ` ×${m.daysCount}` : ""}
              </span>
            ))}
          </div>
          {hasExtra ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
              <Sparkles className="h-3 w-3" />
              Extra:{" "}
              {summary.extraMuscles
                .map((m) => `${m.label} ×${m.daysCount}`)
                .join(" · ")}
            </span>
          ) : (
            <span className="text-[10px] text-zinc-500">
              Extra: se activa al repetir músculo en otro día
            </span>
          )}
        </div>
      )}
    </section>
  );
}
