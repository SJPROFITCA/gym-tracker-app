"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Profile, WeightUnit } from "@/types/database";

export function useProfile(options?: { requireAuth?: boolean }) {
  const requireAuth = options?.requireAuth ?? true;
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setProfile(null);
        setLoading(false);
        if (requireAuth) router.replace("/login");
        return;
      }

      const { data, error: profileErr } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (profileErr) {
        setError(profileErr.message);
        setProfile(null);
      } else {
        setProfile({
          ...(data as Profile),
          weight_unit: (data as Profile).weight_unit || "kg",
          history_access: (data as Profile).history_access || "full",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar sesión");
    } finally {
      setLoading(false);
    }
  }, [requireAuth, router]);

  const refreshSilent = useCallback(async () => {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      if (data) {
        setProfile({
          ...(data as Profile),
          weight_unit: (data as Profile).weight_unit || "kg",
          history_access: (data as Profile).history_access || "full",
        });
      }
    } catch {
      // ignore silent refresh failures
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refreshSilent();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshSilent]);

  const updateWeightUnit = useCallback(
    async (unit: WeightUnit) => {
      if (!profile || profile.weight_unit === unit) return;
      setProfile((prev) => (prev ? { ...prev, weight_unit: unit } : prev));
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ weight_unit: unit })
        .eq("id", profile.id);
    },
    [profile]
  );

  const signOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }, [router]);

  return { profile, loading, error, refresh, updateWeightUnit, signOut };
}
