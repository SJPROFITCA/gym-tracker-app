import type { Profile } from "@/types/database";

const ALLOWED_LAB_EMAILS = new Set(["andres@gymtracker.app"]);

/**
 * Strict access check for "Laboratorio Andrés".
 * Invisible and inaccessible to all other students and trainers.
 */
export function isAndresLabProfile(
  profile: Pick<Profile, "email" | "andres_lab"> | null | undefined
): boolean {
  if (!profile) return false;
  if (profile.andres_lab === true) return true;
  const email = (profile.email || "").trim().toLowerCase();
  return ALLOWED_LAB_EMAILS.has(email);
}
