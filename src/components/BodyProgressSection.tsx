"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Loader2,
  Lock,
  Ruler,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { displayToKg, formatWeight } from "@/lib/units";
import type {
  BodyMeasurement,
  PhotoPose,
  ProgressPhoto,
  WeightUnit,
} from "@/types/database";

interface BodyProgressSectionProps {
  studentId: string;
  weightUnit: WeightUnit;
  readOnly?: boolean;
  showCompareSlider?: boolean;
}

const POSE_LABELS: Record<PhotoPose, string> = {
  frente: "Frente",
  perfil: "Perfil",
  espalda: "Espalda",
};

function cmToDisplay(cm: number, unit: WeightUnit) {
  if (unit === "lb") return `${(cm / 2.54).toFixed(1)} in`;
  return `${cm} cm`;
}

function inputToCm(val: number, unit: WeightUnit) {
  if (unit === "lb") return Math.round(val * 2.54 * 10) / 10;
  return Math.round(val * 10) / 10;
}

export function BodyProgressSection({
  studentId,
  weightUnit,
  readOnly = false,
  showCompareSlider = false,
}: BodyProgressSectionProps) {
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Before / After comparator state
  const [beforePhotoId, setBeforePhotoId] = useState<string>("");
  const [afterPhotoId, setAfterPhotoId] = useState<string>("");
  const [sliderPct, setSliderPct] = useState<number>(50);
  const [draggingSlider, setDraggingSlider] = useState<boolean>(false);
  const compareFrameRef = useRef<HTMLDivElement | null>(null);

  function updateSliderFromClientX(clientX: number) {
    const el = compareFrameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    setSliderPct(Math.round(pct));
  }

  // Measurement form
  const [mDate, setMDate] = useState("");
  const [waist, setWaist] = useState("");
  const [hip, setHip] = useState("");
  const [chest, setChest] = useState("");
  const [arm, setArm] = useState("");
  const [thigh, setThigh] = useState("");
  const [calf, setCalf] = useState("");
  const [savingM, setSavingM] = useState(false);

  // Photo upload form
  const [photoDate, setPhotoDate] = useState("");
  const [pose, setPose] = useState<PhotoPose>("frente");
  const [photoWeight, setPhotoWeight] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setMDate(today);
    setPhotoDate(today);
  }, []);

  const loadProgress = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data: mData }, { data: pData }] = await Promise.all([
        supabase
          .from("body_measurements")
          .select("*")
          .eq("student_id", studentId)
          .order("measured_at", { ascending: false })
          .limit(30),
        supabase
          .from("progress_photos")
          .select("*")
          .eq("student_id", studentId)
          .order("taken_at", { ascending: false })
          .limit(30),
      ]);

      const mList = (mData as BodyMeasurement[]) || [];
      const pList = (pData as ProgressPhoto[]) || [];
      setMeasurements(mList);
      setPhotos(pList);

      // Generate temporary signed URLs (1 hour) for private bucket photos
      if (pList.length > 0) {
        const paths = pList.map((p) => p.storage_path);
        const { data: signed } = await supabase.storage
          .from("progress-photos")
          .createSignedUrls(paths, 3600);

        if (signed) {
          const map: Record<string, string> = {};
          signed.forEach((item, i) => {
            if (item.signedUrl && pList[i]) {
              map[pList[i].id] = item.signedUrl;
            }
          });
          setSignedUrls(map);
        }

        if (pList.length >= 2) {
          setAfterPhotoId((prev) => prev || pList[0].id);
          setBeforePhotoId((prev) => prev || pList[pList.length - 1].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadProgress();
  }, [loadProgress]);

  async function handleSaveMeasurement(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    setSavingM(true);
    setMsg(null);
    try {
      const parseVal = (s: string) =>
        s.trim() === "" ? null : inputToCm(Number(s.replace(",", ".")), weightUnit);

      const supabase = createClient();
      const { error } = await supabase.from("body_measurements").insert({
        student_id: studentId,
        measured_at: mDate || new Date().toISOString().slice(0, 10),
        waist_cm: parseVal(waist),
        hip_cm: parseVal(hip),
        chest_cm: parseVal(chest),
        arm_cm: parseVal(arm),
        thigh_cm: parseVal(thigh),
        calf_cm: parseVal(calf),
      });
      if (error) throw error;

      setWaist("");
      setHip("");
      setChest("");
      setArm("");
      setThigh("");
      setCalf("");
      setMsg({ type: "ok", text: "Medidas corporales guardadas." });
      await loadProgress();
    } catch (err) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Error al guardar medidas",
      });
    } finally {
      setSavingM(false);
    }
  }

  async function handleUploadPhoto(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly || !photoFile) return;
    setUploadingPhoto(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const ext = photoFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const storagePath = `${studentId}/${Date.now()}-${pose}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("progress-photos")
        .upload(storagePath, photoFile, { upsert: false });
      if (upErr) throw upErr;

      const weightKg =
        photoWeight.trim() === ""
          ? null
          : displayToKg(Number(photoWeight.replace(",", ".")), weightUnit);

      const { error: dbErr } = await supabase.from("progress_photos").insert({
        student_id: studentId,
        taken_at: photoDate || new Date().toISOString().slice(0, 10),
        pose,
        storage_path: storagePath,
        weight_kg: weightKg,
      });
      if (dbErr) throw dbErr;

      setPhotoFile(null);
      setPhotoWeight("");
      setMsg({ type: "ok", text: "Foto privada subida correctamente." });
      await loadProgress();
    } catch (err) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Error al subir foto",
      });
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleDeletePhoto(photo: ProgressPhoto) {
    if (readOnly || !confirm("¿Eliminar esta foto de progreso?")) return;
    const supabase = createClient();
    await supabase.storage.from("progress-photos").remove([photo.storage_path]);
    await supabase.from("progress_photos").delete().eq("id", photo.id);
    await loadProgress();
  }

  const lengthUnit = weightUnit === "lb" ? "in" : "cm";
  const latestM = measurements[0] || null;
  const prevM = measurements[1] || null;

  const beforePhoto = photos.find((p) => p.id === beforePhotoId) || photos[photos.length - 1];
  const afterPhoto = photos.find((p) => p.id === afterPhotoId) || photos[0];

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            msg.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* PRIVATE BEFORE / AFTER PROGRESS PHOTOS */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Fotos de progreso (Antes / Después)
              </h3>
              <p className="flex items-center gap-1 text-[11px] text-zinc-400">
                <Lock className="h-3 w-3 text-emerald-400" />
                <span>
                  100% privadas · visibles solo para el alumno y su entrenador
                </span>
              </p>
            </div>
          </div>
          <span className="rounded-full bg-zinc-950 border border-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-400">
            {photos.length} foto(s)
          </span>
        </div>

        {/* Before / After Slider Comparator (gated by optional Pro toggle) */}
        {showCompareSlider &&
          photos.length >= 2 &&
          beforePhoto &&
          afterPhoto &&
          signedUrls[beforePhoto.id] &&
          signedUrls[afterPhoto.id] && (() => {
            const daysDiff = Math.abs(
              Math.round(
                (new Date(afterPhoto.taken_at).getTime() -
                  new Date(beforePhoto.taken_at).getTime()) /
                  86_400_000
              )
            );
            const weightDeltaKg =
              beforePhoto.weight_kg != null && afterPhoto.weight_kg != null
                ? Math.round((afterPhoto.weight_kg - beforePhoto.weight_kg) * 10) / 10
                : null;
            return (
              <div className="space-y-3 rounded-2xl border border-[#E6C76B]/25 bg-zinc-950/75 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#E6C76B]">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Comparador Antes / Después</span>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <select
                      value={beforePhoto.id}
                      onChange={(e) => setBeforePhotoId(e.target.value)}
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-white"
                    >
                      {photos.map((p) => (
                        <option key={p.id} value={p.id}>
                          Antes: {p.taken_at} ({POSE_LABELS[p.pose]})
                        </option>
                      ))}
                    </select>
                    <select
                      value={afterPhoto.id}
                      onChange={(e) => setAfterPhotoId(e.target.value)}
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-white"
                    >
                      {photos.map((p) => (
                        <option key={p.id} value={p.id}>
                          Después: {p.taken_at} ({POSE_LABELS[p.pose]})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div
                  ref={compareFrameRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDraggingSlider(true);
                    updateSliderFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!draggingSlider) return;
                    updateSliderFromClientX(e.clientX);
                  }}
                  onPointerUp={() => setDraggingSlider(false)}
                  onPointerCancel={() => setDraggingSlider(false)}
                  className="relative mx-auto aspect-[3/4] max-h-96 w-full max-w-sm overflow-hidden rounded-2xl border border-[#24272E] bg-zinc-900 select-none touch-none cursor-ew-resize"
                >
                  {/* AFTER image (full base) */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={signedUrls[afterPhoto.id]}
                    alt="Después"
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  />

                  {/* BEFORE image (clipped by slider) */}
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={signedUrls[beforePhoto.id]}
                      alt="Antes"
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  {/* Vertical Gold Divider + Drag Handle */}
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#E6C76B] shadow"
                    style={{ left: `${sliderPct}%` }}
                  >
                    <div className="absolute top-1/2 -left-4 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#E6C76B] bg-[#0B0C0E]/90 text-[11px] font-black text-[#E6C76B] shadow-lg">
                      ⇄
                    </div>
                  </div>

                  {/* Corner labels */}
                  <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-zinc-950/80 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                    ANTES · {beforePhoto.taken_at}
                    {beforePhoto.weight_kg != null
                      ? ` · ${formatWeight(beforePhoto.weight_kg, weightUnit)}`
                      : ""}
                  </div>
                  <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-lg bg-[#E6C76B] px-2 py-1 text-[10px] font-black text-[#0B0C0E] shadow">
                    DESPUÉS · {afterPhoto.taken_at}
                    {afterPhoto.weight_kg != null
                      ? ` · ${formatWeight(afterPhoto.weight_kg, weightUnit)}`
                      : ""}
                  </div>

                  {/* Bottom delta pill */}
                  {(daysDiff > 0 || weightDeltaKg !== null) && (
                    <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-[#0B0C0E]/85 px-3 py-1 text-[10px] font-bold text-[#F4F2ED] backdrop-blur-sm whitespace-nowrap">
                      {daysDiff > 0 ? `${daysDiff} días de diferencia` : "Mismo día"}
                      {weightDeltaKg !== null
                        ? ` · ${weightDeltaKg > 0 ? "+" : ""}${formatWeight(Math.abs(weightDeltaKg), weightUnit)}`
                        : ""}
                    </div>
                  )}
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPct}
                  onChange={(e) => setSliderPct(Number(e.target.value))}
                  aria-label="Deslizar comparación antes y después"
                  className="w-full accent-[#E6C76B]"
                />
              </div>
            );
          })()}

        {/* Photo Upload Form (Student only) */}
        {!readOnly && (
          <form
            onSubmit={handleUploadPhoto}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3"
          >
            <input
              type="date"
              value={photoDate}
              onChange={(e) => setPhotoDate(e.target.value)}
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
            <select
              value={pose}
              onChange={(e) => setPose(e.target.value as PhotoPose)}
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            >
              <option value="frente">Pose: Frente</option>
              <option value="perfil">Pose: Perfil</option>
              <option value="espalda">Pose: Espalda</option>
            </select>
            <input
              type="number"
              step="0.1"
              value={photoWeight}
              onChange={(e) => setPhotoWeight(e.target.value)}
              placeholder={`Peso (${weightUnit}) opcional`}
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
            <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-500/50 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20">
              <Upload className="h-3.5 w-3.5" />
              <span className="truncate">
                {photoFile ? photoFile.name : "Elegir foto"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              />
            </label>

            {photoFile && (
              <button
                type="submit"
                disabled={uploadingPhoto}
                className="sm:col-span-4 rounded-xl bg-emerald-500 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
              >
                {uploadingPhoto
                  ? "Subiendo foto privada..."
                  : "Subir foto de progreso"}
              </button>
            )}
          </form>
        )}

        {/* Photo gallery thumbnails */}
        {photos.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {photos.map((p) => (
              <div
                key={p.id}
                className="group relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
              >
                {signedUrls[p.id] ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={signedUrls[p.id]}
                    alt={`${p.taken_at} ${p.pose}`}
                    className="aspect-[3/4] w-full object-cover"
                  />
                ) : (
                  <div className="aspect-[3/4] flex items-center justify-center text-[10px] text-zinc-500">
                    Cargando...
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-1.5 text-[10px] text-white">
                  <p className="font-bold">{p.taken_at}</p>
                  <p className="text-zinc-300">{POSE_LABELS[p.pose]}</p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleDeletePhoto(p)}
                    className="absolute right-1.5 top-1.5 rounded-md bg-black/70 p-1 text-zinc-300 opacity-80 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* BODY MEASUREMENTS (cm / in) */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Ruler className="h-5 w-5 text-emerald-400" />
          <div>
            <h3 className="text-sm font-bold text-white">
              Medidas corporales ({lengthUnit})
            </h3>
            <p className="text-xs text-zinc-400">
              Clave para ver recomposición corporal (cintura, brazo, pecho,
              muslo)
            </p>
          </div>
        </div>

        {/* Latest measurements with delta */}
        {latestM && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {(
              [
                ["Cintura", latestM.waist_cm, prevM?.waist_cm],
                ["Cadera", latestM.hip_cm, prevM?.hip_cm],
                ["Pecho", latestM.chest_cm, prevM?.chest_cm],
                ["Brazo", latestM.arm_cm, prevM?.arm_cm],
                ["Muslo", latestM.thigh_cm, prevM?.thigh_cm],
                ["Pantorrilla", latestM.calf_cm, prevM?.calf_cm],
              ] as const
            ).map(([label, curr, prev]) => {
              const delta =
                curr != null && prev != null
                  ? Math.round((curr - prev) * 10) / 10
                  : null;
              return (
                <div
                  key={label}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5"
                >
                  <p className="text-[10px] uppercase text-zinc-400">{label}</p>
                  <p className="mt-1 text-sm font-bold text-white">
                    {curr != null ? cmToDisplay(curr, weightUnit) : "—"}
                  </p>
                  {delta !== null && delta !== 0 && (
                    <p
                      className={`text-[10px] font-semibold ${
                        label === "Cintura"
                          ? delta < 0
                            ? "text-amber-300"
                            : "text-zinc-400"
                          : delta > 0
                            ? "text-amber-300"
                            : "text-zinc-400"
                      }`}
                    >
                      {delta > 0 ? `+${delta}` : delta} cm
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* New measurement form (Student only) */}
        {!readOnly && (
          <form onSubmit={handleSaveMeasurement} className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <input
                type="date"
                value={mDate}
                onChange={(e) => setMDate(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Cintura (${lengthUnit})`}
                value={waist}
                onChange={(e) => setWaist(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Cadera (${lengthUnit})`}
                value={hip}
                onChange={(e) => setHip(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Pecho (${lengthUnit})`}
                value={chest}
                onChange={(e) => setChest(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Brazo (${lengthUnit})`}
                value={arm}
                onChange={(e) => setArm(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Muslo (${lengthUnit})`}
                value={thigh}
                onChange={(e) => setThigh(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                placeholder={`Pantorrilla (${lengthUnit})`}
                value={calf}
                onChange={(e) => setCalf(e.target.value)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={savingM}
                className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
              >
                {savingM ? "Guardando..." : "Guardar medidas"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
