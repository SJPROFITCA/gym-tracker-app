"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Check,
  KeyRound,
  LogOut,
  Settings,
  Shield,
  SlidersHorizontal,
  UserCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_UI_FEATURES,
  type Profile,
  type UiFeatures,
  type WeightUnit,
} from "@/types/database";

const OPTIONAL_FEATURE_ITEMS: {
  key: keyof UiFeatures;
  title: string;
  desc: string;
}[] = [
  {
    key: "body_map_3modes",
    title: "Mapa corporal 3 modos + mini mapa por Día",
    desc: "Volumen, recuperación, sin entrenar y silueta en cada Día",
  },
  {
    key: "plate_calculator",
    title: "Calculadora de discos en barra",
    desc: "Muestra qué discos cargar en cada lado (kg / lb)",
  },
  {
    key: "photo_compare_slider",
    title: "Comparador Antes / Después en fotos",
    desc: "Cortinilla deslizable para comparar tu progreso físico",
  },
  {
    key: "visual_muscle_picker",
    title: "Buscador visual tocando el músculo",
    desc: "Toca la silueta del cuerpo para filtrar ejercicios 3D",
  },
  {
    key: "strength_metrics_pro",
    title: "Fuerza % peso corporal y toneladas totales",
    desc: "Múltiplo de tu peso en top lifts y volumen histórico",
  },
];

interface AppShellProps {
  profile: Profile;
  onSignOut: () => void;
  onChangeUnit?: (unit: WeightUnit) => void;
  onUpdateUiFeatures?: (patch: Partial<UiFeatures>) => void;
  onEditOnboarding?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  onSignOut,
  onChangeUnit,
  onUpdateUiFeatures,
  onEditOnboarding,
  children,
}: AppShellProps) {
  const activeUiFeatures: UiFeatures = {
    ...DEFAULT_UI_FEATURES,
    ...(profile.ui_features || {}),
  };
  const enabledFeaturesCount = OPTIONAL_FEATURE_ITEMS.filter(
    (f) => activeUiFeatures[f.key]
  ).length;
  const pathname = usePathname();
  const isTrainer = profile.role === "entrenador";
  const isAdmin = profile.role === "admin";
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Change password state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newPassword.trim();
    if (trimmed !== confirmPassword.trim()) {
      setPwMsg({ type: "err", text: "Las contraseñas no coinciden." });
      return;
    }
    if (trimmed !== "1234" && trimmed.length < 6) {
      setPwMsg({
        type: "err",
        text: "Usa la clave rápida 1234 o una clave de mínimo 6 caracteres.",
      });
      return;
    }

    setChangingPw(true);
    setPwMsg(null);
    try {
      const supabase = createClient();
      const effectivePw = trimmed === "1234" ? "123456" : trimmed;
      const { error } = await supabase.auth.updateUser({
        password: effectivePw,
      });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setPwMsg({
        type: "ok",
        text: "Contraseña actualizada correctamente.",
      });
    } catch (err) {
      setPwMsg({
        type: "err",
        text:
          err instanceof Error ? err.message : "No se pudo cambiar la clave.",
      });
    } finally {
      setChangingPw(false);
    }
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-transparent text-zinc-100 pb-safe">
      <header className="sticky top-0 z-30 pt-safe border-b border-[#24272E] bg-[#0B0C0E]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[#3A352E] bg-[#131519]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-hypro-mark.png"
                alt="HYPRO ULTRA"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display whitespace-nowrap font-extrabold tracking-wider uppercase text-[#F4F2ED] text-lg sm:text-xl leading-none">
                  HYPRO <span className="text-[#E6C76B]">ULTRA</span>
                </span>
                <span
                  className={`hidden sm:inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide border ${
                    isAdmin
                      ? "border-[#E6C76B]/50 bg-[#E6C76B]/12 text-[#E6C76B]"
                      : isTrainer
                        ? "border-[#E6C76B]/40 bg-[#E6C76B]/10 text-[#E6C76B]"
                        : "border-[#2E323B] bg-[#131519] text-[#A2A8B4]"
                  }`}
                >
                  {isAdmin ? "Admin" : isTrainer ? "Entrenador" : "Alumno"}
                </span>
              </div>
              <p className="truncate text-[11px] sm:text-xs text-[#A2A8B4] mt-0.5">
                {profile.full_name || profile.email}
                <span className="sm:hidden text-[#E6C76B]/85">
                  {" "}
                  · {isAdmin ? "Admin" : isTrainer ? "Coach" : "Alumno"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {isAdmin && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  pathname.startsWith("/admin")
                    ? "border-[#E6C76B]/60 bg-[#E6C76B]/15 text-[#E6C76B]"
                    : "border-[#2E323B] bg-[#131519] text-[#A2A8B4] hover:text-[#F4F2ED]"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}

            {isTrainer && (
              <div className="inline-flex rounded-full border border-[#24272E] bg-[#131519] p-0.5 text-xs">
                <Link
                  href="/entrenador"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-semibold transition ${
                    pathname.startsWith("/entrenador")
                      ? "bg-[#E6C76B] text-[#0B0C0E]"
                      : "text-[#A2A8B4] hover:text-[#F4F2ED]"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Panel</span>
                </Link>
                <Link
                  href="/alumno"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 font-semibold transition ${
                    pathname.startsWith("/alumno")
                      ? "bg-[#E6C76B] text-[#0B0C0E]"
                      : "text-[#A2A8B4] hover:text-[#F4F2ED]"
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Modo Gym</span>
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setPwMsg(null);
                setSettingsOpen(true);
              }}
              title="Configuración (Opciones, Perfil y Clave)"
              className="inline-flex items-center justify-center rounded-full border border-[#2E323B] bg-[#131519] p-2 text-xs font-semibold text-[#F4F2ED] hover:border-[#E6C76B]/50 transition"
            >
              <Settings className="h-3.5 w-3.5 text-[#E6C76B]" />
            </button>

            <button
              type="button"
              onClick={onSignOut}
              title="Cerrar sesión"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#2E323B] bg-[#131519] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#A2A8B4] hover:border-[#3A352E] hover:text-[#F4F2ED] transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 sm:px-4 pt-4 pb-8">
        {children}
      </main>

      {/* Settings Modal (kg/lb, Student Profile/Trainer, Change Password) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 pt-safe p-0 sm:p-4 backdrop-blur-sm"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 p-5 pb-safe-page space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-emerald-400" />
                <h2 className="text-base font-bold text-white">Configuración</h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {onChangeUnit && (
              <div className="space-y-2">
                <div>
                  <p className="text-xs font-semibold text-zinc-300">
                    Unidad en gráficos de Progreso y Salud
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    En cada ejercicio de Modo Gym eliges kg o lb según la máquina.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      ["kg", "Kilogramos (kg)", "Barra 20 kg · pasos 2.5"],
                      ["lb", "Libras (lb)", "Barra 45 lb · pasos 5"],
                    ] as const
                  ).map(([unit, label, desc]) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => onChangeUnit(unit)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        profile.weight_unit === unit
                          ? "border-emerald-500 bg-emerald-500/15"
                          : "border-zinc-800 bg-zinc-900 hover:border-zinc-700"
                      }`}
                    >
                      <p className="text-sm font-bold text-white">{label}</p>
                      <p className="mt-0.5 text-[10px] text-zinc-400">{desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onUpdateUiFeatures && (
              <div className="space-y-2.5 border-t border-zinc-800 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#E6C76B]" />
                    <p className="text-xs font-semibold text-zinc-200">
                      Vistas opcionales
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        enabledFeaturesCount === 0
                          ? "border-zinc-700 bg-zinc-900 text-zinc-400"
                          : "border-[#E6C76B]/50 bg-[#E6C76B]/15 text-[#E6C76B]"
                      }`}
                    >
                      {enabledFeaturesCount === 0
                        ? "Modo Básico"
                        : `${enabledFeaturesCount}/5 activas`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const turnAllOn = enabledFeaturesCount < 5;
                        onUpdateUiFeatures({
                          body_map_3modes: turnAllOn,
                          plate_calculator: turnAllOn,
                          photo_compare_slider: turnAllOn,
                          visual_muscle_picker: turnAllOn,
                          strength_metrics_pro: turnAllOn,
                        });
                      }}
                      className="text-[10px] font-semibold text-[#E6C76B] hover:underline"
                    >
                      {enabledFeaturesCount < 5 ? "Activar todas" : "Solo básico"}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 leading-snug">
                  Marca con visto bueno lo que quieras ver; si lo dejas sin marcar,
                  la app queda en <strong>Modo Básico</strong> limpio.
                </p>
                <div className="space-y-1.5">
                  {OPTIONAL_FEATURE_ITEMS.map((item) => {
                    const checked = activeUiFeatures[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() =>
                          onUpdateUiFeatures({ [item.key]: !checked })
                        }
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${
                          checked
                            ? "border-[#E6C76B]/60 bg-[#E6C76B]/10"
                            : "border-zinc-800/90 bg-zinc-900/70 hover:border-zinc-700"
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-[#E6C76B] bg-[#E6C76B] text-[#0B0C0E]"
                              : "border-zinc-600 bg-zinc-950 text-transparent"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#F4F2ED] leading-tight">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-[10px] text-zinc-400 leading-tight">
                            {item.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {profile.role === "alumno" && onEditOnboarding && (
              <div className="space-y-2 border-t border-zinc-800 pt-4">
                <p className="text-xs font-semibold text-zinc-300">
                  Mi ficha y modalidad de entrenamiento
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    onEditOnboarding();
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900 px-3.5 py-3 text-left text-xs font-semibold text-zinc-200 hover:border-amber-400/50 transition"
                >
                  <span className="inline-flex items-center gap-2">
                    <UserCog className="h-4 w-4 text-amber-400" />
                    <span>
                      Editar edad, sexo, nivel o entrenador / por mi cuenta
                    </span>
                  </span>
                </button>
              </div>
            )}

            {/* Change password */}
            <form
              onSubmit={handleChangePassword}
              className="space-y-2.5 border-t border-zinc-800 pt-4"
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                <span>Cambiar mi clave de acceso</span>
              </p>

              {pwMsg && (
                <div
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs ${
                    pwMsg.type === "ok"
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                  }`}
                >
                  {pwMsg.type === "ok" && <Check className="h-3.5 w-3.5" />}
                  <span>{pwMsg.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  required
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nueva clave (mín. 6 o 1234)"
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                />
                <input
                  required
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirmar nueva clave"
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={changingPw}
                className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
              >
                {changingPw ? "Guardando clave..." : "Guardar nueva clave"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
