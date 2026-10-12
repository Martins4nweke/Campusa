// The plan catalogue (2026-10-12). One place that says what each plan includes, so the
// platform admin's usage screen, and later the limits and upgrade flow, all agree.
// Limits are PER MONTH. null = no fixed limit (unlimited, or quoted for Enterprise).
// Solo is deliberately not here yet.
//
// attendeeHours = hours of live lecture attended ONLINE by students (staff are free,
//                 and students sitting in the classroom are not streamed).
// aiExams       = one student's exam whose essay answers were marked with AI.
export const PLANS = {
  department: { label: "Department", students: 100, attendeeHours: 120, aiExams: 300, monthlyUsd: 59, annualUsd: 570 },
  department_plus: { label: "Department Plus", students: 250, attendeeHours: 250, aiExams: 500, monthlyUsd: 122, annualUsd: 1170 },
  department_max: { label: "Department Max", students: 500, attendeeHours: 400, aiExams: 1000, monthlyUsd: 199, annualUsd: 1910 },
  academy: { label: "Academy", students: 1000, attendeeHours: 600, aiExams: 1500, monthlyUsd: 299, annualUsd: 2880 },
  campus: { label: "Campus", students: null, attendeeHours: 1000, aiExams: 2500, monthlyUsd: 499, annualUsd: 4800 },
  university: { label: "University", students: null, attendeeHours: 2000, aiExams: 4000, monthlyUsd: 899, annualUsd: 8640 },
  enterprise: { label: "Enterprise (quoted)", students: null, attendeeHours: null, aiExams: null, monthlyUsd: null, annualUsd: null },
};

// Lowest to highest: an upgrade moves down this list.
export const PLAN_ORDER = ["department", "department_plus", "department_max", "academy", "campus", "university", "enterprise"];

export const isPlanKey = (k) => Object.prototype.hasOwnProperty.call(PLANS, k);
