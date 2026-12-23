export interface NormalizedHealthEntry {
  measured_at: string;
  source: "apple_health" | "health_auto_export" | "healthkit_ios" | "manual";
  weight_kg?: number | null;
  body_fat_pct?: number | null;
  muscle_mass_kg?: number | null;
  bmi?: number | null;
  resting_heart_rate?: number | null;
  active_energy_kcal?: number | null;
  steps?: number | null;
  sleep_hours?: number | null;
  hrv_ms?: number | null;
  vo2_max?: number | null;
}

interface RawMetricSample {
  date?: string;
  qty?: number;
  Avg?: number;
  asleep?: number;
  totalSleep?: number;
}

interface RawMetricGroup {
  name?: string;
  units?: string;
  data?: RawMetricSample[];
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function toDayKey(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/**
 * Normalizes payloads from iOS "Health Auto Export" JSON or flat JSON arrays/objects
 * into daily records matching public.health_metrics.
 */
export function parseHealthAutoExportPayload(
  payload: unknown,
  defaultSource: NormalizedHealthEntry["source"] = "health_auto_export"
): NormalizedHealthEntry[] {
  if (!payload || typeof payload !== "object") return [];

  // Format A: Health Auto Export JSON -> { data: { metrics: [...] } }
  const root = payload as Record<string, unknown>;
  const dataObj = (root.data as Record<string, unknown> | undefined) || root;
  const metrics = dataObj.metrics;

  if (Array.isArray(metrics)) {
    const byDay = new Map<string, NormalizedHealthEntry>();

    const getBucket = (dayKey: string) => {
      let entry = byDay.get(dayKey);
      if (!entry) {
        entry = {
          measured_at: `${dayKey}T12:00:00.000Z`,
          source: defaultSource,
        };
        byDay.set(dayKey, entry);
      }
      return entry;
    };

    for (const rawGroup of metrics as RawMetricGroup[]) {
      const name = String(rawGroup.name || "").toLowerCase();
      const units = String(rawGroup.units || "").toLowerCase();
      const samples = Array.isArray(rawGroup.data) ? rawGroup.data : [];

      for (const s of samples) {
        const val =
          typeof s.qty === "number"
            ? s.qty
            : typeof s.Avg === "number"
              ? s.Avg
              : typeof s.totalSleep === "number"
                ? s.totalSleep
                : typeof s.asleep === "number"
                  ? s.asleep
                  : null;
        if (val === null || Number.isNaN(val)) continue;

        const bucket = getBucket(toDayKey(s.date));

        if (name.includes("weight") || name.includes("body_mass")) {
          if (name.includes("index") || name === "bmi") {
            bucket.bmi = round2(val);
          } else if (name.includes("lean")) {
            const kg = units.includes("lb") ? val * 0.453592 : val;
            bucket.muscle_mass_kg = round2(kg);
          } else {
            const kg = units.includes("lb") ? val * 0.453592 : val;
            bucket.weight_kg = round2(kg);
          }
        } else if (name.includes("body_fat")) {
          bucket.body_fat_pct = round2(val <= 1 ? val * 100 : val);
        } else if (name.includes("resting_heart_rate")) {
          bucket.resting_heart_rate = Math.round(val);
        } else if (name.includes("active_energy")) {
          const kcal = units.includes("kj") ? val / 4.184 : val;
          bucket.active_energy_kcal = round2(kcal);
        } else if (name.includes("step_count") || name === "steps") {
          bucket.steps = Math.round(val);
        } else if (name.includes("sleep")) {
          // Health Auto Export may send hours or minutes
          bucket.sleep_hours = round2(val > 24 ? val / 60 : val);
        } else if (
          name.includes("heart_rate_variability") ||
          name === "hrv" ||
          name.includes("hrv")
        ) {
          bucket.hrv_ms = round2(val);
        } else if (name.includes("vo2_max") || name.includes("vo2max")) {
          bucket.vo2_max = round2(val);
        }
      }
    }

    return Array.from(byDay.values());
  }

  // Format B: Array of flat metric objects
  const list = Array.isArray(payload) ? payload : [payload];
  const entries: NormalizedHealthEntry[] = [];

  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const num = (k: string) => {
      const v = Number(item[k]);
      return item[k] !== undefined && item[k] !== null && item[k] !== "" && !Number.isNaN(v)
        ? v
        : null;
    };

    const entry: NormalizedHealthEntry = {
      measured_at:
        typeof item.measured_at === "string"
          ? item.measured_at
          : typeof item.date === "string"
            ? new Date(item.date).toISOString()
            : new Date().toISOString(),
      source: defaultSource,
      weight_kg: num("weight_kg") ?? num("weight"),
      body_fat_pct: num("body_fat_pct") ?? num("body_fat"),
      muscle_mass_kg: num("muscle_mass_kg") ?? num("muscle_mass"),
      bmi: num("bmi"),
      resting_heart_rate:
        num("resting_heart_rate") !== null
          ? Math.round(num("resting_heart_rate")!)
          : null,
      active_energy_kcal: num("active_energy_kcal") ?? num("active_energy"),
      steps: num("steps") !== null ? Math.round(num("steps")!) : null,
      sleep_hours: num("sleep_hours"),
      hrv_ms: num("hrv_ms") ?? num("hrv"),
      vo2_max: num("vo2_max") ?? num("vo2max"),
    };

    const hasAnyValue =
      entry.weight_kg !== null ||
      entry.body_fat_pct !== null ||
      entry.muscle_mass_kg !== null ||
      entry.resting_heart_rate !== null ||
      entry.active_energy_kcal !== null ||
      entry.steps !== null ||
      entry.sleep_hours !== null ||
      entry.hrv_ms !== null ||
      entry.vo2_max !== null;

    if (hasAnyValue) entries.push(entry);
  }

  return entries;
}

/**
 * Basic CSV parser for Health Auto Export CSV files.
 */
export function parseHealthCsv(csvText: string): NormalizedHealthEntry[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0]
    .split(",")
    .map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());

  const findCol = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const iDate = findCol(["date", "fecha", "measured"]);
  const iWeight = findCol(["weight", "peso"]);
  const iFat = findCol(["fat", "grasa"]);
  const iMuscle = findCol(["lean", "muscle", "muscul"]);
  const iBmi = findCol(["bmi", "imc"]);
  const iRhr = findCol(["resting heart", "resting_heart", "fc reposo"]);
  const iKcal = findCol(["active energy", "active_energy", "calor"]);
  const iSteps = findCol(["step", "pasos"]);
  const iSleep = findCol(["sleep", "sueño", "sueno"]);
  const iHrv = findCol(["hrv", "variability", "variabilidad"]);
  const iVo2 = findCol(["vo2", "vo2_max", "vo2max"]);

  const entries: NormalizedHealthEntry[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(",").map((c) => c.replace(/^"|"$/g, "").trim());
    const parseNum = (idx: number) => {
      if (idx < 0 || !cols[idx]) return null;
      const n = Number(cols[idx].replace(",", "."));
      return Number.isNaN(n) ? null : n;
    };

    const rawDate = iDate >= 0 ? cols[iDate] : "";
    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const measured_at = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const entry: NormalizedHealthEntry = {
      measured_at,
      source: "health_auto_export",
      weight_kg: parseNum(iWeight),
      body_fat_pct: parseNum(iFat),
      muscle_mass_kg: parseNum(iMuscle),
      bmi: parseNum(iBmi),
      resting_heart_rate:
        parseNum(iRhr) !== null ? Math.round(parseNum(iRhr)!) : null,
      active_energy_kcal: parseNum(iKcal),
      steps: parseNum(iSteps) !== null ? Math.round(parseNum(iSteps)!) : null,
      sleep_hours: parseNum(iSleep),
      hrv_ms: parseNum(iHrv),
      vo2_max: parseNum(iVo2),
    };

    if (
      entry.weight_kg !== null ||
      entry.body_fat_pct !== null ||
      entry.muscle_mass_kg !== null ||
      entry.resting_heart_rate !== null ||
      entry.active_energy_kcal !== null ||
      entry.steps !== null ||
      entry.sleep_hours !== null ||
      entry.hrv_ms !== null ||
      entry.vo2_max !== null
    ) {
      entries.push(entry);
    }
  }

  return entries;
}
