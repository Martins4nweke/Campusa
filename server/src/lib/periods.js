// Academic "period" = session + term (a student's period also carries a
// level, stored per registration). The institution's own current session
// and current term decide which period is "current"; nothing about term
// names or the word for them (semester / trimester / quarter) is assumed.
//
// A course with no session or no term, or an institution with no current
// term set, is always treated as current: same "optional until adopted"
// rule as the registration gate, so nothing disappears for an institution
// that has not set these up.

import { pool } from "../db/pool.js";
import { termRank } from "./backTermCourse.js";

const norm = (t) => String(t || "").trim().toLowerCase();

export async function loadPeriodContext(institutionId) {
  const r = await pool.query(
    `SELECT s.id, s.name, s.current_term, s.created_at, i.term_system
     FROM institutions i
     LEFT JOIN academic_sessions s ON s.institution_id = i.id AND s.is_current
     WHERE i.id = $1 LIMIT 1`,
    [institutionId]
  );
  const cur = r.rows[0] || {};
  return {
    word: cur.term_system || "semester",
    currentSessionName: cur.name || null,
    currentTerm: cur.current_term || null,
    current: cur.id && cur.current_term
      ? { sessionId: cur.id, sessionCreatedAt: cur.created_at, term: cur.current_term }
      : null,
  };
}

// course needs: academic_session_id, term, session_name, session_created_at
export function periodOf(course, ctx) {
  const scoped = !!(course.academic_session_id && course.term);
  const isCurrent = !scoped || !ctx.current
    || (course.academic_session_id === ctx.current.sessionId && norm(course.term) === norm(ctx.current.term));
  const termLabel = course.term ? `${course.term} ${ctx.word}` : null;
  let label;
  if (!course.term && !course.session_name) label = "No period set";
  else label = `${termLabel || "Term not set"}${course.session_name ? ` · ${course.session_name}` : ""}`;
  return {
    period_key: `${course.academic_session_id || "none"}|${norm(course.term) || "none"}`,
    period_label: label,
    term_label: termLabel,
    is_current_period: isCurrent,
  };
}

// Current period first, then newest session first, then the later term
// first within a session, then by course code.
export function comparePeriods(a, b) {
  if (a.is_current_period !== b.is_current_period) return a.is_current_period ? -1 : 1;
  const sa = a.session_created_at ? new Date(a.session_created_at).getTime() : 0;
  const sb = b.session_created_at ? new Date(b.session_created_at).getTime() : 0;
  if (sa !== sb) return sb - sa;
  const ra = termRank(a.term) ?? 0;
  const rb = termRank(b.term) ?? 0;
  if (ra !== rb) return rb - ra;
  return String(a.code || "").localeCompare(String(b.code || ""));
}
