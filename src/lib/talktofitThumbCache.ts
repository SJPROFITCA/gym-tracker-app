import { ExercisePlayer, type Sex } from "@/lib/talktofit3d";
import { TALKTOFIT_DATA_URL } from "@/components/TalktoFit3DPlayer";

const STORAGE_PREFIX = "hypro_3d_thumb_v1:";
const memCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

interface QueueJob {
  key: string;
  clipId: string;
  sex: Sex;
  shares: number[];
  resolve: (url: string | null) => void;
}

const queue: QueueJob[] = [];
let processing = false;
let sharedPlayer: ExercisePlayer | null = null;
let webglUnavailable = false;

function getCacheKey(clipId: string, sex: Sex): string {
  return `${clipId}:${sex}`;
}

export function getCached3DThumb(clipId: string, sex: Sex): string | null {
  const key = getCacheKey(clipId, sex);
  const mem = memCache.get(key);
  if (mem) return mem;
  if (typeof window !== "undefined") {
    try {
      const stored = window.sessionStorage.getItem(STORAGE_PREFIX + key);
      if (stored) {
        memCache.set(key, stored);
        return stored;
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return null;
}

function saveCached3DThumb(key: string, dataUrl: string) {
  memCache.set(key, dataUrl);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(STORAGE_PREFIX + key, dataUrl);
    } catch {
      // Ignore sessionStorage quota overflow; in-memory cache still holds it
    }
  }
}

function getSharedPlayer(): ExercisePlayer | null {
  if (webglUnavailable || typeof document === "undefined") return null;
  if (sharedPlayer) return sharedPlayer;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 144;
    canvas.height = 144;
    sharedPlayer = new ExercisePlayer(canvas, {
      data: TALKTOFIT_DATA_URL,
      accent: "#ff5a4e",
      background: null,
      preserveDrawingBuffer: true,
    });
    sharedPlayer.pause();
    return sharedPlayer;
  } catch {
    webglUnavailable = true;
    return null;
  }
}

async function processQueue() {
  if (processing) return;
  processing = true;

  try {
    while (queue.length > 0) {
      const job = queue.shift()!;
      const already = memCache.get(job.key);
      if (already) {
        job.resolve(already);
        continue;
      }

      const player = getSharedPlayer();
      if (!player) {
        job.resolve(null);
        continue;
      }

      try {
        const ok = await player.load(job.clipId, job.sex, job.shares);
        if (!ok) {
          job.resolve(null);
          continue;
        }
        const dataUrl = player.snapshot(144, 144, 0.42);
        if (dataUrl) {
          saveCached3DThumb(job.key, dataUrl);
          job.resolve(dataUrl);
        } else {
          job.resolve(null);
        }
      } catch {
        job.resolve(null);
      }

      // Yield briefly to keep scrolling smooth on mobile
      await new Promise((r) => setTimeout(r, 12));
    }
  } finally {
    processing = false;
  }
}

export function requestExercise3DThumb(
  clipId: string,
  sex: Sex,
  shares: number[]
): Promise<string | null> {
  const key = getCacheKey(clipId, sex);
  const cached = getCached3DThumb(clipId, sex);
  if (cached) return Promise.resolve(cached);

  const existing = inFlight.get(key);
  if (existing) return existing;

  const promise = new Promise<string | null>((resolve) => {
    queue.push({ key, clipId, sex, shares, resolve });
    void processQueue();
  }).finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise;
}
