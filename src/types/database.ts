export type UserRole = "entrenador" | "alumno" | "admin";

export type StudentSex = "masculino" | "femenino";

export type ExperienceLevel = "base" | "intermedio" | "avanzado" | "elite";

export type TrainingMode = "con_entrenador" | "solo";

export type WeightUnit = "kg" | "lb";

export type HistoryAccess = "last_10_days" | "full";

export type WeeklyRingStyle = "rings" | "chrono" | "capsules" | "orbit";

export type SessionType = "carga_alta" | "carga_baja" | "tecnica";

export type MuscleGroup =
  | "pecho"
  | "espalda"
  | "piernas"
  | "gluteos"
  | "hombros"
  | "biceps"
  | "triceps"
  | "core"
  | "pantorrillas"
  | "antebrazos";

export type EquipmentType =
  | "barra"
  | "mancuernas"
  | "polea"
  | "maquina"
  | "barra_z"
  | "banco"
  | "kettlebell"
  | "peso_corporal"
  | "otro";

export type HealthMetricSource =
  | "apple_health"
  | "health_auto_export"
  | "healthkit_ios"
  | "manual";

export interface UiFeatures {
  body_map_3modes: boolean;
  plate_calculator: boolean;
  photo_compare_slider: boolean;
  visual_muscle_picker: boolean;
  strength_metrics_pro: boolean;
}

export const DEFAULT_UI_FEATURES: UiFeatures = {
  body_map_3modes: false,
  plate_calculator: false,
  photo_compare_slider: false,
  visual_muscle_picker: false,
  strength_metrics_pro: false,
};

export interface Profile {
  id: string;
  email: string | null;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  trainer_id: string | null;
  weight_unit: WeightUnit;
  history_access: HistoryAccess;
  health_sync_token: string;
  age: number | null;
  sex: StudentSex | null;
  experience_level: ExperienceLevel | null;
  gym_name: string | null;
  training_mode: TrainingMode;
  onboarding_completed: boolean;
  payment_due_day: number | null;
  payment_next_due_date: string | null;
  payment_last_paid_at: string | null;
  weekly_goal_gym: number;
  weekly_goal_cardio: number;
  weekly_goal_abs: number;
  weekly_ring_style: WeeklyRingStyle;
  personal_goal_title: string | null;
  personal_goal_date: string | null;
  personal_goal_start_date: string | null;
  personal_goal_target_weight_kg: number | null;
  ui_features?: Partial<UiFeatures> | null;
  andres_lab?: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface Exercise3DMuscle {
  name: string;
  labelEs: string;
  share: number;
}

export interface Exercise3DMistake {
  id: string;
  region: string;
  labelEs: string;
}

export interface ExerciseCatalogItem {
  id: string;
  slug: string | null;
  name: string;
  muscle_group: MuscleGroup;
  equipment: EquipmentType;
  uses_bench: boolean;
  secondary_muscles: string[];
  instructions: string | null;
  image_start_url: string | null;
  image_end_url: string | null;
  gif_url: string | null;
  video_url: string | null;
  model_3d_id: string | null;
  model_3d_muscles: Exercise3DMuscle[] | null;
  model_3d_mistakes: Exercise3DMistake[] | null;
  is_archived?: boolean;
  is_custom: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type CardioModality =
  | "caminadora"
  | "bicicleta"
  | "eliptica"
  | "escaladora"
  | "remo"
  | "cuerda"
  | "hiit"
  | "caminata";

export type CardioIntensity = "zona_2" | "moderado" | "hiit";

export interface RoutineAbsFinisherExercise {
  id: string;
  exercise_id: string | null;
  exercise_name: string;
  metric: "reps" | "seconds";
  target_value: number;
  notes?: string | null;
}

export interface RoutineAbsFinisher {
  rounds: number;
  rest_seconds: number;
  exercises: RoutineAbsFinisherExercise[];
}

export interface RoutineCardioFinisher {
  modality: CardioModality;
  duration_minutes: number;
  intensity: CardioIntensity;
  notes?: string | null;
}

export interface Routine {
  id: string;
  student_id: string;
  trainer_id: string | null;
  title: string;
  day_number: number | null;
  session_type: SessionType;
  notes: string | null;
  is_active: boolean;
  is_template: boolean;
  template_group: string | null;
  finisher_abs: RoutineAbsFinisher | null;
  finisher_cardio: RoutineCardioFinisher | null;
  created_at: string;
  updated_at: string;
}

export interface RoutineBlock {
  id: string;
  routine_id: string;
  name: string;
  order_index: number;
  rounds: number;
  rest_seconds: number | null;
  notes: string | null;
  created_at: string;
}

export interface BlockExercise {
  id: string;
  block_id: string;
  exercise_id: string | null;
  exercise_name: string;
  muscle_group: string | null;
  order_index: number;
  target_reps: number;
  suggested_weight_kg: number | null;
  weight_unit?: WeightUnit | null;
  notes: string | null;
  created_at: string;
  exercise?: ExerciseCatalogItem | null;
}

export interface WorkoutLog {
  id: string;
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
  completed: boolean;
  notes: string | null;
  performed_at: string;
}

export interface HealthMetric {
  id: string;
  student_id: string;
  measured_at: string;
  source: HealthMetricSource;
  weight_kg: number | null;
  body_fat_pct: number | null;
  muscle_mass_kg: number | null;
  bmi: number | null;
  resting_heart_rate: number | null;
  active_energy_kcal: number | null;
  steps: number | null;
  sleep_hours: number | null;
  hrv_ms: number | null;
  vo2_max: number | null;
  raw_payload: Record<string, unknown> | null;
  created_at: string;
}

export interface BodyMeasurement {
  id: string;
  student_id: string;
  measured_at: string;
  waist_cm: number | null;
  hip_cm: number | null;
  chest_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  calf_cm: number | null;
  notes: string | null;
  created_at: string;
}

export type PhotoPose = "frente" | "perfil" | "espalda";

export interface ProgressPhoto {
  id: string;
  student_id: string;
  taken_at: string;
  pose: PhotoPose;
  storage_path: string;
  weight_kg: number | null;
  notes: string | null;
  created_at: string;
}

export interface DailyHabitLog {
  id: string;
  student_id: string;
  log_date: string;
  water_done: boolean;
  protein_done: boolean;
  creatine_done: boolean;
  sleep_done: boolean;
  updated_at: string;
}
