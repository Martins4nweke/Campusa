// Ossevia validation study, participant side (2026-11-10, stage 93). Mounted on the Study server.
// Public: the information sheet and the screening check. Signed in (lecturer account): apply, see status, withdraw.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { requireStudyUser, ensureStudyTables } from "../lib/studyAuth.js";
import {
  INFO_SHEET, CONSENT_ITEMS, GROUPS, screen, cleanBackground, cleanConsent, logScreening,
  createApplication, applicationFor, close, openIfAuto, ensureResearchTables,
} from "../lib/research.js";

export const studyResearchRouter = Router();

studyResearchRouter.get("/research/info", (_req, res) => {
  res.json({
    title: "Ossevia validation study",
    infoSheet: INFO_SHEET,
    consent: CONSENT_ITEMS,
    groups: Object.entries(GROUPS).map(([key, g]) => ({ key, label: g.label })),
  });
});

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
