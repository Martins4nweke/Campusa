import express from "express";
// Must load before any router file is imported: it patches Express 4 so a
// rejected promise in ANY async route handler (even one not wrapped in ah())
// goes to the error middleware below instead of hanging the request.
import "express-async-errors";
import cors from "cors";
import compression from "compression";
import path from "path";
import fs from "fs";
import http from "http";
import dotenv from "dotenv";
import { ensureAttendanceColumns } from "./lib/attendance.js";
import { sessionRouter } from "./routes/session.js";
import { periodLockGuard } from "./lib/periodLock.js";
import { breaksRouter } from "./routes/breaks.js";
import { assignmentsRouter } from "./routes/assignments.js";
import { examInvitesRouter } from "./routes/examInvites.js";
import { ensureExamModeSchema, sweepBreakOverruns } from "./lib/examModes.js";
import { ensureReminderSchema, sweepDueReminders } from "./lib/reminders.js";
import { ensureInviteSchema, sweepPilotReminders } from "./lib/medvrPilotInvite.js";
import { answersRouter } from "./routes/answers.js";
import { proctorRouter } from "./routes/proctor.js";
import { authRouter } from "./routes/auth.js";
import { staffRouter } from "./routes/staff.js";
import { builderRouter } from "./routes/builder.js";
import { gradingRouter } from "./routes/grading.js";
import { coursesRouter } from "./routes/courses.js";
import { platformAdminRouter } from "./routes/platformAdmin.js";
import { welcomeVideosRouter, videoscriptWebhook } from "./routes/welcomeVideos.js";
import { planStatusRouter } from "./routes/planStatus.js";
import { institutionAdminRouter } from "./routes/institutionAdmin.js";
import { hodRouter } from "./routes/hod.js";
import { subjectsRouter } from "./routes/subjects.js";
import { deanRouter } from "./routes/dean.js";
import { examsRecordsRouter } from "./routes/examsRecords.js";
import { signatoryRouter } from "./routes/signatory.js";
import { admissionRouter } from "./routes/admission.js";
import { lecturesRouter } from "./routes/lectures.js";
import { lectureSessionRouter } from "./routes/lectureSession.js";
import { livekitRouter } from "./routes/livekit.js";
import { meetingsRouter } from "./routes/meetings.js";
import { meetingsV2Router } from "./routes/meetingsV2.js";
import { meetingsA2Router } from "./routes/meetingsA2.js";
import { meetingNotesRouter } from "./routes/meetingNotes.js";
import { inclassRouter } from "./routes/inclass.js";
import { deliveryRouter } from "./routes/delivery.js";
import { meetingDocumentsRouter } from "./routes/meetingDocuments.js";
import { departmentBrandRouter } from "./routes/departmentBrand.js";
import { courseRegFormRouter } from "./routes/courseRegForm.js";
import { classListRouter } from "./routes/classList.js";
import { programmeListsRouter } from "./routes/programmeLists.js";
import { startNightlyAutoRoster } from "./lib/autoRoster.js";
import { medvrPilotRouter } from "./routes/medvrPilot.js";
import { medvrNoteCheckRouter } from "./routes/medvrNoteCheck.js";
import { medvrOsseviaRouter } from "./routes/medvrOssevia.js";
import { courseTeamRouter } from "./routes/courseTeam.js";
import { gradedEditRouter } from "./routes/gradedEdit.js";
import { departmentServicesRouter } from "./routes/departmentServices.js";
import { medvrVoiceRouter } from "./routes/medvrVoice.js";
import { lectureDocumentsRouter } from "./routes/lectureDocuments.js";
import { studentAuthRouter } from "./routes/studentAuth.js";
import { studentPortalRouter } from "./routes/studentPortal.js";
import { transcriptRouter } from "./routes/transcript.js";
import { officialTranscriptRouter } from "./routes/officialTranscript.js";
import { academicVerificationRouter } from "./routes/academicVerification.js";
import { semesterRegistrationRouter } from "./routes/semesterRegistration.js";
import { staffDmRouter } from "./routes/staffDm.js";
import { platformMessagesRouter } from "./routes/platformMessages.js";
import { studentMessagesRouter } from "./routes/studentMessagesRoutes.js";
import { announcementsRouter } from "./routes/announcements.js";
import { pushRouter } from "./routes/push.js";
import { subscriptionRouter, paystackWebhook } from "./routes/subscription.js";
import { departmentPlanRouter } from "./routes/departmentPlan.js";
import { admissionListsRouter } from "./routes/admissionLists.js";
import { shareCardRouter } from "./routes/shareCard.js";
import { departmentDocumentsRouter } from "./routes/departmentDocuments.js";
import { thesisCheckRouter } from "./routes/thesisCheck.js"; // thesis format checker (2026-11-23)
import { uiThemeRouter } from "./routes/uiTheme.js"; // look and feel A/B/C (2026-11-23)
import { homeRouter } from "./routes/home.js"; // staff overview and student home (2026-11-23)
import { manuscriptsRouter } from "./routes/manuscripts.js"; // manuscript checker (2026-11-23)
import { plannerRouter } from "./routes/planner.js"; // study planner PDF (2026-11-23)
import { msiriRouter } from "./routes/msiri.js"; // Msiri trial randomisation (2026-11-23)
import { timetableRouter } from "./routes/timetable.js"; // course outlines and timetables (2026-11-25)
import { samRouter } from "./routes/sam.js"; // Sam reference checker (2026-11-24)
import { reviewRouter } from "./routes/review.js"; // Review workspace, systematic review screening (2026-11-24)
import { toolLocksRouter } from "./routes/toolLocks.js"; // platform admin tool switches (2026-11-23)
import { logoRouter } from "./routes/logo.js";
import { programmeAdvertsRouter } from "./routes/programmeAdverts.js";
import { paymentsRouter } from "./routes/payments.js";
import { accountBookRouter } from "./routes/accountBook.js";
import { admissionsOverviewRouter } from "./routes/admissionsOverview.js";
import { applicationsRouter } from "./routes/applications.js";
import { admissionSetupRouter } from "./routes/admissionSetup.js";
import { admissionReviewRouter } from "./routes/admissionReview.js";
import { graduationRouter } from "./routes/graduation.js";
import { turnRouter } from "./routes/turn.js";
import { surveysRouter } from "./routes/surveys.js";
import { tutorialsRouter } from "./routes/tutorials.js";
import { twoStepRouter } from "./routes/twoStep.js";
import { pdfStudioRouter, ensurePdfStudioSchema } from "./routes/pdfstudio.js";
import { sessionsRouter } from "./routes/sessions.js";
import { studentSecurityRouter } from "./routes/studentSecurity.js";
import { mountSecurity } from "./lib/security.js";
import { sessionAccessGuard, ensureSessionTokenSchema } from "./lib/sessionAccess.js";
import { tooBigMessage } from "./lib/uploadRules.js";
import { demoRequestRouter } from "./routes/demoRequest.js";
import { attachSignaling } from "./ws/signaling.js";
import { demoResetRouter, demoResetEnabled } from "./routes/demoReset.js";
import { fileURLToPath as demoFileUrlToPath } from "url";
import { startLectureWatchdog } from "./lib/lectureWatchdog.js";
import { startPlanExpiryJob } from "./lib/planExpiry.js";
import { pool } from "./db/pool.js";

dotenv.config();

// Production boot guard: the insecure fallback secret (also hardcoded in
// lib/auth.js and ws/signaling.js) is fine for local dev — nobody's JWTs
// need to survive a laptop restart — but signing real staff/session
// tokens with a secret that's sitting in this repo's source would let
// anyone forge a valid token for any account. Refuse to start in
// production with it unset or left at that default, rather than silently
// running insecurely. Local dev (no NODE_ENV=production) is unaffected.
const INSECURE_DEFAULT_JWT_SECRET = "campusa-dev-secret-change-me";
if (process.env.NODE_ENV === "production") {
  const secret = process.env.JWT_SECRET;
  if (!secret || !secret.trim() || secret === INSECURE_DEFAULT_JWT_SECRET) {
    console.error(
      "Refusing to start: NODE_ENV=production but JWT_SECRET is unset (or still the insecure dev default).\n" +
        "Set a real, random JWT_SECRET in this environment's config (e.g. Render's environment " +
        "variables) before deploying — for example: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
    );
    process.exit(1);
  }
}

if (process.env.NODE_ENV === "production" && !process.env.CORS_ORIGIN) {
  console.warn("SECURITY: CORS_ORIGIN is not set, so any website can call this API from a browser. Set it on Render to your Vercel address.");
}

// Safety net: an async route handler that isn't wrapped (see lib/asyncRoute.js)
// turns a thrown error into an unhandled rejection, which crashes the whole
// process by default — taking down every other student's and staff's
// in-flight request with it. Log and keep running instead; the one request
// that hit the bug still fails, but nobody else's does.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection (server kept running):", err);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception (server kept running):", err);
});

const app = express();
const PORT = process.env.PORT || 4000;
const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || "./src/uploads");

// CORS_ORIGIN, unset, keeps the previous no-restriction cors() behavior
// (needed for local dev, and for any deployment that hasn't set this
// yet) — set it once the Vercel client's real URL is known to stop
// accepting requests from arbitrary origins. Comma-separated for more
// than one allowed origin (e.g. a preview deployment alongside prod).
// CORS_ORIGIN entries may contain one * for a college subdomain, e.g. https://*.campusa.co.za
function corsOriginCheck(list) {
  const rules = list.map((e) => (e.includes("*") ? new RegExp("^" + e.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[a-z0-9-]+") + "$", "i") : e));
  return (origin, cb) => {
    if (!origin) return cb(null, false); // not a browser cross-site call: same outcome as the old list
    cb(null, rules.some((r) => (typeof r === "string" ? r === origin : r.test(origin))));
  };
}
const corsOrigin = process.env.CORS_ORIGIN;
const corsOptions = corsOrigin
  ? { origin: corsOriginCheck(corsOrigin.split(",").map((o) => o.trim()).filter(Boolean)) }
  : undefined;
// Kraist PDF Editor browser extension: pages of an installed extension (chrome-extension:// or edge-extension://) may call ONLY the
// sign-in and Kraist PDF Editor routes below. Every other route keeps the CORS_ORIGIN rule above.
const normalCors = cors(corsOptions);
const extensionCors = cors({ origin: true });
const extensionAllowed = (req) =>
  /^(chrome|edge)-extension:\/\//.test(req.headers.origin || "") &&
  (req.path === "/api/auth/login" || req.path === "/api/auth/login/mfa" || req.path.startsWith("/api/pdfstudio/"));
app.use((req, res, next) => (extensionAllowed(req) ? extensionCors : normalCors)(req, res, next));
// Compress JSON/text replies (2026-09-29 speed pass) — big lists
// (payments, account book, applications, students) shrink ~70-80%.
app.use(compression({ threshold: 1024 }));
// VideoScript's signed "video ready" message: read as raw bytes (before express.json) so its signature can be checked.
app.post("/api/videoscript/webhook", express.raw({ type: "*/*", limit: "1mb" }), videoscriptWebhook);
// Paystack's "payment succeeded" message: raw bytes too, so its signature can be checked (routes/subscription.js).
app.post("/api/subscription/webhook/paystack", express.raw({ type: "*/*", limit: "1mb" }), paystackWebhook);
app.use(express.json({ limit: "2mb" }));
mountSecurity(app); // security headers + sign-in / reset / sign-up rate limits (lib/security.js)
// Proctor snapshots and answer photos now upload straight to Supabase
// Storage (see lib/storage.js) rather than this local disk — but this
// mount is left in place rather than removed, since Render's filesystem
// is ephemeral/ non-persistent anyway and nothing currently depends on
// files surviving here; it's harmless, costs nothing, and covers any
// leftover local file from before this change or from local dev.
app.use("/uploads", express.static(UPLOAD_ROOT));

// Deliberately touches the database, not just the Node process — an
// external scheduler pinging this URL keeps two things alive at once:
// it wakes Render's free-tier server back up from its idle sleep, and
// the SELECT itself counts as activity against Supabase's free-tier
// "pause after a week of inactivity" clock. See DEPLOYMENT.md
// "Keeping the free tiers awake" for how to schedule the actual pings —
// nothing inside this process can do that reliably, since the process
// itself is what's asleep when a ping is needed.
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, db: "up", time: new Date().toISOString() });
  } catch (err) {
    console.error("Health check: database unreachable:", err.message);
    res.status(503).json({ ok: false, db: "down" });
  }
});

// Order matters here in a way that's easy to get wrong: each router
// below that gates itself with `.use(requireStaff)` / `.use
// (requireStudent)` (no path argument) intercepts EVERY /api/* request
// that reaches it — not just requests matching one of its own routes —
// since Express runs a router's own middleware before it tries to match
// any of that router's specific routes. So every public (no-auth)
// router MUST be mounted before any gated one, or a gated router
// mounted earlier will 401 a public request before it ever reaches the
// public router meant to handle it. (Caught exactly this bug during
// testing: lecturesRouter mounted ahead of lectureSessionRouter/
// studentAuthRouter was swallowing their requests with "Sign in
// required.") Public routers first, then every requireStaff-gated
// one, then every requireStudent-gated one.
// Online demo only (CAMPUSA_DEMO_MODE=yes and friends, see routes/demoReset.js): VideoScript's reset address.
// On the live server these variables are not set, so the address does not exist.
if (demoResetEnabled()) {
  app.use("/api", demoResetRouter);
  console.log("DEMO MODE: VideoScript reset address is on (/api/demo/videoscript-reset). Never set CAMPUSA_DEMO_MODE on the live server.");
}
app.use("/api", periodLockGuard); // a closed academic period is read-only for staff writes (lib/periodLock.js)
app.use("/api", sessionAccessGuard); // exam calls must carry the session token issued at join (lib/sessionAccess.js); everything else passes straight through
app.use("/api", sessionRouter); // public
app.use("/api", breaksRouter); // scratch/standard + breaks: student routes by session id, staff routes path-scoped with requireStaff
app.use("/api", examInvitesRouter); // email the roster with per-student local exam time; student time-zone capture
app.use("/api", assignmentsRouter); // course assignments: path-scoped requireStaff (/staff/...) and requireStudent (/student/...)
app.use("/api", answersRouter); // public
app.use("/api", proctorRouter); // public
app.use("/api", authRouter); // public
app.use("/api", pdfStudioRouter); // Kraist PDF Editor extension: path-scoped guards only (routes/pdfstudio.js)
app.use("/api", twoStepRouter); // public "/auth/login/mfa" + path-scoped requireStaff "/staff/2fa/..." (routes/twoStep.js)
app.use("/api", sessionsRouter); // path-scoped requireStaff "/staff/sign-out-everywhere" (routes/sessions.js)
app.use("/api", lectureSessionRouter); // public
app.use("/api", meetingsRouter); // staff audio meetings (LiveKit, audio only)
app.use("/api", meetingsV2Router); // meetings v2 stage A1: student meetings, invites, call settings, blocks, admin switches (per-route auth)
app.use("/api", meetingsA2Router); // meetings v2 stage A2: ringing, reminders, field-test log
app.use("/api", meetingNotesRouter); // meetings v2 stage B: messages and voice notes that get through when the sound does not
app.use("/api", inclassRouter);
app.use("/api", deliveryRouter); // lecture delivery part 2 (2026-11-16)
app.use("/api", meetingDocumentsRouter); // document share in meetings (2026-11-17) // lectures held in class: check-in code, tick list, Excel attendance (each route checks its own sign-in)
app.use("/api", departmentBrandRouter); // department names and logos for an institution that switched it on (per-route auth)
app.use("/api", courseTeamRouter); // leave a course, HOD removes a lecturer (per-route auth)
app.use("/api", departmentServicesRouter); // departments teaching other departments (per-route auth)
app.use("/api", gradedEditRouter); // reopen finalized grades, correct a question after the exam (per-route auth)
app.use("/api", classListRouter); // HOD class lists + Excel export (per-route auth)
app.use("/api", medvrOsseviaRouter); // platform admin only: Ossevia accounts list and CSV (account facts, never notes)
app.use("/api", medvrNoteCheckRouter); // note tapping: "Check this note" (Claude) and "Not useful" reports; staff routes path-scoped, admin list
app.use("/api", medvrPilotRouter); // 3D lab pilot: named students, consent, camera check events (per-route auth)
app.use("/api", programmeListsRouter); // programme course lists, subject lists, professional exam per course (per-route auth)
app.use("/api", courseRegFormRouter); // course registration form: student request, HOD stamp, coordinator signature (per-route auth)
app.use("/api", livekitRouter); // Meet-style lectures (LiveKit): student token + staff routes, each gated on its own
app.use("/api", medvrVoiceRouter); // Ossevia 3D lab: short-lived speech-to-text key for the lecturer of a live lecture (routes/medvrVoice.js)
app.use("/api", lectureDocumentsRouter); // documents shown in live lectures (staff routes use requireStaff; students via attendance) (routes/lectureDocuments.js)
app.use("/api", studentAuthRouter); // public
app.use("/api", turnRouter); // public — short-lived TURN credentials only, never the provider secret key
app.use("/api", surveysRouter); // anonymous feedback surveys: "/surveys/staff|student/..." (own guards) + "/platform-admin/surveys..." (routes/surveys.js). Above every blanket requireStaff router.
app.use("/api", tutorialsRouter); // mixed: public "/public/tutorials", requireStaff/Student/Applicant viewers, platform-admin manager - all path-scoped (routes/tutorials.js). Above every blanket requireStaff router.
app.use("/api", departmentPlanRouter); // HOD buys a department plan: path-scoped "/staff/hod/departments/:id/plan", checks head-of-department itself. Above every blanket requireStaff router.
app.use("/api", subscriptionRouter); // personal subscriptions + card checkout: checks the token itself (staff or student); path-scoped to "/subscription". Above every blanket requireStaff router.
app.use("/api", pushRouter); // push notification subscriptions: checks the token itself (staff or student); path-scoped to "/push". Above every blanket requireStaff router.
app.use("/api", shareCardRouter); // public - name + logo for link previews of /apply/:short (routes/shareCard.js)
app.use("/api", logoRouter); // public — university logo image, cached (routes/logo.js). Above every requireStaff router.
app.use("/api", programmeAdvertsRouter); // public advert image + Admissions-HOD advert routes (path-scoped gate). Above every blanket requireStaff router.
app.use("/api", demoRequestRouter); // public — homepage "Request a demo" form, emails CONTACT_EMAIL only, no DB write
app.use("/api", applicationsRouter); // mixed: public ("/apply/..." — applicant portal sign-up/login/programme list) + requireApplicant path-scoped to "/applicant". MUST stay above every blanket requireStaff router.
// admissionRouter is mounted here, not lower down with the other
// requireStaff routers, because it also contains a genuinely public
// sub-router (a candidate accepting their own offer by token, no
// login) — see the "order matters" comment above: hodRouter/
// institutionAdminRouter/deanRouter/lecturesRouter below all gate with
// a path-less requireStaff that would otherwise 401 that public
// request before it ever reached here. admissionRouter's OWN gated
// parts (Registrar/Accounts) are path-scoped ("/registrar", "/accounts"),
// so mounting early doesn't loosen them.
app.use("/api", admissionRouter); // mixed: requireStaff+requireRegistrar ("/registrar/..."), requireStaff+requireAccounts ("/accounts/..."), and public ("/admission/offer/...")
app.use("/api", thesisCheckRouter); // mixed: requireStaff "/staff/thesis", requireStudent "/student/thesis", public "/thesis/verify". Above the blanket requireStaff routers so the public certificate check works.
app.use("/api", uiThemeRouter); // mixed: public "/ui-theme", platform admin "/platform-admin/ui-theme", institution admin "/institution-admin/ui-theme" (each route checks its own sign-in)
app.use("/api", homeRouter); // requireStaff "/staff/home", requireStudent "/student/home" (path-scoped)
app.use("/api", manuscriptsRouter); // mixed: requireStaff "/staff/manuscripts", requireStudent "/student/manuscripts", platform admin "/platform-admin/journals", public "/manuscripts/verify" (path-scoped)
app.use("/api", plannerRouter); // requireStaff "/staff/planner", requireStudent "/student/planner" (path-scoped)
app.use("/api", msiriRouter); // requireStaff "/staff/msiri", requireStudent "/student/msiri" + tool lock (path-scoped)
app.use("/api", timetableRouter); // requireStaff "/staff/timetable", requireStudent "/student/timetable" + tool lock (path-scoped)
app.use("/api", samRouter); // requireStaff "/staff/sam", requireStudent "/student/sam" + tool lock (path-scoped)
app.use("/api", reviewRouter); // requireStaff "/staff/review", requireStudent "/student/review" + tool lock (path-scoped)
app.use("/api", toolLocksRouter); // "/staff|student/tool-locks", platform admin "/platform-admin/tool-locks" (path-scoped)
app.use("/api", staffRouter); // requireStaff
app.use("/api", builderRouter); // requireStaff
app.use("/api", gradingRouter); // requireStaff
app.use("/api", coursesRouter); // requireStaff
app.use("/api", planStatusRouter); // requireStaff (+ requireInstitutionCoordinator for upgrade requests)
app.use("/api", platformAdminRouter); // requireStaff + requirePlatformAdmin
app.use("/api", welcomeVideosRouter); // requireStaff + requirePlatformAdmin, path-scoped to "/platform-admin/welcome-videos"
app.use("/api", institutionAdminRouter); // requireStaff + requireInstitutionCoordinator
app.use("/api", hodRouter); // requireStaff
app.use("/api", subjectsRouter); // requireStaff, path-scoped: professional-programme subjects + programme assessment settings (routes/subjects.js)
app.use("/api", deanRouter); // requireStaff
app.use("/api", examsRecordsRouter); // requireStaff + its own office-membership check
app.use("/api", signatoryRouter); // requireStaff + requireSignatory
app.use("/api", lecturesRouter); // requireStaff
app.use("/api", studentSecurityRouter); // requireStudent, path-scoped to "/student/security/..." (routes/studentSecurity.js)
app.use("/api", studentPortalRouter); // requireStudent
app.use("/api", transcriptRouter); // mixed: requireStudent ("/student/transcript/..."), requireStaff+requireAccounts ("/accounts/transcript-requests..."), requireStaff+requireSignatory ("/registrar/transcript-requests...")
app.use("/api", officialTranscriptRouter); // mixed: requireStudent ("/student/official-transcript/..."), requireStaff+requireAccounts ("/accounts/official-transcript-requests..."), requireStaff+requireTranscriptReviewer (Registrar/VC or Exams & Records — "/registrar/official-transcript-requests...")
app.use("/api", academicVerificationRouter); // mixed: requireStudent ("/student/academic-verification/..."), requireStaff+requireAccounts ("/accounts/academic-verification-requests..."), requireStaff+requireSignatory ("/registrar/academic-verification-requests...")
app.use("/api", semesterRegistrationRouter); // mixed: requireStudent ("/student/semester-registration/..."), requireStaff+requireAccounts ("/accounts/semester-registrations...") — both path-scoped, not blanket .use(), per the studentPortal.js fix above
app.use("/api", studentMessagesRouter); // requireStudent ("/student/messages") + requireStaff ("/staff/student-messages"), both path-scoped
app.use("/api", announcementsRouter); // requireStaff, path-scoped to "/staff/announcements" (routes/announcements.js)
app.use("/api", admissionListsRouter); // requireStaff + Admissions HOD / Registrar-VC, path-scoped to "/staff/admission-lists"
app.use("/api", staffDmRouter); // requireStaff, path-scoped to "/staff/staff-dm"
app.use("/api", platformMessagesRouter); // path-scoped: "/staff/platform-messages" (institution admin) and "/platform-admin/messages|announcements" (platform admin)
app.use("/api", departmentDocumentsRouter); // requireStaff, path-scoped to "/staff/department-documents"
app.use("/api", paymentsRouter); // requireStaff + Accounts/Coordinator/Registrar/VC, path-scoped to "/staff/payments"
app.use("/api", accountBookRouter); // requireStaff + Accounts/Coordinator/Registrar/VC (amount edits: Accounts only), path-scoped to "/staff/account-book"
app.use("/api", admissionsOverviewRouter); // requireStaff + Registrar/VC, Accounts, Coordinator or Admissions Office, path-scoped to "/staff/admissions-overview"
app.use("/api", admissionSetupRouter); // requireStaff + Admissions HOD, path-scoped to "/staff/admissions/..." ("/staff/admissions/me": any staff)
app.use("/api", admissionReviewRouter); // requireStaff + Registrar/VC or Admissions HOD ("/registrar/applications..."), requireStaff+requireAccounts ("/accounts/application-fees...")
app.use("/api", graduationRouter); // mixed: requireStaff+dean-ownership ("/staff/dean/faculties/:id/graduation..."), requireStaff+requireSignatory ("/registrar/graduation-..."), requireStudent ("/student/graduation/...")

// Online demo only (SERVE_CLIENT=yes): this server also serves the built website (client/dist), so the demo is one
// Render service with one address. The live site keeps using Vercel and does not set this.
if (process.env.SERVE_CLIENT === "yes") {
  const dist = demoFileUrlToPath(new URL("../../client/dist", import.meta.url));
  if (fs.existsSync(path.join(dist, "index.html"))) {
    const pageHeaders = (res) => {
      // The website needs the camera and microphone (lectures, exams); the API's stricter headers are for data.
      res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self), geolocation=()");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    };
    app.use(express.static(dist, { index: false, setHeaders: (res, file) => {
      pageHeaders(res);
      if (/[\\/]assets[\\/]/.test(file)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } }));
    app.get(/^\/(?!api\/|api$|uploads\/|ws$|ws\/).*/, (_req, res) => {
      pageHeaders(res);
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(dist, "index.html"));
    });
    console.log(`Serving the website from ${dist}`);
  } else {
    console.warn(`SERVE_CLIENT=yes but ${dist}/index.html was not found. Build the client first (npm run build in client).`);
  }
}

app.use((err, req, res, _next) => {
  // A refusal the person is told about (a 4xx: "You have no scheduled lectures yet", a missing field, a taken name) is
  // one quiet line; only real faults (5xx, or no status) print the whole stack.
  if (err && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) console.warn(`${req.method} ${req.originalUrl || req.url} -> ${err.status}: ${err.message}`);
  else console.error(err);
  // A file over an upload route's size cap: tell the person plainly (and what the limit is).
  if (err && err.name === "MulterError" && !res.headersSent) {
    if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: tooBigMessage(req.originalUrl || req.url) });
    return res.status(400).json({ error: "That upload could not be read. Please choose the file again." });
  }
  // Routes that validate input (e.g. builder.js's question shape checks,
  // gemini.js's key/quota errors) throw an Error with `.status` set so
  // the client gets a 4xx with a useful message instead of a generic 500.
  if (res.headersSent) return;
  // Database unreachable (Supabase down, DNS/network drop, pool timeout):
  // answer fast with a clear 503 instead of leaving the request hanging.
  const msg = String((err && err.message) || "");
  const dbDown =
    ["ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN"].includes(err && err.code) ||
    /Connection terminated|connection timeout|timeout exceeded when trying to connect/i.test(msg);
  if (dbDown) {
    return res.status(503).json({ error: "Can't reach the database right now. Please try again in a moment." });
  }
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  // Database errors can name tables and columns - never show those to the browser (kept in the server log only).
  const isDbError = !!(err && (err.severity || (typeof err.code === "string" && /^[0-9A-Z]{5}$/.test(err.code))));
  res.status(status).json({ error: status < 500 ? err.message : "Internal error", detail: isDbError || status >= 500 ? undefined : String(err.message || err) });
});

const HEARTBEAT_GRACE_MS = 45_000;

// Network resilience, server side: a session that's gone quiet longer than
// the grace window is marked 'lost', distinct from any proctoring flag —
// losing a connection is not the same claim as leaving the exam. It flips
// back to 'connected' automatically on the next heartbeat.
async function sweepStaleHeartbeats() {
  try {
    await pool.query(
      `UPDATE exam_sessions SET connection_status = 'lost'
       WHERE status = 'in_progress' AND connection_status = 'connected'
         AND last_heartbeat_at < now() - ($1 || ' milliseconds')::interval`,
      [HEARTBEAT_GRACE_MS]
    );
  } catch (err) {
    console.error("Heartbeat sweep failed:", err.message);
  }
}
setInterval(sweepStaleHeartbeats, 15_000);

// Auto-unpublish window (see DECISIONS.md "Student portal" /
// schema.sql's exams.available_until comment): a published exam whose
// available_until has passed quietly stops being joinable, without the
// coordinator having to come back and click Unpublish themselves. Runs
// on the same cadence as the heartbeat sweep above — cheap indexed
// query, no reason to poll less often than that.
async function sweepExpiredExams() {
  try {
    await pool.query(
      // Either limit closes the exam: the "Open for" hours (available_until) or
      // the "Closes" date-time (ends_at). Students already inside keep their own
      // deadline; unpublishing only stops new starts.
      `UPDATE exams SET is_published = false
       WHERE is_published = true
         AND ((available_until IS NOT NULL AND available_until < now())
              OR (ends_at IS NOT NULL AND ends_at < now()))`
    );
  } catch (err) {
    console.error("Expired-exam sweep failed:", err.message);
  }
}
setInterval(sweepExpiredExams, 15_000);

// Online demo only: a brand-new demo database gets its tables before the checks below (schema.sql is safe to
// repeat). The live server never does this here.
if (demoResetEnabled()) {
  try {
    await pool.query(fs.readFileSync(demoFileUrlToPath(new URL("./db/schema.sql", import.meta.url)), "utf8"));
    console.log("DEMO MODE: database tables checked.");
  } catch (err) {
    console.error("DEMO MODE: could not apply schema.sql:", err.message);
  }
}

// Exam session tokens table (lib/sessionAccess.js).
try {
  await ensureSessionTokenSchema();
} catch (err) {
  console.error("Session token table check failed:", err.message);
}

// Attendance heartbeat columns (see lib/attendance.js): added here so no
// separate migration step is needed; safe to run on every start.
try {
  await ensureAttendanceColumns();
} catch (err) {
  console.error("Attendance columns check failed:", err.message);
}

// Scratch/Standard columns and the breaks table (see lib/examModes.js).
try {
  await ensureExamModeSchema();
} catch (err) {
  console.error("Exam mode schema check failed:", err.message);
}
setInterval(sweepBreakOverruns, 15_000);

// Course reminders: table created here, due ones emailed every minute.
try {
  await ensureReminderSchema();
} catch (err) {
  console.error("Reminder schema check failed:", err.message);
}
let reminderSweepBusy = false;
setInterval(async () => {
  if (reminderSweepBusy) return;
  reminderSweepBusy = true;
  try { await sweepDueReminders(); } finally { reminderSweepBusy = false; }
}, 5_000); // fires within ~5 s of the exact minute

// Ossevia pilot: one reminder, a few days after the invitation, to students who have not agreed.
ensureInviteSchema().catch((err) => console.error("Pilot invite schema check failed:", err.message));
setInterval(sweepPilotReminders, 60 * 60 * 1000);
setTimeout(sweepPilotReminders, 60 * 1000);

// Kraist PDF Editor approval column on institutions (see routes/pdfstudio.js); safe to run on every start.
try {
  await ensurePdfStudioSchema();
} catch (err) {
  console.error("Kraist PDF Editor schema check failed:", err.message);
}

// Ends live lectures left running with no lecturer in the room (see lib/lectureWatchdog.js).
try {
  startLectureWatchdog();
} catch (err) {
  console.error("Lecture watchdog failed to start:", err.message);
}

// Locks institutions whose plan ended (7 days ago) or that never chose a plan (14 days) - see lib/planExpiry.js.
try {
  startPlanExpiryJob();
} catch (err) {
  console.error("Plan expiry job failed to start:", err.message);
}

const server = http.createServer(app);
attachSignaling(server); // WebRTC signaling relay, mounted at /ws on the same port

server.listen(PORT, () => {
  startNightlyAutoRoster(); // automatic rosters: nightly sync for programmes that switched it on
  console.log(`Campusa server listening on http://localhost:${PORT} (HTTP + /ws signaling)`);
});
