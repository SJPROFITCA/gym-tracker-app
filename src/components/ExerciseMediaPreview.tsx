"use client";

import { useEffect, useState } from "react";
import { Film, Gauge, Image as ImageIcon, Pause, Play } from "lucide-react";
import {
  TalktoFit3DPlayer,
  type TalktoFitMistakeItem,
  type TalktoFitMuscleItem,
} from "@/components/TalktoFit3DPlayer";
import { TalktoFit3DThumb } from "@/components/TalktoFit3DThumb";

interface ExerciseMediaPreviewProps {
  name: string;
  imageStartUrl?: string | null;
  imageEndUrl?: string | null;
  gifUrl?: string | null;
  model3dId?: string | null;
  model3dMuscles?: TalktoFitMuscleItem[] | null;
  model3dMistakes?: TalktoFitMistakeItem[] | null;
  initialSex?: "male" | "female";
  compact?: boolean;
}

export function ExerciseMediaPreview({
  name,
  imageStartUrl,
  imageEndUrl,
  gifUrl,
  model3dId,
  model3dMuscles,
  model3dMistakes,
  initialSex = "male",
  compact = false,
}: ExerciseMediaPreviewProps) {
  const has3D = Boolean(model3dId);
  const hasRealGif = Boolean(gifUrl);
  const hasTwoFrames = Boolean(imageStartUrl && imageEndUrl);
  const canAnimate = hasRealGif || hasTwoFrames;

  const [mode, setMode] = useState<"animated" | "photo">(
    canAnimate ? "animated" : "photo"
  );
  const [frameIndex, setFrameIndex] = useState<0 | 1>(0);
  const [playing, setPlaying] = useState(true);
  const [slowMode, setSlowMode] = useState(false);

  const cycleMs = slowMode ? 1900 : 1100;

  useEffect(() => {
    if (has3D || mode !== "animated" || hasRealGif || !hasTwoFrames || !playing)
      return;
    const interval = setInterval(() => {
      setFrameIndex((prev) => (prev === 0 ? 1 : 0));
    }, cycleMs);
    return () => clearInterval(interval);
  }, [has3D, mode, hasRealGif, hasTwoFrames, playing, cycleMs]);

  // Interactive 3D viewer in full modal mode (original anatomical red #ff5a4e)
  if (!compact && has3D && model3dId) {
    return (
      <TalktoFit3DPlayer
        clipId={model3dId}
        initialSex={initialSex}
        muscles={model3dMuscles || []}
        mistakes={model3dMistakes || []}
        accentHex="#ff5a4e"
      />
    );
  }

  // Shared single-context WebGL 3D thumbnail in compact list rows (real visual preview!)
  if (compact && has3D && model3dId && !imageStartUrl && !gifUrl) {
    return (
      <TalktoFit3DThumb
        clipId={model3dId}
        sex={initialSex}
        muscles={model3dMuscles}
        alt={name}
      />
    );
  }

  const fallbackSrc = imageStartUrl || imageEndUrl || gifUrl || null;
  const isDarkStudioArt = Boolean(
    fallbackSrc &&
      fallbackSrc.startsWith("/exercises/") &&
      fallbackSrc.includes("-3d-")
  );
  const isLightAnatomicalArt = Boolean(
    fallbackSrc && fallbackSrc.startsWith("/exercises/") && !isDarkStudioArt
  );
  const isStudioContain = isDarkStudioArt || isLightAnatomicalArt;

  if (!fallbackSrc) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-zinc-800 bg-[#0B0C0E] text-zinc-500 ${
          compact ? "h-12 w-12 text-[10px]" : "aspect-[16/10] w-full text-xs"
        }`}
      >
        Sin imagen
      </div>
    );
  }

  if (compact) {
    const thumbSrc = imageStartUrl || gifUrl || imageEndUrl!;
    return (
      <div
        className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-zinc-800/90 ${
          isLightAnatomicalArt
            ? "bg-white p-0.5"
            : isDarkStudioArt
              ? "bg-[#0E0F12] p-0.5"
              : "bg-[#07090F]"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbSrc}
          alt={name}
          loading="lazy"
          className={
            isStudioContain
              ? "h-full w-full object-contain"
              : "h-full w-full object-cover object-center brightness-[0.94] contrast-[1.08] saturate-[0.94]"
          }
        />
        {!isStudioContain && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_14px_rgba(7,9,15,0.78)]"
          />
        )}
      </div>
    );
  }

  const showingGif = mode === "animated" && hasRealGif;
  const phasePercent = showingGif ? 100 : frameIndex === 0 ? 50 : 100;
  const isPhaseTwo = !showingGif && frameIndex === 1;

  return (
    <div className="space-y-2.5">
      {/* Dark Luxury Cinematic Frame (HYPRO Final Quiet Luxury) */}
      <div
        className={`group relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#24272E] shadow-[0_14px_34px_rgba(0,0,0,0.55)] ${
          isLightAnatomicalArt
            ? "bg-white"
            : isDarkStudioArt
              ? "bg-[#0E0F12]"
              : "bg-[#0B0C0E]"
        }`}
      >
        {showingGif ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={gifUrl!}
            alt={name}
            className="h-full w-full object-contain bg-[#07090F] brightness-[0.95] contrast-[1.06]"
          />
        ) : hasTwoFrames ? (
          <>
            {/* Foto 1 · Inicio (siempre montada para crossfade suave sin parpadeo) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageStartUrl!}
              alt={`${name} — Inicio`}
              className={`absolute inset-0 h-full w-full transition-all duration-500 ease-in-out ${
                isStudioContain
                  ? "object-contain p-1.5"
                  : "object-cover object-center brightness-[0.91] contrast-[1.10] saturate-[0.92]"
              } ${
                frameIndex === 0
                  ? isStudioContain
                    ? "opacity-100"
                    : "opacity-100 scale-[1.02]"
                  : "opacity-0 scale-100"
              }`}
            />
            {/* Foto 2 · Contracción / Fin */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageEndUrl!}
              alt={`${name} — Contracción`}
              className={`absolute inset-0 h-full w-full transition-all duration-500 ease-in-out ${
                isStudioContain
                  ? "object-contain p-1.5"
                  : "object-cover object-center brightness-[0.91] contrast-[1.10] saturate-[0.92]"
              } ${
                frameIndex === 1
                  ? isStudioContain
                    ? "opacity-100"
                    : "opacity-100 scale-[1.02]"
                  : "opacity-0 scale-100"
              }`}
            />
          </>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={fallbackSrc}
            alt={name}
            className={
              isStudioContain
                ? "h-full w-full object-contain p-1.5"
                : "h-full w-full object-cover object-center brightness-[0.92] contrast-[1.08] saturate-[0.92]"
            }
          />
        )}

        {/* Viñeta cinematográfica / fusión suave de bordes */}
        {isDarkStudioArt ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_38px_12px_#0E0F12]"
          />
        ) : !isLightAnatomicalArt ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07090F] via-[#07090F]/15 to-[#07090F]/35 shadow-[inset_0_0_54px_rgba(7,9,15,0.92)]"
          />
        ) : null}

        {/* Badge superior izquierdo de fase */}
        <div className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full border border-[#2E323B] bg-[#0B0C0E]/85 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[#F4F2ED] backdrop-blur-md">
          <span
            className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
              showingGif
                ? "bg-[#E6C76B] shadow-[0_0_8px_#E6C76B]"
                : isPhaseTwo
                  ? "bg-[#E6C76B] shadow-[0_0_8px_#E6C76B]"
                  : "bg-emerald-400 shadow-[0_0_8px_#34D399]"
            }`}
          />
          <span>
            {mode === "animated"
              ? hasRealGif
                ? "GIF · Animado"
                : frameIndex === 0
                  ? "Fase 1 · Inicio"
                  : "Fase 2 · Contracción"
              : frameIndex === 0
                ? "Foto · Inicio"
                : "Foto · Fin"}
          </span>
        </div>

        {/* Play/Pause para animación de 2 fotos */}
        {mode === "animated" && !hasRealGif && hasTwoFrames && (
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pausar animación" : "Reproducir animación"}
            className="absolute bottom-3.5 right-3 flex h-8 w-8 items-center justify-center rounded-full border border-[#2E323B] bg-[#0B0C0E]/85 text-[#F4F2ED] backdrop-blur-md transition hover:border-[#E6C76B]/70 hover:bg-[#131519]"
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5 text-[#E6C76B]" />
            ) : (
              <Play className="h-3.5 w-3.5 text-[#E6C76B]" />
            )}
          </button>
        )}

        {/* Indicador discreto de ritmo (puntos 1/2) sobre la esquina inferior izquierda */}
        {hasTwoFrames && !showingGif && (
          <div className="pointer-events-none absolute bottom-3.5 left-3 flex items-center gap-1.5">
            <span
              className={`h-1.5 rounded-full transition-all duration-300 ${
                frameIndex === 0
                  ? "w-5 bg-[#F4F2ED] shadow-[0_0_8px_rgba(244,242,237,0.65)]"
                  : "w-1.5 bg-zinc-600/80"
              }`}
            />
            <span
              className={`h-1.5 rounded-full transition-all duration-300 ${
                frameIndex === 1
                  ? "w-5 bg-[#E6C76B] shadow-[0_0_8px_rgba(230,199,107,0.85)]"
                  : "w-1.5 bg-zinc-600/80"
              }`}
            />
          </div>
        )}

        {/* Barra de ritmo visual en Champagne Gold Quiet Luxury */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-[#131519]/95"
        >
          <div
            className="h-full bg-gradient-to-r from-[#A2A8B4] via-[#E6C76B] to-[#F7E8B8] shadow-[0_0_12px_rgba(230,199,107,0.6)] transition-all duration-700 ease-in-out"
            style={{ width: `${phasePercent}%` }}
          />
        </div>
      </div>

      {/* Controles Foto vs GIF/Animación + Velocidad */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
          {canAnimate && (
            <button
              type="button"
              onClick={() => {
                setMode("animated");
                setPlaying(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                mode === "animated"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              <span>{hasRealGif ? "GIF" : "Animación"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode("photo")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              mode === "photo"
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Foto</span>
          </button>
        </div>

        {mode === "animated" && !hasRealGif && hasTwoFrames && (
          <button
            type="button"
            onClick={() => setSlowMode((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              slowMode
                ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
            }`}
            title="Cambiar velocidad de la secuencia"
          >
            <Gauge className="h-3 w-3" />
            <span>{slowMode ? "0.5× Técnica" : "1× Ritmo"}</span>
          </button>
        )}

        {mode === "photo" && hasTwoFrames && (
          <div className="inline-flex gap-1">
            <button
              type="button"
              onClick={() => setFrameIndex(0)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                frameIndex === 0
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                  : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => setFrameIndex(1)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                frameIndex === 1
                  ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
                  : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Fin
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
