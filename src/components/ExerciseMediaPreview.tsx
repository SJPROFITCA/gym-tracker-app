"use client";

import { useEffect, useState } from "react";
import { Film, Image as ImageIcon, Play, Pause } from "lucide-react";

interface ExerciseMediaPreviewProps {
  name: string;
  imageStartUrl?: string | null;
  imageEndUrl?: string | null;
  gifUrl?: string | null;
  compact?: boolean;
}

export function ExerciseMediaPreview({
  name,
  imageStartUrl,
  imageEndUrl,
  gifUrl,
  compact = false,
}: ExerciseMediaPreviewProps) {
  const hasRealGif = Boolean(gifUrl);
  const hasTwoFrames = Boolean(imageStartUrl && imageEndUrl);
  const canAnimate = hasRealGif || hasTwoFrames;

  const [mode, setMode] = useState<"animated" | "photo">(
    canAnimate ? "animated" : "photo"
  );
  const [frameIndex, setFrameIndex] = useState<0 | 1>(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (mode !== "animated" || hasRealGif || !hasTwoFrames || !playing) return;
    const interval = setInterval(() => {
      setFrameIndex((prev) => (prev === 0 ? 1 : 0));
    }, 850);
    return () => clearInterval(interval);
  }, [mode, hasRealGif, hasTwoFrames, playing]);

  const activeSrc =
    mode === "animated" && hasRealGif
      ? gifUrl!
      : mode === "animated" && hasTwoFrames
        ? frameIndex === 0
          ? imageStartUrl!
          : imageEndUrl!
        : frameIndex === 1 && imageEndUrl
          ? imageEndUrl
          : imageStartUrl || gifUrl || null;

  if (!activeSrc) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-500 ${
          compact ? "h-14 w-14 text-[10px]" : "aspect-video w-full text-xs"
        }`}
      >
        Sin imagen
      </div>
    );
  }

  if (compact) {
    return (
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={activeSrc}
          alt={name}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={activeSrc}
          alt={name}
          className="h-full w-full object-contain bg-zinc-950"
        />

        {/* Badge de estado */}
        <div className="absolute left-3 top-3 rounded-full bg-zinc-950/80 px-2.5 py-1 text-[11px] font-medium text-zinc-200 backdrop-blur-sm border border-zinc-800">
          {mode === "animated"
            ? hasRealGif
              ? "GIF"
              : frameIndex === 0
                ? "Paso 1 · Inicio"
                : "Paso 2 · Ejecución"
            : frameIndex === 0
              ? "Foto · Inicio"
              : "Foto · Fin"}
        </div>

        {/* Play/Pause para animación de 2 fotos */}
        {mode === "animated" && !hasRealGif && hasTwoFrames && (
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pausar animación" : "Reproducir animación"}
            className="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-950/85 text-zinc-100 border border-zinc-700 hover:bg-zinc-800 transition"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {/* Controles Foto vs GIF/Animación */}
      <div className="flex items-center justify-between gap-2 text-xs">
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

        {mode === "photo" && hasTwoFrames && (
          <div className="inline-flex gap-1">
            <button
              type="button"
              onClick={() => setFrameIndex(0)}
              className={`rounded-md px-2 py-1 border text-[11px] transition ${
                frameIndex === 0
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => setFrameIndex(1)}
              className={`rounded-md px-2 py-1 border text-[11px] transition ${
                frameIndex === 1
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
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
