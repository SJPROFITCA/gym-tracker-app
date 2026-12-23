"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Dumbbell,
  Loader2,
  Smartphone,
  Users,
} from "lucide-react";
import { useProfile } from "@/lib/useProfile";

export default function Home() {
  const router = useRouter();
  const { profile, loading } = useProfile({ requireAuth: false });

  useEffect(() => {
    if (!loading && profile) {
      router.replace(
        profile.role === "admin"
          ? "/admin"
          : profile.role === "entrenador"
            ? "/entrenador"
            : "/alumno"
      );
    }
  }, [loading, profile, router]);

  if (loading || profile) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950">
        <div className="flex items-center gap-2.5 text-sm text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
          <span>Cargando HYPRO ULTRA...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-3xl space-y-8">
        <header className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-zinc-800 bg-[#07090F] shadow-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-hypro.png"
                alt="HYPRO ULTRA"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold text-amber-300">
                <Dumbbell className="h-3.5 w-3.5 text-amber-400" />
                <span>PWA Instalable · 515 ejercicios precargados</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                HYPRO <span className="text-amber-400">ULTRA</span>
              </h1>
            </div>
          </div>
          <p className="text-zinc-400 text-base sm:text-lg max-w-2xl leading-relaxed">
            Seguimiento de rutinas por circuitos y vueltas, progresión de cargas por
            ejercicio y métricas de salud unificadas desde Apple Health.
          </p>

          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-white hover:bg-emerald-400 transition"
            >
              <span>Iniciar sesión o crear cuenta</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold text-white">Panel Entrenador</h2>
                <p className="text-xs text-zinc-400">Rol: entrenador</p>
              </div>
            </div>
            <ul className="space-y-2 text-sm text-zinc-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Rutinas por día (carga alta, baja o técnica)</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Circuitos con 515 ejercicios + fotos/GIFs propios</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Gráficos de cargas y balanza por alumno</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold text-white">Modo Alumno (Gym)</h2>
                <p className="text-xs text-zinc-400">Rol: alumno</p>
              </div>
            </div>
            <ul className="space-y-2 text-sm text-zinc-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-sky-400 shrink-0" />
                <span>Peso precargado de la última sesión en tarjetas grandes</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-sky-400 shrink-0" />
                <span>Check rápido con avance automático de vuelta</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-sky-400 shrink-0" />
                <span>Sincronización con Apple Health (Watch + Xiaomi)</span>
              </li>
            </ul>
          </div>
        </section>

        <footer className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-4 flex items-center gap-3 text-xs sm:text-sm text-zinc-400">
          <Smartphone className="h-5 w-5 text-zinc-300 shrink-0" />
          <p>
            <strong className="text-zinc-200">Instalar en iPhone:</strong> abre la URL
            desplegada desde Safari, toca <span className="text-zinc-200">Compartir</span>{" "}
            y selecciona <span className="text-zinc-200">Agregar a pantalla de inicio</span>.
          </p>
        </footer>
      </div>
    </main>
  );
}
