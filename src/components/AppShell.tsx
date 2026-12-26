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
  UserCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile, WeightUnit } from "@/types/database";

interface AppShellProps {
  profile: Profile;
  onSignOut: () => void;
  onChangeUnit?: (unit: WeightUnit) => void;
  onEditOnboarding?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  onSignOut,
  onChangeUnit,
  onEditOnboarding,
  children,
}: AppShellProps) {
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
      <header className="sticky top-0 z-30 pt-safe border-b border-white/10 bg-[#07090f]/82 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 sm:px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-[#07090F]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-hypro-mark.png"
                alt="HYPRO ULTRA"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap font-black tracking-tight text-white text-sm sm:text-base">
                  HYPRO <span className="text-amber-400">ULTRA</span>
                </span>
                <span
                  className={`hidden sm:inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide border ${
                    isAdmin
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                      : isTrainer
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  }`}
                >
                  {isAdmin ? "Admin" : isTrainer ? "Entrenador" : "Alumno"}
                </span>
              </div>
              <p className="truncate text-[11px] sm:text-xs text-zinc-400">
                {profile.full_name || profile.email}
                <span className="sm:hidden text-zinc-500">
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
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  pathname.startsWith("/admin")
                    ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                    : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            )}

            {isTrainer && (
              <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
                <Link
                  href="/entrenador"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                    pathname.startsWith("/entrenador")
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Panel</span>
                </Link>
                <Link
                  href="/alumno"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                    pathname.startsWith("/alumno")
                      ? "bg-sky-500/20 text-sky-300"
                      : "text-zinc-400 hover:text-zinc-200"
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
              title="Configuración (Unidades, Perfil y Clave)"
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition"
            >
              <Settings className="h-3.5 w-3.5 text-amber-400" />
              {onChangeUnit && (
                <span className="uppercase">{profile.weight_unit}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              title="Cerrar sesión"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 sm:px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition"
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
                <p className="text-xs font-semibold text-zinc-300">
                  Unidad de peso preferida
                </p>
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
