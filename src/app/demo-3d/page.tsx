"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import {
  TalktoFit3DPlayer,
  type TalktoFitMistakeItem,
  type TalktoFitMuscleItem,
} from "@/components/TalktoFit3DPlayer";

interface DemoExercisePair {
  num: number;
  nameEs: string;
  muscleGroup: string;
  // Current HYPRO ULTRA photos (real URLs from our Supabase catalog)
  imageStartUrl: string;
  imageEndUrl: string;
  // TalktoFit 3D clip metadata
  clipId: string;
  muscles: TalktoFitMuscleItem[];
  mistakes: TalktoFitMistakeItem[];
}

const TEN_COMMON_EXERCISES: DemoExercisePair[] = [
  {
    num: 1,
    nameEs: "Press de banca plano con barra",
    muscleGroup: "Pecho",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Bench_Press_-_Medium_Grip/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Bench_Press_-_Medium_Grip/1.jpg",
    clipId: "barbell-bench-press",
    muscles: [
      { name: "Chest", labelEs: "Pecho", share: 1.0 },
      { name: "Front Delts", labelEs: "Hombro ant.", share: 0.6 },
      { name: "Triceps", labelEs: "Tríceps", share: 0.6 },
    ],
    mistakes: [
      { id: "flare", region: "elbows", labelEs: "Codos muy abiertos" },
      { id: "half", region: "chest", labelEs: "Baja solo a la mitad" },
      { id: "hips", region: "hips", labelEs: "Levanta cadera del banco" },
    ],
  },
  {
    num: 2,
    nameEs: "Press inclinado con mancuernas",
    muscleGroup: "Pecho",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Incline_Dumbbell_Press/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Incline_Dumbbell_Press/1.jpg",
    clipId: "dumbbell-incline-bench-press",
    muscles: [
      { name: "Chest", labelEs: "Pecho sup.", share: 1.0 },
      { name: "Front Delts", labelEs: "Hombro ant.", share: 0.7 },
      { name: "Triceps", labelEs: "Tríceps", share: 0.55 },
    ],
    mistakes: [
      { id: "flare", region: "elbows", labelEs: "Codos abiertos" },
      { id: "half", region: "chest", labelEs: "Rango incompleto" },
    ],
  },
  {
    num: 3,
    nameEs: "Sentadilla libre con barra",
    muscleGroup: "Piernas",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Squat/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Squat/1.jpg",
    clipId: "barbell-squat",
    muscles: [
      { name: "Quads", labelEs: "Cuádriceps", share: 1.0 },
      { name: "Glutes", labelEs: "Glúteos", share: 0.9 },
      { name: "Adductors", labelEs: "Aductores", share: 0.5 },
      { name: "Lower Back", labelEs: "Lumbar", share: 0.4 },
    ],
    mistakes: [
      { id: "knees", region: "knees", labelEs: "Rodillas hacia adentro" },
      { id: "lean", region: "torso", labelEs: "Pecho cae hacia adelante" },
      { id: "half", region: "hips", labelEs: "Sentadilla muy corta" },
    ],
  },
  {
    num: 4,
    nameEs: "Prensa de piernas 45° en máquina",
    muscleGroup: "Piernas",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Leg_Press/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Leg_Press/1.jpg",
    clipId: "machine-leg-press",
    muscles: [
      { name: "Quads", labelEs: "Cuádriceps", share: 1.0 },
      { name: "Glutes", labelEs: "Glúteos", share: 0.8 },
      { name: "Hamstrings", labelEs: "Isquios", share: 0.35 },
    ],
    mistakes: [
      { id: "knees", region: "knees", labelEs: "Rodillas colapsan" },
      { id: "half", region: "knees", labelEs: "Baja solo a la mitad" },
    ],
  },
  {
    num: 5,
    nameEs: "Peso muerto convencional con barra",
    muscleGroup: "Piernas / Espalda",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Deadlift/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Deadlift/1.jpg",
    clipId: "barbell-deadlift",
    muscles: [
      { name: "Glutes", labelEs: "Glúteos", share: 1.0 },
      { name: "Hamstrings", labelEs: "Isquios", share: 0.9 },
      { name: "Lower Back", labelEs: "Lumbar", share: 0.75 },
      { name: "Quads", labelEs: "Cuádriceps", share: 0.6 },
    ],
    mistakes: [
      { id: "back", region: "back", labelEs: "Espalda redondeada" },
      { id: "squat", region: "hips", labelEs: "Cadera demasiado baja" },
      { id: "over", region: "back", labelEs: "Hiperextensión arriba" },
    ],
  },
  {
    num: 6,
    nameEs: "Jalón al pecho en polea",
    muscleGroup: "Espalda",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Wide-Grip_Lat_Pulldown/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Wide-Grip_Lat_Pulldown/1.jpg",
    clipId: "lat-pulldown",
    muscles: [
      { name: "Lats", labelEs: "Dorsal", share: 1.0 },
      { name: "Upper Back", labelEs: "Espalda alta", share: 0.7 },
      { name: "Biceps", labelEs: "Bíceps", share: 0.6 },
    ],
    mistakes: [
      { id: "swing", region: "back", labelEs: "Balanceo hacia atrás" },
      { id: "half", region: "elbows", labelEs: "Barra queda muy alta" },
      { id: "shrug", region: "shoulders", labelEs: "Hombros encogidos" },
    ],
  },
  {
    num: 7,
    nameEs: "Remo sentado en polea baja",
    muscleGroup: "Espalda",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Seated_Cable_Rows/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Seated_Cable_Rows/1.jpg",
    clipId: "machine-seated-cable-row",
    muscles: [
      { name: "Upper Back", labelEs: "Espalda alta", share: 1.0 },
      { name: "Lats", labelEs: "Dorsal", share: 0.9 },
      { name: "Biceps", labelEs: "Bíceps", share: 0.6 },
    ],
    mistakes: [
      { id: "swing", region: "back", labelEs: "Balanceo de tronco" },
      { id: "slouch", region: "back", labelEs: "Espalda encorvada" },
      { id: "shrug", region: "shoulders", labelEs: "Hombros arriba" },
    ],
  },
  {
    num: 8,
    nameEs: "Press militar de pie con barra",
    muscleGroup: "Hombro",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Standing_Military_Press/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Standing_Military_Press/1.jpg",
    clipId: "barbell-overhead-press",
    muscles: [
      { name: "Front Delts", labelEs: "Hombro ant.", share: 1.0 },
      { name: "Side Delts", labelEs: "Hombro lat.", share: 0.7 },
      { name: "Triceps", labelEs: "Tríceps", share: 0.7 },
    ],
    mistakes: [
      { id: "arch", region: "back", labelEs: "Lumbar arqueada" },
      { id: "half", region: "elbows", labelEs: "No extiende completo" },
      { id: "front", region: "arms", labelEs: "Barra se va al frente" },
    ],
  },
  {
    num: 9,
    nameEs: "Curl de bíceps con barra recta",
    muscleGroup: "Bíceps",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Curl/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Curl/1.jpg",
    clipId: "barbell-curl",
    muscles: [
      { name: "Biceps", labelEs: "Bíceps", share: 1.0 },
      { name: "Forearms", labelEs: "Antebrazos", share: 0.5 },
    ],
    mistakes: [
      { id: "swing", region: "back", labelEs: "Impulso con la espalda" },
      { id: "drift", region: "elbows", labelEs: "Codos hacia adelante" },
      { id: "wrists", region: "wrists", labelEs: "Muñecas dobladas" },
    ],
  },
  {
    num: 10,
    nameEs: "Extensión de tríceps en polea con cuerda",
    muscleGroup: "Tríceps",
    imageStartUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Triceps_Pushdown_-_Rope_Attachment/0.jpg",
    imageEndUrl:
      "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Triceps_Pushdown_-_Rope_Attachment/1.jpg",
    clipId: "cable-rope-pushdown",
    muscles: [
      { name: "Triceps", labelEs: "Tríceps", share: 1.0 },
      { name: "Forearms", labelEs: "Antebrazos", share: 0.25 },
    ],
    mistakes: [
      { id: "drift", region: "elbows", labelEs: "Codos se adelantan" },
      { id: "lean", region: "torso", labelEs: "Se recuesta sobre el peso" },
      { id: "half", region: "elbows", labelEs: "No extiende del todo" },
    ],
  },
];

export default function Demo3DComparePage() {
  const [idx, setIdx] = useState(0);
  const [accentColor, setAccentColor] = useState<"#ff5a4e" | "#e6c76b">(
    "#ff5a4e"
  );

  const current = TEN_COMMON_EXERCISES[idx];

  return (
    <div className="min-h-[100dvh] bg-transparent text-[#F4F2ED] pb-safe-page">
      {/* Header */}
      <header className="sticky top-0 z-30 pt-safe border-b border-[#24272E] bg-[#0B0C0E]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/alumno"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2E323B] bg-[#131519] text-[#A2A8B4] hover:border-[#E6C76B] hover:text-[#F4F2ED] transition"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold tracking-wider uppercase leading-none text-[#F4F2ED]">
                HYPRO <span className="text-[#E6C76B]">ULTRA</span> · Demo 3D
              </div>
              <p className="truncate text-[11px] text-[#A2A8B4]">
                Comparativa en vivo · 10 ejercicios comunes (Actual vs 3D)
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-full border border-[#24272E] bg-[#131519] p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setAccentColor("#ff5a4e")}
              className={`rounded-full px-2.5 py-1 font-bold transition ${
                accentColor === "#ff5a4e"
                  ? "bg-rose-500 text-white"
                  : "text-[#A2A8B4] hover:text-white"
              }`}
            >
              Músculo Rojo
            </button>
            <button
              type="button"
              onClick={() => setAccentColor("#e6c76b")}
              className={`rounded-full px-2.5 py-1 font-bold transition ${
                accentColor === "#e6c76b"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-white"
              }`}
            >
              Músculo Oro
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3.5 sm:px-4 pt-4 space-y-4">
        {/* 10 Exercise Selector Pills */}
        <section className="luxury-card rounded-3xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#E6C76B]">
              Elige un ejercicio ({idx + 1} de 10)
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setIdx(
                    (prev) =>
                      (prev - 1 + TEN_COMMON_EXERCISES.length) %
                      TEN_COMMON_EXERCISES.length
                  )
                }
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[#2E323B] bg-[#0B0C0E] text-[#D1D4DC] hover:border-[#E6C76B]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setIdx((prev) => (prev + 1) % TEN_COMMON_EXERCISES.length)
                }
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[#2E323B] bg-[#0B0C0E] text-[#D1D4DC] hover:border-[#E6C76B]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {TEN_COMMON_EXERCISES.map((ex, i) => {
              const active = i === idx;
              return (
                <button
                  key={ex.clipId}
                  type="button"
                  onClick={() => setIdx(i)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                      : "border-[#24272E] bg-[#0B0C0E] text-[#A2A8B4] hover:border-[#3A352E] hover:text-[#F4F2ED]"
                  }`}
                >
                  {ex.num}. {ex.nameEs}
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Exercise Title */}
        <div className="px-1 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#E6C76B]">
              Ejercicio #{current.num} · {current.muscleGroup}
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-[#F4F2ED] leading-tight">
              {current.nameEs}
            </h1>
          </div>
        </div>

        {/* Side-by-side Live Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* LEFT: Current HYPRO ULTRA Photos */}
          <article className="luxury-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-flex rounded-full border border-[#2E323B] bg-[#0B0C0E] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#A2A8B4]">
                  Nuestra versión actual
                </span>
                <h2 className="mt-1 text-sm font-bold text-[#F4F2ED]">
                  2 Fotos (Inicio ↔ Contracción)
                </h2>
              </div>
              <span className="text-[11px] text-[#737A8A]">Estático / Crossfade</span>
            </div>

            <ExerciseMediaPreview
              key={current.clipId}
              name={current.nameEs}
              imageStartUrl={current.imageStartUrl}
              imageEndUrl={current.imageEndUrl}
            />
          </article>

          {/* RIGHT: TalktoFit 3D Interactive Player */}
          <article className="luxury-card rounded-3xl border-[#E6C76B]/45 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E6C76B]/50 bg-[#E6C76B]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#E6C76B]">
                  <Sparkles className="h-3 w-3" />
                  Nueva opción · TalktoFit 3D
                </span>
                <h2 className="mt-1 text-sm font-bold text-[#F4F2ED]">
                  3D Interactivo + Hombre/Mujer + Errores
                </h2>
              </div>
              <span className="text-[11px] text-emerald-300 font-semibold">
                MIT · $0
              </span>
            </div>

            <TalktoFit3DPlayer
              clipId={current.clipId}
              muscles={current.muscles}
              mistakes={current.mistakes}
              accentHex={accentColor}
            />
          </article>
        </div>
      </main>
    </div>
  );
}
