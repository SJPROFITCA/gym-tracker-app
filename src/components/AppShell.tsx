"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Settings, UserCheck, Users, X } from "lucide-react";
import type { Profile, WeightUnit } from "@/types/database";

interface AppShellProps {
  profile: Profile;
  onSignOut: () => void;
  onChangeUnit?: (unit: WeightUnit) => void;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  onSignOut,
  onChangeUnit,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const isTrainer = profile.role === "entrenador";
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 pb-safe">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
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
                    isTrainer
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  }`}
                >
                  {isTrainer ? "Entrenador" : "Alumno"}
                </span>
              </div>
              <p className="truncate text-[11px] sm:text-xs text-zinc-400">
                {profile.full_name || profile.email}
                <span className="sm:hidden text-zinc-500">
                  {" "}
                  · {isTrainer ? "Coach" : "Alumno"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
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

            {onChangeUnit && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="Configuración (Kilos / Libras)"
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition"
              >
                <Settings className="h-3.5 w-3.5 text-amber-400" />
                <span className="uppercase">{profile.weight_unit}</span>
              </button>
            )}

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

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">{children}</main>

      {/* Settings Modal (kg / lb) */}
      {settingsOpen && onChangeUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl"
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

            <div className="space-y-2">
              <p className="text-xs font-semibold text-zinc-300">
                Unidad de peso preferida
              </p>
              <p className="text-[11px] text-zinc-400">
                Se aplica en el Modo Gym, gráficos, récords y calculadora de
                discos. Tus datos se guardan normalizados para nunca perder
                historial al cambiar.
              </p>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {(
                  [
                    ["kg", "Kilogramos (kg)", "Barra 20 kg · pasos 2.5"],
                    ["lb", "Libras (lb)", "Barra 45 lb · pasos 5"],
                  ] as const
                ).map(([unit, label, desc]) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => {
                      onChangeUnit(unit);
                      setSettingsOpen(false);
                    }}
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
          </div>
        </div>
      )}
    </div>
  );
}
