"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type {
  Profile,
  UiFeatures,
  WeeklyRingStyle,
  WeightUnit,
} from "@/types/database";
import { DEFAULT_UI_FEATURES } from "@/types/database";

function normalizeProfile(raw: Profile): Profile {
  const mergedFeatures: UiFeatures = {
    ...DEFAULT_UI_FEATURES,
    ...(raw.ui_features || {}),
  };
  return {
    ...raw,
    weight_unit: raw.weight_unit || "kg",
    history_access: raw.history_access || "full",
    weekly_goal_gym: raw.weekly_goal_gym ?? 5,
    weekly_goal_cardio: raw.weekly_goal_cardio ?? 3,
    weekly_goal_abs: raw.weekly_goal_abs ?? 2,
    weekly_ring_style: (raw.weekly_ring_style as WeeklyRingStyle) || "rings",
    ui_features: mergedFeatures,
  };
}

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
        setProfile(normalizeProfile(data as Profile));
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
        setProfile(normalizeProfile(data as Profile));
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

  const updateWeeklyPreferences = useCallback(
    async (patch: {
      weekly_goal_gym?: number;
      weekly_goal_cardio?: number;
      weekly_goal_abs?: number;
      weekly_ring_style?: WeeklyRingStyle;
    }) => {
      if (!profile) return;
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
      const supabase = createClient();
      await supabase.from("profiles").update(patch).eq("id", profile.id);
    },
    [profile]
  );

  const updatePersonalGoal = useCallback(
    async (patch: {
      personal_goal_title: string | null;
      personal_goal_date: string | null;
      personal_goal_start_date: string | null;
      personal_goal_target_weight_kg: number | null;
    }) => {
      if (!profile) return;
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
      const supabase = createClient();
      await supabase.from("profiles").update(patch).eq("id", profile.id);
    },
    [profile]
  );

  const updateUiFeatures = useCallback(
    async (patch: Partial<UiFeatures>) => {
      if (!profile) return;
      const next: UiFeatures = {
        ...DEFAULT_UI_FEATURES,
        ...(profile.ui_features || {}),
        ...patch,
      };
      setProfile((prev) => (prev ? { ...prev, ui_features: next } : prev));
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ ui_features: next })
        .eq("id", profile.id);
    },
    [profile]
  );

  const signOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }, [router]);

  return {
    profile,
    loading,
    error,
    refresh,
    updateWeightUnit,
    updateWeeklyPreferences,
    updatePersonalGoal,
    updateUiFeatures,
    signOut,
  };
}
