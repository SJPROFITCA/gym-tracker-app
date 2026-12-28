"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, Plus, Search, Upload, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  EQUIPMENT_LABELS,
  EQUIPMENT_TYPES,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUPS,
} from "@/lib/labels";
import { ExerciseMediaPreview } from "@/components/ExerciseMediaPreview";
import { VisualMuscleFilterSvg } from "@/components/MiniBodySilhouette";
import type {
  EquipmentType,
  ExerciseCatalogItem,
  MuscleGroup,
} from "@/types/database";

interface ExercisePickerModalProps {
  open: boolean;
  catalog: ExerciseCatalogItem[];
  allowCreate?: boolean;
  trainerId?: string;
  initialMuscle?: MuscleGroup | "all";
  initialSex?: "male" | "female";
  showVisualMusclePicker?: boolean;
  selectLabel?: string;
  onClose: () => void;
  onSelect?: (exercise: ExerciseCatalogItem) => void;
  onCreated?: (exercise: ExerciseCatalogItem) => void;
}

export function ExercisePickerModal({
  open,
  catalog,
  allowCreate = false,
  trainerId,
  initialMuscle = "all",
  initialSex = "male",
  showVisualMusclePicker = false,
  selectLabel = "Agregar al circuito",
  onClose,
  onSelect,
  onCreated,
}: ExercisePickerModalProps) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "all">(initialMuscle);
  const [equipment, setEquipment] = useState<EquipmentType | "all" | "con_banco">(
    "all"
  );
  const [visibleLimit, setVisibleLimit] = useState(80);

  useEffect(() => {
    if (open) {
      setMuscle(initialMuscle);
      setQuery("");
      setEquipment("all");
      setPreviewItem(null);
      setCreating(false);
      setVisibleLimit(80);
    }
  }, [open, initialMuscle]);

  useEffect(() => {
    setVisibleLimit(80);
  }, [query, muscle, equipment]);
  const [previewItem, setPreviewItem] = useState<ExerciseCatalogItem | null>(
    null
  );
  const [creating, setCreating] = useState(false);

  // Form state for custom exercise
  const [newName, setNewName] = useState("");
  const [newMuscle, setNewMuscle] = useState<MuscleGroup>("pecho");
  const [newEquip, setNewEquip] = useState<EquipmentType>("mancuernas");
  const [newBench, setNewBench] = useState(false);
  const [newInstructions, setNewInstructions] = useState("");
  const [newVideoUrl, setNewVideoUrl] = useState("");
  const [photoStartFile, setPhotoStartFile] = useState<File | null>(null);
  const [photoEndFile, setPhotoEndFile] = useState<File | null>(null);
  const [gifFile, setGifFile] = useState<File | null>(null);
  const [savingCustom, setSavingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (muscle !== "all" && item.muscle_group !== muscle) return false;
      if (equipment === "con_banco" && !item.uses_bench) return false;
      if (
        equipment !== "all" &&
        equipment !== "con_banco" &&
        item.equipment !== equipment
      ) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, query, muscle, equipment]);

  if (!open) return null;

  async function uploadMediaFile(file: File, prefix: string): Promise<string> {
    const supabase = createClient();
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${trainerId || "trainer"}/${Date.now()}-${prefix}.${ext}`;
    const { error } = await supabase.storage
      .from("exercise-media")
      .upload(path, file, { upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from("exercise-media").getPublicUrl(path);
    return data.publicUrl;
  }

  async function handleCreateCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !trainerId) return;
    setSavingCustom(true);
    setCustomError(null);
    try {
      let image_start_url: string | null = null;
      let image_end_url: string | null = null;
      let gif_url: string | null = null;

      if (photoStartFile) {
        image_start_url = await uploadMediaFile(photoStartFile, "start");
      }
      if (photoEndFile) {
        image_end_url = await uploadMediaFile(photoEndFile, "end");
      }
      if (gifFile) {
        gif_url = await uploadMediaFile(gifFile, "gif");
      }

      const supabase = createClient();
      const { data, error } = await supabase
        .from("exercise_catalog")
        .insert({
          name: newName.trim(),
          muscle_group: newMuscle,
          equipment: newEquip,
          uses_bench: newBench,
          instructions: newInstructions.trim() || null,
          image_start_url,
          image_end_url,
          gif_url,
          video_url: newVideoUrl.trim() || null,
          is_custom: true,
          created_by: trainerId,
        })
        .select("*")
        .single();

      if (error) throw error;

      const created = data as ExerciseCatalogItem;
      onCreated?.(created);
      onSelect?.(created);

      // Reset form
      setNewName("");
      setNewInstructions("");
      setNewVideoUrl("");
      setPhotoStartFile(null);
      setPhotoEndFile(null);
      setGifFile(null);
      setCreating(false);
    } catch (err) {
      setCustomError(
        err instanceof Error ? err.message : "Error al crear ejercicio"
      );
    } finally {
      setSavingCustom(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">
              {creating
                ? "Crear ejercicio propio"
                : previewItem
                  ? previewItem.name
                  : `Catálogo de ejercicios (${filtered.length})`}
            </h2>
            <p className="text-xs text-zinc-400">
              {creating
                ? "Sube foto inicio/fin o GIF animado a Supabase Storage"
                : previewItem
                  ? `${MUSCLE_GROUP_LABELS[previewItem.muscle_group]} · ${EQUIPMENT_LABELS[previewItem.equipment]}`
                  : "Catálogo interactivo 3D · Barras, mancuernas, poleas y máquinas"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (previewItem) setPreviewItem(null);
              else if (creating) setCreating(false);
              else onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {previewItem ? (
            <div className="space-y-4">
              <ExerciseMediaPreview
                name={previewItem.name}
                imageStartUrl={previewItem.image_start_url}
                imageEndUrl={previewItem.image_end_url}
                gifUrl={previewItem.gif_url}
                model3dId={previewItem.model_3d_id}
                model3dMuscles={previewItem.model_3d_muscles}
                model3dMistakes={previewItem.model_3d_mistakes}
                initialSex={initialSex}
              />
              {previewItem.instructions && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 text-sm text-zinc-300">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-400">
                    Técnica recomendada
                  </p>
                  <p>{previewItem.instructions}</p>
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  Volver al catálogo
                </button>
                {onSelect && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(previewItem);
                      setPreviewItem(null);
                    }}
                    className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-white hover:bg-emerald-400"
                  >
                    {selectLabel}
                  </button>
                )}
              </div>
            </div>
          ) : creating ? (
            <form onSubmit={handleCreateCustom} className="space-y-4">
              {customError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                  {customError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Nombre del ejercicio *
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej: Remo unilateral en polea alta con agarre D"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Grupo muscular
                  </label>
                  <select
                    value={newMuscle}
                    onChange={(e) => setNewMuscle(e.target.value as MuscleGroup)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  >
                    {MUSCLE_GROUPS.map((m) => (
                      <option key={m} value={m}>
                        {MUSCLE_GROUP_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Equipo principal
                  </label>
                  <select
                    value={newEquip}
                    onChange={(e) => setNewEquip(e.target.value as EquipmentType)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  >
                    {EQUIPMENT_TYPES.map((eq) => (
                      <option key={eq} value={eq}>
                        {EQUIPMENT_LABELS[eq]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={newBench}
                  onChange={(e) => setNewBench(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span>Usa banco (plano / inclinado / declinado / Scott)</span>
              </label>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Indicaciones técnicas
                </label>
                <textarea
                  rows={2}
                  value={newInstructions}
                  onChange={(e) => setNewInstructions(e.target.value)}
                  placeholder="Tips breves de postura, recorrido o respiración..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 p-3 text-center hover:border-emerald-500/50">
                  <Upload className="mb-1 h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-medium text-zinc-200">
                    Foto Inicio
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-[10px] text-zinc-500">
                    {photoStartFile ? photoStartFile.name : "JPG / PNG / WebP"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) =>
                      setPhotoStartFile(e.target.files?.[0] || null)
                    }
                  />
                </label>

                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 p-3 text-center hover:border-emerald-500/50">
                  <Upload className="mb-1 h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-medium text-zinc-200">
                    Foto Fin (opcional)
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-[10px] text-zinc-500">
                    {photoEndFile ? photoEndFile.name : "Para animación 2 pasos"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) =>
                      setPhotoEndFile(e.target.files?.[0] || null)
                    }
                  />
                </label>

                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 p-3 text-center hover:border-emerald-500/50">
                  <Upload className="mb-1 h-4 w-4 text-sky-400" />
                  <span className="text-xs font-medium text-zinc-200">
                    GIF Animado
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-[10px] text-zinc-500">
                    {gifFile ? gifFile.name : "Archivo .gif (hasta 10 MB)"}
                  </span>
                  <input
                    type="file"
                    accept="image/gif"
                    className="hidden"
                    onChange={(e) => setGifFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  URL de video corto (opcional — YouTube Shorts / Vimeo)
                </label>
                <input
                  type="url"
                  value={newVideoUrl}
                  onChange={(e) => setNewVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/shorts/..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCustom}
                  className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-white hover:bg-emerald-400 disabled:opacity-60"
                >
                  {savingCustom ? "Subiendo y guardando..." : "Guardar ejercicio"}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Search & Create button */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar ejercicio (ej: sentadilla, press, polea...)"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-9 pr-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                {allowCreate && (
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Nuevo</span>
                  </button>
                )}
              </div>

              {/* Filters */}
              <div className="space-y-2">
                {showVisualMusclePicker && (
                  <VisualMuscleFilterSvg
                    selected={muscle}
                    onSelect={setMuscle}
                  />
                )}
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setMuscle("all")}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium border transition ${
                      muscle === "all"
                        ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    Todos los músculos
                  </button>
                  {MUSCLE_GROUPS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMuscle(m)}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium border transition ${
                        muscle === m
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {MUSCLE_GROUP_LABELS[m]}
                    </button>
                  ))}
                </div>

                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {(
                    [
                      ["all", "Todo equipo"],
                      ["mancuernas", "Mancuernas"],
                      ["barra", "Barra"],
                      ["barra_z", "Barra Z"],
                      ["kettlebell", "Kettlebell"],
                      ["polea", "Polea"],
                      ["maquina", "Máquina"],
                      ["con_banco", "Con banco"],
                      ["peso_corporal", "Peso corporal"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setEquipment(val)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium border transition ${
                        equipment === val
                          ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                          : "border-zinc-800 bg-zinc-900/60 text-zinc-400"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* List */}
              <div className="space-y-2">
                {filtered.length === 0 ? (
                  <p className="py-8 text-center text-sm text-zinc-500">
                    No encontramos ejercicios con ese filtro.
                  </p>
                ) : (
                  filtered.slice(0, visibleLimit).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-2.5 hover:border-zinc-700 transition"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="shrink-0"
                        title={item.model_3d_id ? "Ver ejercicio en 3D" : "Ver Foto / Animación"}
                      >
                        <ExerciseMediaPreview
                          name={item.name}
                          imageStartUrl={item.image_start_url}
                          imageEndUrl={item.image_end_url}
                          gifUrl={item.gif_url}
                          model3dId={item.model_3d_id}
                          model3dMuscles={item.model_3d_muscles}
                          initialSex={initialSex}
                          compact
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">
                          {item.name}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-zinc-400">
                          <span className="rounded-md bg-zinc-800 px-2 py-0.5">
                            {MUSCLE_GROUP_LABELS[item.muscle_group]}
                          </span>
                          <span className="rounded-md bg-zinc-800 px-2 py-0.5">
                            {EQUIPMENT_LABELS[item.equipment]}
                          </span>
                          {item.uses_bench && (
                            <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-amber-300">
                              Banco
                            </span>
                          )}
                          {item.is_custom && (
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                              Propio
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          title={item.model_3d_id ? "Ver en 3D" : "Ver Foto / Animación"}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {onSelect && (
                          <button
                            type="button"
                            onClick={() => onSelect(item)}
                            className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-400"
                          >
                            Elegir
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
                {filtered.length > visibleLimit && (
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + 120)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 py-2.5 text-xs font-semibold text-amber-300 hover:bg-zinc-900 transition"
                  >
                    Mostrar más ejercicios ({filtered.length - visibleLimit} restantes)
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
