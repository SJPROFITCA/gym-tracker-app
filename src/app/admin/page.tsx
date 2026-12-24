"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  KeyRound,
  Loader2,
  MapPin,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useProfile } from "@/lib/useProfile";
import { EXPERIENCE_LEVEL_LABELS, STUDENT_SEX_LABELS } from "@/lib/labels";
import { AppShell } from "@/components/AppShell";
import type {
  ExperienceLevel,
  StudentSex,
  TrainingMode,
  UserRole,
} from "@/types/database";

interface AdminUserRow {
  id: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  trainer_id: string | null;
  trainer_name: string | null;
  age: number | null;
  sex: StudentSex | null;
  experience_level: ExperienceLevel | null;
  gym_name: string | null;
  training_mode: TrainingMode;
  onboarding_completed: boolean;
  created_at: string;
  routines_count: number;
  logs_count: number;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { profile, loading: authLoading, signOut } = useProfile();

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | UserRole>("all");
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Create new user (Trainer or Student)
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<"entrenador" | "alumno">("entrenador");
  const [newPin, setNewPin] = useState("1234");
  const [newTrainerId, setNewTrainerId] = useState("");
  const [creating, setCreating] = useState(false);

  // Reset password modal
  const [pwTarget, setPwTarget] = useState<AdminUserRow | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [resettingPw, setResettingPw] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && profile && profile.role !== "admin") {
      router.replace(
        profile.role === "entrenador" ? "/entrenador" : "/alumno"
      );
    }
  }, [authLoading, profile, router]);

  function flash(type: "ok" | "err", text: string) {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }

  const loadUsers = useCallback(async () => {
    if (!profile || profile.role !== "admin") return;
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_list_users");
      if (error) throw error;
      const res = data as {
        ok: boolean;
        error?: string;
        users?: AdminUserRow[];
      };
      if (!res.ok) {
        flash("err", res.error || "No se pudo cargar la lista de cuentas.");
      } else {
        setUsers(res.users || []);
      }
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Error cargando cuentas");
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const trainers = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === "entrenador" &&
          u.email !== "entrenador@gymtracker.app"
      ),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (
        q &&
        !u.full_name.toLowerCase().includes(q) &&
        !(u.email || "").toLowerCase().includes(q) &&
        !(u.gym_name || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [users, query, roleFilter]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_create_user", {
        p_name: newName.trim(),
        p_role: newRole,
        p_pin: newPin.trim() || "1234",
        p_trainer_id:
          newRole === "alumno" && newTrainerId ? newTrainerId : null,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; full_name?: string };
      if (!res.ok) {
        flash("err", res.error || "No se pudo crear la cuenta.");
        return;
      }
      setNewName("");
      setNewPin("1234");
      setShowCreate(false);
      await loadUsers();
      flash(
        "ok",
        `Cuenta ${res.full_name} (${newRole}) creada correctamente.`
      );
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Error creando cuenta");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteUser(target: AdminUserRow) {
    const ok = confirm(
      `¿Seguro que quieres BORRAR permanentemente la cuenta "${target.full_name}" (${target.role}) y todos sus datos? Esta acción no se puede deshacer.`
    );
    if (!ok) return;
    setDeletingId(target.id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_delete_user", {
        p_user_id: target.id,
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) {
        flash("err", res.error || "No se pudo borrar la cuenta.");
        return;
      }
      await loadUsers();
      flash("ok", `Cuenta "${target.full_name}" eliminada permanentemente.`);
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Error al eliminar");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwTarget || !resetPw.trim()) return;
    setResettingPw(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_reset_user_password", {
        p_user_id: pwTarget.id,
        p_new_password: resetPw.trim(),
      });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string };
      if (!res.ok) {
        flash("err", res.error || "No se pudo cambiar la clave.");
        return;
      }
      flash(
        "ok",
        `Clave de "${pwTarget.full_name}" actualizada correctamente.`
      );
      setPwTarget(null);
      setResetPw("");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Error cambiando clave");
    } finally {
      setResettingPw(false);
    }
  }

  if (authLoading || !profile || profile.role !== "admin") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      </div>
    );
  }

  const trainerCount = users.filter((u) => u.role === "entrenador").length;
  const studentCount = users.filter((u) => u.role === "alumno").length;

  return (
    <AppShell profile={profile} onSignOut={signOut}>
      <div className="space-y-5">
        {toast && (
          <div
            className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
              toast.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                : "border-rose-500/40 bg-rose-500/15 text-rose-200"
            }`}
          >
            {toast.type === "ok" && <Check className="h-4 w-4 shrink-0" />}
            <span>{toast.text}</span>
          </div>
        )}

        {/* Header & Stats */}
        <section className="rounded-2xl border border-amber-400/35 bg-zinc-900/70 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 text-amber-300">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-white">
                  Panel Administrador · HYPRO ULTRA
                </h1>
                <p className="text-xs text-zinc-400">
                  Gestiona cuentas, entrenadores, claves y elimina usuarios
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition"
            >
              <UserPlus className="h-4 w-4" />
              <span>+ Crear Entrenador / Alumno</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3">
              <p className="text-[10px] uppercase text-zinc-500">Total</p>
              <p className="mt-0.5 text-lg font-black text-white">
                {users.length}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3">
              <p className="text-[10px] uppercase text-zinc-500">Entrenadores</p>
              <p className="mt-0.5 text-lg font-black text-emerald-300">
                {trainerCount}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3">
              <p className="text-[10px] uppercase text-zinc-500">Alumnos</p>
              <p className="mt-0.5 text-lg font-black text-amber-300">
                {studentCount}
              </p>
            </div>
          </div>

          {/* Create User Form */}
          {showCreate && (
            <form
              onSubmit={handleCreateUser}
              className="rounded-2xl border border-amber-400/40 bg-zinc-950/90 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-amber-300">
                  Nueva cuenta (los entrenadores aparecerán automáticamente a
                  los alumnos)
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nombre (ej: CARLOS) o correo"
                  className="sm:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
                <select
                  value={newRole}
                  onChange={(e) =>
                    setNewRole(e.target.value as "entrenador" | "alumno")
                  }
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="entrenador">Entrenador</option>
                  <option value="alumno">Alumno</option>
                </select>
                <input
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Clave (ej: 1234)"
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
              </div>
              {newRole === "alumno" && trainers.length > 0 && (
                <select
                  value={newTrainerId}
                  onChange={(e) => setNewTrainerId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                >
                  <option value="">Por su cuenta (sin entrenador)</option>
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      Asignado a entrenador: {t.full_name}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
                >
                  {creating ? "Creando..." : "Crear cuenta"}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Search & Role Filters */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar cuenta por nombre o correo..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-9 pr-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1 text-xs">
            {(
              [
                ["all", "Todos"],
                ["entrenador", "Entrenadores"],
                ["alumno", "Alumnos"],
                ["admin", "Admin"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setRoleFilter(val)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  roleFilter === val
                    ? "bg-emerald-500 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Accounts List */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredUsers.map((u) => {
              const isSelf = u.id === profile.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Users className="h-4 w-4 text-zinc-500 shrink-0" />
                      <p className="text-sm font-bold text-white">
                        {u.full_name}
                      </p>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          u.role === "admin"
                            ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                            : u.role === "entrenador"
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border-sky-500/40 bg-sky-500/15 text-sky-300"
                        }`}
                      >
                        {u.role}
                      </span>
                      {u.role === "alumno" && u.training_mode === "solo" && (
                        <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-300">
                          Por su cuenta
                        </span>
                      )}
                      {u.trainer_name && (
                        <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-400">
                          Coach: {u.trainer_name}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span>{u.email}</span>
                      {u.age && <span>· {u.age} años</span>}
                      {u.sex && STUDENT_SEX_LABELS[u.sex] && (
                        <span>· {STUDENT_SEX_LABELS[u.sex].label}</span>
                      )}
                      {u.experience_level && (
                        <span className="text-amber-300 font-semibold">
                          · {EXPERIENCE_LEVEL_LABELS[u.experience_level]}
                        </span>
                      )}
                      {u.gym_name && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                          <MapPin className="h-2.5 w-2.5 shrink-0" />
                          <span>{u.gym_name}</span>
                        </span>
                      )}
                      <span>
                        · {u.routines_count} día(s) · {u.logs_count} serie(s)
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPwTarget(u);
                        setResetPw("");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-emerald-500/60 hover:text-white transition"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Clave</span>
                    </button>

                    {!isSelf && (
                      <button
                        type="button"
                        disabled={deletingId === u.id}
                        onClick={() => handleDeleteUser(u)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 transition"
                      >
                        {deletingId === u.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>Borrar</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reset Password Modal */}
      {pwTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPwTarget(null)}
        >
          <form
            onSubmit={handleResetPassword}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Cambiar clave de {pwTarget.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setPwTarget(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              type="text"
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              placeholder="Nueva clave (ej: 1234 o hola1234)"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPwTarget(null)}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={resettingPw}
                className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
              >
                {resettingPw ? "Guardando..." : "Guardar clave"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
