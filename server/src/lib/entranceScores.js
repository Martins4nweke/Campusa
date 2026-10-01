// Entrance exam scores (2026-09-29). An applicant's online score flows in
// automatically from the entrance exam the Admissions HOD selected:
// marks earned / total marks, scaled to the institution's maximum score,
// once the attempt is submitted and every answer is graded. A typed or
// uploaded score (paper exam, or a correction) in
// applications.entrance_exam_score takes precedence.

import { pool } from "../db/pool.js";

// Map studentId -> { submitted, fullyGraded, earned, possible, scaled }
export async function loadOnlineScores(examId, maxScore) {
  if (!examId) return new Map();
  const r = await pool.query(
    `SELECT es.student_id, es.status,
            coalesce(sum(a.score) FILTER (WHERE a.submitted), 0) AS earned,
            count(*) FILTER (WHERE a.submitted AND a.score IS NULL)::int AS ungraded,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = $1) AS possible
     FROM exam_sessions es
     LEFT JOIN answers a ON a.session_id = es.id
     WHERE es.exam_id = $1
     GROUP BY es.student_id, es.status`,
    [examId]
  );
  const map = new Map();
  for (const row of r.rows) {
    const submitted = row.status === "submitted" || row.status === "auto_submitted";
    const possible = Number(row.possible) || 0;
    const earned = Number(row.earned) || 0;
    const fullyGraded = submitted && row.ungraded === 0;
    const scaled = possible > 0 ? Math.round(((earned / possible) * (maxScore || 100)) * 100) / 100 : null;
    map.set(row.student_id, { submitted, fullyGraded, earned, possible, scaled, status: row.status });
  }
  return map;
}

// The score that counts, and where it came from.
export function effectiveEntranceScore(app, online) {
  if (app.entrance_exam_score != null) return { score: Number(app.entrance_exam_score), source: "entered" };
  const o = app.student_id ? online.get(app.student_id) : null;
  if (!o) return { score: null, source: null, testStatus: "not_taken" };
  if (!o.submitted) return { score: null, source: null, testStatus: "in_progress" };
  if (!o.fullyGraded) return { score: null, source: null, testStatus: "awaiting_grading" };
  return { score: o.scaled, source: "online" };
}

// Which exam counts for an applicant: their programme's own test paper,
// else the institution's default one.
export function examIdFor(programme, inst) {
  return programme?.entrance_exam_id || inst?.entrance_exam_id || null;
}

// examId -> (studentId -> score) for every exam in the list.
export async function loadOnlineScoresByExam(examIds, maxScore) {
  const out = new Map();
  for (const id of new Set(examIds.filter(Boolean))) out.set(id, await loadOnlineScores(id, maxScore));
  return out;
}

// Convenience: the online-score map for one applicant's exam.
export function onlineFor(byExam, programme, inst) {
  return byExam.get(examIdFor(programme, inst)) || new Map();
}
