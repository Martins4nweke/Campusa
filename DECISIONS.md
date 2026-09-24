# Product decisions

Tracked here so they don't get lost between sessions — update this file as
more get made, rather than leaving them buried in chat.

## Course scoping & co-invigilation (decided 2026-09-22)

Institutions had a flat `institution → exams` structure where any
examiner in the institution could see and edit any exam. That's now
`institution → courses → modules (optional) → exams`, with a
permission model on top:

- **Coordinator** — whoever created the course. Can create/edit/publish
  exams under it, grade, manage the roster, create modules, and
  invite/remove co-invigilators. This is the only role that can invite
  someone else — "only who the coordinator added" is a hard rule, not
  just a UI default (see `course_invigilators` and `lib/courseAccess.js`
  on the server).
- **Co-invigilator** — added by the coordinator, by email, and only
  from an *existing* examiner account at the same institution (there's
  no separate invite/signup flow — examiner accounts are already
  institution-provisioned, so this reuses that rather than adding a
  second onboarding path). Gets **monitor + chat only**: can see the
  roster tile grid, the alert feed, resolve/appeal flags, and use the
  chat — cannot touch a question, publish state, grade, or the roster
  CSV, and cannot invite anyone else. Hitting a coordinator-only route
  returns the same 404 as an exam that doesn't exist at all, rather
  than a 403 that would confirm it's there.

A module is optional grouping for exams within a course (e.g.
"Thermodynamics" vs. "Kinetics" both under "PHY204") — an exam can sit
directly on a course with no module.

**Migration**: every exam that existed before this shipped (institution
-scoped only, no course) was backfilled into an auto-created `GENERAL`
course per institution, coordinated by that institution's
earliest-created examiner account, so nothing broke. New exams require
a real `courseId` going forward — there's no way to create one without
picking a course.

**Chat** is scoped **per exam sitting**, not a persistent per-course
channel — for discussing what invigilators are seeing while that
specific exam is live, alongside the tile grid it sits next to on the
monitoring dashboard. It's REST + polling (same ~4-6s cadence as the
roster/events feeds already on that page), not a new WebSocket channel
— simpler to build correctly, and "two or three invigilators typing
during an exam" doesn't need sub-second latency to be useful.

**Not done**: a course can only have one coordinator (no
co-coordinators or ownership transfer yet); a co-invigilator can't be
given partial rights (e.g. "can grade but not publish") — it's a flat
monitor-only tier for now, matching the brief.

## Data retention (decided 2026-09-22)

Two-tier policy:

1. **Answer records** (typed text, essay photo pages, MCQ selections,
   grades) — retained per the institution's normal exam-script policy
   (not yet specified; treat as indefinite/institution-controlled until
   they provide a number).

2. **Proctoring surveillance data** (face/screen snapshots, raw session
   video, event log):
   - Snapshots/video: **auto-delete 30–60 days after the exam's grade is
     finalized and the appeal window closes** — applies to every session,
     not just clean ones.
   - **Exception**: a flagged session under active dispute holds its
     media until the dispute resolves, plus a **14-day buffer**, then
     deletes.
   - The lightweight event log (timestamps, severity, event type — no
     images) is kept **longer than the raw media**, since it's far less
     sensitive and still useful as an audit trail if a grade is contested
     months later.

**Implemented (2026-09-22)**: `institutions.snapshot_retention_days` /
`flagged_hold_buffer_days`, `exams.grades_finalized_at` /
`appeal_window_days`, and `server/src/jobs/purgeRetention.js` — a runnable,
tested purge job. Verified: a session with an unresolved contested flag
is held; once resolved + buffer elapses, the snapshot image file is
deleted and the DB row kept with `purged_at` stamped (audit trail
survives; the image doesn't). Not yet done: scheduling the job to run
automatically (needs a cron entry or hosting-platform scheduler once
this is deployed somewhere).

## Cohort size (decided 2026-09-22)

Target: **150 students**, configurable lower per exam
(`exams.max_students`, enforced at join). Architecture: snapshot-tile
monitoring by default (cheap at 150), with full livestream reserved for
on-demand escalation of whichever few tiles an examiner actually opens —
this doesn't need to change as cohort size grows, since escalated
bandwidth scales with how many tiles are *open*, not how many students
are enrolled.

## Institution scoping (decided 2026-09-22)

Seeded for David Umahi Federal University of Health Sciences (DUFUHS) as
the reference institution. Students join by matric number against a
pre-authorized roster (CSV-imported), not free-typed names — this is
what "institution-scoped" means structurally: `institutions` →
`exams`/`students` → `exam_roster`.

## Live monitoring mode (decided 2026-09-22)

Snapshot wall by default + real peer-to-peer WebRTC for on-demand
escalation of individual tiles — not "watch all 150 live at once."
Reasoning: full-mesh WebRTC to one examiner's browser degrades well
before 150 concurrent streams (both server relay load and the
examiner's own browser decoding that many videos); a true all-live grid
at that scale needs a media relay server (SFU), which is a separate,
larger infrastructure decision to make only if simultaneous full-cohort
livestream is a hard requirement later.

## Examiner auth (decided 2026-09-22)

Local email+password accounts, JWT, scoped to institution. Chosen over
institution SSO for speed now; the dashboard reads only `req.examiner`
(id, institutionId, email) from the verified token, so swapping the auth
mechanism later doesn't touch dashboard code.

## Question builder (decided 2026-09-22)

An exam is created as a **draft** and is invisible to students
(`/join`/`/start` both reject it) until an examiner explicitly
publishes it, which requires ≥1 question. Three authoring paths, all
converging on the same append-and-validate code path
(`appendQuestions` in `server/src/routes/builder.js`): manual entry,
CSV upload, and Gemini-generated drafts from notes. AI drafts are
**never** written to the exam directly — `generate` returns them for
review, and a separate save step (reusing the same JSON-import
endpoint) is what actually adds them. This was a deliberate choice:
"AI wrote it" and "it's live on the exam" needed a human step between
them, same principle as AI grading below.

## AI-assisted grading (decided 2026-09-22)

Two mechanisms, one authoritative column (`answers.score`):

- **MCQ**: deterministic auto-score against the option flagged correct
  at question-creation time. No AI involved, no examiner step needed —
  this is exam logic, not judgment.
- **Essay**: Gemini suggests a score + confidence + rubric-coverage
  feedback (`ai_score`/`ai_confidence`/`ai_feedback`), but never
  touches `score` directly. An examiner must accept the suggestion or
  enter an override before it counts toward a total or an export —
  matching the original design brief's "confidence bar + override
  score" grading screen. A **photo-only** essay (handwritten, no typed
  text) is explicitly excluded from AI grading and flagged for manual
  review rather than attempted blind or silently skipped — this build
  has no OCR/vision step, and pretending otherwise would be worse than
  admitting the gap.

`grades_finalized_at` (used by the retention purge job already) is
only set once every submitted answer has a non-null `score` — so
finalizing can't silently zero out ungraded work.

**Not done**: OCR/vision grading of handwritten photos; a
student-facing results screen (grades exist and export via CSV, but
there's no "see your score" page yet — deliberately deferred until an
institution decides what a student should see before/without a formal
appeal).

## Camera device selection (decided 2026-09-22)

The device-check step now lists every camera the browser can see
(`navigator.mediaDevices.enumerateDevices`) once permission is
granted, and lets the student pick which one Invigil uses — not just
whichever the browser defaults to. This matters because some students
proctor through a virtual webcam (iVCam, DroidCam, OBS Virtual
Camera) bridging a phone or a better camera in, rather than a laptop's
built-in one; those show up in the same device list like any other
camera, so no special-casing was needed beyond exposing the picker.
The choice is remembered (`sessionStorage`, keyed by session id) and
reused when the exam actually starts, with a fallback to the
browser's default if the chosen device has disappeared by then (e.g.
the virtual-camera app was closed between device-check and exam
start) rather than hard-blocking the student over a stale device id.

## Compliance enforcement — screen sharing + fullscreen (decided 2026-09-22, generalized 2026-09-22)

Two things are mandatory for the entire exam, not just checked once at
the start: sharing the **entire screen** (not a window or tab) and
staying in **fullscreen**. Breaking either one is treated the same way,
sharing one mechanism:

1. A **full-screen blocking overlay** covers the exam immediately —
   the student can't keep answering while either condition is broken.
   (Chosen over a dismissible banner: a banner lets the exam continue
   unmonitored for however long the student ignores it.) The overlay's
   heading names whichever condition(s) actually broke.
2. A **3-minute penalty delay** before the "Resume" button is even
   clickable — breaking compliance and instantly restoring it isn't
   free, so it isn't a way to grab a few seconds of unmonitored screen
   whenever convenient.
3. A **5-minute hard ceiling** from the moment either condition first
   broke: if both aren't restored by then, the exam **auto-submits**
   whatever's answered so far — same behavior and same
   `auto_submitted` status as running out of time. This is a second,
   independent timer from the exam's own deadline; either one firing
   submits (guarded so only the first actually does). If both screen
   sharing and fullscreen break at different moments, the clock starts
   at the *first* one and only clears once *both* are fixed — a
   student can't reset the countdown by fixing one and breaking the
   other.

**Entire-screen sharing is now actually enforced, not just hinted.**
The share picker still hints `displaySurface: "monitor"` to steer the
browser toward "Entire Screen" by default, but the resulting stream is
also checked after the fact (`MediaStreamTrack.getSettings().displaySurface`)
at both the initial share and every resume — a window or tab share is
rejected outright (tracks stopped, student told to try again) rather
than silently accepted. When the browser doesn't report a capture
surface at all (`displaySurface === undefined` — some non-Chrome
browsers), the check fails open rather than blocking a student for
something outside their control, but an `info`-level proctor event
(`capture_surface_unknown`) is logged so this isn't silently invisible
to the examiner.

**Exiting fullscreen is now enforced identically to stopping screen
share** — it triggers the same blocking overlay, the same 3-minute
resume delay, and counts toward the same 5-minute auto-submit ceiling.
Fullscreen entry at exam start is best-effort (some browser/OS
combinations block a page from forcing it at all); the "stay in
fullscreen" rule only activates once the student is confirmed to have
actually entered fullscreen at least once, so nobody is penalized for
a restriction their own browser imposed before the exam even began.

**Acknowledged, not fixable by this build (or any web app)**: a
student using a **second device** (phone, tablet) to look up answers
or consult ChatGPT is invisible to screen-share/fullscreen monitoring
entirely, since neither captures anything outside the browser tab's
own machine. This is a procedural/institutional gap (e.g. physical
invigilators, phone lockers) rather than a code gap — no combination
of browser APIs can detect or prevent it.

**Not done**: distinguishing *why* an auto-submit happened (time vs.
compliance timeout) on the student-facing Submitted page — both
currently show the same "time's up" message. The real signal survives
either way in the proctor event log (`screen_share_stopped` /
`fullscreen_exit` / `compliance_timeout`) that the examiner dashboard
reads.

## Rejoin-after-window-closed bug (fixed 2026-09-22)

`/join` was enforcing the exam's `starts_at`/`ends_at` window on
*every* join attempt, including a student re-opening the join page for
an exam they had already joined (in progress) or already finished —
so once the window passed, a student who legitimately completed the
exam could no longer even reach their own "submitted" confirmation
page. Fixed by checking for an existing session *before* the window
and cohort-cap checks: those two checks now only ever gate creating a
**new** session, never retrieving one that already exists. `Join.jsx`
was also updated to route a rejoining student straight to whichever
screen matches their session's actual state (submitted → summary
page, started → exam room, neither → device-check) instead of always
restarting them at device-check.

## Examiner-generated join link (decided 2026-09-22)

Students previously had to be told an exam code by hand and type it
correctly alongside their matric number — an extra place to make a
typo. The question builder's exam view now has a "Share with
students" card showing a per-exam link
(`/j/<exam code>`) the examiner can **copy** or **email to the
roster**:

- **Copy link**: `navigator.clipboard.writeText`, no server round-trip.
- **Email roster**: fetches the roster's saved emails and opens the
  examiner's own email client via a `mailto:` link with every address
  in **BCC** (so students never see each other's addresses) and the
  join link in the body. No SMTP sending was added on the server side
  deliberately — this reuses whatever email account the examiner is
  already signed into, rather than this build taking on being a mail
  sender (and everything that comes with that: deliverability,
  bounce handling, an institution's spam policy).

Opening `/j/<code>` pre-fills **and locks** the exam-code field, so
the student only has to type their matric number — the roster check
is still what actually admits them, the link is just a UX shortcut
around typing the code correctly. The plain `/` join page (typed exam
code) still works as a fallback in case a link isn't received, since
the roster match is what actually gates entry either way; it isn't a
security boundary that the link removes.

## Continuous assessment (decided 2026-09-22)

Exams now come in two `kind`s — `main` and `ca` — and a course's CA
sittings pool together with its one main exam into a single combined
grade per student, instead of every exam only ever having its own
isolated grade table.

**Roster model**: the roster moved from **per-exam** (`exam_roster`,
uploaded separately for every sitting) to **per-course**
(`course_roster`, uploaded once). Every CA and the main exam under a
course now share the same student list automatically — a coordinator
doesn't re-upload the same cohort for each CA. `exam_roster` is left in
place, unused (`schema.sql` marks it "superseded"), rather than
dropped, so an existing deployment's row history isn't destroyed;
every route that used to query it (`session.js`'s `/join`,
`examiner.js`'s monitoring roster/events, `grading.js`'s essay list and
per-exam grade summary) now queries `course_roster` via the exam's
`course_id` instead. A pre-existing deployment's `exam_roster` rows are
backfilled into `course_roster` once by `schema.sql` (first row wins on
a matric-number collision across merged exams — they should describe
the same person).

**CA total mark**: set explicitly by the coordinator as
`exams.total_marks` at CA creation time (`POST /examiner/exams`,
`kind: "ca"`) — required, must be a positive number. Deliberately
**independent** of however the CA's own question points happen to sum;
a CA can be "out of 20" with questions that sum to 15, or vice versa.
`total_marks` stays `NULL` for a `main` exam, which instead uses the
sum of its question points, same as the single-exam grade table always
did.

**Exactly one main exam per course**: enforced in application code
(`POST /examiner/exams` in `builder.js`, a `COUNT(*) ... WHERE
course_id = $1 AND kind = 'main'` check before insert), not a DB
constraint — a `UNIQUE` or partial index can't easily express "at most
one row per course_id where kind = 'main'" across a table that also
holds every CA sitting for that course, and a DB-level attempt would
either need a generated/materialized column or a trigger for something
application code already gates cleanly.

**Pooling formula**, computed per student per course
(`GET /examiner/courses/:courseId/grades` in `grading.js`):

```
CA%      = (sum of a student's earned marks across the course's 'ca' exams)
           / (sum of those exams' total_marks) * course.ca_weight_percent

Main%    = (student's score on the course's one 'main' exam)
           / (sum of that exam's question points) * (100 - ca_weight_percent)

Combined = CA% + Main%
```

`ca_weight_percent` lives on `courses` (default 30, coordinator-editable
via `PATCH /examiner/courses/:courseId`) and is shared by every exam
under that course — there's no per-exam override.

**Missed CA / missed main = 0, but still counts in the denominator**:
a student who never sat a given CA (or the main exam) earns 0 marks for
it, but that exam's `total_marks` (or question-points sum, for main)
still counts on the possible side — it drags the pooled average down
rather than being excluded as if the exam never existed. This is
symmetric across CA and main deliberately: a no-show on the main exam
isn't quietly dropped from the combined figure either. Only students
who are on the course's roster appear in the combined table at all —
the roster, not "anyone who ever sat something," is the student list.

**CSV/Excel everywhere**: `server/src/lib/parseTable.js`
(`parseTableFile`) is the one place `.csv`/`.xlsx`/`.xls` parsing
happens now, used by both the question-CSV importer
(`builder.js`'s `import-csv` route, which used to call `csv-parse`
directly) and the new per-course roster importer
(`courses.js`'s `/roster/import`). Column matching in the roster
importer is case/formatting-insensitive (`matric_number`,
`Matric Number`, `MATRIC_NUMBER` all match) since a registrar's sheet
header rarely matches a fixed spelling exactly.

**Known caveat**: `parseTableFile`'s `.xlsx` support depends on the
`xlsx` npm package (^0.18.5), which `npm install` flags with a known
high-severity advisory (a prototype-pollution/ReDoS class issue in
that package's history). Accepted for now since exam file uploads are
already coordinator/examiner-only (never student-facing, never
untrusted-internet-facing) — same trust boundary as the CSV import this
replaces — but it's worth swapping for a maintained alternative
(`exceljs`, or pinning/patching once upstream ships a fix) before this
import path is ever opened to a less-trusted uploader.

## Lecturer self-registration (decided 2026-09-22)

Previously the only examiner accounts were seeded demo accounts — no
signup path existed. Added `POST /examiner/register` (`{ fullName,
email, password }`) alongside the existing `POST /auth/login`, in
`server/src/routes/auth.js`, reusing the same bcryptjs hashing and
`signExaminerToken`/response-shape conventions as login exactly (same
`{ token, examiner: { id, fullName, email, institutionId,
institutionName, institutionShort } }` shape the client already
expects).

- **Immediate access, no admin approval** — a successful signup logs
  the lecturer straight in, identical to a seeded account. There's no
  pending/approved state on `examiners`.
- **Institution assigned by email-domain match** — added
  `institutions.email_domain TEXT` (nullable; `NULL` means "not open
  for self-registration") and backfilled DUFUHS's row with
  `dufuhs.edu.ng`, taken from its seeded examiner emails
  (`invigilator@dufuhs.edu.ng`). On signup, the part of the email after
  `@` is matched case-insensitively against known institutions'
  `email_domain`. If nothing matches, signup is **rejected with a
  clear 400** ("We couldn't match your email to a registered
  institution...") rather than silently creating an orphaned account —
  there's currently no institution to assign them to, and no manual
  institution-picker fallback was added (single-institution deployment
  today; a picker can be added later if a second institution without a
  clean shared domain joins).
- **No domain restriction beyond the match itself, no extra
  verification** — anyone whose email domain matches a known
  institution can self-register; no email-confirmation link, no
  admin gate. This matches how the rest of the platform already
  trusts examiner accounts (an institution IT/exams office is assumed
  to control who has an `@institution-domain` mailbox in the first
  place — the same trust boundary the seeded accounts always had).
- Duplicate email → `409`. Invalid email format or a password under 8
  characters → `400`.

**Co-invigilation keeps working unmodified**: `POST
/examiner/courses/:courseId/invigilators` in `courses.js` already
looked up the invitee by email within the same institution (`SELECT
... FROM examiners WHERE institution_id = $1 AND lower(email) = $2`)
— it has no dependency on *how* that examiner account came to exist,
so a self-registered lecturer can be invited as a co-invigilator with
zero changes to that route. Verified live: registered a new
`@dufuhs.edu.ng` account, had the seeded coordinator invite it by
email, and it appeared in the course's invigilator list.

Client: `client/src/pages/ExaminerRegister.jsx` (new, mirrors
`ExaminerLogin.jsx`'s structure and CSS), routed at
`/examiner/register`. Login and register pages link to each other
("New lecturer? Register" / "Already have an account? Log in"). On
success it calls the same `setSession()` helper login uses, so the
rest of the examiner app can't tell the difference between a
self-registered and a seeded account.

## CA vs. main exam naming convention (decided 2026-09-22)

A CA sitting's title is now prefixed `CA — ` followed by whatever
descriptive name the coordinator types (e.g. "CA — Neuroplasticity"),
so the exam list reads unambiguously at a glance and one CA is
distinguishable from another under the same course.

- **Client-side auto-prefix, not server-enforced**: in
  `ExamBuilder.jsx`'s create-exam form, if `kind === 'ca'` and the
  typed title doesn't already start with "CA —" or "CA -" (checked
  case-insensitively, so a coordinator who already typed their own
  variant isn't double-prefixed), the prefix is prepended on submit. A
  live preview line ("Will be saved as: …") shows the coordinator
  exactly what will be saved before they submit. This is a UX nicety,
  not a data-integrity rule, so `builder.js`'s exam-creation route was
  deliberately left unchanged — it still accepts any title string
  (verified: posting a CA with an unprefixed title via the API
  directly succeeds, as intended), and the existing "exactly one main
  exam per course" application-level check was not touched.
- **Badge regardless of title**: both the exam-list sidebar and the
  active exam's header now show a small "CA" / "Main" pill
  (`.kind-ca` / `.kind-main` in `ExamBuilder.css`) next to the
  draft/published badge, driven by the exam's actual `kind` column —
  so a coordinator who somehow still typed an unexpected title (or an
  exam created via the API directly, bypassing the client) is still
  visually unambiguous.

## Gemini 503 retry + friendlier error (decided 2026-09-22)

`callGemini` in `server/src/lib/gemini.js` — the single chokepoint
every Gemini call goes through — now retries automatically on a `503`
response (Google's "model overloaded/high demand" signal), up to 2
retries with a 1s-then-2s backoff, before giving up. A network-level
`fetch` failure (DNS, connection reset) is treated the same way and
retried too, on the theory that it's plausibly transient as well.
Every other error status (400/401/403/404/other) fails immediately on
the first attempt, exactly as before — those aren't transient, and
retrying a bad-key or malformed-request error wastes time without
changing the outcome.

- If every attempt still comes back `503`, the error shown to the
  examiner is the friendly `"Gemini is busy right now — try again in
  a moment."` instead of the raw `"Gemini request failed (503): This
  model is currently experiencing high demand..."` text. The raw
  detail from each 503 attempt is still `console.error`'d server-side
  (with an attempt counter) for debugging — it's just not put in the
  user-facing message for this specific case.
- Every other error type (bad key, quota exhausted, malformed
  request, etc.) keeps surfacing its real detail exactly as before —
  those are actionable by a coordinator (e.g. "add a valid API key"),
  so hiding them behind a generic message would make the problem
  harder to fix, not easier.
- Verified with a standalone mocked-`fetch` test (not part of the
  project — this build has no test runner/`test` script — kept in the
  session scratchpad): 503 twice then success retries and eventually
  succeeds (3 fetch calls); 503 on every attempt exhausts retries (3
  calls) and surfaces the friendly message while the real Google
  detail is still logged; a 401 fails immediately (1 call, no retry)
  with the real "API key not valid" detail intact.

## Institution billing / paywall (decided 2026-09-22)

The platform owner (Uchay) charges OTHER institutions to use Invigil,
while DUFUHS (the pilot) stays free permanently. Manual/offline
billing — no Stripe/Paystack integration. Payment is collected outside
the app (bank transfer, invoice, etc.); the platform owner then marks
the institution as paid/unpaid through a proper in-app feature, not a
raw SQL instruction.

**Schema** (`institutions`): `is_exempt` (one-time, deliberate flag —
never touched by the routine billing PATCH route, only ever set by
hand/seed), `billing_status` ('active' | 'locked', default 'active'),
`billing_note` (free text — "Paid via transfer 2026-09-22, invoice
#114" — not structured invoicing), `billing_updated_at`. New
institutions default to `billing_status = 'active'` — a brand-new
institution the platform admin just created should be usable
immediately (e.g. to onboard/demo it) without an extra unlock step;
the platform admin locks it once they've actually issued an invoice
and it goes unpaid, rather than every institution starting locked out
by default. `examiners`: `is_platform_admin` — a super-admin flag
separate from and above the course-coordinator/co-invigilator tiers.

**Enforcement — lock access, keep data**: a locked institution's
examiners and students can't log in, self-register, or join an exam;
nothing is deleted, and access resumes immediately once marked active
again. Checked in three places:
1. **Login** (`POST /auth/login`) and **self-registration**
   (`POST /examiner/register`) — rejected before a token is even
   issued, so a locked-out examiner gets a clear answer immediately
   rather than a token that fails on first use.
2. **Every authenticated examiner request**, in `requireExaminer`
   (`lib/auth.js`) — this was JWT-only before (no DB hit). Since "locked
   access resumes immediately" and "billing lapses mid-session" both
   need to actually take effect without waiting for token expiry (8h),
   this now does one extra query per request: `SELECT is_exempt,
   billing_status FROM institutions WHERE id = $1`, an indexed
   primary-key lookup. That's cheap enough that the more-correct option
   (checking live, not just at login) was chosen over the cheaper
   JWT-only shortcut. Verified: a token issued while an institution was
   active gets rejected on the next authenticated request after that
   institution is locked, with no need to wait for the token to expire.
3. **Student join** (`POST /join`, `routes/session.js`) — the exam's
   institution is already loaded in that query (`e.* ... JOIN
   institutions i`), so this is a free check on the same row, not an
   extra query. Students are part of an institution's usage, so
   locking blocks them too, not just examiners.

**Status code — 402, not the 404-hides-existence pattern**: unlike a
course-scoped route where "doesn't exist" and "exists but you can't
see it" are deliberately indistinguishable (see co-invigilation
above), this is the caller's OWN institution being suspended, not
someone else's resource — there's nothing to hide the existence of.
402 Payment Required is semantically the right code, and the message
(`"Access for your institution is currently suspended — contact your
administrator."`) is direct rather than vague, since a rank-and-file
lecturer being told nothing actionable is worse than a professional,
non-alarming statement of fact. `client/src/lib/api.js` and
`examinerApi.js`'s shared error handling already surfaces
`err.message` from any non-2xx response into the existing
`error-box` on `Join.jsx` and `ExaminerLogin.jsx` — verified this
message comes through as-is, no swallowing, no "something went
wrong" generic fallback.

**Platform-admin routes** (`server/src/routes/platformAdmin.js`, new
router mounted in `index.js`), gated by `requireExaminer` +
`requirePlatformAdmin`:
- `GET /platform-admin/institutions` — every institution with billing
  state plus an examiner/course count for context.
- `PATCH /platform-admin/institutions/:id/billing` — `{ billingStatus,
  billingNote }`, validated to 'active'|'locked'. Deliberately does
  NOT allow changing `is_exempt` — that's DUFUHS's one-time exemption,
  not part of routine billing admin, so it can't be flipped by mistake
  through the same form used every month.
- `POST /platform-admin/institutions` — **new**. Investigated whether
  self-registration (`POST /examiner/register`) ever creates a new
  institution: it doesn't — it only MATCHES an email domain against an
  *existing* `institutions` row and rejects signup with a 400 if
  nothing matches (see "Lecturer self-registration" above). Before
  this route, there was no way to create a second institution at all,
  which means no second institution this whole paywall feature could
  ever apply to. This route is what lets the platform owner actually
  onboard a paying institution — `{ name, shortName, emailDomain }`,
  the same column set self-registration matches against.

**403, not 404, for `requirePlatformAdmin`**: an authenticated
examiner hitting `/platform-admin/*` without the flag gets a plain
403 ("Platform admin access required."), not the course-scoped 404
pattern. There is no "resource" being hidden here — the caller is a
known, authenticated examiner who simply lacks a tier, and knowing
that is actionable for them (or their platform admin) in a way that
pretending the route doesn't exist wouldn't be. This mirrors how the
course-coordinator/co-invigilator split already sometimes needs the
caller to know which tier they're missing rather than treating every
gap as "doesn't exist."

**Seeded platform-admin account** (`server/src/db/seed.js`):
`platformadmin@invigil.app` / `invigil-platform-admin`. Deliberately
NOT the DUFUHS demo coordinator (`invigilator@dufuhs.edu.ng`) —
conflating institution-level and platform-level roles on one account
would be confusing for the demo. Since `examiners.institution_id` is
`NOT NULL`, this account still has to belong to some institution row;
it's tied to DUFUHS purely for that FK reason — its
`is_platform_admin` powers are global (every institution, including
ones it has no other relationship with), not scoped to DUFUHS. DUFUHS
itself gets `is_exempt = true`, set both in `schema.sql`'s backfill
(for an existing deployment) and explicitly in `seed.js`'s `INSERT`
(seed.js `DELETE`s and re-`INSERT`s the DUFUHS row on every run, which
would otherwise silently wipe the backfilled flag back to the column
default on every reseed — caught this live while verifying the seed).

**Client** (`client/src/pages/PlatformAdmin.jsx`, route
`/platform-admin`): lists institutions with billing status/note, a
toggle to lock/mark-active with an editable note, and a form to create
a new institution. Reuses the existing `dash-*`/`builder-*`/`card`/
`chip-plain` CSS classes from `ExaminerDashboard.css`/`ExamBuilder.css`
rather than introducing a new visual language. Not linked from
`ExaminerNav` — a coordinator/lecturer isn't meant to see this; it's
reachable only by navigating to `/platform-admin` while signed in as
the seeded platform-admin account, which the page itself also checks
(`examiner.isPlatformAdmin`) and shows a clear message for anyone
else, on top of the server's own 403.

**Verified live** (Postgres + Express, `curl`): logged in as the
platform admin and listed institutions (DUFUHS shows `is_exempt:
true`); created a new institution ("Acme Polytechnic",
`acme.edu.ng`, defaulting to `billing_status: active`); registered a
lecturer at `lecturer@acme.edu.ng` and confirmed they were assigned to
Acme and could log in while active; locked Acme via the billing PATCH
and confirmed that lecturer's login now returns 402 with the clear
message, that a stale token issued before the lock is rejected on its
next authenticated request (not just at next login), and that a
DUFUHS examiner logs in unaffected throughout (exempt); created a
minimal course/exam/roster row for Acme to verify student `/join` is
also blocked while locked and succeeds immediately once unlocked, with
no other change; confirmed a non-platform-admin examiner gets a plain
403 hitting `/platform-admin/institutions`.

**Not done / deviations**: no invoicing/payment-amount tracking beyond
the free-text note (matches "manual/offline billing, not structured
invoicing" from the brief); no email notification to an institution
when it's locked or unlocked (the platform admin would need to tell
them directly, e.g. by phone/email, outside the app — same "collect
payment outside the app" boundary this whole feature already accepts).

### Promote/revoke platform admin by email (decided 2026-09-22)

Before this, the **only** way to create a second platform admin was a
seeded row in `seed.js` — every new hosted deployment that needed a
second admin (e.g. the platform owner's own personal address) would
otherwise need a raw SQL `UPDATE`/`INSERT` against production, exactly
the thing this feature was already built to get away from for billing.
Added to `server/src/routes/platformAdmin.js` (same router, same
`requireExaminer` + `requirePlatformAdmin` gate, same plain-403
rationale already documented above):

- **`GET /platform-admin/admins`** — lists every examiner currently
  flagged `is_platform_admin = true` (id, email, full_name, created_at).
- **`POST /platform-admin/admins`** — `{ email, fullName, password }`.
  - If an examiner with that email already exists, this just sets
    `is_platform_admin = true` on the existing row. `password` is
    ignored in that case (a promote action shouldn't silently rotate
    someone's existing credentials); `fullName`, if provided, DOES
    update `full_name` — harmless tidying, not a security-relevant
    change, unlike a password swap.
  - If no examiner exists for that email, one is created — `fullName`
    and `password` (min 8 chars, matching `/examiner/register`'s
    convention in `auth.js`) become required in that branch, hashed
    with bcryptjs exactly like every other examiner-creation path
    (register route, `seed.js`).
  - **Deliberately skips institution email-domain matching entirely**
    — that's the whole point. The motivating case is a `@gmail.com`
    address (e.g. `martins.nweke@gmail.com`) that will never match any
    institution's `email_domain` and so could never come through
    `/examiner/register`'s normal self-registration flow.
  - **Institution-association workaround**: since
    `examiners.institution_id` is `NOT NULL`, a domain-less
    admin-only account still needs to belong to *some* institution
    row. Rather than inventing a new mechanism, this follows the
    pattern the seeded `platformadmin@invigil.app` account already
    established (see `seed.js`'s comment on `PLATFORM_ADMIN_EMAIL`):
    tied to DUFUHS's institution id purely to satisfy the FK, with
    `is_platform_admin` — not institution membership — being what
    actually grants access; the account has no real relationship to
    DUFUHS. Looked up by `short_name = 'DUFUHS'` (not a hardcoded id,
    so it survives a fresh reseed) with a fallback to the
    first-created institution if DUFUHS doesn't exist in a given
    deployment, rather than hard-failing the whole feature.
  - Returns the created/promoted examiner's `id`, `email`, `fullName`,
    `isPlatformAdmin` — never the password hash.
- **`DELETE /platform-admin/admins/:examinerId`** — revokes the flag
  (sets `is_platform_admin = false`). **Guarded against removing the
  last remaining platform admin**: a `COUNT(*) WHERE is_platform_admin
  = true` check before the update rejects with a `400` if that count
  is `≤ 1`. Granting a permanent, unrevokable superpower with no undo
  is one gap; letting the *last* admin revoke themselves (or someone
  else revoke the last admin) and lock everyone out of the very
  console that grants/revokes the role is a worse one — it would
  recreate the exact "need raw SQL against production" problem this
  whole feature exists to eliminate. The check was cheap enough to add
  (one indexed count query) that there was no real tradeoff here, so
  it was implemented rather than just documented as a risk.
  - A platform admin CAN revoke their own access, same as revoking
    anyone else's, as long as at least one other admin remains — no
    special-casing "self" beyond the same last-admin-count guard
    everyone else is subject to.

**Client** (`client/src/pages/PlatformAdmin.jsx`): a new "Platform
admins" card, reusing the same `card`/`builder-card`/`question-list`/
`question-row`/`new-exam-form` classes the rest of the page already
uses — no new CSS. Lists current admins with a "Revoke" button per
row (confirms via `window.confirm` before calling the delete route,
same defensive-UX pattern as other destructive actions in this
codebase), and a form (email, full name, password — the latter two
labeled "required only if creating a new account" so it's clear
they're optional when promoting an existing examiner) that calls the
new `POST /platform-admin/admins` route. `client/src/lib/examinerApi.js`
gained `listPlatformAdmins`, `promotePlatformAdmin`,
`revokePlatformAdmin` alongside the existing platform-admin methods.

**Verified live** (Postgres + Express, `curl`): logged in as the
seeded platform admin; promoted a brand-new `martins.nweke@gmail.com`
account with a password — `201`, account created with
`is_platform_admin: true` and tied to DUFUHS's institution id (`FK`
workaround, confirmed via a direct query); logged in AS that new
account and confirmed it could hit `GET /platform-admin/institutions`
successfully (the flag grants real access, not just a cosmetic DB
field); promoted an *existing* DUFUHS lecturer
(`invigilator@dufuhs.edu.ng`) by email with no body fields beyond
email — confirmed it flipped the flag on the existing row rather than
erroring or creating a duplicate (`count(*) = 1` for that email both
before and after); `GET /platform-admin/admins` listed all three
admins at that point; revoked the lecturer's admin status and
confirmed their next `/platform-admin/institutions` request returned
`403`; revoked the gmail admin too, leaving only the seeded account,
then confirmed attempting to revoke that last remaining admin
returned `400` with the "can't remove the last remaining platform
admin" message and left it untouched.

## Production hosting readiness (decided 2026-09-22)

The deployment target is **client → Vercel, server → Render, database →
Supabase Postgres**, with proctor media moving to Supabase Storage. Five
changes, covered in order below: client base URL, DB SSL, prod start
script + JWT_SECRET guard, proctor media storage, CORS.

### Client can find the server in production

`client/src/lib/api.js` and `examinerApi.js` both used a hardcoded
`BASE = "/api"`, which only works because of Vite's dev proxy
(`vite.config.js`) forwarding `/api`/`/uploads`/`/ws` to
`localhost:4000` — there's no such proxy once the client (Vercel) and
server (Render) are different origins. Both now read
`const BASE = import.meta.env.VITE_API_URL || "/api"` — set, it points
straight at the deployed server; unset, local dev is unchanged.
**`VITE_API_URL` must include the trailing `/api`** (e.g.
`https://invigil-server.onrender.com/api`), not just the bare origin —
every call in `api.js`/`examinerApi.js` appends a path like `/join`
directly onto `BASE`, and the server mounts every route under `/api`
(see `server/src/index.js`), so a bare origin would 404 everything. This
is documented directly in `client/.env.example` since it's an easy
mistake otherwise.

`client/src/lib/rtc.js`'s `openSignalingSocket()` reuses the same
`VITE_API_URL`, but the `/ws` signaling relay is mounted on the server
root, not under `/api` — so it strips a trailing `/api` before
converting `http(s)://` to `ws(s)://`. Unset, it falls back to the
previous `window.location.host`-based logic (same-origin, works through
the dev proxy) unchanged.

`client/.env.example` documents `VITE_API_URL=http://localhost:4000/api`
as the local-pointed-at-local-server example and explains the production
value is the Render URL + `/api`.

### Database SSL for Supabase

`server/src/db/pool.js`'s `pg.Pool` now sets `ssl: { rejectUnauthorized:
false }` conditionally, auto-detected from `DATABASE_URL` itself: a
connection string containing `localhost`/`127.0.0.1` is treated as local
dev (no SSL — local Postgres commonly doesn't support/need it and can
reject an SSL request), anything else (Supabase's pooler hostname, or
any other real host) gets SSL. An explicit `DATABASE_SSL=true`/`false`
env var overrides the auto-detection if it's ever wrong for an unusual
setup.

**Why hostname-sniffing over `NODE_ENV === 'production'`**: the
connection target is what actually determines whether SSL is needed or
supported, not which mode the app process thinks it's running in — this
stays correct even if someone runs `NODE_ENV=production` against a local
DB for testing, or forgets to set `NODE_ENV` at all against a real
deployment.

**Why `rejectUnauthorized: false` is acceptable, not a downgrade**:
Supabase's connection pooler's certificate chain isn't reliably
verifiable from a generic Node client without bundling Supabase's own CA
— this is the standard, documented way Node apps connect to Supabase.
The connection is still TLS-encrypted; this only disables certificate
*pinning* against a chain that can't easily be verified here, it does
not fall back to a plaintext connection. Verified locally: `npm run
migrate` against the local Postgres (a `localhost` `DATABASE_URL`)
connects with `ssl: false` and succeeds exactly as before this change.

### Production start script + JWT_SECRET safety

`server/package.json` gained `"start": "node src/index.js"` (Render
runs `npm start` by convention); `"dev"` is left as-is since it's
already identical today — no reason to invent a difference that doesn't
exist yet.

`server/src/index.js` now checks, at boot, before the server starts
listening: if `NODE_ENV === 'production'` and `JWT_SECRET` is unset or
still equals the insecure default (`invigil-dev-secret-change-me`, the
same fallback `lib/auth.js` and `ws/signaling.js` use), it prints a
clear operator-facing error (what's wrong, and a one-liner to generate a
real secret) and `process.exit(1)` rather than starting up and silently
signing every examiner/session JWT with a secret that's sitting in this
repo's source. Local dev (no `NODE_ENV=production` set) is completely
unaffected — the insecure default still works exactly as before.
Verified: `NODE_ENV=production node src/index.js` with no `JWT_SECRET`
exits 1 with the clear message; the same command with a real
`JWT_SECRET` set starts normally; plain `npm start` (no `NODE_ENV`) with
the insecure default still boots and logs in successfully.

### Proctor snapshot / answer-photo storage — moved to Supabase Storage

Snapshot (`routes/proctor.js`) and handwritten-answer-page
(`routes/answers.js`) uploads previously wrote to local disk
(`multer.diskStorage`, under `UPLOAD_DIR`) and were served back via
`express.static('/uploads', ...)`. Render's filesystem is ephemeral (a
redeploy or restart wipes it) and not shared across instances, so this
was never viable past a single long-running local process. Both routes
now use `multer.memoryStorage()` — matching the memoryStorage +
`parseTableFile` convention `routes/courses.js`'s roster-import route
already established for CSV/XLSX uploads — and hand the buffer to a new
`server/src/lib/storage.js` module, which uploads it to a **private**
Supabase Storage bucket named **`proctor-media`**.

**Private bucket + signed URLs, not a public bucket**: this is
exam-integrity surveillance media of students (face captures, screen
captures, handwritten answer pages) — a public bucket would mean anyone
who guesses or scrapes a URL can view it, forever, with no expiry. A
private bucket accessed only via the server's service-role key, with
short-lived (10-minute) signed URLs minted on read
(`storage.js`'s `signedUrl`/`signedUrls`, batched per response to avoid
N+1 signing calls), is the safer middle ground the task called for: the
server still handles every read indirectly (nothing is truly public),
but without the added complexity of proxying image bytes through the
Express server itself on every dashboard poll.

**DB column unchanged, meaning changed**: `answer_pages.image_path` and
`proctor_snapshots.image_path` stay `TEXT`, no rename — they now hold a
Supabase Storage **object key** (e.g.
`<sessionId>/pages/<questionId>-<ts>.jpg`) instead of a local relative
path. No rename was done since it's cheap either way and this hasn't
shipped with real snapshot data yet (clean cutover, nothing to migrate
or lose) — documented in `schema.sql`'s column comments instead so a
future reader isn't confused by an `image_path` that was never really a
filesystem path.

**Everywhere these get read back out was updated** to sign a URL rather
than build a local `/uploads/...` link: `GET
/examiner/exam/:examId/roster` (the monitoring wall's face/screen
tiles — `examiner.js`) now returns `face_snapshot_url`/
`screen_snapshot_url` alongside the raw keys; `GET /session/:id/exam`
(a student's own in-progress exam view — `session.js`) attaches a signed
`url` to every already-captured answer page; the photo-upload response
itself (`answers.js`) also returns a signed `url` for the page just
uploaded, so the capture-review UI doesn't need a second round trip.
Client-side, `ExaminerDashboard.jsx` and `PhotoCapture.jsx` prefer the
new `*_url`/`url` field and fall back to the old `/uploads/${path}`
construction only for a row uploaded before this change.

**Config-error handling matches the existing `GeminiNotConfiguredError`
pattern**: `storage.js` throws a `StorageNotConfiguredError` (status
503) if `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` are unset when a
storage call is actually made — read at call time, not import time, so
a key added after boot is picked up without a restart-order dependency.
Upload routes catch this explicitly and respond with the real message
(same reasoning `builder.js`/`grading.js` already use for Gemini errors:
the global error middleware in `index.js` collapses any `>=500` status
to a generic "Internal error", which would hide an actionable
config-error message from whoever's debugging a broken deployment).
Verified locally (no Supabase credentials configured in this
environment): both the snapshot-upload and photo-upload routes return a
clean `503` with the "needs configuration" message — not a hang, not a
crash — when hit without `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` set;
routes that read snapshots back (the roster, the exam-context page) with
zero snapshots present don't even attempt to contact Supabase (an empty
key list short-circuits before the client is constructed), so local dev
with no snapshots ever taken is completely unaffected.

**What was NOT live-tested**: an actual upload → Supabase Storage →
signed-URL read-back round trip, since this environment has no real
Supabase project/credentials. The code path was reasoned through
carefully and the config-error path was verified, but the "does a real
signed URL actually load a real image in a browser" step is an honest
gap — verify it as the last step of `DEPLOYMENT.md`'s deployment
checklist once real credentials exist.

**One-time manual setup required** (cannot be done from application
code — Supabase Storage buckets aren't creatable via the JS client used
here): create a bucket named exactly `proctor-media` in the Supabase
dashboard's Storage section, with **Public bucket turned OFF**. No
per-bucket policy needs to be written by hand — the server connects with
the **service role** key, which bypasses Storage's row-level-security
policies entirely. Full instructions in `DEPLOYMENT.md` step 2.

`express.static('/uploads', ...)` in `index.js` was **left in place,
not removed** — it's harmless (Render's filesystem is ephemeral anyway,
so nothing persists there long enough to matter) and stays as a fallback
for any local file from before this change or from local dev, rather
than being ripped out and risking an untested edge case for no real
benefit.

### CORS tightening

`server/src/index.js`'s `cors()` call now reads an optional
`CORS_ORIGIN` env var (comma-separated for more than one allowed
origin) and restricts to exactly those origins if set; unset, it keeps
the previous no-restriction behavior (`cors()` with no options) — so
local dev and any deployment that hasn't set this yet are both
unaffected. Meant to be set once the Vercel client's real URL is known
(see `DEPLOYMENT.md` step 6) — tightening this from day one isn't
possible since the client's final URL isn't known until after it's
deployed.

### Environment variables required in production (Render)

`DATABASE_URL` (Supabase pooler connection string), `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` (real random value — see the
guard above), `NODE_ENV=production`, `CORS_ORIGIN` (set once the Vercel
URL is known), and optionally `GEMINI_API_KEY`. Client (Vercel):
`VITE_API_URL` (the Render server's URL + `/api`). Full checklist with
exact dashboard steps: `DEPLOYMENT.md`.

## Classroom (decided 2026-09-23)

**What it is**: a course-scoped lecture system alongside exams — a
coordinator creates a live or pre-recorded lecture under a course,
attaches notes, and either broadcasts live (camera/mic + optional
screen share, chat, a participant list — see below for what this is
and isn't) or uploads a video for on-demand playback. Once a live
lecture ends, or a recorded one's video finishes uploading, the notes
are automatically sent to Gemini to draft a CA quiz, which lands as a
normal draft exam in the Question Builder for the coordinator to
review and publish — the same "AI drafts, a human reviews and
publishes" rule the manual notes-to-questions flow in `builder.js`
already enforces, not a new exception to it.

**Live video model — lecturer broadcasts, students watch, not full
multi-party video.** A true "everyone's camera visible to everyone"
model (real Google-Meet style) needs an SFU media server standing
between every participant — real infrastructure this codebase doesn't
have, and mesh WebRTC (every browser connecting directly to every
other) breaks down past roughly half a dozen simultaneous camera feeds.
A lecture is a one-to-many broadcast by nature (one presenter, many
watchers), so that mismatch is avoided entirely: the lecturer's browser
opens one `RTCPeerConnection` per connected student — a **star
topology** centered on the lecturer — reusing `ws/signaling.js`'s
existing plain-relay pattern (already used for the proctoring "escalate
to live" flow) rather than building a second kind of server. Honest
cost of that choice: the lecturer's own upload bandwidth is shared
across every connected viewer, since their one connection is doing all
the work N times over — fine for a class of tens, degrading for a very
large one. Closing that gap for real means standing up an SFU, which is
future work, not something faked here.

**One outgoing video track, not two.** The lecturer sends a single
combined stream (one audio track + one video track) to every viewer;
"share screen" swaps the browser's own **camera track for the screen
track** in place (`RTCRtpSender.replaceTrack`) rather than adding a
second simultaneous video tile. Simultaneous camera-plus-screen tiles
is a real feature some tools offer, but it roughly doubles both the
signaling complexity and the lecturer's upload bandwidth for a mode
most lecture software treats as secondary to "either talk to camera or
show your screen" — not built here, worth adding later if a coordinator
specifically asks for it.

**Live lectures are not recorded.** Ending a live lecture does not
produce a replayable video — only the notes, chat transcript, and
auto-generated quiz persist. Recording the live broadcast server-side
would mean either running a media server to capture the peer-to-peer
stream (the same SFU gap as above) or capturing it client-side and
uploading a large file afterward, neither of which this build does. A
coordinator who wants a replayable version of a specific lecture uses
the 'recorded' kind and uploads a video directly.

**Auto-generation always fires immediately** — a live lecture ending or
a recorded lecture's video finishing upload both trigger
`lib/lectureAutoGenerate.js` right away against whatever notes are
attached at that moment, rather than waiting for the coordinator to
click a "generate" button. A manual retry endpoint
(`POST /examiner/lectures/:id/generate-ca`) exists for the case notes
weren't ready yet, or a Gemini call failed — `auto_generate_status` on
the lecture row (`pending` / `running` / `done` / `failed` / `skipped`)
records which, and a failure never loses the lecture's already-saved
video or notes, same "one bad step doesn't take down the whole
request" principle as `gemini.js`'s own retry handling.

**Storage**: pre-recorded videos and attached notes files go into a
second private Supabase Storage bucket, `lecture-media`, alongside the
existing `proctor-media` one — `lib/storage.js` is now a small factory
(`makeBucket`) rather than a proctor-only module, so a second bucket
didn't mean copy-pasting the whole upload/sign/remove implementation.
Same signed-URL-on-read pattern, same one-time manual bucket creation
in the Supabase dashboard (see `DEPLOYMENT.md`) — application code
still can't create a bucket itself.

**Chat and attendance**: `lecture_chat_messages` persists every message
(so a late joiner or the coordinator reviewing afterward sees the full
transcript, not just what arrived while connected), and
`lecture_attendance` is both the attendance log and the "ticket" a
student's browser carries for the WS/chat calls — the same role
`exam_sessions.id` plays for an exam sitting, not a separate login.

**Access tiers**: same coordinator/co-invigilator split as the rest of
the course model — a coordinator creates/edits/starts/ends lectures and
notes; a co-invigilator can see the lecture list and, since
`register-lecturer` authorizes on "coordinator OR co-invigilator,"
could in principle also broadcast/moderate — the client UI only
exposes those controls to a coordinator today, so a co-invigilator
wanting to co-present is a client-side change, not a server one.

## Student portal (decided 2026-09-23)

**What it is**: a real login for students (matric number + password), separate from and additive to the existing code+matric "join this one exam/lecture" flow (`session.js`'s `/join`, `lectureSession.js`'s `/lectures/join`), which is untouched and still works for anyone without an account. Logged in, a student sees every course they're rostered on, that course's lectures (with a notes download), every CA/main exam currently open to start, and their own tabulated grades per course — none of which required an account to exist before this.

**Registering claims an existing roster record, it doesn't create a new identity.** `POST /student/register` requires the matric number to already appear on some `course_roster` row at the named institution — the same gate every other student-facing action in this app already goes through. This is deliberately not a general signup: a student can't invent a matric number and get an account, only "activate" one a lecturer has already put on a roster. Institution context is a `short_name` (e.g. "DUFUHS") typed by the student, since that's the only institution-identifying thing they could plausibly know — matric numbers are only unique per institution (see `students`' existing unique constraint), so it's required on both register and login, not optional.

**Token shape is deliberately thin and long-lived.** `signStudentToken` carries only `studentId`/`institutionId`/`matricNumber` — no baked-in list of courses or permissions — because every portal route re-checks `course_roster` fresh on each request (`loadEnrolledCourse` in `studentPortal.js`) rather than trusting anything from token-issue time; a roster can change after login, and a student getting removed from a course should take effect immediately, not at next-login. 30 days, versus an examiner's 8-hour shift token, because a student checking a score days after an exam is a completely ordinary thing to do, unlike an examiner mid-invigilation-shift.

**Starting an exam from the portal reuses the entire existing pipeline unchanged.** `POST /student/courses/:courseId/exams/:examId/start` does exactly what `/join` already does (roster check, window check, cohort cap, idempotent session reuse) but keyed off the authenticated student's identity instead of a freshly-typed matric number — it returns the same `exam_sessions` row shape, so the client hands off to `/session/:id/device-check` exactly as `Join.jsx` already does. Every proctoring feature (face/screen monitoring, fullscreen/screen-share enforcement, the compliance grace-period logic) is precisely what it already was — this route's only job is skipping the retyped matric number, not touching anything downstream of it.

**Downloadable notes are a `.txt`, not a richer document** — same honest-artifact reasoning as everywhere else notes are handled (`builder.js`'s AI-generation only accepting `.txt`/`.md`): a lecture note in this build is stored as plain text, so that's what gets handed back, not a fabricated PDF/Word file implying a document that was never actually authored.

**Auto-unpublish window** (`exams.available_until` / `default_availability_hours`, `lectures.generate_availability_hours`): the exam's own `duration_minutes` still governs how long a *started* sitting runs — that's unchanged. This is a second, independent clock: how long after **publishing** a coordinator wants the exam to remain startable at all. `POST .../publish` stamps `available_until = now() + hours` (from the request body, or falling back to the exam's own `default_availability_hours`, or NULL for "never," preserving every exam's behavior from before this column existed); unpublishing clears it. A background sweep in `index.js` (`sweepExpiredExams`, same 15s cadence as the existing heartbeat sweep) flips `is_published` back to `false` once `available_until` passes, without the coordinator doing anything — the "the lecture can publish and unpublish itself" behavior. A lecture's `generate_availability_hours` (default 2, matching the worked example: a 30-minute quiz stays startable for 2 hours after publish) is just the default carried onto its auto-generated CA's `default_availability_hours` at generation time — the coordinator can still override it per-publish.

**What student grades show**: per-exam earned/possible/percent for every exam the student could plausibly have a grade for (currently published, or one they already have a session on — a still-draft exam never appears), plus the same CA/main pooled "combined" figure `grading.js`'s coordinator-facing `courseGradesSummary` already computes (same formula, re-derived here for one student rather than reused directly, since the two callers want different shapes — see `studentPortal.js`'s `studentCourseGrades`).

## Classroom: presenter handoff (decided 2026-09-23)

**What changed**: the original Classroom build was strictly one-way — the lecturer broadcasts, students only ever watch. This extends it so the lecturer can hand a student the floor to share their screen or camera (a presentation, working through a problem, etc.), matching what a Google-Meet-style classroom needs, while keeping the same star-topology relay (see `ws/signaling.js`'s top-of-file comment) rather than moving to a mesh or a real SFU.

**Only the lecturer grants or takes back the floor** — no open "anyone can share anytime." A room now tracks a single `presenterId` ("lecturer" or a viewerId); the lecturer calls `grant-floor`/`revoke-floor`, and a presenting student can also `release-floor` themselves without waiting on the lecturer. This was a deliberate choice over an open-floor model (asked and confirmed with the user): it keeps exactly one live video/audio stream in the room at a time, which keeps bandwidth predictable and matches a lecture hall more than an open meeting. Students who aren't presenting stay muted/camera-off by default and participate through chat — the existing `lecture-chat` relay, unchanged.

**The relay is now generalized, not lecturer-hardcoded.** The old `lecture-offer`/`lecture-answer`/`lecture-ice` messages (lecturer → one viewer only) are replaced by `presenter-offer`/`presenter-answer`/`presenter-ice`, keyed by participant id ("lecturer" or a viewerId) rather than assuming the lecturer is always the sender. Whoever currently holds the floor opens one `RTCPeerConnection` per other participant (via `client/src/lib/classroomRtc.js`'s `createPresenter`); everyone else holds exactly one connection, to the presenter (`createReceiver`). This module is shared between `LectureLive.jsx` (lecturer) and `LectureWatch.jsx` (student) rather than duplicated, since "being the presenter" is identical either way once you have the floor.

**Handoff mechanics**: `setPresenter` in `signaling.js` tells the outgoing presenter to stop (`floor-revoked`), tells the incoming one to start with the current roster (`floor-granted`), and tells every bystander a new offer is coming (`presenter-changed`) so they tear down their old connection and wait. If the presenting student's socket just dies (dropped wifi, closed tab) mid-presentation, the floor automatically returns to the lecturer rather than leaving the room stuck — verified live in testing (see below).

**Data-friendly by default** (all three options the user picked): camera capture is capped at 640×360/15fps and screen-share at 960×540/5fps (`CAMERA_CONSTRAINTS`/`SCREEN_CONSTRAINTS` in `classroomRtc.js`) rather than defaulting to HD — lecture content is mostly a talking head and/or static slides, not fast motion, so this costs little in legibility. Any receiver can also flip to **audio-only** (`set-video-pref` → the presenter's per-connection video sender gets `replaceTrack(null)` for that one viewer, no renegotiation needed, since the star topology already gives every receiver its own dedicated connection). And recorded lectures carry an explicit hint in `LectureWatch.jsx` pointing data-conscious students toward watching later rather than joining live, since a recording can be played back at whatever pace/quality suits a slow connection.

**Tested live** against the running server (not just statically): register-lecturer/register-viewer, `grant-floor` flipping both the outgoing and incoming presenter's state correctly, the generalized offer/answer/ICE relay routing by `fromId`/`targetId` regardless of who's presenting, `peer-video-pref` reaching the current presenter, a student's own `release-floor`, and — the trickiest case — a presenting student's socket disconnecting mid-presentation correctly auto-returning the floor to the lecturer and notifying the remaining participant. A non-lecturer's `grant-floor` attempt is silently ignored, confirming the authorization gate holds. Not testable in this environment: actual camera/screen-share media (needs real browsers), which is unchanged plumbing from the original Classroom build (`getUserMedia`/`getDisplayMedia`/`replaceTrack`) known to work from before this change.

## Classroom: adaptive video quality (decided 2026-09-23)

**What changed**: Classroom's camera/screen-share capture, which had been fixed at data-friendly-but-soft defaults (640×360/15fps camera, 960×540/5fps screen-share), now starts at an HD tier (1280×720/24fps camera, 1920×1080/10fps screen-share) and steps down to a moderate tier (854×480/20fps camera, 1280×720/8fps screen-share) once more than `ADAPTIVE_VIEWER_THRESHOLD` (15) viewers are connected at once. Proctoring's own camera capture (`DeviceCheck.jsx`, `ExamRoom.jsx`) is a separate, unconstrained `getUserMedia` call entirely and is untouched by this — confirmed by grep, not just by construction.

**Why adaptive rather than just raising the fixed numbers**: the star topology (one `RTCPeerConnection` per viewer, centered on whoever holds the floor — see "Classroom: presenter handoff" above) means the presenter's own upload is shared across every connected viewer, not just one. Flatly doubling resolution/frame-rate would have been fine for a small seminar but risky for a large lecture hall; stepping down automatically once the room gets big keeps a small class sharp without betting a 100-student lecture's stability on it.

**Mechanism**: `classroomRtc.js`'s `createPresenter` tracks the current tier and calls `activeVideoTrack.applyConstraints(...)` directly on the live `MediaStreamTrack` whenever the viewer count crosses the threshold (checked on every `addTarget`/`removeTarget`) or a new track becomes active (`setLocalStream`/`replaceVideoTrack`, now also passed a `"camera"`/`"screen"` kind so the right tier's constraints apply). Because the same track instance is fanned out to every viewer's `RTCRtpSender` via `replaceTrack`, one `applyConstraints` call re-encodes for every connection at once — no renegotiation, no per-viewer bookkeeping, the same trick the rest of this module already relies on elsewhere. Screen-share resolution downscaling via `applyConstraints` is best-effort (browsers vary in how much they honor a resolution change mid-capture on an already-open display surface); the frame-rate half is reliably honored and still meaningfully cuts data on its own.

**Not yet tested live** (this environment can't drive real browsers/cameras): the resolution/frame-rate values themselves, and whether `applyConstraints` actually re-encodes smoothly mid-connection on the browsers used in practice. Worth a real multi-viewer test — join with >15 simultaneous viewers and confirm the step-down actually happens (visible as a `quality tier -> moderate` log via `onLog`) rather than just trusting the code path.

## Classroom: raise hand, reactions, device-picker width fix (decided 2026-09-23)

**What changed**: three small Meet-style additions to the live lecture broadcast, scoped deliberately to not touch the existing layout (asked and confirmed with the user — a fuller Meet-style redesign was explicitly declined in favor of this).

**Raise hand**: a student-only toggle (`raise-hand` in `signaling.js`, `handRaised` added to each viewer's room entry and to the `lecture-participants` roster broadcast) — purely a visibility signal, not tied to floor control at all; raising a hand doesn't request the floor, the lecturer still grants it separately via the existing `grant-floor` flow. Shows as a ✋ badge next to the student's name in everyone's participant list. Two ways it comes back down: the student toggles it off themselves, or the lecturer clicks the badge on their side (`lower-hand`, lecturer-only). It's also cleared automatically by `setPresenter` the moment that viewer is granted the floor — can't have a hand up while presenting.

**Reactions**: a small emoji tray (`LectureReactions.jsx`, shared between both pages same as `LectureChat.jsx`) that anyone in the room — lecturer or viewer — can tap to send a momentary floating emoji over the video tile. Deliberately **not persisted anywhere**, unlike `lecture-chat`: a `lecture-reaction` message is relayed to everyone in the room (`send(room.lecturerWs, ...)` + loop over `room.viewers`) and nothing is written to the database — same reasoning as Meet/Zoom reactions being a momentary visual, not part of the lecture record. Follows the exact same round-trip pattern `lecture-chat` already uses (server broadcasts to the sender too, so there's no separate optimistic-local-add code path to keep in sync) rather than inventing a new one.

**Device-picker width fix**: the camera/microphone `<select>` in `LectureLive.jsx` was sizing itself to its widest `<option>` — real device labels from OS drivers can run 50+ characters ("Realtek(R) Audio Stereo Mix (Realtek(R) Audio)"), which was blowing the toolbar's layout out. `.device-select` in `Classroom.css` caps the closed box's width and ellipsizes the selected label; the native options popup itself isn't stylable cross-browser and wasn't the actual complaint — only the toolbar button's own footprint was.

**Not tested live** (same limitation as everywhere else in this file that touches real browser media): the emoji reaction animation's visual timing/positioning and the raise-hand round-trip across two real browser sessions. The server-side state machine (viewer `handRaised` flag, roster broadcast, auto-clear on floor grant) was reasoned through and matches the existing `lecture-chat`/`set-video-pref` patterns closely enough to trust, but hasn't been driven end-to-end with real WebSocket clients the way "Classroom: presenter handoff" above was.

## Classroom: bfcache reconnect fix (decided 2026-09-23)

**Bug found live while testing**: a student who used the browser's own Back button to leave the lecture page and then navigated back to it (not an in-app link — there isn't one) would see the page looking normal but with dead audio/video that never recovered. Root cause: Chrome's back-forward cache (bfcache) can restore a page by unfreezing it rather than truly reloading it — no React effect re-runs, but the browser had already silently closed the WebSocket and WebRTC connections while the page was frozen. The page never gets a signal that anything needs to reconnect.

**Fix**: both `LectureLive.jsx` and `LectureWatch.jsx` now listen for the `pageshow` event and check its `persisted` flag — the browser's own signal that this was a bfcache restore, not a fresh load — and force `window.location.reload()` when it fires. A full reload was chosen over trying to resurrect the frozen page's state in place: reconnecting by hand would mean correctly resetting every ref and piece of state both pages own (media streams, peer connections, WS, participant list, reactions, hand-raised state) from a bfcache-frozen snapshot, and a bug in that reset path would fail exactly as silently as the original problem — a visible reload is the safer failure mode.

## Classroom: floor grant/revoke race fix (decided 2026-09-23)

**Bug found live while testing**: a lecturer clicking "Give floor" then "Take back the floor" in quick succession (a fast back-and-forth) could leave the student's tile frozen — not disconnected-looking, actually frozen on a stale frame, audio dead.

**Root cause**: `LectureWatch.jsx`'s `becomePresenter()` has to `await navigator.mediaDevices.getUserMedia(...)` before it can finish — real time the browser spends waiting on a permission prompt/device grab, plenty of time for the lecturer to revoke the floor again before it resolves. When that happens, `becomeReceiver()` runs first (correctly tearing the student back down to a receiver), and then the *original, now-stale* `becomePresenter()` call finishes anyway on top of that teardown: it flips `mode` back to `"presenting"`, hands a live camera stream to a `presenterRef` that was just `.stop()`ped (cleared peer-connection maps), and calls `addTarget` on it, which the server correctly rejects (the student isn't `room.presenterId` anymore) — but by then local state is already corrupted. Same shape of bug as the one `addTarget`'s own `peers.set(id, null)` reservation in `classroomRtc.js` already guards against (an async gap that a second call can race through) — this one just wasn't guarded.

**Fix**: `floorTokenRef`, bumped by both `becomeReceiver` and `becomePresenter` — the latter captures its own token before the `await` and checks it's still current afterward before applying any side effects; if superseded, it releases the now-orphaned camera/mic track and returns instead of touching `mode`/`presenterRef`/`camStreamRef`. `LectureLive.jsx`'s own `becomePresenter` doesn't need this — the lecturer's camera stream is acquired once up front in `setup()` and never re-requested on a floor change, so it has no `await` in the danger zone to race through.

**Not tested live** (same caveat as the other Classroom entries above) — reasoned through carefully and matches an existing guarding pattern already proven in this codebase, but not driven end-to-end with two real, fast-clicking browser sessions.

## TURN relay now configured (decided 2026-09-23)

**What changed**: the "TURN relay for restrictive/NAT-heavy networks" open item below is resolved — a Metered account (`invigil.metered.live`) is now wired up via `METERED_DOMAIN`/`METERED_SECRET_KEY` on both the local dev server and Render production, and `server/src/routes/turn.js` (already written to support this, previously just unconfigured) is confirmed returning real `turn:`/`turns:` credentials from `/api/turn-credentials` rather than falling back to STUN-only.

**Found live**: a lecture viewer on cellular data got stuck permanently at `connecting` (never `connected`, never even `failed`) — classic STUN-only symptom, confirmed via the lecturer's `[classroom] presenter pc <id> connecting` log never advancing. Root cause traced to `METERED_SECRET_KEY` being simply wrong (Metered's API returned `401 Invalid API Key` for it, even after regenerating once) — the correct key was retrieved from the Metered dashboard's TURN Server → Developers page, tested directly against Metered's REST endpoint, and confirmed working before being set as this deployment's env var.

**Not yet tested against the original symptom** — confirmed locally that `/api/turn-credentials` now returns populated `iceServers` and that a normal same-network lecture still works end-to-end, but the fix hasn't yet been re-verified against a real cellular-data viewer (the original failing case). Worth confirming once production has the same env vars applied.

## Proctoring: snapshot on tab-switch edges (decided 2026-09-23)

**Bug found live**: a quick Alt+Tab away from the exam (switch out, glance at something, switch back within a handful of seconds) could leave no actual screenshot evidence of what was on screen during the switch — even though the `tab_switch` flag itself still logged correctly ("Away from tab for Ns"). Root cause: `ProctorRuntime.jsx`'s face/screen snapshots only fire on a fixed timer (`FACE_SNAPSHOT_MS` = 8s, `SCREEN_SNAPSHOT_MS` = 15s), so a sufficiently short excursion can land entirely between two scheduled snapshots by simple bad luck — a text flag records that *something* happened, but no image confirms *what*.

**Fix**: `captureFaceSnapshot`/`captureScreenSnapshot` were pulled out of the interval callbacks into standalone functions, and the `visibilitychange` handler now calls both of them directly on every edge — the instant the tab goes hidden, and the instant it comes back — in addition to (not instead of) the regular timer. This brackets even a very short tab-switch with real image evidence on both sides, closing the sampling gap, without changing the steady-state snapshot cadence/bandwidth for the common case of a student who never leaves the tab.

**Not tested live** (same limitation as other real-browser-media entries in this file) — the code path was reasoned through against the existing `grabFrame`/`toBlob`/`api.proctorSnapshot` pipeline (unchanged, just called from an extra call site) and syntax-checked, but not driven with an actual Alt+Tab in a real browser session yet.

## Co-teaching (decided 2026-09-23)

**What changed**: a course's access model goes from two tiers to three. `coordinator` (unchanged — full control, including inviting/removing members) and `invigilator` (unchanged — monitor + chat only) are joined by a new `co_lecturer` tier: a co-lecturer can create lectures, topics (modules), and exams/CA quizzes on the course, and fully manage — edit, delete, deliver, notes, video, start/end live — the specific items they created. They can *see* every other lecturer's content on the course (notes, quizzes, exams) but can't edit or delete anyone else's. The coordinator can always override and edit/delete anyone's content on their course, on top of their own.

**Membership stays coordinator-controlled** — only the coordinator can invite or remove a member at either role (`invigilator` or `co_lecturer`), or change an existing member between the two (`PATCH .../invigilators/:examinerId`). A co-lecturer cannot invite anyone, even another co-lecturer — this matches how plain co-invigilation already worked and was confirmed with the user rather than assumed.

**Ownership is `created_by`** (already existed on `exams`/`lectures`; added to `modules` in this change) — the basis for every "edit only your own" check. `server/src/lib/courseAccess.js` gained `loadCourseForContentCreation` (coordinator or co_lecturer — gates *creating* a lecture/module/exam), `loadOwnedOrCoordinatedLecture`/`loadOwnedOrCoordinatedModule`/`loadOwnedOrCoordinatedExam` (coordinator OR the item's own creator — gates *editing/deleting* one), and `loadAccessibleLecture` (anyone with any access to the course — gates read-only routes like fetching notes to view). The pre-existing `loadCoordinatedExam`/`loadMonitorableExam`/`loadCoordinatedCourse`/`loadAccessibleCourse` are untouched. Routes in `courses.js`, `lectures.js`, and `builder.js` were repointed onto these. One naming trap fixed along the way: `lectures.js` used to define its own local `loadOwnedLecture`, which despite the name was actually coordinator-only (no ownership check at all) — removed in favor of the correctly-named, correctly-implemented shared helper.

**One live lecture per course at a time**: two co-lecturers shouldn't both be able to go live simultaneously on the same course. Enforced with a Postgres partial unique index (`idx_one_live_lecture_per_course ON lectures(course_id) WHERE status = 'live'`) rather than a check-then-act in the route — a plain "is anything live? then update" has a race window between two requests landing at the same instant, and the DB constraint closes that window for free. `POST .../lectures/:id/start` catches the resulting unique-violation (`23505`) and turns it into a 409 naming who's live, with what title, since when — rather than a bare 500. A new `GET /examiner/courses/:courseId/live-lecture` endpoint lets a blocked lecturer's client poll for the lock to clear (confirmed with the user: show who's live + a wait/notify option, not a hard dead-end).

**Client UI**: `ExamBuilder.jsx` and `Grading.jsx` filter their exam lists on a new `can_edit` field (`examiner.js`'s `GET /examiner/exams` now returns `can_edit: coordinator OR I created this exam`, alongside the untouched `is_coordinator` for anything that genuinely needs course-level coordinator status, like `Grading.jsx`'s combined-grades view, left coordinator-only on purpose). `Classroom.jsx` gates lecture/topic creation on coordinator-or-co_lecturer (`canCreateLecture`) and per-lecture controls (delete/notes/video/start-end/generate-ca) on coordinator-or-creator (`canManageLecture`), and shows the live-lock as a message naming who's live rather than just disabling the button, polling `getLiveLecture` every 5s until it clears. `Courses.jsx` gained a role picker (invigilator/co-lecturer) on the invite form and on each existing member's row, three-tier badges throughout, and co-lecturer module creation/deletion (previously module management was coordinator-only in the UI even though nothing required that).

**Migration**: additive only, following this file's established guard convention — `course_invigilators.role` (default `'invigilator'`, so every existing co-invigilator keeps behaving exactly as before), `modules.created_by` (nullable, existing modules just have no recorded creator — coordinator can still manage them), and the new partial unique index. No backfill needed; nothing existing changes behavior until a coordinator actually promotes someone to `co_lecturer`.

**Not tested live**: this was built and syntax-checked in isolation from a real Postgres/browser session in this environment (same limitation as the rest of this file's entries built here) — needs the schema migration applied, then an actual end-to-end run: invite a co-lecturer, have them create a lecture/module/exam, confirm they can't edit someone else's, confirm the coordinator's override works, and confirm the live-lock actually blocks a second `start` and clears once the first lecture ends.

## Login/register 401 misreported as "Session expired" (bug found live, decided 2026-09-23)

**Bug found live while smoke-testing co-teaching**: entering a wrong password on the examiner login page redirected straight back to the login page showing "Session expired" instead of the server's real "Incorrect email or password." — indistinguishable from an actual expired-session bounce, and confusing during testing (a login attempt was mistaken for a stale session needing a fresh sign-in, rather than simply a wrong password).

**Root cause**: `examinerApi.js`'s shared `handle()` response helper special-cased *every* 401 response — clear the stored session, force-navigate to `/examiner/login`, throw "Session expired" — regardless of which endpoint it came from. That's the right behavior for an `authedFetch` call (a bearer token the server just rejected genuinely means the session went stale), but `login`/`register` are public calls with no token to reject in the first place; their 401 just means "wrong credentials," and force-navigating away from the login form the person is actively using, discarding the real error message, was never correct for them.

**Fix**: `handle()` now takes a `redirectOn401` option (default `true`, unchanged for every `authedFetch`-based call). `login` and `register` pass `redirectOn401: false`, so a 401 from either now surfaces the server's actual message (e.g. "Incorrect email or password.") in the form's own error box instead of bouncing the page.

## Courses page: roster fetch stomping the error banner for non-coordinators (bug found live, decided 2026-09-23)

**Bug found live while smoke-testing co-teaching**: logging in as a co-lecturer and opening the Courses page for a course they don't coordinate showed a "Course not found." error banner at the top — even though the course itself loaded fine (name, code, role badge, everything else on the page worked).

**Root cause**: the course roster (`GET /examiner/courses/:courseId/roster`) was, and remains, coordinator-only — that's pre-existing, unrelated to co-teaching, and correct as-is (roster management was never part of what a co-lecturer or plain invigilator does). But `Courses.jsx`'s `refreshCourseDetail` fired that request unconditionally for *every* role on page load, and its `.catch` wrote straight into the same single `error` state the whole page's banner reads from — so a co-lecturer or invigilator got a guaranteed 404 on every visit, surfaced as a confusing, unrelated-looking "Course not found" at the very top of an otherwise-working page.

**Fix**: `refreshCourseDetail` now only calls the roster endpoint when the caller's role on that course is `'coordinator'`; anyone else just gets an empty roster list locally, no request, no error. The "Course roster" card itself is now hidden entirely for non-coordinators too (previously only its upload form was — the (empty) list and heading still rendered for everyone), matching the "only the coordinator manages the roster" language already used elsewhere on the page.

## Classroom: lecture week + creator display (decided 2026-09-23)

**What changed**: two small readability additions to Classroom's lecture list, asked for after co-teaching testing made it obvious a co-taught course's lecture list needed more structure once more than one lecturer's topics are mixed together.

**Lecturer name on every lecture**: the lecture list (`GET /examiner/courses/:courseId/lectures`) now joins `examiners` on `created_by` and returns `lecturer_name` per lecture; the single-lecture fetch (`GET /examiner/lectures/:id`) does the same with a small follow-up query. `Classroom.jsx` shows it under the title in both the sidebar list and the detail pane header ("By Dr. Martins Nweke"), falling back to "Unknown lecturer" for old rows with no `created_by` recorded (predates that column). This is a read-only display — it doesn't change who can edit what; that's still governed entirely by `created_by`/`loadOwnedOrCoordinatedLecture` as before.

**Week number**: a new nullable `lectures.week_number` column (additive guard, same as everything else in this build) — purely organizational, no validation beyond "a positive whole number or leave it blank." Set via a new "Week (optional)" field on the create-lecture form; editable afterward through the existing `PATCH /examiner/lectures/:id` (now accepts `weekNumber`, using a presence check rather than `coalesce` so it can be explicitly cleared back to no-week, distinct from "field omitted, leave alone" — same pattern the codebase doesn't otherwise need since most fields don't have a meaningful "unset" state, but a week does). The lecture list orders by `week_number ASC NULLS LAST, created_at DESC`, so lectures read in teaching order (Week 1's topics together, then Week 2's, etc.) with no-week lectures trailing at the end, rather than pure creation order — which stopped being useful the moment more than one lecturer could be adding topics to the same course out of sequence.

## Co-teaching: start/end is creator-only (bug found live, decided 2026-09-23)

**Bug found live while smoke-testing co-teaching**: the coordinator could click "Start broadcasting" (and, once live, "End lecture") on a lecture a co-lecturer created — not just edit/delete it, but actually go live *as* that lecture themselves, under someone else's scheduled session. Flagged as clearly wrong: the coordinator's confirmed override ("coordinator can override anyone" — see the original "Co-teaching" entry above) was meant for managing content, not for presenting as someone else.

**Confirmed with the user**: presenting (start/end a broadcast) is now creator-only, with **no** coordinator override — a deliberate narrowing of the earlier override decision. Everything else the coordinator could already override (edit/delete a lecture, its notes, its video, retrying CA generation) is unchanged.

**Fix**: `courseAccess.js` gained `loadOwnLecture` (`created_by = you`, no coordinator OR-clause at all — the one helper in this file that's genuinely creator-only, not "owned or coordinated"). `POST /examiner/lectures/:id/start` and `/end` now use it instead of `loadOwnedOrCoordinatedLecture`. When the lookup fails, the route distinguishes two cases the usual "return 404 either way" convention doesn't fit here: if the lecture isn't visible to this examiner at all, still a plain 404 (same as everywhere else — don't leak existence to someone with no course access); but if they *can* see it (they're on the course, just not its creator) — which is the normal, expected shape of this bug — a 403 explains plainly that only the creator can start/end it, rather than a confusing "not found" for something visibly sitting in their own lecture list.

Client-side: `Classroom.jsx` now has a separate `canPresentCurrent` (creator-only, no coordinator OR) alongside the existing `canManageCurrent` (coordinator-or-creator, still governs delete/notes/video/retry-CA). The Start/Return-to-live-room controls only show under `canPresentCurrent`; a coordinator viewing a co-lecturer's own lecture instead sees a plain read-only status line ("Currently live, presented by ..."). `LectureLive.jsx`'s "End lecture" button also checks `created_by` directly as defense-in-depth, in case that page is ever reached by a non-creator through a direct URL rather than the gated Classroom button.

## Co-teaching: roster is viewable by co-lecturers (decided 2026-09-23)

**What changed**: the course roster was coordinator-only both before and immediately after co-teaching shipped (see the "Courses page: roster fetch stomping the error banner" entry above, which hid it from everyone else). Revisited after testing: a co-lecturer delivering lectures and grading CA quizzes for this exact roster has a real, everyday reason to see who's on it — names and matric numbers — even though managing it (uploading a new roster file) stays an administrative, accountability-bearing action that remains coordinator-only.

**Fix**: `GET /examiner/courses/:courseId/roster` now uses `loadCourseForContentCreation` (coordinator OR co_lecturer) instead of `loadCoordinatedCourse` (coordinator-only). The upload route, `POST .../roster/import`, is untouched — still `loadCoordinatedCourse`. `Courses.jsx`'s "Course roster" card now shows for a co-lecturer too, with the upload form itself further gated to `isCoordinator` only and a line explaining it's read-only for them; a plain invigilator still doesn't see the card at all (unchanged, and still skips the fetch client-side to avoid a spurious error the way the entry above describes).

## Live lecture: student couldn't see/hear presenter (bug found live, root-caused 2026-09-23)

**Bug found live while testing co-teaching's live lectures**: a student (viewer side) joining a live lecture got no video and no audio, while the presenter's own side stayed stable throughout. The WS signaling connected fine and the receiver's `RTCPeerConnection` briefly reached `connected` before cycling to `disconnected`/`failed`.

**Diagnosis**: `/api/turn-credentials` was returning valid, correctly-shaped Metered TURN credentials on both sides (confirmed via matching Network tab responses), and the domain (`invigil.metered.live` for the credential API, `standard.relay.metered.ca` for the actual relay) resolved fine via DNS. Independently testing those exact credentials against the relay with the public trickle-ice tool (`https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/`) showed UDP entries timing out (`code=701`) and TCP/TLS entries being flatly rejected by the relay itself (`code=400: TURN allocate error`) — the server was reachable and received a well-formed request, but refused it. Checking the Metered dashboard's TURN Server page showed the account's Default TURN Server Region was set to **"Free-Tier Servers"**, which Metered's own UI flags: *"latest development builds for testing new features... unsuitable for production environments."*

**Fix**: switched the Metered dashboard's Default TURN Server Region from Free-Tier Servers to **"Global (automatic)"** (via the free 500MB global trial, no paid plan needed). No code change — `server/src/routes/turn.js` and `client/src/lib/rtc.js` were already correct; the TURN provider's own infrastructure was the fault. After switching regions and restarting the server (to drop the 10-minute in-memory TURN-credential cache in `turn.js` and force a refetch), confirmed live and working: student could see and hear the presenter.

**Not yet done**: the Metered secret key was pasted into chat during this diagnosis and should be rotated from the dashboard before relying on this in production — generate a new key, update it in the local `.env` and in Render's environment variables for the deployed server. Also still need to confirm `METERED_DOMAIN`/`METERED_SECRET_KEY` are actually set on Render (only ever confirmed set locally so far).

## Co-teaching: co-grading (Stage 1 of 3 — schema + base access, decided 2026-09-24)

**What was asked**: grading has so far been strictly coordinator-only, even though co-teaching already let a co-lecturer create and publish their own quiz. The user wants two grading modes, chosen per exam by its creator:
- **Sole grading** (default, unchanged spirit): only the exam's creator may add questions, grade, or publish it. Confirmed explicitly: for a sole exam, the coordinator does **not** get their usual content-override right on grading — only the creator may view and grade it. The coordinator can still see that the exam exists (same as any other course content) but cannot touch a score.
- **Co-graded**: multiple lecturers each add their own questions into the *same* exam (not separate exams) — positions just keep incrementing, so students always see the full combined set. Each lecturer grades only the questions they personally added. The coordinator sees every question, tagged with the author's initials (auto-disambiguated on a collision, e.g. MN/MN2), but can likewise only grade the ones they authored themselves. **Only the coordinator may publish a co-graded exam** — a deliberate single checkpoint since several people contributed to it.
- The mode is a setting on the exam, changeable by its creator any time — **locked once any answer has been graded**, so a mid-grading switch can't suddenly change who's allowed to see/edit existing scores.

**Stage 1 (this entry) covers**: schema + the access-control foundation. Stages 2 (per-question visibility split + initials in the co-graded view) and 3 (manual MCQ grading, matching the existing essay accept/override flow) are tracked separately and not yet built.

**Schema**: `questions.created_by` (new — didn't exist before; questions were never attributed to whoever wrote them) with a backfill to each question's exam's `created_by` so existing rows don't go orphaned. `exams.grading_mode` (`'sole'` default | `'co_graded'`).

**New access helpers** (`courseAccess.js`):
- `loadGradableExam` — sole: creator-only, no coordinator OR-clause at all (the same shape as `loadOwnLecture`, for the same reason: this is the one place the user wanted the coordinator's usual override to stop). co_graded: coordinator-or-creator for now (the finer "only your own questions" split is Stage 2).
- `loadExamForQuestionAuthoring` — who may add/view questions on the builder. Sole: unchanged, coordinator-or-creator. Co_graded: opened to any co_lecturer on the course, not just the exam's own creator.
- `loadPublishableExam` — sole: unchanged, coordinator-or-creator. Co_graded: coordinator-only.

**Server changes**:
- `builder.js`: question CRUD (add/list/import-json/import-csv/generate) now goes through `loadExamForQuestionAuthoring` instead of the old coordinator-or-creator-only check. Editing/deleting one specific question additionally checks `canEditQuestion` (coordinator, the exam's creator, or that question's own author) — not something the user stated explicitly, but the same "add broadly, edit/delete only your own" shape already used for modules/lectures, so one co-lecturer can't silently rewrite another's question. `appendQuestions` now stamps `created_by` on every inserted question. Publish/unpublish now use `loadPublishableExam`. `PATCH /examiner/exams/:examId` accepts `gradingMode`, validated and locked once any answer has `graded_at` set.
- `grading.js`: split into a **viewing** tier (`loadOwnedOrCoordinatedExam` — coordinator or creator, used for the essays list, grades summary, and CSV export) and a **grading** tier (`loadGradableExam` — mode-aware, used for the MCQ/essay auto-grade triggers and finalize). The `accept-ai` and `override` routes previously had "coordinator-only" hardcoded directly into their SQL (predating co-teaching entirely) — rewritten to resolve the answer's exam first and check it through `loadGradableExam`, same as everywhere else, rather than keeping the old hardcoded check as a fallback.

**Client**: `ExamBuilder.jsx` gained a "Grading" card with a Sole/Co-graded toggle (calls the existing generic `updateExam` PATCH). `Grading.jsx` needed no change — its exam list already filters on `can_edit` (coordinator-or-creator), which already matches the new viewing tier; the narrower grading tier is enforced server-side, so a coordinator who can *see* a sole exam they didn't create will get a plain error if they try to actually grade it, rather than the button being hidden — acceptable for Stage 1, worth revisiting as a display polish pass later.

**Not yet built**: per-question visibility split for co-graded exams (a non-coordinator contributor currently gets exam-wide access via Stage 1's interim co_graded rule, not yet narrowed to just their own questions), initials display, and manual MCQ grading UI — Stages 2 and 3.

## Co-teaching: co-grading Stage 2 — per-question split + initials (decided 2026-09-24)

**What this covers**: the per-question visibility/grading split promised in Stage 1, for co_graded exams only (sole exams are untouched — there's only ever one author, nothing to split).

**Visibility split**: on a co_graded exam, the coordinator sees every question (Exam Builder) and every essay answer (Grading), each tagged with its author's initials. Anyone else — including the exam's own original creator, who per the user's explicit framing is "just one of the lecturers" once an exam is co_graded, not automatically privileged — sees only the questions/essay-answers they personally authored. This applies to `GET /examiner/exams/:examId/questions` and `GET /examiner/exam/:examId/grades/essays`.

**Initials**: new `server/src/lib/initials.js` — `computeInitials(examiners)`, deterministic (sorted alphabetically by name before assigning, so results don't depend on incidental query-row order) and auto-disambiguating on a collision (MN, MN2, MN3, ...), per the user's confirmed choice. Only computed for the coordinator's all-questions view — a contributor viewing just their own questions doesn't need a label telling them whose they are.

**Grading actions actually scoped to "your own questions"**: this was the missing piece — Stage 1 only gated *exam-level* grading access (coordinator-or-creator for co_graded), not which specific question within it. Now `grade-mcq`'s bulk auto-score, `grade-essays`' AI-suggestion trigger, and the `accept-ai`/`override` routes all additionally require `question.created_by = you` (or `NULL`, for old pre-attribution rows — treated as unowned rather than ungradable by anyone). This is what actually enforces "even the coordinator can only grade their own questions" — a coordinator with the all-questions *view* would otherwise have been able to grade anyone's answer through these routes, since they only ever checked exam-level access.

**Confirmed separately (not changed by this)**: a student's total score, the grades summary, and the CSV/combined-course exports all remain one single combined number regardless of grading mode — the split here is only about who may enter/see which question's grading, never about splitting the score itself.

**Client**: `Grading.jsx`'s essay list and `ExamBuilder.jsx`'s question list both show a small initials chip when `author_initials` is present in the response (i.e., only ever shown to a coordinator viewing a co_graded exam).

**Not yet built (Stage 3)**: manual MCQ grading UI, matching the existing essay accept/override flow.

## Co-teaching: co-grading Stage 3 — manual MCQ grading + grading-page scale (decided 2026-09-24)

**What this covers**: the last item promised back in Stage 1 (manual MCQ grading, same accept/override shape as essays), plus two scale problems the user flagged separately while testing — the essay list has no grouping once a class has real numbers of students, and the exam dropdown mixes every course's exams into one flat list once a lecturer has more than a couple.

**Manual MCQ grading**: `GET /examiner/exam/:examId/grades/mcq` (server) and `examinerApi.getMcqGrades` (client) — turned out to already exist from earlier in this stage's work, built on the same `answersForType(exam, examiner, "mcq")` helper the essay list uses, so the co_graded visibility split + initials work identically for MCQ answers with no extra code. `Grading.jsx` now renders an MCQ answers card with the same accept/override shape as essays (score + note + "Save score", using the existing generic `overrideGrade`) — this matters because auto-grading only scores an MCQ when the student picked one of the defined options; an unanswered or malformed submission still needs a human to put a 0 (or partial credit) on it.

**Grading-page scale**: two changes, both user-requested after being shown what the essay list would look like with many students/exams:
- **Collapse-by-student + "ungraded only" filter**: both the essay and MCQ answer lists are now grouped into one collapsible row per student (click to expand), each row showing an "N ungraded" badge; a single "Show ungraded only" checkbox filters both lists before grouping. Chosen over pagination alone, per the user's own preference, because pagination doesn't fix the actual problem (an examiner still has to hunt through pages to find who's left) — collapsing by student plus a targeted filter does.
- **Course filter**: a second dropdown above the exam selector, derived from each exam's `course_id`/`course_code` (already returned by `GET /examiner/exams`, no server change needed) — narrows the exam dropdown to one course at a time instead of mixing every course's exams into one list. Only shown when the examiner has exams across more than one course.

**Not new behavior, just noting it stayed true**: none of this touches how scores are combined or who's allowed to grade which question — that's still strictly Stage 1/2's access rules (sole = creator-only, co_graded = your own questions only, coordinator = view-all-grade-own). This stage is purely "make the existing rules usable at real scale."

## Co-teaching: co-grading badge on the exam list (decided 2026-09-24)

**What this is**: a combined initials badge (e.g. "MN-UC-MO") shown next to a co_graded exam wherever the examiner-side exam list appears — `ExamBuilder.jsx`'s sidebar list and active-exam header, and `Grading.jsx`'s exam dropdown/header. Different from Stage 2's per-question `author_initials` (which only the coordinator sees, tagging each individual question): this badge is exam-level, visible to anyone who can see the exam in their own list, and names every contributing lecturer at once.

**Source of the lecturer list (user's explicit choice)**: whoever has added a question so far — not the full co_lecturer roster of the course. So the badge starts as just the creator's own initials and grows as other lecturers contribute questions; a co_lecturer on the course who hasn't added anything to this particular exam doesn't show up in it yet. Sole exams have exactly one author by definition, so they get no badge (`co_grading_badge: null`).

**Location (user's explicit choice)**: examiner-side only — the exam list/dropdowns lecturers and the coordinator use. Not shown to students in the classroom/join view.

**Implementation**: `GET /examiner/exams` (examiner.js) now does one extra batch query — distinct `(exam_id, examiner_id, full_name)` from `questions` for every co_graded exam in the result set — and computes each exam's badge with a new `computeInitialsBadge(examiners)` in `lib/initials.js` (same alphabetical-by-name ordering and MN/MN2 disambiguation as the existing `computeInitials`, just joined into one "-"-separated string instead of returned per-examiner). Attached to each exam row as `co_grading_badge`. No schema change — this is derived, not stored.

## Exam builder: questions locked after publishing (decided 2026-09-24)

**What changed**: question content (add manually, edit, delete, CSV import, JSON import) is now only possible while an exam is a draft (`is_published = false`). Once published, all of these server routes return a plain 400 ("unpublish it first") instead of silently allowing an edit students might already be mid-exam against. This was a real gap before — nothing stopped editing a live, published exam's questions out from under students already sitting it.

**Fix**: `builder.js` gained `assertEditableExam(exam, res)`, checked after the access-control load in every question-modifying route (manual add, PUT, DELETE, import-json, import-csv) — not on GET (viewing stays open), publish/unpublish themselves, or exam settings/grading-mode (not asked to be locked, and grading-mode already has its own separate lock once grading starts). `ExamBuilder.jsx` mirrors this: once published, the "Remove" button on each question is hidden and the add/CSV-import/AI-generate cards are replaced with a plain "unpublish first" notice, rather than letting the person hit the now-blocked server route and see a raw error.

## Open decisions (not yet made)

- Jurisdiction(s) the retention numbers need to flex for beyond POPIA
  (GDPR/NDPR if students are elsewhere) — the columns are per-institution
  already, so this is a config decision, not a rebuild.
