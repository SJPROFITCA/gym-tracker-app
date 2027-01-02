"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  RotateCcw,
  Shield,
  Sparkles,
} from "lucide-react";
import {
  TalktoFit3DPlayer,
  type TalktoFitMistakeItem,
  type TalktoFitMuscleItem,
} from "@/components/TalktoFit3DPlayer";
import type { Sex } from "@/lib/talktofit3d";

export type MobilityBlockId = "cadera" | "hombros" | "antebrazos";

interface MobilityExerciseSpec {
  id: string;
  clipId: string;
  titleEs: string;
  prescription: string;
  cueEs: string;
  muscles: TalktoFitMuscleItem[];
  mistakes: TalktoFitMistakeItem[];
}

interface MobilityBlockSpec {
  id: MobilityBlockId;
  tabLabel: string;
  title: string;
  frequency: string;
  duration: string;
  whenNote: string;
  exercises: MobilityExerciseSpec[];
}

const MOBILITY_STORAGE_KEY = "hypro_andres_mobility_v1";

const MOBILITY_BLOCKS: MobilityBlockSpec[] = [
  {
    id: "cadera",
    tabLabel: "🦵 Cadera",
    title: "Movilidad de Cadera (3D)",
    frequency: "2–3× / semana",
    duration: "5–6 min",
    whenNote:
      "Hazlo antes del día de Piernas + 1 día extra (y el Sábado completo). Abre la cápsula, protege la espalda baja y mejora profundidad en sentadilla/prensa.",
    exercises: [
      {
        id: "mob-9090",
        clipId: "90-90-hip-switches",
        titleEs: "Cambios 90/90 de cadera",
        prescription: "2 × 8–10 por lado",
        cueEs:
          "Torso erguido; rota ambas rodillas lento de un lado al otro abriendo rotación interna y externa sin despegar demasiado el glúteo.",
        muscles: [
          { name: "Glutes", labelEs: "Glúteos", share: 1 },
          { name: "Abductors", labelEs: "Abductores", share: 0.7 },
          { name: "Adductors", labelEs: "Aductores", share: 0.7 },
          { name: "Hip Flexors", labelEs: "Flexores de cadera", share: 0.5 },
        ],
        mistakes: [
          { id: "slouch", labelEs: "Encorvar la espalda alta", region: "back" },
          { id: "half", labelEs: "Rango demasiado corto", region: "hips" },
          { id: "tempo", labelEs: "Hacerlo demasiado rápido", region: "torso" },
        ],
      },
      {
        id: "mob-wgs",
        clipId: "worlds-greatest-stretch",
        titleEs: "World's Greatest Stretch",
        prescription: "2 × 5–6 por lado",
        cueEs:
          "Zancada larga, baja el codo hacia el tobillo y abre el brazo al techo rotando el pecho. Respira lento arriba.",
        muscles: [
          { name: "Hip Flexors", labelEs: "Flexores de cadera", share: 1 },
          { name: "Adductors", labelEs: "Aductores", share: 0.8 },
          { name: "Obliques", labelEs: "Oblicuos / Torácica", share: 0.8 },
          { name: "Glutes", labelEs: "Glúteos", share: 0.7 },
        ],
        mistakes: [
          { id: "slouch", labelEs: "Encorvar espalda alta", region: "back" },
          { id: "half", labelEs: "No rotar suficiente", region: "torso" },
          { id: "tempo", labelEs: "Apurar las repeticiones", region: "torso" },
        ],
      },
      {
        id: "mob-flexor",
        clipId: "half-kneeling-hip-flexor-rock",
        titleEs: "Balanceo de flexor de cadera (psoas)",
        prescription: "2 × 10 por lado",
        cueEs:
          "Media rodilla en el suelo, aprieta fuerte el glúteo de la pierna trasera y empuja suavemente la cadera hacia adelante sin arquear lumbar.",
        muscles: [
          { name: "Hip Flexors", labelEs: "Flexor de cadera (Psoas)", share: 1 },
          { name: "Quads", labelEs: "Cuádriceps", share: 0.7 },
          { name: "Glutes", labelEs: "Glúteos", share: 0.4 },
        ],
        mistakes: [
          { id: "slouch", labelEs: "Dejar caer el torso", region: "back" },
          { id: "half", labelEs: "Empuje muy corto", region: "hips" },
          { id: "tempo", labelEs: "Rebotar rápido", region: "torso" },
        ],
      },
      {
        id: "mob-frog",
        clipId: "frog-rock-backs",
        titleEs: "Balanceos en Rana (Frog Rock Backs)",
        prescription: "2 × 10–12",
        cueEs:
          "Rodillas abiertas a comodidad, espalda neutra y lleva la cadera suavemente hacia atrás sintiendo apertura en ingles/aductores.",
        muscles: [
          { name: "Adductors", labelEs: "Aductores", share: 1 },
          { name: "Glutes", labelEs: "Glúteos", share: 0.7 },
          { name: "Hip Flexors", labelEs: "Flexores de cadera", share: 0.5 },
        ],
        mistakes: [
          { id: "slouch", labelEs: "Redondear espalda", region: "back" },
          { id: "half", labelEs: "Rango incompleto", region: "hips" },
          { id: "tempo", labelEs: "Balancear sin control", region: "torso" },
        ],
      },
      {
        id: "mob-cossack",
        clipId: "cossack-squat",
        titleEs: "Sentadilla Cosaca (peso corporal)",
        prescription: "2 × 6–8 por lado",
        cueEs:
          "Talón de la pierna que baja bien apoyado; baja solo hasta donde controles sin dolor (máx 3/10 tensión).",
        muscles: [
          { name: "Adductors", labelEs: "Aductores", share: 1 },
          { name: "Quads", labelEs: "Cuádriceps", share: 0.9 },
          { name: "Glutes", labelEs: "Glúteos", share: 0.85 },
          { name: "Hamstrings", labelEs: "Femorales", share: 0.35 },
        ],
        mistakes: [
          { id: "knees", labelEs: "Rodilla se mete hacia adentro", region: "knees" },
          { id: "back", labelEs: "Espalda se redondea", region: "back" },
          { id: "half", labelEs: "Bajada muy corta", region: "hips" },
        ],
      },
    ],
  },
  {
    id: "hombros",
    tabLabel: "🛡 Hombros",
    title: "Hombros & Torácica (3D)",
    frequency: "3× / semana",
    duration: "4–5 min",
    whenNote:
      "Calentamiento obligatorio antes de Tren Superior (Pecho, Espalda u Hombros) y Sábados. Activa el manguito rotador y quita presión al tendón anterior.",
    exercises: [
      {
        id: "mob-extrot",
        clipId: "band-external-rotation",
        titleEs: "Rotación externa con banda (manguito)",
        prescription: "2 × 15 por lado",
        cueEs:
          "Codo pegado al costado a 90° con banda ligera. Abre hacia afuera controlado sin despegar el codo ni encoger el trapecio.",
        muscles: [
          { name: "Rear Delts", labelEs: "Deltoide posterior / Manguito", share: 1 },
          { name: "Upper Back", labelEs: "Espalda alta", share: 0.5 },
        ],
        mistakes: [
          { id: "away", labelEs: "Despegar el codo del torso", region: "elbows" },
          { id: "half", labelEs: "Recorrido a medias", region: "arms" },
          { id: "tempo", labelEs: "Hacerlo sin control", region: "torso" },
        ],
      },
      {
        id: "mob-disloc",
        clipId: "band-shoulder-dislocates",
        titleEs: "Dislocaciones de hombro con banda",
        prescription: "2 × 10–12",
        cueEs:
          "Agarre bien amplio con banda elástica o palo ligero; pasa sobre la cabeza manteniendo costillas abajo (sin arquear lumbar).",
        muscles: [
          { name: "Front Delts", labelEs: "Deltoide anterior", share: 0.8 },
          { name: "Rear Delts", labelEs: "Deltoide posterior", share: 0.7 },
          { name: "Chest", labelEs: "Pectoral", share: 0.4 },
          { name: "Upper Back", labelEs: "Espalda alta", share: 0.4 },
        ],
        mistakes: [
          { id: "arch", labelEs: "Arquear espalda baja", region: "back" },
          { id: "neck", labelEs: "Adelantar la cabeza", region: "neck" },
          { id: "tempo", labelEs: "Demasiado rápido", region: "torso" },
        ],
      },
      {
        id: "mob-thoracic",
        clipId: "quadruped-thoracic-rotation",
        titleEs: "Rotación torácica en cuadrupedia",
        prescription: "2 × 8 por lado",
        cueEs:
          "Mano detrás de la nuca; rota la espalda alta abriendo el codo al techo sin mover la cadera. Libera movilidad para press sobre cabeza.",
        muscles: [
          { name: "Obliques", labelEs: "Oblicuos", share: 1 },
          { name: "Upper Back", labelEs: "Columna torácica / Espalda alta", share: 0.8 },
          { name: "Rear Delts", labelEs: "Deltoide posterior", share: 0.4 },
        ],
        mistakes: [
          { id: "slouch", labelEs: "Hundir espalda alta", region: "back" },
          { id: "half", labelEs: "Rotación muy corta", region: "torso" },
          { id: "tempo", labelEs: "Hacerlo apurado", region: "torso" },
        ],
      },
      {
        id: "mob-wall",
        clipId: "standing-wall-shoulder-opening-stretch",
        titleEs: "Apertura de pecho y hombro en pared",
        prescription: "2 × 30 seg por lado",
        cueEs:
          "Antebrazo o mano apoyada en pared/marco, hombro bajo lejos de la oreja y gira suavemente el torso abriendo el pectoral.",
        muscles: [
          { name: "Chest", labelEs: "Pectoral", share: 1 },
          { name: "Front Delts", labelEs: "Deltoide anterior", share: 0.8 },
          { name: "Biceps", labelEs: "Bíceps", share: 0.5 },
        ],
        mistakes: [
          { id: "shrug", labelEs: "Subir hombros a las orejas", region: "shoulders" },
          { id: "half", labelEs: "Poca apertura", region: "torso" },
          { id: "tempo", labelEs: "No sostener el estiramiento", region: "torso" },
        ],
      },
    ],
  },
  {
    id: "antebrazos",
    tabLabel: "💪 Antebrazos",
    title: "Antebrazos · Rehab Tendones (3D)",
    frequency: "3× / sem (Lun · Mié · Vie)",
    duration: "5–6 min",
    whenNote:
      "Protocolo científico de días alternos (48 h de recuperación para que el tendón regenere colágeno). Usa mancuerna ligera y baja lento en 3 segundos; molestia máx 3/10.",
    exercises: [
      {
        id: "mob-wflex-ecc",
        clipId: "loaded-wrist-flexor-eccentric",
        titleEs: "Excéntrico de flexores de muñeca",
        prescription: "3 × 12–15 (baja en 3 s)",
        cueEs:
          "Para dolor en la cara INTERNA del antebrazo. Ayúdate con la otra mano a subir y baja MUY lento en 3 segundos controlando el peso ligero.",
        muscles: [{ name: "Forearms", labelEs: "Flexores de antebrazo", share: 1 }],
        mistakes: [
          { id: "half", labelEs: "No completar el rango", region: "wrists" },
          { id: "lift", labelEs: "Despegar el antebrazo del muslo", region: "elbows" },
          { id: "tempo", labelEs: "Bajar demasiado rápido", region: "torso" },
        ],
      },
      {
        id: "mob-wext-ecc",
        clipId: "loaded-wrist-extensor-eccentric",
        titleEs: "Excéntrico de extensores de muñeca",
        prescription: "3 × 12–15 (baja en 3 s)",
        cueEs:
          "Para dolor en la cara EXTERNA del antebrazo/codo. Palma hacia abajo, sube asistido y baja en 3 segundos con mancuerna ligera.",
        muscles: [{ name: "Forearms", labelEs: "Extensores de antebrazo", share: 1 }],
        mistakes: [
          { id: "half", labelEs: "Recorrido incompleto", region: "wrists" },
          { id: "lift", labelEs: "Levantar el antebrazo", region: "elbows" },
          { id: "tempo", labelEs: "Apurar la bajada excéntrica", region: "torso" },
        ],
      },
      {
        id: "mob-wflex-str",
        clipId: "seated-wrist-flexor-stretch",
        titleEs: "Estiramiento de flexores sentado",
        prescription: "2 × 30 seg por lado",
        cueEs:
          "Codo extendido sin bloquear agresivo, lleva los dedos suavemente hacia abajo/atrás. Ideal al terminar Espalda o Bíceps.",
        muscles: [{ name: "Forearms", labelEs: "Flexores de antebrazo", share: 1 }],
        mistakes: [
          { id: "slouch", labelEs: "Encorvar espalda", region: "back" },
          { id: "half", labelEs: "Tensión insuficiente", region: "wrists" },
          { id: "tempo", labelEs: "Soltar antes de 25–30 s", region: "torso" },
        ],
      },
      {
        id: "mob-wext-str",
        clipId: "seated-wrist-extensor-stretch",
        titleEs: "Estiramiento de extensores sentado",
        prescription: "2 × 30 seg por lado",
        cueEs:
          "Dorso de la mano hacia adelante, flexiona suavemente la muñeca hacia ti sin dolor punzante. Relaja el braquiorradial.",
        muscles: [{ name: "Forearms", labelEs: "Extensores de antebrazo", share: 1 }],
        mistakes: [
          { id: "slouch", labelEs: "Encorvar espalda", region: "back" },
          { id: "half", labelEs: "Rango muy corto", region: "wrists" },
          { id: "tempo", labelEs: "Hacerlo con rebotes", region: "torso" },
        ],
      },
    ],
  },
];

interface AndresMobility3DPanelProps {
  initialSex: Sex;
  onBack: () => void;
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function AndresMobility3DPanel({
  initialSex,
  onBack,
}: AndresMobility3DPanelProps) {
  const [activeBlockId, setActiveBlockId] = useState<MobilityBlockId>("cadera");
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({});
  const [collapsed3d, setCollapsed3d] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const todayKey = getTodayKey();
      const raw = window.localStorage.getItem(MOBILITY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          dateKey?: string;
          done?: Record<string, boolean>;
        };
        if (parsed.dateKey === todayKey && parsed.done) {
          setDoneMap(parsed.done);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleDone(exId: string) {
    setDoneMap((prev) => {
      const next = { ...prev, [exId]: !prev[exId] };
      try {
        window.localStorage.setItem(
          MOBILITY_STORAGE_KEY,
          JSON.stringify({ dateKey: getTodayKey(), done: next })
        );
      } catch {
        // ignore
      }
      return next;
    });
  }

  function resetToday() {
    setDoneMap({});
    try {
      window.localStorage.removeItem(MOBILITY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  const activeBlock =
    MOBILITY_BLOCKS.find((b) => b.id === activeBlockId) ?? MOBILITY_BLOCKS[0];

  const totalDoneAll = MOBILITY_BLOCKS.reduce(
    (acc, b) => acc + b.exercises.filter((e) => doneMap[e.id]).length,
    0
  );
  const totalExAll = MOBILITY_BLOCKS.reduce(
    (acc, b) => acc + b.exercises.length,
    0
  );

  const blockDoneCount = activeBlock.exercises.filter(
    (e) => doneMap[e.id]
  ).length;
  const blockComplete = blockDoneCount === activeBlock.exercises.length;

  return (
    <div className="space-y-3">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#24272E] bg-[#131519] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Volver al Lab</span>
        </button>

        <div className="flex items-center gap-1.5">
          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold text-emerald-300 tabular-nums">
            Hoy: {totalDoneAll}/{totalExAll}
          </span>
          {totalDoneAll > 0 && (
            <button
              type="button"
              onClick={resetToday}
              className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:text-white"
              title="Reiniciar checklist de hoy"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Header Intro Card */}
      <div className="luxury-card rounded-3xl p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#E6C76B]">
            <Shield className="h-3.5 w-3.5" />
            <span>Movilidad 3D & Cuidado Articular</span>
          </p>
          <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[9.5px] font-bold text-sky-300">
            3D Activo
          </span>
        </div>
        <p className="text-xs text-zinc-300 leading-relaxed">
          <strong>3–4×/sem</strong> en bloques cortos de{" "}
          <strong>5–8 min</strong> antes de entrenar, o los{" "}
          <strong>3 bloques seguidos el Sábado (10–12 min)</strong> después de
          tu caminata Zona 2. Siempre sin dolor punzante (tensión máx{" "}
          <strong>3/10</strong>).
        </p>
      </div>

      {/* 3 Partition Sub-Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#24272E] bg-[#111318] p-1">
        {MOBILITY_BLOCKS.map((blk) => {
          const done = blk.exercises.filter((e) => doneMap[e.id]).length;
          const isAll = done === blk.exercises.length;
          const isSelected = blk.id === activeBlockId;
          return (
            <button
              key={blk.id}
              type="button"
              onClick={() => setActiveBlockId(blk.id)}
              className={`flex flex-col items-center justify-center rounded-xl py-2 px-1 transition ${
                isSelected
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : isAll
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "text-zinc-400 hover:text-white"
              }`}
            >
              <span className="text-[11px] font-black leading-tight">
                {blk.tabLabel}
              </span>
              <span
                className={`mt-0.5 text-[9.5px] font-bold tabular-nums ${
                  isSelected ? "text-[#0B0C0E]/80" : "opacity-80"
                }`}
              >
                {isAll ? "✓ " : ""}
                {done}/{blk.exercises.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Block Banner */}
      <div
        className={`rounded-2xl border p-3.5 space-y-1.5 ${
          blockComplete
            ? "border-emerald-400/55 bg-emerald-500/15"
            : "border-[#24272E] bg-[#131519]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white flex items-center gap-1.5">
            {blockComplete && (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            )}
            <span>{activeBlock.title}</span>
          </h3>
          <span className="rounded-full border border-[#E6C76B]/35 bg-[#E6C76B]/10 px-2 py-0.5 text-[10px] font-bold text-[#E6C76B]">
            {activeBlock.frequency} · {activeBlock.duration}
          </span>
        </div>
        <p className="text-[11px] text-zinc-300 leading-relaxed">
          {activeBlock.whenNote}
        </p>
      </div>

      {/* Exercise Cards with Live 3D Auto-Activated */}
      <div className="space-y-3">
        {activeBlock.exercises.map((ex, idx) => {
          const isDone = Boolean(doneMap[ex.id]);
          const is3dOpen = !collapsed3d[ex.id];
          return (
            <article
              key={ex.id}
              className={`rounded-3xl border p-3.5 space-y-3 transition ${
                isDone
                  ? "border-emerald-400/55 bg-emerald-950/20"
                  : "border-[#24272E] bg-[#131519]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#E6C76B]/15 text-[10px] font-black text-[#E6C76B]">
                      {idx + 1}
                    </span>
                    <h4 className="text-sm font-black text-white leading-tight">
                      {ex.titleEs}
                    </h4>
                  </div>
                  <p className="mt-1 text-[11px] font-extrabold text-[#E6C76B]">
                    {ex.prescription}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => toggleDone(ex.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                    isDone
                      ? "border-emerald-400 bg-emerald-400 text-[#052016]"
                      : "border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-400/50"
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                  <span>{isDone ? "Hecho" : "Marcar"}</span>
                </button>
              </div>

              <p className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-[11.5px] text-zinc-300 leading-relaxed">
                {ex.cueEs}
              </p>

              {/* Toggle 3D Drawer */}
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  <Sparkles className="h-3 w-3 text-[#E6C76B]" />
                  <span>Modelo 3D interactivo · Músculos y errores</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed3d((prev) => ({
                      ...prev,
                      [ex.id]: !prev[ex.id],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-300 hover:text-white"
                >
                  <span>{is3dOpen ? "Ocultar 3D" : "Ver 3D"}</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${
                      is3dOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
              </div>

              {is3dOpen && (
                <TalktoFit3DPlayer
                  clipId={ex.clipId}
                  initialSex={initialSex}
                  muscles={ex.muscles}
                  mistakes={ex.mistakes}
                  accentHex="#ff5a4e"
                />
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
