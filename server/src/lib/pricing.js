// Price catalogue for the add-on services (2026-11-01). ONE place for every number, so the
// pricing pages, checkout and limits all read the same thing. Changing a price = editing here.
// All amounts are USD. STATUS: agreed starting point from the pricing discussion; the owner will
// still review them, and the Varsitor price page and Ossevia prices are updated later.
//
// Products (features) a plan can switch on:
//   medvr    = the 3D lab and Study
//   meetings = staff audio meetings
//   pdf      = Kraist PDF Editor
export const FEATURES = ["medvr", "meetings", "pdf"];
export const SUITE = FEATURES; // the full bundle

// Institution plans: staff included, Suite price, and the AI conversion pool per month.
// `suiteIncluded` = the Suite comes free with the plan (Academy and above).
// Core prices stay in plans.js; this file holds only the new things.
export const SUITE_BY_PLAN = {
  department: { staff: 15, suiteMonthlyUsd: 25, suiteAnnualUsd: 810 - 570, aiPool: 30, suiteIncluded: false },
  department_plus: { staff: 30, suiteMonthlyUsd: 45, suiteAnnualUsd: 1600 - 1170, aiPool: 60, suiteIncluded: false },
  department_max: { staff: 60, suiteMonthlyUsd: 80, suiteAnnualUsd: 2680 - 1910, aiPool: 120, suiteIncluded: false },
  academy: { staff: 120, suiteMonthlyUsd: 0, suiteAnnualUsd: 0, aiPool: 240, suiteIncluded: true },
  campus: { staff: 250, suiteMonthlyUsd: 0, suiteAnnualUsd: 0, aiPool: 500, suiteIncluded: true },
  university: { staff: 500, suiteMonthlyUsd: 0, suiteAnnualUsd: 0, aiPool: 1000, suiteIncluded: true },
  // New top plan for very large universities (up to 2,000 staff). Core price is its own full price.
  university_max: { staff: 2000, coreMonthlyUsd: 1899, coreAnnualUsd: 18200, suiteMonthlyUsd: 0, suiteAnnualUsd: 0, aiPool: 2000, suiteIncluded: true },
};

// Staff above the included number. Tiered, cheaper per head as it grows; beyond that, quoted.
export const EXTRA_STAFF_TIERS = [
  { upTo: 500, monthlyUsd: 1.0 },
  { upTo: 1500, monthlyUsd: 0.7 },
];
export function extraStaffMonthlyUsd(extra) {
  let left = Math.max(0, Math.floor(extra || 0));
  let prev = 0;
  let total = 0;
  for (const t of EXTRA_STAFF_TIERS) {
    const take = Math.min(left, t.upTo - prev);
    total += take * t.monthlyUsd;
    left -= take;
    prev = t.upTo;
    if (left <= 0) break;
  }
  return { usd: Math.round(total * 100) / 100, quoted: left > 0 };
}

// Department plan: lecturers only (no students). Ossevia + meetings + Kraist PDF Editor for its staff.
export const DEPARTMENT_PLANS = {
  dept_10: { label: "Department (up to 10 staff)", staff: 10, monthlyUsd: 49, annualUsd: 470, aiPool: 20 },
  dept_25: { label: "Department (up to 25 staff)", staff: 25, monthlyUsd: 99, annualUsd: 950, aiPool: 50 },
  dept_50: { label: "Department (up to 50 staff)", staff: 50, monthlyUsd: 169, annualUsd: 1620, aiPool: 100 },
};

// Stage 88: Ossevia lecturer plans, by what the lecturer needs. "Study" has no live lectures; the Live plans set how many
// students can be in one live lecture and how many live hours a month. A student in a live lecture costs about $0.06 an
// hour (LiveKit participant-minutes and video), so each Live plan is priced so that using it to the full still earns
// about 25% or more (students x hours x $0.06 against the price). Yearly is about 20% off.
export const LECTURER_STUDY_PLANS = {
  lecturer_study: { label: "Lecturer Study", monthlyUsd: 10, annualUsd: 96, aiPerMonth: 0, features: ["medvr"], live: { students: 0, hoursPerMonth: 0 } },
  lecturer_live30: { label: "Lecturer Live 30", monthlyUsd: 19, annualUsd: 182, aiPerMonth: 0, features: ["medvr"], live: { students: 30, hoursPerMonth: 8 } },
  lecturer_live60: { label: "Lecturer Live 60", monthlyUsd: 49, annualUsd: 470, aiPerMonth: 0, features: ["medvr"], live: { students: 60, hoursPerMonth: 10 } },
  lecturer_live120: { label: "Lecturer Live 120", monthlyUsd: 99, annualUsd: 950, aiPerMonth: 0, features: ["medvr"], live: { students: 120, hoursPerMonth: 10 } },
};
export const LIVE_TRIAL = { students: 30, hoursPerMonth: 2 }; // the free trial
export const LIVE_LEGACY = { students: 50, hoursPerMonth: 12 }; // the earlier single $12 Lecturer plan and admin grants
export const liveLimitsFor = (planKey) => LECTURER_STUDY_PLANS[planKey]?.live || (planKey === "lecturer" ? LIVE_LEGACY : { students: 0, hoursPerMonth: 0 });

// Personal plans (card payment).
export const PERSONAL_PLANS = {
  ...LECTURER_STUDY_PLANS,
  lecturer: { label: "Lecturer", monthlyUsd: 12, annualUsd: 115, aiPerMonth: 10, features: SUITE },
  student: { label: "Student", monthlyUsd: 4, annualUsd: 38, aiPerMonth: 0, features: ["medvr"] },
};

export const TRIAL_DAYS = 14;
export const AI_TOPUP = { conversions: 10, usd: 4 };
// Top-line numbers for the Enterprise quote floor (see the pricing discussion).
export const ENTERPRISE_FLOOR = { extraStaffUsd: 0.5, staffAbove: 2000, extraStudentUsd: 0.03, studentsAbove: 20000 };
// AI note conversions ("Make 3D-ready"), counted per calendar month (UTC). Stage 5.
// Order of use: the pool that covers the lecturer (institution, department or their own plan), then top-ups.
export const AI_LECTURER_CAP = 5; // most one lecturer can take from an institution's shared pool in a month
export const AI_EXEMPT_CAP = 20; // same cap for an exempt institution (its pool is unlimited)
export const TRIAL_AI_PER_MONTH = 3; // conversions a lecturer on the free trial gets