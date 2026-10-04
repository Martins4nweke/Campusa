// Application fee by class (2026-10-04, Uchay: "application fee should be
// two classes: Undergraduate and postgraduate"). The Admissions HOD sets
// one fee for undergraduate programmes and one for postgraduate
// programmes. An application pays the fee for its programme's class; the
// amount is fixed on the application when it is submitted, so a later
// change of fee never changes what an earlier applicant was asked to pay.

function positive(value) {
  return value != null && Number(value) > 0 ? Number(value) : 0;
}

// The fee (0 = free) for a programme class ("undergraduate"/"postgraduate").
export function feeForLevel(inst, level) {
  if (!inst) return 0;
  return positive(level === "postgraduate" ? inst.application_fee_pg_amount : inst.application_fee_amount);
}

// The fee an application pays: the amount fixed at submission, otherwise
// the current fee for its programme's class.
export function applicationFeeFor(app, programme, inst) {
  if (app && app.status && app.status !== "draft" && app.application_fee_amount != null) return positive(app.application_fee_amount);
  return feeForLevel(inst, programme?.level);
}

// SQL for the same rule, given aliases for applications, institutions and
// programmes (programmes may be LEFT JOINed).
export function applicationFeeSql(a = "a", i = "i", p = "p") {
  return `COALESCE(${a}.application_fee_amount, CASE WHEN ${p}.level = 'postgraduate' THEN ${i}.application_fee_pg_amount ELSE ${i}.application_fee_amount END, 0)`;
}
