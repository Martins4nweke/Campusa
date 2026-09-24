// Institution billing / paywall enforcement (see DECISIONS.md
// "Institution billing"). Manual/offline billing — the platform owner
// collects payment outside the app and flips `billing_status` via the
// platform-admin routes. Enforcement is "lock access, keep data": a
// locked institution's examiners and students can't log in or join,
// but nothing is deleted, and access resumes immediately once marked
// active again. `is_exempt` (DUFUHS, permanently) overrides
// billing_status entirely.

export const BILLING_LOCKED_MESSAGE =
  "Access for your institution is currently suspended — contact your administrator.";

// Given an institution row (or any object carrying is_exempt +
// billing_status), true if access should be blocked.
export function isInstitutionLocked(institution) {
  if (!institution) return true; // fail closed if the institution vanished
  if (institution.is_exempt) return false;
  return institution.billing_status === "locked";
}
