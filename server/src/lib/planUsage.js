// One institution's plan standing, for the staff warning banner, the student seat limit and
// upgrade requests (2026-10-12). Uses the same definitions as the platform admin usage card:
//  students      = distinct matric numbers on active (not archived) course rosters
//  attendeeHours = online lecture hours attended this calendar month (UTC); classroom hours excluded
//  aiExams       = distinct exam sessions whose essays were marked with AI this month
// Warnings only: nothing here ever stops a lecture or a marking run. The one hard limit is the
// student seat limit, which only blocks ADDING new students to a roster (nothing is removed).
import { pool } from "../db/pool.js";
import { PLANS, PLAN_ORDER, isPlanKey } from "./plans.js";
import { planState } from "./planExpiry.js";
import { ensureUsageTables } from "./usage.js";
import { ensureAttendanceColumns } from "./attendance.js";

let upgradeReady = null;
export function ensureUpgradeTable() {
  if (!upgradeReady) {
    upgradeReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS plan_upgrade_requests (
           id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
           institution_id  UUID NOT NULL,
           requested_plan  TEXT NOT NULL,
           note            TEXT,
           requested_by    UUID,
           status          TEXT NOT NULL DEFAULT 'pending',
           created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
           decided_at      TIMESTAMPTZ
         )`
      )
      .then(() => pool.query("ALTER TABLE plan_upgrade_requests ADD COLUMN IF NOT EXISTS payment_note TEXT"))
      .then(() =>
        pool.query(
          `CREATE TABLE IF NOT EXISTS plan_receipts (
             id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
             institution_id  UUID NOT NULL,
             request_id      UUID,
             note            TEXT,
             file_key        TEXT NOT NULL,
             file_name       TEXT NOT NULL,
             content_type    TEXT,
             file_size       INTEGER,
             uploaded_by     UUID,
             created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
           )`
        )
      )
      .then(() => pool.query("CREATE INDEX IF NOT EXISTS plan_receipts_inst_idx ON plan_receipts (institution_id, created_at)"))
      .catch((err) => {
        upgradeReady = null;
        throw err;
      });
  }
  return upgradeReady;
}

const monthStartUtc = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1));
};

export async function currentStudentCount(institutionId) {
  const r = await pool.query(
    `SELECT count(DISTINCT r.matric_number) AS n
       FROM course_roster r JOIN courses c ON c.id = r.course_id
      WHERE c.institution_id = $1 AND r.archived_at IS NULL`,
    [institutionId]
  );
  return Number(r.rows[0].n) || 0;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const levelOf = (used, limit) => {
  if (limit === null || limit === undefined) return "ok";
  const pct = limit ? used / limit : 0;
  return pct >= 1 ? "over" : pct >= 0.8 ? "high" : "ok";
};

export async function institutionPlanStatus(institutionId) {
  await ensureUsageTables();
  await ensureUpgradeTable();
  await ensureAttendanceColumns();
  const inst = (
    await pool.query(
      `SELECT id, plan, plan_billing, plan_ends_at, plan_grace_from, is_exempt FROM institutions WHERE id = $1`,
      [institutionId]
    )
  ).rows[0];
  if (!inst) return null;
  if (inst.is_exempt) return { hidden: true };

  const plan = inst.plan && isPlanKey(inst.plan) ? inst.plan : null;
  const limits = plan ? PLANS[plan] : null;
  const ms = monthStartUtc();
  const [students, att, ai, pending] = await Promise.all([
    currentStudentCount(institutionId),
    pool.query(
      `SELECT COALESCE(SUM(a.attended_seconds) FILTER (WHERE a.attendance_mode <> 'in_room'), 0) AS s
         FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id
        WHERE l.institution_id = $1 AND a.joined_at >= $2`,
      [institutionId, ms]
    ),
    pool.query(
      `SELECT count(DISTINCT ref_id) AS n FROM ai_usage
        WHERE institution_id = $1 AND kind = 'essay_grade' AND created_at >= $2`,
      [institutionId, ms]
    ),
    pool.query(
      `SELECT id, requested_plan, note, created_at FROM plan_upgrade_requests
        WHERE institution_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
      [institutionId]
    ),
  ]);
  const used = {
    students,
    attendeeHours: Math.round((Number(att.rows[0].s) / 3600) * 10) / 10,
    aiExams: Number(ai.rows[0].n) || 0,
  };
  const st = planState(inst);

  const notices = [];
  const add = (key, level, text) => notices.push({ key, level, text });
  if (st.state === "expiring") add("exp", "warn", `Your institution's plan ends in ${plural(st.daysLeft, "day")}. Please renew it, or access will be suspended ${plural(st.lockInDays, "day")} from now.`);
  else if (st.state === "grace") add("exp", "bad", `Your institution's plan has ended. Access will be suspended in ${plural(st.lockInDays, "day")} unless it is renewed.`);
  else if (st.state === "expired") add("exp", "bad", "Your institution's plan has ended. Access is about to be suspended unless it is renewed.");
  else if (st.state === "no_plan") add("exp", "warn", `No plan has been chosen for your institution yet. Access will be suspended in ${plural(st.lockInDays, "day")} unless one is chosen.`);
  else if (st.state === "no_plan_expired") add("exp", "bad", "No plan has been chosen for your institution. Access is about to be suspended.");

  if (limits) {
    const pct = (u, l) => Math.round((u / l) * 100);
    if (limits.students !== null) {
      const lv = levelOf(used.students, limits.students);
      if (lv === "over") add("stu", "bad", `Your plan's student limit is reached (${used.students} of ${limits.students}). New students can't be added to rosters until you upgrade. Nobody has been removed.`);
      else if (lv === "high") add("stu", "warn", `You are using ${used.students} of your plan's ${limits.students} student places (${pct(used.students, limits.students)}%).`);
    }
    if (limits.attendeeHours !== null) {
      const lv = levelOf(used.attendeeHours, limits.attendeeHours);
      if (lv === "over") add("hrs", "bad", `This month's live-lecture hours are used up (${used.attendeeHours} of ${limits.attendeeHours} hours). Lectures are not being stopped, but please upgrade.`);
      else if (lv === "high") add("hrs", "warn", `You have used ${pct(used.attendeeHours, limits.attendeeHours)}% of this month's live-lecture hours (${used.attendeeHours} of ${limits.attendeeHours}).`);
    }
    if (limits.aiExams !== null) {
      const lv = levelOf(used.aiExams, limits.aiExams);
      if (lv === "over") add("ai", "bad", `This month's AI marking allowance is used up (${used.aiExams} of ${limits.aiExams} exams). Marking is not being stopped, but please upgrade.`);
      else if (lv === "high") add("ai", "warn", `You have used ${pct(used.aiExams, limits.aiExams)}% of this month's AI marking allowance (${used.aiExams} of ${limits.aiExams} exams).`);
    }
  }

  const idx = plan ? PLAN_ORDER.indexOf(plan) : -1;
  return {
    hidden: false,
    plan,
    planLabel: limits ? limits.label : null,
    endsAt: inst.plan_ends_at ? new Date(inst.plan_ends_at).toISOString().slice(0, 10) : null,
    state: st,
    used,
    limits: limits ? { students: limits.students, attendeeHours: limits.attendeeHours, aiExams: limits.aiExams } : null,
    notices,
    upgradeOptions: PLAN_ORDER.filter((k, i) => i > idx).map((k) => ({
      key: k,
      label: PLANS[k].label,
      students: PLANS[k].students,
      attendeeHours: PLANS[k].attendeeHours,
      aiExams: PLANS[k].aiExams,
      monthlyUsd: PLANS[k].monthlyUsd,
      annualUsd: PLANS[k].annualUsd,
    })),
    billing: inst.plan_billing || "monthly",
    pendingRequest: pending.rows[0]
      ? { plan: pending.rows[0].requested_plan, label: PLANS[pending.rows[0].requested_plan]?.label || pending.rows[0].requested_plan, at: pending.rows[0].created_at }
      : null,
  };
}

// Student seat limit. Returns an async check(matric) -> { ok, message }.
// Allowed when: the institution is exempt, has no plan, its plan has no student limit, the student is already on
// an active roster, or there is still a free seat. Seats taken during one import are counted as it goes.
export async function makeSeatGuard(institutionId) {
  const open = async () => ({ ok: true });
  try {
    await ensureUsageTables();
    const inst = (await pool.query("SELECT plan, is_exempt FROM institutions WHERE id = $1", [institutionId])).rows[0];
    if (!inst || inst.is_exempt || !inst.plan || !isPlanKey(inst.plan)) return open;
    const limit = PLANS[inst.plan].students;
    if (limit === null || limit === undefined) return open;
    const label = PLANS[inst.plan].label;
    const base = await currentStudentCount(institutionId);
    const added = new Set();
    return async (matric) => {
      if (added.has(matric)) return { ok: true };
      const on = await pool.query(
        `SELECT 1 FROM course_roster r JOIN courses c ON c.id = r.course_id
          WHERE c.institution_id = $1 AND r.matric_number = $2 AND r.archived_at IS NULL LIMIT 1`,
        [institutionId, matric]
      );
      if (on.rowCount > 0) return { ok: true };
      if (base + added.size >= limit) {
        return {
          ok: false,
          message: `Your ${label} plan allows ${limit} students and all ${limit} places are in use, so new students could not be added. Nobody has been removed. Ask your institution administrator to upgrade the plan.`,
        };
      }
      added.add(matric);
      return { ok: true };
    };
  } catch (err) {
    console.error("[seat-guard] check failed, allowing:", err.message);
    return open; // a fault here must never block a lecturer from working
  }
}
