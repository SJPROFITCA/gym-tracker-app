"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Loader2,
  Pause,
  Play,
  RotateCw,
  User,
} from "lucide-react";
import {
  ExercisePlayer,
  type Mistake,
  type Sex,
} from "@/lib/talktofit3d";

export const TALKTOFIT_DATA_URL =
  "https://cdn.jsdelivr.net/gh/cihataykas/talktofit-3d-exercises@main/data";

export interface TalktoFitMuscleItem {
  name: string;
  labelEs: string;
  share: number;
}

export interface TalktoFitMistakeItem extends Mistake {
  labelEs: string;
}

interface TalktoFit3DPlayerProps {
  clipId: string;
  initialSex?: Sex;
  muscles: TalktoFitMuscleItem[];
  mistakes?: TalktoFitMistakeItem[];
  accentHex?: string;
}

export function TalktoFit3DPlayer({
  clipId,
  initialSex = "male",
  muscles,
  mistakes = [],
  accentHex = "#ff5a4e",
}: TalktoFit3DPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef<ExercisePlayer | null>(null);
  const scrubberRef = useRef<HTMLInputElement | null>(null);
  const frameLabelRef = useRef<HTMLSpanElement | null>(null);

  const [sex, setSex] = useState<Sex>(initialSex);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [slowMode, setSlowMode] = useState(false);
  const [totalFrames, setTotalFrames] = useState(0);
  const [selectedMuscle, setSelectedMuscle] = useState(0);
  const [activeMistake, setActiveMistake] =
    useState<TalktoFitMistakeItem | null>(null);
  const [showingWrong, setShowingWrong] = useState(true);

  useEffect(() => {
    setSex(initialSex);
  }, [initialSex]);

  // Mount WebGL ExercisePlayer once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const player = new ExercisePlayer(canvas, {
      data: TALKTOFIT_DATA_URL,
      accent: accentHex,
      background: null,
      onFrame: (frame) => {
        if (scrubberRef.current) {
          scrubberRef.current.value = String(frame);
        }
        if (frameLabelRef.current && player.frames > 0) {
          frameLabelRef.current.textContent = `${frame + 1}/${player.frames}`;
        }
      },
      onMuscle: (idx) => {
        setSelectedMuscle((prev) => (prev === idx ? 0 : idx));
      },
    });
    playerRef.current = player;
    return () => {
      player.dispose();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync accent color dynamically
  useEffect(() => {
    playerRef.current?.setColors(accentHex, null);
  }, [accentHex]);

  // Load clip whenever clipId or sex changes
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelectedMuscle(0);
    setActiveMistake(null);
    setShowingWrong(true);

    const shares = muscles.map((m) => m.share);
    player
      .load(clipId, sex, shares)
      .then((ok) => {
        if (cancelled) return;
        if (ok) {
          setTotalFrames(player.frames);
          if (scrubberRef.current) {
            scrubberRef.current.max = String(Math.max(0, player.frames - 1));
            scrubberRef.current.value = "0";
          }
          if (frameLabelRef.current && player.frames > 0) {
            frameLabelRef.current.textContent = `1/${player.frames}`;
          }
          player.speed = slowMode ? 0.5 : 1;
          if (playing) player.play();
          else player.pause();
        }
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "No se pudo cargar el modelo 3D"
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipId, sex]);

  // Sync speed
  useEffect(() => {
    if (playerRef.current) {
      playerRef.current.speed = slowMode ? 0.5 : 1;
    }
  }, [slowMode]);

  // Sync play/pause
  useEffect(() => {
    if (!playerRef.current) return;
    if (playing) playerRef.current.play();
    else playerRef.current.pause();
  }, [playing]);

  // Sync muscle isolation
  useEffect(() => {
    playerRef.current?.select(selectedMuscle);
  }, [selectedMuscle]);

  function handleSelectMistake(m: TalktoFitMistakeItem) {
    if (activeMistake?.id === m.id) {
      setActiveMistake(null);
      setShowingWrong(true);
      playerRef.current?.compare(null);
      return;
    }
    setSelectedMuscle(0);
    setActiveMistake(m);
    setShowingWrong(true);
    playerRef.current?.compare({ id: m.id, region: m.region }, true);
  }

  function handleToggleWrongGood(wrong: boolean) {
    if (!activeMistake) return;
    setShowingWrong(wrong);
    playerRef.current?.compare(
      { id: activeMistake.id, region: activeMistake.region },
      wrong
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Interactive 3D Stage */}
      <div className="relative aspect-[16/11] w-full overflow-hidden rounded-2xl border border-[#24272E] bg-[radial-gradient(circle_at_50%_35%,#1d222c_0%,#0b0c0e_78%)] shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
        <canvas
          ref={canvasRef}
          className="h-full w-full block cursor-grab active:cursor-grabbing touch-none"
        />

        {/* Top Left Live 3D Badge */}
        <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-[#2E323B] bg-[#0B0C0E]/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#F4F2ED] backdrop-blur-md">
          <RotateCw className="h-3 w-3 text-[#E6C76B]" />
          <span>3D · Gira 360°</span>
        </div>

        {/* Top Right Male / Female Switcher */}
        <div className="absolute right-3 top-3 inline-flex rounded-full border border-[#2E323B] bg-[#0B0C0E]/85 p-0.5 text-[10px] backdrop-blur-md">
          <button
            type="button"
            onClick={() => setSex("male")}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold transition ${
              sex === "male"
                ? "bg-[#E6C76B] text-[#0B0C0E]"
                : "text-[#A2A8B4] hover:text-[#F4F2ED]"
            }`}
          >
            <User className="h-2.5 w-2.5" />
            <span>Hombre</span>
          </button>
          <button
            type="button"
            onClick={() => setSex("female")}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold transition ${
              sex === "female"
                ? "bg-[#E6C76B] text-[#0B0C0E]"
                : "text-[#A2A8B4] hover:text-[#F4F2ED]"
            }`}
          >
            <User className="h-2.5 w-2.5" />
            <span>Mujer</span>
          </button>
        </div>

        {/* Bottom Controls: Speed + Play/Pause */}
        <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSlowMode((s) => !s)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold backdrop-blur-md transition ${
              slowMode
                ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                : "border-[#2E323B] bg-[#0B0C0E]/85 text-[#F4F2ED] hover:border-[#E6C76B]/60"
            }`}
          >
            <Gauge className="h-3 w-3" />
            <span>{slowMode ? "0.5× Técnica" : "1× Ritmo"}</span>
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pausar 3D" : "Reproducir 3D"}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-[#2E323B] bg-[#0B0C0E]/85 text-[#E6C76B] backdrop-blur-md hover:border-[#E6C76B]"
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
          </button>
        </div>

        {/* Loading Overlay */}
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B0C0E]/70 backdrop-blur-xs">
            <Loader2 className="h-6 w-6 animate-spin text-[#E6C76B]" />
            <span className="text-[11px] font-semibold text-[#D1D4DC]">
              Cargando movimiento 3D (~160 KB)...
            </span>
          </div>
        )}

        {/* Error Overlay */}
        {error && !loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0C0E]/85 p-4 text-center text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Frame-by-frame scrubber (zero React re-renders per frame) */}
      {totalFrames > 1 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#24272E] bg-[#0B0C0E]/80 px-3 py-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#A2A8B4]">
            Recorrido
          </span>
          <input
            ref={scrubberRef}
            type="range"
            min={0}
            max={Math.max(0, totalFrames - 1)}
            defaultValue={0}
            aria-label="Deslizar cuadro por cuadro el movimiento 3D"
            onInput={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              const player = playerRef.current;
              if (!player) return;
              if (player.playing) {
                player.pause();
                setPlaying(false);
              }
              player.seek(val);
            }}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[#24272E] accent-[#ff5a4e]"
          />
          <span
            ref={frameLabelRef}
            className="w-11 text-right font-mono text-[10px] tabular-nums text-[#A2A8B4]"
          >
            1/{totalFrames}
          </span>
        </div>
      )}

      {/* Muscles Isolator Chips */}
      {muscles.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A2A8B4]">
            Músculos:
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveMistake(null);
              playerRef.current?.compare(null);
              setSelectedMuscle(0);
            }}
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
              selectedMuscle === 0 && !activeMistake
                ? "border-[#E6C76B] bg-[#E6C76B]/15 text-[#E6C76B]"
                : "border-[#24272E] bg-[#131519] text-[#A2A8B4] hover:text-[#F4F2ED]"
            }`}
          >
            Todos
          </button>
          {muscles.map((m, idx) => {
            const mIdx = idx + 1;
            const active = selectedMuscle === mIdx && !activeMistake;
            return (
              <button
                key={m.name}
                type="button"
                onClick={() => {
                  setActiveMistake(null);
                  playerRef.current?.compare(null);
                  setSelectedMuscle((prev) => (prev === mIdx ? 0 : mIdx));
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition ${
                  active
                    ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                    : "border-[#24272E] bg-[#131519] text-[#D1D4DC] hover:border-[#3A352E]"
                }`}
              >
                {m.labelEs} · {Math.round(m.share * 100)}%
              </button>
            );
          })}
        </div>
      )}

      {/* Mistake vs Correct Form Comparator */}
      {mistakes.length > 0 && (
        <div className="rounded-2xl border border-[#24272E] bg-[#0B0C0E]/85 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#A2A8B4]">
              Errores comunes (toca para ver en 3D):
            </span>
            {activeMistake && (
              <div className="inline-flex rounded-full border border-[#24272E] bg-[#131519] p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => handleToggleWrongGood(true)}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold transition ${
                    showingWrong
                      ? "bg-rose-500 text-white"
                      : "text-[#A2A8B4] hover:text-white"
                  }`}
                >
                  <AlertTriangle className="h-2.5 w-2.5" />
                  <span>Error</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleWrongGood(false)}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold transition ${
                    !showingWrong
                      ? "bg-emerald-400 text-[#0B0C0E]"
                      : "text-[#A2A8B4] hover:text-white"
                  }`}
                >
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  <span>Correcto</span>
                </button>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {mistakes.map((mk) => {
              const isAct = activeMistake?.id === mk.id;
              return (
                <button
                  key={mk.id}
                  type="button"
                  onClick={() => handleSelectMistake(mk)}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                    isAct
                      ? showingWrong
                        ? "border-rose-500/70 bg-rose-500/15 text-rose-300"
                        : "border-emerald-400/70 bg-emerald-400/15 text-emerald-300"
                      : "border-[#24272E] bg-[#131519] text-[#A2A8B4] hover:border-[#3A352E] hover:text-[#F4F2ED]"
                  }`}
                >
                  {mk.labelEs}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
