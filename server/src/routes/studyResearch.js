// Ossevia validation study, participant side (2026-11-10, stage 93). Mounted on the Study server.
// Public: the information sheet and the screening check. Signed in (lecturer account): apply, see status, withdraw.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { requireStudyUser, ensureStudyTables } from "../lib/studyAuth.js";
import {
  INFO_SHEET, CONSENT_ITEMS, GROUPS, screen, cleanBackground, cleanConsent, logScreening,
  createApplication, applicationFor, close, openIfAuto, getTeam, teamLines, ensureResearchTables,
} from "../lib/research.js";
import { formsState, saveForm, FORMS, lecturerForStudentLink, saveStudent, STUDENT_FIELDS, effective, formsFor } from "../lib/researchForms.js";
import { memberFor, participantsForTeam, TASKS, TECH_PROFILES, TECH_CONNECTIONS, cleanTask, cleanObservation, cleanTech, saveRecord, deleteRecord, recordsFor, techRecords } from "../lib/researchTeam.js";

export const studyResearchRouter = Router();

studyResearchRouter.get("/research/info", ah(async (_req, res) => {
  const team = await getTeam();
  res.json({
    team, teamLines: teamLines(team),
    title: "Ossevia validation study",
    infoSheet: INFO_SHEET,
    consent: CONSENT_ITEMS,
    groups: Object.entries(GROUPS).map(([key, g]) => ({ key, label: g.label })),
  });
}));

// Checks the screening answers and says plainly why someone is not eligible. Keeps only an anonymous count.
studyResearchRouter.post("/research/screen", rateLimit({ name: "research-screen", max: 60, minutes: 60 }));
studyResearchRouter.post("/research/screen", ah(async (req, res) => {
  const r = screen(req.body);
  // Count it only when a track and a course were chosen, so empty forms do not inflate the numbers.
  if (r.clean.track && r.clean.course) await logScreening(r.clean.track, r.group, r.eligible).catch(() => {});
  res.json({ eligible: r.eligible, reasons: r.reasons, group: r.group });
}));

studyResearchRouter.get("/study/research/me", requireStudyUser, ah(async (req, res) => {
  res.json({ role: req.study.role, application: await applicationFor(req.study.studyUserId) });
}));

studyResearchRouter.post("/study/research/apply", rateLimit({ name: "research-apply", max: 10, minutes: 60, who: (r) => r.study?.studyUserId }));
studyResearchRouter.post("/study/research/apply", requireStudyUser, ah(async (req, res) => {
  if (req.study.role !== "lecturer") return res.status(403).json({ error: "Please use a lecturer account for this study." });
  await ensureStudyTables();
  await ensureResearchTables();
  const u = (await pool.query("SELECT full_name, email, email_verified FROM study_users WHERE id = $1", [req.study.studyUserId])).rows[0];
  if (!u) return res.status(401).json({ error: "Please sign in again." });
  if (!u.email_verified) return res.status(403).json({ error: "Please confirm your email first." });
  const body = req.body || {};
  const sc = screen(body.screening);
  if (!sc.eligible) return res.status(400).json({ error: sc.reasons[0], reasons: sc.reasons });
  const consent = cleanConsent(body.consent);
  if (consent.missing.length) return res.status(400).json({ error: "Please tick every required box to give your consent." });
  const bg = cleanBackground(body.background);
  if (bg.missing.length) return res.status(400).json({ error: `Please answer: ${bg.missing.join(", ")}.` });
  try {
    const row = await createApplication({
      studyUserId: req.study.studyUserId, fullName: u.full_name, email: u.email,
      screening: sc, background: bg.clean, consent: { version: 1, ticks: consent.ticks },
    });
    // Eligible and consented: open access at once (the platform admin can still close or extend it).
    let opened = false, emailed = false;
    try { ({ opened, emailed } = await openIfAuto(row.id, req.headers.origin)); } catch (e) { console.error("[research] auto-open failed", e.message); }
    res.json({ ok: true, researchCode: row.research_code, opened, emailed });
  } catch (e) {
    if (e.status === 409) return res.status(409).json({ error: e.message });
    throw e;
  }
}));

// The person leaves the study: access closes now. Their answers can be removed on request until analysis starts.
studyResearchRouter.post("/study/research/withdraw", requireStudyUser, ah(async (req, res) => {
  await ensureResearchTables();
  const r = await pool.query("SELECT id, status FROM research_applications WHERE study_user_id = $1", [req.study.studyUserId]);
  if (!r.rows[0]) return res.status(404).json({ error: "You have not applied to the study." });
  if (r.rows[0].status !== "withdrawn") await close(r.rows[0].id, "withdrawn");
  res.json({ ok: true });
}));

// ---- Questionnaires (stage 94). Answers save as people go, and can be finished later. ----
async function myOpenApplication(req, res) {
  await ensureResearchTables();
  const row = (await pool.query("SELECT * FROM research_applications WHERE study_user_id = $1", [req.study.studyUserId])).rows[0];
  if (!row) { res.status(404).json({ error: "You have not joined the study." }); return null; }
  const end = row.access_end ? new Date(row.access_end).getTime() : 0;
  if (row.status !== "approved" || end <= Date.now()) { res.status(403).json({ error: "Your study access is not open right now. Please contact the study team." }); return null; }
  return row;
}

studyResearchRouter.get("/study/research/forms", requireStudyUser, ah(async (req, res) => {
  const row = await myOpenApplication(req, res);
  if (!row) return;
  res.json({ researchCode: row.research_code, track: row.track, ...(await formsState(row)) });
}));

// Saves a draft (submit: false) or sends the form (submit: true). For the session log, `entry` is one log.
studyResearchRouter.put("/study/research/forms/:key", rateLimit({ name: "research-forms", max: 240, minutes: 60, who: (r) => r.study?.studyUserId }));
studyResearchRouter.put("/study/research/forms/:key", requireStudyUser, ah(async (req, res) => {
  const row = await myOpenApplication(req, res);
  if (!row) return;
  const key = req.params.key;
  if (!FORMS[key]) return res.status(404).json({ error: "Unknown form." });
  const e = effective(row);
  if (!e.forms || !formsFor(row.track, e.phase).includes(key)) return res.status(403).json({ error: "This questionnaire is not open for you yet." });
  let entryKey = "main";
  if (FORMS[key].kind === "log") {
    entryKey = String(req.body?.entry || "");
    if (!/^[a-z0-9-]{6,40}$/.test(entryKey)) return res.status(400).json({ error: "Missing log id." });
  }
  try {
    res.json(await saveForm({ applicationId: row.id, formKey: key, entryKey, answers: req.body?.answers, submit: !!req.body?.submit }));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

// ---- Students: anonymous survey linked to a pilot lecturer's research code ----
studyResearchRouter.get("/research/student/:code", ah(async (req, res) => {
  if (!(await lecturerForStudentLink(req.params.code))) return res.status(404).json({ error: "This survey link is not open." });
  res.json({ items: STUDENT_FIELDS.map(([id, text]) => ({ id, text })) });
}));
studyResearchRouter.post("/research/student/:code", rateLimit({ name: "research-student", max: 30, minutes: 10 }));
studyResearchRouter.post("/research/student/:code", ah(async (req, res) => {
  if (!(await lecturerForStudentLink(req.params.code))) return res.status(404).json({ error: "This survey link is not open." });
  const r = await saveStudent(req.params.code, req.body);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true });
}));

// ---- Research team forms (stage 96): moderators, observers and testers. Research codes only, never names. ----
async function teamOnly(req, res, next) {
  const m = await memberFor(req.study.studyUserId);
  if (!m) return res.status(403).json({ error: "This page is for the research team. Ask the study lead to add your email." });
  req.member = m;
  next();
}
const T = [requireStudyUser, ah(teamOnly)];
studyResearchRouter.get("/study/research/team/me", requireStudyUser, ah(async (req, res) => {
  res.json({ member: await memberFor(req.study.studyUserId) });
}));
studyResearchRouter.get("/study/research/team/setup", ...T, ah(async (req, res) => {
  res.json({ member: req.member, tasks: TASKS, profiles: TECH_PROFILES, connections: TECH_CONNECTIONS, participants: await participantsForTeam(), tech: await techRecords() });
}));
studyResearchRouter.get("/study/research/team/participant/:id", ...T, ah(async (req, res) => {
  res.json(await recordsFor(req.params.id));
}));
studyResearchRouter.put("/study/research/team/task/:id/:n", ...T, ah(async (req, res) => {
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 1 || n > TASKS.length) return res.status(400).json({ error: "Unknown task." });
  try { await saveRecord({ kind: "task", applicationId: req.params.id, entryKey: String(n), data: cleanTask(req.body), by: req.member.email }); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json({ ok: true });
}));
studyResearchRouter.put("/study/research/team/observation/:id", ...T, ah(async (req, res) => {
  const d = cleanObservation(req.body);
  if (!d.date) return res.status(400).json({ error: "Please enter the session date." });
  try { await saveRecord({ kind: "observation", applicationId: req.params.id, entryKey: d.date, data: d, by: req.member.email }); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json({ ok: true });
}));
studyResearchRouter.put("/study/research/team/tech/:key", ...T, ah(async (req, res) => {
  if (!/^[a-z0-9-]{6,40}$/.test(req.params.key)) return res.status(400).json({ error: "Missing id." });
  const d = cleanTech(req.body);
  if (!d.profile || !d.connection) return res.status(400).json({ error: "Choose the device profile and the connection." });
  await saveRecord({ kind: "tech", entryKey: req.params.key, data: d, by: req.member.email });
  res.json({ ok: true });
}));
studyResearchRouter.delete("/study/research/team/tech/:key", ...T, ah(async (req, res) => {
  await deleteRecord("tech", null, req.params.key);
  res.json({ ok: true });
}));
