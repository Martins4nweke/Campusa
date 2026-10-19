// Promotion rules for PROFESSIONAL programmes (MBBS / DPT and similar).
//
// The head of department's bulk promotion already looks at CGPA and carried-over courses. For a student on a
// Professional programme the unit that matters is the SUBJECT, so this adds a subject check, using the
// programme's own promotion rules (Assessment rules for programmes):
//   - how many failed subjects are allowed (0 = every subject must be passed),
//   - whether an Incomplete subject (a missing score) holds the student back,
//   - whether every subject must have a final approved result before the student can move up,
//   - an optional limit on resit courses left in subjects that were passed.
//
// A student on a Standard programme gets `null` from this, so nothing about their promotion changes.

import { pool } from "../db/pool.js";
import { ensureProfSchema, settingsFromRow } from "./profProgrammes.js";

const PASS = new Set(["pass", "pass_resit"]);

// Returns null when the student is not on a Professional programme.
// Otherwise { programmeName, rules, subjects: [{ code, name, state, detail }], counts, blocks: [text] }.
export async function professionalPromotion(institutionId, student, db = pool) {
  if (!student || !student.programme_id || !student.matric_number) return null;
  await ensureProfSchema();
  const prog = (await db.query("SELECT * FROM programmes WHERE id = $1 AND institution_id = $2", [student.programme_id, institutionId])).rows[0];
  if (!prog || prog.assessment_scheme !== "professional") return null;
  const sRow = (await db.query("SELECT * FROM programme_assessment_settings WHERE programme_id = $1", [prog.id])).rows[0] || null;
  const rules = settingsFromRow(prog, sRow);

  // Every subject offering the student is registered on (through any of its courses), oldest first.
  const attempts = (await db.query(
    `SELECT DISTINCT o.id AS offering_id, o.subject_id, o.created_at AS offering_created_at, sub.code, sub.name,
            a.created_at AS session_created_at, a.name AS session_name
     FROM subject_offering_courses soc
     JOIN subject_offerings o ON o.id = soc.offering_id
     JOIN subjects sub ON sub.id = o.subject_id
     JOIN academic_sessions a ON a.id = o.academic_session_id
     JOIN course_roster cr ON cr.course_id = soc.course_id
     WHERE o.institution_id = $1 AND upper(cr.matric_number) = upper($2)
       AND cr.registered_at IS NOT NULL AND cr.archived_at IS NULL AND sub.archived_at IS NULL
     ORDER BY a.created_at ASC, o.created_at ASC`, [institutionId, student.matric_number])).rows;

  const bySubject = new Map();
  for (const at of attempts) {
    if (!bySubject.has(at.subject_id)) bySubject.set(at.subject_id, []);
    bySubject.get(at.subject_id).push(at);
  }

  const subjects = [];
  for (const list of bySubject.values()) {
    const info = [];
    for (const at of list) {
      const res = (await db.query(
        "SELECT id, status FROM subject_programme_results WHERE offering_id = $1 AND programme_id = $2", [at.offering_id, prog.id])).rows[0];
      let line = null;
      if (res && res.status === "final_approved") {
        line = (await db.query("SELECT outcome, total_percent, detail FROM subject_result_lines WHERE result_id = $1 AND upper(matric_number) = upper($2)",
          [res.id, student.matric_number])).rows[0] || null;
      }
      info.push({ at, res, line, final: !!(res && res.status === "final_approved" && line) });
    }
    const finals = info.filter((x) => x.final);
    const passed = [...finals].reverse().find((x) => PASS.has(x.line.outcome));
    const lastFinal = finals.length ? finals[finals.length - 1] : null;
    const laterOpen = info.filter((x) => !x.final && (!lastFinal || info.indexOf(x) > info.indexOf(lastFinal)));
    const first = list[0];
    const entry = { code: first.code, name: first.name, state: null, detail: null, resitCourses: [] };
    if (passed) {
      entry.state = passed.line.outcome === "pass_resit" ? "passed_resit" : "passed";
      entry.resitCourses = passed.line.outcome === "pass_resit" ? (passed.line.detail?.resitCourses || []) : [];
      entry.detail = entry.resitCourses.length ? `resit: ${entry.resitCourses.join(", ")}` : null;
    } else if (lastFinal) {
      entry.state = lastFinal.line.outcome === "incomplete" ? "incomplete" : "failed";
      if (laterOpen.length) entry.detail = "repeat result not final yet";
      entry.pending = laterOpen.length > 0;
    } else {
      entry.state = "pending";
      const latest = info[info.length - 1];
      entry.detail = latest.res ? `result is at "${latest.res.status}"` : "no result yet";
    }
    subjects.push(entry);
  }
  subjects.sort((a, b) => a.code.localeCompare(b.code));

  const names = (list) => list.map((s) => s.code).join(", ");
  const failed = subjects.filter((s) => s.state === "failed");
  const incomplete = subjects.filter((s) => s.state === "incomplete");
  const pending = subjects.filter((s) => s.state === "pending" || s.pending);
  const resitCourses = subjects.flatMap((s) => s.resitCourses);

  const blocks = [];
  if (failed.length > rules.promoMaxFailedSubjects) {
    blocks.push(`${failed.length} failed subject${failed.length === 1 ? "" : "s"} (${names(failed)}); the programme allows ${rules.promoMaxFailedSubjects}`);
  }
  if (rules.promoBlockIncomplete && incomplete.length) {
    blocks.push(`Incomplete: ${names(incomplete)} (a score is missing)`);
  }
  if (rules.promoRequireFinal && pending.length) {
    blocks.push(`Result not final yet: ${names(pending)}`);
  }
  if (rules.promoMaxResitCourses !== null && resitCourses.length > rules.promoMaxResitCourses) {
    blocks.push(`${resitCourses.length} resit course${resitCourses.length === 1 ? "" : "s"} (${resitCourses.join(", ")}); the programme allows ${rules.promoMaxResitCourses}`);
  }

  return {
    programmeName: prog.name,
    rules: {
      maxFailedSubjects: rules.promoMaxFailedSubjects, blockIncomplete: rules.promoBlockIncomplete,
      requireFinal: rules.promoRequireFinal, maxResitCourses: rules.promoMaxResitCourses,
    },
    subjects,
    counts: { failed: failed.length, incomplete: incomplete.length, pending: pending.length, resitCourses: resitCourses.length },
    blocks,
  };
}
