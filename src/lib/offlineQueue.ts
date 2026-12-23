import { createClient } from "@/lib/supabase/client";
import type { SessionType, WorkoutLog } from "@/types/database";

const STORAGE_KEY = "gymtracker_offline_workout_queue_v1";

export interface QueuedWorkoutLog {
  localId: string;
  student_id: string;
  routine_id: string | null;
  block_id: string | null;
  block_exercise_id: string | null;
  exercise_id: string | null;
  exercise_name: string;
  session_type: SessionType | null;
  workout_session_id: string;
  round_number: number;
  weight_kg: number;
  reps_completed: number;
  rpe: number | null;
  notes: string | null;
  completed: boolean;
  performed_at: string;
}

export function readOfflineQueue(): QueuedWorkoutLog[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedWorkoutLog[]) : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(items: QueuedWorkoutLog[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function enqueueOfflineLog(item: QueuedWorkoutLog): QueuedWorkoutLog[] {
  const current = readOfflineQueue();
  const next = [...current, item];
  writeOfflineQueue(next);
  return next;
}

export function removeOfflineLog(localId: string): QueuedWorkoutLog[] {
  const current = readOfflineQueue();
  const next = current.filter((item) => item.localId !== localId);
  writeOfflineQueue(next);
  return next;
}

export async function flushOfflineQueue(): Promise<{
  syncedLogs: WorkoutLog[];
  remaining: QueuedWorkoutLog[];
}> {
  const queue = readOfflineQueue();
  if (queue.length === 0) return { syncedLogs: [], remaining: [] };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { syncedLogs: [], remaining: queue };
  }

  const supabase = createClient();
  const syncedLogs: WorkoutLog[] = [];
  const remaining: QueuedWorkoutLog[] = [];

  for (const item of queue) {
    try {
      const { localId: _unused, ...dbRow } = item;
      void _unused;
      const { data, error } = await supabase
        .from("workout_logs")
        .insert(dbRow)
        .select("*")
        .single();

      if (error) {
        remaining.push(item);
      } else if (data) {
        syncedLogs.push(data as WorkoutLog);
      }
    } catch {
      remaining.push(item);
    }
  }

  writeOfflineQueue(remaining);
  return { syncedLogs, remaining };
}
