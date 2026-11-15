// Ossevia access and the 14-day trial (2026-11-01, stage 3). Uses the rules from stage 1
// (entitlements.js): institution cover, then department cover, then the person's own plan.
//
// SAFE BY DEFAULT: nothing is blocked until MEDVR_ENFORCE=yes is set on the server. Without it,
// everybody keeps full access, the answer carries `wouldBlock: true` for people who would have
// been blocked, and NO trial is started (so nobody's trial runs out before the switch is turned on).
// With MEDVR_ENFORCE=yes: a person who is not covered gets a one-time free trial of TRIAL_DAYS days
// the first time they ask; after it ends they need a plan. Any fault here lets the person in
// (a lecture must never stop because of a billing check).
import { pool } from "../db/pool.js";
import { accessFor, addPaid, ensureEntitlementTables } from "./entitlements.js";
import { PERSONAL_PLANS, TRIAL_DAYS } from "./pricing.js";
import { medvrOpenFor } from "./medvrSwitch.js";
import { pilotAccessFor, pilotRunning, staffPilotAccessFor } from "./medvrPilot.js";

export const enforcing = () => process.env.MEDVR_ENFORCE === "yes";

export async function whoFromStaff(staff) {
  const r = (await pool.query("SELECT department_id FROM staff WHERE id = $1", [staff.staffId])).rows[0];
  return { kind: "staff", id: staff.staffId, institutionId: staff.institutionId, departmentId: r?.department_id || null };
}

// Ossevia Study accounts (who.study) are a paid product with no institution: the trial and the plan are always enforced.
export async function medvrAccess(who) {
  // The platform admin's switch comes first (2026-11-05): closed overrides every plan, and no trial starts.
  if (!who.study && who.institutionId && ((who.kind === "student" && (await pilotRunning(who.institutionId))) || !(await medvrOpenFor(who.institutionId, who.kind)))) {
    // A pilot can let named students in while the lab stays closed to everyone else (2026-11-05, stage 90).
    if (who.kind === "student") {
      const pilot = await pilotAccessFor(who.institutionId, who.id);
      if (pilot?.allowed) return { allowed: true, via: "pilot", enforcing: true, pilot: { consented: pilot.consented } };
      if (pilot && !pilot.allowed) return { allowed: false, via: null, enforcing: true, reason: pilot.reason };
    }
    // Closed to staff: named lecturers in the pilot still get in (2026-11-15). No camera check for them.
    if (who.kind === "staff") {
      const pilot = await staffPilotAccessFor(who.institutionId, who.id);
      if (pilot?.allowed) return { allowed: true, via: "pilot", enforcing: true, pilot: { consented: pilot.consented } };
    }
    return { allowed: false, via: null, enforcing: true, reason: who.kind === "staff" ? "closed_staff" : "closed_students" };
  }
  const enforce = enforcing() || !!who.study;
  const first = await accessFor(who, "medvr");
  if (first.allowed) return { allowed: true, via: first.via, enforcing: enforce };
  if (!enforce) return { allowed: true, via: null, wouldBlock: true, enforcing: false };

  await ensureEntitlementTables();
  const had = (await pool.query(
    "SELECT 1 FROM entitlements WHERE scope = 'person' AND holder_kind = $1 AND holder_id = $2 AND source = 'trial' LIMIT 1",
    [who.kind, who.id]
  )).rowCount > 0;
  if (!had) {
    const plan = PERSONAL_PLANS[who.kind === "staff" ? "lecturer" : "student"];
    await addPaid({
      scope: "person", holderKind: who.kind, holderId: who.id, institutionId: who.institutionId,
      planKey: who.kind === "staff" ? "lecturer" : "student", features: plan.features, days: TRIAL_DAYS, source: "trial",
    });
    const again = await accessFor(who, "medvr");
    return { allowed: again.allowed, via: again.via, enforcing: true, trialStarted: true };
  }
  return { allowed: false, via: null, enforcing: true, reason: "trial_ended" };
}

// For routes that cost money (speech, AI): true when this lecturer may use Ossevia. Fails open.
export async function medvrAllowedForStaff(staff) {
  try {
    if (staff.isPlatformAdmin) return true;
    return (await medvrAccess(await whoFromStaff(staff))).allowed;
  } catch (err) {
    console.error("[medvr-access] check failed, allowing:", err.message);
    return true;
  }
}