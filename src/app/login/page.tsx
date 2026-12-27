"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Mail, User, UserCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [invitedByTrainerId, setInvitedByTrainerId] = useState<string | null>(
    null
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trainerParam = params.get("trainer");
    if (trainerParam) {
      setInvitedByTrainerId(trainerParam);
      setMode("signup");
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    try {
      const supabase = createClient();

      if (mode === "signup") {
        const cleanRaw = email.trim();
        const normalizedSlug = cleanRaw
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]/g, "");
        const resolvedSignupEmail = cleanRaw.includes("@")
          ? cleanRaw.toLowerCase()
          : `${normalizedSlug}@gymtracker.app`;
        const resolvedSignupPassword =
          password.trim() === "1234" ? "123456" : password;

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: resolvedSignupEmail,
          password: resolvedSignupPassword,
          options: {
            data: {
              full_name: fullName.trim() || cleanRaw.toUpperCase(),
              ...(invitedByTrainerId
                ? { invited_by_trainer_id: invitedByTrainerId }
                : {}),
            },
          },
        });
        if (signUpErr) throw signUpErr;

        if (!data.session) {
          setInfo(
            "Cuenta creada. Revisa tu correo para confirmar tu cuenta y luego inicia sesión."
          );
          setMode("login");
          return;
        }
      } else {
        const rawTrimmed = email.trim();
        const normalizedId = rawTrimmed
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        const isNameLogin = !rawTrimmed.includes("@");
        const isLegacyTestAlias =
          normalizedId === "entrenador" || normalizedId === "alumno";
        const resolvedEmail = isNameLogin
          ? `${normalizedId.replace(/\s+/g, "")}@gymtracker.app`
          : rawTrimmed.toLowerCase();
        const trimmedPw = password.trim();
        const resolvedPassword =
          trimmedPw === "1234"
            ? "123456"
            : isLegacyTestAlias && trimmedPw === "admin"
              ? "admin123"
              : password;

        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: resolvedEmail,
          password: resolvedPassword,
        });
        if (signInErr) throw signInErr;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();

        router.replace(
          profile?.role === "admin"
            ? "/admin"
            : profile?.role === "entrenador"
              ? "/entrenador"
              : "/alumno"
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo iniciar sesión"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-transparent px-5 pt-safe-page pb-safe-page">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="h-20 w-20 overflow-hidden rounded-2xl border border-[#3A352E] bg-[#131519] p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.65)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-hypro-mark.png"
              alt="HYPRO ULTRA"
              className="h-full w-full rounded-xl object-cover"
            />
          </div>
          <div>
            <h1 className="font-display text-3xl font-extrabold tracking-wider uppercase text-[#F4F2ED] leading-none">
              HYPRO <span className="text-[#E6C76B]">ULTRA</span>
            </h1>
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#A2A8B4]">
              Club Privado de Entrenamiento · Avila Spa
            </p>
          </div>
        </div>

        {invitedByTrainerId && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-[#E6C76B]/40 bg-[#E6C76B]/10 px-4 py-3 text-xs text-[#F7E8B8]">
            <UserCheck className="h-4 w-4 shrink-0 text-[#E6C76B]" />
            <span>
              Llegaste por <strong>enlace de invitación</strong>: al crear tu
              cuenta quedarás vinculado automáticamente a tu entrenador.
            </span>
          </div>
        )}

        <div className="luxury-card rounded-3xl p-6 shadow-xl space-y-5">
          <div className="grid grid-cols-2 rounded-full border border-[#24272E] bg-[#0B0C0E] p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-full py-2 font-bold transition ${
                mode === "login"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-[#F4F2ED]"
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`rounded-full py-2 font-bold transition ${
                mode === "signup"
                  ? "bg-[#E6C76B] text-[#0B0C0E]"
                  : "text-[#A2A8B4] hover:text-[#F4F2ED]"
              }`}
            >
              Crear cuenta
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D1D4DC]">
                  Nombre completo
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737A8A]" />
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej: Andrés Pereira"
                    className="w-full rounded-xl border border-[#24272E] bg-[#0B0C0E] pl-10 pr-3.5 py-3 text-sm text-[#F4F2ED] outline-none focus:border-[#E6C76B]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D1D4DC]">
                {mode === "login"
                  ? "Nombre de usuario o correo (mayúscula o minúscula)"
                  : "Nombre de usuario o correo electrónico"}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737A8A]" />
                <input
                  required
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    mode === "login"
                      ? "Ej: RUBEN, MANUEL, ANDRES..."
                      : "Ej: tu@correo.com"
                  }
                  className="w-full rounded-xl border border-[#24272E] bg-[#0B0C0E] pl-10 pr-3.5 py-3 text-sm text-[#F4F2ED] outline-none focus:border-[#E6C76B]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D1D4DC]">
                Clave / Contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737A8A]" />
                <input
                  required
                  minLength={mode === "signup" ? 4 : 1}
                  type="password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "login"
                      ? "Clave (ej: 1234)"
                      : "Mínimo 4 dígitos (ej: 1234)"
                  }
                  className="w-full rounded-xl border border-[#24272E] bg-[#0B0C0E] pl-10 pr-3.5 py-3 text-sm text-[#F4F2ED] outline-none focus:border-[#E6C76B]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#E6C76B] py-3 text-sm font-bold text-[#0B0C0E] hover:bg-[#F0D98E] disabled:opacity-60 transition"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {mode === "login"
                  ? "Entrar a HYPRO ULTRA"
                  : "Crear mi cuenta"}
              </span>
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
