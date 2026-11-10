// Ossevia validation study (2026-11-10, stage 93). One person = one application: screening answers, consent, background
// form, then the platform admin approves it and Ossevia opens free of charge for a set period.
// The study rules live in docs: "Ossevia validation study: research proposal" (Appendices E and F).
// Nothing here changes how Ossevia works for anyone else. Access is an ordinary "granted" entitlement (lib/entitlements.js),
// so it ends by itself when its days run out.
import { sendMail } from "./mailer.js";
import { pool } from "../db/pool.js";
import { addPaid, ensureEntitlementTables } from "./entitlements.js";

export const CONSENT_VERSION = 1;
const DAY = 86_400_000;

export const GROUPS = {
  anatomy: { letter: "A", label: "Anatomy" },
  kinesiology: { letter: "B", label: "Kinesiology and biomechanics" },
  clinical: { letter: "C", label: "Clinical rehabilitation" },
};
export const TRACKS = { expert: "Expert reviewer", lecturer: "Lecturer" };

// What each track may use. Experts only look at 3D content. Lecturers also run live lectures (30 students, 8 hours a month).
export const ACCESS_PLAN = {
  expert: { planKey: "lecturer_study", features: ["medvr"] },
  lecturer: { planKey: "lecturer_live30", features: ["medvr"] },
};

export const INFO_SHEET = [
  "The study checks whether Ossevia's 3D content is correct and whether lecturers can and will use it in their teaching.",
  "Experts rate a sample of Ossevia's content. Lecturers do a few teaching tasks, answer short questionnaires while Ossevia is open beside them, and some then use it in their own classes for 4 to 6 weeks.",
  "You get free use of Ossevia for a set period. This does not depend on what you say about it.",
  "Taking part is voluntary. You can stop at any time without giving a reason, and nothing happens to your job, studies or other services if you decline or stop.",
  "The risks are small: your time, and perhaps some discomfort in giving critical feedback. The benefit is early access and a say in how Ossevia develops.",
  "The person who built Ossevia leads the study, so sessions are run by someone outside the Ossevia team and honest criticism is wanted.",
  "Your answers are kept under a research code, stored securely, shown only in groups or as quotations without your name, and shared only in de-identified form.",
];

export const CONSENT_ITEMS = [
  { key: "read", text: "I have read the information above and my questions were answered.", required: true },
  { key: "voluntary", text: "I take part voluntarily and can withdraw at any time without giving a reason.", required: true },
  { key: "questionnaires", text: "I agree to complete the questionnaires while using Ossevia.", required: true },
  { key: "coded", text: "I understand my answers are kept under a research code and quotations are used only without my name.", required: true },
  { key: "removal", text: "I understand I can ask for my answers to be removed until analysis starts.", required: true },
  { key: "usage", text: "I agree that Ossevia may count how often I use its features, linked only to my research code.", required: true },
  { key: "recording", text: "I agree that interviews may be audio recorded and typed out (optional; if you decline, notes are taken instead).", required: false },
];

const clean = (v, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const oneOf = (v, list) => (list.includes(v) ? v : null);
const monthsAgo = (ym) => {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if (!m) return null;
  const now = new Date();
  return (now.getUTCFullYear() - Number(m[1])) * 12 + (now.getUTCMonth() + 1 - Number(m[2]));
};

// Rules from Appendix E. Returns { eligible, reasons: [plain words], group, clean: the answers kept }.
export function screen(input = {}) {
  const a = input || {};
  const reasons = [];
  const track = oneOf(a.track, ["expert", "lecturer"]);
  const course = oneOf(a.course, ["anatomy", "kinesiology", "clinical", "none"]);
  const teaching = oneOf(a.teaching, ["now", "past"]);
  const years = Number(a.years);
  const out = {
    track,
    course,
    courseName: clean(a.courseName, 120),
    teaching,
    lastTaught: clean(a.lastTaught, 7),
    years: Number.isFinite(years) ? Math.round(years * 10) / 10 : null,
    institution: clean(a.institution, 160),
    country: clean(a.country, 80),
    institutionType: oneOf(a.institutionType, ["university", "college", "other"]),
    builtOssevia: oneOf(a.builtOssevia, ["yes", "no"]),
    qualification: clean(a.qualification, 200),
    teachingSoon: oneOf(a.teachingSoon, ["yes", "no"]),
    hasDevice: oneOf(a.hasDevice, ["yes", "no"]),
    adult: oneOf(a.adult, ["yes", "no"]),
  };
  if (!track) reasons.push("Please choose whether you are applying as an expert reviewer or as a lecturer.");
  if (!course) reasons.push("Please say which course you teach.");
  else if (course === "none") reasons.push("The study is for people who teach anatomy, kinesiology or biomechanics, or clinical rehabilitation.");
  if (!teaching) reasons.push("Please say whether you are teaching it now.");
  else if (teaching === "past") {
    const ago = monthsAgo(out.lastTaught);
    if (ago === null || ago < 0) reasons.push("Please give the month you last taught it, for example 2026-03.");
    else if (ago > 12) reasons.push("You need to teach the course now, or to have taught it within the past 12 months.");
  }
  if (out.years === null || out.years < 0) reasons.push("Please say how many years you have taught.");
  else if (out.years < 2) reasons.push("You need at least 2 years of teaching experience.");
  if (!out.institution) reasons.push("Please say where you teach.");
  if (!out.builtOssevia) reasons.push("Please answer whether you built Ossevia content or work under the study leader.");
  else if (out.builtOssevia === "yes") reasons.push("People who built Ossevia content, or who report to or study under the study leader, cannot take part. This keeps the results fair.");
  if (track === "expert" && out.qualification.length < 3) reasons.push("Experts need to give their highest qualification or their clinical or research standing.");
  if (!out.hasDevice) reasons.push("Please say whether you can use a phone or laptop for the study.");
  else if (out.hasDevice === "no") reasons.push("You need a phone or laptop to take part.");
  if (!out.adult) reasons.push("Please say whether you are 18 or older.");
  else if (out.adult === "no") reasons.push("You must be 18 or older.");
  const group = course && course !== "none" ? course : null;
  return { eligible: reasons.length === 0, reasons, group, clean: out };
}

const BACKGROUND_DEVICES = ["phone", "laptop", "tablet", "other"];
// Appendix F. Group, years, institution and class size come with the screening answers where they overlap.
export function cleanBackground(input = {}) {
  const b = input || {};
  const miss = [];
  const out = {
    courses: clean(b.courses, 300),
    level: oneOf(b.level, ["diploma", "undergraduate", "postgraduate"]),
    device: oneOf(b.device, BACKGROUND_DEVICES),
    connection: oneOf(b.connection, ["stable", "limited"]),
    dataCost: oneOf(b.dataCost, ["never", "sometimes", "often"]),
    used3d: oneOf(b.used3d, ["yes", "no"]),
    toolName: clean(b.toolName, 120),
    toolFrequency: clean(b.toolFrequency, 60),
    comfort: Number.isInteger(Number(b.comfort)) && Number(b.comfort) >= 1 && Number(b.comfort) <= 5 ? Number(b.comfort) : null,
    teachingMode: oneOf(b.teachingMode, ["in-person", "online", "both"]),
    classSize: oneOf(b.classSize, ["under-30", "30-100", "over-100"]),
  };
  if (!out.courses) miss.push("which courses you teach");
  if (!out.level) miss.push("the level you teach");
  if (!out.device) miss.push("your main device");
  if (!out.connection) miss.push("your internet connection");
  if (!out.dataCost) miss.push("whether data cost is a problem");
  if (!out.used3d) miss.push("whether you have used a 3D teaching tool");
  if (out.used3d === "yes" && !out.toolName) miss.push("which 3D tool you used");
  if (out.comfort === null) miss.push("how comfortable you are with new teaching technology");
  if (!out.teachingMode) miss.push("how you usually teach");
  if (!out.classSize) miss.push("your usual class size");
  return { clean: out, missing: miss };
}

export function cleanConsent(input = {}) {
  const ticks = {};
  const missing = [];
  for (const c of CONSENT_ITEMS) {
    const on = !!(input && input[c.key]);
    ticks[c.key] = on;
    if (c.required && !on) missing.push(c.key);
  }
  return { ticks, missing };
}

let ready = null;
export function ensureResearchTables() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS research_applications (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        study_user_id    UUID NOT NULL UNIQUE,
        full_name        TEXT NOT NULL,
        email            TEXT NOT NULL,
        track            TEXT NOT NULL CHECK (track IN ('expert','lecturer')),
        group_key        TEXT NOT NULL CHECK (group_key IN ('anatomy','kinesiology','clinical')),
        teaching_soon    BOOLEAN NOT NULL DEFAULT false,
        screening        JSONB NOT NULL,
        background       JSONB NOT NULL,
        consent          JSONB NOT NULL,
        consent_version  INTEGER NOT NULL,
        consented_at     TIMESTAMPTZ NOT NULL,
        status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','revoked','withdrawn')),
        research_code    TEXT NOT NULL UNIQUE,
        entitlement_id   UUID,
        access_start     TIMESTAMPTZ,
        access_end       TIMESTAMPTZ,
        decided_at       TIMESTAMPTZ,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("ALTER TABLE research_applications ADD COLUMN IF NOT EXISTS approval_emailed_at TIMESTAMPTZ");
      // Stage 94: which phase the person is in, whether live lectures and questionnaires are on for them.
      await pool.query("ALTER TABLE research_applications ADD COLUMN IF NOT EXISTS phase INTEGER");
      await pool.query("ALTER TABLE research_applications ADD COLUMN IF NOT EXISTS live_on BOOLEAN");
      await pool.query("ALTER TABLE research_applications ADD COLUMN IF NOT EXISTS forms_on BOOLEAN NOT NULL DEFAULT true");
      await pool.query("ALTER TABLE research_applications ADD COLUMN IF NOT EXISTS first_phase INTEGER");
      // Study settings the platform admin can change: open access automatically, and for how many days.
      await pool.query(`CREATE TABLE IF NOT EXISTS research_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL)`);
      // Anonymous count of screening attempts (no name, no email), for the participant flow in the study report.
      await pool.query(`CREATE TABLE IF NOT EXISTS research_screening (
        id        BIGSERIAL PRIMARY KEY,
        at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        track     TEXT,
        course    TEXT,
        eligible  BOOLEAN NOT NULL
      )`);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export async function logScreening(track, course, eligible) {
  await ensureResearchTables();
  await pool.query("INSERT INTO research_screening (track, course, eligible) VALUES ($1,$2,$3)", [track || null, course || null, !!eligible]);
}

// Research code: E or L (expert / lecturer), the group letter, then a running number in that group, like LB-07.
async function nextCode(track, group) {
  const prefix = (track === "expert" ? "E" : "L") + GROUPS[group].letter + "-";
  const n = (await pool.query("SELECT count(*)::int AS n FROM research_applications WHERE research_code LIKE $1", [prefix + "%"])).rows[0].n;
  return prefix + String(n + 1).padStart(2, "0");
}

export async function createApplication({ studyUserId, fullName, email, screening, background, consent }) {
  await ensureResearchTables();
  const s = screening.clean;
  for (let i = 0; i < 5; i++) {
    const code = await nextCode(s.track, screening.group);
    try {
      const r = await pool.query(
        `INSERT INTO research_applications (study_user_id, full_name, email, track, group_key, teaching_soon, screening, background, consent, consent_version, consented_at, research_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now(), $11) RETURNING id, research_code`,
        [studyUserId, fullName, email, s.track, screening.group, s.teachingSoon === "yes", s, background, consent, CONSENT_VERSION, code]
      );
      return r.rows[0];
    } catch (e) {
      if (e.code === "23505" && String(e.constraint || "").includes("study_user_id")) throw Object.assign(new Error("You have already applied."), { status: 409 });
      if (e.code !== "23505") throw e; // a code clash: take the next number
    }
  }
  throw new Error("Could not make a research code. Please try again.");
}

const publicApp = (r) => {
  if (!r) return null;
  const now = Date.now();
  const end = r.access_end ? new Date(r.access_end).getTime() : null;
  return {
    status: r.status,
    researchCode: r.research_code,
    track: r.track,
    group: r.group_key,
    accessStart: r.access_start,
    accessEnd: r.access_end,
    active: r.status === "approved" && end !== null && end > now,
    ended: r.status === "approved" && end !== null && end <= now,
    consentedAt: r.consented_at,
  };
};

export async function applicationFor(studyUserId) {
  await ensureResearchTables();
  const r = await pool.query("SELECT * FROM research_applications WHERE study_user_id = $1", [studyUserId]);
  return publicApp(r.rows[0]);
}

// Platform admin: open Ossevia for `days`, counted from now. Re-approving after a revoke or an end starts a fresh period.
export async function approve(id, days) {
  await ensureResearchTables();
  await ensureEntitlementTables();
  const row = (await pool.query("SELECT * FROM research_applications WHERE id = $1", [id])).rows[0];
  if (!row) throw Object.assign(new Error("Applicant not found."), { status: 404 });
  if (row.status === "withdrawn") throw Object.assign(new Error("This person withdrew from the study."), { status: 409 });
  const plan = ACCESS_PLAN[row.track];
  // Live lectures follow the person's own switch (on by default for lecturers).
  const planKey = row.track === "lecturer" && row.live_on === false ? "lecturer_study" : plan.planKey;
  const eid = await addPaid({ scope: "person", holderKind: "staff", holderId: row.study_user_id, planKey, features: plan.features, days, source: "granted" });
  // Start the clock now: the period counts from approval, not from the first time the person opens the lab.
  await pool.query("UPDATE entitlements SET remaining_sec = $2, clock_started_at = now(), updated_at = now() WHERE id = $1", [eid, Math.round(days * 86_400)]);
  const end = new Date(Date.now() + days * DAY);
  const r = await pool.query(
    "UPDATE research_applications SET status = 'approved', entitlement_id = $2, access_start = now(), access_end = $3, decided_at = now() WHERE id = $1 RETURNING *",
    [id, eid, end]
  );
  return r.rows[0];
}

export async function extend(id, days) {
  await ensureResearchTables();
  const row = (await pool.query("SELECT * FROM research_applications WHERE id = $1", [id])).rows[0];
  if (!row || row.status !== "approved" || !row.entitlement_id) throw Object.assign(new Error("Only approved people can be extended."), { status: 409 });
  const base = Math.max(Date.now(), new Date(row.access_end).getTime());
  const end = new Date(base + days * DAY);
  await pool.query("UPDATE entitlements SET remaining_sec = GREATEST(0, EXTRACT(EPOCH FROM ($2::timestamptz - now()))::bigint), clock_started_at = now(), updated_at = now() WHERE id = $1", [row.entitlement_id, end]);
  return (await pool.query("UPDATE research_applications SET access_end = $2 WHERE id = $1 RETURNING *", [id, end])).rows[0];
}

// Closes access now. status: 'revoked' (admin) or 'withdrawn' (the person left the study).
export async function close(id, status) {
  await ensureResearchTables();
  const row = (await pool.query("SELECT * FROM research_applications WHERE id = $1", [id])).rows[0];
  if (!row) throw Object.assign(new Error("Applicant not found."), { status: 404 });
  if (row.entitlement_id) await pool.query("UPDATE entitlements SET remaining_sec = 0, clock_started_at = NULL, updated_at = now() WHERE id = $1", [row.entitlement_id]);
  return (await pool.query("UPDATE research_applications SET status = $2, access_end = LEAST(COALESCE(access_end, now()), now()), decided_at = now() WHERE id = $1 RETURNING *", [id, status])).rows[0];
}

// For the admin list. Includes counts against the planned numbers of the study.
export const TARGETS = { expert: 8, lecturer: 10 }; // per discipline group: 8 experts, 10 lecturers in Phase 2
export async function listApplications() {
  await ensureResearchTables();
  const rows = (await pool.query(
    `SELECT id, full_name, email, track, group_key, teaching_soon, screening, status, research_code, access_start, access_end, consented_at, created_at,
            (consent->'ticks'->>'recording')::boolean AS recording, approval_emailed_at, phase, live_on, forms_on, first_phase
       FROM research_applications ORDER BY created_at DESC`
  )).rows;
  const screening = (await pool.query("SELECT count(*)::int AS screened, count(*) FILTER (WHERE eligible)::int AS eligible FROM research_screening")).rows[0];
  const now = Date.now();
  const list = rows.map((r) => {
    const end = r.access_end ? new Date(r.access_end).getTime() : null;
    return {
      id: r.id, name: r.full_name, email: r.email, track: r.track, group: r.group_key, teachingSoon: r.teaching_soon,
      institution: r.screening?.institution || "", country: r.screening?.country || "", years: r.screening?.years ?? null,
      status: r.status, researchCode: r.research_code, accessStart: r.access_start, accessEnd: r.access_end,
      active: r.status === "approved" && end !== null && end > now, ended: r.status === "approved" && end !== null && end <= now,
      recording: !!r.recording, emailed: !!r.approval_emailed_at,
      phase: r.phase ?? (r.track === "expert" ? 1 : 2), live: r.live_on ?? r.track === "lecturer", forms: r.forms_on !== false, movedFrom: r.first_phase && r.first_phase !== (r.phase ?? 0) ? r.first_phase : null, appliedAt: r.created_at,
    };
  });
  const counts = {};
  for (const g of Object.keys(GROUPS)) {
    counts[g] = { expert: list.filter((a) => a.group === g && a.track === "expert" && a.status !== "withdrawn").length, lecturer: list.filter((a) => a.group === g && a.track === "lecturer" && a.status !== "withdrawn").length };
  }
  return { settings: await getSettings(), team: await getTeam(), applications: list, counts, targets: TARGETS, screened: screening.screened, screenedEligible: screening.eligible };
}

// ---- Settings: automatic opening ----
export async function getSettings() {
  await ensureResearchTables();
  const r = await pool.query("SELECT value FROM research_settings WHERE key = 'main'");
  const v = r.rows[0]?.value || {};
  const d = Math.round(Number(v.defaultDays));
  return { autoOpen: v.autoOpen !== false, defaultDays: Number.isFinite(d) && d >= 1 && d <= 365 ? d : 30 };
}
export async function setSettings({ autoOpen, defaultDays }) {
  const cur = await getSettings();
  const next = { autoOpen: typeof autoOpen === "boolean" ? autoOpen : cur.autoOpen, defaultDays: defaultDays ?? cur.defaultDays };
  await pool.query("INSERT INTO research_settings (key, value) VALUES ('main', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(next)]);
  return next;
}

// ---- Email on approval ----
export async function sendApprovalEmail(id, siteUrl) {
  const row = (await pool.query("SELECT * FROM research_applications WHERE id = $1", [id])).rows[0];
  if (!row || row.status !== "approved") return false;
  const team = await getTeam();
  const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const base = String(siteUrl || process.env.STUDY_SITE_URL || process.env.SITE_URL || "").replace(/\/+$/, "");
  const link = base ? `${base}/research` : "";
  const what = row.track === "expert" ? "the Ossevia 3D lab" : "Ossevia, including live lectures";
  const text =
    `Hello ${row.full_name},\n\nThank you for joining the Ossevia validation study. You now have free access to ${what}.\n\n` +
    `Your research code: ${row.research_code}\nAccess from ${day(row.access_start)} to ${day(row.access_end)}\n\n` +
    (link ? `Open your study page: ${link}\n\n` : "") +
    `You can start the questionnaires, save, and come back later to finish them. Keep your research code. It is used instead of your name when answers are analysed.\n\n` + teamLines(team).join("\n");
  const html =
    `<p>Hello ${row.full_name},</p><p>Thank you for joining the Ossevia validation study. You now have free access to ${what}.</p>` +
    `<p><strong>Research code:</strong> ${row.research_code}<br><strong>Access:</strong> ${day(row.access_start)} to ${day(row.access_end)}</p>` +
    (link ? `<p><a href="${link}">Open your study page</a></p>` : "") +
    `<p>You can start the questionnaires, save, and come back later to finish them. Keep your research code. It is used instead of your name when answers are analysed.</p>` +
    teamLines(team).map((l) => `<p style="color:#5b6470;font-size:13px;margin:4px 0">${l}</p>`).join("");
  let ok = false;
  try { ok = await sendMail({ to: row.email, subject: "Your free access to Ossevia is open", text, html, plain: true }); } catch { ok = false; }
  if (ok) await pool.query("UPDATE research_applications SET approval_emailed_at = now() WHERE id = $1", [id]);
  return ok;
}

// Called right after someone applies: opens access at once when automatic opening is on.
export async function openIfAuto(id, siteUrl) {
  const set = await getSettings();
  if (!set.autoOpen) return { opened: false, emailed: false };
  await approve(id, set.defaultDays);
  const emailed = await sendApprovalEmail(id, siteUrl).catch(() => false);
  return { opened: true, emailed };
}

// ---- Who runs the study (shown to participants; the platform admin can edit it) ----
export const DEFAULT_TEAM = {
  pi: { name: "Dr Martins Nweke", affiliations: ["David Umahi Federal University of Health Sciences, Uburu (Basic Medical Sciences)", "Durban University of Technology, Durban"] },
  coInvestigators: [{ name: "Professor Sam Ibeneme", affiliations: ["David Umahi Federal University of Health Sciences, Uburu"] }],
  ethics: { committee: "David Umahi Federal University of Health Sciences, Uburu, research ethics committee", reference: "" },
  contactEmail: "nwekemc@dufuhs.edu.ng",
  contactPhone: "+2347038734685",
};
const t1 = (v, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const people = (v) => (Array.isArray(v) ? v : []).slice(0, 8).map((p) => ({ name: t1(p?.name), affiliations: (Array.isArray(p?.affiliations) ? p.affiliations : []).map((a) => t1(a)).filter(Boolean).slice(0, 4) })).filter((p) => p.name);
export async function getTeam() {
  await ensureResearchTables();
  const v = (await pool.query("SELECT value FROM research_settings WHERE key = 'team'")).rows[0]?.value;
  return v ? { ...DEFAULT_TEAM, ...v } : DEFAULT_TEAM;
}
export async function setTeam(b = {}) {
  const cur = await getTeam();
  const pis = people([b.pi]);
  const next = {
    pi: pis[0] || cur.pi,
    coInvestigators: b.coInvestigators === undefined ? cur.coInvestigators : people(b.coInvestigators),
    ethics: { committee: t1(b.ethics?.committee ?? cur.ethics.committee), reference: t1(b.ethics?.reference ?? cur.ethics.reference, 80) },
    contactEmail: t1(b.contactEmail ?? cur.contactEmail, 120),
    contactPhone: t1(b.contactPhone ?? cur.contactPhone, 40),
  };
  await pool.query("INSERT INTO research_settings (key, value) VALUES ('team', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(next)]);
  return next;
}
// The plain lines shown on the intro page, the information sheet and the email.
export function teamLines(t) {
  const who = (p) => `${p.name}${p.affiliations?.length ? `, ${p.affiliations.join("; ")}` : ""}`;
  const lines = [`Principal investigator: ${who(t.pi)}.`];
  if (t.coInvestigators?.length) lines.push(`Co-investigator${t.coInvestigators.length > 1 ? "s" : ""}: ${t.coInvestigators.map(who).join("; ")}.`);
  lines.push(t.ethics.reference
    ? `Ethics approval: ${t.ethics.committee}, reference ${t.ethics.reference}.`
    : `Ethics: this study is submitted to the ${t.ethics.committee}. Approval is pending.`);
  const c = [t.contactEmail, t.contactPhone].filter(Boolean).join(" or ");
  if (c) lines.push(`Questions, or a request to remove your answers: ${c}.`);
  return lines;
}
