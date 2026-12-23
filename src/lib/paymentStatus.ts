export type PaymentStatusKind = "al_dia" | "proximo" | "vencido";

export interface PaymentStatusInfo {
  status: PaymentStatusKind;
  diffDays: number;
  dueDay: number;
  nextDueDate: string;
  formattedDate: string;
  label: string;
  shortLabel: string;
  detailText: string;
  studentMessage: string;
  badgeClass: string;
  bannerClass: string;
  dotClass: string;
}

const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

export function formatShortSpanishDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthLabel = MONTHS_SHORT[monthIdx] || parts[1];
  return `${day} ${monthLabel}`;
}

/**
 * Computes the student's payment status relative to today's local calendar date:
 * - > 5 days away: "al_dia" (green)
 * - 0..5 days away: "proximo" (yellow)
 * - < 0 days (past due): "vencido" (red)
 */
export function getPaymentStatus(
  paymentNextDueDate: string | null | undefined,
  paymentDueDay?: number | null
): PaymentStatusInfo | null {
  if (!paymentNextDueDate) return null;

  const parts = paymentNextDueDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;

  const [year, month, day] = parts;
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueLocal = new Date(year, month - 1, day);
  const diffDays = Math.round(
    (dueLocal.getTime() - todayLocal.getTime()) / 86_400_000
  );
  const resolvedDueDay = paymentDueDay || day;
  const formattedDate = formatShortSpanishDate(paymentNextDueDate);

  if (diffDays < 0) {
    const overdue = Math.abs(diffDays);
    const detailText =
      overdue === 1 ? "Venció ayer" : `Vencido hace ${overdue} días`;
    return {
      status: "vencido",
      diffDays,
      dueDay: resolvedDueDay,
      nextDueDate: paymentNextDueDate,
      formattedDate,
      label: "Vencido",
      shortLabel: "Vencido",
      detailText,
      studentMessage: `Pago vencido · ${formattedDate}`,
      badgeClass: "border-rose-500/45 bg-rose-500/15 text-rose-300",
      bannerClass: "border-rose-500/35 bg-rose-500/10 text-rose-200",
      dotClass: "bg-rose-500",
    };
  }

  if (diffDays <= 5) {
    const detailText =
      diffDays === 0
        ? "Vence hoy"
        : diffDays === 1
          ? "Vence mañana"
          : `En ${diffDays} días`;
    return {
      status: "proximo",
      diffDays,
      dueDay: resolvedDueDay,
      nextDueDate: paymentNextDueDate,
      formattedDate,
      label: "Próximo a vencer",
      shortLabel: "Próx.",
      detailText,
      studentMessage: `Pago próximo a vencer · ${detailText} (${formattedDate})`,
      badgeClass: "border-amber-400/45 bg-amber-400/12 text-amber-300",
      bannerClass: "border-amber-400/35 bg-amber-400/10 text-amber-200",
      dotClass: "bg-amber-400",
    };
  }

  return {
    status: "al_dia",
    diffDays,
    dueDay: resolvedDueDay,
    nextDueDate: paymentNextDueDate,
    formattedDate,
    label: "Al día",
    shortLabel: "Al día",
    detailText: `Próx. pago ${formattedDate}`,
    studentMessage: `Al día · Próx. pago ${formattedDate}`,
    badgeClass: "border-green-500/35 bg-green-500/12 text-green-300",
    bannerClass: "border-green-500/25 bg-green-500/8 text-green-200",
    dotClass: "bg-green-400",
  };
}
