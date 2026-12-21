"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, LogOut, UserCheck, Users } from "lucide-react";
import type { Profile } from "@/types/database";

interface AppShellProps {
  profile: Profile;
  onSignOut: () => void;
  children: React.ReactNode;
}

export function AppShell({ profile, onSignOut, children }: AppShellProps) {
  const pathname = usePathname();
  const isTrainer = profile.role === "entrenador";

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 pb-safe">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-white text-sm sm:text-base">
                  GymTracker
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide border ${
                    isTrainer
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  }`}
                >
                  {isTrainer ? "Entrenador" : "Alumno"}
                </span>
              </div>
              <p className="truncate text-xs text-zinc-400">
                {profile.full_name || profile.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
              onClick={onSignOut}
              title="Cerrar sesión"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">{children}</main>
    </div>
  );
}
