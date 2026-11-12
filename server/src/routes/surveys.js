// Anonymous surveys (routes). Platform admin writes/schedules them and downloads the answers as Excel;
// staff and students see the live one after signing in. Paths avoid "/staff/" on purpose so a closed
// academic period never blocks answering.
import { Router } from "express";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { requireStaff, requireStudent, requirePlatformAdmin } from "../lib/auth.js";
import {
  ensureSurveySchema, roleLabelFor, cleanQuestions, cleanAnswers, anonymise, STARTER_QUESTIONS, MIN_GROUP,
} from "../lib/surveys.js";
import { ensurePilotSchema, surveyAudienceSql } from "../lib/medvrPilot.js";

export const surveysRouter = Router();

const viewers = {
  staff: { guard: requireStaff, user: (req) => req.staff, id: (u) => u.staffId, skip: (u) => !!u.isPlatformAdmin },
  student: { guard: requireStudent, user: (req) => req.student, id: (u) => u.studentId, skip: () => false },
};

function publicSurvey(s) {
  return { id: s.id, title: s.title, intro: s.intro || "", questions: s.questions };
}

for (const kind of ["staff", "student"]) {
  const v = viewers[kind];

  // The live survey this person hasn't finished with. Counts as one "showing" at most once an hour,
  // so refreshing the page doesn't use up their reminders.
  surveysRouter.get(`/surveys/${kind}/active`, v.guard, ah(async (req, res) => {
    const u = v.user(req);
    if (v.skip(u)) return res.json({ survey: null });
    await ensureSurveySchema();
    await ensurePilotSchema();
    const r = await pool.query(
      `SELECT s.* FROM surveys s
       LEFT JOIN survey_participation p ON p.survey_id = s.id AND p.kind = $1 AND p.user_id = $2
       WHERE NOT s.closed AND s.starts_at <= now() AND s.ends_at > now() AND $1 = ANY(s.audiences)
         AND COALESCE(p.state, 'open') = 'open' AND COALESCE(p.prompts, 0) < s.max_prompts
         ${surveyAudienceSql(kind, "$2", "$3")}
       ORDER BY s.starts_at DESC LIMIT 1`,
      kind === "student" ? [kind, v.id(u), u.institutionId || null] : [kind, v.id(u)]
    );
    const s = r.rows[0];
    if (!s) return res.json({ survey: null });
    await pool.query(
      `INSERT INTO survey_participation (survey_id, kind, user_id, prompts, last_prompted_at)
       VALUES ($1,$2,$3,1,now())
       ON CONFLICT (survey_id, kind, user_id) DO UPDATE
         SET prompts = survey_participation.prompts + 1, last_prompted_at = now()
         WHERE survey_participation.last_prompted_at IS NULL OR survey_participation.last_prompted_at < now() - interval '1 hour'`,
      [s.id, kind, v.id(u)]
    );
    res.json({ survey: publicSurvey(s) });
  }));

  surveysRouter.post(`/surveys/${kind}/:id/decline`, v.guard, ah(async (req, res) => {
    const u = v.user(req);
    await ensureSurveySchema();
    await pool.query(
      `INSERT INTO survey_participation (survey_id, kind, user_id, state) VALUES ($1,$2,$3,'declined')
       ON CONFLICT (survey_id, kind, user_id) DO UPDATE SET state = 'declined' WHERE survey_participation.state = 'open'`,
      [req.params.id, kind, v.id(u)]
    ).catch(() => {});
    res.json({ ok: true });
  }));

  surveysRouter.post(`/surveys/${kind}/:id/respond`, v.guard, ah(async (req, res) => {
    const u = v.user(req);
    if (v.skip(u)) return res.status(403).json({ error: "Not available for this account." });
    await ensureSurveySchema();
    const s = (await pool.query(
      `SELECT * FROM surveys WHERE id = $1 AND NOT closed AND starts_at <= now() AND ends_at > now() AND $2 = ANY(audiences)`,
      [req.params.id, kind]
    )).rows[0];
    if (!s) return res.status(404).json({ error: "This survey is closed." });
    await ensurePilotSchema();
    const mine = await pool.query(`SELECT 1 FROM surveys s WHERE s.id = $1 ${surveyAudienceSql(kind, "$2", "$3")}`,
      kind === "student" ? [s.id, v.id(u), u.institutionId || null] : [s.id]);
    if (!mine.rowCount) return res.status(403).json({ error: "This survey is not for your account." });
    const cleaned = cleanAnswers(s.questions, req.body?.answers);
    if (cleaned.error) return res.status(400).json({ error: cleaned.error });
    if (!Object.keys(cleaned.answers).length) return res.status(400).json({ error: "Please answer at least one question." });
    const role = await roleLabelFor(kind, u);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // One answer per person: claim their slot first. The slot holds no answers.
      const claim = await client.query(
        `INSERT INTO survey_participation (survey_id, kind, user_id, state) VALUES ($1,$2,$3,'answered')
         ON CONFLICT (survey_id, kind, user_id) DO UPDATE SET state = 'answered' WHERE survey_participation.state <> 'answered'
         RETURNING 1`,
        [s.id, kind, v.id(u)]
      );
      if (!claim.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "You have already answered this survey. Thank you!" });
      }
      // The answer row has no person id, only role, institution and the day.
      await client.query(
        "INSERT INTO survey_responses (survey_id, role, institution_id, answers) VALUES ($1,$2,$3,$4)",
        [s.id, role, u.institutionId || null, JSON.stringify(cleaned.answers)]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    res.status(201).json({ ok: true });
  }));
}

// ---- Platform admin ----
const admin = [requireStaff, requirePlatformAdmin];

function statusOf(s) {
  const now = Date.now();
  if (s.closed || new Date(s.ends_at).getTime() <= now) return "closed";
  if (new Date(s.starts_at).getTime() > now) return "scheduled";
  return "live";
}

surveysRouter.get("/platform-admin/surveys", ...admin, ah(async (req, res) => {
  await ensureSurveySchema();
  const r = await pool.query(
    `SELECT s.*,
       (SELECT count(*)::int FROM survey_responses x WHERE x.survey_id = s.id) AS responses,
       (SELECT count(*)::int FROM survey_participation p WHERE p.survey_id = s.id) AS shown,
       (SELECT count(*)::int FROM survey_participation p WHERE p.survey_id = s.id AND p.state = 'declined') AS declined
     FROM surveys s ORDER BY s.created_at DESC`
  );
  res.json({
    surveys: r.rows.map((s) => ({
      id: s.id, title: s.title, intro: s.intro || "", audiences: s.audiences, startsAt: s.starts_at, endsAt: s.ends_at,
      status: statusOf(s), responses: s.responses, shown: s.shown, declined: s.declined, questionCount: s.questions.length,
    })),
    starterQuestions: STARTER_QUESTIONS,
  });
}));

surveysRouter.post("/platform-admin/surveys", ...admin, ah(async (req, res) => {
  await ensureSurveySchema();
  const b = req.body || {};
  const title = String(b.title || "").trim();
  if (title.length < 3 || title.length > 120) return res.status(400).json({ error: "Give the survey a title (3-120 characters)." });
  const intro = String(b.intro || "").trim().slice(0, 600);
  const q = cleanQuestions(b.questions);
  if (q.error) return res.status(400).json({ error: q.error });
  const audiences = [...new Set((Array.isArray(b.audiences) ? b.audiences : []).filter((a) => a === "staff" || a === "student"))];
  if (!audiences.length) return res.status(400).json({ error: "Choose who receives it (staff, students or both)." });
  const startsAt = new Date(b.startsAt);
  const endsAt = new Date(b.endsAt);
  if (isNaN(startsAt) || isNaN(endsAt)) return res.status(400).json({ error: "Set a start and an end date." });
  if (endsAt <= startsAt) return res.status(400).json({ error: "The end must be after the start." });
  if (endsAt <= new Date()) return res.status(400).json({ error: "The end date is already in the past." });
  const maxPrompts = Math.min(5, Math.max(1, Math.trunc(Number(b.maxPrompts) || 3)));
  const r = await pool.query(
    `INSERT INTO surveys (title, intro, questions, audiences, starts_at, ends_at, max_prompts, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [title, intro, JSON.stringify(q.questions), audiences, startsAt.toISOString(), endsAt.toISOString(), maxPrompts, req.staff.staffId]
  );
  res.status(201).json({ id: r.rows[0].id });
}));

surveysRouter.post("/platform-admin/surveys/:id/close", ...admin, ah(async (req, res) => {
  await ensureSurveySchema();
  const r = await pool.query("UPDATE surveys SET closed = true WHERE id = $1", [req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: "Survey not found." });
  res.json({ ok: true });
}));

surveysRouter.delete("/platform-admin/surveys/:id", ...admin, ah(async (req, res) => {
  await ensureSurveySchema();
  const r = await pool.query("DELETE FROM surveys WHERE id = $1", [req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: "Survey not found." });
  res.json({ ok: true });
}));

// ---- Excel download ----
const shuffle = (a) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};
const avg = (xs) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : "");

surveysRouter.get("/platform-admin/surveys/:id/export.xlsx", ...admin, ah(async (req, res) => {
  await ensureSurveySchema();
  const s = (await pool.query("SELECT * FROM surveys WHERE id = $1", [req.params.id])).rows[0];
  if (!s) return res.status(404).json({ error: "Survey not found." });
  const rows = (await pool.query("SELECT role, institution_id, answers FROM survey_responses WHERE survey_id = $1", [s.id])).rows;
  const names = new Map((await pool.query("SELECT id, COALESCE(short_name, name) AS n FROM institutions")).rows.map((r) => [r.id, r.n]));
  const people = anonymise(rows, names);
  const part = (await pool.query(
    `SELECT count(*)::int AS shown, count(*) FILTER (WHERE state='declined')::int AS declined, count(*) FILTER (WHERE state='answered')::int AS answered
     FROM survey_participation WHERE survey_id = $1`, [s.id]
  )).rows[0];

  const summary = [
    ["Survey", s.title],
    ["Runs", `${new Date(s.starts_at).toISOString().slice(0, 10)} to ${new Date(s.ends_at).toISOString().slice(0, 10)}`],
    ["Sent to", s.audiences.join(" and ")],
    ["People it was shown to", part.shown],
    ["Answered", part.answered],
    ["Opted out", part.declined],
    ["Response rate (of those shown)", part.shown ? `${Math.round((part.answered / part.shown) * 100)}%` : ""],
    ["Anonymity", `No names or IDs are stored with answers. Groups smaller than ${MIN_GROUP} are merged or hidden.`],
    [],
    ["Question", "Type", "Answers", "Average / breakdown"],
  ];
  for (const q of s.questions) {
    const vals = people.map((p) => p.answers[q.id]).filter((x) => x !== undefined);
    let detail = "";
    if (q.type === "rating") detail = `Average ${avg(vals)}  |  ` + [1, 2, 3, 4, 5].map((n) => `${n}: ${vals.filter((v) => v === n).length}`).join("  ");
    else if (q.type === "choice") detail = q.options.map((o) => `${o}: ${vals.filter((v) => v === o).length}`).join("  |  ");
    else if (q.type === "multi") detail = q.options.map((o) => `${o}: ${vals.filter((v) => v.includes(o)).length}`).join("  |  ");
    else detail = "See the Comments sheet";
    summary.push([q.prompt, q.type, vals.length, detail]);
  }

  const ratingQs = s.questions.filter((q) => q.type === "rating");
  const groupSheet = [["Group", "Type", "Responses", ...ratingQs.map((q) => q.prompt)]];
  const addGroups = (label, keyFn) => {
    const m = new Map();
    for (const p of people) m.set(keyFn(p), [...(m.get(keyFn(p)) || []), p]);
    for (const [k, list] of [...m].sort((a, b) => String(a[0]).localeCompare(String(b[0])))) {
      if (list.length < MIN_GROUP) groupSheet.push([k, label, `fewer than ${MIN_GROUP}`, ...ratingQs.map(() => "hidden")]);
      else groupSheet.push([k, label, list.length, ...ratingQs.map((q) => avg(list.map((p) => p.answers[q.id]).filter((x) => x !== undefined)))]);
    }
  };
  addGroups("Role", (p) => p.roleShown);
  addGroups("Institution", (p) => p.inst);

  const respSheet = [["Role", "Institution", ...s.questions.map((q) => q.prompt)]];
  for (const p of shuffle(people)) {
    respSheet.push([p.roleShown, p.inst, ...s.questions.map((q) => {
      const v = p.answers[q.id];
      return Array.isArray(v) ? v.join("; ") : v ?? "";
    })]);
  }

  const commentSheet = [["Role", "Institution", "Question", "Comment"]];
  const textQs = s.questions.filter((q) => q.type === "text");
  const comments = [];
  for (const p of people) for (const q of textQs) if (p.answers[q.id]) comments.push([p.roleShown, p.inst, q.prompt, p.answers[q.id]]);
  commentSheet.push(...shuffle(comments));

  const wb = XLSX.utils.book_new();
  const add = (name, aoa, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add("Summary", summary, [46, 14, 12, 90]);
  add("By group", groupSheet, [30, 14, 16, ...ratingQs.map(() => 24)]);
  add("Responses", respSheet, [22, 22, ...s.questions.map(() => 26)]);
  add("Comments", commentSheet, [22, 22, 40, 90]);
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const safe = s.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "survey";
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="varsitor-${safe}-results.xlsx"`);
  res.send(buf);
}));