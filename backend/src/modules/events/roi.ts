export interface EventRoiInput {
  budgetInr: number;
  registrationsCount: number;
  checkedInCount: number;
  attributedVisitsCount: number;
  attributedBookingsCount: number;
}

export interface EventRoiMetrics {
  budgetInr: number;
  registrationsCount: number;
  checkedInCount: number;
  attendancePct: number | null;
  attributedVisitsCount: number;
  attributedBookingsCount: number;
  costPerRegistrationInr: number | null;
  costPerAttendeeInr: number | null;
  costPerVisitInr: number | null;
  costPerBookingInr: number | null;
}

/**
 * Computes event & exhibition ROI metrics in integer rupees.
 * Any zero denominator returns null rather than Infinity or NaN.
 */
export function computeEventRoi(input: EventRoiInput): EventRoiMetrics {
  const budgetInr = Math.max(0, Math.round(input.budgetInr));
  const registrationsCount = Math.max(0, Math.trunc(input.registrationsCount));
  const checkedInCount = Math.max(0, Math.trunc(input.checkedInCount));
  const attributedVisitsCount = Math.max(0, Math.trunc(input.attributedVisitsCount));
  const attributedBookingsCount = Math.max(0, Math.trunc(input.attributedBookingsCount));

  return {
    budgetInr,
    registrationsCount,
    checkedInCount,
    attendancePct:
      registrationsCount > 0
        ? Number(((checkedInCount / registrationsCount) * 100).toFixed(1))
        : null,
    attributedVisitsCount,
    attributedBookingsCount,
    costPerRegistrationInr:
      registrationsCount > 0 ? Math.round(budgetInr / registrationsCount) : null,
    costPerAttendeeInr:
      checkedInCount > 0 ? Math.round(budgetInr / checkedInCount) : null,
    costPerVisitInr:
      attributedVisitsCount > 0 ? Math.round(budgetInr / attributedVisitsCount) : null,
    costPerBookingInr:
      attributedBookingsCount > 0 ? Math.round(budgetInr / attributedBookingsCount) : null,
  };
}
