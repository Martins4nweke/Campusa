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

## Exam builder: exam list edit/delete + one-line layout (decided 2026-09-24)

**What changed**: the Question builder's sidebar exam list gained a small kebab (⋮) menu per exam with **Edit** and **Delete**, and its layout was restructured so a long exam code/title, the co-grading badge, and the CA/draft chips never wrap onto a second, cramped line.

**Layout**: `.exam-list-item` now has a dedicated title row (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) and a separate badge row underneath (co-grading badge, CA/Main, draft/published) rather than fighting for one line — the badges stay a fixed size (`flex-shrink: 0`) so they're never the thing that gets squeezed.

**Edit**: opens a small inline form under the clicked exam (not a separate page/modal) with the fields already supported by the existing `PATCH /examiner/exams/:examId` route — title, subject, duration, student cap, and default availability hours. Code, course, module, and kind (CA vs Main) are deliberately not editable here — those are structural and already weren't editable via that PATCH route before this change; changing them would need a different flow (e.g. recreate the exam).

**Delete**: new `DELETE /examiner/exams/:examId` (didn't exist before — only individual questions could be deleted). Same access tier as editing settings (`loadOwnedExam` — coordinator-or-creator, not the mode-aware grading tier, since deleting the exam record itself isn't a grading action). Refuses with a clear error if the exam has any `exam_sessions` at all, published or not — the schema's `ON DELETE CASCADE` on `exam_sessions`/`answers`/etc. would otherwise silently erase real student submissions along with the exam row. A never-joined draft exam deletes cleanly; a live one has to be handled by unpublishing (which doesn't delete anything) if the goal is just to hide it.

**Not built**: bulk delete, and a course-level "delete course" (out of scope for this request).

## Classroom: notes download (decided 2026-09-24)

Added a "Download notes" button next to "Save notes" on a lecture's management page — downloads the lecture's current `notes_text` as a plain `.txt` file, named `<lecture code>-notes.txt`. Entirely client-side (the text is already loaded in the page's state for the textarea), no new server route. Only downloads what's currently saved (the typed/uploaded notes text merge — see the existing notes upload comment in `lectures.js`), not the original uploaded file if one was used, since only the extracted text is ever kept server-side.

Lecture deletion itself (`DELETE /examiner/lectures/:id` + the sidebar's Delete button, gated to coordinator-or-creator via `loadOwnedOrCoordinatedLecture`) already existed from the co-teaching work — nothing changed there.

## Co-teaching: co-grading badge on the exam list (decided 2026-09-24)

**What this is**: a combined initials badge (e.g. "MN-UC-MO") shown next to a co_graded exam wherever the examiner-side exam list appears — `ExamBuilder.jsx`'s sidebar list and active-exam header, and `Grading.jsx`'s exam dropdown/header. Different from Stage 2's per-question `author_initials` (which only the coordinator sees, tagging each individual question): this badge is exam-level, visible to anyone who can see the exam in their own list, and names every contributing lecturer at once.

**Source of the lecturer list (user's explicit choice)**: whoever has added a question so far — not the full co_lecturer roster of the course. So the badge starts as just the creator's own initials and grows as other lecturers contribute questions; a co_lecturer on the course who hasn't added anything to this particular exam doesn't show up in it yet. Sole exams have exactly one author by definition, so they get no badge (`co_grading_badge: null`).

**Location (user's explicit choice)**: examiner-side only — the exam list/dropdowns lecturers and the coordinator use. Not shown to students in the classroom/join view.

**Implementation**: `GET /examiner/exams` (examiner.js) now does one extra batch query — distinct `(exam_id, examiner_id, full_name)` from `questions` for every co_graded exam in the result set — and computes each exam's badge with a new `computeInitialsBadge(examiners)` in `lib/initials.js` (same alphabetical-by-name ordering and MN/MN2 disambiguation as the existing `computeInitials`, just joined into one "-"-separated string instead of returned per-examiner). Attached to each exam row as `co_grading_badge`. No schema change — this is derived, not stored.

## Exam builder: questions locked after publishing (decided 2026-09-24)

**What changed**: question content (add manually, edit, delete, CSV import, JSON import) is now only possible while an exam is a draft (`is_published = false`). Once published, all of these server routes return a plain 400 ("unpublish it first") instead of silently allowing an edit students might already be mid-exam against. This was a real gap before — nothing stopped editing a live, published exam's questions out from under students already sitting it.

**Fix**: `builder.js` gained `assertEditableExam(exam, res)`, checked after the access-control load in every question-modifying route (manual add, PUT, DELETE, import-json, import-csv) — not on GET (viewing stays open), publish/unpublish themselves, or exam settings/grading-mode (not asked to be locked, and grading-mode already has its own separate lock once grading starts). `ExamBuilder.jsx` mirrors this: once published, the "Remove" button on each question is hidden and the add/CSV-import/AI-generate cards are replaced with a plain "unpublish first" notice, rather than letting the person hit the now-blocked server route and see a raw error.

## Proctoring: gaze + voice monitoring (decided 2026-09-24)

**What was asked**: an alert to invigilators when a student's gaze/head is shifted away from the camera for 30+ seconds ("head should be straight, looking into the device"), and logging of any talking detected during the exam — with a real answer to how talking gets told apart from keyboard noise, since that's not something you can fake with a simple volume threshold.

**Both real, sustained engineering, done in stages** (this entry covers Stage 1 only — schema + the settings toggle; gaze detection, voice detection, and the invigilator-side alert UI are separate stages, each landing as its own entry once built):

- **Timing (confirmed with the user)**: the 30-second rule is *continuous*, not cumulative — a short glance away resets the timer, only an unbroken 30+ second stretch triggers one alert. Matches the rule as worded, and doesn't flag normal fidgeting/blinking the way a cumulative-across-the-exam counter would.
- **Voice detection approach (confirmed with the user, both modes wanted, switchable per-exam even mid-exam)**: `exams.voice_evidence_mode` — `alert_only` (default: a proctor event is logged, no audio is ever recorded or kept) or `record_clip` (also uploads a short clip as evidence, same private-bucket/signed-URL pattern already used for face/screen snapshots). Deliberately **not locked** the way `grading_mode` is — there's no "already graded"-shaped state a mid-exam switch could corrupt here, it only changes what happens to *future* detections, so the coordinator/creator can flip it anytime via the same generic `PATCH /examiner/exams/:examId` (`loadOwnedOrCoordinatedExam` tier, same as every other exam-settings field).
- Keyboard-vs-voice differentiation itself isn't a threshold guess — it's the same real signal-level distinction actual Voice Activity Detection (VAD) models are built on: a keyboard click is a short (10-50ms), broadband, non-periodic impulse; speech is sustained (100ms+ per syllable) and *periodic* — it has a fundamental pitch plus formant structure that impulsive noise doesn't. Stage 3 (not yet built) will use a small in-browser VAD model (Silero VAD via WebAssembly) analyzing the mic track already being captured for the live-watch feature, rather than hand-rolled pitch detection.

**Schema (this stage)**: `exams.voice_evidence_mode` (`alert_only` default | `record_clip`, checked). `proctor_snapshots.kind`'s CHECK widened from `('face', 'screen')` to also allow `'audio'`, so a voice-evidence clip reuses the exact same table/storage/signed-URL/retention-purge machinery already built for face/screen snapshots rather than a parallel audio-specific table. No new event-type constraint needed for the `gaze_away`/`voice_detected` event types Stages 2-3 will emit — `proctor_events.event_type` was already free text.

**Not yet built (at Stage 1)**: the actual gaze-detection model, the actual voice-detection model + clip capture, the exam-settings toggle's UI, the consent-screen update, and surfacing the new alert types in the invigilator's monitoring/alert feed.

## Proctoring: gaze detection + escalating lockout (decided 2026-09-24, Stage 2)

**What this covers**: the actual gaze/head-shift detection promised in Stage 1, plus a real penalty mechanism the user asked for mid-discussion — not just an alert, but locking the student's screen after repeated violations.

**Detection**: `client/src/lib/gazeTracker.js` — a face-landmark model (MediaPipe Face Landmarker) runs entirely in the student's browser via WebAssembly, polling the existing face-camera stream roughly once a second (no server round trip per frame, no image sent anywhere for this check — separate from the periodic face *snapshot* upload). Head yaw is derived from a simple geometric ratio between three landmarks (nose tip, both outer eye corners) — 0.5 means centered, further away means turned — rather than decomposing the model's also-available 4x4 facial transformation matrix, because the ratio's meaning is trivial to verify by inspection where a rotation matrix's row/column convention is not something to get right from memory without a real camera to test against (this build environment has none). `ProctorRuntime.jsx` tracks how long the ratio has stayed past `YAW_OFF_CENTER_THRESHOLD` (0.15) continuously; crossing 20 seconds (confirmed with the user: continuous, not cumulative — a glance back resets it) fires one `gaze_away` event and re-arms the timer, so one very long look-away keeps firing every additional 20s rather than only ever counting once.

**Honesty about the threshold**: `YAW_OFF_CENTER_THRESHOLD` is a starting default, explicitly commented as such in `gazeTracker.js` — there is no way to calibrate a head-turn-angle threshold without a real webcam, real lighting, and real students to test against, none of which this build environment has. Expect to watch how it behaves in practice and adjust.

**Escalating lockout (added mid-discussion, confirmed with the user)**: the 1st and 2nd `gaze_away` violations in a session are warnings only (an on-screen toast to the student, an alert to invigilators). The 3rd, and every one after it, locks the student's exam screen for 5% of the exam's total duration (clock keeps running — the lockout itself is the penalty, not an extension). Counted **server-side** off the actual `proctor_events` row count for that session (`GAZE_LOCKOUT_AFTER`/`GAZE_LOCKOUT_FRACTION` in `proctor.js`), specifically so a page refresh can't reset a student's strike count — the client never holds the authoritative count, only reacts to what the server's response says (`lockout` object present or not, plus `gazeStrike` for the warning-toast wording). A lockout also writes its own `gaze_lockout` (severity `flag`) event, distinct from the `gaze_away` (severity `warn`) rows, so an invigilator reviewing the log can tell "this one just warned" from "this one triggered a lockout" at a glance.

**Client UI**: `ExamRoom.jsx` gained a non-blocking warning toast (reuses no existing component — new `.gaze-warning-toast`, top-center, auto-dismisses after 8s) for strikes 1-2, and a hard lockout overlay for strike 3+ that reuses the exact same `.screen-lost-overlay`/`.screen-lost-card` styling as the existing screen-share/fullscreen violation block (same visual language, but no "resume" button — it's server-timed and auto-lifts). `ProctorRuntime` gained a `paused` prop (true while any blocking overlay — screen/fullscreen violation OR gaze lockout — is showing) that stops the gaze-detection loop entirely; nothing useful to detect while the screen is already covered.

**Dependency footprint**: `@mediapipe/tasks-vision` added to `client/package.json`. Both its ~150KB(gzipped) JS wrapper and the model's WASM/weight files load lazily — the wrapper via a dynamic `import()` in `gazeTracker.js` (this app has no route-based code-splitting, so a static top-level import would have added that weight to every page's bundle, not just the exam room), the WASM runtime and ~6MB model weights from public CDNs (jsDelivr / Google's model-hosting bucket) the first time a student's browser actually needs them. This is a real external dependency, disclosed the same way the TURN provider is in `DEPLOYMENT.md`: not self-hosted (the WASM binaries alone are ~34MB across build variants — not something worth committing to the repo for every deploy), and designed to **fail open** — if the CDN is unreachable or the model can't load, gaze detection simply never activates for that session rather than blocking the exam (see the try/catch around `loadFaceLandmarker()` in `ProctorRuntime.jsx`).

**Not yet built**: the actual voice-detection model + clip capture (Stage 3), the exam-settings toggle's UI for `voice_evidence_mode`, the consent-screen update (mic monitoring isn't currently mentioned there at all), and surfacing `gaze_away`/`gaze_lockout` events with friendly labels in the invigilator's monitoring/alert feed (Stage 4) — they land in the existing raw event log today, just without a friendly label or special treatment yet.

## Proctoring: voice detection (decided 2026-09-24, Stage 3)

**What this covers**: the actual voice-detection model promised in Stage 1, plus two follow-up questions the user raised — whether muting/lowering the computer's own volume defeats this, and how a real conversation-with-a-cheat gets told apart from background noise (a passing neighbour, ambient chatter) — and the resulting scope decision (confirmed via AskUserQuestion: **"Log + let a human judge"**).

**Detection**: `client/src/lib/voiceTracker.js` — wraps `@ricky0123/vad-web`'s `MicVAD`, itself a Silero VAD model (a small neural net trained specifically to recognize the acoustic shape of speech) running client-side via ONNX Runtime Web/WASM. It listens to the *same* `getUserMedia` audio track already opened for the face camera (`ExamRoom.jsx`'s `beginMonitoring` already requests `audio: true`) — not a second, independent mic request, which would prompt the student twice and open a redundant track. `onSpeechEnd` only fires for confirmed, sustained speech; vad-web's own built-in "misfire" rejection (a sound that looks briefly speech-like but doesn't sustain — a cough, one loud keystroke, a door closing — fires `onVADMisfire` instead) is the actual mechanism that tells keyboard noise apart from talking. Nothing in this build hand-rolls a keyboard-vs-voice classifier; the model already does that job.

**Answering the user's two questions**:
- *"Will reducing computer volume to zero stop invigilators hearing them talk?"* — No. Speaker volume and microphone input are unrelated hardware paths; turning the speakers down doesn't touch what the mic picks up. The real bypass is muting or disabling the *microphone*, which this build now separately detects: a muted/disabled mic produces an exactly flat, zero-variance signal, physically different from even a silent room's noise floor (a live mic always has some self-noise). `isFlatSilence()` in `voiceTracker.js` checks this on every frame vad-web already hands back via `onFrameProcessed`; 20 continuous seconds of flat signal logs a `mic_silent` event (severity `info` — a heads-up for the invigilator, not treated as a violation the way `gaze_away`/`voice_detected` are, since a legitimately silent room and a muted mic look identical from audio alone).
- *"How do you tell talking-to-cheat apart from background noise or a neighbour passing by?"* — Explicitly, this build does **not** try to. That distinction requires judging *intent* and *content*, not just "was there sustained speech," and the user confirmed (over loudness/proximity filtering, and over building speaker-identification/voice-enrollment, both flagged as separate, much bigger builds and explicitly not wanted) that the right scope here is: detect and log sustained speech with a timestamp (and optionally a clip), and let the human invigilator — who has the full context (what's on the student's screen, the rest of the session's flag history) — judge it via the exact same appeal/resolve flow every other flag already uses. A `voice_detected` event carries no verdict; it's evidence, not an accusation.

**Evidence mode, wired end-to-end this stage**: `exams.voice_evidence_mode` (from Stage 1) now actually does something. `alert_only` just logs the event. `record_clip` also WAV-encodes the `Float32Array` audio `onSpeechEnd` hands back (`encodeWav()`, plain 16-bit PCM — no extra codec dependency, opens in anything) and uploads it via the existing snapshot pipeline, `proctor_snapshots.kind = 'audio'` (the CHECK constraint was already widened for this in Stage 1). The snapshot route's storage-key extension is now kind-aware (`.wav` for audio, `.jpg` for face/screen) instead of hardcoded to `.jpg`. Read **fresh at the moment each detection completes** (`ProctorRuntime` reads it off a ref, not a closed-over prop) — a coordinator switching the toggle mid-exam takes effect on the very next detection without needing the detector to restart, matching the "switchable anytime, not locked" answer from Stage 1.

**Settings UI**: `ExamBuilder.jsx` gained a "Voice monitoring" card (same visual pattern as the existing Sole/Co-graded toggle) — "Log only" vs "Record clips", calling `PATCH /examiner/exams/:examId` with `voiceEvidenceMode` (the server side of this was already built in Stage 1).

**Consent screen**: `Consent.jsx` now discloses microphone monitoring explicitly (previously only mentioned camera/screen), with wording that reflects the exam's actual `voice_evidence_mode` — students in a `record_clip` exam are told a clip may be kept, students in `alert_only` are told explicitly that no audio is recorded. The consent checkbox itself now names "camera, microphone, screen, and activity" rather than omitting the mic.

**Student-facing labels**: `MyFlags.jsx`'s label map gained `gaze_away`, `gaze_lockout`, `voice_detected`, and `compliance_timeout` (previously fell back to the raw, underscored event-type string). `mic_silent` is `info`-severity and so is already filtered out of the student's own flag list, same as other info-level housekeeping events — it's aimed at the invigilator, not something to alarm a student whose room is just quiet.

**Dependency footprint**: `@ricky0123/vad-web` (0.0.31) added to `client/package.json`, pulling in `onnxruntime-web` (1.30.0) as a transitive dependency. Same disclosed-CDN, fail-open pattern as MediaPipe in Stage 2: both vad-web's own worklet/model assets and onnxruntime-web's WASM binary load from jsDelivr, pinned to the exact installed versions (never `@latest`, so an upstream release can't silently change behavior here), and dynamically imported (`import("@ricky0123/vad-web")` inside `createVoiceDetector`) so the ~115KB(gzip) bundle only loads for the exam room, not every page. If the CDN is unreachable, mic permission is denied, or WASM isn't supported, voice detection simply never activates for that session — verified via `npm run build` that it lands in its own chunk (`dist-*.js`, separate from the main bundle) exactly like the Stage 2 vision chunk did.

## Proctoring: invigilator alert feed — friendly labels + clip playback (decided 2026-09-24, Stage 4)

**What this covers**: the gap Stage 3 left open — the invigilator's own alert feed (`ExaminerDashboard.jsx`) still showed every event type as a generic underscore-stripped string, and had nowhere to actually listen to a `record_clip`-mode voice clip even though the clip was, by then, really being uploaded and stored.

**Event ↔ clip link**: `proctor_events` gained a nullable `snapshot_id` column, a real foreign key to `proctor_snapshots`, rather than correlating them after the fact by timestamp (which gets ambiguous the moment two events land close together). The client-side order changed to make this possible: for a `voice_detected` detection in `record_clip` mode, the WAV clip now uploads *first* (`api.proctorSnapshot`), and the id it gets back travels along on the `POST /proctor/:sessionId/event` call as `snapshotId`, so the event row is inserted already linked — no follow-up UPDATE, no guessing. `alert_only` mode, and every other event type, simply never sets it.

**Invigilator feed**: `GET /examiner/exam/:examId/events` now left-joins `proctor_snapshots` on that link and, exactly like the existing face/screen tile logic just above it in the same file, turns any resulting storage key into a short-lived signed URL (`clip_url`) rather than ever handing back a bare path — same private-bucket trust boundary as every other piece of proctoring media. `ExaminerDashboard.jsx` renders that as a native `<audio controls>` element right under the flag's detail line, only when `clip_url` is present.

**Friendly labels**: `EVENT_LABELS` in `ExaminerDashboard.jsx` — the same list of human-readable names `MyFlags.jsx` uses on the student side, now mirrored here (`gaze_away` → "Head turned away from camera", `voice_detected` → "Sustained speech detected", etc.), with a fallback to the old underscore-replace for any event type not explicitly listed, so nothing regresses to blank if a new type is added later without updating this map too.

**Not yet built**: nothing outstanding from the original gaze/voice monitoring request — all four stages (schema/toggle, gaze detection + lockout, voice detection + clips, invigilator-feed polish) are done. Open item for later, not asked for yet: `YAW_OFF_CENTER_THRESHOLD` (gaze sensitivity) still needs real-device calibration once this is actually used live (flagged since Stage 2).

## Proctoring media retention: platform-admin settings UI (decided 2026-09-24)

**What was asked**: the user asked where to change the retention window (appeal window + snapshot retention + flagged-dispute buffer) after I described it as "per-institution settings, not hardcoded" — and correctly couldn't find it anywhere in the platform, because it genuinely wasn't exposed anywhere. `institutions.snapshot_retention_days`/`flagged_hold_buffer_days` and `exams.appeal_window_days` existed as real columns the purge job (`jobs/purgeRetention.js`) already read, but nothing ever wrote to them past their creation-time defaults (45 / 14 / 14) — the only way to change them was a raw SQL UPDATE.

**Institution-level settings (`snapshot_retention_days`, `flagged_hold_buffer_days`)**: new `PATCH /platform-admin/institutions/:id/retention` (bounds-checked: retention 1-3650 days, buffer 0-3650 days), its own route rather than folded into the existing `/billing` PATCH — a billing toggle and a retention-window change are different admin actions with different consequences, kept separate so a bug in one can't touch the other. `PlatformAdmin.jsx` gained inline number inputs + a "Save retention" button per institution row, with the effective purge math spelled out in plain language right there (X days after the appeal window closes, or Y days after a dispute resolves) so a platform admin doesn't have to go read `jobs/purgeRetention.js` to know what the numbers mean.

**Exam-level setting (`appeal_window_days`)**: added to the existing generic `PATCH /examiner/exams/:examId` allowed-fields list (same route the title/duration/cap fields already go through) — but with its own explicit bounds check (0-365 days) ahead of the generic loop, since a garbage value here silently wrecks when that exam's proctoring media becomes eligible for deletion, unlike duration/cap which just affect the exam experience. Editable via the exam list's existing kebab → Edit form (`ExamBuilder.jsx`) — a new "Appeal window (days)" field alongside duration/cap/open-for. A read-only "Media retention" card on the exam's main settings view shows the current value plus a pointer to where the institution-wide numbers are set, so a lecturer isn't left wondering why the exam-level card doesn't also let them change the institution numbers.

**Why exam-level appeal window is coordinator/creator-editable but institution-level retention is platform-admin-only**: the appeal window is specific to one exam's grading/appeals timeline — the same tier that already owns everything else about that exam. The two institution-level numbers are a platform-wide, cross-exam privacy/compliance posture (how long ANY exam's proctoring surveillance footage is kept) — not something any one course's lecturer should be able to quietly shorten or lengthen for the whole institution.

**Not yet built**: no audit log of who changed a retention number or when (billing has `billing_updated_at`/`billing_note`; retention doesn't get an equivalent yet) — flagged here in case that matters later for a compliance conversation, not requested.

## Bug fix: exam codes were unique platform-wide instead of per-institution (fixed 2026-09-25)

**Symptom reported**: user tried to create an exam with code "PST300", got "Exam code 'PST300' is already in use," but could not find "PST300" anywhere in their own visible exam list and assumed the list UI was hiding entries (no "view all" button).

**Root cause**: `exams.code` in `schema.sql` was declared `TEXT NOT NULL UNIQUE` — a bare column-level UNIQUE constraint, meaning a code had to be free across the *entire* platform, every institution, not just the user's own. `courses.code` right above it in the same file already does this correctly (`UNIQUE (institution_id, code)`), so this was an inconsistency in the exams table specifically, not a deliberate design choice. Confirmed via the `err.code === "23505"` (Postgres unique-violation) handler in `builder.js`'s exam-creation route, which fires straight off the DB constraint. There was no UI bug: `ExamBuilder.jsx`'s sidebar list has no client-side filtering/slicing/pagination (confirmed via grep) — the list really does show everything the user's account has access to, which is coordinator-scoped by design (see "Course scoping & co-invigilation" above). The colliding "PST300" exam genuinely exists somewhere the user's account can't see it — a different institution's account, or (more likely here) a colleague's exam under a course this user doesn't coordinate.

**Fix**: `exams.code` is no longer declared UNIQUE inline; a migration-guard section adds the correct scoped constraint (`UNIQUE (institution_id, code)`) instead, dropping the old global one first (`exams_code_key`) so this applies cleanly to the already-deployed database too. Requires `npm run migrate` to take effect, same as any other schema.sql change.

## Clarified: exam codes are per-exam, not per-course (2026-09-25)

**Follow-up to the fix above.** After the institution-scoping fix, the user reported the *same-institution* version of this: lecturer A (coordinator) created the course's main exam using the course's own code (e.g. "PST300"); co-lecturer B then tried to add their own exam (a CA) on the same course and typed the same code, and got rejected. This is correct behavior, not a bug — an exam code has to be unique to that one exam, even among exams on the same course, and both lecturers naturally reached for the course code because nothing told them otherwise. Made worse by co-teaching visibility: B can't see A's exams in their own list (co_lecturer visibility is scoped to content they created — see "Course scoping & co-invigilation"), so B had no way to know "PST300" was already spoken for.

**Fix (UX only, no schema/permission change)**: `ExamBuilder.jsx`'s new-exam form now (1) placeholders the code field with a hint that it's unique to *this* exam, not the course, with a worked example (`PST300-CA1` for a CA); (2) on a 409 "already in use" response, rewrites the error into a plain-language explanation plus a concrete suggested code built from the selected course's own code. No attempt to auto-guess a free code and silently fill it in — a co-lecturer's account genuinely can't see enough of the course's other exams to guarantee a suggestion is actually free, so the fix stays honest about that and leaves the final code up to the user, just with a clearer prompt.

## Live-exam bug fixes: missed gaze/voice alerts, false submit flag (fixed 2026-09-25)

**Reported**: a student looking at their phone during an exam produced no gaze alert; a student talking to ask for answers produced no voice alert; neither appeared on the student's own screen or the invigilator's. Separately, submitting an exam appeared to just "exit fullscreen" rather than cleanly submit.

**Gaze — real bug, not just the 20s threshold**: `isYawOffCenter` only measures left-right head turn (yaw). Looking DOWN at a phone in the lap barely changes yaw, and at a typical laptop-camera angle it very often makes the face-landmark model lose the face entirely — which the code then treated as "fine" (`ratio === null` → not away), deferring to a separate, much cruder "no_face" check (8s-interval pixel-variance heuristic) that a hand/desk edge in frame usually doesn't trip either. Net effect: the single most common cheating posture was invisible to the system. Fixed with a new `isGazeAway` (gazeTracker.js) that treats "no face landmarks detected at all" as away, same as a confirmed off-center yaw. Also lowered `GAZE_AWAY_THRESHOLD_MS` from 20s to 10s — real-world use showed 20s of *continuous* off/no-face let a real, sustained violation run its whole course before the first alert could even fire. Both numbers remain flagged as un-calibrated starting points (see the original `YAW_OFF_CENTER_THRESHOLD` caveat) — real device/lighting testing may still move them further.

**Voice — no code bug found, sensitivity tuned anyway**: found no logic error comparable to the gaze one. `@ricky0123/vad-web`'s defaults (`positiveSpeechThreshold: 0.5`, `minSpeechFrames: 3`) are tuned to confidently reject misfires (keyboard clicks, coughs), which can also reject a brief or slightly off-mic utterance — plausibly what happened. Loosened to `0.4` / `2` (voiceTracker.js) — still rejects, just less conservatively. Flagged as untested against real classroom audio, same as the gaze numbers.

**Alerts not appearing on the student's own screen — real bug, found and fixed**: `MyFlags.jsx` only ever refetched when its `refreshKey` prop (`integrityStatus`) changed. `integrity_status` has only 3 values and only moves at specific flag-count thresholds (`server/src/lib/integrity.js`: needs `warnCount >= 2` or `flagCount > 0` to move at all) — so a session's *first* warn-severity event (the first gaze_away or voice_detected of the whole exam) never changed it, and that flag silently never reached the student's screen even though it was logged correctly server-side and visible to the invigilator (whose dashboard polls independently on a fixed interval). Fixed: `MyFlags` now also polls on a plain 5s interval, independent of `integrity_status`.

**"Submit just exits fullscreen" — real bug, found and fixed**: the Submit button used `window.confirm(...)`, and showing any native browser dialog forces most browsers out of fullscreen as a side effect. That fullscreen exit was caught by the exact same listener as a genuine violation — logging a `fullscreen_exit` flag and popping the "you left fullscreen" lockout overlay right on top of a normal, intentional submission, which is exactly what looked like "submit doesn't submit, it just exits fullscreen." The actual submission (`api.submit`) was always firing correctly underneath. Fixed with a `suppressFullscreenExitRef`, set the instant the confirm dialog opens and checked by both `ExamRoom`'s own handler and `ProctorRuntime`'s (so the bogus flag is never even sent to the server, not just hidden client-side); cleared again if the student cancels.

**Invigilator alert on student submission — new, not a bug fix**: `POST /session/:id/submit` now also inserts a `proctor_events` row (`exam_submitted`, severity `info`) in the same transaction as the status update. Reuses the existing alert-feed pipeline from Stage 4 rather than a new notification channel — `info` severity keeps it out of integrity-status math (`lib/integrity.js` only counts `flag`/`warn`) and out of the student's own "Your flags" list (already filtered to exclude `info`), but the feed query (`GET /examiner/exam/:examId/events`) got an explicit carve-out to include it anyway, since that query drops `info` events as noise by default. Rendered with its own neutral (green, `--verify-soft`) row color rather than the warning/flag colors.

## Student-invigilator chat (decided 2026-09-25)

**What was asked**: a student should be able to message the invigilator during an exam and get a reply — separate from the alert system, and separate from the existing co-invigilator team chat (`exam_chat_messages`/`ExamChat.jsx`), which is invigilator-only and scoped to the whole exam (every student sharing it would be the wrong privacy boundary).

**New table**: `exam_session_chat_messages` — scoped to one `exam_sessions` row (one student's sitting), not the whole exam, so it's private between that student and whoever's monitoring. Same two-sender shape already established by `lecture_chat_messages` (`sender_kind` + nullable `examiner_id`), not a new pattern.

**Access**: student side uses the sessionId-as-capability-token pattern every other student endpoint in `session.js` already uses (no separate student login exists). Invigilator side reuses `loadMonitorableExam` — any coordinator or co-invigilator who can monitor the exam can open and reply to any student's chat in it, the same access level "Watch live" already has; not routed to one specific person.

**Surfaced to the invigilator without a new notification system**: a student's message inserts a `chat_message` proctor_event (`info` severity, carved into the alert feed's WHERE clause the same way `exam_submitted` was), so it shows up in the existing polled alert feed with a "Reply" button, alongside a plain "Chat" button on each roster tile for starting a conversation proactively. Only the student's own messages generate this — an invigilator's reply doesn't re-notify itself. Severity `info` keeps it out of integrity-status math and off the student's own "Your flags" list, same reasoning as `exam_submitted`.

**Student side placement**: a collapsible "Message your invigilator" panel directly below "Your flags" (MyFlags) on the exam screen's left sidebar, per the user's explicit placement request. Collapsed by default with an unread-count badge (compared against a per-tab `sessionStorage` last-seen timestamp — not server-tracked read receipts, kept deliberately lightweight) so it doesn't compete for space with the exam questions unless there's something to see.

**Not built**: no way to disable/restrict chat per-exam the way `voice_evidence_mode` is a per-exam toggle — every exam gets it. Not asked for; flagged in case a coordinator wants to turn it off for a particular sitting later.

**Follow-up: toast notification for new invigilator replies (2026-09-25)**. Raised as a real gap: with the panel collapsed, a new reply only showed as a small unread badge on the "Message your invigilator" button — no sound, no popup, easy to miss while focused on a question. `StudentSessionChat.jsx` now also pops a brief, dismissable toast (bottom-left, auto-clears after 8s, click to open the chat) the moment a new *invigilator* message arrives while the panel is collapsed — mirrors the existing gaze-warning toast's non-blocking style, positioned opposite it (top-center) so the two can never collide. Tracked separately from the unread-badge logic: a ref remembers the last message id seen across polls (not the sessionStorage "seen" timestamp, which is about the badge specifically), and deliberately never toasts on the very first load of an exam session that already has old messages sitting in it.

## Gaze threshold lowered to 5s — rule + tradeoff (decided 2026-09-25)

**Rule as it now stands**: every second, the face-landmark model is checked (`isGazeAway` — see the earlier bug-fix entry). If the student's head is off-center OR no face is detected at all, a streak timer starts. Once that streak reaches **5 continuous seconds**, one `gaze_away` warn event fires and the streak immediately restarts from zero — so one long look-away keeps firing repeatedly (every additional 5s), not just once. The 1st and 2nd `gaze_away` for the whole session are shown to the student as a warning ("N of 2"); the 3rd triggers a temporary screen lockout (`GAZE_LOCKOUT_AFTER = 3`, `server/src/routes/proctor.js`) — and that count is a running total across the *entire exam*, not per-incident.

**What actually changed by going from 20s → 5s**: at 20s, only one genuinely long look-away could plausibly hit the threshold even once. At 5s, three separate, unrelated 5-second glances spread anywhere across a 2-hour exam — checking a clock, stretching, a moment of thinking with eyes closed — now adds up to a lockout, the same as one deliberate 15-second phone check. This is a real, deliberate strictness increase requested explicitly, not a side effect — flagging it here so it's a documented tradeoff, not a surprise if legitimate students start getting locked out for ordinary behavior. Not recalibrated after this — still a starting point.

## Voice rule: single-letter/short-answer speech (decided 2026-09-25)

**What was asked**: flag a student who breaks their spoken answer into non-word fragments to dodge detection — e.g. saying "No. 1" (pause) "A" — on the theory that a single letter is too short/quiet to register as "speech."

**What VAD can and can't do**: the current voice pipeline (Silero VAD via `@ricky0123/vad-web`) answers one question only — *"is this sound speech, yes or no"* — using the acoustic shape of the sound, not its volume, length, or content. It has no idea what word or letter was said; it cannot distinguish "A" from "the" from a hum. So there is no way, with VAD alone, to write a rule that specifically means "flag when the student says a letter A through Z" — that requires knowing the *content* of the speech, which needs real speech-to-text (transcription), not voice activity detection.

**What was actually done (available now, ships in this build)**: pushed VAD to near-maximum sensitivity (`positiveSpeechThreshold: 0.3`, `minSpeechFrames: 1` — voiceTracker.js) so that almost any sound the model classifies as speech triggers `voice_detected`, including a single brief spoken letter. This directly catches the described cheating pattern in practice (any brief vocalization gets logged for human review) without knowing it was specifically a letter — same "log + let a human judge" model as before, just far more sensitive. Tradeoff, accepted deliberately: more non-cheating sounds (coughs, sharp exhales, a surprised "oh") will also now register.

**What was NOT done, and why it needs a separate decision**: true content-based detection — actually recognizing that the sound was "A" specifically — needs real speech-to-text. Two real options, both bigger than a threshold tweak:
- **Browser's built-in Web Speech API**: free, no new backend, but sends the student's audio to Google's servers to transcribe (a real change from the current fully-local, on-device VAD — a privacy/compliance question given the retention-policy discussion already had), and has inconsistent/poor support outside Chrome.
- **A third-party STT service** (Whisper API, Deepgram, AssemblyAI, etc.): works cross-browser, but costs per transcription-minute, adds a new external data-processor to disclose, and adds latency.
Neither was built — this needs an explicit choice before either is worth doing, not a decision to make silently given the privacy angle.

## Phone detection: object detection (decided 2026-09-25)

**Gap raised**: a student holding a phone up close, right in front of the camera (not off to the side, not tilted down), can defeat gaze detection entirely — it only measures head yaw/no-face, and this posture changes neither. Discussed three options (pitch-only, eye-gaze/iris tracking, real object detection) with their real cost/accuracy tradeoffs; user chose object detection.

**What was built**: `client/src/lib/deviceTracker.js` — a second MediaPipe task (`ObjectDetector`), reusing the *same* `@mediapipe/tasks-vision` package already loaded for gaze (no new npm dependency), running Google's hosted EfficientDet-Lite0 model (COCO-trained, includes a "cell phone" category out of the box). Wired into `ProctorRuntime.jsx` as its own effect, independent of gaze/yaw entirely — checked every 2s (slower than gaze's 1s; two vision models per second would be heavy on a modest laptop), requiring 2 consecutive detections (4s) before it counts, same "one stray frame shouldn't flag anyone" reasoning as every other detector here. Fires a `device_detected` event at `flag` severity (stronger than a gaze warning — a visible phone is a more direct signal) with an evidence snapshot attached, same pattern as `record_clip` voice detection. Confidence threshold (0.5) and the streak length are starting defaults, not calibrated — same caveat as every threshold in this file.

**Known limitation, accepted**: object detection from a single 2D webcam frame is imprecise — expect both false positives (something phone-shaped) and false negatives (phone angle/lighting the model doesn't recognize). This was the explicit tradeoff of choosing this option over the cheaper, less capable ones.

## Chat notification moved to top-right (decided 2026-09-25)

**Gap raised**: the invigilator-reply toast (bottom-left) didn't help if the "Your flags" list above the chat button had grown long enough to push the actual chat panel out of view — clicking a bottom-left toast that has nothing to do with where the panel physically is doesn't solve that.

**Fix**: `.chat-toast` (ExamRoom.css) moved from bottom-left to top-right, just below the integrity badge in the header — a fixed screen position, unaffected by how far anything in the sidebar has scrolled. `StudentSessionChat.jsx`'s toast click handler now also calls `scrollIntoView` on the chat card itself before opening it, so clicking the notification actually brings the panel into view rather than opening it somewhere the student still can't see.

## Tab-switch lockout (decided 2026-09-25)

**What was asked**: penalize repeated tab-switching the same way gaze violations are penalized — 2 violations, then a 5-minute screen lockout.

**Design choice confirmed with user**: only a tab_switch already logged at `flag` severity counts toward the 2-strike count — that's the existing ≥10s-away cutoff (`ProctorRuntime.jsx`'s visibilitychange handler already splits `flag` vs `warn` by duration). A brief accidental blur (a notification popup, a stray OS focus change, under 10s) never counts as a strike; this only penalizes genuinely longer switches away.

**Server** (`proctor.js`): `TAB_LOCKOUT_AFTER = 2`, `TAB_LOCKOUT_SECONDS = 300` — a flat 5 minutes, not scaled to the exam's duration the way the gaze lockout's `GAZE_LOCKOUT_FRACTION` is (explicit user choice, different from gaze). Same repeating-penalty shape as gaze: every violation past the 2nd re-triggers another 5-minute lockout, not just the first time. A companion `tab_lockout` event is logged the same way `gaze_lockout` is, for the invigilator's own record.

**Client**: `ExamRoom.jsx` gained its own independent `tabLockoutUntil`/`tabLockoutNow` state (deliberately not merged with the existing gaze-lockout state — different violation, different duration, and keeping them separate means one resolving early can never accidentally clear the other), with its own blocking overlay (same `.screen-lost-overlay` styling, different copy: "Stay on the exam tab"). `paused` (which stops all client-side detectors while the student can't do anything anyway) now also includes `tabLocked`, alongside the existing `blocked || gazeLocked`.

## Phone detection lockout (decided 2026-09-25)

**Follow-up to phone/object detection above** — `device_detected` previously had no lockout at all, just a repeating flag. Confirmed with user: locks on the **1st** detection (not a 2nd/3rd strike like gaze/tab — a confirmed phone sighting is already a higher-confidence signal by the time it's logged at all, since it required 2 consecutive detections over 4s), for a flat **10 minutes** (`DEVICE_LOCKOUT_AFTER = 1`, `DEVICE_LOCKOUT_SECONDS = 600`, `proctor.js`) — longer than either gaze or tab-switch, reflecting it's treated as the more serious signal of the three.

Can't runaway-relock every few seconds while a phone stays in frame: detection itself is part of `paused` in `ExamRoom.jsx` (`blocked || gazeLocked || tabLocked || deviceLocked`), so it stops checking entirely while the lockout overlay is up — it locks once, stays paused for the full 10 minutes, then resumes only after. If the phone is still visible at that point, it locks again.

**Also documented (asked, not yet solved)**: a phone placed flat near the keyboard, below the screen, with only brief/shallow downward glances, is very likely **not** caught by either detector — it's probably outside the webcam's field of view entirely (object detection can't detect what's never in the frame), and a shallow glance may not trip the 5-second gaze-away threshold either. This is a known blind spot of single front-facing-camera proctoring generally, not something tunable away with the current camera setup — flagged here rather than left as a silent gap, in case a second camera angle or a stricter desk-clearance policy becomes worth discussing later.

## Pen-and-paper false positives (decided 2026-09-25)

**What was raised**: with the gaze-away threshold now at 5 seconds and "no face detected" counting as "away" (see the earlier live-exam bug-fix batch), a student legitimately doing rough work with pen and paper — who has to look down to write — would very plausibly rack up 3+ gaze-away violations and get auto-locked out, exactly like a student looking down at a phone. The detection genuinely cannot tell the two apart from gaze alone.

**Options presented and choice**: three options — (A) a per-exam toggle a coordinator sets when an exam expects scratch paper, relaxing just the auto-lockout for that exam; (B) no paper allowed, ever, as a platform-wide policy; (C) keep one global rule but raise the violation count needed before lockout (e.g. 5 instead of 3). **User chose (A), the per-exam toggle.**

**Built**: `exams.gaze_lockout_relaxed` (`schema.sql`, additive `BOOLEAN NOT NULL DEFAULT false`) — same no-lock, switch-anytime shape as the existing `voice_evidence_mode` column, since it only changes how *future* gaze_away events are handled. `PATCH /examiner/exams/:examId` (`builder.js`) accepts `gazeLockoutRelaxed: true|false`. Enforcement lives in `POST /proctor/:sessionId/event` (`proctor.js`): the exam's `gaze_lockout_relaxed` flag is now fetched up front on every `gaze_away` event; when true, the event is still inserted into `proctor_events` exactly as before (still visible on the invigilator's alert feed, still contestable by the student, still counted in the raw event log for anyone reviewing the session afterward) — but the violation-count check, the warning-toast strike number, and the `gaze_lockout` companion event/auto-lock are all skipped entirely. Nothing changes for tab-switch or device-detection lockouts — this only relaxes the gaze rule, since that's the one that can't distinguish "phone" from "paper".

**UI**: new "Scratch paper / gaze lockout" card in `ExamBuilder.jsx`, directly below the existing "Voice monitoring" card, with "Standard" / "Allow scratch paper" buttons mirroring that card's own two-button pattern exactly (same `changeVoiceMode`-shaped `changeGazeLockoutRelaxed` handler, same `flash()` confirmation copy pattern).

**Still true regardless of this toggle**: sustained speech and phone/object detection are unaffected — a student on this setting can still be flagged and locked out for talking or for a phone visible in frame. This only stops paper-related glances from auto-locking the screen; a coordinator reviewing the (still-logged) gaze_away events afterward is the backstop for anything that looks like more than legitimate rough work.

## Continued tracking during penalty lockouts (decided 2026-09-25)

**Gap raised**: while a student is serving a gaze/tab/device lockout (screen shows the "temporarily locked" overlay), all three of gaze detection, phone/object detection and voice detection were paused for the duration — the same `paused` flag that showed the overlay also stopped every detector that isn't the tab-visibility/fullscreen/devtools listeners (those were never paused). In practice this meant a student in, say, a 5-minute tab-switch lockout could alt-tab straight back out again, spend the whole penalty window on ChatGPT or messaging another student, and be caught on nothing but the tab-switch event itself — none of gaze, phone or voice detection were watching. Raised specifically for the tab-switch case, but the same gap applied to all three lockout categories equally.

**Fix, two parts**:

1. **Detection no longer pauses for a lockout.** `ProctorRuntime.jsx`'s gaze, phone/object and voice-detection effects all used to bail out early when `paused` was true; that condition is removed from all three (they now only require the camera stream to exist). Tab-visibility, fullscreen-exit, devtools and copy/paste/cut/contextmenu blocking were never gated on `paused` in the first place, so they were already tracking straight through a lockout.

2. **A further violation while already serving a penalty ends the exam.** `ProctorRuntime` gained a `penaltyActive` prop (replacing the old `paused` prop it no longer needs for gating) and an `onViolationDuringPenalty` callback. Its shared `reportEvent()` function — the single funnel every detector reports through — now checks, right before sending, whether this is a real violation (severity ≠ `'info'`) AND `penaltyActive` was already true at that moment; if so it still logs the event exactly as normal, but also fires `onViolationDuringPenalty`. `ExamRoom.jsx` wires that to log one more event (`penalty_violation`, `flag` severity, explaining which detector caught it and why) and then calls the same `doSubmit(true)` path already used for running out of time or the compliance timeout — the exam ends immediately, no further chances, whatever's answered submits as-is.

   The check reads `penaltyActive` from a ref updated fresh every render, and is evaluated *before* the `await` on the API call — this matters because the very report that first crosses a lockout threshold (e.g. the 3rd gaze_away, which is what triggers the lockout in the first place) must not immediately re-trigger this rule: `penaltyActive` only flips true once React has re-rendered with the lockout state that same report produces, which hasn't happened yet at the point `reportEvent` reads it. So a lockout always gets to start normally; it's only a violation *after* the overlay is already up that ends things.

   Scoped to `gazeLocked || tabLocked || deviceLocked` only — **not** the separate screen-share/fullscreen `blocked` compliance state, which already has its own different escalation shape (a resume button, a mandatory 3-minute wait before resuming is even allowed, then its own 5-minute hard auto-submit ceiling) that predates this and is left exactly as it was.

**Known tradeoff, flagged rather than silently shipped**: because detection no longer pauses, a student whose head is still genuinely turned away when a gaze lockout begins (e.g. they were mid-glance when the 3rd violation fired) can trip the *same* gaze-away rule again within the lockout window itself and have that count as "another violation during the penalty" — ending the exam rather than just extending the lockout. This wasn't explicitly asked about; flagging it here in case it turns out to be too strict for a plain continued glance versus a genuinely new/different violation (switching tabs, a phone appearing) — if so, the fix would be excluding a same-category repeat from this specific rule while keeping it for every other combination.

## Submitted page returns to the right place (decided 2026-09-25)

**Bug reported**: clicking "View result" on an already-submitted exam/CA from the Student Portal opens `Submitted.jsx` — same page a student sees right after finishing an exam. There was no button to get back to the Student Portal; "Return now" (and the 90s auto-redirect) always went to `/` (the public landing page) instead, stranding a signed-in student somewhere they had to sign in again to get back from.

**Root cause**: `Submitted.jsx` is reached two different ways but never distinguished them — fresh off `ExamRoom.jsx` finishing an exam (where returning to the public join screen is correct, since it's often a shared exam workstation) vs. `StudentPortal.jsx`'s "View result" button re-opening an already-submitted session (`studentApi.startExam` detects the already-submitted status and navigates here) — where the student is signed in and came from their own portal, so the public landing page is the wrong destination.

**Fix**: `StudentPortal.jsx`'s "View result" navigation now passes router state, `{ from: "portal" }`, alongside the existing route — invisible in the URL, gone on a manual refresh/reshare of the link, exactly as it should be since it only matters for this one click. `Submitted.jsx` reads `location.state?.from === "portal"` and branches both the 90-second auto-redirect and the button itself: with that state present, it reads "Return to student portal" and goes to `/student`; without it (the plain post-exam case), it's unchanged — "Return now" to `/`.

## Network-drop context on violations (decided 2026-09-25)

**Question raised**: can the platform tell whether a student logging out, losing screen share, or being auto-submitted was actually caused by poor internet, rather than misconduct? Asked explicitly to be "a true reflection of the student connection reality," not a guess.

**What was already true, unchanged**: heartbeat-based `connection_status` (`'lost'`/`'connected'`) was already separate from the integrity/flag system entirely — a dropped connection never counted as a violation, never touched `integrity_status`, and the invigilator dashboard already showed a plain "Connection lost" tag. That part needed no work.

**The actual gap, and what was built**: `screen_share_stopped`, `fullscreen_exit`, `tab_switch`, and every other browser-detected violation carry no reason code from the browser — there was no way to tell "this happened because the connection dropped" from "the student did this on purpose" after the fact. Rather than one vague "maybe network" guess, two **separately verifiable** signals were built, deliberately worded to reflect how strong each one actually is:

- **`delivered_late`** — concrete, not a guess. `proctorEvent`'s live POST to the server genuinely failed and the event was queued client-side (`offlineQueue.js`), only reaching the server once the connection came back. A failed send *is* proof a real connectivity gap happened at that moment.
- **`recent_drop`** — weaker, correlation only. The report reached the server fine on the first try, but the student's own connectivity (tracked via the existing 15s heartbeat *and* a new, faster `window.addEventListener('offline', ...)` listener for the instant the OS reports no network — not waiting for the next scheduled heartbeat tick) was down, or had only just recovered, within a 20-second window around the report.

New nullable `proctor_events.network_context` column (`'recent_drop' | 'delivered_late' | NULL`), set by the client in `ProctorRuntime.jsx`'s shared `reportEvent()` funnel — so every violation type that goes through it (gaze, tab, device, fullscreen, screen-share, devtools, copy/paste) is covered automatically — plus the two violation events `ExamRoom.jsx` sends directly (`compliance_timeout`, `penalty_violation`). Server-side (`proctor.js`) validates the value against the column's own CHECK constraint before inserting, rather than trusting an arbitrary string onto something an invigilator later reads.

**Deliberately does NOT change enforcement.** No lockout is skipped, no auto-submit is cancelled or delayed, and the 5-minute compliance-timeout window isn't extended, because of this flag — the platform genuinely cannot verify *why* a connection dropped, and letting "I had bad internet" bypass enforcement would be trivial to abuse. It only adds honest, evidence-graded context: a small note on the student's own "Your flags" list ("Your connection was down when this happened" / "...was dropping around the time this happened"), and the same context on the invigilator's alert feed, worded for whoever is weighing a contested flag or a post-exam appeal.

**Applies to every violation type equally**, including gaze/voice/phone detection — even though those run entirely client-side and never touch the network to *detect* anything. The reasoning: a `recent_drop`/`delivered_late` tag isn't a claim about what caused the violation, only a claim about what else was true at that same moment (the report's own delivery path). A gaze-away event that fires the instant before the whole tab freezes from a bad connection is real, honest context too, not a false label.

## Phone detection: false-negative fix + sensitivity tuning (decided 2026-09-25)

**Incident reported**: a student used a phone for over a minute during an exam and got zero alerts — not a warning, not a flag, nothing.

**Three possible causes identified, honestly not fully distinguishable without more evidence**:
1. The object detector failed to load (blocked CDN, no GPU acceleration, etc.) and silently never ran at all.
2. The phone was outside the webcam's field of view the whole time (a known blind spot, documented earlier under "Phone detection lockout").
3. A real bug: the "how long has a phone been visible" streak (`phoneDetectedSinceRef` in `ProctorRuntime.jsx`) reset to `null` on a **single** missed detection tick, discarding all accumulated progress. A phone genuinely in frame for a full minute could still never cross the 2-consecutive-check (4s) threshold if the model ever misread even one ~2-second tick along the way (bad angle, motion blur, momentary misclassification) — plausible over 30 separate checks in a minute.

**Built, regardless of which cause it was** (this makes the *next* incident answerable instead of a guess):
- **Detector load/fail logging.** All three client-side detectors (gaze, voice, device) used to fail completely silently if their model/WASM failed to load — nothing recorded anywhere. Each now reports one quiet `detector_status` info event ("gaze detector: loaded" / "device detector: failed to load — <reason>", etc.) the moment it resolves or rejects. Settles cause #1 outright, for this session and every future one.
- **Streak-reset bug fixed (cause #3).** The device-detection loop (`ProctorRuntime.jsx`) now tolerates **one** consecutive missed tick before actually giving up on a sighting (`phoneMissStreakRef`), rather than discarding all progress on the very first miss. A real, sustained phone in frame survives an occasional flaky frame; a genuine one-off misread (nothing really there) still clears out after two misses in a row.
- **"Briefly glimpsed but not confirmed" forensic log.** When a sighting streak does eventually get abandoned (two misses in a row), a rate-limited (once per 15s) `device_detected_brief` info event now records that something was tentatively seen but never crossed the confirmation threshold — previously this left zero trace at all, so a string of near-misses was invisible even to someone investigating afterward.
- **Confidence threshold lowered, 0.5 → 0.35** (`deviceTracker.js`, `PHONE_SCORE_THRESHOLD`, now a single shared constant so the detector's own config and the result-filtering logic can never drift apart) — explicit, knowing tradeoff: this widens what counts as a candidate "cell phone," which will also let through more false candidates (a calculator, a dark rectangular case). Accepted deliberately because a detection is still only a human-reviewed flag, never an automatic penalty on its own (see "log + let a human judge") — the actual screen-lock still requires this same lower confidence floor *plus* surviving the streak-confirmation logic above, so a one-off misread still can't lock a student out by itself.

**Discussed, not built this round** (offered via a menu of options; the confidence-threshold change above was the one explicitly chosen):
- Checking more often (every 1s instead of 2s) and confirming after 1 detection instead of 2 — would catch shorter phone glances, at the cost of reacting to briefer false positives too.
- Swapping the model from EfficientDet-Lite0 to the more accurate Lite2 — meaningfully better detection, at the cost of a larger download and somewhat heavier client-side load, particularly on older/weaker laptops. Not ruled out, just not decided on yet.

**Still an open, unfixed gap either way**: none of this helps if the phone is simply never in the webcam's frame (held low, off to the side, below desk height) — that's a field-of-view limitation no amount of model tuning solves, previously documented under "Phone detection lockout."

## Phone detection: diagnostic events made visible (decided 2026-09-25)

**Follow-up incident**: after the fix above shipped, the same false-negative was reported again — "I still don't get alert on device detection." Investigating turned up a real oversight in the previous fix, not a new bug in the detector itself.

**Root cause of the *invisibility*, not of the missed phone**: the `detector_status` and `device_detected_brief` diagnostic events built in the previous round were correctly written to the database as `'info'`-severity events — but nothing ever displayed them:
- `MyFlags.jsx` (the student-facing view) filters out every `'info'` event unconditionally.
- `examiner.js`'s alert-feed query also drops `'info'` events except for a hardcoded allow-list (`exam_submitted`, `chat_message`) that didn't include either new event type.

So the diagnostic logging meant to answer "did the detector even load?" was silently discarding its own answer. Not a detection failure — a reporting failure, and mine to own.

**Fixed**:
- `examiner.js`'s events route now also allows `detector_status` and `device_detected_brief` through, so they appear on the invigilator's alert feed (never the student's — these stay diagnostic/internal, not something a student should see or dispute).
- `ExaminerDashboard.jsx` gives both a friendly label, tagged "(diagnostic)" in the label text itself so an invigilator never mistakes "device detector: loaded" for an actual phone sighting. They render with the existing muted `severity-info` styling already used for that severity level — no new CSS needed.

**Also fixed as a proactive robustness measure**, since cause #1 from the previous entry ("detector failed to load — no GPU acceleration") was never ruled out for the original incident, only newly loggable: both `deviceTracker.js` and `gazeTracker.js` hardcoded `delegate: "GPU"` for their MediaPipe models with **no fallback** — on a machine/browser without usable GPU acceleration, model creation could simply reject, and detection would never run for that entire exam. Both now retry once with `delegate: "CPU"` if the GPU attempt fails, before giving up and reporting `detector_status: "... failed to load"`. Slower per detection, but still comfortably inside the existing polling interval.

**What this does and doesn't resolve**: this makes the *next* test conclusive — after re-testing with a phone clearly in frame, the examiner alert feed will now show whether the device detector loaded at all (`detector_status`), and if it loaded but still missed the phone, whether it was because the phone was briefly glimpsed but not sustained (`device_detected_brief`) or never detected at all. It does not, by itself, prove what happened in the *original* incident — that evidence was never captured. It also doesn't touch the still-open field-of-view gap (phone held low/off to the side, out of frame) documented in the previous entry.

**No schema change** — this round only touches event visibility (an existing column, existing event types) and detector setup, not the database.

## Course roster: removing a student (decided 2026-09-25, revised same day — archive added)

**Requested**: students move between classes/sections, so a lecturer needs to drop a student from a course's roster without re-uploading the whole file just to remove one name. Follow-up request the same day: both a delete *and* an archive option.

**First pass (delete-only) had a real bug, caught before it shipped further**: `course_roster` has no foreign key pointing at it, but `grading.js` (`answersForType`, `gradesSummary`) and `examiner.js` (the events feed) both *resolve student names* by `JOIN course_roster r ON r.matric_number = st.matric_number` — an INNER JOIN. Hard-deleting a roster row for a student who already sat a CA or exam under this course would have silently dropped their answers/flags/grades out of those views entirely, not "left them untouched" as the first version of this entry claimed. Archiving (soft state, row stays) doesn't have this problem — the JOIN still matches — so it's now the primary, recommended action, and delete is narrowed to where it's actually safe.

**Built**:
- **Archive/restore** — `PATCH /examiner/courses/:courseId/roster/:rosterId` with `{ archived: true|false }`, setting/clearing a new `course_roster.archived_at` column. Reversible. This is the everyday "moved to another class" action:
  - Blocks the archived matric number from joining any *new* exam or lecture under this course (`session.js`, `lectureSession.js` — both now filter `archived_at IS NULL`).
  - Drops the course off that student's own portal course list and blocks a *new* portal-account registration against that course (`studentPortal.js`, `studentAuth.js`).
  - No longer counts toward the roster-size number `lectureAutoGenerate.js` uses to cap auto-generated CA `max_students`.
  - Drops off the live exam-monitoring tile grid in `examiner.js` *unless* they actually have a session for that exam (an archived no-show doesn't leave a permanent "not started" tile; an archived student who did sit it stays visible like anyone else being watched).
  - Does **not** affect anything already resolved by matric-number JOIN — grading, the alert feed, existing grades/flags/submissions all keep showing that student exactly as before, since the row itself isn't touched.
- **Delete** — `DELETE /examiner/courses/:courseId/roster/:rosterId`, unchanged in shape from the first pass, but now checks for real exam history first (`exam_sessions` joined through `students`/`exams.course_id`) and returns 409 — "already has exam activity... Archive them instead" — if any exists. Only proceeds for a student with no history under this course: added by mistake, a duplicate row, or someone who left before ever sitting anything.
- `Courses.jsx`: roster card now always lists every entry (active + archived, archived visually tagged), with "Archive"/"Restore" and "Delete" buttons side by side; delete keeps its confirm() prompt, archive doesn't need one since it's reversible.

**Migration required**: `ALTER TABLE course_roster ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;` (additive) — run `npm run migrate` before starting the server.

## Voice content matching: transcribing exam-relevant speech (decided 2026-09-25)

**Requested**: detect not just *that* a student is speaking (the existing VAD pipeline), but specifically speech that sounds like they're feeding or reading out an exam answer — "No. 1", "option A", "the answer is", a bare number or letter said alone, "help me", "tell me", "what is".

**Why VAD alone can never do this**: covered already in "Voice rule: single-letter/short-answer speech" — Silero VAD (voiceTracker.js) judges the acoustic *shape* of a sound, not its words. Telling "A" apart from a hum needs real speech-to-text (transcription).

**Chosen approach, with the tradeoff made explicit and accepted**: three real options exist (see that earlier entry) — the browser's built-in Web Speech API, an on-device Whisper model, or a paid third-party STT service. Web Speech API was chosen: free, no new backend or npm dependency (`SpeechRecognition` is browser-native), works today in Chrome/Edge. The accepted cost: unlike every other detector in this codebase, it sends the raw microphone audio to the browser vendor's servers (Google's, in Chrome) to transcribe — a genuine change from "nothing leaves the browser," disclosed here the same way the TURN relay and MediaPipe/vad-web CDN dependencies are disclosed elsewhere. Support outside Chromium browsers is weak/absent — Firefox and Safari get nothing from this layer (fails open, logged via the existing `detector_status` diagnostic event, same pattern as every other detector — see "Phone detection: diagnostic events made visible").

**Built**: `client/src/lib/speechContentTracker.js` — wraps `SpeechRecognition` in continuous mode (auto-restarts itself when the browser's own silence timeout stops it, so it behaves like an always-on listener for the whole exam), checking each *final* transcript segment against a pattern (not a fixed phrase list): `number/no./question` + a digit or number word, `option/answer` + a letter A-E or number, `the answer is`, `help me`/`tell me`/`what is`, and — matched separately, only when it's the ENTIRE utterance — a bare digit or a bare letter A-E said alone (the exact "break the answer into fragments" pattern that earlier entry could only catch acoustically). Wired into `ProctorRuntime.jsx` as a second, independent effect alongside the existing VAD effect — VAD still runs exactly as before (still logs `voice_detected`, still optionally attaches a clip in `record_clip` mode, completely unchanged); a content match fires a SEPARATE, stronger `voice_content_match` flag carrying the actual matched words as its evidence (no clip needed — the transcript text *is* the evidence).

**Deliberately excluded from matching**: a bare "answer" alone, or a bare "the answer" — too common a word on its own (ordinary muttering — "I don't know the answer" — would flood the feed). Only "answer is X" / "option X" / a bare isolated digit-or-letter count. Same precision-over-recall judgment call as every threshold in this file — revisit if real use shows it's too loose or too tight.

**Bug found and fixed the same day, before this shipped further**: testing "No 1" (per the user's own example list) surfaced that "no" + a spelled-out number WORD (matching the same "number 4"/"question three" pattern) also matched the ordinary English phrase "no one" — "one" being both a number word and half of a completely unrelated, extremely common phrase. Fixed by requiring bare "no"/"no." to be followed by an actual DIGIT (`no 1`, `no. 12`), never a spelled-out word — "number"/"question" (which don't collide with any common phrase the same way) still accept spelled-out numbers ("number four", "question three"). Verified against both the original phrase list and the newly-found collision (`no one`, `no one is here`, `nobody` — all correctly no longer match).

**Student-facing vs invigilator-facing, deliberately asymmetric**: the student's own flags list (`MyFlags.jsx`) shows a generic label ("Speech content flagged as possibly exam-relevant") — never the actual transcribed words, same reasoning as `device_detected` not showing its confidence score to the student. The invigilator's alert feed (`ExaminerDashboard.jsx`) shows the real matched text in quotes, since a human reviewer needs to actually see what was said to judge it.

**No schema change, no migration** — reuses the existing `proctor_events` table and event-reporting pipeline; `voice_content_match` is just a new `event_type` value, same as `device_detected`/`gaze_away`/etc. already are.

## Course archiving + guarded delete (decided 2026-09-25/26)

**Requested**: a three-dot menu on each course (mirroring the exam list's own kebab menu) with Archive and Delete — the Archive button flips to "Unarchive"/"Restore" once archived.

**Blast radius checked before building anything** (per `schema.sql`'s foreign keys): a course has four things hanging off it via `ON DELETE CASCADE` — `modules`, `course_invigilators`, `course_roster`, and `lectures` (which itself cascades further to attendance and lecture chat). A hard delete wipes all of that silently. `exams.course_id` is the one exception (`ON DELETE SET NULL`) — exams survive a course delete but get orphaned (no course, no roster to resolve names against, broken CA-pooling). Much bigger blast radius than the single roster-row case fixed earlier the same day, so the same principle scales up.

**Deletable condition, confirmed with the user before building** (three options offered — as-proposed, stricter, or no guard at all — "as proposed" was chosen): delete is only permitted when —
- no exam under the course has ever had a real `exam_sessions` row (nobody has ever joined/sat anything — a draft or unused exam doesn't count as "real"), AND
- no lecture under the course has any `lecture_attendance` (nobody ever joined one)

Roster and co-invigilator rows themselves don't need to be empty — those are harmless to lose if nothing above happened. Either condition failing returns 409 with a clear reason ("has exams with real student activity... Archive it instead" / same for lectures); archive is always available regardless.

**Built**:
- `courses.archived_at` — additive column, same NULL-means-active pattern as `course_roster.archived_at`.
- `PATCH /examiner/courses/:courseId` extended to also accept `{ archived: true|false }` (alongside the existing `caWeightPercent`) — reversible, no confirm needed.
- `DELETE /examiner/courses/:courseId` — the guard described above, then cascades exactly as `schema.sql` already specifies.
- Archiving a course blocks new exam/lecture joins under it (`session.js`'s `/join`, `lectureSession.js`'s `/lectures/join` — both now check `course.archived_at`, same 403 pattern as an archived roster entry) and drops it from a student's own portal (`studentPortal.js`'s `loadEnrolledCourse`/`/student/courses`) and from new portal registrations against it (`studentAuth.js`) — on top of the roster-level archived_at checks already there. Does **not** touch anything already recorded — modules, roster, exams, grades, monitoring all stay exactly as they are, since the row itself isn't deleted.
- `Courses.jsx`: course sidebar rows now carry a kebab menu (same `menuOpenId`/click-outside/`kebab-btn`/`kebab-menu` pattern as `ExamBuilder.jsx`'s exam list, reusing its CSS), visible only to the course's coordinator. Archived courses get an "archived" tag next to their code.

**Not done** (flagged, not requested): extending the same "any real activity → archive, not delete" guard to individual exams (currently just a plain confirm()-gated delete in `ExamBuilder.jsx`, no activity check) — noted as a natural next step if wanted, not built here.

**Migration required**: `ALTER TABLE courses ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;` (additive) — run `npm run migrate` before starting the server.

## Exam list: wider sidebar + 2-line title clamp (decided 2026-09-26)

**Reported**: the exam/CA list's sidebar cards looked ragged — a normal exam code+title ("PST300-CA-WOFD — CA — Introduction to Neurobiotics") was wrapping across 2-3 lines, with the CA/draft badges getting squeezed in right after wherever the title happened to end, while there was visibly empty space to the left of the sidebar itself.

**Built** (`ExamBuilder.css`, shared by both the exam list in `ExamBuilder.jsx` and the course list in `Courses.jsx` — same markup/classes, both benefit):
- `.builder-body`'s sidebar column widened 260px → 340px (page `max-width` widened 1100px → 1180px to match) — on any screen wide enough for the page's centered margin to have room, this reclaims space that was just sitting unused rather than shrinking the detail pane on the right.
- `.exam-list-item-title` changed from a single-line ellipsis truncation to a proper 2-line clamp (`-webkit-line-clamp: 2`) — with the wider sidebar, most titles now fit without truncating at all; a genuinely long one still stops at exactly 2 lines with an ellipsis instead of being cut off after 1.
- The badge row (CA/draft/co-grading chips) stays on its own dedicated line underneath, as it already was — never sharing a line with wherever the (now up to 2-line) title wraps to.

**Not changed**: the mobile breakpoint (`max-width: 800px` collapses to a single column) — untouched, still works the same.

## Device + voice detection: no longer lock the screen (decided 2026-09-26)

**Requested**: neither voice detection nor device (phone) detection should ever contribute to an automatic screen lockout — both strictly for human review, no exceptions.

**Voice detection**: already true, no change needed. Checked directly — there is, and never was, any lockout mechanism tied to `voice_detected` or `voice_content_match` anywhere in `proctor.js`. Voice was "log + let a human judge" from the very first build (see "Proctoring: gaze + voice monitoring", Stage 3) and stayed that way through every later change (sensitivity tuning, content matching).

**Device (phone) detection**: this DID lock the screen — "Phone detection lockout" (2026-09-25) added a flat 10-minute lockout on the very first `device_detected` event. Removed entirely:
- `server/src/routes/proctor.js`: deleted the `DEVICE_LOCKOUT_AFTER`/`DEVICE_LOCKOUT_SECONDS` constants and the whole lockout block — no more `device_lockout` event ever gets inserted, no more `deviceLockout` object in the `/proctor/:sessionId/event` response. `device_detected` itself is untouched: still logged at `flag` severity, still shown on the examiner's alert feed, still counted by `recomputeIntegrity` — exactly as sustained/content-matched voice already was.
- `client/src/components/ProctorRuntime.jsx`: the device-detection effect still calls `reportEvent("device_detected", ...)`, just without the `.then((result) => onDeviceLockout?.(...))` follow-up (the server never sends one now anyway); `onDeviceLockout` prop removed.
- `client/src/pages/ExamRoom.jsx`: removed all device-lockout local state (`deviceLockoutUntil`/`deviceLockoutNow`/`deviceLocked`/`deviceLockoutMsLeft`/`handleDeviceLockout`), the `onDeviceLockout` prop passed to `ProctorRuntime`, and the "A phone or device was detected" lockout overlay. `penaltyActive` (which drives the "continued tracking during penalty" escalation-to-auto-submit feature) narrowed from `gazeLocked || tabLocked || deviceLocked` to just `gazeLocked || tabLocked` — there's no device lockout window left for that escalation to apply to.

**Why this is reasonable, not just compliance with the request**: object detection from a single 2D webcam frame was already documented as the least precise of the three detectors (`deviceTracker.js`'s own known-limitation note — expect both false positives, like a calculator or a dark case, and false negatives). Auto-locking a student's screen for 10 minutes on that signal alone, with no human in the loop, was a heavier consequence than the detector's precision really supported. Now it matches voice's already-established, more conservative model exactly.

**Not touched**: gaze-away and tab-switch lockouts — both still fully automatic, unchanged. Only voice and device were in scope for this request. Old `device_lockout` events already sitting in the database from before this change are left alone as historical record (their label still renders fine in both dashboards) — nothing is backfilled or hidden.

**No schema change, no migration** — this only removes server-side lockout logic and its corresponding client state/UI; no new columns, no new event types.

## Device + voice detection: excluded from penalty escalation too (decided 2026-09-26)

**Reported**: a student already serving a gaze/tab-switch penalty spoke, and the exam ended outright — voice detection contributing to a shutdown, which contradicts "voice/device should never contribute to a lockout or shutdown, at any time."

**Root cause — a real gap in the previous fix, not a new request**: the earlier change ("Device + voice detection: no longer lock the screen") only removed the *direct* device lockout. It didn't touch a separate mechanism — "continued tracking during penalty" (see that entry) ends the exam outright the moment ANY non-`info`-severity event is reported while a gaze/tab lockout is already showing, regardless of which event type it is. `voice_detected` (`warn`) and `device_detected`/`voice_content_match` (`flag`) all qualified exactly like a real tab-switch would — a back door to the same "shut down the student" consequence that the direct-lockout fix didn't close.

**Fixed**: `ProctorRuntime.jsx`'s `reportEvent` — `duringPenalty` now explicitly excludes `voice_detected`, `voice_content_match`, and `device_detected` via a `NEVER_ESCALATES` set, on top of the existing `severity !== "info"` check. Everything else that could already trigger this escalation still can: `tab_switch`, `gaze_away`, `fullscreen_exit`, `screen_share_stopped`, `devtools_suspected`, `contextmenu`/`copy`/`cut`/`paste`.

**Still logged, still shown, just this one downstream effect turned off**: device tracking's alert (`device_detected`) and voice's alerts (`voice_detected`/`voice_content_match`) keep appearing on both the student's own flags list and the invigilator's alert feed exactly as before — nothing about their visibility changed, confirmed this is wanted explicitly. Only their ability to end the exam via this escalation path is removed, matching the same "strictly human-reviewed" scope as the direct-lockout removal.

**No schema change, no migration.**

## Scratch paper: confirmed already lecturer-only and not shown to students (checked 2026-09-26)

**Concern raised**: seeing "Standard exam"/"Scratch paper" on a student's exam screen, worried a student could pick it themselves.

**Checked, not changed**: the toggle (`gaze_lockout_relaxed`) only exists on `ExamBuilder.jsx`'s "Scratch paper / gaze lockout" card — a page reachable only through examiner login, a completely separate authenticated area from the student portal/exam room, not merely a hidden card on a shared page. `ExamRoom.jsx` (the actual student exam-taking screen) has zero references to "Standard" or "Scratch paper" anywhere in it. Enforcement (`proctor.js`) reads the exam's `gaze_lockout_relaxed` column, settable only from that lecturer-only page. No code changed here — asked the user for a screenshot to identify what they actually saw, since it doesn't match anything reachable from a student session.

## Live lecture recording + whiteboard (decided 2026-09-26)

**Requested**: a lecturer-only whiteboard for sketches/maths during a live lecture (pauses the slide/screen share, resumes it on close); usable only during a live lecture; live lectures (video + audio) must be recordable, with playback for both students and lecturers afterward; a manual video-quality selector (high/low) alongside the existing automatic viewer-count stepping; and a way to keep whiteboard illustrations for students after the board itself disappears.

**Architecture — one compositor canvas, not raw track-swapping**: `classroomRtc.js`'s `createPresenter` now draws whichever source is active (camera, screen-share, or the whiteboard canvas) onto one internal `<canvas>` every frame, and `canvas.captureStream()`'s video track is the ONLY outgoing video track ever handed to viewers or to the recorder. This replaces the old scheme of swapping the raw camera/screen track itself via `replaceTrack` on every sender. Two things fall out of it:
- Switching sources is exactly as renegotiation-free as before (nothing about the outgoing track's identity ever changes), so viewers (`LectureWatch.jsx`) need zero changes.
- A single `MediaRecorder` attached to this same canvas track survives every source swap without interruption, which is what makes one continuous whole-session recording practical — recording the raw swapped tracks directly would have meant stitching together a new file segment on every swap.

**Whiteboard**: new `components/Whiteboard.jsx` — a plain black-pen `<canvas>` (mouse + touch), toggled by a "Whiteboard" button in `LectureLive.jsx` next to "Share screen." Rendered only in the presenting branch of the live lecture stage, so it's only ever reachable during an actual live broadcast — never on a `recorded` lecture, never once the lecture has ended. Opening it points the compositor at the whiteboard's canvas (`presenterRef.current.setWhiteboardSource`); closing it points the compositor back at the camera/screen background.

**Preserving the illustrations**: rather than a separate "save the board" step, the compositor design means the recording already captures every whiteboard session in full motion, synced with the lecturer's narration — strictly more useful than a flat image. On top of that, every time the whiteboard closes, a PNG of the canvas at that moment uploads as a "board snapshot" (new `lecture_board_snapshots` table, `lecture-media` bucket, `POST /examiner/lectures/:id/board-snapshot`), timestamped in seconds since the lecture started. Both `Classroom.jsx` (lecturer review) and `LectureWatch.jsx` (student) show these as a thumbnail strip under the recording.

**Recording**: `createPresenter` gained `startRecording`/`stopRecording` — a `MediaRecorder` over `new MediaStream([compositorTrack, activeAudioTrack])`, started once when the lecturer's browser first begins presenting (`LectureLive.jsx`'s `becomePresenter`, guarded so a floor-handoff-and-back doesn't start a second recording) and stopped in `endLecture` right before the `/end` call. The resulting Blob uploads via a new `POST /examiner/lectures/:id/live-recording` (only for `kind = 'live'`, `status = 'ended'`) into the SAME `video_path` column and playback path a `recorded` lecture's manual video upload already uses — so a `live` lecture that's ended and has a recording plays back identically for both students (`LectureWatch.jsx`) and the lecturer (`Classroom.jsx`) to a manually-uploaded one, no new player code needed. `lectureSession.js`'s student-facing context route and `lectureSessionRouter`'s `/join` route both stopped special-casing `kind === 'recorded'` for this — a `video_path` present is what decides playback availability, and joining an ended live lecture is now allowed (to watch the recording) instead of 403ing.

**Known limitation, accepted rather than solved**: if the lecturer switches microphones mid-lecture (`switchMic`), the recording keeps the ORIGINAL mic track — `replaceAudioTrack` only re-points what viewers hear live, not the already-started recorder's own `MediaStream`. Rare in practice; documented in `classroomRtc.js` rather than built around, given how infrequently a lecturer swaps mics mid-session.

**Quality selector**: a manual "Auto / High / Low" dropdown in `LectureLive.jsx`, wired to a new `setQualityOverride` on the presenter — when set, it disables the existing automatic viewer-count-based stepping (`applyQualityTier`'s `ADAPTIVE_VIEWER_THRESHOLD` check) outright rather than layering under it, since the presenter explicitly asked for their own pick to win, not just be a hint. Implemented as the compositor's own canvas resolution + manual frame-rate throttle (via `track.requestFrame()` on our own `requestAnimationFrame` loop) rather than `applyConstraints()` on a raw track, since the canvas track has no native constraints of its own to apply.

**Schema**: `lecture_board_snapshots` (lecture_id, image_path, captured_at_seconds) — additive, new table. No changes to `lectures` itself; `video_path`/`status` already had everything needed once the "only a `recorded` lecture accepts a video" restriction was lifted for the new `/live-recording` route specifically (kept for the original manual `/video` upload route, which still requires `kind = 'recorded'`).

## Alert feed: filter to one student (decided 2026-09-26)

**Requested**: a way to isolate one student's alerts in the Alert feed from the Monitoring wall, then get back to seeing everyone's.

**Built**: a small icon-only (funnel glyph) button on each monitoring-wall tile, next to "Watch live"/"Chat" — clicking it filters `ExaminerDashboard.jsx`'s Alert feed to that student only (matched on `matric_number`, which event rows already carry from `examiner.js`'s events query — no server/schema change needed, purely a client-side filter over the already-fetched `events` list). The button itself goes into an "active" (filled, signal-colored) state while its student is the one being shown, and a "Showing: `<name>` ✕" pill appears under the "Alert feed" heading as the second, more discoverable way to clear it — clicking either the pill or the same tile button again (toggle) returns to showing everyone. The "N in progress · N open flags · N pending appeals" summary line above the Monitoring wall deliberately stays whole-exam even while filtered, since it's describing the exam's overall state, not what's currently on screen.

**No schema change, no migration** — filtering is entirely client-side over data the feed already had.

## Alert feed: click an alert to pop up that student's card (decided 2026-09-26)

**Requested**: clicking an alert in the feed should pop up that student's own monitoring-wall card, so the coordinator can chat, filter, or watch that student without scrolling the wall to find their tile.

**Built**: every row in `ExaminerDashboard.jsx`'s Alert feed is now clickable (a subtle hover/press state, cursor: pointer) — clicking it looks the alert's `matric_number` up against the already-loaded `roster` list and pops up a compact student-card modal (reusing the same `.live-modal` frame as the existing Watch-live/Chat modals, just narrower): photo, matric, integrity/status chips, last seen, and the same three actions the wall tile itself has — Watch live, Chat, and the alert-feed filter funnel (see "Alert feed: filter to one student" above). Choosing any of the three both performs that action AND closes the card popup, so it never sits stacked behind whichever modal or filtered view it just opened.

The row's own interactive children (the audio clip player, a chat "Reply" button, the contest Accept/Reject buttons) each call `stopPropagation` on click, so using them doesn't also pop up the card underneath.

**No schema/API change** — the roster (with photos, session ids, chips) was already being polled and held in state; this only adds a lookup + a popup over data already on the page.

**Fixed same day** — the popup rendered near full-viewport-wide (photo huge, action buttons pushed off-screen below it) because `.student-card-modal`'s `max-width: 300px` was a single-class selector with the same specificity as `.live-modal`'s own `max-width: 720px`, and lost that tie by source order (the 720px rule appears later in the file). Changed the selector to the compound `.live-modal.student-card-modal` (two classes = higher specificity), which wins regardless of order, and set it to 260px — matching the Monitoring wall tile's own width/aspect-ratio (4/3) so the popup reads as literally the same card, just floated above the page.

## Course roster: bulk actions + search + hide archived by default (decided 2026-09-26)

**Reported/requested**: archiving a roster entry left it visibly sitting in the list (just tagged "archived"), which isn't what "archive" should mean — the student should disappear from the everyday view, restorable, unlike delete which is permanent. Also wanted: the Archive/Delete buttons collapsed into a three-dot kebab (matching the exam-list/course-list pattern already used elsewhere); bulk archive/delete "all students from a particular year" (e.g. 2024); and a search box for a student or year.

**Hide-by-default fix**: `Courses.jsx`'s roster list now filters to active-only (`archived_at IS NULL`) by default — a "Show archived" toggle button flips the view to archived-only (where Restore/Delete are still available), rather than mixing both into one always-visible list. The server already returned both; this was a pure client-side display-logic fix.

**Search, and why "year" needed no new field**: a single search box does a case-insensitive substring match against `full_name` and `matric_number`. No schema change and no special year-parsing was needed — this institution's matric numbers already carry the year as literal text (`DUFUHS/PST/2024/00041`), so typing "2024" naturally matches exactly that cohort via the same substring match a name search uses. (This relies on matric numbers containing the year as text; if a future institution's format doesn't, that institution's search just wouldn't match on year — worth revisiting if that comes up, but true for all of this app's current usage.)

**Kebab menu**: each roster row now has a `⋮` button (reusing `ExamBuilder.css`'s existing `.kebab-btn`/`.kebab-menu` classes, same visual language as the exam list's and course list's own kebabs) opening Archive/Restore + Delete, replacing the two always-visible buttons.

**Bulk actions**: a "Select all (N)" checkbox appears above the (currently filtered/searched) list; selecting any rows shows "Archive selected"/"Restore selected" + "Delete selected." So "archive everyone from 2024" is: search "2024" → Select all → Archive selected — the same search box handles both finding one student and finding a whole cohort to act on together.
- New `PATCH /examiner/courses/:courseId/roster/bulk` (`{ rosterIds, archived }`) — always safe, no guard, same reasoning as the single-row archive.
- New `POST /examiner/courses/:courseId/roster/bulk-delete` (`{ rosterIds }`) — applies the same per-student exam-history guard as the single-row delete, but per-row: a student with real exam activity is SKIPPED (not deleted) rather than failing the whole batch, and the response reports back exactly who was skipped and why, so "delete everyone from 2022" still deletes everyone it safely can.
- Both routes are registered in `courses.js` BEFORE the existing single-row `/roster/:rosterId` routes — Express matches by registration order, and `:rosterId`'s wildcard segment would otherwise swallow the literal `bulk`/`bulk-delete` path first.

**No schema change, no migration** — this is entirely existing columns (`archived_at`, `matric_number`) used differently, plus two new bulk-shaped routes.

## Live lecture recording + whiteboard: frame-pacing regression (fixed 2026-09-26)

**Reported**: a student watching a live lecture (after the whiteboard/recording rewrite shipped) saw the video freeze and show heavy compression noise/static ("raining"), with audio/video quality generally poor — on a connection where TURN was already confirmed configured and working (the lecturer's own side was fine).

**Root cause**: the compositor's `drawFrame` loop hand-throttled how often it called `track.requestFrame()` (`if (now - lastFrameAt < frameIntervalMs) return`), to make the quality-tier's target frame rate. That's the wrong lever — frame delivery timing driven by a hand-rolled timer inside a `requestAnimationFrame` loop jitters under completely normal main-thread conditions (a GC pause, a slow `drawImage`, a backgrounded tab), and irregular delivery timing confuses the browser's own WebRTC bandwidth estimator, which responds by slashing the encode bitrate (visible as compression noise) or, on a bad enough stall, freezing until the next frame lands. This was a genuine regression introduced by that rewrite, not a pre-existing issue, and not (primarily) the TURN relay.

**Fixed**: `classroomRtc.js`'s compositor now calls `track.requestFrame()` on every single `requestAnimationFrame` tick, unconditionally — steady, native-paced delivery, no hand-rolled gate. Quality control moved to where it belongs: `createPresenter` now sets real `RTCRtpSender.setParameters()` caps (`maxBitrate`/`maxFramerate` per tier — hd/moderate/low) on each viewer's video sender, applied on tier change (`applyQualityTier`), on a brand-new viewer joining (`addTarget`, applied both right after the sender is created and again once its connection reaches `"connected"`, since some browsers reject `setParameters` before first negotiation), and left alone for the browser's own adaptive bitrate logic to work with the way it's designed to. The compositor's canvas resolution (1280×720 / 854×480 / 640×360 per tier) still controls the upper bound on encoded detail, just without the added frame-timing gate.

**Not addressed here, and worth knowing**: a free-tier TURN relay (Metered's free plan, mentioned when this was first set up) typically caps relay bandwidth/throughput — if both sides end up relaying through TURN (common across different networks/NATs), that's a separate, real ceiling on achievable quality that no client-side fix changes. If quality is still poor after this fix specifically when both parties are on different networks, upgrading the TURN plan (or self-hosting coturn) is the next thing to check, not more client code.

## Whiteboard: smooth handwriting strokes (fixed 2026-09-26)

**Reported**: writing on the whiteboard "seems strenuous and letters are not close to human writing" — the pen felt stiff/effortful rather than fluid.

**Root cause**: `Whiteboard.jsx` drew a straight `lineTo` segment between every two consecutive pointer samples. Pointer/touch sampling is naturally sparse (tens of points per second at most), so a straight-segment line looks and feels faceted/angular — a "connect the dots" polygon, not a curve — which reads as stiff and makes normal handwriting shapes (loops, curves) come out jagged no matter how carefully someone writes.

**Fixed**: replaced the straight-segment renderer with a rolling 3-point quadratic-curve smoother — a standard freehand-drawing technique. A short buffer of the last 3 points is kept; each stroke segment is drawn as a `quadraticCurveTo` from the midpoint of points 1–2, through point 2 as the control point, to the midpoint of points 2–3. That turns the same raw pointer input into a continuous curved stroke instead of straight facets, with no change to how the lecturer draws or to canvas resolution/line width. A single tap/click (a stroke with only one sample) still leaves a dot, via a small filled circle drawn on `pointerdown` before any curve segment exists.

## Course registration: roster = eligibility, registration = access (2026-09-26)

**Requested**: courses a student is offering at their (university-scoped) institution should appear under a "Courses" card/tab, and the student should have to actively *register* a course before they can attend its lectures or write its CA/quiz/exam — mirroring real university registration — while still working with the coordinator's uploaded course roster, not replacing it.

**Model chosen**: two separate layers on the same `course_roster` row, not two tables.
- `course_roster` itself is unchanged and still uploaded exactly the same way — it now means "eligible for this course" (what the coordinator authorizes), not "has access."
- A new nullable `course_roster.registered_at` timestamp is the student's own opt-in on top of that. NULL = eligible but not registered; set = registered and has real access. Chosen over a separate `course_registrations` table because the roster row already exists 1:1 per student-per-course — a second table would just be a shadow of the same key with none of the archive/delete history it already carries.
- Every access gate that used to check only `course_roster` (archived_at IS NULL) now also requires `registered_at IS NOT NULL`: `studentPortal.js`'s `loadEnrolledCourse` (lectures/exams/grades for the logged-in portal), and — since the anonymous code+matric direct-join flows are a second, unauthenticated door into the same content — `session.js`'s exam join and `lectureSession.js`'s lecture join/list, so registering can't be skipped by joining directly instead.
- `studentAuth.js`'s portal *account* registration (matric+password signup) is untouched — any active roster row anywhere at the institution still proves "this matric number belongs to a real student here," which is a different question from "has this student registered THIS course."

**New routes**: `POST /student/courses/:courseId/register` and `.../unregister` (studentPortal.js) — student-initiated, idempotent, gated on the roster row still being active/eligible and (if the coordinator set one) not being past `courses.registration_deadline`. Unregistering (a student can drop anytime, per discussion) only clears `registered_at` — it never touches the roster row itself, so eligibility survives a drop and the student can re-register later.

**Coordinator side**: `PATCH /examiner/courses/:courseId` gained a third optional field, `registrationDeadline` (alongside the existing `caWeightPercent`/`archived`), nullable — null/omitted means open the whole time, same as before this feature existed. The roster GET (`SELECT *`) already returns `registered_at` for free; `Courses.jsx` shows a "registered"/"not registered" chip per student and an "N of M registered" summary, plus a small date-picker card (coordinator-only) to set/clear the deadline.

**Client**: `StudentPortal.jsx` gained a "Courses" tab (now the default landing tab) split into "Available to register" and "My courses," each course card showing its deadline if the coordinator set one and disabling "Register" once it's passed. The existing course-switcher dropdown (for the Lectures/Exams/Grades tabs) now only lists registered courses, since an unregistered-but-eligible course 404s on those endpoints by design.

## Registration deadline reminder emails (2026-09-26)

**Requested**: for students who haven't registered a course yet, send a reminder email at 14 days, 5 days, and 24 hours before that course's registration deadline — only once each, only once that specific window has actually arrived — using the email address from the coordinator's uploaded course roster (not a portal-login email, which may not even exist for a student who's never signed up).

**Built as a scheduled job, not a request-triggered thing** — like `jobs/purgeRetention.js` before it, this needs to notice time passing on its own (nobody's making an HTTP request that happens to cross a deadline), so it's a standalone script (`server/src/jobs/registrationReminders.js`, run via `npm run remind-registration`) meant to run on a schedule (Render Cron Jobs or equivalent — see DEPLOYMENT.md's new "Email + scheduled jobs" section).

**Idempotency**: a new `registration_reminders_sent` table logs one row per (roster entry, milestone) actually emailed, with a `UNIQUE (course_roster_id, milestone)` constraint — so running the job as often as you like (hourly is the recommended cadence) can never send the same milestone twice to the same student. The job's query is a simple threshold check: for every eligible-but-unregistered roster row with a course deadline still in the future, walk the three milestones (14d/5d/24h) and send whichever ones the remaining time has now dropped to or below and haven't been logged yet. A job that's run rarely (or started late) can catch up by sending more than one milestone in the same run — a real but harmless edge case, worth knowing about.

**Email delivery — genuinely new infrastructure**: this app never sent outbound email before. Added `server/src/lib/mailer.js`, a minimal SMTP wrapper (via `nodemailer`) built from plain `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`SMTP_FROM` env vars rather than a specific provider SDK, so any SMTP-speaking provider works. Same "soft fail if unconfigured" shape as `routes/turn.js`'s Metered integration — if the env vars aren't set, `sendMail` logs a warning and returns false rather than throwing, so the job (and anything else that might use it later) degrades gracefully instead of crashing a deployment that hasn't set this up yet. `CLIENT_URL` (falling back to the existing `CORS_ORIGIN`) is used to link the email to the student portal.

**Not done here**: no in-app/portal notification equivalent, no reminder for a course that has no registration_deadline set (open registration, the default, has nothing to count down to), and no admin UI to preview/resend a specific reminder — all straightforward additions later if wanted, not built now since none were asked for.

## Live lecture: leave button + lecturer notification (2026-09-26)

**Requested**: a student should be able to leave a live lecture, and the lecturer should be notified when a student leaves.

**Found already half-built**: `POST /lectures/attendance/:attendanceId/leave` (sets `lecture_attendance.left_at`) and its client wrapper `lectureApi.leave` already existed but had no caller anywhere — a genuine dead end from earlier work. Wired it up: `LectureWatch.jsx` (the student's live-lecture page) now has a "Leave lecture" button in its header (shown only while `lecture.kind === "live"` and the session hasn't already ended) that calls it, stops any local camera/mic/screen-share the student had going, closes the signaling socket, and navigates back to `/student`.

**The notification itself rides the existing real-time channel** rather than adding a new one: closing the signaling socket is what `ws/signaling.js`'s `ws.on("close")` handler already used to detect a student leaving (whether on purpose or by an accidental disconnect/closed tab) — it already called `removeViewer`, which updates the room's roster and, if that student happened to be presenting, hands the floor back. What it didn't do is tell the LECTURER specifically, by name, that someone left — the existing `participant-left` message only goes to whoever currently holds the floor (for tearing down a peer connection), and says nothing if that's a presenting student rather than the lecturer, and carries no name. Added a new `viewer-left` message, always sent to `room.lecturerWs` from inside `removeViewer` (skipped only for the internal reconnect-dedupe path, which isn't a real departure). `LectureLive.jsx` shows each one as a small self-clearing toast ("<name> left the lecture") in the corner, on top of the participant list it already kept live.

**Same server path either way**: an explicit "Leave lecture" click and an accidental disconnect (closed tab, dropped wifi, crashed browser) both end up closing the socket and going through the identical `removeViewer`/`viewer-left` code — the button is just a clean, on-purpose way to trigger what already happened by surprise before, plus it now also logs `left_at` on the attendance record (previously never actually set from a live client at all, since nothing called the `/leave` route until now).

## Whiteboard: extra-smooth pen + pointer capture for sensitivity (2026-09-26)

**Reported**: after the earlier quadratic-curve smoothing fix (previous entry, "Whiteboard: smooth handwriting strokes"), the pen was asked to go further — "extra-smooth," more human — and separately, a real sensitivity complaint: writing a letter or number sometimes comes out with part of it missing, as if some input got dropped.

**Two different root causes, two different fixes** (see the long comment above `Whiteboard.jsx`'s component for the full version):
1. **Missing strokes = pointer capture, not smoothing.** `onMouseMove`/`onTouchMove` only fire while the pointer stays physically over the canvas element — a fast stroke that dips slightly outside the whiteboard tile mid-letter (easy to do on a fairly small drawing area) silently stops producing events until it re-enters, which is exactly what "part of the letter goes missing" looks like. Switched from mouse/touch handlers to Pointer Events, and call `canvas.setPointerCapture(e.pointerId)` on `pointerdown` — this keeps the canvas receiving `pointermove` for that same pointer even while it's outside the element's bounds, for as long as the stroke is down. Also now reads `e.getCoalescedEvents()` on every move and draws every buffered sample it returns (falling back to the event itself where unsupported) — browsers can batch several real hardware samples between the ticks that actually reach JS (common at a mouse/trackpad's native report rate), and the plain event only exposes the last one; coalesced events recover the in-between samples a fast stroke would otherwise lose.
2. **"Extra-smooth" = an exponential smoothing filter added before the existing curve, not a stronger curve.** Each raw (now pointer-captured, coalesced) sample is blended toward a running smoothed point (`smoothed += (raw - smoothed) * 0.35`) rather than drawn as-is; the same rolling 3-point quadratic-curve renderer from before then runs on the smoothed points instead of the raw ones. Filtering the input before curving it is what reads as a heavier, more deliberate pen stroke, rather than just a mathematically rounder line through the same jittery raw points.

## Whiteboard: eraser + device-independent sizing (2026-09-26)

**Requested**: an eraser — ideally just touching a letter/number erases it, not a paint-style scrub; confirm the whiteboard works the same on a touchscreen and a non-touch computer; and make the pen finer/more controlled so letters don't end up bigger/sprawled than intended.

**Architecture change underneath all three**: `Whiteboard.jsx` used to draw straight onto the canvas with nothing else kept around — fine for a pen-only board, but erasing "a stroke" requires knowing what the strokes actually were. Every completed pen stroke is now kept as its own list of points, in normalized (0..1, fraction-of-canvas) coordinates, in `strokesRef`; the canvas is just the current rendering of that list, redrawn from scratch (`redrawAll()`) whenever the list changes.

**Eraser**: a real "Pen"/"Erase" mode toggle in a small toolbar (replacing the old lone "Clear" button). In erase mode, every pointer sample is hit-tested against every stored stroke's points; the first stroke with any point within the eraser's radius is dropped from the list entirely and the canvas redraws without it — touching any part of a letter removes that whole stroke, and dragging across several letters erases each one it touches in the same motion. This is stroke-level, not letter-level (no handwriting recognition) — a letter drawn as two strokes (crossing a "t") erases stroke by stroke, which reads as expected in practice since each pen-down/pen-up is naturally one visual mark.

**"Works whether the computer has a touchscreen or not"**: already true before this change (Pointer Events, not separate mouse/touch handlers, since the earlier sensitivity fix) and unchanged — one code path for mouse, trackpad, touchscreen, or stylus, no branching by device type.

**"Letters occupy too much space" / "not controlled" — root cause was resolution mismatch, not the smoothing**: the canvas had a fixed 1280×720 backing resolution regardless of how large it was actually displayed (typically much smaller, in a video-call tile layout). A small, controlled hand movement was getting scaled UP into a much bigger movement in canvas-pixel space — every stroke came out bigger and less precise than intended, independent of anything to do with smoothing. Fixed with a `ResizeObserver` that keeps the canvas's actual backing store matched 1:1 to its real displayed size in device pixels (`getBoundingClientRect() × devicePixelRatio`) — the same physical hand movement now always produces the same size mark, on any screen. Line width is likewise set relative to device pixels (~2 CSS pixels) instead of being a fixed number that read as thick on some screens and thin on others.

**Resizing without losing the drawing**: resizing a `<canvas>` element clears it outright (a browser fact, not something this code controls) — storing points in normalized coordinates means `redrawAll()` after a resize reproduces the exact same drawing at the new size automatically, with no separate "remember the old pixels in some other format" logic needed.

## Whiteboard: retain drawing across close/reopen (2026-09-26)

**Asked**: does closing the whiteboard (to go back to camera/screen) and reopening it later in the same lecture wipe what was drawn, or is it kept?

**Was wiped — now kept, within the same lecture.** `LectureLive.jsx` used to conditionally RENDER `<Whiteboard>` at all (`{whiteboardOn && <Whiteboard .../>}`) — closing the board set `whiteboardOn` to false, which unmounted the component entirely, destroying its strokes (kept only in its own component state/refs, nothing the parent held onto). Reopening always started from a blank board. Fixed the same way the video element right next to it already worked: keep `<Whiteboard>` permanently mounted, and toggle a plain CSS `display: none`/`block` wrapper around it instead of mounting/unmounting — so its internal stroke list simply survives being hidden and shown again. `Whiteboard.jsx` itself needed no changes; its `ResizeObserver` already redraws from stored strokes whenever its size changes (see the "eraser + device-independent sizing" entry above), which is exactly what happens going hidden (collapses to 0) and shown again (real size returns, everything redraws at full resolution automatically).

**Scope**: this is per-lecture, in the browser tab's memory — closing the browser tab or ending the lecture still loses the live editable board, same as before (the once-per-close PNG snapshot uploaded for students, from the original whiteboard feature, is unaffected and still happens on every close). Retaining it across a lecturer's own page refresh, or across separate lectures, wasn't asked for and isn't built.

## Whiteboard: unending (infinite scroll) board (2026-09-26)

**Requested**: the board should never "get full" — scrolling (up, specifically, but the request is symmetric) should keep revealing more usable space rather than hitting an edge.

**Every point is now stored in board units, not viewport-relative units.** Previously a stroke's points were normalized 0..1 against the CURRENT canvas width/height, which only makes sense for a fixed-size viewport — there's no "0..1 of height" for a surface with no bottom. Redefined the unit: 1 board unit = 1 canvas WIDTH (an arbitrary but stable reference, chosen specifically so line thickness/stroke shape stays visually consistent regardless of scroll position or viewport height), and points are stored as an absolute (unbounded, can be negative) position on that infinite vertical axis. A separate `scrollRef` (also in board units, never clamped in either direction) tracks which vertical slice is currently visible; every draw/erase/redraw operation is just "board-unit point minus current scroll, times canvas width."

**Scrolling**: wheel/trackpad on desktop (a native non-passive `wheel` listener, so it can `preventDefault()` the page itself from scrolling), plus explicit ↑/↓ buttons in the toolbar for anyone without a wheel/trackpad (a touch-only device) — same reasoning as everything else in this component needing to work regardless of input hardware. Scrolling mid-stroke is ignored (checked via the same `drawingRef` the pen/eraser use) rather than handled, to avoid a scroll landing between two samples of the same in-progress stroke and misaligning its live-rendered segment — a genuinely rare thing to attempt anyway.

**What broadcasts to viewers**: exactly the current viewport, same as before — the compositor in classroomRtc.js reads this canvas's pixels each frame regardless of what's "behind" the visible slice, so when the lecturer scrolls, students watching live see the board pan in real time, the same as a lecturer physically scrolling a real long whiteboard.

**One real scope limit, worth knowing**: the once-per-close PNG snapshot (uploaded for students to download afterward — see "Live lecture recording + whiteboard" and the entry just below this one) still only captures the CURRENT VIEWPORT at the moment the board is closed, not the whole infinite history. Nothing drawn is ever lost while the tab stays open (it's all still in `strokesRef`, reachable by scrolling back to it), but a downloadable image of, say, three screens' worth of scrolled-past board content isn't produced automatically — only whatever was on screen at the moment of closing. Capturing the *entire* scrolled history as one tall image (or one image per screenful) wasn't asked for and would need its own separate design; flagging it here rather than quietly leaving a gap unexplained.

## Whiteboard snapshots: surfaced automatically in the lecture list, not just the detail view (2026-09-26)

**Requested**: once a lecture ends, its whiteboard snapshot(s) should show up for download automatically — right next to the lecture notes for a student, and in the course's lecture list for the lecturer — rather than needing a separate click into the recording page to discover they exist.

**Already true for the recording+snapshots detail view itself** (both `LectureWatch.jsx` for students and `Classroom.jsx`'s lecture detail panel for the lecturer already showed a snapshot strip automatically once a lecture's `status` is `'ended'` — no action needed to reveal it, just opening that page). What was missing was visibility from the LIST level, one layer up, without opening that page at all:

- **Student portal** (`StudentPortal.jsx`'s Lectures tab): each lecture row already had a "Download notes" button when notes existed; it now also gets a "Whiteboard (N)" button whenever `board_snapshot_count > 0`, right next to it. Clicking it expands an inline thumbnail strip under that row (fetched on first click via a new endpoint, cached after that) — no navigation to the recording page required at all if all a student wants is the whiteboard image.
- **Course section, lecturer side** (`Classroom.jsx`'s course lecture sidebar): each row now shows a small "🖊 N" badge inline with its kind/status chips whenever snapshots exist — visible the instant the list loads, before clicking into any specific lecture. Clicking the row still opens the full detail panel (recording + the same snapshots, larger) exactly as before.

**New**: `GET /student/lectures/:id/board-snapshots` (studentPortal.js) — same gating as the existing `/notes` route (course must be one the student is registered for, lecture must be live/ended/ready), but deliberately does NOT require an attendance row the way `LectureWatch.jsx`'s `getContext` does, since the whole point is offering this from the list without the student needing to have joined the live session first. Both course-scoped lecture-list queries (`routes/lectures.js`'s examiner-facing one, `routes/studentPortal.js`'s student-facing one) gained a `board_snapshot_count` subquery column so the list itself knows whether to show anything, without a separate request per lecture just to find out.

## Course drop: requires coordinator approval (2026-09-26)

**Requested**: dropping a course should no longer take effect instantly when a student clicks "Drop" — it should send an automatic, system-generated request to the course coordinator, and only take effect once the coordinator approves it.

**New column, not a new table**: `course_roster.drop_requested_at TIMESTAMPTZ`, nullable — `NULL` means no pending request, a timestamp means the student clicked "Drop" and it's awaiting the coordinator. Same reasoning as `registered_at` itself: this is a live flag on an existing per-student-per-course roster row, not a log of past events, so it lives right next to `registered_at`/`archived_at`/`registration_deadline` rather than in a separate drop-request-history table. Approving and rejecting both simply clear it, so there's never anything left over for a second request to collide with:
- **Approve** clears `registered_at` *and* `drop_requested_at` together — this is the actual drop, with the exact same effect the old instant `unregisterCourse` used to have.
- **Reject** clears only `drop_requested_at` — the student stays fully registered, exactly as if they'd never asked.

**Student side** (`studentApi.js`, `StudentPortal.jsx`): the old instant `POST /student/courses/:courseId/unregister` is gone. Two new routes replace it — `POST /student/courses/:courseId/drop-request` (sets `drop_requested_at` if not already set; requires the student to currently be registered) and `POST /student/courses/:courseId/cancel-drop-request` (lets a student change their mind before the coordinator resolves it, clearing the flag with no coordinator involvement needed). No free-text reason is collected from the student — the request itself is the computer-generated message, exactly as asked. Until the coordinator resolves it, the student keeps full access (attending lectures, CA/quiz/exam) — nothing about their access changes at request time, only at resolution. The "My courses" card now shows a "Cancel drop request" button plus an amber status line ("Drop requested … — awaiting your coordinator's approval. You still have full access until then.") in place of the plain "Drop" button whenever a request is pending.

**Coordinator side** (`courses.js`, `Courses.jsx`, `examinerApi.js`): new `PATCH /examiner/courses/:courseId/roster/:rosterId/drop-request` with a boolean `approve` in the body — 400s if there's no pending request on that row, so a stale double-click (e.g. two coordinator tabs open) is obvious rather than silently succeeding. In the roster list, a row with a pending request now shows a "drop requested" chip next to the existing registered/not-registered chip, the roster summary line gains a "N pending drop request(s)" count, and the row's kebab menu gains "Approve drop"/"Reject drop" entries (shown only when a request is pending, above the existing Archive/Delete entries).

**Access-gate note**: since approving clears `registered_at` the same way the old instant unregister did, every access check already built for "must be registered" (`loadEnrolledCourse` in `studentPortal.js`, and the anonymous code+matric join flows in `session.js`/`lectureSession.js`) keeps working unchanged — a drop only ever takes effect through the one column those checks already gate on.

## Live lecture recording + whiteboard: recording made optional, delete + download for snapshots, compact icons (2026-09-26)

**Requested (three parts in one message, plus a follow-up on layout)**: (1) recording a live lecture used to be automatic every time — make it optional; (2) add a delete button for both the recording and individual whiteboard "rough work" snapshots; (3) add a way to download whiteboard snapshots, either all at once (zip) or one at a time; and, once built, (4) the recording and snapshots were taking up a lot of vertical space by default — collapse each to a small icon that only expands to view/play on click, while delete and download stay reachable without opening/expanding anything first.

**1. Recording made optional.** A checkbox — "Record this lecture", defaulting to checked (preserves the old always-on behavior for anyone who doesn't touch it) — now sits next to Classroom.jsx's "Start broadcasting" button. Its value is passed through `navigate()`'s `state` into `LectureLive.jsx` rather than being sent to the server or stored on the lecture row at all: this is purely a decision about whether *this one browser tab's* `MediaRecorder` runs, with no other consequence, so it doesn't belong in the database. `LectureLive.jsx` reads it once into a ref (`recordingEnabledRef`, defaulting to `true` if the state is missing — e.g. a page refresh loses `location.state` — so an accidental refresh can't silently turn recording off for someone who wanted it on) and uses it to gate both ends of the recording lifecycle: `becomePresenter()` only calls `startRecording()` when the flag is on, and `endLecture()` only calls `stopRecording()`/uploads the blob when it is — so recording-off means no `MediaRecorder` ever runs, not just "the upload gets thrown away." A small "🔴 Recording" / "Recording off" label in the toolbar makes the current session's state visible while presenting.

**2. Delete buttons.** Two new server routes, both coordinator-or-creator gated exactly like every other content-changing lecture route:
- `DELETE /examiner/lectures/:id/video` — clears `video_path` and removes the storage object. Works for both meanings of "video" this app has (a `recorded` lecture's manually-uploaded file, or a `live` lecture's own browser-recorded broadcast) since both share the same column — one route, no branching needed.
- `DELETE /examiner/lectures/:id/board-snapshot/:snapshotId` — removes one whiteboard snapshot's storage object and its `lecture_board_snapshots` row.

**3. Download buttons.** A signed Storage URL has no `Content-Disposition`, so a plain `<a href>` on `s.imageUrl` just opens the PNG in a new tab instead of triggering a save — same reason `downloadNotes`/`downloadGradesCsv` already proxy bytes through the server instead of linking a signed URL directly. Two new GET routes do the same here:
- `GET /examiner/lectures/:id/board-snapshot/:snapshotId/download` — one snapshot, `Content-Disposition: attachment`, named `<course-code>-board-<seconds>s.png`.
- `GET /examiner/lectures/:id/board-snapshots.zip` — every snapshot on the lecture, zipped in-memory with `jszip` (already a dependency — see `extractNotesText.js`'s `.pptx` handling) and sent as one `.zip`. Buffering the whole thing in memory is fine at this scale: snapshots are capped at 4MB each and a lecture realistically has a handful, nowhere near enough to worry about.

Both download routes use `loadAccessibleLecture` (read access — same as viewing the snapshot strip itself already was, open to any co-invigilator/co-lecturer who can see the lecture), while the two delete routes use `loadOwnedOrCoordinatedLecture` (management access), matching the read/write split every other pair of routes in this file already follows.

**4. Compact icons instead of a full player/thumbnail grid by default.** Both the recorded-lecture "Video" section and the live-lecture "Recording" section now show a small 🎬 icon button instead of an inline `<video>` element; clicking it toggles `videoExpanded` and only then mounts the actual `<video controls autoPlay>`. Whiteboard snapshots go from full 120px thumbnails to a row of small 🖼 icon buttons, each with its own tiny ⬇ (download) and ✕ (delete, coordinator/creator only) buttons sitting right on the icon — so both actions work without ever opening anything. Clicking the 🖼 icon itself opens a lightbox overlay (`lightboxSnapshot` state) with the full-size image plus its own Download/Delete/Close buttons, for anyone who does want to actually look at the drawing. `videoExpanded` and `lightboxSnapshot` both reset automatically whenever the selected lecture changes, so switching lectures in the sidebar never leaves a stale expanded player or an open lightbox from the previous one.

## Phase 1 — Department/Faculty/Academic-Session foundation (2026-09-26)

**Design**: see `PLATFORM_BLUEPRINT.md` at the project root for the full role hierarchy, admission pipeline, results/CGPA/graduation design this is the first phase of. This entry covers only what actually got built in Phase 1.

**Schema** (all additive, safe on a populated database — see the guard comments in `schema.sql` itself): `examiners.is_institution_coordinator` / `is_vc` / `is_registrar` / `is_accounts`; `institutions.term_system` (semester/trimester/quarter) + `max_credit_load_per_term` / `max_credit_load_per_session`; new `faculties` table (`dean_examiner_id`, single-current-holder like `courses.coordinator_id`); new `departments` table (`faculty_id`, `head_examiner_id`); `examiners.department_id` (a person's home department, distinct from *who currently holds* HOD/Dean); new `academic_sessions` table (`is_current` + `current_term`, with a partial unique index enforcing exactly one current session per institution); `courses.department_id` / `academic_session_id` / `level` / `term`; course-code uniqueness widened from `(institution_id, code)` to `(institution_id, code, academic_session_id)`; `course_roster.level` (registration-time level, kept deliberately separate from `courses.level` per the "still ask at registration" decision).

**Institution Coordinator** is a boolean flag (`requireInstitutionCoordinator` in `lib/auth.js`), assigned by a platform admin via new `/platform-admin/institution-coordinators` routes (same promote-by-email pattern as platform admin itself, but scoped to one `institutionId`). Carries full write access within that institution.

**New `institutionAdminRouter`** (`routes/institutionAdmin.js`), mounted under `/institution-admin` (requires the coordinator flag): CRUD for Faculties and Departments, create + set-current for Academic Sessions, and a settings PATCH for term system / credit-load caps. A separate `/examiner/academic-structure` GET on the same router is `requireExaminer`-only (no coordinator flag needed) — read-only lookup so any course coordinator can populate department/session dropdowns.

**Course creation** (`routes/courses.js`) now accepts optional `departmentId` / `academicSessionId` / `level` / `term`; all four stay optional so an institution that hasn't set up Departments/Sessions yet keeps creating courses exactly as before.

**Client**: `Courses.jsx`'s "+ New course" form gained Department/Session dropdowns + Level/Term fields, defaulting Session/Term to the institution's current one via `getAcademicStructure()`. This is Phase 1's whole client footprint — the full Session→Term→Courses drill-down UI (student and lecturer side) is follow-up work, not yet built.

**Deliberately not in this phase** (later phases per `PLATFORM_BLUEPRINT.md` §9): course-registration credit-load enforcement (caps are stored but nothing checks them yet), Course Coordinator transfer, HOD/Dean features, Admission pipeline, results chain, CGPA, transcripts, audit log.

## Phase 2 — Course Coordinator transfer (2026-09-26)

**Design**: see `PLATFORM_BLUEPRINT.md` Phase 2. "The new coordinator can be anyone in the institution" (not just someone already on the course), and the open question "what happens to the outgoing coordinator's access" was answered here with a checkbox rather than a fixed rule.

**Route**: `PATCH /examiner/courses/:courseId/transfer-coordinator` (`routes/courses.js`), coordinator-only (`loadCoordinatedCourse`). Body: `{ newCoordinatorEmail, removeOutgoing }`. Looks the new coordinator up by email within the same institution (they don't need an existing `course_invigilators` row — `coordinator_id` alone grants full access, same as it always has). Runs as one transaction: sets `courses.coordinator_id`, clears any stale `course_invigilators` row the new coordinator already had (avoids a contradictory leftover role), and then either removes the outgoing coordinator's course access entirely (`removeOutgoing: true`) or drops them to `co_lecturer` (the default) so they keep full teaching access to what they built, just without the single-coordinator title.

**Client**: `Courses.jsx` course header gained a "Transfer coordinator" toggle (coordinator-only) with an email field and the remove-access checkbox, explained inline. On success it refreshes the course list, since the transferring examiner's own role on that course just changed (or the course may have dropped out of their list entirely).

## Phase 3 — HOD (2026-09-26)

**Design**: see `PLATFORM_BLUEPRINT.md` Phase 3. Built: self-serve HOD promotion/handoff, the read-only cross-department overview, and the Coordinator → HOD leg of the results-approval chain. **Not built yet**: the Dean/Registrar/VC continuation of the results chain (Phase 4 — Dean doesn't exist as a role yet) and the admission-approval desk (waits on the Admission pipeline itself, Phase 5).

**Schema**: `courses.result_status` (`draft` / `submitted_to_hod` / `hod_approved` / `hod_returned`) + `result_submitted_at` / `result_decided_at` / `result_decided_by` / `result_return_note`. Reuses `departments.head_examiner_id` from Phase 1 for who the current HOD is — no new column needed for that.

**HOD promotion** (`routes/hod.js`, `POST /examiner/hod/departments/:id/promote`): if a department has no HOD yet, any course coordinator whose course is scoped to that department can appoint the first one; once a department has an HOD, only that HOD can hand off. Either way, the candidate must already have that department set as their home department (`examiners.department_id` — set via the new `PATCH /institution-admin/examiners/:id/department`, Institution Coordinator only), so a "colleague" handoff can't appoint someone with no stated affiliation to the department at all.

**Results chain, Coordinator → HOD leg**: `PATCH /examiner/courses/:courseId/results/submit` (coordinator-only, requires the course to have a `department_id`) moves a course to `submitted_to_hod`. `GET /examiner/hod/departments/:id/results-queue` lists what's waiting. `PATCH /examiner/hod/courses/:courseId/results/decision` (`{ approve, note }`) either approves (`hod_approved` — the chain stops here until Phase 4 adds the Dean leg) or returns it (`hod_returned`, with the note, and clears `result_submitted_at` so the coordinator's submit button is live again) — matching "rejection/return goes back one stage only," never skipping ahead.

**HOD read-only overview** (`GET /examiner/hod/departments/:id/overview`): courses, lecturers (anyone whose home department matches, or who coordinates/co-teaches a course scoped to it), and students (distinct roster entries across the department's courses, filterable by name/matric number) — all HOD-of-this-department-gated.

**Client**: new `pages/Hod.jsx` (`/examiner/hod`, added to `ExaminerNav`) — promote form, department picker, results queue with approve/return buttons, and the three read-only lists. `Courses.jsx` gained a results-status card + "Submit for HOD approval" button in the course header, coordinator-only, shown only when the course has a department set.

## Phase 4 — Dean + Institution Coordinator screen + Registrar/VC (2026-09-26)

**Design**: see `PLATFORM_BLUEPRINT.md` Phase 4. Built: the full Coordinator → HOD → Dean → Registrar/VC results chain, Dean's cross-department oversight, role-flag assignment (VC/Registrar/Accounts), and — closing the gap flagged at the end of Phase 1 — an actual Institution Coordinator admin screen. **Deliberately not built**: CGPA computation and transcript PDF generation, both of which depend on the grading-scale/CGPA-formula decision `PLATFORM_BLUEPRINT.md` §8 still lists as open. `final_approved` is as far as a course's results go in this pass — it marks results as signed-off and (once that formula is picked) eligible for the transcript view, but nothing reads that status yet.

**Results chain, completed**: `courses.result_status`'s CHECK constraint widened (schema.sql) to add `pending_dean` / `dean_returned` / `pending_registrar` / `registrar_returned` / `final_approved` alongside Phase 3's values. The pattern is symmetric at every stage: each role's queue is "fresh handoff from below" UNION "bounced back from above"; approving always forwards to the next stage (same target whether it was fresh or a resubmission); returning always goes back exactly one stage, never skipping. Concretely: HOD's queue = `submitted_to_hod` ∪ `dean_returned`; Dean's queue = `pending_dean` ∪ `registrar_returned`; Registrar/VC's queue = `pending_registrar` only (nothing above them to bounce back from).

**Dean** (`routes/dean.js`) is NOT self-serve, unlike HOD — assigned by the Institution Coordinator via the existing `PATCH /institution-admin/faculties/:id { deanExaminerId }` route from Phase 1 (no new assignment route needed). Gets a read-only overview across every Department in their Faculty (courses/lecturers/students, filterable by name — same shape as HOD's overview, one tier up) plus their results-decision routes.

**Registrar/VC** (`routes/signatory.js`, mounted at `/registrar`, gated by new `requireSignatory` middleware = `isVc OR isRegistrar`): institution-wide, not faculty/department-scoped. One results queue, one decision route.

**Role plumbing**: `isVc`/`isRegistrar`/`isAccounts` added to the JWT payload (`lib/auth.js`) and login/register responses (`routes/auth.js`), same pattern as `isInstitutionCoordinator`. New `PATCH /institution-admin/examiners/:id/roles` lets the Institution Coordinator toggle any subset of the three flags.

**Institution Coordinator screen** (`pages/InstitutionAdmin.jsx`, `/examiner/institution-admin`): Faculties (create + assign Dean), Departments (create + shows HOD), Academic Sessions (create + set-current), institution settings (term system, credit-load caps), examiner home-department assignment, and VC/Registrar/Accounts role toggles — all against the Phase 1 API that had no UI until now.

**Client**: new `pages/Dean.jsx` and `pages/Registrar.jsx` (same list/queue pattern as `Hod.jsx`), both added to `ExaminerNav`. `Courses.jsx`'s results-status card now covers every status in the extended chain, and the "Submit for HOD approval" button only shows in the two states where submitting/resubmitting actually makes sense (`draft`, `hod_returned`).

## Phase 5 — Admission pipeline (2026-09-26)

Full chain per PLATFORM_BLUEPRINT.md §3: Registrar batch-uploads candidates for one Department + Academic Session → Registrar approves the batch (offer-letter PDF emailed to each candidate with a no-login accept link) → candidate accepts (uploads a signed scan) → Accounts confirms payment → Registrar forwards accepted+paid candidates to that department's HOD desk (cumulative — batches keep adding to it) → HOD approves (assigns the matric number, creates the `students` row — the only step that actually turns a candidate into a student). HOD has no reject power anywhere in this chain, only the Registrar can reject a batch or withdraw a candidate, per the brief.

**Schema** (`schema.sql`): `institutions.matric_prefix/matric_delimiter/matric_year_digits/matric_seq_digits` (learned, not hardcoded); `admission_batches` (one per Department + Session upload, status uploaded/approved/rejected); `admission_candidates` (one row per candidate, status uploaded → offer_sent → accepted → forwarded_to_hod → admitted, or withdrawn; carries the accept token, acceptance-scan storage key, payment fields, and — once admitted — the assigned matric number and `student_id`); `matric_number_counters` (per institution+department+admission-year running sequence) and `matric_number_freed_pool` (withdrawn numbers, reused lowest-first — see below).

**Matric-number pattern** (`lib/matric.js`): learned once from one sample string plus a department's `short_code` (e.g. `"DUFUHS/MED/21/001"` + `"MED"`) — `learnMatricPattern` finds the department code in the sample, takes the part before it as the institution prefix, and the two remaining numeric parts as year-digits/seq-digits, in whatever order they appear. New `POST /institution-admin/matric-pattern/learn` (Institution Coordinator) saves it; HOD-approval refuses with a clear error until it's set. `nextMatricSeq` hands out numbers transactionally: freed-pool lowest-first (`FOR UPDATE SKIP LOCKED`, so two concurrent admissions can't double-assign), else the running per-(institution, department, year) counter.

**Reuse pool**: per the brief, "only before any course records exist" — `PATCH /registrar/admission/candidates/:id/withdraw` only frees the matric number back into `matric_number_freed_pool` (and deletes the `students` row) when no `course_roster` row exists for that matric number yet; otherwise the withdrawal is recorded but the number stays retired, since it's already attached to real academic records.

**Offer letter** (`lib/offerLetter.js`, new `pdf-lib` dependency): plain, text-only PDF — explicitly NOT "duly signed and stamped" in the literal sense, since there's no institution-letterhead/logo-upload or signature-image feature anywhere in this platform yet. Flagged honestly in the code comment rather than faked; a real letterhead/signature feature would be new scope, not built here.

**Email** (`lib/mailer.js`): `sendMail` gained an `attachments` param (passed straight through to nodemailer), used for the offer-letter PDF. Same soft-fail behavior as before — a missing SMTP config or a per-recipient send failure doesn't block the batch-approve/HOD-approve action itself, just skips that one email (surfaced back to the caller as an `emailsSkipped` count).

**Storage** (`lib/storage.js`): new `admission-documents` private bucket (same `makeBucket` factory as proctor-media/lecture-media) for candidates' signed acceptance-letter scans. Needs the same one-time manual bucket creation in the Supabase dashboard as the other two — see DEPLOYMENT.md.

**Auth**: new `requireRegistrar` (Registrar-only, no VC fallback — unlike `requireSignatory`, since the admission pipeline's Registrar-specific steps aren't a VC stand-in situation) and `requireAccounts` middlewares in `lib/auth.js`.

**Routes** (`routes/admission.js`, mounted early in `index.js` — before any path-less `requireExaminer` router, because it also contains the genuinely public accept-offer sub-route): `/registrar/admission/batches` (upload/list/get/approve/reject), `/registrar/admission/candidates` (list ready-to-forward, forward, withdraw), `/accounts/admission/candidates` (list awaiting payment, confirm payment), and public `/admission/offer/:token` (view + accept). The HOD's own two endpoints (`GET .../admission-queue`, `PATCH .../admission-queue/:id/approve`) live in `routes/hod.js` instead, next to its other department-scoped desk routes.

**Client**: `pages/Registrar.jsx` extended with batch-upload form, batch list (approve/reject), and a ready-to-forward/withdraw list. New `pages/Accounts.jsx` (payment confirmation desk) and public `pages/AcceptOffer.jsx` (`/admission/accept/:token`, no login, no `ExaminerNav`). `pages/Hod.jsx` extended with an admission-approval queue. `pages/InstitutionAdmin.jsx` extended with the matric-pattern learn form. `ExaminerNav` gained an "Accounts" link.

**Not built / explicitly deferred**: a candidate-facing login/portal before admission (the accept-offer page is token-only, one-shot); bulk batch-level candidate editing/removal before approval (fix the file and re-upload instead); recurring/session tuition fees beyond the one-time admission fee Accounts already gates here (still open per PLATFORM_BLUEPRINT.md §8); notifying the Dean/Institution Coordinator of admission-pipeline activity (only the candidate gets emailed, at offer and at HOD-admission). The letterhead/signature gap noted above is now closed — see Phase 5b immediately below.

## Phase 5b — Institution branding: letterhead + signatures (2026-09-26)

Closes the gap Phase 5 shipped with and flagged honestly: the offer letter had no letterhead or real signature image, just typed text standing in for both. Institution Coordinator can now upload one image each for the institution letterhead, VC signature, Registrar signature, and Accounts officer signature — institution-wide slots (matches the existing "one Accounts office" pattern), not tied to whichever individual currently holds a role.

**Schema**: `institutions.letterhead_key/vc_signature_key/registrar_signature_key/accounts_signature_key` — storage keys, same "key in DB, signed URL minted on read" convention as every other media column here (proctor snapshots, lecture video, admission acceptance scans).

**Storage** (`lib/storage.js`): new `institution-assets` private bucket (same `makeBucket` factory). Needs the same one-time manual bucket creation in Supabase as the other three — DEPLOYMENT.md updated with the exact steps (it had also been missing the `admission-documents` bucket from Phase 5 — added both now).

**Routes** (`routes/institutionAdmin.js`): `GET /institution-admin/assets` (signed preview URLs for all four slots), `POST /institution-admin/assets/:slot` (upload, PNG/JPEG only — `pdf-lib` can only embed those two raster formats, so anything else is rejected at upload time rather than failing later at PDF-generation time), `DELETE /institution-admin/assets/:slot`. `slot` is validated against a small whitelist map before ever touching a column name in SQL.

**PDF generation** (`lib/offerLetter.js`): now accepts optional `letterheadBuffer`/`signatureBuffer`. When present, the letterhead image is drawn across the top of the page (replacing the typed institution-name header) and the signature image sits above the typed Registrar name (replacing blank space). When either is missing — a fresh institution that hasn't uploaded branding yet — it falls back to exactly the old plain-text behavior, so admissions aren't blocked on branding being set up first. `routes/admission.js`'s batch-approve route fetches the institution's `letterhead_key`/`registrar_signature_key` once per batch (not once per candidate) and downloads the bytes via `institutionAssets.downloadObject`, tolerating a missing/failed fetch by falling back to no-image rather than failing the whole batch approval.

**Client**: `pages/InstitutionAdmin.jsx` gained a "branding" card — four upload slots with live preview thumbnails (signed URLs) and a remove button each.

**Still open**: only the offer letter is stamped so far — a transcript (Phase 6+) will want the same treatment once it exists, reusing these same four stored images rather than re-designing this.

## Nav partitioning (2026-09-26)

`ExaminerNav.jsx` used to render every tab (HOD, Dean, Registrar/VC, Accounts, Institution admin) to every examiner regardless of role — a co-lecturer with no special role saw every tab, and clicking most of them just landed on a plain "access required" message, since the actual gating was always server-side, not in the nav. Fixed for the three tabs that have a static role flag on the stored examiner record (`isVc`/`isRegistrar`/`isAccounts`/`isInstitutionCoordinator`, set at login — see `lib/auth.js`): Registrar/VC, Accounts, and Institution admin now only render for examiners who actually hold that flag.

HOD stays always-visible: it's genuinely self-serve (any course coordinator in a department can promote its first HOD, so there's no "already qualified" flag to check in advance, and no examiner is definitively ruled out from ever using it), and the page already treats "you don't head anything yet" as a plain empty state rather than an error.

**Correction, same day**: Dean was initially left always-visible with the same "no static flag" reasoning, but that reasoning doesn't actually hold for Dean — unlike HOD, there is no self-serve path at all (only the Institution Coordinator assigns it), so a plain lecturer has zero use for the tab and it was showing for everyone with no upside. Fixed by having `ExaminerNav` fetch `GET /examiner/dean/my-faculties` once on mount and only rendering the Dean tab when that comes back non-empty — the one nav item that needs a network round-trip to decide, since neither a token flag nor "everyone might plausibly qualify" applies to it the way they do for the other tabs.

## Platform admin login redirect (2026-09-26)

Bug, not a design decision: every login sent the person to `/examiner` (the institution-scoped monitoring dashboard, with the full `ExaminerNav` tab strip) regardless of role — so the seeded platform-admin account landed on DUFUHS's dashboard, with DUFUHS's institution name in the header, even though `pages/PlatformAdmin.jsx` had already been built correctly independent (its own header, no `ExaminerNav`, no institution branding — see that file's own top-of-file comment). The platform admin's `examiners` row is tied to one institution purely because `examiners.institution_id` is `NOT NULL` (an FK-satisfying technicality, per `seed.js`'s comment on the seeded account) — that's a storage detail, not a statement about who the person is: a platform admin is the business owner of the whole platform, overseeing every institution, and should never be presented with any single institution's page at all.

Fixed in two places: `pages/ExaminerLogin.jsx` now checks `examiner.isPlatformAdmin` right after login and routes to `/platform-admin` instead of `/examiner`; `pages/ExaminerDashboard.jsx` (the `/examiner` page itself) now also bounces a platform admin straight to `/platform-admin` on mount, so a stale bookmark or a typed `/examiner` URL can't land them on an institution dashboard either, not just the login path.

## Institution Coordinator assignment UI (2026-09-26)

Gap found once the platform-admin login redirect above was fixed and the console was actually visible: `routes/platformAdmin.js`'s `/platform-admin/institution-coordinators` GET/POST/DELETE routes have existed since Phase 1, but no client ever called them — `pages/PlatformAdmin.jsx` had a "Platform admins" card and nothing for Institution Coordinators, so there was genuinely no way to assign one from the UI (only by calling the API directly).

Fixed by adding a matching "Institution coordinators" card to `pages/PlatformAdmin.jsx`, same promote-by-email/create-if-missing shape as the existing "Platform admins" card, plus an institution picker (reuses the `institutions` list already loaded on that page) since a coordinator is scoped to exactly one institution rather than being institution-less like a platform admin. New `examinerApi.js` methods: `listInstitutionCoordinators`, `assignInstitutionCoordinator`, `revokeInstitutionCoordinator`.

This route (and its DELETE counterpart) already fully covers "the Platform Admin can change the Institution Coordinator in the event of death or another factor" — the Platform Admin can assign a replacement and/or revoke the old one at any time, no self-serve handoff needed on that side, and deliberately has no "last remaining" guard (see routes/platformAdmin.js's own comment) since it's the designated override path.

## Institution Coordinator self-serve transfer (2026-09-26)

The role itself was already re-assignable via Platform Admin (above), but there was no way for an *existing* Institution Coordinator to hand off to a colleague themselves, the way HOD and course-coordinator transfer already work — every change had to go through the Platform Admin. Fixed: `PATCH /institution-admin/examiners/:id/roles` (`routes/institutionAdmin.js`) now accepts `isInstitutionCoordinator` as a fourth toggle alongside `isVc`/`isRegistrar`/`isAccounts` — since it's a plain boolean flag on `examiners`, not a single-holder column like `courses.coordinator_id`, more than one coordinator can hold it at once, and an existing coordinator can grant it to a colleague and later remove their own to complete a transfer, all from Institution admin → "Assign VC / Registrar / Accounts / Institution Coordinator."

**Guard added**: unsetting `isInstitutionCoordinator` on someone is refused if they're the last one for that institution (same `COUNT(*) <= 1` pattern as Platform Admin's own last-remaining-admin guard) — self-serve shouldn't be able to lock an institution out of its own admin entirely. The Platform Admin's revoke route deliberately keeps no such guard, since it's the designated recovery path if this one is ever needed (e.g. the sole coordinator becomes unreachable without handing off first).

**Fixed in passing**: the role-assignment form (`pages/InstitutionAdmin.jsx`) previously always started every checkbox unchecked regardless of the selected examiner's actual flags — meaning saving without touching every box would silently strip roles that examiner already had. Now pre-fills from the selected examiner's current `isVc`/`isRegistrar`/`isAccounts`/`isInstitutionCoordinator` values (already returned by `GET /institution-admin/examiners`) when picked from the dropdown, so only boxes the admin actually changes are affected.

## Institution Coordinator override for HOD (2026-09-26)

Same ask, one level down: the Institution Coordinator should be able to set/change a department's HOD directly, the same way they already do for Dean/VC/Registrar/Accounts — not instead of HOD's self-serve handoff, but as the override for the cases self-serve can't cover (setting the very first HOD without waiting on a qualifying course coordinator, or stepping in if a handoff is stuck because the current HOD is unreachable).

Turned out the server side already supported this — `PATCH /institution-admin/departments/:id` (`routes/institutionAdmin.js`) has accepted a `headExaminerId` field since Phase 1, same `hasOwnProperty`-gated `CASE` pattern as `updateFaculty`'s `deanExaminerId`, so it could already set, change, or (passing `null`) clear a department's HOD. It just had no client UI — the Departments card only ever rendered the current HOD as read-only text, unlike the Faculties card's "Assign dean…" dropdown right next to each row.

Fixed by adding the same dropdown pattern to the Departments card in `pages/InstitutionAdmin.jsx`: a "Assign/Change HOD…" select per department, plus a "Remove HOD" button that appears once one is set (passes `headExaminerId: null`). New `assignHod` handler calls the existing `examinerApi.updateDepartment`. No server changes needed — this was a client-only gap, same as the earlier Institution Coordinator assignment gap.

## Feedback banners: visible + sticky (2026-09-26)

User reported clicking "Learn pattern" on Institution admin's matric-number card and getting "no response" — nothing visibly changed. Root cause was two compounding bugs in the shared success/error banner pattern (`{error && <p className="dash-error">...}` / `{notice && <p className="dash-notice">...}`, used at the very top of `<main>` on `InstitutionAdmin.jsx`, `Registrar.jsx`, `Hod.jsx`, `Dean.jsx`, `Accounts.jsx`, `AcceptOffer.jsx`):

1. `.dash-notice` had no CSS rule anywhere in the codebase — a success message rendered as plain unstyled black text, indistinguishable from body copy.
2. `.dash-error` (`ExaminerDashboard.css`) carried only a margin, no color — same problem for errors.
3. Both banners render above every card in a `<main>` that can run several screens long (Institution admin has Faculties/Departments/Sessions/Matric-pattern/Assign-department/Assign-roles/Branding, stacked). A message rendered off-screen from wherever the person was scrolled to looks exactly like nothing happened, whether the request succeeded or failed.

Fixed centrally in `ExaminerDashboard.css` (imported by every one of those pages already, so this fixes all six in one change): `.dash-error` and `.dash-notice` now have real colors (reusing the existing `--flag`/`--flag-soft` red and `--verify`/`--verify-soft` green tokens already used elsewhere for the same meaning) and are `position: sticky; top: 0`, so whichever one is showing stays pinned to the top of the viewport regardless of scroll position, with a subtle shadow to lift it off the page content.

Left alone: the older pages that pair `dash-error` with a second class (`error-box dash-error` for errors, `notice-box dash-error` for notices — `Grading.jsx`, `ExamBuilder.jsx`, `ExaminerDashboard.jsx`, `Classroom.jsx`, `Courses.jsx`, `PlatformAdmin.jsx`, `StudentPortal.jsx`, `LectureLive.jsx`). Their `.notice-box` rule (`ExamBuilder.css`, green) is loaded after `ExaminerDashboard.css` in every one of those files' import order, so it still wins the color for the notice div despite now also matching `.dash-error`'s (red) rule — same CSS-cascade reasoning that made the previous colorless `.dash-error` harmless there. They pick up the new sticky/shadow/padding treatment for free without any color regression.

Not fixed here, left as future cleanup: the underlying inconsistency (some pages use one shared class for both error and notice, some use two separate ones; `.error-box` itself is only styled in `Onboarding.css`, which the dashboard pages don't import, so plain `error-box` without `dash-error` alongside it is still colorless on those pages) — out of scope for this fix, which only had to make the actual reported symptom (silent-looking success/failure) go away everywhere it occurs.

## Institution settings not loading on refresh (2026-09-26)

User reported that the term-system/credit-load-cap settings on Institution admin "save" (the button gives no error) but disappear on refresh, unlike every other section on that page. Root cause: `PATCH /institution-admin/settings` (`routes/institutionAdmin.js`) always worked and genuinely persisted the values — there was simply no matching `GET /institution-admin/settings` route, and no client-side fetch for one, so `pages/InstitutionAdmin.jsx`'s `settings` state never had anything to load from and just kept its hardcoded blank initial value (`{ termSystem: "semester", maxCreditLoadPerTerm: "", maxCreditLoadPerSession: "" }`) on every mount. The data was never actually lost.

Fixed by adding the missing `GET /institution-admin/settings` (mirrors the PATCH's shape, defaults `termSystem` to `"semester"` if unset) and a matching `examinerApi.getInstitutionSettings()`, called alongside every other section's fetch in `loadAll()`.

## HOD self-serve promote: department picker instead of a raw ID field (2026-09-26)

User hit `invalid input syntax for type uuid: "PST"` trying to promote themselves to HOD. Root cause: the "Promote to HOD" form (`pages/Hod.jsx`) asked for a **"Department ID"** as a plain free-text input — but nowhere in the UI is a department's actual database ID ever shown, only its short code and name. The user reasonably typed "PST" (the only identifier she could see), which reached `POST /examiner/hod/departments/:id/promote` and failed the moment the server tried to look it up as a uuid.

Fixed by replacing that text input with a `<select>` populated from `GET /examiner/academic-structure` (already an any-examiner-readable route, used the same way on Courses/InstitutionAdmin) — same shape as every other department picker in the app: labelled `shortCode — name`, valued by the real `id`. The server's qualifying-coordinator check (`isDepartmentCoordinator`) still runs exactly as before on submit, so picking a department you don't coordinate in still correctly fails with its existing 403 message — this only fixes how the department is selected, not who's allowed to promote.

Not hardened here (pre-existing, broader pattern across the codebase, out of scope for this fix): route `:id` params generally aren't validated as UUID-shaped before hitting Postgres, so a hand-crafted bad request to this or similar routes still surfaces as a raw DB error rather than a clean 400 — caught in the browser now via the "Internal error" `detail` fix above, but not prevented at the door.

## Phase 6 — grading scale, degree classification, CGPA (2026-09-27)

Phase 5 (admission through matric-number issuance) confirmed functionally complete, so this starts Phase 6 (results → CGPA → transcript, per PLATFORM_BLUEPRINT.md §6). The three previously-open design questions were resolved directly with the user rather than guessed at:

- **Grading scale (score → letter grade → grade point) is institution-configurable**, not a fixed platform scale — the user's institution's own bands, since "it varies from institution to another." New table `institution_grade_bands` (`institution_id, letter_grade, min_score, max_score, grade_point`).
- **CGPA formula is fixed platform-wide** as the standard credit-weighted average: `CGPA = sum(grade_point × credit_units) / sum(credit_units)`, confirmed as the recommended/standard approach.
- **Degree classification thresholds (CGPA → label, e.g. "First Class") are also institution-configurable.** New table `institution_degree_classifications` (`institution_id, label, min_cgpa, max_cgpa` — `max_cgpa` nullable, meaning "and above" for the top band).

Two schema gaps surfaced while building this and were filled:
- `courses` had no `credit_units` column at all — CGPA can't be credit-weighted without it. Added `credit_units integer` with a `CHECK (credit_units > 0)`, plus a course-coordinator-editable field on the Courses page (mirrors the existing `ca_weight_percent` pattern) and a matching `PATCH /examiner/courses/:courseId` extension.
- `students` had no running CGPA storage. Added `cgpa numeric`, `total_credit_units integer`, and `status` (`active|suspended|withdrawn|on_probation|graduated`, via CHECK) so CGPA doesn't need recomputing from scratch on every read.

Both new config tables are edited as a whole set — same "delete everything for this institution, reinsert what was submitted" one-shot pattern already used for the matric-number pattern — via `GET`/`PUT /institution-admin/grading/bands` and `GET`/`PUT /institution-admin/grading/classifications`, and a new "Grading scale" / "Degree classification" pair of cards on Institution Admin (list rows, add/remove, single save button), consistent with that page's existing builder-card conventions.

New `server/src/lib/grading.js` holds the actual computation: `getGradeBands`/`getClassifications` (read institution config), `scoreToGrade` (combined score → letter/point via the bands), `cgpaToClassification` (CGPA → label via the thresholds), and `recomputeCgpaForRoster(course, client)` — recomputes CGPA for every student on a course's roster from every course currently in a "counts toward CGPA" state.

**"Counts toward CGPA" = HOD-approved-or-later, not currently returned**: `pending_dean`, `pending_registrar`, `final_approved`. Deliberately excludes `draft`, `submitted_to_hod`, `hod_returned`, `dean_returned`, `registrar_returned` — a course sent back for correction shouldn't count until it's re-approved.

`recomputeCgpaForRoster` is called after **every** results-decision transition — HOD's, Dean's, *and* Registrar/VC's (`routes/hod.js`, `routes/dean.js`, `routes/signatory.js`) — not only on HOD approval. Reasoning: a later-stage return (Dean or Registrar sending results back after HOD already approved them) must also stop that course from counting, so recompute has to run on every transition in the pipeline, not just the one that first makes it eligible.

Exported `courseGradesSummary` from `routes/grading.js` (was previously private to that file) so `lib/grading.js` can reuse the same CA/main combined-score calculation rather than duplicating it.

Not started yet (deliberately out of scope for this piece): carry-over/re-sit handling for a failed course (`course_roster` still has a hard `UNIQUE (course_id, matric_number)`, which blocks re-registering), graduation eligibility/ratification, and the transcript feature itself (free ongoing view + official paid PDF via Accounts → Registrar/VC sign-off, already discussed with the user conversationally but not built).

## Exams and Records office (2026-09-27)

User asked whether an "Exams and Records" function was still needed given how much of the results/CGPA pipeline is now automated (Phase 6 above). Walked through what's automated (score compilation, grading, CGPA) vs. what still needs a human regardless of automation: appeals/exceptions, Senate-style ratification, carry-over tracking, external verification, and records custody. User confirmed all of these should apply, so this adds a real "Exams and Records" concept to the platform. Three design questions were resolved directly with the user:

- **Pipeline position**: a new ratification gate between Dean and Registrar/VC, not a side role outside the chain and not merged into Registrar's existing duties. Chain is now Coordinator → HOD → Dean → **Exams & Records** → Registrar/VC, with "return goes back exactly one stage" extended through the new stage: Dean approves into `pending_exams_records`; Exams & Records approves into `pending_registrar`, or returns into `exams_records_returned`, which lands back at Dean (one stage down from Exams & Records); a Registrar/VC return (`registrar_returned`) now lands back at Exams & Records, not the Dean, since Exams & Records sits directly beneath Registrar/VC in the chain.
- **Role shape**: its own unit/office (head + members), not a plain boolean role flag like VC/Registrar/Accounts — some institutions run this as a whole office, not one or two named officers. New `exams_records_offices` table (one per institution, auto-created on first head/member assignment) plus `examiners.exams_records_office_id` for membership, same "home department" shape as `examiners.department_id`. The head is a distinguishing title only, not a stronger permission — any member can act on the ratification queue and the appeals log, mirroring how any coordinator-turned-HOD can act for their department.
- **Appeals scope**: flag-only, no override. Raising or resolving an appeal (`result_appeals` table) never itself changes a course's `result_status` or a student's score — it's purely a log of "this was disputed, here's how it was resolved." An actual correction still has to go back through the HOD who originally submitted the result, via the normal chain, same as any other correction.

CGPA countability (`lib/grading.js`'s `CGPA_COUNTABLE_STATUSES`) now also includes `pending_exams_records` — a course sitting at that stage is HOD- and Dean-approved, so it still counts; `exams_records_returned` and `registrar_returned` still don't.

New route file `routes/examsRecords.js` (mounted in `index.js` alongside dean/signatory) holds the office's results-queue/decision routes plus the three appeals routes (list, raise, resolve) — all gated by office membership, not a JWT role flag, since membership isn't baked into the token (same reasoning as Dean, whose "is dean" also isn't a token flag). `routes/institutionAdmin.js` gained the office's own admin routes (get office+members, set/clear head, toggle membership) plus an institution-wide read-only appeals overview for the Institution Coordinator.

Client: new `pages/ExamsRecords.jsx` (results queue + appeals, same shape as Dean.jsx/Registrar.jsx, with the same "try the call, show a not-a-member state on 403" pattern Registrar.jsx already uses since membership has no static flag either); a new "Exams and Records office" card on Institution Admin for assigning head/members; `ExaminerNav.jsx` shows the new tab the same way it shows Dean's — a silent round-trip on mount, not a stored flag. Dean.jsx and Registrar.jsx's result-status labels/button text updated to match the new stage names (`registrar_returned` no longer shows up on Dean's queue; Dean's queue now watches `exams_records_returned` instead, and Registrar's "return" button now says "Return to Exams & Records").

The appeal-raising form uses a proper course dropdown (a new institution-wide `GET /examiner/exams-records/courses`, id/code/title only), not a raw course-id text box — see the HOD self-serve-promote fix above for why that's worth avoiding categorically now, not just fixing case-by-case.

## Academic staff exclusivity + who reports to the VC (2026-09-27)

Two follow-up requests after the Exams and Records office above.

**Registrar/Accounts already multi-person** — clarified, not built: `is_registrar`/`is_accounts` are plain boolean flags on an examiner (see `lib/auth.js`), not a single-holder column, so more than one person could already hold either via Institution Admin's role-assignment form. Nothing changed here.

**Who reports to the VC** — confirmed with the user: Exams & Records is a unit under the VC, same tier as Faculties and Accounts, so Registrar/VC should see Deans, Exams & Records officers, and Accounts officers, the same way a Dean sees HOD and an HOD sees lecturers. Added `GET /registrar/institution-overview` (`routes/signatory.js`) returning Faculties (with Dean), Departments (with HOD, nested under their faculty — the next link in the same chain, cheap to include), the Exams & Records office (head + members), and the Accounts officer list, all in one call. Rendered as a new "Institution overview" card on `pages/Registrar.jsx`. Deliberately does NOT duplicate Dean's own per-faculty course/lecturer/student drill-down — that's still reached the way it always was (being that faculty's actual Dean), this is the org-chart layer above it.

**Academic staff exclusivity** — confirmed with the user, "just like account officers": an Accounts officer or an Exams & Records officer can never also be academic staff, enforced both ways. Two design questions were resolved directly:
- **Definition of "academic staff"**: broadest reading — coordinating a course, being invited onto one as invigilator/co_lecturer, being HOD, or being Dean. Institution Coordinator and VC/Registrar are NOT academic involvement by this definition (governance roles, not teaching ones), so those can coexist with Accounts/Exams & Records.
- **Enforcement**: hard block both directions, not just a warning.

New shared helper `lib/staffGuard.js`: `hasAcademicInvolvement(institutionId, examinerId)` (checks course coordinator/invigilator/co_lecturer, department HOD, faculty Dean via a single UNIONed query) and `isNonAcademicOfficer(institutionId, examinerId)` (checks `is_accounts` or `exams_records_office_id`). Wired into every entry point that could create the conflict, in both directions:

- Assigning **Accounts** (`PATCH /institution-admin/examiners/:id/roles`) or **Exams & Records** head/membership (`routes/institutionAdmin.js`'s exams-records routes) — blocked if the target already has academic involvement.
- Assigning **Dean** (`PATCH /institution-admin/faculties/:id`) or **HOD** via the Institution Coordinator override (`PATCH /institution-admin/departments/:id`) — blocked if the target is already an Accounts or Exams & Records officer.
- HOD **self-serve promotion** (`routes/hod.js`) — same check on the candidate.
- **Creating a course** (coordinator = self), **inviting an invigilator/co_lecturer**, and **transferring coordinatorship** (`routes/courses.js`) — all check the relevant examiner isn't an Accounts/Exams & Records officer.

All of these return a plain 400 with a clear message rather than a generic failure — same "the caller should know exactly why" reasoning as the rest of this app's role gates.

## Per-semester GPA (2026-09-27)

User asked what template the CGPA calculation used for 3/4/5/6-year programs and whether semesters were accounted for. Answer: there's no per-duration template — the credit-weighted-average formula (`CGPA = Σ(grade_point × credit_units) ÷ Σ(credit_units)`) is applied identically regardless of program length, because it sums over whatever countable courses actually exist on a student's roster rather than assuming a fixed course or semester count anywhere. Flagged one real gap while explaining this: only cumulative CGPA existed, not a separate per-semester GPA. User asked for that to be added.

New `computeSemesterGpas(institutionId, matricNumber)` in `lib/grading.js` — same formula and same CGPA-countable-statuses list as cumulative CGPA, just grouped by `(academic_session_id, term)` instead of folded into one running total. Computed live, never persisted — same reasoning as `courseGradesSummary`/cumulative CGPA: it always reflects each course's current `result_status`, so there's nothing to keep in sync as courses move through the chain or get returned. Ordering across sessions trusts `academic_sessions.created_at` (institutions enter sessions in real chronological order in the normal case); ordering within a session sorts by `term`'s free text, which is best-effort since `term` isn't a fixed enum — noted in the code rather than silently assumed correct.

Also surfaced while building this: **the student portal had no way to see CGPA at all** — `recomputeCgpaForRoster` kept `students.cgpa` current, but nothing read it back. New `GET /student/academic-record` (`routes/studentPortal.js`) returns cumulative CGPA, degree classification (via the institution's own configured thresholds), status, and the semester-by-semester GPA breakdown, all in one call. New "Academic record" tab on `pages/StudentPortal.jsx` (institution-wide, not scoped to the course-switcher like the other tabs) shows the cumulative CGPA/classification/status up top and each semester's GPA + its courses' letter grades below.

## Transcript: eligibility-gated request + sign-off (2026-09-27)

This is Task #87 (previously deferred until the grading-scale foundation was verified). Triggered by the user's follow-up on per-semester GPA: whether raw component scores should still be shown anywhere, and a request to build both the ongoing Semester Results table and the official Transcript. Resolved directly:

- **Scores**: shown on the ongoing, free "Semester results" view (CA%/exam%/combined%, plus letter grade) — useful for a student to verify before anything is final. The official transcript shows **only** letter grade + grade point + credit units per course, never the raw breakdown — standard transcript convention, and now enforced in `lib/transcript.js`'s PDF generator, which only reads those three fields per course even though the data it's given (via `computeSemesterGpas`) carries the fuller breakdown too.
- **Both pieces requested together**, with one added condition: **the official transcript only becomes requestable once the student has completed and passed every course they registered for over their programme.** This platform has no curriculum/required-course-list model (a course is just something a student registered for — there's no "this is 1 of N courses required for this degree" concept anywhere), so `lib/grading.js`'s new `transcriptEligibility(institutionId, matricNumber)` uses the best available proxy: every course still on the student's roster (registered, not archived) must be `final_approved` AND passed (grade_point > 0 under the institution's own bands — the usual "F = 0.0 points" convention). Flagged as an assumption in the code rather than silently guessed, since an institution with an unusual grading scale (no zero-point fail band) would need this revisited.
- **UI organization**: both go under the existing "Academic record" tab on the student portal (confirmed with the user), not separate top-level tabs — Cumulative summary → Semester results (tables) → Official transcript, in that order.

**Workflow** (same Accounts-confirms-payment → Registrar/VC-signs shape already used for admission): student requests (blocked with a clear reason if not eligible) → `transcript_requests` row starts at `pending_payment` → Accounts confirms payment (new section on `pages/Accounts.jsx`) → Registrar/VC signs or rejects (new section on `pages/Registrar.jsx`) → student can download the signed PDF. A rejected request can be re-requested; a live (non-rejected) one blocks a duplicate.

The PDF itself (`lib/transcript.js`, same pdf-lib approach as `lib/offerLetter.js`) is generated **fresh at download time, never stored** — same "computed live" reasoning as courseGradesSummary/CGPA, so it's always built from the student's current grades. New "stamp" asset slot added alongside the existing letterhead/VC/Registrar/Accounts signature slots (`institutions.stamp_key`, `routes/institutionAdmin.js`'s `ASSET_SLOTS`) — drawn semi-transparently (12% opacity) across every page of the transcript as a watermark, per the user's original spec for this feature from an earlier session.

New schema: `institutions.stamp_key`, `transcript_requests` table. New files: `routes/transcript.js` (student request/status/download + Accounts/Registrar queues), `lib/transcript.js` (PDF generation). Extended `lib/grading.js`'s `computeSemesterGpas` to also carry `caPercent`/`mainPercent`/`combined` per course (for the ongoing table only) and added `transcriptEligibility`. New student portal route `GET /student/academic-record` from the earlier per-semester-GPA work already existed; this adds the transcript-specific routes alongside it under `/student/transcript/...`.

Not built: any admin view of all transcript requests across statuses (Accounts/Registrar only see their own actionable queue, same as admission), and no re-notification if a request sits pending for a long time — matches how admission's payment/forward queues already work, so no new UX pattern introduced.

## Fix: unscoped `requireStudent` on `studentPortalRouter` blocked the new transcript routes (2026-09-27)

Bug reported by the user: signed in as Registrar/VC, "Registrar/VC" tab visible and other Registrar calls succeeding (200/403 as expected), but `GET /api/registrar/transcript-requests` specifically returned **401 "Sign in required."** — even after a full server restart and a fresh login.

Root cause: `studentPortalRouter.use(requireStudent);` in `routes/studentPortal.js` had **no path scoping** — it ran for *every* request that reached that router, not just its own `/student/...` routes. Express runs a router's own `.use()` middleware for any request the router sees, whether or not one of its routes ends up matching. `studentPortalRouter` is mounted in `index.js` immediately before `transcriptRouter`, so any request for `/registrar/transcript-requests` or `/accounts/transcript-requests` — falling through every earlier router with no match — hit this unscoped `requireStudent` first and got rejected (an examiner's token has no `studentId` on it, which is exactly the branch that returns "Sign in required."), never reaching `transcriptRouter`'s own correct `requireExaminer`/`requireSignatory`/`requireAccounts` gates a step later. Every other examiner-facing route was unaffected only because it happens to be mounted *before* `studentPortalRouter` in the chain.

Fix: scoped the middleware to its actual path prefix — `studentPortalRouter.use("/student", requireStudent);` — so it only ever applies to this router's own routes, regardless of mount order relative to other routers.

## Course creation: HOD create+assign, lecturer self-serve + HOD approval, and Programmes (2026-09-27)

Discussed with the user: today, course creation is entirely self-serve — any lecturer creates their own course and becomes its coordinator (`POST /examiner/courses`), with no HOD or Institution Admin step at all. Confirmed direction: **both paths coexist.**

- **HOD can create a course directly and hand it to a lecturer as coordinator** — new `POST /examiner/hod/departments/:id/courses` (`lecturerEmail`, `code`, `title`, optional `academicSessionId`/`level`/`term`/`programmeId`/`creditUnits`). Auto-approved (`approval_status = 'approved'`, `approved_by` = the HOD) since the HOD is already the authority. Same academic-staff-exclusivity guard as every other coordinator-assignment route (an Accounts/Exams & Records officer can't be handed a course).
- **A lecturer can still self-create** (`POST /examiner/courses`, unchanged route) — but now, if the course is scoped to a department that currently has an HOD, it starts `'pending_hod_approval'` instead of going live immediately. A department-less course, or one whose department has no HOD yet, is auto-approved exactly as before — there's no one to ask, so there's no gate to add.
- **Whoever ends up coordinator manages the course identically either way** — being handed a course by an HOD makes the lecturer its coordinator with full coordinator powers (roster upload, modules, CA weight, everything), the same as self-creating one. "Who created the shell" and "who runs the roster/content" are separate questions; only the former changed.
- **Approval queue**: `GET /examiner/hod/departments/:id/course-approvals` (pending self-created courses in the HOD's department) + `PATCH /examiner/hod/courses/:courseId/approval` (`approve` boolean, optional `reason` on reject). Approving or rejecting doesn't touch anything about the course itself, roster included — a rejected course's coordinator can just talk to their HOD directly and either party can re-request; there's no automated resubmit flow (unlike the results chain).
- **Students never see a pending or rejected course**: `GET /student/courses` now excludes anything not `'approved'` (unless the student is already registered — an edge case where revoking visibility would yank away access they already have), and `POST /student/courses/:courseId/register` blocks with a clear message if attempted anyway.

**Programmes**: a new lightweight entity — `programmes` table (`institution_id`, `department_id`, `name`, `duration_years`, `created_by`). Per the user's explicit choice, this is **duration only for now**, no required-course-list/curriculum model — that's flagged as a possible "full curriculum" follow-up (and would be the real fix for `transcriptEligibility`'s current "every registered course passed" proxy, see the Transcript section above), deliberately deferred. HOD-of-department-only to create/edit (`POST`/`PATCH /examiner/hod/departments/:id/programmes` and `/examiner/hod/programmes/:id`); read-only for any examiner via the existing `/examiner/academic-structure` lookup (now also returns `programmes`), which is where a course's optional Programme dropdown (both the HOD create-and-assign form and the lecturer's self-serve form) pulls its list from. `courses.programme_id` is nullable — entirely optional, same "unscoped until adopted" convention as `department_id`/`academic_session_id`.

New schema: `programmes` table, `courses.programme_id`, `courses.approval_status`/`approved_by`/`approved_at`/`approval_reject_reason`. New UI: Hod.jsx gets "Programmes in {department}" (list/create/edit), "Create & assign a course", and "Courses awaiting your approval" cards; Courses.jsx's self-serve create form gains an optional Programme dropdown (filtered to the selected department) and shows an "awaiting HOD approval"/"rejected by HOD" note on a pending/rejected course's header.

## Semester registration: separate from course registration, gated by payment or exemption (2026-09-27)

Discussed with the user: is semester registration the same thing as course registration, and should it wait on a coordinator's roster? Resolved as two genuinely separate concepts:

- **Course registration** (already built) is per-course and inherently depends on a coordinator's roster — nothing to register for until it exists.
- **Semester registration** (new) is per-student, per-(academic session, term), and has nothing to do with any specific course's roster — it's an administrative/financial gate, same "Accounts confirms payment" shape as admission/transcript. New `semester_registrations` table + `routes/semesterRegistration.js`: `GET/POST /student/semester-registration/current` + `/request` (always against whatever the institution's `academic_sessions.is_current` row is — no picking an arbitrary session), and `GET /accounts/semester-registrations` + `PATCH .../:id/confirm-payment` for Accounts' queue.

Two more points the user raised, both incorporated:

1. **A brand-new student's first semester needs no separate payment** — they already paid their admission fee to get a matric number in the first place (Accounts already confirmed that payment earlier in the admission chain). So `routes/hod.js`'s admission-approval route (the one that assigns the matric number and creates the `students` row) now also auto-inserts a `semester_registrations` row for the institution's current session/term, `status = 'confirmed'` immediately, carrying over the candidate's original `payment_reference`. Only a *returning* student's later semester needs a fresh request through the normal Accounts-confirms-payment flow.
2. **Scholarship/waiver students shouldn't have to pay every semester** — new `students.registration_fee_exempt` boolean (Institution Coordinator-only toggle, `routes/institutionAdmin.js`'s new `/institution-admin/students` search + `/institution-admin/students/:id/registration-exemption` PATCH — search-by-matric/name first, no raw-UUID field, same reasoning as Exams & Records' course picker). An exempt student's `/request` call confirms instantly (`exempted = true`, no Accounts step at all) rather than starting `pending_payment`.

Course registration (`routes/studentPortal.js`'s `/register`) gained one more precondition on top of the existing roster + course-approval checks: if the course itself is scoped to a session/term, the student's `semester_registrations` row for that exact (session, term) must be `'confirmed'` — an unscoped course (no `academic_session_id`/`term`) skips this entirely, same "optional until adopted" convention as everything else scoped to Department/Session/Level/Term.

New UI: StudentPortal.jsx's "Courses" tab gets a "Semester registration" card above "Available to register" (separate visually and functionally from per-course registration below it) — shows the current session/term, a "Register for this semester" button when nothing exists yet, and status once it does (pending/confirmed/exempted). Accounts.jsx gets a third payment-confirmation queue alongside admission and transcript. InstitutionAdmin.jsx gets the exemption search+toggle card.

## Open decisions (not yet made)

- Jurisdiction(s) the retention numbers need to flex for beyond POPIA
  (GDPR/NDPR if students are elsewhere) — the columns are per-institution
  already, so this is a config decision, not a rebuild.
- Whether to check phone-detection more often (1s vs 2s) and confirm
  faster (1 detection vs 2), and whether to swap the object-detection
  model from EfficientDet-Lite0 to the more accurate but heavier Lite2 —
  both discussed under "Phone detection: false-negative fix + sensitivity
  tuning" above, neither decided on yet.

## Semester registration: receipt upload (2026-09-27)

The Accounts-confirms-payment flow for semester registration launched
with only a plain text `paymentReference` field on both sides — nothing
a student could actually attach as proof. Added a receipt upload,
reusing the exact pattern admission.js already established for
candidates' signed acceptance-letter scans rather than inventing a new
one:

- `semester_registrations.receipt_key` (nullable TEXT) — the storage
  key, never a bare URL, same convention as every other file-backed
  column in this schema.
- `POST /student/semester-registration/receipt` (multer, 8MB cap,
  `admissionDocuments` bucket — not a new bucket; a receipt is the same
  shape of artifact as an acceptance-letter scan: student-uploaded,
  office-viewed-once, never public). Only accepted while the student's
  current-term row is still `pending_payment` — nothing left to verify
  once Accounts has already confirmed it.
- Accounts' `GET /accounts/semester-registrations` now returns a
  `receiptUrl` per row (one batched `signedUrls` call, not one per row)
  so the payment-confirmation queue can link straight to the uploaded
  file next to the existing text-reference input, which stays as a
  fallback/summary rather than being replaced.

The text field was deliberately left alone rather than removed — some
institutions may still want a quick reference number even without a
scan, and this doesn't force a choice between the two.

## Chat unread indicators (2026-09-27)

Added a way to draw an examiner's attention to a chat they haven't
opened yet, without turning storage cost into a per-message problem.

- One new table, `chat_reads` (`server/src/lib/chatReads.js`): a single
  row per (reader, thread) holding only `last_read_at` — never one row
  per message, and never rewritten on every poll, only when a thread is
  actually opened. `thread_key` is a free-form namespaced string
  (`exam:<id>`, `session:<id>`, …) so the same table covers every chat
  type in the app, including ones that don't exist yet (department/
  institution channels, phase 4/5) — adding a new chat type needs zero
  schema change here.
- "Read" has no separate client call: `GET /examiner/exam/:examId/chat`
  and `GET /examiner/session/:sessionId/chat` both call
  `markThreadRead()` as a side effect, since fetching a thread's
  messages already means the client is looking at it (`ExamChat.jsx`/
  `InvigilatorSessionChat.jsx` poll every 4s while mounted, so this
  keeps the thread continuously marked read while the panel is open).
- Two list endpoints now return an unread flag computed from a single
  batched "latest message per thread" query plus a single batched
  `getLastReadMap()` call — never N+1:
  - `GET /examiner/exams` → `unread_chat` per exam (co-invigilator
    chat), shown as a dot next to the exam picker in
    `ExaminerDashboard.jsx` when a *different* exam than the one
    currently open has unread messages.
  - `GET /examiner/exam/:examId/roster` → `unread_session_chat` per
    roster row (student↔invigilator chat), shown as a dot on that
    tile's/card's "Chat" button.
- Lecture chat (`lecture_chat_messages`) was deliberately left out of
  this pass — unlike the two above, both sides are normally already
  looking at the same live lecture room when a message arrives, so an
  unread badge adds little there. The same `chat_reads` table/functions
  would cover it identically if that changes (see `lectureChatThreadKey`
  in `lib/chatReads.js`, unused for now).

## One daily cron runner (2026-09-27)

Two separate background scripts already existed (`purgeRetention.js`,
`registrationReminders.js`), each meant to be its own Render Cron Job.
Rather than adding a third separate cron per future recurring need,
consolidated into one entry point:

- `server/src/jobs/runDaily.js` — a fixed `TASKS` list of
  `{ name, run }` pairs; runs each task's `run({ dryRun })` in turn,
  catching and reporting a failure per-task rather than letting one
  broken job abort the rest, then exits non-zero if anything failed (so
  Render's cron dashboard shows a real failure, not a quiet green run).
- Both existing job files were refactored to export a plain
  `run({ dryRun }) => Promise<string>` (the actual work, no
  `pool.end()` — the runner owns the pool's lifecycle once, for every
  task) plus a small `if (import.meta.url === ...)` guard so
  `npm run purge` / `npm run remind-registration` still work standalone
  exactly as before, for a one-off manual run.
- New recurring jobs (the chat-message archival job discussed for
  staff chat channels, at 14 days per Uchay's instruction — see the
  "Staff chat channels" phase once it lands) just add one line to
  `TASKS`, no other wiring.
- `npm run daily` is the new script; DEPLOYMENT.md's §9 now recommends
  one hourly Render Cron Job running it, replacing the previous
  guidance of one Cron Job per script (hourly rather than daily since
  the reminder job wants that cadence, and running the purge job hourly
  too is a no-op query except when it's actually time to purge).

## Staff chat channels: course chat (2026-09-27)

First of the staff-to-staff chat channels discussed earlier (phase 4 of
that plan) — a standing, course-scoped chat for co-teaching staff,
distinct from the existing `exam_chat_messages` (scoped to one exam
sitting, only visible while monitoring that sitting). This is the chat
a coordinator and their co-lecturers/co-invigilators use for anything
about the course itself, not tied to a specific exam.

- New table `course_chat_messages` — same shape as `exam_chat_messages`
  (examiner-only, polled not WebSocket), scoped by `course_id`.
- Access is exactly `loadAccessibleCourse` — the same tier already
  shown in Courses.jsx's "Co-teaching & co-invigilators" card
  (coordinator + every invited co_lecturer/invigilator). No new access
  concept.
- Unread badge reuses the Phase 2 `chat_reads` mechanism (see "Chat
  unread indicators") via a new `courseChatThreadKey()` — `GET
  /examiner/courses` now returns `unread_chat` per course (batched
  latest + batched last-read, same shape as the exams-list badge),
  shown as a dot next to the course code in the sidebar. Opening
  `GET /examiner/courses/:courseId/chat` marks it read, same
  side-effect-on-fetch convention as the other two chats.
- `CourseChat.jsx` — new component, near-identical to `ExamChat.jsx`,
  rendered on the Courses page right below the co-teaching membership
  card (same place a coordinator already manages who's on the course).

Not yet done: the institution-level role channels (Registrar/VC↔HODs/
Deans/Accounts, Accounts-head↔members) from the original plan, and the
14-day chat-message auto-deletion Uchay asked to remember — that
retention job belongs in `runDaily.js`'s task list once these channels
exist, applied across all four chat tables (exam, session, course, and
the future institution channels) at once rather than one at a time.

## Staff chat channels: institution role DMs (2026-09-27)

Last piece of the staff-chat plan: institution-level messaging between
Registrar/VC, Dean, HOD, and Accounts — the pairs that aren't course-
scoped (course chat, previous phase, already covers coordinator/
co-lecturer/invigilator). Confirmed with Uchay first: **one-on-one
within each relationship, not a shared group channel** — so, e.g., the
Registrar picks one specific HOD to message; other HODs never see that
thread.

**Allowed pairs** (see `lib/staffDm.js`'s `listStaffDmContacts`):
- Registrar/VC ↔ any Dean
- Registrar/VC ↔ any HOD
- Registrar/VC ↔ any Accounts officer
- Dean ↔ any HOD in that Dean's own faculty (not every HOD institution-
  wide)
- Accounts ↔ any other Accounts officer

Two things worth flagging: Dean and HOD are *positions*
(`faculties.dean_examiner_id`/`departments.head_examiner_id`), not
static flags on the examiner/JWT, so `listStaffDmContacts` re-queries
who currently holds them on every call rather than trusting anything
cached — a Dean who's since been replaced loses DM access to their old
HODs immediately, no separate revocation step needed. And there's no
"head of Accounts" role in the model today (`is_accounts` is a flat,
undifferentiated flag) — "Accounts ↔ members" was built as every
Accounts officer being able to message every other one, rather than
inventing a hierarchy that doesn't exist yet; a real head/member split
can be added later if it turns out to matter.

**Implementation**:
- `staff_dm_messages` — `thread_key` is a deterministic sorted-pair key
  (`dm:<institutionId>:<lowerExaminerId>:<higherExaminerId>`), not a
  free-form channel string like course/exam chat, since a DM always has
  exactly one fixed pair of participants — no membership list to look
  up.
- `canStaffDm()` re-derives the allowed-contacts list on every request
  (not a cheaper cached check) for the same "positions can change"
  reason above.
- Unread badges reuse the same `chat_reads` mechanism as every other
  chat in the app — no new pattern.
- New "Messages" nav tab, always visible (same "self-serve, empty state
  handles it" reasoning as the HOD tab) — a plain lecturer with none of
  these roles just sees an empty contact list.

**Still not done**: the 14-day auto-deletion Uchay asked to remember —
now that all four chat tables exist (exam, session, course, staff DM),
this is the natural point to add that retention job to `runDaily.js`'s
task list, applied across all four at once.

## Head of Accounts (2026-09-27)

Closes a gap flagged in the previous phase: the "Accounts <-> Accounts"
staff DM was built as every Accounts officer able to message every
other one, because no head/member distinction existed. Uchay asked for
it to be real — she originally asked for "head of account <-> members",
not a peer group, so this phase adds the actual title and changes the
relationship to match what was asked for.

- `institutions.accounts_head_examiner_id` — a distinguishing title
  within the plain `is_accounts` flag, same single-current-holder
  pattern as `faculties.dean_examiner_id`/`departments.head_examiner_id`.
  Deliberately simpler than Exams & Records' office (a separate table +
  its own membership column) — Accounts membership already exists as
  `is_accounts`, so this is just one more nullable column recording who
  currently holds the title among examiners who already have that flag.
- Institution Coordinator assigns/clears it from a new "Head of
  Accounts" card in InstitutionAdmin.jsx (`GET/PATCH
  /institution-admin/accounts/...`), right below the Exams & Records
  card. Unlike that office, assigning a head here does NOT auto-grant
  `is_accounts` — the target must already be checked as Accounts first,
  so granting the title is always a deliberate second step, never a
  side effect of picking a name.
- `lib/staffDm.js`'s contact list changed from "every Accounts officer
  <-> every other" to "the head <-> each officer, one-on-one" —
  ordinary officers no longer see each other in Messages, only the
  current head (if one's assigned); the head sees every officer.
  Registrar/VC's own ability to message any Accounts officer is
  unaffected — that's a separate relationship pair, not Accounts'
  internal structure.

## Staff DM: grandfather existing conversations past a role change (2026-09-27)

Follow-up to "Head of Accounts" above — flagged the side effect myself
when Uchay asked whether that change affected the previous build: since
`canStaffDm`/`listStaffDmContacts` recompute permission fresh on every
request (deliberately, so a replaced Dean/HOD loses access
immediately), any staff DM thread whose pairing the rules no longer
allow becomes unreachable the moment the rule changes — e.g. two
Accounts officers who'd messaged each other under the old any-to-any
rule, now that Accounts is head↔officer only. The messages themselves
were never deleted, just no longer reachable by either party.

Fixed by grandfathering: `listStaffDmContacts` now also includes anyone
the caller has an existing `staff_dm_messages` thread with, labeled
"Past conversation", regardless of whether the current role rules would
allow starting a NEW thread with them. Read out of `thread_key`'s own
`dm:<institutionId>:<a>:<b>` format (both ids are the 3rd/4th
colon-separated segments) rather than adding separate participant
columns — the key already encodes exactly who's in the thread. Added
last in the contact-building order so a real role-based relationship
label (e.g. "Head of Accounts") always wins over the generic
"Past conversation" one when both apply.

This only preserves CONTINUING a thread that already has messages — it
still doesn't let anyone START a new thread outside the current role
rules; the grandfathering is purely about not orphaning message history
when someone's position changes.

## Staff DM: HOD <-> lecturer (2026-09-27)

Real gap Uchay caught by testing: logged in as an HOD, could see her
department's lecturers on the HOD dashboard, but had no way to message
one directly. The original staff-chat plan listed "HOD <-> lecturers"
as one of the pairs, but Phase 5 only ended up covering Registrar/VC,
Dean, and Accounts — course chat (a separate, earlier feature) covers
co-teaching lecturers on a shared course, but not a department's
lecturers generally, which is exactly the gap this closes.

Added to `lib/staffDm.js`'s `listStaffDmContacts`:
- **HOD → lecturer**: every examiner "in" a department this examiner
  currently heads — same three-way scoping hod.js's own department
  overview already uses for its "Lecturers in `<department>`" list
  (home department, OR course coordinator on a course in it, OR
  co-lecturer/co-invigilator on one) — so the Messages contact list
  always matches what the HOD dashboard already shows, no separate
  definition of "who's in my department" to keep in sync.
- **Lecturer → HOD** (the reverse direction): every department this
  examiner counts as "in" by that same rule, added even for someone
  who's never headed anything themselves — so an ordinary lecturer
  with no other role can still see and message their own HOD.

Same one-on-one shape as everything else in staffDm.js, and the same
"recomputed fresh every request" reasoning for Dean/HOD positions —
if the department gets a new HOD, the old one loses this contact and
the new one gains it immediately, with existing message history staying
reachable either way via the "Past conversation" grandfathering added
earlier.

## Carry-over CGPA policy (2026-09-27)

Uchay: "No do phase 6" — PLATFORM_BLUEPRINT.md's own Phase 6 ("Carry-
over/re-sit + Graduation") covers two very different pieces:
multi-attempt rosters/CGPA policy, and graduation declaration +
ratification + final transcript. **This delivery covers only the
carry-over/CGPA-policy half.** Graduation-requirement config, Dean
declaration, Registrar/VC ratification, and the final classified
transcript are a separate follow-up, not started.

Asked Uchay (via two clarifying questions) which grade should count
toward CGPA on a retake, and whether courses with no academic session
attached need multi-attempt support too. Both times she deferred to
"What is the case in Nigerian Universities?" instead of picking an
option. Researched it (web search + a Nigerian-grading reference site):
practice genuinely splits — "All Attempts Averaged" is the more common
convention (UNILAG/UNN/OAU-style), "Best Grade Replaces Original" shows
up at some federal universities and postgrad programmes — and in both
conventions a retake happens "under the same course code, in a
subsequent academic session," with no cap on the retake grade.

Given the split practice, and consistent with the platform's existing
convention of letting each institution configure its own grade bands/
classifications rather than hardcoding one national rule, this is now
an institution-level setting rather than a single hardcoded policy:

- New column `institutions.carryover_cgpa_policy` (`'average_all'`
  default | `'best_replaces'`, CHECK-constrained), editable from
  Institution admin → Institution settings alongside term system and
  credit-load caps (`GET/PATCH /institution-admin/settings`, same
  `COALESCE`-based partial-update pattern as the existing fields).
- `lib/grading.js`'s `recomputeStudentCgpa` reads the policy and either
  sums every CGPA-countable attempt (`average_all` — mathematically
  identical to the old unconditional-summing code, so this is a no-op
  by default for every existing institution) or keeps only the
  highest-grade-point attempt per course code (`best_replaces`), via a
  `bestByCode` Map keyed on `course.code`.
- **Scoped to session-scoped courses only, deliberately.** `courses` are
  already unique per `(institution_id, code, academic_session_id)`
  (see schema.sql), so a student who fails a course and registers for
  it again in a later session is *already* a second `courses` row with
  the same code on their roster — no new multi-attempt schema needed at
  all, just this policy toggle on top of behavior that already exists.
  An institution not using Academic Sessions has no such natural
  attempt-separation and isn't getting bespoke same-row multi-attempt
  tracking in this pass — this matches Nigerian convention itself
  (retakes happen in a subsequent session), and mirrors how semester
  registration and registration deadlines already assume session-
  scoping.
- New read-only carry-over roster: `GET /examiner/hod/departments/:id/
  carry-over` (hod.js, same HOD-of-this-department-only tier as the
  results/admission queues) — finds every (matric_number, course code)
  pair with more than one `course_roster` row in that department, and
  returns each one grouped with its attempts (session name + result
  status), oldest first. Surfaced on the HOD dashboard as a "Carry-over
  / re-sit students" card, right above Programmes.

## Graduation declaration + ratification (2026-09-27)

The rest of PLATFORM_BLUEPRINT.md's Phase 6, following the earlier
carry-over/CGPA-policy delivery today. Covers the remaining three
bullets: graduation-requirement config, Dean declaration + Registrar/VC
ratification, and the final degree transcript with classification.

**The classified transcript already existed** — `lib/transcript.js`/
`routes/transcript.js`'s official-transcript request/payment/sign-off
flow (built in an earlier session) already generates a watermarked PDF
with letter grades, CGPA, and computed classification, signed by the
Registrar/VC. Deliberately left that flow's own eligibility gate (every
course ever registered is `final_approved` and passed) exactly as it
was, rather than retroactively requiring graduation ratification first —
tying the two together would have blocked any in-flight/already-signed
transcript request the moment this shipped, for a linkage the blueprint
implies but doesn't strictly require. Flagging this: if the transcript
should require ratification first, that's a follow-up, not done here.

**What's new:**

- **Graduation requirements** — `institutions.grad_min_cgpa` /
  `grad_min_credit_units` (institution-wide default, both nullable —
  either check is skipped until configured) plus
  `programme_graduation_requirements` (per-programme override, either
  column independently). Editable from Institution admin → Graduation
  requirements, same COALESCE-partial-update (default) /
  delete-and-reinsert-the-whole-set (overrides) shapes already used
  elsewhere on that page.
- **Eligibility** (`lib/grading.js`): `graduationEligibility` combines
  three checks — resolved CGPA/credit-unit thresholds
  (`resolveGraduationRequirements`, falling back programme → institution
  default) and **outstanding carry-overs** (`outstandingCarryOvers` — a
  DIFFERENT question from `transcriptEligibility`'s "every course ever
  registered must be passed": only the student's most RECENT attempt per
  course code has to be passed, so a student who failed once but passed
  on a later retake has nothing outstanding, even though the failed
  attempt still counts toward CGPA under `carryover_cgpa_policy:
  'average_all'`). Programme is inferred (`inferStudentProgramme`) from
  whichever programme is tagged on the student's own courses, most
  recent first — the platform has no per-student programme assignment,
  only per-course tagging, so this is a best-effort proxy, documented as
  such.
- **Dean declares** (`routes/graduation.js`,
  `/examiner/dean/faculties/:id/graduation/...`) — a candidates list
  (every active student in the faculty with no live declaration,
  eligible-first, ineligible ones shown with their reasons) and a
  declare action that re-verifies eligibility server-side before
  creating/updating the one `graduation_declarations` row per student
  (`UNIQUE (institution_id, student_id)` — re-declaring after a
  Registrar return overwrites the same row rather than accumulating
  history).
- **Registrar/VC ratifies** (`/registrar/graduation-queue`,
  `/registrar/graduation-declarations/:id/decision`, `requireSignatory`)
  — re-runs eligibility ONE MORE TIME against current grades before
  ratifying (not the declaration's snapshot, which is display-only) —
  approving sets `graduation_declarations.status = 'ratified'` AND
  `students.status = 'graduated'` in one transaction; returning sends it
  back to the Dean as `'registrar_returned'` with an optional note, same
  "goes back one stage" convention as the results-approval chain.
- **Known gap, flagged rather than silently assumed**: `'graduated'` (like
  `'suspended'`/`'withdrawn'`) isn't actually enforced anywhere yet as a
  block on roster/registration mutations — the blueprint's "locks the
  record" isn't wired into individual routes in this pass, for any
  status value, not just this new one. A pre-existing gap, not
  introduced here, but worth closing in a follow-up.
- Client: Dean dashboard gets a "Graduation candidates" card (declare
  button per eligible student, reasons shown for ineligible ones) and a
  "Returned by Registrar/VC" card; Registrar dashboard gets a
  "Graduation declarations awaiting ratification" card; Institution
  admin gets the requirements-config card described above; the student
  portal's existing Academic record tab (which already prints
  `academicRecord.status`, so "graduated" surfaces there automatically)
  gets one extra line for a live pending/returned/ratified declaration.

## Course chat @mentions (2026-09-27)

Uchay wanted a way to tag a higher role (e.g. `@HOD`) in course chat so
a co-lecturer can trust that role is actually aware, not just take her
word for it. Confirmed scope: **course chat only** (not exam/session
chat), and for Registrar/VC ambiguity, forward to whichever Registrar/VC
the sender already has DM history with, defaulting to all current
holders if there's no prior conversation with any of them.

The core rule, generalized rather than hardcoded to HOD: **a mention
only ever forwards to a role the sender already has a real one-on-one
staff DM channel to** (`lib/staffDm.js`'s `canStaffDm`, re-checked fresh,
same "recompute every time" reasoning as everywhere else in staffDm.js).
So the same code path handles every level automatically — an ordinary
lecturer's `@HOD` forwards (they're "in" the course's department by
definition, so the HOD↔lecturer channel already exists); that same
lecturer's `@Dean`/`@Registrar`/`@VC` quietly does NOT forward, since a
plain lecturer has no such channel; but if the message happens to be
posted by someone who IS also that department's HOD, their own
`@Dean`/`@Registrar`/`@VC` tags forward correctly, because THEY have
those channels. No new permission model was invented — this only ever
rides on channels that already exist.

New: `lib/mentions.js` — `parseMentions` recognizes `@HOD`, `@Dean`,
`@Registrar`, `@VC` (case-insensitive, word-boundary matched;
deliberately NOT `@Accounts`/`@HeadOfAccounts` — an Accounts office has
no natural role in a course-level conversation). `forwardCourseMentions`
resolves each tag relative to the course being chatted in (HOD/Dean via
`courses.department_id` → `departments.head_examiner_id` /
`faculties.dean_examiner_id`; Registrar/VC institution-wide with the
DM-history tiebreak described above), checks `canStaffDm`, and inserts
a copy into the sender's real DM thread (`staff_dm_messages`, via the
existing `dmThreadKey`) prefixed with which course it came from.

`course_chat_messages.forwarded_mentions` (JSONB) records exactly who a
message actually forwarded to — populated at insert time in
`routes/courses.js`'s POST chat route, never added retroactively — so
the client's "✓ forwarded to ..." note is proof, not the sender's claim.
A tag that didn't resolve to a real channel just leaves the typed text
as-is with nothing recorded — no silent invented permission, no
misleading badge either way.

## Student status guard: locking non-active records (2026-09-27)

Closes the gap flagged in the graduation-feature entry above:
`students.status` was set correctly (graduated/suspended/withdrawn) but
never actually *blocked* anything. Uchay's ask, verbatim: block every
roster-mutating route (course registration, roster upload/edit, drop
requests, grade edits) for any non-active status — not just graduated
— since it's really "finish the status enum properly" rather than a
graduation-specific fix.

**Which statuses are blocked**: `graduated`, `suspended`, `withdrawn`.
Deliberately **not** `on_probation` — probation is a standing warning
on an otherwise-live record, not a finished/frozen one; a probationary
student still needs to register for courses, appear on rosters, and be
gradable. Blocking probation would make the warning counterproductive
(a student in academic trouble, unable to register for the courses
they need to recover).

**Scoping — the BSc/MSc question**: the guard checks one `students`
row at a time (`institution_id` + `matric_number`, or `student_id`
directly), never a person globally. This matters because a student
graduating from one programme and being admitted into another (e.g.
BSc → MSc) always gets an entirely new `students` row under a brand
new matric number — confirmed via `routes/hod.js`'s admission-approval
insert, which supplies no `status` and so defaults to `'active'`. A
graduated BSc record locks only that BSc record; the new MSc record is
untouched and fully active from day one. (The one edge case this
doesn't cover — reusing an old matric number for a new admission — isn't
something the current admission flow does, so it's out of scope.)

New: `lib/studentStatus.js` — `assertMatricActive(institutionId,
matricNumber)` and `assertStudentIdActive(studentId)` throw a
`{status: 409}` error (a locked-record conflict, not a validation
error) when the matching `students` row exists and its status is
blocked; `isMatricBlocked(...)` is the boolean form for
skip-and-continue call sites. A roster row with no matching `students`
row yet (roster has no FK to students — a freshly imported row can
predate the student's first login) is treated as "nothing to block,"
not as inactive.

**Asymmetric guarding — grant vs. reduce exposure**: only actions that
*add* new academic activity to a locked record are guarded. Guarded:
student course registration (`routes/studentPortal.js`), semester
registration request (`routes/semesterRegistration.js`), roster import
and single/bulk roster *restore* (`routes/courses.js` — archiving is
NOT guarded, only un-archiving), drop *requests* (`studentPortal.js`'s
drop-request route — cancelling one's own drop request is NOT guarded,
since cancelling just keeps the student registered, no new exposure),
and grade edits (`routes/grading.js`'s accept-AI-score and override
routes). Left deliberately unguarded: roster archive/delete, drop-
request approval/rejection — these only ever reduce or maintain a
student's exposure on a locked record, never grow it, so blocking them
would just make it harder for an administrator to tidy up a graduated/
suspended/withdrawn student's stale roster entries.

One tension worth naming: grade edits are guarded per Uchay's explicit
instruction, even though a legitimate correction to a grade a student
earned *before* graduating is exactly the kind of "grant new exposure"
action this guard exists to catch — it just happens to sometimes be
desirable. Resolved in favor of the explicit instruction (a locked
record should require the reactivate escape hatch below, even for a
correction) rather than quietly carving out an exception for grading.

**Bulk routes skip-and-report, matching the existing bulk-skip
convention** (CSV malformed-row skips, admission-batch skips): roster
import returns a new `skippedInactive` count alongside `imported`/
`skipped`; bulk roster restore returns a new `skippedInactive` array
(`{id, fullName}` per skipped row) alongside the updated `roster` —
neither one fails the whole batch over one locked record.

**The reactivate escape hatch**: with the guard now actually blocking
things, a status set by mistake needs an in-app way back, not a
database fix. New: `PATCH /institution-admin/students/:id/status`
(Institution Coordinator only, same tier as the existing registration-
fee-exemption toggle) accepting any of the five valid status values —
in practice mostly used to flip a wrongly-graduated/suspended/withdrawn
student back to `active`, but not restricted to that direction only.
Client: the existing "Student registration-fee exemption" search card
in Institution Admin now also shows each found student's current
status inline; a new "Student status" card below it offers a
per-student dropdown to change status, reusing the same search
results so there's no second lookup.

## Whiteboard: skip blank-page snapshots (2026-09-27)

Fixes the bug behind Uchay's screenshot (9 near-identical whiteboard
snapshots on one lecture): `LectureLive.jsx`'s `toggleWhiteboard`
captured a snapshot on every single close, unconditionally, whether or
not anything had actually been drawn since the board was last opened.
Toggle the board on/off a few times while thinking out loud and each
toggle silently added another blank-page upload.

Fix: `Whiteboard.jsx` now exposes `canvas.hasWhiteboardContent()`
(alongside the raw canvas element it already hands back via `onReady`)
— a one-line check against its own `strokesRef.current.length`, i.e.
"has this component's own stroke list ever had anything pushed into
it," not a pixel-content guess. `toggleWhiteboard` only calls
`canvas.toBlob(...)`/uploads when that returns true. Whiteboard.jsx
doesn't need to know anything about snapshots or uploads for this —
it just answers "was anything drawn," and the parent decides what to
do with that.

## Whiteboard snapshot + recording delete: confirm() re-entrancy guard (2026-09-27)

Uchay wanted the delete buttons (whiteboard snapshots, the lecture
recording, and — same class of bug — deleting a lecture outright) to
actually keep working, WITH the confirm() prompt kept (not removed).
The button, the API call and the server route were all already wired
correctly end to end, so the fix isn't in any of those — it's a guard
against the button being clickable a second time while the first
`confirm()` for that same target hasn't resolved yet.

That matters because of a specific Chrome/Chromium safeguard: once a
page fires more than one `confirm()`/`alert()` in a short window, the
browser auto-dismisses the extra one(s) as if Cancel were pressed —
silently, with no visible error — which looks exactly like "the
button does nothing," matching what was reported. A stray double
click, a slow click that lands twice, or any other path that could
re-invoke the same delete handler before the first prompt is done is
enough to trigger it.

New: `Classroom.jsx`'s `withConfirmGuard(key, message, action)` — keyed
per target (`"video"`, `` `snapshot-${id}` ``, `"lecture"``), it refuses
to open a second `confirm()` for a key that's already mid-flight, runs
`action()` only if the user confirms, and always clears the key in a
`finally` whether the user cancelled, confirmed, or the request threw.
`deleteVideo`, `deleteSnapshot`, and `removeLecture` all now go through
it. The confirmation text and behavior on Cancel are unchanged —
this only ever prevents a redundant second prompt for the same button,
never skips or replaces the one prompt the user actually sees.

## Whiteboard: faster pen for quick handwriting (2026-09-27)

Uchay wanted to write shorthand-fast on the whiteboard (like a doctor's
handwriting) without it turning illegible. The pen already ran every
raw pointer sample through a smoothing blend before drawing (see the
file's SMOOTHING comment) — good for removing jitter on a slow,
careful stroke, but the same fixed blend factor also meant a fast
stroke lagged noticeably behind the actual pointer position, rounding
off corners and blurring quick strokes into each other.

Fix: the blend factor is now velocity-adaptive rather than fixed.
`SMOOTHING_MIN` (0.35, same value as before) still applies to a slow
stroke — unchanged jitter removal for careful, deliberate drawing.
`SMOOTHING_MAX` (0.75) kicks in as the distance between consecutive
raw samples grows, ramping linearly between the two based on how far
the pointer moved since the last sample (`SMOOTHING_FULL_SPEED_BOARD_UNITS`
is where the ramp maxes out) — a fast stroke tracks the actual pen
position much more closely, so quick shorthand keeps its shape instead
of rounding into an illegible scribble. Distance-based rather than
wall-clock-time-based, so it doesn't depend on a particular device's
pointer sampling rate. Nothing else about the pen changed — same
rolling 3-point quadratic renderer, same line width, same "store
smoothed points, replay on redraw" design.

## Phase 7: audit log (2026-09-27)

The last unbuilt numbered phase in PLATFORM_BLUEPRINT.md §9. Scoped
with Uchay around what actually facilitates a student appeal or a
later legal/compliance review, not "log everything" — confirmed:
platform-ACTION log only (no login/session security events — that's
new instrumentation this doesn't attempt), visible to the Institution
Coordinator only for now, retained indefinitely.

**Design**: one table, `audit_log`, fed by a single shared function —
`lib/auditLog.js`'s `recordActivity(...)` — called from every mutating
route this covers, right alongside (never instead of) the route's
normal work. Each row: who (`actor_examiner_id` + a denormalized
`actor_name`, so the record survives that examiner row ever being
deleted), their role AT THE MOMENT of the action (`actor_role` — a
free-text label the CALL SITE supplies, like `"hod"`/`"dean"`/
`"registrar"`/`"vc"`/`"exams_records"`/`"accounts"`/
`"institution_coordinator"`/`"course_coordinator"`/`"student"` —
deliberately not derived from the examiner row at query time, since
HOD/Dean/Registrar/VC are which CURRENT holder of a structural single-
holder slot, not a boolean flag, and a person can stop being HOD long
after an action they took as HOD needs to still read "HOD"), what
(`action`, e.g. `"result.hod_decision"`), what it was on
(`entity_type`/`entity_id` — not a real FK, deliberately, so the log
entry survives the target row itself later being deleted), the
student it concerns (`matric_number`, denormalized — this is how an
appeal actually gets searched, without joining through whatever
entity_type the row happens to be), a before/after JSONB pair (just
the fields that changed, not a full-row snapshot), and an optional
reason (reject/return notes, appeal resolution notes, etc.). Nothing
in the app can edit or delete a row — there's no route for either —
and retention is indefinite, the opposite of the 14-day course-chat
purge: an appeal or legal dispute can resurface years after the fact.
`recordActivity` swallows its own errors (logs to stderr) rather than
throwing, so a logging failure never blocks the actual action it was
recording.

**Coverage** — wired into every stage that can affect a result, a
transcript, an admission, a graduation, a student's status, or who
holds a role:
- Results chain: HOD/Dean/Exams & Records/Registrar-VC decisions
  (`routes/hod.js`, `dean.js`, `examsRecords.js`, `signatory.js`), plus
  the actual score edits underneath them (`routes/grading.js`'s
  accept-AI-score and override).
- Appeals: raise/resolve (`routes/examsRecords.js`'s `result_appeals`
  routes — this table already existed; it just wasn't logged
  anywhere else before).
- Transcript: request, Accounts payment confirmation, Registrar/VC
  sign/reject (`routes/transcript.js`).
- Admission: batch approve/reject, Registrar withdraw, Accounts
  payment confirmation, HOD final approval (`routes/admission.js`,
  `hod.js`).
- Graduation: Dean declare, Registrar/VC ratify/return
  (`routes/graduation.js`).
- Student status: the manual status-override escape hatch built
  alongside the broad guard earlier this session
  (`routes/institutionAdmin.js`).
- Roster/registration: import, single/bulk archive-restore-delete,
  drop-request resolution (`routes/courses.js`); student-side course
  registration and drop-request (`routes/studentPortal.js`); semester-
  registration payment confirmation (`routes/semesterRegistration.js`).
- Role assignments: VC/Registrar/Accounts/Institution-Coordinator
  flags (`routes/institutionAdmin.js`'s existing roles route).

Deliberately left OUT, same "reduce vs. grant exposure" instinct as the
student-status guard: read-only queue/list routes, and course-creation
approval/rejection was considered but is lower appeal-relevance than
the results/transcript/admission/graduation chain — can be added later
if it turns out to matter.

**Query/view**: `GET /institution-admin/audit-log` (Institution
Coordinator only, same gate as the rest of that router) — optional
filters (matric number, actor role, action, entity type, date range),
AND'd together, paginated, newest first. Client: a new "Audit log"
card on the Institution Admin page, alongside the existing student-
search/status cards, with a search form and Newer/Older paging.

## One-off: reset-keep-admins script (2026-09-27)

Uchay wanted the local dev database wiped clean of test/demo data
("brand new") while keeping platform-admin logins intact, ahead of
onboarding a real institution. New: `server/src/db/resetKeepPlatformAdmins.js`
(`npm run reset-keep-admins -- --yes` from `server/`), NOT wired into
any lifecycle hook or scheduled job — one-off, run by hand only, and
it refuses to do anything at all without an explicit `--yes` flag.

**How it avoids enumerating every table by hand**: every institution-
scoped table in schema.sql references `institutions(id) ON DELETE
CASCADE`, directly or transitively (confirmed all ~23 direct
`institution_id` FKs use CASCADE, and everything else cascades down
through THOSE tables) — so deleting an institution row deletes
literally everything under it in one statement. The only thing that
would otherwise cascade away along with its institution is that
institution's own examiner rows (`examiners.institution_id` is also
CASCADE) — including a platform admin's, which is the one thing this
script is meant to preserve.

So the script: reads every `is_platform_admin` examiner row in full,
creates (or reuses, on a re-run) one minimal "holding" institution for
them, re-points those examiner rows at it (their id/email/password/
full_name are untouched — same login as before, just a new
`institution_id`), then deletes every OTHER institution. Refuses to
run if there are zero platform-admin rows to preserve (that would just
be "delete everything with no way back in," almost certainly not
intended). Prints the (credential-redacted) target `DATABASE_URL` and
exactly which institutions it deleted, so the output is itself a
record of what happened.

Scoped to Uchay's own local dev database only — nothing here touches
the deployed/production database, and the script was written, not run
directly, since this session has no connection to her actual database
either way.

## 2026-09-28 — Admission offer link validity is now an institution setting

Was a hardcoded `ACCEPT_TOKEN_VALID_DAYS = 21` constant in
`routes/admission.js`. Different institutions run different response
windows for admission offers, so this is now `institutions.admission_offer_validity_days`
(INTEGER NOT NULL DEFAULT 21, CHECK between 1 and 180) — same
single-holder-column, Institution-Coordinator-editable pattern already
used for `carryover_cgpa_policy`.

- `schema.sql`: new column + check constraint, default 21 so an
  institution that never touches this setting sees no behavior change.
- `institutionAdmin.js`: `GET`/`PATCH /institution-admin/settings` now
  read/write `admissionOfferValidityDays`.
- `admission.js`: batch-approve's institution join now also selects
  `admission_offer_validity_days`; the token expiry and both offer-email
  bodies (text + html) use that per-institution value instead of the
  constant. Read per-batch (not module-level), since it can differ
  institution to institution and change at any time.
- `InstitutionAdmin.jsx`: new "Admission offer link validity (days)"
  field on the institution settings card.

Answered separately, not changed: the offer letter and email currently
say only "pay the prescribed admission fee, confirmed by the Accounts
office" — no fee amount and no bank account/reference-number details
are in the letter today. Adding those would need new institution-level
settings (bank name, account number, a fee amount — likely varying by
programme/session) that don't exist yet; flagged to Uchay rather than
guessing at the shape and building it unasked.

## 2026-09-28 — Admission fee amount + bank details on the offer letter

Confirmed with Uchay: flat fee institution-wide (not per-programme), one
shared bank account (not per-department), payment reference
auto-generated per candidate.

- `schema.sql`: `institutions.admission_fee_amount` (NUMERIC, nullable),
  `admission_fee_currency` (default `'NGN'`), `admission_bank_name`,
  `admission_bank_account_name`, `admission_bank_account_number` — all
  nullable so an institution that hasn't set these yet keeps the
  original generic "confirmed by the Accounts office" wording (both in
  the PDF and the email) rather than being blocked on a setting nobody's
  configured.
- `admission.js`: new `admissionPaymentCode(candidateId)` — derived
  deterministically from the candidate's own id (`ADM-<first 8 hex
  chars, uppercased>`), not a stored/random token, so it's stable
  without needing a new column or a generation step. Exposed on every
  candidate response as `paymentCode`. Batch-approve now reads the fee/
  bank columns alongside the existing letterhead/signature ones and
  passes them into both the PDF and the email body; both fall back to
  the old generic wording when `admission_fee_amount` is null.
- `offerLetter.js`: new optional params (`feeAmount`, `feeCurrency`,
  `bankName`, `bankAccountName`, `bankAccountNumber`, `paymentCode`) —
  draws a "PAYMENT DETAILS" block only when a fee amount is set.
- `institutionAdmin.js`: settings GET/PATCH now also read/write the fee/
  bank fields.
- `InstitutionAdmin.jsx`: new fee-amount/currency/bank fields on the
  settings card.
- `Accounts.jsx`: candidate row now shows the same payment code so
  Accounts can match an incoming transfer to the right person before
  confirming. Also fixed a pre-existing bug in the same block —
  `c.full_name` (snake_case) never matched the API's `fullName`
  (camelCase), so the candidate's name was silently rendering blank on
  this screen; noticed while adding the line right next to it.

Not yet addressed, flagged back to Uchay rather than assumed: the offer
letter is currently signed by the **Registrar** (`registrar_signature_key`),
not the VC — she asked specifically about a VC signature, which needs a
decision (VC instead of Registrar, or both signing the same letter)
before it's built, since dual-signature is a layout change, not just a
data change.

## 2026-09-28 — School fees: second payment stage, after acceptance fee, before HOD

Uchay flagged a real gap: the pipeline only had one payment flag
(`payment_confirmed`), used for the admission acceptance fee, and
nothing modeled the actual requirement — pay the acceptance fee, THEN
pay full school fees, and only then does the candidate reach the HOD
desk. Confirmed: school fees vary by department/level (not flat),
confirmed by the same Accounts office, tracked as two fully separate
steps (not merged into one bigger fee).

- `schema.sql`: new `school_fee_schedule` table (institution_id,
  department_id, level, amount — UNIQUE per department+level), plus
  `admission_candidates.school_fees_confirmed` /
  `school_fees_reference` / `school_fees_confirmed_by` /
  `school_fees_confirmed_at` — a second, independent set of columns
  alongside the existing acceptance-fee ones, not a repurposing of them,
  so both stay separately reportable in the audit log. Updated the
  table's own status-flow comment to say both flags are required.
- `admission.js`:
  - The Registrar's forward-to-HOD route now requires
    `payment_confirmed = true AND school_fees_confirmed = true` (was
    just the first).
  - New `PATCH /accounts/admission/candidates/:id/school-fees` —
    mirrors the existing payment-confirm route, but refuses to confirm
    `paid: true` unless the acceptance fee is already confirmed
    ("Confirm the admission acceptance fee before confirming school
    fees.") — enforces the ordering server-side, not just in the UI.
  - `GET /accounts/admission/candidates` now also joins
    `school_fee_schedule` on the candidate's own department+level, so
    Accounts sees the expected amount.
  - Batch-approve now fetches the department's fee schedule once per
    batch and looks up each candidate's own school fee by their level,
    passing it into both the PDF and the email.
- `offerLetter.js`: new `schoolFeeAmount` param — the letter now lists
  three steps (accept → acceptance fee → school fees, explicitly "pay
  only AFTER your acceptance fee clears") instead of two, and the
  payment-details block includes the school-fee amount when set.
- `institutionAdmin.js`: new `GET`/`PUT /institution-admin/school-fees`
  — same delete-and-reinsert-the-whole-set shape as the grading bands/
  classifications routes; validates each row against the institution's
  own departments.
- `InstitutionAdmin.jsx`: new "School-fee schedule" card — department
  select + level + amount rows, same UI shape as the per-programme
  graduation-requirement overrides.
- `Accounts.jsx`: candidate row now shows two sequential steps —
  acceptance fee first, school fees second (its input/button disabled
  until the first is confirmed, matching the server-side gate).
- `Registrar.jsx`: fixed the "ready to forward" candidate filter, which
  only checked `paymentConfirmed` — now also requires
  `schoolFeesConfirmed`, matching the server's actual gate. Without this
  fix the Registrar's UI would have offered to forward candidates the
  server would then correctly reject.

Regenerated the sample admission-offer-letter PDF sent earlier so it now
shows all three steps (acceptance fee, then school fees, then HOD/matric).

## 2026-09-28 — Candidate fees view (the emailed link now leads to Fees)

Uchay's point: the student/candidate side of the app had no fees view at
all — everything fee-related only ever appeared in the emailed PDF/email
text, nothing live in the app. She asked for the emailed link to lead to
a "fees icon," explicitly without requiring login, since a candidate has
no matric number/account yet — and explicitly NOT opening any other
student-portal capability (no course registration, no lectures, no
scores).

Deliberately did NOT route this into the real, authenticated student
portal (`routes/studentPortal.js` / `StudentPortal.jsx`) — that requires
a matric number this person doesn't have yet, and building a "logged-in
but crippled" student session would be a bigger, riskier change than
necessary. Instead, extended the SAME public, token-scoped page the
candidate already lands on (`AcceptOffer.jsx`, backed by
`GET /admission/offer/:token`) — it already had no login by construction
(possessing the token IS the authentication), so this "can't reach
anything else" requirement was already true structurally, not just by
convention; the fees view is just new content on that same page, not a
new access surface.

- `admission.js`: `GET /admission/offer/:token` now also selects and
  returns the acceptance-fee amount/currency, the candidate's own
  expected school-fee amount (joined from `school_fee_schedule` by their
  department + level), the bank details, the auto-generated payment
  code, and both fee flags' confirmed/confirmed-at state — all read-only,
  nothing this route can be used to change.
- `AcceptOffer.jsx`: now a two-tab page — "Fees" (the default, per
  Uchay's request that the link lead straight there) and "Offer" (the
  existing accept-and-upload step, one click away). The Fees tab shows
  both payment steps in order with live confirmed/awaiting status,
  matching the same step-by-step wording as the letter/email. Before the
  candidate has accepted, the Fees tab just points them at the Offer tab
  first — there's nothing to pay against yet. After both fees are
  confirmed, it tells them to watch for the matric-number welcome email
  and sign in with it for the rest of the portal — the explicit,
  in-product line drawn between "candidate" and "student."

## 2026-09-28 — Offer letter now also carries the institution stamp

Confirmed: Registrar signs (no change from earlier today), and the
letter should also use the institution's uploaded stamp — previously
the stamp asset was wired only into the transcript PDF, never
referenced anywhere in the offer-letter path at all.

- `offerLetter.js`: new `stampBuffer` param, drawn beside the signature
  block (right margin, vertically anchored to the "Yours faithfully,"
  line) rather than below it — the usual look of a stamped physical
  letter. Footer disclaimer now has three states: signature+stamp both
  present, signature only (previous behavior), or neither.
- `admission.js`: batch-approve now also fetches `stamp_key` alongside
  the letterhead/registrar-signature images (same fetch-once-per-batch
  pattern) and passes it through.

Nothing to configure — this uses whichever stamp image is already
uploaded at Institution admin → Branding ("Official stamp"); an
institution that hasn't uploaded one just keeps the no-stamp fallback
wording, same graceful-degradation pattern as letterhead/signature.

## 2026-09-28 — Returning students: department/level tracking + Fees tab

Uchay's ask: show returning (already-matriculated) students their school
fees and bank account details, scoped to their own department/level —
same fee schedule the admissions side already uses.

Real gap found first: a student's department and current level weren't
tracked as stable facts anywhere. Department only ever existed
per-course (`courses.department_id`) and level only per-registration
(`course_roster.level`, which can even differ per course — a 300L
student sitting a 200L elective). Fixed with the minimum needed now,
confirmed with Uchay as an explicit interim step ahead of a bigger,
separately-scoped bulk-promotion feature (HOD-set eligibility criteria —
min CGPA + max carried-over courses + per-student override list — plus
automatic "Carryover" flagging of failed courses at registration; NOT
built yet, tracked as a follow-up):

- `schema.sql`: `students.department_id` / `current_level` — set once at
  HOD-approval (from the admitted candidate's own department/level),
  manually editable afterwards. The bulk-promotion feature, when built,
  will update `current_level` in bulk instead of this manual path.
- `hod.js`: admission-approval's `INSERT INTO students` now carries the
  candidate's department_id/level over onto the new student row.
- `institutionAdmin.js`: student search now returns department/level;
  new `PATCH /institution-admin/students/:id/academic-standing` to
  correct or advance them (Institution-Coordinator-only, same tier as
  the exemption/status routes next to it).
- `semesterRegistration.js`: new `loadStudentFees()` — joins the
  student's own department+level against `school_fee_schedule` (same
  table admissions uses) plus the institution's bank details (same
  shared account as the admission fee — one account institution-wide,
  not a second one for continuing students). New `semesterFeeCode()` —
  same "deterministic, derived from the row's own ids, no extra column"
  pattern as admission's `admissionPaymentCode`, keyed on
  (student, session, term) since a returning student pays every term, not
  once. Wired into the existing
  `GET /student/semester-registration/current` response as a new `fees`
  field — no new route needed.
- `InstitutionAdmin.jsx`: new "Student department & level" card next to
  the existing exemption/status ones.
- `StudentPortal.jsx`: new **Fees** tab (Uchay's explicit choice over
  folding it into the existing Courses tab) — shows the fee amount, bank
  details, and payment reference at the top, with the semester-
  registration request/receipt-upload flow moved here from the Courses
  tab (it's a fee-related action, so it belongs with the rest of Fees,
  not buried above the course list). The Courses tab now just points at
  "Fees" when registration isn't confirmed yet, instead of duplicating
  the whole card.

## 2026-09-28 — Bulk promotion: HOD-set criteria, per-student overrides, automatic carryover flagging

The follow-up feature flagged in the department/level-tracking entry
above, now built (confirmed with Uchay: "Min CGPA + max failed courses +
department override list" for criteria; "Auto-flagged as 'Carryover' in
their available-to-register list" for display). Reuses `lib/grading.js`'s
existing `outstandingCarryOvers(institutionId, matricNumber)` — already
built for the HOD's carry-over view — for both eligibility-checking and
flagging, so no new grade-tracking table was needed.

- `schema.sql`: `departments.promotion_min_cgpa` /
  `promotion_max_carried_courses` — both nullable; an unset one just
  isn't checked, same "optional until configured" convention as
  graduation requirements. New `promotion_overrides` table
  (`department_id`, `student_id`, `decision` in `promote`/`hold`, `note`)
  — one row per (department, student), an override always wins over the
  computed check, re-setting it replaces the old row rather than
  stacking.
- `hod.js`: new HOD-of-department-only routes (same `head_examiner_id`
  check as every other route in this file) —
  `GET`/`PATCH .../promotion-criteria`,
  `GET .../promotion-preview?fromLevel=`, `POST`/`DELETE
  .../promotion-overrides[/:studentId]`, `POST .../promote`
  (`{fromLevel, toLevel}`). A shared `evaluatePromotion()` helper computes
  {cgpa, carriedOverCourses, override, eligible, reason} and is called
  fresh by both the preview (read-only) and the promote action itself —
  the promote step never trusts a stale preview a browser tab might have
  open. Promoting updates `students.current_level` only for students who
  come out eligible at that moment; held students are left untouched.
  Both outcomes are logged per-student via `recordActivity`
  (`student.promoted` / `student.promotion_held`), same as every other
  mutating action in this app.
- `studentPortal.js`: `GET /student/courses` now also computes the
  student's outstanding carry-overs and adds `isCarryover` to any
  not-yet-registered course that matches — the course coordinator never
  has to recreate anything; the same existing course row just reappears
  flagged in the student's own list once they're promoted.
- `examinerApi.js` / `Hod.jsx`: new "Bulk promotion" card per department
  — set/clear criteria, run a from-level preview showing each student's
  CGPA, carried-over courses, computed eligibility + reason, an
  override control (force promote / force hold, with an optional note),
  and a "Promote eligible students" button that runs the actual bulk
  update and reports who was promoted vs. held and why.
- `StudentPortal.jsx`: a flagged course in "Available to register" now
  shows a small "Carryover" badge and a one-line explanation.

## 2026-09-28 — Examiner → Staff rename (platform-wide)

The platform outgrew "examiner" as the umbrella term for institution
personnel a while ago — Registrar, HOD, Dean, Accounts, Exams & Records,
Institution Coordinator, and course lecturers/coordinators were all
"examiners" under the hood even though most of them never touch an exam.
Confirmed with Uchay: rename it everywhere, including the database, as a
clean cut (not an aliased transition) — acceptable disruption since this
is still an early-stage deployment, and everyone signed in just logs back
in once.

**Scope**: every code identifier, route, file name, and DB table/column
whose name literally contained "examiner" was renamed to "staff", across
~80 files (server, client, README/DEPLOYMENT/PLATFORM_BLUEPRINT — not
this file, which stays a historical log in the terminology of the day
it was written).

- **DB**: `examiners` → `staff`; every column whose OWN name carried
  "examiner" (`examiner_id`, `head_examiner_id`, `dean_examiner_id`,
  `accounts_head_examiner_id`, `raised_by_examiner_id`,
  `resolved_by_examiner_id`, `actor_examiner_id`) → the `staff_id`-shaped
  equivalent. A plain FK column that only *referenced* `examiners(id)`
  (`coordinator_id`, `created_by`, `graded_by`, etc.) needed no rename —
  Postgres tracks foreign keys by object id, not by name, so the table
  rename alone kept those working. Two columns store 'examiner'/'student'
  as a literal discriminator VALUE, not just an identifier
  (`chat_reads.reader_kind`, `lecture_chat_messages`/
  `exam_session_chat_messages.sender_kind`) — existing rows are updated
  in place and their CHECK constraints dropped/recreated, with the old
  constraint's actual name found dynamically via `pg_constraint` rather
  than assumed, since Postgres' default naming for an inline/table-level
  CHECK isn't guaranteed. All of this lives in a guarded one-time
  migration block at the top of `schema.sql`: every step checks
  `information_schema` first, so a fresh database (which never had
  `examiners` at all) skips the whole block and just gets `staff` created
  directly by the ordinary schema below it, while an existing deployment
  gets migrated in place. Verified against both a fresh database and a
  simulated pre-rename one (seeded with a staff row, a `chat_reads` row,
  and a `lecture_chat_messages` row), including re-running the migration
  twice on each to confirm idempotency — all clean, no errors, data and
  constraints intact.
- **Server**: `routes/examiner.js` → `routes/staff.js`; `requireExaminer`
  → `requireStaff`; `req.examiner`/`examinerId` → `req.staff`/`staffId`;
  every `/examiner/*` route → `/staff/*`. `lib/staffGuard.js`'s
  "non-academic officer" concept and `lib/staffDm.js`'s inter-staff
  direct messages already used "staff" for this same broad group before
  today, so this rename actually resolves a pre-existing terminology
  mismatch rather than creating one.
- **Client**: `lib/examinerApi.js` → `lib/staffApi.js`;
  `components/ExaminerNav.jsx` → `StaffNav.jsx`;
  `pages/ExaminerLogin/ExaminerRegister/ExaminerDashboard.jsx` →
  `StaffLogin/StaffRegister/StaffDashboard.jsx` (+ its `.css`); every
  `/examiner/*` client route → `/staff/*`. `InstitutionAdmin.jsx` had two
  separate local variables that both said "examiner" before this (the
  logged-in user, and the institution's full personnel list) — a blind
  rename would have collided them into one `staff` name; the list stayed
  distinct as `staffList`/`setStaffList`, caught by running an esbuild
  check on every single touched file before delivery, not just the
  handful that seemed likely to need it.
- **Accepted trade-off**: existing `audit_log` rows with
  `entity_type = 'examiner'` (a free-text label, no CHECK constraint) are
  left as historical text rather than rewritten — cosmetic only, nothing
  reads/filters on that value, and audit log entries are a record of what
  happened at the time, same reasoning as leaving `DECISIONS.md`'s past
  entries alone.
- **Deploy note**: this is a breaking change for anyone currently signed
  in — old JWTs are shaped for `examinerId` and old clients call
  `/examiner/*`, neither of which the new server recognizes. Deploy
  server and client together; everyone just signs back in.

## 2026-09-28 — Notifications: cross-app unread bell

Every chat surface (staff DMs, course chat, exam co-invigilator chat,
exam-session/student chat, lecture chat) already tracked its own unread
state via `chat_reads` and showed an inline dot on its own page — but
that meant only finding out about a new message while already sitting on
that specific page. Confirmed with Uchay: a single notification, visible
on every staff dashboard, that appears without needing a refresh and
navigates straight to the right chat when clicked.

- **Mark-read on send, fixed first**: none of the five chat surfaces
  previously marked a thread read when YOU sent the last message in it —
  only reading did. That was a harmless quirk while unread was just a
  quiet dot on one page, but it would have made the new bell light up
  for staff's own outgoing messages the moment they navigated away.
  Fixed at the source (`staffDm.js`, `courses.js`, `staff.js`'s two chat
  send routes, and the lecture-chat WS handler in `signaling.js`) rather
  than special-cased in the new aggregator, so every existing inline dot
  benefits too.
- **Lecture chat's unread tracking, wired up for the first time**:
  `lectureChatThreadKey()` existed in `lib/chatReads.js` but was never
  actually called — lecture chat had no unread tracking at all before
  this. Added `markThreadRead` to its read side (`GET
  /staff/lectures/:id/chat`) and its send side (the WS `lecture-chat`
  handler), so it's now a first-class citizen alongside the other four.
- **`GET /staff/notifications`** (routes/staff.js): aggregates all five
  surfaces using the exact same "latest message vs. chat_reads" check
  each page's own inline dot already does, batched per surface rather
  than N+1. Returns one flat, newest-first list, each item carrying
  enough to render a preview and a client-side `link` straight back to
  that specific chat.
- **`NotificationBell.jsx`**: lives inside `StaffNav.jsx` (so it appears
  on every staff dashboard with no per-page wiring), polling every 8s —
  deliberately polled, not WebSocket-pushed, matching every other "live"
  surface in this app (chat itself, the monitoring roster, the alert
  feed all already poll). Clicking an item navigates to its `link` and
  closes the dropdown.
- **Deep-linking**: `StaffMessages.jsx` reads `?contact=`,
  `Courses.jsx` reads `?courseChat=`, `StaffDashboard.jsx` reads
  `?examChat=` and `?sessionChat=` (the latter waits on the roster
  loading, since the chat modal needs the student's name) — each wins
  over that page's own "just pick the first one" default. Lecture chat
  needed no new param: `/staff/classroom/live/:lectureId` was already
  URL-addressable.
- **Known trade-off**: `Courses.jsx`'s and `StaffDashboard.jsx`'s exam
  deep-link only takes effect on that page's initial load (their data
  fetch is a mount-only effect) — clicking a second course/exam
  notification while already sitting on that same page won't jump again
  without a reload. `StaffMessages.jsx`'s `?contact=` deep link doesn't
  have this limitation. Not fixed here to avoid restructuring those
  pages' existing fetch-on-mount effects; worth revisiting if it comes
  up in practice.

## 2026-09-28 — Varsitor rename + real homepage

**What changed**: the platform is renamed from Invigil to **Varsitor**
(Uchay's choice), and "/" is a real landing page instead of the exam-code
entry screen.

**Rename scope**: every user-facing and internal reference to "Invigil"
became "Varsitor" — page title, `Brand.jsx`, README/DEPLOYMENT/
PLATFORM_BLUEPRINT.md, error copy, console log banner, `server/package.json`
name, localStorage/sessionStorage key prefixes (`staffApi.js`,
`studentApi.js`, `DeviceCheck.jsx`'s camera-choice key,
`StudentSessionChat.jsx`'s seen-message key, `offlineQueue.js`'s queue
key), the dev-only insecure JWT secret fallback string in `auth.js`/
`signaling.js`/`index.js`, and the demo/platform-admin seed credentials in
`seed.js` (`platformadmin@invigil.app` → `platformadmin@varsitor.app`,
password strings too — safe to change because `seed.js` unconditionally
deletes and re-creates the whole DUFUHS demo institution, including the
platform-admin row tied to it by FK, on every run; it's a demo reseed
script, never something run against a real populated deployment).

Did **not** touch: any occurrence of "invigilator" (the course-level
role/permission — `course_invigilators`, `InvigilatorSessionChat.jsx`,
`listInvigilators`/`addInvigilator` etc.) — that's a different word with
a different, still-accurate meaning (a specific person watching a
specific exam session), not the platform's own name, and treating it as
part of the brand-name rename would have silently mangled a real English
word and a real DB/route concept. Same reasoning as keeping
"examiner"/"staff" and "invigilator" as two separate vocabularies in the
earlier rename. Used `invigil(?!at)` (case-insensitive, applied file by
file, output diffed before writing) rather than a whole-word `\binvigil\b`
regex, specifically because `\b` doesn't fire before an underscore or
colon (`invigil_student_token`, `invigil:camera:`) — those needed
renaming too, and only the `(?!at)` negative lookahead correctly excludes
"invigilat-" (invigilator/invigilation/invigilate) while still catching
every real brand-name occurrence, including inside identifiers.

Left alone on purpose: **this history file** — old entries above still
say "Invigil" where that was the accurate name at the time; per the
append-only convention, history isn't rewritten retroactively even for a
rename. `server/.env` (local secrets, never delivered/committed) also
untouched — if Uchay wants her local Postgres role/db renamed from
`invigil`/`invigil_test` to match, that's a manual step on her machine,
not something a file delivery can do for her.

**Logo**: new mark is an eye whose iris splits into a single vertical
"page" line — keeps the watching-eye idea from the old Invigil mark
(still proctors exams) while reading as an open book (now also teaches,
grades, and administrates). Applied to `Brand.jsx` and `favicon.svg`
using the app's *existing* CSS tokens (`--signal`, `--paper`) rather than
inventing new colors, and using the existing `--serif` (Spectral) for the
wordmark rather than introducing a new typeface — consistency with what
was already there took priority over the separate showcase artifact's
one-off Fraunces/brass palette, which was just for picking the concept.

**Homepage**: "/" was the exam-code entry screen (`Join.jsx`) — fine for
a single-purpose proctoring tool, wrong once the platform also does live
classrooms, grading, and academic admin, since it hid the real staff/
student sign-in behind a small text link and undersold everything else.
Exam-code entry moved to `/join` (new route in `App.jsx`); the direct
staff-shared link `/j/:linkedCode` is untouched and still skips straight
to `Join` without the new homepage in between, so students who click a
link they were sent see no change at all. `/` (new `Home.jsx` +
`Home.css`) is deliberately light — no fake testimonials or client logos
given there's realistically no cold/anonymous traffic yet (see
discussion with Uchay) — just: brand, a one-line pitch, two primary CTAs
(staff/institution sign-in, student sign-in), the join-by-code path as a
secondary link, and a features grid naming what's actually built (live
classroom + unlimited/infinite whiteboard, exam proctoring, AI-assisted
grading, academic admin by role, student portal, cross-app
notifications) — each claim checked against real code (e.g. the
whiteboard's infinite-scroll board in `Whiteboard.jsx`) rather than
written as generic marketing copy.

**Caught while wiring the new route**: `Submitted.jsx`'s auto-return-to-
join-screen behavior (a shared exam workstation hands itself back after
`RETURN_DELAY_S` seconds) hardcoded `"/"` as the non-portal return target
— which, after this change, would have dumped a student back on the
marketing homepage instead of the join screen. Fixed to `"/join"`. Found
by grepping for other `"/"` references before considering the route
change done, not reported by Uchay.

## 2026-09-28 — Forgot password: staff + student portal

Both staff and student accounts could get permanently locked out (no
"admin resets your password for you" flow exists, and platform admin
managing every institution's forgotten passwords by hand doesn't scale),
so this adds self-service reset for both.

**Token scheme**: reused the same pattern as the admission-invite flow in
`routes/admission.js` rather than inventing a second one — a random
`crypto.randomBytes(24).toString("hex")` token stored directly on the
account row (`reset_token` + `reset_token_expires_at`, both nullable),
not in a separate tokens table. Requesting a new link simply overwrites
whatever token was already there, so there's no stale-token cleanup job
to build or forget to run. Tokens expire after 1 hour
(`RESET_TOKEN_TTL_MS`). A unique partial index
(`WHERE reset_token IS NOT NULL`) keeps token lookup fast without
indexing the (mostly-null) column for every account.

**Schema change is additive-only**: `ALTER TABLE ... ADD COLUMN IF NOT
EXISTS` on both `staff` and `students`, appended to the end of
`schema.sql` rather than edited into the original `CREATE TABLE`
statements — same reasoning as every other guarded migration block in
this file: a fresh install just gets the columns from the start, an
existing deployment picks them up in place, and the guard makes re-
running the whole file safe either way.

**Email enumeration**: `/auth/forgot-password` and
`/student/forgot-password` always return the same generic message no
matter what — unknown email/matric, no email on file for that student,
or a student who was never given a portal password at all are all
indistinguishable from outside. The actual email is only sent when there
really is somewhere to send it.

**Students specifically**: identified by `institutionShortName` +
`matricNumber` (same as login — students don't sign in with email), and
only emailed a reset link if the record has *both* a `password_hash`
(has actually registered a portal account) *and* an `email` on file.
Matches the roster-claim model already used for student registration.

**Delivery**: reused the existing `lib/mailer.js` (`nodemailer`, soft-
fails to a console warning if `SMTP_*` env vars aren't set — same
behavior admission-invite emails already have) rather than adding a
second mail path. Reset-link URLs are built server-side from `CLIENT_URL`
(falling back to the existing `CORS_ORIGIN` if unset).

**On success**: `/auth/reset-password` and `/student/reset-password`
hash the new password, clear the token, and immediately sign the user in
with a fresh JWT (same as login) rather than just showing "success, now
go log in" — one less step for someone who just proved account
ownership.

New client pages: `StaffForgotPassword.jsx`, `StaffResetPassword.jsx`,
`StudentForgotPassword.jsx`, `StudentResetPassword.jsx` (all under
`Onboarding.css`, matching the existing login/register look). "Forgot
password?" links added to `StaffLogin.jsx` and `StudentLogin.jsx` (student
version only shown in login mode, not register mode — registering is a
different problem than a forgotten password).

## 2026-09-28 — Remember me: identifiers only, never the password

Uchay asked for both students and staff to be able to save sign-in
details — including the password — so they don't have to retype
everything each time on a device they use regularly.

Storing the password itself in `localStorage` was deliberately not built
that way: anything in `localStorage` is plain text, readable by any
script running on the page and by anyone who opens dev tools on a shared
or public computer — a real downgrade from how the app currently handles
passwords (hashed server-side, never persisted client-side at all).

Instead, "remember me" only stores the non-secret parts needed to
pre-fill the form: for students, `institutionShortName` + `matricNumber`
(`varsitor_student_remember`); for staff, `email`
(`varsitor_staff_remember`). The password field itself is always left
blank and empty on page load. The actual password remembering is handed
off to the browser's own native password manager instead, which is what
the screenshot Uchay sent already showed working (Chrome offering to
save/fill the password) — it just needed the right `autoComplete` hints
to engage reliably: student institution field `"off"` → `"organization"`,
student matric field `"off"` → `"username"` (staff fields already had
`"username"`/`"current-password"` set correctly, so those didn't change).

Checkbox defaults to whatever was last chosen (checked if a remembered
value exists in storage, unchecked otherwise) and is only shown in login
mode, not registration.

## 2026-09-28 — Pilot institution onboarding: template + batch script

Uchay needs to onboard a real pilot department without clicking through
the UI by hand for every staff member, course, and student — she wants
to hand the institution a template, get their data back, and create it
all at once, in batches as data arrives ("batches should add up").

**Direct-to-Postgres, not HTTP**: the API has no route for an admin to
bulk-create staff (every staff member must self-register their own
password) or to directly create a `students` row with a chosen matric
number (that only ever happens through the full admission pipeline, or
lazily on first exam/lecture join). Scripting a chain of HTTP calls as
different logged-in roles would also require a working login for
accounts that don't exist yet. So `server/src/db/onboardInstitution.js`
writes straight to Postgres, the same way `seed.js` already does, rather
than going through the app's own routes.

**Staff passwords**: every staff row the script creates gets a random,
never-distributed temp password (staff.password_hash is NOT NULL, so
something has to be there) — the real hand-off is that each person uses
"Forgot password?" with their own email once their account exists. New
accounts get written to `onboarding-report.csv` in the run's folder for
Uchay's own record-keeping only.

**Batching is upsert-based, not transactional-per-run**: every table
this script touches is upserted on the same natural key the schema
itself enforces uniqueness on (institution short_name, staff email,
faculty/department short_code, course `(institution_id, code,
academic_session_id)` — note the *actual* current unique constraint,
not the original two-column one that migration `courses_institution_id_
code_academic_session_id_key` superseded — student `(institution_id,
matric_number)`, roster `(course_id, matric_number)`). Every one of the
13 template files is optional and independently droppable into a later
batch; nothing is ever deleted (except grading bands/degree
classifications, which intentionally do a full delete-and-reinsert each
time their file is present, matching the app's own PUT-replaces-the-
whole-set behavior for those two settings). The one caveat: if the same
row appears in two batches with different values, whichever batch runs
**last** wins — documented in `ONBOARDING.md`.

**Scope, deliberately**: only institution/faculty/department/programme/
academic-session/settings/staff/course/student+roster data. No exams,
lectures, grades, chat, or any other activity data is ever seeded — a
freshly onboarded institution should look exactly like a real one that
just went live, with real people and a completely blank history.

Verified against a real local Postgres test database (fresh `schema.sql`
apply, then two separate onboarding batches: an initial full batch, and
a second batch containing only new/changed `students.csv` rows) —
confirmed no duplicate rows on re-running the same batch twice, confirmed
a later batch's changes stick and an earlier batch's re-run doesn't
resurrect stale values for rows the later batch already touched, and
confirmed grading bands/classifications replace cleanly rather than
accumulating.

New file: `server/src/db/onboardInstitution.js`. New script:
`npm run onboard -- --institution <SHORT_NAME> <folder>`. New template:
`onboarding-template/` (13 example CSVs, Kingsford data, delivered
zipped) plus `ONBOARDING.md` explaining what to ask the institution for
and how batching works.

## 2026-09-28 — Student-visible level and department

`students.current_level` and `students.department_id` already existed
(set by staff — HOD bulk-promotion, Institution Admin's student search,
or the onboarding script) but nothing on the student-facing side ever
read or displayed either one — a student had no way to see their own
level or department anywhere in their own portal, even though staff
could see and set it. Uchay caught this while reviewing the onboarding
template's new `current_level`/`department_short_code` columns.

Added both to the student session payload (`studentPayload()` in
`routes/studentAuth.js`, now used consistently by register/login/reset-
password, each of which needed a `LEFT JOIN departments` added to
actually have the department name available — previously only login's
`SELECT *` and register's post-write row were used raw, neither of
which carried a department name). Surfaced in the student portal header
(`StudentPortal.jsx`) next to the existing name/matric-number line —
e.g. "Chinedu Okafor · KFU/2025/CSC/001 · 300 Level · Computer Science"
— appearing only when set (both fields are nullable, so a student
nobody has assigned a level/department to yet just doesn't show that
part of the line).

This is a live read, not a snapshot taken at registration: whenever
current_level changes later (an HOD running bulk promotion at session
end, a manual correction, a later onboarding-script batch), the student
sees the updated value on their next login — nothing about this feature
caches or freezes it at account-creation time.

Verified against a real Postgres database: ran the onboarding script to
create a student with `current_level = 300` and `department = CSC`,
then hit `POST /student/register` and `POST /student/login` directly
against a running server — both responses carried `currentLevel: 300`
and `departmentName: "Computer Science"` correctly.

## 2026-09-28 — Homepage: marketing, pricing, demo requests

The homepage (`Home.jsx`) was a plain feature list — fine when the only
people landing on it already knew what Varsitor was. Once the platform
started being pitched to institutions directly (see the institutional
pitch deck built the same day), the homepage needed to actually sell:
the adoption-stages story from the pitch deck, real pricing, and a way
for a visitor to ask for a demo without already knowing a contact
email by heart.

**Sections added**, in order: hero (existing, unchanged), features
(existing six, plus a new "Co-lecturing and co-grading" tile matching
the pitch deck's addition), "Adopt it in stages" (Stage 1/2/3, lifted
directly from the pitch deck so the same story is told everywhere),
Subscription/pricing (three tiers: Pilot/free, Standard/$1,800 per
year, Enterprise/custom), a working "Request a demo" form, and a
Contact section (email, phone, address — the real details, not
placeholders).

**Pricing is anchored in USD** deliberately, even though invoicing an
individual institution can still happen in Naira or any other currency
— USD reads as more credible to the platform's target buyers
(international institutions, not just Nigerian ones), and the website
number is just an anchor for negotiation, not a live checkout. Billing
itself is still fully manual/offline (see "Institution billing" above)
— nothing about this page's pricing touches `billing_status` or
creates any kind of automated subscription.

**Demo request → real email, no new database table.** A demo request
isn't part of the academic domain this app otherwise models (it's not
a student, a course, a staff member), so rather than adding a table +
admin view for something that only needs to reach one inbox,
`POST /api/demo-request` (new, public, no auth — `routes/demoRequest.js`)
just emails the submission via the same `mailer.js` used everywhere
else (registration reminders, forgot-password), to a `CONTACT_EMAIL`
constant (overridable via `DEMO_REQUEST_EMAIL` env if the contact
address ever changes without a redeploy). `mailer.js`'s `sendMail` grew
an optional `replyTo` param for this — the email arrives from our own
`SMTP_FROM` address, but replying goes straight to the actual visitor,
not back to ourselves. Since SMTP (Brevo) is already configured on
Render from the same day's registration-reminders setup, this needed
**no new environment variables** to work in production.

**Honeypot, not a CAPTCHA.** A hidden `website` field (invisible to a
real visitor via CSS, `tabIndex={-1}`, no label a screen reader would
announce meaningfully as required) catches basic bots that fill every
input on a form — a submission with that field non-empty returns
`{ok:true}` same as a real success, so a scraper gets no signal that
it was rejected. Deliberately not a full CAPTCHA/rate-limit setup,
which would be overkill for a low-traffic B2B contact form and adds
friction for real visitors.

Verified live: booted the server locally and hit `POST
/api/demo-request` directly — a valid submission with no local SMTP
configured correctly soft-fails with a 503 and a clear message (same
shape as every other mailer.js caller), a submission missing
name/email/institution returns 400, and a submission with the
honeypot field filled returns `{ok:true}` without attempting to send
anything. Confirmed the built page renders correctly (screenshot
review) — pricing tiers, the demo form, and the contact cards all lay
out cleanly with no overflow, and the honeypot field is correctly
invisible.

## 2026-09-29 — University logo + department header

Every department-scoped page header (HOD, Department documents) shows the
department's name beside the Varsitor mark and the University's own logo
on the right, next to the signed-in staff member. The Varsitor mark also
carries the logo, sized up and pulled close to the institution name for
every institution. Upload/replace stays Institution-Coordinator-only
(`ASSET_SLOTS.logo` in `institutionAdmin.js`).

## 2026-09-29 — Department documents

A department's own shared paperwork (`routes/departmentDocuments.js`,
`pages/DepartmentDocuments.jsx`), login-gated to that department's staff,
stored in a private `department-documents` Supabase bucket (created once
by hand, like the other buckets).

## 2026-09-29 — Payments tracker, Account book, audit search

* **Payments tracker** (Accounts): every receipt submitted anywhere on the
  platform in one list, newest first, with a summary by payment type
  (school fees, acceptance, transcripts, verification, admission
  application fee). Sections are collapsible so the page stays short as
  the list grows.
* **Account book** (Accounts): school fees totals by session, department,
  level and programme, plus a since-inception total; searchable by matric
  number or programme; expected amounts come from the fee schedule and
  Accounts can fill in amounts for older records.
* **Audit log search** now matches partial words (ILIKE), so "account",
  "transcript" and "payment" find their entries.
* **Transcript fees**: the Africa and Europe tiers got visible labels.

## 2026-09-29 — Find a student

Institution admin lists students with filters (department, level,
status) and paging, instead of showing nothing until an exact search.
Records with status `applicant` (entrance-test takers, see below) are
excluded here and from every other student list.

## 2026-09-29 — Admissions: applicant portal

Intending students apply at `/apply/<institution short name>` — no
matric number. They register with email + password (email confirmation,
forgot password), see open programmes (degree awarded, duration, 100-level
school fee), and fill one application: names, name on certificate,
country/states (Nigerian states from a list), gender, date of birth,
address, parent/guardian, email, phone, JAMB number + 4 subjects with
scores (Use of English compulsory), WAEC number + 5 compulsory and 2
optional subjects with grades over 1 or 2 sittings, passport photo, WAEC
and JAMB results, birth certificate, application fee reference + receipt.
Submitting assigns an application number (e.g. `KFU/APP/25/0001`), which
is also their exam number. After submitting, the portal shows only four
tabs: **My application, Take test, Results, Admission status**.

Dates of birth are formatted from local date parts (`dateOnly`) — using
`toISOString()` showed the day before.

## 2026-09-29 — Admissions office is a department; its HOD owns every setting

The admissions office is an ordinary department (Monitoring, Question
builder, Grading, Courses) that the Institution Coordinator marks with
**"Make admissions dept"** (`departments.is_admissions`, one per
institution) and gives an HOD like any other. Every admission setting
belongs to that Admissions HOD (`lib/admissionsAccess.js`
`requireAdmissionsHod`): session, closing date, application fee, minimum
WAEC grade, WAEC sittings, university JAMB cut-off, minimum age, entrance
test maximum score, and per programme the degree awarded, accepting
applications, JAMB cut-off, required WAEC/JAMB subjects and the entrance
test pass mark.

The Admissions HOD page (`Hod.jsx`, when the department is the admissions
department) shows only: Admission setup · Programmes & pass marks ·
Entrance tests · Applications for Admission · Create a test paper · Test
papers · Admission staff · Hand off Head of Department (collapsed, at the
bottom). Academic cards (seal, result sheets, results queue, admissions
awaiting approval, carry-over, bulk promotion, programmes, students) are
hidden. The page recognises the admissions department from the
department row itself (`is_admissions`), not only from a separate API
call, and shows a yellow note when a department named "Admissions…"
hasn't been marked yet. Wording on this page: "test paper" for course,
"admission staff" for lecturers.

The admission session dropdown lists the institution's academic sessions
— the Institution Coordinator creates the next session (e.g. 2026/2027)
without making it current.

## 2026-09-29 — Entrance test: one test per programme, automatic scores

A test paper is a course in the admissions department. Each programme is
linked to its own test (`programmes.entrance_exam_id`); a programme
without one uses the default test (`institutions.entrance_exam_id`).
"Add qualifying applicants" puts that programme's eligible,
fee-confirmed applicants on its test's roster under their application
numbers (a `students` row with status `applicant`, kept out of every
student list and student login). Applicants start the test from their
portal into the normal exam room.

Scores flow automatically: marks earned ÷ total marks, scaled to the
institution's maximum, once the attempt is submitted and fully graded
(`lib/entranceScores.js`). A typed or uploaded (CSV/Excel) score — paper
exam or correction — overrides the online one. Results appear to
applicants only after the Admissions HOD ticks "Results released".

Admission staff: the Admissions HOD adds existing staff accounts by email
onto one test paper or all of them, as Invigilator or Question setter &
grader (`course_invigilators`); anyone with no home department gets the
admissions office. People without an account sign up first with their
institution email.

## 2026-09-29 — Eligibility, including the application fee

`lib/admissionEligibility.js` checks: age, JAMB total vs cut-off
(programme's own, else university-wide), required JAMB subjects,
required WAEC subjects at the minimum grade (best across sittings),
number of sittings, and — added the same day — **the application fee
confirmed by Accounts**. Every failed rule is listed as a plain-English
reason.

Accounts sees every applicant's receipt (Admission application fees) and
either **confirms** it or **rejects** it with a reason. A rejected
applicant is emailed, sees the reason in their portal, and uploads a new
receipt there (`POST /applicant/application/fee-receipt`), which returns
them to the Accounts queue. Until confirmed, an applicant is "Not
eligible yet — fee awaiting Accounts" and can't be put on a test or
offered admission.

## 2026-09-29 — Offer admission → Registrar → existing pipeline

Applicants who passed their programme's pass mark are ticked on
Applications for Admission. For the Admissions HOD the button reads
**"Approve → send to Registrar"**; they go into the existing admission
batches, one new batch per department, each candidate carrying its
programme and application (`admission_candidates.programme_id`,
`application_id`). The Registrar's Admission batches shows where each
batch came from ("Admissions office"), a count waiting, and a candidate
list; the existing **"Approve — send offers"** emails the offer letters
and the usual chain follows (acceptance, fees, forward to HOD, matric
number; the new student row gets the programme). Rejecting such a batch
returns its applicants to "undecided". Ineligible, fee-pending,
unscored and below-cut-off applicants are skipped with the reason.
"Not offered" (with undo) closes an application.

Applicant status follows the candidate: "Selected — offer letter being
prepared", then "Offered admission", "offer accepted", "with your
department", "Admitted" (or "Offer withdrawn").

Applications for Admission (Registrar/VC and Admissions HOD) can be
viewed by academic session and by programme ("Applications by
programme": total, eligible, fee pending, awaiting test, passed, below
cut-off, offered, with "Show list").

## 2026-09-29 — Email applicants

Registrar or Admissions HOD writes a subject and message to all
applicants, eligible only, those who passed, those offered, one
programme, or ticked applicants. Emails send in the background
(`application_messages`, `application_message_recipients`), with a
history showing recipients, emailed and failed counts. Every message
also appears in the applicant's portal (Admission status → Messages from
the admissions office), so it isn't lost to spam. With no SMTP set up,
the message still reaches the portal and the page says no email went.

## 2026-09-29 — Question import made atomic

Importing a question set (CSV or Excel) twice at once — e.g. a
double-clicked "Import CSV" — read the same last position and failed on
`UNIQUE (exam_id, position)`, leaving a half-imported set.
`appendQuestions` now validates everything first, then inserts in one
transaction under a per-exam advisory lock; the button is disabled while
importing. Excel files with TRUE/FALSE in the `_correct` columns import
the same as CSV.

## 2026-09-29 — Speed pass

* **Pages load on demand** (`React.lazy` in `App.jsx`): the first
  download fell from ~800 KB to ~310 KB; each page's code loads when it
  is opened.
* **Compressed replies** (`compression` middleware; new server
  dependency — `npm install` once).
* **Signed storage links reused** for 80% of their lifetime and capped
  at 5 seconds (`lib/storage.js`), so repeated pages don't each wait on
  Supabase.
* **Logo served by the platform** (`routes/logo.js`, public
  `GET /api/logo/:institutionId?v=`): fetched from storage once, kept in
  server memory, cached by browsers for a year under a version that
  changes only when the logo is replaced; the page also remembers the
  address. Broken logos are hidden instead of showing alt text. Both
  header logos (beside Varsitor, and top right on department pages) use
  it.
* **Application page**: its lookups run in parallel; after 8 seconds it
  says it's slow, and says so plainly if the server can't be reached.
* Hosting: Supabase is in eu-west-1 (Ireland) and Render in Frankfurt —
  close enough, nothing to move. Render's free plan sleeps after ~15
  idle minutes (30–60 s first load); a paid instance removes that.

## 2026-09-29 — Staff sign-in wording

The staff sign-in page no longer says "Invigilator sign in … to monitor a
live exam" — it is "Staff sign in" for every university office.
Registration reads "Staff registration".

## 2026-10-21 — Simpler admission

Before, admission had three fees in two places, an emailed link as the only
way to accept, two approvals of the same applicants, a manual Registrar
"Forward to HOD", and the HOD issuing the matric number. Now:

1. **Offer.** The Admissions office approves applicants (Applications for
   Admission). The offers go out when the Registrar presses "Approve — send
   offers". When the Registrar or VC ticks the applicants themselves, the
   offers go out at once. Institution admin → Settings → *Offers need the
   Registrar's approval* (default on) — off means the Admissions office's
   approval sends them at once.
2. **Accept and pay in the applicant portal** (Admission status tab):
   download the offer letter, upload it signed, then pay the **acceptance
   fee** and upload its receipt, then the **school fees** and its receipt.
   Candidates uploaded from a list (no portal account) do the same on the
   emailed offer page (`/admission/offer/:token`).
3. **Accounts** sees each receipt, confirms it, or sends it back with a
   reason (the candidate sees the reason and is emailed).
4. **Matric number automatically** when both fees are confirmed: student
   record, first-semester registration and welcome email, as the HOD
   approval did before. Institution admin → Settings → *Department HOD
   approves each new student* (default off) keeps the old HOD step.
   If something needed is missing (usually the matric number pattern), the
   candidate waits with a note; the Registrar's "Complete admission"
   finishes it once fixed.

Clean-up: one name, **acceptance fee**, everywhere (it was also "admission
fee"). Admission setup shows **Ready to admit?** — every setting admission
needs, who sets it, the three fees an applicant pays, and the steps.

Code: the shared steps live in `server/src/lib/admissionFlow.js` (send
offers, accept, receipts, admit, complete). New columns are added at
start-up (`ALTER … ADD COLUMN IF NOT EXISTS`, also appended to
`schema.sql`); existing candidates keep working — their status and fee
flags are unchanged, and anyone already "With HOD" is approved by the HOD
as before.

## 2026-10-21 — Simpler admission

Before, admission had three fees in two places, an emailed link as the only
way to accept, two approvals of the same applicants, a manual Registrar
"Forward to HOD", and the HOD issuing the matric number. Now:

1. **Offer.** The Admissions office approves applicants (Applications for
   Admission). The offers go out when the Registrar presses "Approve — send
   offers". When the Registrar or VC ticks the applicants themselves, the
   offers go out at once. Institution admin → Settings → *Offers need the
   Registrar's approval* (default on) — off means the Admissions office's
   approval sends them at once.
2. **Accept and pay in the applicant portal** (Admission status tab):
   download the offer letter, upload it signed, then pay the **acceptance
   fee** and upload its receipt, then the **school fees** and its receipt.
   Candidates uploaded from a list (no portal account) do the same on the
   emailed offer page (`/admission/offer/:token`).
3. **Accounts** sees each receipt, confirms it, or sends it back with a
   reason (the candidate sees the reason and is emailed).
4. **Matric number automatically** when both fees are confirmed: student
   record, first-semester registration and welcome email, as the HOD
   approval did before. Institution admin → Settings → *Department HOD
   approves each new student* (default off) keeps the old HOD step.
   If something needed is missing (usually the matric number pattern), the
   candidate waits with a note; the Registrar's "Complete admission"
   finishes it once fixed.

Clean-up: one name, **acceptance fee**, everywhere (it was also "admission
fee"). Admission setup shows **Ready to admit?** — every setting admission
needs, who sets it, the three fees an applicant pays, and the steps.

Code: the shared steps live in `server/src/lib/admissionFlow.js` (send
offers, accept, receipts, admit, complete). New columns are added at
start-up (`ALTER … ADD COLUMN IF NOT EXISTS`, also appended to
`schema.sql`); existing candidates keep working — their status and fee
flags are unchanged, and anyone already "With HOD" is approved by the HOD
as before.

## 2026-10-21 — Programmes without an entrance test

Programmes & pass marks → Edit → **No entrance test** (default off). For
such a programme, applicants who meet the other rules (WAEC/JAMB or the
postgraduate rules, age, application fee) show as "Qualified — no entrance
test" and can be offered at once; they are never put on a test roster
(automatic or "Add qualifying applicants"), and their applicant portal hides
Take test and Results. Entrance tests shows the programme as "No entrance
test". Unticking puts the test back. Column `programmes.no_entrance_test`,
added at start-up like the other admission columns.

## 2026-10-21 — Staff activity for HODs and Deans

HOD page → **Staff activity** (own department); Dean page → **Staff
activity by department** (pick any department in the faculty). Shows, for a
period (today, 7 days, 30 days or chosen dates):
* **Happening now** — live lectures (with students in the class) and open
  exams/quizzes (writing now, submitted).
* **Per lecturer** — lectures held (and minutes taught), recorded lectures
  uploaded, exams/quizzes set, answers marked, results submitted, last
  active; "No activity in this period" in red.
* **Timeline** — every lecture, exam/quiz, marking session, results
  submission and announcement with its time, filterable by lecturer and type.

Nothing new is recorded: it reads lectures, exams, exam sessions, answers
(graded_by/graded_at), courses.result_submitted_at and course announcements.
For a lecture or exam the person shown is its creator (the platform does not
record which co-lecturer pressed Start).

**Bell:** HODs and Deans get a notification for each lecture set up,
recorded lecture uploaded, lecture started (live now / held), quiz or exam
created and quiz or exam opened in their departments in the last 24 hours —
not for their own. Each leaves the bell once opened and links to the panel.

Code: `server/src/routes/staffActivity.js` (mounted through hod.js; the bell
items come from `staffActivityNotifications`, called in routes/staff.js);
client `StaffActivityPanel.jsx`. The older HOD panel is renamed "Courses —
lectures, exams and who teaches what" and starts closed.

## 2026-10-21 — Office pages arranged in tabs

The office pages had grown into one long column of sections. Each is now:
* **Waiting for you** at the top — only what needs this office's action, each
  a button to the tab where it is handled ("Nothing right now ✓" otherwise).
* **Tabs** (`components/OfficeTabs.jsx`), one group of sections at a time; the
  open tab is in the address (`?tab=`) and remembered on the device.

| Office | Tabs |
|---|---|
| HOD | To do · Staff & activity · Courses & programmes · Students · Results · Settings |
| HOD of the admissions office | Overview · Setup · Entrance tests · Applicants · Staff activity · Settings |
| Dean | To do · Results · Graduation · Staff activity · Faculty · Settings |
| Registrar/VC | To do · Results · Admissions · Graduation · Transcripts & verification · Institution |
| Accounts | Payments to confirm · Reports |
| Institution admin | Structure · People & roles · Academic rules · Settings & fees · Branding · Students & records |

"To do" shows only the queues that have something in them. On the
Registrar/VC page a queue appears both on To do (while it has items) and on its
own tab. Nothing was removed; sections keep their behaviour. The HOD hand-off
card moved to Settings; the department picker shows only for an HOD of more
than one department, the faculty picker only for a Dean of more than one.
`CollapsibleSection` now also opens when its `defaultOpen` turns true after the
data loads (unless the person already pressed View/Hide).

## 2026-10-21 — Automatic quiz after a lecture is optional

A CA quiz is no longer made from every lecture automatically. The lecturer
chooses:
* **When setting up the lecture:** "Make a CA quiz automatically from my notes
  when this lecture ends" (default off; the MCQ/essay/hours boxes show only when
  ticked). It can be changed later on the lecture page (`lectures.auto_quiz`).
* **When pressing End lecture:** a dialog asks "End and make a quiz" / "End
  without a quiz" / "Keep teaching", with the lecture's setting highlighted
  (`components/EndLectureDialog.jsx`; `POST /staff/lectures/:id/end` takes
  `makeQuiz`). With no notes, only "without a quiz" is offered.
* **When uploading a recorded lecture's video:** a tick box "Make a CA quiz
  from my notes after uploading" (form field `makeQuiz`).
* A lecture the system ends by itself (lecturer's connection lost) follows the
  lecture's setting.
"Generate CA quiz now" on the lecture page always works. The quiz is still a
draft until the lecturer reviews and publishes it.
Code: `maybeLectureAutoGenerate` in `server/src/lib/lectureAutoGenerate.js`.

## 2026-10-21 — Live lectures end 15 minutes after the lecturer leaves; clearer camera

**Auto-end that really works.** The watchdog (lib/lectureWatchdog.js) already
ended a lecture after 15 minutes without staff, but its countdown lived in
server memory: Render's free plan restarts or sleeps the server after ~15 quiet
minutes, so the countdown kept starting again, and a room LiveKit had deleted
(it removes empty rooms) was treated as "can't tell". Now:
* `lectures.staff_seen_at` (database) is refreshed by the lecturer's live page
  every minute (`POST /staff/lectures/:id/heartbeat`), when the lecture starts,
  and whenever LiveKit lists a staff member in the room.
* A lecture with no staff seen for 15 minutes is ended like the End button
  (quiz only if the lecturer chose one). A deleted LiveKit room counts as
  empty; if LiveKit can't be reached, the stored time alone decides.
* The check runs every minute and once when the server starts, so a lecture
  abandoned while the server slept ends as soon as it wakes. It also works
  without LiveKit (the original peer-to-peer classroom).

**Clearer camera ("rain" at night).** The lecturer's camera was captured at
360p and sent at a low rate, which turns low-light noise into crawling grain.
It is now 720p at 24 fps, up to 1.2 Mbps (phones: 540p, 0.8 Mbps), with 180p
and 360p simulcast copies. Students receive only what their tile and
connection need (adaptive streaming), and Data saver still turns video off, so
only students watching the camera large on a good connection use more data
(at most about 540 MB an hour instead of about 200 MB). Screen sharing and the
whiteboard are unchanged. A tip appears for the lecturer when their picture is
dark: a light in front of the face is the biggest, free improvement.

## 2026-10-21 — Staff activity: coming up, and all departments for the Dean

* **Coming up (next 14 days):** scheduled lectures (`lectures.scheduled_at`)
  and exams/quizzes not started yet, each with its lecturer, course, time and
  (for exams) duration and whether it is published.
* **Exams in the timeline** say "opened … open now" or "held … closed", with
  submissions and duration; ended lectures show start, end, minutes and
  attendance.
* **Dean:** "All departments" (the default when the faculty has more than one)
  shows every department at once, each item and lecturer labelled with its
  department (`GET /staff/activity/departments/all`). An HOD asking for "all"
  still gets only their own department.

## 2026-10-21 — Grading page in tabs

The Grading page was one long column. It now has tabs (components/OfficeTabs.jsx):
* **Essays** (red count = essay answers still to mark): "Run AI on all ungraded
  essays", the selection bar with "Grade selected with AI", and the essay answers.
* **MCQs** (count = MCQ answers still to mark): "Mark all MCQs (answer key)", the
  selection bar with "Mark selected MCQs", and the MCQ answers for manual override.
* **Scores & finalize**: the grades summary, CSV export, student scripts (zip,
  PDFs, automatic deletion) and Finalize grades.
* **Course results** (for course coordinators): raw-score entry and bulk upload,
  and the combined CA + exam grades. It is about a course, not the chosen exam,
  so it works even before any exam exists.
A line under the tabs names the exam being graded and what is left to mark.
Nothing was removed; every button and list works as before. The open tab is
remembered (`?tab=`).

## 2026-10-21 — Check-up: bugs, clean-up, keys

Checked: every server and page file (ESLint for undefined names, React hook
rules, missing list keys, unreachable code), every page call against the
server's routes, sign-in guards on every staff/student/admin route, the code
for written-in keys and passwords, schema.sql on an empty database, and a
smoke test calling 180 page addresses as 10 different staff roles.

Fixed:
* **Demo seed could create a known platform-admin login on the live database.**
  `npm run seed` writes logins whose passwords are in the code (including
  platformadmin@varsitor.app). It now refuses any database not on this
  computer unless VARSITOR_DEMO_DB=yes; DEPLOYMENT.md no longer suggests
  running it on Supabase.
* **schema.sql** failed with 15 errors on an empty database (it altered the
  subject-result tables before they existed). It now contains the same
  table definitions the server runs at start-up (PROF_SCHEMA_SQL), and loads
  with no errors on an empty or an existing database.
* `GET /session/:id/summary` crashed (500) for an unknown exam sitting; now 404.
* Clean-up: unused imports (storage in applications/staff/studentPortal,
  examRosterSql, isAdmissionsHod, offeringLocked), an unused lazy page
  import in App.jsx, the exam builder's old "relax gaze lockout" function
  (replaced by Scratch mode), an unused variable in Classroom.

Checked and fine: no keys or passwords in the website code (only public
addresses), .env files are git-ignored, every protected route needs the
right sign-in, every page call matches a server route.

To check by hand: Render must have NODE_ENV=production and a long random
JWT_SECRET (the server refuses the public default only in production); and
platformadmin@varsitor.app must not sign in with the demo password on the
live site.

Left as is: exams switched to "relax gaze lockout" before Scratch mode
existed keep that setting (it can no longer be changed in the builder).

## 2026-10-21 — Camera quality choice, cleaner sound; proctoring starts afresh every hour

**Live video** (LectureMeet.jsx `roomOptionsFor`). The lecturer chooses on the
Classroom page, next to "Record this lecture": **HD 720p** (default, 1280×720 at
30 fps, up to 1.7 Mbps; phones 24 fps, 1.2 Mbps) or **Full HD 1080p** (1920×1080
at 30 fps, up to 3 Mbps). It is fixed for the lecture, because reconnecting
mid-lecture would discard the browser recording. WebRTC via LiveKit; simulcast
(smaller copies), adaptive streaming and dynacast give each student only what
their screen and connection need; `degradationPreference: "balanced"` lowers
resolution or frame rate by itself on a poor connection; Data saver still turns
video off. Sound: echo cancellation, noise suppression, automatic gain, voice
isolation where supported, DTX and RED (survives lost packets). CameraTuner asks
the camera for automatic exposure, white balance and focus where supported.

**Proctoring** (routes/proctor.js). Only violations from the last 60 minutes
count towards a warning, a lock or an automatic submit (gaze-away, tab switch,
fullscreen exit). Every violation is still logged and shown to the
invigilator. The student's messages say "within the next hour", and the final
warning lifts an hour after the lock.

## 2026-10-21 — Staff can change their own password

Security page → **Change password** (`POST /staff/security/change-password`,
in routes/twoStep.js so index.js needs no change). Needs the current password;
the new one follows lib/passwordRules.js (10+ characters, not common, not the
email or name). Every other device is signed out; this one stays signed in.
Added because the live database had the demo platform admin
(platformadmin@varsitor.app) with its publicly known seed password and staff had
no way to change a password in the app.

## 2026-10-21 — Platform admin page in tabs, with Security & settings

The Platform admin page was one long page with no way to reach account
security (it has no staff menu). It now uses the same tabs as the office pages
(the open tab is kept in the address and remembered on the device):
Institutions (billing, retention, onboarding) · Admins & coordinators ·
Messages & announcements · Tutorials & videos · Surveys · Usage ·
Security & settings.

* Every section is unchanged; only which one shows at a time changed.
* Security & settings shows the same cards as /staff/security (two-step
  sign-in with the authenticator-app links, help a colleague who lost their
  phone, change password, sign out everywhere). SecuritySettings.jsx now
  exports these cards as `SecurityPanel`, used by both pages.
* The notification bell is now in the page header. Links with
  `?tab=messages` or the older `?tab=announcements` open the Messages tab
  (on its Announcements side for the latter), also when the page is already open.
* The page now fits a phone screen (it used to be wider than the screen).

## 2026-10-21 — Online demo for VideoScript, with a reset address

VideoScript runs online (Render), so it can only reset Varsitor's demo data if the demo is online too. The demo
is now the main Varsitor code running as a second Render service ("varsitor-demo") with its own free Supabase
project, never the live database. Nothing changes on the live server.

* **Reset address** (routes/demoReset.js): `POST /api/demo/videoscript-reset`, secret in the `X-VideoScript-Key`
  header. It runs migrate.js, dressDemoInstitution.js --undo, seed.js, seedAdmissionsDemo.js and
  dressDemoInstitution.js, with VideoScript's names for a copy in VIDEOSCRIPT_NAMES (ordinary video: plain reset;
  copy: the school and/or programme renamed on screen). One at a time, 5-minute limit.
* **Only on the demo:** the address exists only when VARSITOR_DEMO_MODE=yes, VARSITOR_DEMO_DB=yes and a
  VIDEOSCRIPT_RESET_KEY of 24+ characters are all set. The live server sets none of them, so there it is a 404.
  seed.js, seedAdmissionsDemo.js and dressDemoInstitution.js each also refuse a database that is not on the
  computer unless VARSITOR_DEMO_DB=yes (seedAdmissionsDemo.js got this guard now: it creates an institution
  admin and a registrar with a known password).
* **One service, one address:** with SERVE_CLIENT=yes the server also serves the built website (client/dist,
  VITE_API_URL=/api at build time), with the camera/microphone permissions the website needs. In demo mode the
  server applies schema.sql at start, so a brand-new demo database works without a separate migrate step.
* The demo scripts (dressDemoInstitution.js, seedAdmissionsDemo.js) now live in the main repo, so the demo
  always runs the newest Varsitor.

## 2026-10-26 — MedVR 3D lab in live lectures (first step)

Lecturers can open a **3D lab** beside the live lecture (button in the top bar of the LiveKit room). It shows
five switchable layers (anatomy, physiology, biochemistry, medicine, physiotherapy) for a concept, with force
arrows for physiotherapy and an evidence drawer listing the claims and sources behind what is shown. Students'
panels open and close with the lecturer's; a student can drag the model to explore alone and rejoin.

* **Nothing heavy travels.** Only small view messages (about 280 bytes per change, at most 10 a second while the
  lecturer turns the model) go over LiveKit's data channel on topic `medvr`; the 3D content is built on each
  device. The lab's script (Three.js, ~184 KB compressed) is a separate file loaded only when a lab opens, and it
  is kept out of the offline pre-download (vite.config.js) so students who never use it download nothing extra.
* **Only the lecturer drives.** Every participant may send data (chat, polls), so students accept MedVR messages
  only from the participant whose server-issued token metadata says role "lecturer".
* **Separable.** The engine lives in client/src/medvr/ and knows nothing about Varsitor, so it can later be sold
  as its own LTI tool. Varsitor-specific code is MedVRLaunch.jsx, MedVRLab.jsx and four lines in LectureMeet.jsx.
* **Content status.** The first pack ("Stroke and the hemiplegic shoulder": normal shoulder, MCA stroke,
  hemiplegic shoulder subluxation) uses simple placeholder shapes, and every concept is labelled
  **Illustrative**. Its five sources are real works whose page numbers and editions a reviewer must confirm;
  validatePack refuses any claim marked Verified without a source, a reviewer and a review date.
* **Not yet:** packs stored in the database, a review screen, GLB models from storage, replay after class, exam
  questions from concepts, voice triggering (typed phrases already pick concepts), the lab in lecture
  recordings, and a per-institution on/off switch.

## 2026-10-26 — MedVR: arrows that show the difference between a normal and a hemiplegic shoulder

The normal and hemiplegic shoulder concepts used nearly the same arrows, so the difference was hard to see.

* **One arrow language.** Red = load (weight of the arm, 34 N). Green = what holds the humeral head up and in
  (cuff pressing the head into the glenoid, supraspinatus, deltoid tone). Dashed and faded = that support is
  missing. Thick purple = where the head moves ("Head slides down").
* **Normal shoulder:** green supports balance the red weight.
* **Hemiplegic shoulder:** with Medicine off it shows the normal supports; switching Medicine on turns them into
  dashed "No ... support" arrows, adds the purple slide and the green external arm support (armrest or sling).
* **New concept, "Compare: normal vs hemiplegic shoulder":** both shoulders side by side from the front, with
  their arrows on by default (concepts can now choose starting layers).
* Overlays gained `kind: "movement"`, `ghost`, `length` and `labelOffset`. Shoulder concepts now use a front view.

## 2026-10-26 — MedVR: labels never cover muscle or bone; model-first layout

Tested in a real lecture: labels and arrows sat on the deltoid and humeral head, and the 3D lab was a narrow
side panel over the student list. Chosen with the lecturer: side labels with lines, and the model large.

* **Labels in the margins.** Arrow labels are no longer drawn on the model. The viewer stacks them in the left
  and right margins, each joined to its arrow by a thin line (dashed for a lost support), never overlapping and
  always inside the view (core/labelLayout.ts, tested). Arrows are thinner, slightly see-through and placed just
  outside bone and muscle.
* **Labels switch.** "Hide labels" (lecturer) hides them for everyone; a student can also hide or show them on
  their own screen. On phones labels are smaller, and a crowded view (more than 7 labels, e.g. the comparison)
  starts without labels; the colour key explains the arrows.
* **Comparison mirrored.** The normal shoulder in "Compare" is shown as a mirror image, so both shoulders have
  their arrows and labels on the outer side and no line crosses the other shoulder.
* **Layout.** The lab fills the lecture area above the microphone/leave bar. Beside the model: the lecturer's
  camera (small), the caption, an always-visible arrow key (red load, green support, dashed lost support,
  purple movement), evidence and credits. Controls are in one toolbar under the model. Phones stack these.

## 2026-10-26 — MedVR: voice suggestions (Suggest mode)

The lecturer shares PowerPoint by screen share, so slide-linking would need a separate upload; voice works
whatever is on screen, so it comes first.

* **Lecturer only, opt-in.** A "Voice off / Voice on" switch in the 3D lab header. Only the lecturer's
  microphone is used; students are never listened to. A line shows what was last heard.
* **Suggest, never switch by itself.** A finished phrase can produce one suggestion ("Heard 'subluxed'. Switch
  on Medicine?") with Show / Dismiss, shown in the header (not over the model) and only to the lecturer; it
  fades after 12 s. Rules (core/voice.ts, tested): a named concept, the disease state, a layer by name, or
  movement; never what is already showing; at most one suggestion per 5 s and not the same one twice within
  a minute; a short general word ("stroke") does not pull away from a concept in the same subject area,
  a specific name ("middle cerebral artery") does.
* **Speech to text, first version:** the browser's built-in recognition (Chrome, Edge; free; speech is
  transcribed by Google or Microsoft, which the lab states when voice is on). Other browsers: type a phrase.

## 2026-10-26 — MedVR voice: speech service first, browser as fallback

Voice suggestions now use a speech service (OpenAI realtime transcription) when OPENAI_API_KEY is set on the
server, because the browser's recognition is weaker with medical terms; the browser stays as the fallback.

* **No key in the browser, no audio through the server.** routes/medvrVoice.js gives the lecturer of a live
  lecture (own lecture, status live; max 20 keys per lecturer per hour) a short-lived client secret. The
  browser (components/medvrVoiceService.js) sends the lecturer's microphone straight to the service over
  WebRTC and receives finished sentences (event conversation.item.input_audio_transcription.completed).
  Students are never transcribed.
* **Vocabulary hints.** Every concept's trigger phrases go to the service as a prompt, so terms like
  supraspinatus or glenohumeral are recognised.
* **Fallback and reconnect.** Sessions that end are reopened quietly while voice is on; if the service is not
  set up, refuses, or fails 3 times, the lab switches to browser recognition for the rest of the lecture.
* **Naming.** The lab says "Varsitor's speech service", not the provider's name, as with the AI generator.
* **Cost.** Default model gpt-4o-transcribe (MEDVR_TRANSCRIBE_MODEL to change), roughly $0.36 per lecture-hour
  of speech at the list price when this was written; check the provider's current pricing.

## 2026-10-26 — MedVR: speech interpreter, comparisons, slides beside the 3D lab

Feedback from the first live test: "Normal versus hemiplegic shoulder" suggested the hemiplegic view instead
of the comparison, and the lecturer wants the slides or whiteboard visible beside the 3D model, for everyone.

* **Speech interpreter.** Each finished sentence (with up to three before it and what is on screen) goes to a
  language model (POST /staff/lectures/:id/medvr-intent; MEDVR_INTENT_MODEL, default gpt-4o-mini; structured
  answer: none / concept / layers / play). The browser checks every id and layer against the pack
  (core/voice.ts suggestionFromIntent, tested) and the lecturer still taps Show. Slow (over 3.5 s) or not set
  up: the word rules are used. Typed phrases go through the same interpreter and apply straight away.
  Only text is sent, never audio; max 900 requests per lecturer per hour.
* **Comparisons in the word rules too.** A concept can list what it `compares`; compare words (versus, vs,
  compare, difference, side by side) with one compared subject, or two compared subjects named, pick it.
* **Slides beside 3D.** Header button "Slides beside 3D / 3D only". The lecturer's shared screen
  (PowerPoint) or whiteboard is on the left, the lab on the right. It switches on by itself when the lecturer
  shares or opens the whiteboard with the lab open. Students follow the choice (new `side` field in the view
  state) and can switch it for themselves; on narrow phones the slides sit above the model, with the
  lecturer's camera small in the slides' corner. The lecturer's own whiteboard moves into the left half so it
  can still be drawn on. The side column becomes a short row (caption, colour key, evidence, credits).
* Labels are measured again whenever the model view changes width (they overlapped after the view narrowed).

## 2026-10-26 — MedVR: Play in the header, one automatic play per view

* **Play movement / Pause** moved to the lab header (next to Voice), so it is always visible, even beside the
  slides. The header was tightened to one line: smaller buttons, "Close" (closes for everyone, as before),
  a one-line voice note; beside the slides the model credit sits inside the Evidence drawer.
* **Automatic play once.** When the lecturer opens a view (view buttons, a voice suggestion's Show, or a typed
  phrase), its movement plays one cycle (about 5 s; students see it too), then rests; the physiology layer is
  put back as it was. Play then runs until Pause. Pressing Play/Pause or opening another view cancels the
  automatic play. Views without movement do nothing.
* The comparison view gained a physiology layer (caption and a claim only): on Play the normal arm abducts
  and the flaccid arm barely moves.

## 2026-10-26 — Sharper slides for students (same data)

Students saw shared slides less clearly than the lecturer, worst in "Slides beside 3D": adaptive streaming
gave their half-size box a small simulcast copy of the screen share. Now:
* `screenShareSimulcastLayers: []`: a shared screen is sent as one full-size copy (720p, 5 fps, up to
  0.8 Mbps), so every student gets the full text. Each student still receives one copy, so LiveKit data
  stays about the same (a still slide sends very little); the lecturer uploads less.
* Shared screens and the whiteboard are marked as text (`contentHint = "text"`,
  `maintain-resolution`): on a weak connection the frame rate drops first, the text stays sharp.
* Not changed yet (would use more data): a higher limit or capture size for the whiteboard.

## 2026-10-26 — MedVR Stage 1: the anatomy atlas (upper limb, lower limb, spine)

Built once, used by every topic: a whole-body atlas from Z-Anatomy, starting with the regions most taught in
physiotherapy and kinesiology.
* **Export** (tools/medvr/za_atlas.py, build_atlas.sh): right upper limb (with shoulder girdle and brachial
  plexus), right lower limb (with gluteal region), spine and back (both sides). One file per region and
  system (bones, muscles, joints & ligaments, fascia, nerves, arteries, veins, and each muscle's origin and
  insertion areas), simplified and meshopt-compressed: about 1.4 MB (upper limb), 2.9 MB (lower limb),
  2.7 MB (spine) in total, and a device downloads only the systems switched on. Also index.json (every
  structure, its system, superficial/deep for muscles, the trunk each nerve or vessel branches from) and
  paths.json (the course of each nerve and vessel). Files live in public/medvr/atlas/v1/ and are kept on
  the device after first use (service worker); updates go in a new vN folder.
* **In the lab** (core/atlas.ts, atlasQuery.ts, atlasFacts.ts): systems on/off; "Peel outer muscles"; names
  Off / Main / All; tap any structure to name it (lecturer: for everyone; student: on their own screen,
  with "Clear my selection"). Names: along the course for nerves and vessels; in the margins with a thin
  line for muscles, bones and ligaments (never on the anatomy); no overlaps; only structures that can be
  seen; more appear when zoomed in; in focus, the parts of one muscle share one name.
* **Questions** (voice suggestion or typed, instant, in the browser): "nerve to deltoid", "(nerve, deltoid)",
  "blood supply of biceps", "origin and insertion of supraspinatus", "course of the median nerve",
  "rotator cuff", "hamstrings". The answer focuses the muscle, switches the needed systems on, traces the
  nerve or vessel from its trunk (brachial plexus links the model lacks are added in COURSE_PARENTS) with
  the course drawn on top and a moving pulse, shows attachments in red/blue, frames the camera, and writes
  a caption (e.g. "Deltoid: Axillary nerve (C5–C6)"). A muscle in another region switches region first.
  Outside the atlas, only clear anatomy questions (nerve, artery, origin, insertion...) open it.
* **Supply table** (atlasFacts.ts): nerve, spinal roots and blood supply for about 75 muscle groups, from
  standard texts; Illustrative until reviewed. Tests check every named nerve/artery exists in its region.
* Not yet: actions and full origin/insertion text on the card; left limbs; head, neck, trunk organs and
  brain; internal capsule, circle of Willis and dermatomes (Stage 1, next).

* **Both sides** (limbs): the left limb is a mirror image of the right, made on the device from the same
  geometry and materials (no extra download); it follows focus and fading, and students follow the switch.
  Labels, traced courses and taps name the right side.

## 2026-10-26 — MedVR: more room for the model

On a short, zoomed-in screen the controls left the model about 185 px high. Now: the view list is one
dropdown (grouped by theme), controls fit two rows, the model row has a minimum height, **Hide controls**
(header) gives the model the whole lab, and buttons on the model zoom in, zoom out, fit the whole model
and go full screen (the lab only; Esc leaves). Zoom buttons sit at the bottom centre, clear of the labels.

* Beside the slides, the model no longer scrolls out of view: only the controls under it scroll.

## 2026-10-26 — Lecture documents beside the 3D lab (instead of sharing a screen)

Sharing a window meant switching away from the browser to scroll or change slides, which hid the 3D lab.
Now the lecturer presents documents inside Varsitor, in the left pane beside the lab ("Slides & notes").
* **What can be shown** (routes/lectureDocuments.js): PDF (exactly, page by page, rendered in the browser
  with pdf.js), pictures JPG/PNG/WebP (one per page, several uploaded together, ordered by file name),
  Word .docx (converted once on the server with mammoth to clean HTML: headings, lists, tables,
  pictures), text files and typed/pasted notes ("# heading", "- bullet", "**bold**"). PowerPoint: save as
  PDF first (exact PowerPoint display needs a converter such as LibreOffice on the server: later, costs a
  bigger server).
* **Storage**: lecture-media bucket, <institution>/<lecture>/docs/, with docs/index.json as the list (no
  database table, nothing to migrate). Lecturer routes need the lecture's owner or coordinator; students
  reach a document only through their attendance record for that lecture. Signed URLs for 4 hours.
* **In the lecture** (components/MedVRDocument.jsx): a strip above the left pane: Show (shared screen or a
  document), Add document, Paste notes, Remove. PDFs and pictures: ◀ ▶ buttons or arrow keys / Page Up /
  Down; notes and Word: scrolling. Students follow (the lab's view message carries { id, page, scroll });
  each device downloads the document once, so pages are sharp and following costs almost no data or
  LiveKit bandwidth (unlike a shared screen). HTML is cleaned again in the browser (document tags only;
  embedded or https pictures; https links).
* pdf.js loads only when a PDF is first opened and is kept out of the service-worker pre-download.
* Not yet: uploading documents before the lecture from the Classroom page (they can be added in the
  lecture, and stay with it); a document pane without opening the 3D lab.

## 2026-10-26 — MedVR Stage 1, part 2: plexuses, brain, all systems on

* **Atlas v2** (public/medvr/atlas/v2; v1 removed; phones fetch v2 once): re-exported with fixed names
  (brackets kept: "Abducens nerve (VI)", "Atlas (C1)"), plus:
  - **Brachial plexus**: the lateral and medial cords, missing in the source model, added as curves from the
    anterior divisions to the musculocutaneous and medial cutaneous nerves (marked added, illustrative);
    COURSE_PARENTS now trace musculocutaneous, median, ulnar and pectoral nerves through the cords.
  - **Lumbar and sacral plexus**: their roots are stored inside the femoral, obturator, sciatic and gluteal
    nerves in the model; "lumbar plexus", "sacral plexus", "lumbosacral plexus" show and trace them.
  - **Brain** region (4.0 MB, both sides): cerebral cortex (gyri; sulci left out, they overlap), deep
    structures (basal nuclei, thalamus, hippocampus, amygdala, corpus callosum, fornix, commissures),
    brainstem and cerebellum (with cranial nerve nuclei), ventricles and meninges, cranial nerves (I–XII
    with trigeminal branches), cerebral arteries (incl. circle of Willis, MCA M1–M3, lenticulostriate) and
    venous sinuses. The **internal capsule** (missing in the model) is built from the medial surface of each
    lentiform nucleus, moved 3 mm medially and 3.5 mm thick (illustrative). Brain buckets reuse the system
    names with brain labels and their own colour key.
  - Brain questions: circle of Willis (framed from below), MCA, basal ganglia, ventricles, cerebellum,
    brainstem, cranial nerves, motor / sensory / visual / auditory cortex, Broca's and Wernicke's areas,
    limbic system, internal capsule, thalamus; both sides are shown for paired structures.
* Atlas views open with **all systems on** (fascia off, it covers everything; brain: venous sinuses and
  ventricles off). "Peel" and "Both sides" only for limbs and back.
* Not in the source model and not built yet: vagus nerve in the head view, substantia nigra, subthalamic
  nucleus; dermatomes; head and neck, thorax, abdomen and pelvis regions; muscle fact cards.

## MedVR documents: PDFs as one long scroll (2026-10-26)
A portrait PDF fitted to the wide pane was too small to read. PDFs now fill the pane's width and every page runs
one under the other, so the lecturer simply scrolls from page to page (no zoom or fit buttons). Pages are drawn
as they come near the screen, so long PDFs stay quick. Students follow the lecturer's scroll as a fraction of
the whole document. Page buttons remain only for picture sets.

## MedVR: lecture documents belong to the lecture; brain v3; smarter brain voice (2026-10-26)
- The chosen document (PDF, Word, pictures, notes) now lives in the lecture page, not in the 3D view state, so
  changing 3D views (by voice or the list) no longer drops it. It travels to students on its own data topic
  ("lecture-doc", lecturer-only, resent when someone joins). With the 3D lab open it sits left of the model;
  with the lab closed it fills the lecture area like the whiteboard ("Documents" button in the lecture bar),
  so a lecture can be given from the note alone, sharper than a shared screen.
- PDFs: pages fill the width up to a comfortable reading size (1150 px); the lecturer's place is kept when
  the document moves between the lab and full screen.
- Brain atlas v3 (/medvr/atlas/v3/brain): adds hypothalamus, pituitary (adeno/neurohypophysis), pineal gland,
  vertebral arteries; records each gyrus's lobe so "frontal lobe" shows the whole lobe; drops the small
  facial branches of V and VII that cluttered the view; smoother cortex; closer opening camera.
- Voice: names match without their bracketed detail ("optic nerve" = "Optic nerve (II)", "insula"), short
  names (pons), cranial nerves by number ("CN 7", "cranial nerve seven"), everyday names (amygdala,
  pituitary, medulla, lentiform nucleus), lobes, and parts not modelled separately (substantia nigra) point to
  where they lie. Brain words open the brain atlas from any view, unless a lesson view matches better (e.g.
  "MCA stroke" stays in the stroke lesson). Captions give one teaching line per part (Illustrative).
  Speech hints raised to 160 words, neuroanatomy first.

## Live lectures: students who join late see the 3D lab and the note (2026-10-26)
- A student's 3D lab opened only when the lecturer changed something, so anyone who joined or reconnected
  after the lab was opened saw nothing. Now the student asks for the current view on connecting and on
  reconnecting, the lecturer resends it whenever someone joins, and every 15 s as a safety net (about 1 KB).
  The lecture document is resent the same way.
- The app never switches to a new version on a lecture page (to protect live teaching), so students who go
  straight into a lecture from the home-screen app kept old versions. A new version found within 20 s of
  opening a student lecture page is now switched on at once (before the lecture has really started for them).
  Exams and the lecturer's pages are unchanged.

## Live lectures: data messages broken by an early send (fixed 2026-10-26)
- Found by running the real lecture page for a lecturer and students on a local LiveKit server (1.12).
- The lecture-document sync sent its first packet as the page opened, before the room was connected. That
  send failed, and livekit-client keeps the failed publisher connection attempt (engine.publisherConnectionPromise),
  so every later data packet from that browser failed: 3D lab, documents, chat, hands, polls. Audio, video
  and the whiteboard (a video track) were unaffected, which is why only the whiteboard reached students.
- Fix: publishSafe() in transports/livekit.ts sends only when connected and clears the stored attempt after
  a failure. Students also ask for the document on joining ("lecture-doc-want"); the lecturer resends the 3D
  view and document 1.5 s after someone joins, on reconnection, and every 15 s.
- Verified in a real room: late student gets the full-screen note; 3D lab with the note beside it; a second
  student joining after the lab opened gets it; closing the lab returns the note to full screen; chat works.
- Lecturer camera: degradationPreference "maintain-resolution" (was "balanced"), so a busy computer or weak
  upload lowers the frame rate, not the sharpness of the face.

## MedVR voice: show why the speech service is not used (2026-10-26)
When Varsitor's speech service (OpenAI realtime transcription) could not start, the lab fell back silently to
the browser's speech recognition, and the interpreter usually fails for the same reason, so only word rules
were left. The voice status line now gives the reason from the server (no key on the server, key refused,
no credit, lecture not live, rate limit), and the server names OpenAI's refusal (401, 429, other).
- Every reason the speech service is not used is now written to the server log ("[medvr-voice] ..."), and a
  started session is logged too. Sessions per lecturer per hour raised from 20 to 60: each Voice on, page
  refresh and automatic reconnection starts one, and a busy hour of teaching or testing could reach 20.

## MedVR voice: joints (2026-10-26)
"The glenohumeral joint is a ball and socket joint with a large humeral head and a shallow glenoid cavity"
showed nothing: the normal-shoulder lesson was already on screen, so the interpreter answered "no change", and
joint words did not reach the atlas. Now: shoulder (glenohumeral), acromioclavicular, sternoclavicular, elbow,
wrist, hip, knee and ankle joints, humeral head and glenoid cavity each bring their bones, capsule and ligaments
into focus with one teaching line (Illustrative). Joint words reach the atlas from a lesson view when that
lesson is the one already on screen (a sentence naming another lesson still switches lessons).

## MedVR: the note takes the lead (2026-10-26)
With a document beside the 3D lab, a strip under the lecturer's document lists the 3D views mentioned on the
page in view (PDF: that page's text; Word/notes: the text on screen), in the order the page mentions them,
up to 24. One tap shows that view for everyone; the strip changes as the lecturer scrolls. Built from the same
matching as voice (lesson triggers, atlas muscles/nerves/vessels/joints/brain), one sentence at a time, in the
browser: no extra cost, nothing sent anywhere. Scanned PDFs (pictures of text) have no text to read. Students
do not see the strip, only the view the lecturer opens. Voice still works alongside.

## MedVR: muscle actions in the anatomy atlas (2026-10-26)
The atlas pieces are fixed shapes, so movement is made on the device (core/atlasMotion.ts):
- Joints (shoulder, elbow, forearm, wrist, hip, knee, ankle) are measured from the bones: pivots from the
  humeral head, the lower end of the humerus, the lower end of the radius, the femoral head, the lower end of
  the femur and the top of the talus; axes signed so a positive angle is the named movement.
- Bones beyond a joint turn rigidly; bones before it stay (scapula, clavicle, hip bone). Soft tissue below the
  elbow and knee moves with the limb; at the shoulder and hip a piece that lies in the limb (measured from the
  bone chain) moves whole, and a piece from the trunk moves only where it hugs the bone, so it stretches.
- Each muscle group in atlasFacts has its main actions (MUSCLE_MOTIONS): e.g. biceps elbow flexion then
  supination; deltoid abduction, flexion, extension; quadriceps knee extension. Each plays there and back
  (3.2 s), one after another, with a caption ("Elbow flexion (1 of 2)"); the camera frames the joint in a
  three-quarter view. Scapular, finger, thumb and toe movements are not shown yet; those muscles say so.
- Play: the header Play button (muscle in focus), "Movement" under the muscle card, voice or typed "play
  biceps" / "action of deltoid" from any view, and the note strip. Synced to students (atlas.action + playing).
- CPU deformation (positions and normals) only while playing; everything returns to rest when it stops.
Ranges and actions are textbook-typical; Illustrative until reviewed.

## MedVR note strip: how the parts connect (2026-10-26)
The strip under the note now has two rows. "Parts": what each sentence names (joined with ↔ when it names
different kinds of structure together, e.g. "Deep brachial artery ↔ Radial nerve ↔ Humerus"). "How they
connect": each muscle with its nerve traced, blood supply and attachments ("Deltoid ↔ axillary nerve"); each
nerve with the muscles it supplies ("Radial nerve → the muscles it supplies", traced from the plexus); each
joint with the muscles that move it, the caption grouped by movement (from MUSCLE_MOTIONS). PDF lines are joined
before sentences are cut (a sentence often runs over two lines); bullets also end a sentence.

## MedVR: scapula, fingers, thumb and toes move; whiteboard beside the document (2026-10-26)
- atlasMotion: joints now carry a rank (applied tip first), optional slides (cm) and local digit joints.
  Scapula: elevation/depression and protraction/retraction as slides, upward/downward rotation about an
  axis through the scapula; it carries the arm, the clavicle follows from its sternal end, tissue on the
  scapula moves with it and trunk muscles stretch. Fingers (MCP, PIP, DIP), thumb (CMC, MCP, IP) and toes
  (MTP, IP) are measured from the metacarpals/metatarsals and phalanges; flexion curls towards the palm or
  sole; finger spreading turns about the palm normal; only tissue close to the digit bends.
- Actions added: trapezius, levator scapulae, rhomboids, serratus anterior, pectoralis minor, subclavius;
  FDS, FDP, FPL, extensor digitorum, EDM, extensor indicis, thumb extensors, thenar (abduction, opposition),
  adductor pollicis, hypothenar, lumbricals, interossei; toe flexors and extensors, foot intrinsics.
- Whiteboard + document with the 3D lab closed: the document on the left, the board on the right, for the
  lecturer and students (students see the board's shared screen beside the document). Closing either puts
  the other back to full width.

## MedVR atlas: names beside nerves and vessels, not on them (2026-10-26)
Course names (nerves, arteries, veins) were drawn in a dark box on top of the course, hiding it. Now the name
sits beside the course (offset along its normal), on the side facing away from the model where there is
usually empty space, with no box: text with a thin dark outline. Places along the visible stretch are tried
(middle, then either side, either side of the line); labels keep clear of the zoom buttons, the movement
caption and each other. If nothing fits (e.g. zoomed in close), the name goes to the margin with a thin line.

## MedVR model licences put in order (2026-10-26)
- Z-Anatomy's own licence file lists material adapted from other models; two are non-commercial (University of
  Dundee "Anatomy of the Inner Ear", CC BY-NC-SA 4.0; Lissie Cowley "Kidney", CC BY-NC 4.0). The exporter now
  refuses them for every region (excluded_licence(): inner-ear and kidney groups and names, and the unsided
  "Cochlear nerve" solid that sits with the inner ear); the University of Washington white matter (licence not
  stated) stays excluded. Brain re-exported as atlas/v4 without that one solid; v3 removed.
- Credits in the lab now name every source with the attribution each asks for and link the licence texts:
  Z-Anatomy (CC BY-SA 4.0), BodyParts3D (CC BY-SA 2.1 JP, its required wording), Brainder brain meshes (CC BY-SA
  3.0), Dundee CAHID cranial nerves (CC BY 4.0); plus a link to MODELS-LICENCE.txt (rewritten: credits, changes,
  exclusions, scope: model files only, not the software). Text files are excluded from the app's offline page
  fallback so the licence opens as itself.
- THIRD_PARTY_NOTICES.md (developers) and docs/MEDVR-LICENSING.md (what we may and must do when licensing MedVR).

## MedVR atlas: head and neck (2026-10-26)
- New region atlas/v4/head-neck (3.1 MB, both sides): skull, teeth, nasal and laryngeal cartilages, cervical
  vertebrae; muscles of the face, chewing, tongue, eye, larynx and neck; TMJ, larynx and cervical ligaments;
  cranial nerve branches; carotid and jugular systems. Left out: brain (own region), sense organs, ossicles
  and ear (licence guard extended: malleus, incus, stapes, tympanic, auditory tube), lymph nodes, surface
  regions, intracranial vessels, viscera.
- Z-Anatomy has no facial nerve branches, cervical plexus, phrenic nerve, lingual or superior thyroid artery.
  Added (illustrative, "added" in index.json, routes computed per side from the model): the five facial nerve
  branches (parotid region to frontalis, orbicularis oculi, zygomaticus major, depressor anguli oris, platysma),
  the phrenic nerve on scalenus anterior, the lingual and superior thyroid arteries from the external carotid.
- Supply table: 22 head and neck groups (CN V3, VII, IX, XI, XII, III, IV, VI, X, ansa cervicalis, C1 via XII,
  cervical rami). Names are matched with or without (left)/(right).
- Movements: jaw (opening about the condyles, protrusion and side-to-side slides; tissue that hugs the mandible
  moves, so masseter and the pterygoids stretch) and neck (flexion, lateral flexion, rotation; everything bends
  by height between C7 and C1). Masseter, temporalis, pterygoids, digastric, mylohyoid, geniohyoid,
  sternocleidomastoid, scalenes and prevertebral muscles play; facial expression, hyoid, tongue, eye and larynx
  muscles say what they do (not animated).
- Voice: groups for facial nerve branches, Bell's palsy, TMJ, carotid, jugular, skull, larynx; aliases for muscles
  of mastication, suprahyoid, infrahyoid, extraocular, tongue, SCM.

## MedVR: jaw, eye and hyoid movements (2026-10-26)
- Jaw closing is now easy to see: a movement that starts from another position (mouth open) first moves there
  smoothly, then closes; opening 30°; the camera frames the jaw from the side, close.
- Head and neck v5 (atlas/v5/head-neck): adds the outer coat of each eyeball (sclera, cornea; Z-Anatomy, from
  BodyParts3D) in the bone file. The cornea is coloured dark (the iris seen through it) so students see where the eye
  looks. v4/head-neck removed.
- Eyes turn about the centre of each globe; only the eye's own muscles (and optic nerve) move with it, where they
  reach the globe. Extraocular muscles (III group, superior oblique, lateral rectus) play elevation, depression,
  adduction, abduction and torsion, each eye with its own muscles.
- Hyoid and larynx cartilages slide up and forwards (swallowing); tissue hugging them follows. Suprahyoids raise,
  infrahyoids and thyrohyoid lower (from raised), stylopharyngeus raises the larynx.

## MedVR: muscles of facial expression shorten (2026-10-26)
- The face has no skin in the model, so each muscle of facial expression is shown shortening towards its origin
  (frontalis up, corrugator medially, zygomaticus major up and out, depressor anguli oris and platysma down,
  buccinator back, mentalis and levator labii up) or, for orbicularis oculi and oris, drawing in towards the ring's
  centre. Ten steps, one muscle at a time; the others in the group fade while each one plays.
- Replacement sources for the non-commercial models recorded in docs/MEDVR-LICENSING.md (BodyParts3D kidneys;
  NIH 3D inner ear CC BY 4.0, to be downloaded by hand; ossicles still without a source).

## MedVR: added structures reviewed (2026-10-26)
- All 11 structures MedVR added (lateral and medial cords, internal capsule, five facial nerve branches, phrenic
  nerve, lingual and superior thyroid arteries) were marked correct by the project's anatomy reviewer on the review
  sheet. Labels now read "added by MedVR, reviewed" instead of "illustrative". The lingual artery's route stays on
  its own side (ends 1.3 cm from the midline); the crossing seen in one picture was perspective.

## Outdated lecture page after an update (2026-10-26)
- Live lecture pages are never reloaded for an update, so a page left open across a deploy keeps the old version.
  The 3D lab and the PDF reader load on demand and are not in the offline copy (to spare students' data), so after
  a deploy their old files are gone from the server and loading them fails ("This PDF could not be opened", no 3D lab).
- Now: a failed load of the 3D lab, the document viewer or the PDF reader (or any vite:preloadError) shows a bar on
  every page, lectures included: "Varsitor was updated while this page was open. Reload ..." with a Reload button.
  The PDF reader retries after a reload instead of keeping the failure.

## Missing app files after an update (2026-10-26)
- Vercel rewrote every unknown path to index.html, including old /assets/*.js files removed by a new deploy, so a
  page from an older version got HTML instead of code and a click (Staff sign in) silently did nothing. /assets/*
  is no longer rewritten (a missing file is a plain 404).
- When a part of the app cannot load (vite:preloadError or our own check), pages outside lectures and exams now
  reload themselves to the new version (at most once a minute); lectures and exams show the reload bar.
- Each web address (varsitor.vercel.app, varsitor.divinetech.africa) keeps its own saved copy of the app in the
  browser; the API must list both in CORS_ORIGIN on Render.

## MedVR atlas: thorax (2026-10-27)
- New region atlas/v5/thorax (3.0 MB, both sides). Z-Anatomy's Thorax collection holds only bones, joints and the
  airways, so the region is chosen by place: every structure whose middle lies inside the rib cage (T1 to T12, the
  ribs and sternum), plus the Thorax, Heart and Respiratory collections. Upper-abdominal organs and vessels under the
  dome of the diaphragm, back muscles, spinal cord and tracts, lymph nodes, scapular muscles and the brachial plexus
  are left out by name.
- New atlas system "organ" (heart, lungs, airways, oesophagus), coloured by organ; the Organs button shows only in
  regions that have organs (AtlasSpec.organs). Pleura goes with fascia (see-through).
- Z-Anatomy has no phrenic nerve in the thorax: added (illustrative, "added") from the root of the neck, right beside
  the SVC and right atrium to the caval opening, left over the aortic arch and left ventricle to the diaphragm. Added
  to the review sheet. No pericardium mesh in the source.
- Supply table: diaphragm (phrenic C3–C5), external/internal/innermost intercostals and transversus thoracis
  (intercostal nerves), levatores costarum, and the pectorals, serratus anterior and subclavius again for the chest.
- Breathing: the diaphragm's dome descends (lungs lengthen, heart drops a little); the intercostals swing the ribs
  about their heads (pump handle above, bucket handle below), the sternum following the costal cartilages, and soft
  tissue near the moving bones follows them. Internal/innermost intercostals and transversus thoracis show forced
  expiration (ribs pulled down). Worked out once per movement as a displacement field, then scaled.
- Voice: groups for heart, valves, coronary circulation, lungs, bronchial tree, great vessels, muscles of
  respiration, intercostals, rib cage, sternum, azygos, phrenic; names for the four valves, aorta, SVC, IVC.

## MedVR: nerve supply when the nerve is not in the model (2026-10-27)
- 19 muscle groups name a nerve the source model does not contain (e.g. ansa cervicalis, cervical anterior rami,
  posterior rami, inferior gluteal, dorsal scapular in the back view). "Nerve supply" then highlighted nothing.
  Now the caption adds "(nerve not drawn in this 3D model)". Scalenes now show the roots of the brachial plexus
  (C5–T1 anterior rami) and the infrahyoids the hypoglossal nerve (carrying the ansa's superior root), with the text
  saying so.

## MedVR: benchmark against Last's Anatomy (2026-10-27)
- Uchay chose Last's Anatomy: Regional and Applied (9th ed., 1994) as the benchmark. All 108 muscle groups name the
  same nerve as Last's. Changes after the comparison (agreed with Uchay):
  - Spinal roots keep the full modern range, with Last's main segments in brackets ("L2–L4 (mainly L3, L4)") for
    19 groups where Last's names fewer segments.
  - Pectoralis minor: medial and lateral pectoral nerves (mainly the medial), C6–C8 (Last's p. 56; current EMG and
    reference sources), instead of the medial pectoral alone.
  - Adductor magnus, hamstring part: kept as tibial division, L4 (current references; Last's contradicts itself,
    p. 159 vs p. 170).
  - Lingual artery redrawn as Last's p. 434 describes: short upward loop, then forwards along the upper border of the
    greater horn of the hyoid, deep to hyoglossus. Head and neck now atlas/v6/head-neck; its review mark was cleared.
- Thoracic phrenic nerves, superior thyroid artery, temporal branches of the facial nerve and the internal capsule
  agree with Last's. Last's cited in the pack's sources; its wording, tables and figures are not used.

## MedVR: missing nerves drawn (2026-10-27)
- Every muscle group in the lab now shows its nerve. Already in Z-Anatomy but left out of some regions by the
  filters, now included: accessory nerve (upper limb, back), dorsal scapular, thoracodorsal and intercostal nerves
  (back view), iliohypogastric and ilio-inguinal nerves (back view, for quadratus lumborum), nerve to subclavius
  (thorax).
- Not in Z-Anatomy, drawn after Last's Anatomy (9th ed.) on the model's own structures and marked "added": posterior
  rami (C2-L1, medial and lateral branches; back and thorax), suboccipital nerve, anterior rami C1-C4 with loops
  (cervical plexus), ansa cervicalis (superior root from XII on the carotid sheath, inferior root from C2-3 round the
  internal jugular vein, branches to the strap muscles; Last's p. 423-436), inferior gluteal nerve and nerve to
  obturator internus (below piriformis; the latter round the ischial spine; Last's p. 163-164). All six are on the
  review sheet.
- All atlas regions except the brain re-exported to atlas/v7 (v2, v5, v6 removed).
- 2026-10-27: Uchay marked all 18 added structures correct on the review sheet (including the six new nerves, the
  thoracic phrenic nerves and the redrawn lingual artery). Captions and the licence file now say "reviewed".

## MedVR atlas: abdomen (2026-10-27)
- New region atlas/v7/abdomen (2.1 MB, both sides), chosen by place (between the thoracic cage and the pelvic brim)
  plus the Abdomen collection and named wall muscles, lumbar vertebrae, hip bones and lumbar plexus nerves.
  Pelvic organs, thigh vessels, back muscles, spinal cord and lymph nodes are left out.
- Kidneys and ureters come straight from BodyParts3D (CC BY-SA 2.1 JP), imported into the export and placed on
  the centre of Z-Anatomy's kidney (offsets about 7 mm, 81-93 mm, 43-46 mm); Z-Anatomy's kidney, renal pelvis and
  ureters (non-commercial source or unclear) are removed first. The licence guard lets only objects marked
  medvr_source = BodyParts3D through.
- The liver is shown as its eight Couinaud segments (the whole-liver mesh overlapped them). Omenta and mesentery go
  with fascia (see-through). New organ colours: liver, kidney, spleen, pancreas.
- Supply table: rectus abdominis, external and internal obliques, transversus abdominis, pyramidalis, quadratus
  lumborum, psoas, iliacus, diaphragm (abdominal view). Pyramidalis (subcostal nerve) and psoas (lumbar rami) say
  their nerve is not drawn.
- Movements: the wall muscles shorten in place (rectus towards the pubis, obliques along their fibres, transversus
  draws in like a belt); the diaphragm descends and the organs under it follow.
- Voice: liver and segments, small and large intestine, kidneys, biliary tree, coeliac trunk, superior and inferior
  mesenteric arteries, portal system, abdominal walls, adrenal, appendix, IVC.

## MedVR atlas: pelvis and perineum (2026-10-27)
- New region atlas/v7/pelvis (0.7 MB, both sides), by place (pelvic brim to perineum) plus the Pelvis, Bony pelvis
  and Anal region collections; leg muscles and nerves pulled in by Z-Anatomy's Sacral plexus collection are
  left out by name. The source body is male: no female pelvic organs exist in Z-Anatomy or BodyParts3D.
- Bladder, urethra and rectum from BodyParts3D, placed by matching its prostate to Z-Anatomy's (offset 0.6, 98,
  39 mm); Z-Anatomy's urinary organs sit in its Urinary system with the non-commercial kidney and stay excluded.
- Checked against Last's Anatomy (p. 373-374, 396, 407): levator ani by perineal branches of S3-S4 on its pelvic
  surface, not the pudendal nerve; coccygeus S4-S5; external anal sphincter by the inferior rectal branch of the
  pudendal (S2), not S4. Nerve to levator ani drawn (added, on the review sheet); nerve to obturator internus drawn
  on both sides.
- Movements: levator ani lifts and draws forwards, coccygeus pulls the coccyx forwards, the external anal sphincter
  closes. Voice: pelvic floor, bony pelvis, bladder, male reproductive organs, internal iliac branches.

## MedVR atlas: female pelvis (2026-10-27)
- New region atlas/v7/pelvis-female (0.65 MB): the pelvis region's bones, walls, floor, vessels and nerves and the
  BodyParts3D bladder and rectum, without the male organs or male urethra.
- Uterus and right ovary from the NIH Human Reference Atlas (Visible Human female, CC BY 4.0), moved as one piece to
  the midline between bladder and rectum; their own shape is unchanged. The placement is baked into the vertices
  before the importer's parent nodes are removed (removing a parent moves its children).
- Left ovary from the same body (3DPX-020979); it lands within 1 mm of where the mirrored right one sat.
  Uterine tubes are drawn by MedVR (illustrative) from the cornua over each ovary.
- Not used from the files sent: the fluid-filled vestibular model (CC BY-NC); the cochlea entry (licence not shown).

## MedVR: female perineum (2026-10-27)
- Z-Anatomy has no perineal muscles (only an empty label), so MedVR draws them on the model's own pubic arch,
  ischiopubic rami, ischial tuberosities, anal sphincter and pudendal nerve, checked against Last's Anatomy
  (p. 405-411): bulbospongiosus round the vaginal and urethral openings, ischiocavernosus over the crura,
  superficial and deep transverse perineal muscles, perineal body, and the perineal nerve to all four.
- Roots shown as S2-S4 (mainly S2, S3), the agreed modern-range-with-Last's format. The deep transverse perineal
  caption notes it is mostly smooth muscle and variable in women.
- The female pelvis uses the pelvis muscle facts (factRegion), so asking for a perineal muscle no longer jumps to
  the male pelvis. Perineal muscles open from below (lithotomy view).
- All seven (with the uterine tubes) were marked correct on the review sheet on 27 October. The vagina and vestibular bulbs are not modelled yet.

## MedVR: wider note with a divider; tap in the note, find in the note (2026-10-27)
- A draggable divider (also arrow keys; double-tap resets to half) sets how wide the left side is (30 to 78 per cent)
  in every pairing: note + 3D lab, whiteboard + 3D lab, shared screen + 3D lab, and note + whiteboard with the lab closed.
  The width lives in the lecture page (kept on the lecturer's device) and students follow it: through the lab's view
  state (`split`) and, when the lab is closed, through the document message (LecturerDocSync, throttled while dragging).
  Header presets: 3D wide / Equal / Note wide. Word files and notes also get A- / A+ text size (each person's own).
- Tap a sentence in the note (PDF or Word/notes, lecturer only): the 3D lab shows what it names, exactly as the first chip
  of the strip does. Sentences that have a 3D view are underlined with dots. Nothing is highlighted on students' screens.
- Tap a structure in 3D: the note scrolls to where it is named and highlights it; tap again for the next place ("2 of 5").
  Names tried: the full name, without "muscle"/"nerve"..., first two words, first word (not "anterior", "lateral"...).
  A jump is not sent to students: their notes do not move.
- The strip stays as it was. It now cuts a heading from the sentence after it (PDF: a short line without a full stop,
  followed by a capital, counts as a heading). Scanned PDFs have no text, so none of this works on them.

## MedVR: inner ear (2026-10-27)
- Head and neck atlas v11 adds the bony labyrinth on both sides: cochlea, vestibule, anterior, lateral and posterior
  semicircular canals, common crus and internal acoustic meatus (system "organ"). Source: NIH 3D 3DPX-002432 "Cochlea and
  vestibular system" (nevitdilmen, MRI data, CC BY 4.0), the one free model of the three sent whose licence allows it.
  Not used: the print-flat schematic (3DPX-011385) and the hair-cell relief scan; the Dundee model and the fluid-filled
  vestibular model stay excluded (non-commercial).
- How: the model was registered to the position of the Z-Anatomy temporal bone (rigid fit, mirror found by search, mean
  gap about 0.4 mm to the old inner-ear surface, used only to place it), canals found by thinness and split by plane,
  vestibule, cochlea and meatus by position, every voxel assigned to its nearest part, then smoothed and simplified
  (about 28k triangles per ear). Boundaries between parts are MedVR's cuts: on the review sheet.
- Checked against Last's (9th ed., p. 530-534, Fig. 6.62): cochlea in front, vestibule in the middle, canals behind; anterior
  canal highest with ampulla lateral, posterior low with ampulla below, lateral 30 degrees off horizontal; anterior and
  posterior fuse in a common crus about 4 mm long (five openings). No disagreement found.
- Say "inner ear", "semicircular canals", "cochlea", "internal acoustic meatus" and the like: only the labyrinth shows,
  the skull almost clear, seen from the front.
- No ossicles, eardrum or hair cells: still no free source.

## MedVR: clinical lesion views (2026-10-27)
- client/src/medvr/core/atlasLesions.ts: 25 named limb lesions (radial in the groove and axilla, posterior
  interosseous, median at wrist and elbow, anterior interosseous, ulnar at elbow and wrist, axillary,
  musculocutaneous, long thoracic, suprascapular, Erb, Klumpke; common, deep and superficial fibular, tibial,
  tarsal tunnel, sciatic, femoral, obturator, superior and inferior gluteal, meralgia paraesthetica) plus root
  lesions C5-T1 and L2-S1 generated from the examination table (with the disc level that usually causes them).
- Saying the lesion ("wrist drop", "claw hand", "Erb's palsy", "foot drop", "L5 radiculopathy") traces the injured
  nerve, marks the site in red on a bony landmark, turns the paralysed muscles grey and the numb skin red, and opens
  a lesion card for everyone: site and cause, weakness, sensory loss, reflexes, signs, bedside test, nerve versus
  root. "Show the deformity" plays the posture (wrist drop, waiter's tip, claw, ape hand, pointing finger, foot
  drop...). Written in MedVR's words, checked against Last's p. 120, 126-127, 163, 213-214 (e.g. radial sensory loss
  may be only a coin-sized area; median autonomous areas are the index and middle pulps; ulnar paradox; sciatic
  anaesthesia below the knee except the saphenous strip).

## MedVR: skin nerve map and root examination (2026-10-27)
- A third skin layer, "Skin nerves": the skin divided by peripheral (cutaneous) nerve, by rules on this body's bones
  after the usual cutaneous maps (Last's p. 120 and 212): supraclavicular, axillary (upper lateral arm), radial
  branches, intercostobrachial, medial/lateral/posterior cutaneous nerves of the arm and forearm, median, ulnar and
  superficial radial in the hand; ilio-inguinal, genitofemoral, lateral cutaneous of thigh, femoral, obturator,
  posterior cutaneous of thigh, saphenous, sural, superficial and deep fibular, plantar and calcaneal nerves,
  cluneal and pudendal; trigeminal divisions and cervical plexus branches on the head and neck. Last's says both
  maps (dermatomes and peripheral nerves) must be learned; the two layers sit side by side.
- "Skin supplied by the median nerve" shows the nerve's skin area with the nerve traced.
- ISNCSCI key sensory points are placed on the skin (anatomical target snapped to the skin, trunk points found at
  the midclavicular line) and listed with the landmarks ("C6 key sensory point").
- "Test C6" (also "C6 root", "L5 radiculopathy", "myotome S1") shows the dermatome (see-through), key sensory
  point and ISNCSCI key muscles, with the reflex and Last's own key muscle in the caption where it differs (Last's
  p. 27-29: C5 deltoid, C6 biceps, T1 abductor pollicis brevis; reflexes biceps C6, triceps C7, knee L3, ankle S1).
  A level asked in the wrong view moves to its region. Table: client/src/medvr/core/atlasNeuro.ts.
- Atlas moved to v10.
- Myotomes: after "test C6" the lecturer's "Play C6 myotome" button (or saying "play the C6 myotome") plays that
  root's one key movement (ISNCSCI key muscles: C5 elbow flexion, C6 wrist extension, C7 elbow extension, C8 finger
  flexion, T1 little-finger abduction, L2 hip flexion, L3 knee extension, L4 ankle dorsiflexion, L5 great toe
  extension, S1 ankle plantarflexion). The skin layers hide while it moves (they are not attached to the bones).
- All 56 review cards (to the skin nerves and root examinations) were marked correct on 27 October.

## MedVR: skin outline and dermatomes (2026-10-27)
- Z-Anatomy has no skin surface (its body regions are outline curves only). BodyParts3D's skin (FMA7163) comes
  from a different body and would not sit over these muscles, so MedVR makes the outline from this body: all
  muscles and bones sampled into a 3 mm voxel grid, dilated ~8 mm (3-4 mm for hands and feet so digits stay apart),
  cavities filled, marching cubes, smoothed, ~220k faces for the whole body (cached as OBJ via MEDVR_SKIN_CACHE).
- Each region keeps the skin over its own bones (limbs, head and neck, spine) or its muscles and bones (thorax,
  abdomen, pelvis). Dermatomes are assigned per face by rules on the nearest bone and this body's landmarks
  (sternal angle T2, 4th costal level T4, xiphoid T6, L3/4 disc umbilicus T10, inguinal ligament T12; vertebral
  levels behind; limb axes; finger and toe bones), after the ISNCSCI key sensory points and Last's p. 23-24 (C7 at
  the extremity; C4 over the shoulder and T2 at the axilla; L4 over the tibia, L5 over the fibula and big toe;
  walk on L5 and S1, sit on S3, S4 perianal; S2 a narrow posterior strip; front third of labia/scrotum L1).
- Layers "Skin" (see-through, never blocks a tap) and "Dermatomes" (labelled patches). Voice: "dermatomes",
  "C6 dermatome", "trigeminal skin areas", "skin". The face is labelled by trigeminal division, not as dermatomes.
- The atlas moved to v9 (new model files for every region).
- A paid TurboSquid model of the vulva was considered and declined: its licence forbids distributing the model
  file. MedVR keeps its own drawn version unless an openly licensed model appears.

## MedVR: muscle cards and bony landmarks (2026-10-27)
- Tapping a muscle opens a card on the 3D view: origin, insertion, nerve supply with roots, blood supply, main
  actions, and "Play movement" (lecturer). The lecturer's tap opens it for everyone (atlas.card in the shared view);
  a student's tap opens it on their own screen only. It can be made smaller or closed; "Show all" closes it.
- Origin, insertion and actions are in client/src/medvr/core/atlasDetails.ts, written in MedVR's own words and
  checked against Last's Anatomy (9th ed.); nothing is copied from the book.
- Checked against Last's bone chapters (where it lists every attachment) and its muscle descriptions. Corrected:
  stylohyoid insertion (junction of the body and greater horn of the hyoid), pyramidalis origin (pubic crest).
  Kept the modern convention where Last's differs only in naming: Last's calls the tibial end of popliteus and the
  hyoid end of thyrohyoid their origins, and puts the levator scapulae insertion at the upper angle only.
- Bony landmarks come from Z-Anatomy's own label pointers: each named pointer starts on the bone, and the exporter
  keeps that point (snapped to the nearest bone surface within 8 mm, or within 2 cm when one bone is clearly the
  nearest, e.g. the mastoid process) for the bones of each region, mirrored for
  two-sided regions. They are listed in each region's index.json ("landmarks").
- "Show the ASIS", "where is the greater trochanter", "medial epicondyle", "the malleoli" etc. put a bright marker
  on the point with its name, fade everything but that bone, and turn the camera to look at the point face on.
  Common abbreviations and short names (ASIS, PSIS, AIIS, sit bone, Lister's tubercle, Gerdy's tubercle) are known.
- Reviewed on 27 October: the muscle card and 11 sample landmarks (ASIS, greater trochanter, malleoli, tibial
  tuberosity, humeral epicondyles, olecranon, acromion, ischial tuberosity, spinous process, mastoid process, sternal
  angle) all marked correct.
- The atlas moved to atlas/v8: the model files are cached "cache first" on devices, so changed files need a new
  folder to reach phones that opened the old ones (the female pelvis changed several times on 27 October).

## MedVR: female pelvis completed (2026-10-27)
- No openly licensed vagina model exists (the NIH reference organs stop at the uterus and ovaries; BodyParts3D is a
  male body), so MedVR draws the vagina, female urethra, clitoris, bulbs of the vestibule and greater vestibular
  glands, after Last's (p. 392-393, 410). The vagina (about 7 cm) runs from around the cervix to the opening midway
  between the back of the bladder and the front of the rectum, measured at each height; it touches neither.
- The female urethra is about 2.5 cm in the model (normally about 4 cm) because the BodyParts3D bladder, placed by
  the male prostate, sits low; its caption says so.
- The licence guard blocks names like "vestibule" (the non-commercial inner ear); shapes MedVR draws from scratch
  (medvr_source MedVR-organ or MedVR-perineum, marked added) are exempt, nothing else.
- Reviewed on 27 October: vagina, female urethra, clitoris, bulbs of the vestibule and greater vestibular glands
  all marked correct.
- The vagina and urethra open in a side view; the external genitalia, clitoris and bulbs from below.

## MedVR: "Show all" button (2026-10-27)
- When one structure is singled out (tapped or asked for), a "Show all" button appears at the top right of the 3D
  view, beside the names. It clears the focus, stops any movement and fits the whole model again. The lecturer's tap
  restores it for everyone; a student's restores only their own screen.

## Lecture PDF: retry with a fresh link (2026-10-27)
- A PDF that fails to open is retried once with a fresh download link (the cached link can expire on a long-open
  page, or a network blip interrupts it); after that the viewer shows "Try again". The reason goes to the console
  ("[lecture-doc] PDF could not be opened: ...").
- PDF pages are drawn at about twice the screen's pixel density (at least 2x, at most 3x, under ~9 million pixels a
  page), so small print in lecture notes is crisp on 1x laptop screens, projectors and the students' half-width view.

## MedVR: live class quiz (2026-10-27)
- Lecturer: "Quiz" button in the 3D lab header opens a panel (topic, limb, "Make a question", "Ask the class",
  "Reveal answer", "Clear from screens"). Topics: spot the muscle (lit up in 3D, no name or labels), nerve supply,
  spinal levels (ISNCSCI key muscle and key sensory point, Last's noted at the reveal), nerve injuries (clinical picture
  to the nerve; Erb and Klumpke against the trunks), mixed. Questions come only from the checked data
  (client/src/medvr/core/atlasQuiz.ts); only muscles with one plain nerve are used for "nerve supply", and wrong
  options never share a nerve word with the right one.
- Students answer on their own screen (bottom sheet, can be folded to see the 3D). The lecturer sees counts per option
  live and, at the reveal, the share right and the commonest wrong answer; the answer is shown in 3D with its card.
- Sync: LiveKit data topic "medvr-quiz". Students accept ask/reveal/close only from the lecturer; the lecturer takes
  one answer per sender identity. The right answer is not in the "ask" packet. A student who joins late sends "want"
  and gets the question on screen. While a spot question is open a student's tap on the structure does not show its
  name. Nothing is stored: v1 is live only (no marks, no homework).

## MedVR: everyday names for knee, spine and pelvis structures (2026-10-28)
- Added so notes and speech work: medial collateral ligament (superficial and deep tibial collateral), lateral collateral
  ligament (fibular collateral), menisci, iliotibial band, plantar fascia, scaphoid; groups for the vertebral column,
  spinal curves (side view), cervical / thoracic / lumbar vertebrae, intervertebral discs and the pelvic girdle.
- Fixed: "biceps femoris" no longer shows biceps brachii and "triceps surae" no longer shows triceps brachii
  (the plain "biceps" / "triceps" aliases took them). They now show the hamstrings and the calf muscles.

## MedVR: kinesiology body (2026-10-28)
One whole skeleton built from the atlas region bones (they share a coordinate system), rigged with estimated joint centres. Views: plumb line and five posture deviations (Week 6); centre of gravity (Winter segment masses), base of support, weight/reaction/torque and the hip abductor lever system (Week 2); gait cycle with Trendelenburg, lurch, foot drop, hemiplegic and antalgic compensations (Weeks 9-10). All Illustrative. Roll, slide, spin and the convex-concave rules are a schematic (disc, plate, cup), not a real joint (Week 5). Viewer labels can now be dynamic and attached to moving objects.

## Department HODs create programmes again (2026-10-28)
Reverses the 2026-10-04 "Admissions only" rule. A department HOD creates and edits programmes (undergraduate or postgraduate, duration, degree awarded) in their own department: POST /staff/hod/departments/:id/programmes and PATCH /staff/hod/programmes/:id, with a "+ New programme" form in Hod.jsx. The Admissions HOD can still create for any department and keeps pass marks, entrance tests and "accepting applications".

## Add-on plans, stage 1: prices and who has access (2026-11-01)

**What this is.** The foundation for selling MedVR, staff meetings and the PDF editor as a "Suite", to institutions, departments and individuals. Nothing here takes money, shows a screen or changes existing behaviour; it only adds files nothing calls yet.

**Decisions (from the pricing discussion).**
- Prices live in one file, `lib/pricing.js`. Institution plans are sized by students (as before) and now also by staff. The Suite is included from Academy upward and an add-on below that. New top plan University Max (up to 2,000 staff); beyond that, Enterprise (quoted).
- A Department plan covers lecturers only (not students). Students are covered by the institution plan, or buy a personal student plan.
- Personal plans: Lecturer and Student, 14-day trial, AI top-ups of 10 conversions for $4.
- Banked days: if a person pays personally and a department or the institution then covers them, their paid days PAUSE and are kept; if that cover ends, the days resume. No refunds. No daily job: every access check settles the clock (`entitlementLogic.js`).
- Prices in the file are the agreed starting point and still get reviewed with the Varsitor and MedVR price pages.

**Not yet built.** Checkout and card payment (needs Paystack/Stripe keys), the webhook, My subscription, department purchase by HOD, trial start, AI pool counting, and connecting the PDF Studio and MedVR access checks to `accessFor`.

**Check:** `node server/scripts/entitlementCheck.mjs` prints "entitlement checks passed".
## Add-on plans, stage 2: subscribe, My subscription, card checkout (2026-11-01)

**What it does.** Lecturers and students get a Subscription page (staff sidebar "Subscription", student portal "Subscription") showing how they are covered (institution, department or their own plan), their paid and saved days, the Lecturer ($12) or Student ($4) plan with monthly/yearly buttons, and their payments. `routes/subscription.js` serves `/subscription/me`, `/checkout`, `/verify/:reference`, `/test-pay`, plus the Paystack webhook `/api/subscription/webhook/paystack` (raw body, HMAC signature checked, amount checked, safe to receive twice). Payments live in `subscription_payments`; a paid payment adds 30 or 365 days through `addPaid` (stage 1).

**Test mode.** With no `PAYSTACK_SECRET_KEY`, checkout says "Card payment is not set up yet". With `SUBSCRIPTION_TEST_MODE=yes` it offers a "Record a test payment" button that adds the days without moving money. Never turn the test mode on once real keys are in (the server refuses test payments when keys exist).

**To go live.** On Render set `PAYSTACK_SECRET_KEY`, `PAYSTACK_CURRENCY` (NGN or USD), `USD_NGN_RATE` (naira per dollar, if NGN), and `APP_URL` (the website address). In the Paystack dashboard set the webhook URL to `https://varsitor.onrender.com/api/subscription/webhook/paystack`.

**Not yet built.** HOD buying a department plan, the 14-day trial start, AI conversion counting, connecting MedVR / PDF Studio / meetings access to `accessFor`.

**Checks:** `node server/scripts/entitlementCheck.mjs` and `node server/scripts/paymentsCheck.mjs`.
## Add-on plans, stage 3: MedVR access and the 14-day trial (2026-11-01)

**What it does.** `lib/medvrAccess.js` decides whether a lecturer may open the MedVR lab: covered by the institution plan, the department plan, or their own plan (stage 1 rules). The lecture room (`MedVRLaunch.jsx`, lecturer side) asks `GET /subscription/access/medvr` before opening the lab; the speech routes (`medvrVoice.js`) refuse with 402 when the lecturer has no access. Students watching a lecturer's lab in a live lecture are not blocked: they are covered by the lecturer being on a plan.

**OFF by default.** Nothing is blocked until `MEDVR_ENFORCE=yes` is set on Render. Before that, everybody keeps full access, and no free trial is started (so no one's trial runs out early). When switched on: a lecturer who is not covered gets a one-time 14-day free trial the first time they open MedVR; after it ends the lab shows "Your free MedVR trial has ended" with a link to Subscription. Platform admins and exempt institutions (DUFUHS) are never blocked. Any fault in the check lets the lecturer in (a lecture must never stop because of billing).

**Not yet built.** The student's own Study use of MedVR outside a lecture (needs the separate student Study page), HOD buying a department plan, AI conversion counting, PDF Studio and meetings access.
## Add-on plans, stage 4: the HOD buys a department plan (2026-11-01)

**What it does.** On the HOD page, Settings tab, a "Department plan" card lets the head of an academic department buy a size (up to 10, 25 or 50 staff; monthly or yearly). A paid plan covers every lecturer whose staff record is in that department (MedVR, staff meetings, PDF editor); students are NOT covered. Routes are in `routes/departmentPlan.js` (`GET` and `POST /staff/hod/departments/:id/plan[/checkout]`), only for the department's head, never for the admissions office. It uses the same card checkout and test mode as stage 2 (`beginCheckout` in `lib/payments.js`); a paid payment adds days to a department entitlement through `addPaid`.

**Rules.** The size must fit the department's current staff count (it refuses a size that is too small). If the institution's plan already includes the Suite, the card says a department plan is not needed. Lecturers' own paid days pause while the department (or institution) covers them. A lecturer belongs to one department (`staff.department_id`).

**Not yet built.** AI conversion counting and pools, PDF Studio and meetings access, the student Study page, a warning to the HOD when staff outgrow the size.
## Add-on plans, stage 5: AI note conversion counting (2026-11-01)

**What it does.** `lib/aiCredits.js` counts the new "Make 3D-ready" conversions only (the existing AI marking and question generation keep their own limits in plans.js). A lecturer's conversion is paid by, in order: the institution's shared monthly pool (plan's `aiPool`, at most 5 per lecturer; an exempt institution has no pool limit and a 20-per-lecturer cap), the department plan's shared pool, the lecturer's own plan (10 a month paid, 3 on the free trial), then bought top-ups (10 for $4, never expire). Months are calendar months in UTC. `spendConversion(who, ref)` takes one inside a transaction with a lock (two requests at once cannot both take the last place); call `refundConversion(id)` if the AI call then fails. At the limit it answers 402 with a plain reason.

**Screens.** The Subscription page (lecturers) shows the AI card and a "Buy 10 more for $4" button (`GET /subscription/ai`, `POST /subscription/ai/top-up`), using the same card checkout and test mode. Students never use AI.

**Not yet built.** The "Make 3D-ready" feature itself (it will call `spendConversion`). Known gap: an institution on Department / Department Plus / Department Max that has paid for the Suite as an add-on is not yet recognised as covered; today only Academy and above (Suite included) and exempt institutions count. A platform-admin switch for the add-on is needed.
## Add-on plans, stage 6: Suite add-on switch (2026-11-01)

**What it does.** Academy, Campus and University include the Suite (MedVR, staff meetings, PDF editor); Department, Department Plus and Department Max can buy it as an add-on. The platform admin ticks "Suite add-on paid" under the institution's plan on the usage screen (`PATCH /platform-admin/institutions/:id/suite`, stored in `institutions.suite_addon`, created on first use). A ticked add-on only counts while the institution has a plan and is not locked. It then covers all the institution's staff and uses that plan's AI pool (`SUITE_BY_PLAN[plan].aiPool`, 5 per lecturer). The HOD's department-plan card also says a department plan is not needed. Billing for the add-on stays manual/offline like the institution's plan (price: Suite add-on column in pricing.js).

**Not yet built.** Institutions requesting the add-on themselves; the add-on price shown on the institution upgrade screen.
## MedVR Study, step 1: separate site, accounts, notes beside the 3D lab (2026-11-01)

**What it is.** A standalone MedVR for people outside any institution (and for lecturers/students who want it alone). Same repo, but its own Render service (`node src/study.js`) and its own Vercel project (build with `VITE_APP_MODE=study`), so Study traffic cannot slow a live Varsitor lecture. Same Supabase database, with a small connection cap (`DB_POOL_MAX`, e.g. 3 on the Study service). Move to its own database only if Study usage grows.

**Accounts.** `study_users` (email + password, choose student or lecturer). A Study lecturer counts as `staff` kind and a Study student as `student` kind in the entitlements tables, with the Study user id as holder id and no institution. Sign-in lasts 30 days. Not built yet: email confirmation, password reset, signing in with a Varsitor login.

**Plan and trial.** Same prices as the personal plans (lecturer $12/$115, student $4/$38). The 14-day free trial and the plan check are ALWAYS enforced for Study accounts (Varsitor's `MEDVR_ENFORCE` switch does not apply). The page re-checks the plan every 15 minutes; if it ends, the person finishes the page they are on and sees Subscribe. No limit on hours.

**Own plan days now count one at a time.** A free trial is used first, then paid days (before, paying during the trial burned both at once). Applies to Varsitor staff and students too.

**Notes.** Kept in the browser (IndexedDB), not on the server: typed notes, .txt/.md, Word (.docx), PDF, pictures. They use the same viewer and tap-a-sentence-to-3D engine as live lectures (special lecture id `study`). The 3D lab runs on a Room that never connects.

**Not yet built.** Download/upload of lesson files, the "Make 3D-ready" AI conversion (needs an Anthropic API key and a spending cap), sending a lesson file into a live lecture. In Study the lab's Quiz and Voice buttons need a live lecture and do not work yet.
## MedVR Study: email confirmation and password reset (2026-11-01)

**What it does.** A new Study account must enter a 6-digit code emailed to it before it gets a sign-in (so nobody can start trials with other people's addresses). Forgot password: a 6-digit code is emailed, then the person sets a new password. Codes last 15 minutes, allow 5 wrong tries, and can be re-sent once a minute (only a hash is stored, in `study_codes`). A reset code also proves the address. Accounts made before this stay confirmed. The Study server sends mail through the same `SMTP_*` settings as the main server (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, optional `SMTP_FROM`), copied to the Study service on Render. Without them, sign-up answers "We could not send the email" and nobody can confirm.
## MedVR Study logo and link preview (2026-11-01)

**Logo.** A teal 3D cube with a white medical cross, circled by a gold orbit (palette matches Varsitor: dark ink, teal, gold); wordmark "MedVR" in serif with "STUDY" spaced below. Files in `client/public`: `medvr-mark.svg`, `medvr-mark-192.png`, `medvr-mark-512.png`, `medvr-og.jpg` (1200x630 link preview), `medvr-study.webmanifest`.

**Where it shows.** The Study build (`VITE_APP_MODE=study`) writes its own title, icon, home-screen manifest and WhatsApp/Facebook/Telegram/LinkedIn link-preview tags into `index.html` at build time (`medvrStudyHtml` in `vite.config.js`); the Varsitor build is unchanged. The site address in the tags is `VITE_SITE_URL` (default `https://divinetech-medvr.vercel.app`). Every Study email (confirmation and reset codes) carries the logo as an inline picture (`server/src/lib/studyEmailAssets.js`). A link already shared can keep showing the old picture for a while: WhatsApp keeps its own cache.
## Kinesiology library, stage 52: playable concepts and the convex-concave rule on real bones (2026-11-02)

**Library plan.** One library with two shelves, Biomechanics and Kinesiology, about 105 concepts from both outlines (no course codes, weeks or school names anywhere on screen). A concept's `theme` starts with its shelf ("Kinesiology · Joint mechanics", "Biomechanics · Stability and balance"); the View list groups by it. Built in merged stages from 52 onwards, joint mechanics first.

**Playable concepts (engine).** A concept may carry `play` (core/types.ts): the model tier, controls (slider, toggle, choice; a slider's range can follow a choice) and predict-then-reveal questions. The values travel in the shared view state (`ViewState.play`, `ViewState.predict`; sync.ts cleans them: at most 16 short keys, numbers, booleans or short words). Builders get `setControls(values)` on every state change and give `readouts()` (live numbers). `components/MedVRPlay.jsx` shows the tier note, the controls, the question and the numbers beside the model; `TierPill` sits in the lab header.
- Live lecture: only the lecturer moves the controls and asks or reveals; students see the same model and numbers, choose their answer on their own screen (not sent anywhere in this version), and can still turn and zoom.
- Study: everyone drives their own lab and must choose an answer before "Reveal and play".
- While a question is open the answer is hidden: no roll or slide arrows, contact trails or numbers until the reveal. The reveal moves the model smoothly to the question's position.
- Model tier on screen: "Real model" (real bones, joint surfaces fitted) or "Simplified model" (a drawing). The whole-skeleton posture, balance and gait views are labelled Real model (atlas bones, joint centres estimated); the disc, plate and cup views are Simplified model and renamed "(drawing)".

**Real joints (core/kineJoint.ts, public/medvr/joints/v1).** Z-Anatomy bones cut to the joint ends (tools/medvr/za_joints.py), with fitted surfaces: humeral head sphere (22.5 mm, error 0.7 mm), glenoid direction; femoral head sphere (23.4 mm, error 0.5 mm), acetabular direction; posterior condyle spheres (19.6 mm medial, 16.5 mm lateral), tibial plateau edges, trochlear groove circle.
- Shoulder and hip: the moving bone turns about the head centre. The turn is split into spin (about the line from the head centre to the socket) and roll and slide (the rest): roll = radius × angle, taken back by an equal opposite slide. "Slide lost" leaves only the roll: at the shoulder the head climbs until it meets the acromion (space under the acromion 6 mm on these bones); at the hip the drawing is shortened at 8 mm and the full figure is given. Shoulder movements: abduction in the plane of the scapula (pure roll and slide), flexion at right angles to it (almost pure spin), rotation about the shaft. Hip: flexion (mostly spin, the axis 39° from the contact line), abduction, rotation about the mechanical axis.
- Knee: flexion about the line through the two condyle centres; medial contact stays, lateral moves back 15 mm by 120° (Freeman and Pinskerova 2005; weight-bearing MRI up to 22 mm, Johal et al. 2005), so the tibia turns inwards. Either bone moves (the arrow words follow the rule). Slide lost: the femur rolls off the back of the lateral plateau at about 73°. The patella is hidden by default (its path is simplified: about the groove centre with the tendon length kept).
- Sources added: Neumann 2012 (JOSPT), Levangie and Norkin 2005, Freeman and Pinskerova 2005, Johal et al. 2005. Hip flexion: Neumann describes spin, Levangie and Norkin an anterior roll with posterior slide; both are cited and the measured split is shown.
- Measured on these bones, where they differ from usual figures: space under the acromion 6 mm (about 1 cm usually quoted); glenoid contact area found 28 mm high (the bony glenoid is about 35 mm; only the part facing the head is counted).

**Not yet built.** The lecturer does not see the class's predictions (could use the quiz channel later); pelvis-on-femur movement; screw-home and packed positions (next stage).

## MedVR note strip: every chip opens its own body region; several parts in one sentence (2026-11-02, stage 52a)
- Fixed: a chip built while its region was on screen had no region of its own, so it opened in whatever region was showing when tapped (after the wrist, "Knee joint ↔ the muscles that move it" showed the wrist again). Every chip now stores its region's view, and a chip for the region already on screen changes the view in place.
- "Joint ↔ the muscles that move it" now uses the joint's own region (shoulder, elbow, wrist: upper limb; hip, knee, ankle: lower limb), whatever region the sentence matched first.
- One model at a time. A sentence naming parts in one region shows them together on one chip. A sentence naming parts in different regions ("the knee and the elbow") gets one chip per part, each opening its own region. Tapping such a sentence in the note shows the part tapped (or the first part), and a line under the strip names the parts in the other region to tap in the strip.
## Kinesiology library, stage 53: packed positions, end-feels, capsular patterns, screw-home, knee ligament tests (2026-11-02)

**New concepts (9).** Joint mechanics: Close-packed and loose-packed positions (shoulder, hip, knee in one view), Knee screw-home (locking) and unlocking. Joint examination: Capsular and non-capsular patterns, End-feels. Knee ligament tests: Lachman, Anterior and posterior drawer (with posterior sag and the false-positive anterior drawer), Valgus and varus stress (30° and full extension), Pivot shift, Knee instability when standing and turning. All Real model tier, playable, with 2–3 predict questions each.

**Ligaments on the real bones.** `tools/medvr/za_ligaments.py` takes the Z-Anatomy ligament and capsule models (glenohumeral ligaments and capsule, coracohumeral; iliofemoral, pubofemoral, ischiofemoral and hip capsule; ACL, PCL, superficial and deep MCL, LCL, oblique popliteal ligament, knee capsule, iliotibial tract) and keeps only the ends of their attachment areas, cut into fibres, in `public/medvr/joints/v1/<joint>-ligaments.json` (new files; the bone files are unchanged). `core/kineLigaments.ts` draws each fibre as a straight line between its two ends, each end moving with its bone, coloured by its length change from standing in millimetres (not per cent: in standing many fibres are folded, so a per cent of that length misleads). Torn ligaments are two red stubs.

**Engine.** Code split: `kineJointParts.ts` (shared pieces), `kineJoint.ts` (ball joints, now with combined positions, a faint "normal end" bone and ligaments), `kineKnee.ts` (the knee: Stage 52 roll and slide unchanged, plus screw-home, tests, standing instability, end-feels), `kineJointSet.ts` (three joints in one view, one shown at a time). Registry: `kine-joint` takes extra params as fixed settings (e.g. `test: 'lachman'`); new `kine-joint-set` with `mode` packed or capsular. A readout may carry a small graph (`Readout.curve`), drawn by `MedVRPlay.jsx`; used for force against translation, resistance against movement and the pivot-shift curve, and available to later stages (torque, length-tension, gait curves).

**What is measured and what is taught.** Measured on these bones: every ligament length change, the screw-home turn's geometry. Teaching values (labelled so in the model note and claims): millimetres of translation or opening in the tests (set to the IKDC bands and the grade I–III opening bands), the pivot-shift shift (8 mm, reducing between 28° and 38°), the end-feel curves, and the capsular-pattern proportions (Cyriax gives the order, not ratios). Screw-home: about 10° of outward tibial turn over the last 30°, part from the measured lateral roll-back and the rest added near extension.

**Where the build disagrees with the usual figures (Last's Anatomy, standard texts).** The Z-Anatomy superficial MCL is short: its tibial attachment is about 4 cm below the joint line (usually about 6 cm) and its fibres about 66 mm long (usually about 10 cm). The ACL fibres measure about 29 mm and the PCL about 33 mm (usually about 32–38 mm and 38 mm). Hip close-packed: on these straight-line fibres the pubofemoral and ischiofemoral ligaments lengthen (6–8 mm) but the iliofemoral ligament hardly changes, where texts say all three wind tight; wrapping over the femoral head is not modelled. Shoulder close-packed: the inferior glenohumeral ligament and capsule lengthen far more (18 and 39 mm) than a real stretch, because the axillary pouch is folded in standing; read these as "taut", not as strain.

**Sources added.** Magee 2014, Cyriax 1982, Benjaminse et al. 2006, Butler et al. 1980, Grood et al. 1981, Hefti et al. 1993 (IKDC), Galway and MacIntosh 1980, Hughston et al. 1976.

**Not yet built.** The lecturer does not see the class's predictions; pelvis-on-femur movement; meniscal tests.

## Kinesiology library, stage 54: the shoulder complex and joint mobilisation (2026-11-02)

**New concepts (10).** Shoulder complex: Scapulohumeral rhythm, Sternoclavicular and acromioclavicular movement, Subacromial impingement and the painful arc, Scapular force couple. Joint mobilisation: Maitland grades, Which way to glide (shoulder), Ankle mobilisation (posterior glide of the talus), Mulligan SNAG (lumbar), McKenzie extension. Joint mechanics: Ankle roll and slide (real bones). All Real model tier, playable, 2–3 predict questions each.

**New models** (`tools/medvr/za_stage54.py`, Z-Anatomy): `ankle.glb/.json` (distal tibia and fibula, talus, calcaneus; talar trochlea circle 19.0 mm; ankle axis through the malleolar tips, tilted 21°), `lumbar.glb/.json` (L3–L5, upper sacrum, three discs and nuclei; per-disc centre, mid-plane, height, centre of rotation; spinous tips), `shoulder-complex.json` (clavicle ends, scapular angles, root of the spine, greater tuberosity on the existing shoulder bones; clavicle 155 mm).

**Builders.** `kineShoulderComplex.ts` (clavicle turns at the SC joint, scapula at the AC joint, humerus at the glenohumeral joint; rhythms: normal, scapula held still, stiff glenohumeral joint, weak serratus anterior; focus: rhythm, clavicle, impingement, couple). `kineAnkle.ts` (open and closed chain roll and slide, slide lost, posterior glide). `kineLumbar.ts` (segments turn about a centre near the back of each disc; discs change shape between the vertebrae, front and back heights measured; modes McKenzie and SNAG). `kineMobilise.ts` (Maitland grades as oscillations of an inferior glide with a movement diagram; glide direction by the convex-concave rule). The ball-joint builder gained an accessory glide in the treatment plane (`glideDir`, `glideMm`).

**Measured and taught.** Measured on the bones: the arm elevation reached, the greater-tuberosity-to-acromion gap and its curve, the capsule and ligament length changes during glides, the ankle roll and slide, the disc heights. Teaching values: the rhythm (scapula about 0.1° per degree up to 30°, then 0.4°, about 2:1 overall; Inman, Ludewig), the share at each clavicular joint, the joint play and Maitland grade bands, the ankle glide size, the lumbar share per level, the nucleus shift (0.12 mm per degree), the SNAG glide (1.5 mm) and its pain example.

**Where the build differs from the usual figures.** On these bones the greater tuberosity comes closest to the acromion (under the 6 mm tendon-and-bursa allowance) at about 100–130° of arm elevation, later than the usual 60–120° painful arc; the gap is measured to the acromion only (no coracoacromial ligament). With the scapula held still the arm reaches about 129° measured (120° glenohumeral). External rotation glide: the convex-concave rule gives an anterior glide; Johnson et al. 2007 found a posterior glide better in adhesive capsulitis, and the screen says so.

**Sources added.** Inman et al. 1944, Ludewig et al. 2009, Kessel and Watson 1977, Hengeveld and Banks 2014, Johnson et al. 2007, Mulligan 2010, McKenzie and May 2003, Fennell et al. 1996.

**Not yet built.** Thorax under the scapula; cervical SNAGs; the lecturer does not see the class's predictions.

## Kinesiology library, stage 54b: every concept playable; sentences open the right model (built on top of stage 54 shoulder complex) (2026-11-02)

**What was wrong.**
1. The roll, slide and spin concepts loaded the whole-skeleton engine (`kine-body`) instead of their own drawing (`kine-arthro`), so they showed no ball and no plate. They now use their own model.
2. A concept was found only by exact phrases ("humeral head roll and slide"), so "the humeral head rolls upward and slides downward" matched nothing and fell through to the plain atlas. Tapping a bone word in the sentence opened the atlas bone before anything else was tried.
3. 19 of the 31 kinesiology concepts (posture ×6, balance ×2, gait ×6, roll, slide, spin, convex, concave) had no controls.

**Matching (core/conceptPack.ts, MedVRLab.jsx).**
- `Concept.patterns`: regular expressions for whole sentences, tried with the trigger phrases (the longest match wins). `matchPattern` uses patterns only. Tapping a sentence that matches a pattern of a playable concept opens that concept first, whichever word was tapped. The strip chip does the same and remembers the sentence.
- `PlaySpec.presets`: the sentence chooses start values ("open-chain" starts with the tibia moving, "closed-chain" or "squat" with the femur moving, "abduction" or "rotation" picks the movement, "extension" starts the knee flexed). `showConcept(c, layers, atlasView, heard)` applies them, then plays once.
- Pack patterns: shoulder (humeral, glenoid, glenohumeral + roll, slide, glide, spin), hip (femoral head, hip, acetabulum + the same), knee (tibia, condyles, knee, femur + the same), the two rules (convex… concave, concave… convex), roll, slide, spin. `validatePack` checks that every pattern compiles.

**The two rules on real bones.** `arthro-convex` (convex on concave rule) opens the real shoulder; `arthro-concave` (concave on convex rule) opens the real knee with the tibia moving. The old disc, plate and cup drawings of the two rules are gone (nothing else referred to their ids). Their trigger phrases moved to these two.

**Roll, slide and spin (core/kineArthro.ts).** One drawing for all three: a ball on a plate, with a choice of Roll, Slide, Spin or Roll with slide, a slider for how far, and a slider for the share of the roll that slips. The numbers come from the definitions: arc of the moving surface that has touched (radius × turn), distance covered on the fixed surface, ticks that have met (they light up), and the unmatched part. Roll: the two are equal. Slide: the moving arc is 0. Spin: the fixed distance is 0. A roll with a 100% slip is shown as "roll cancelled by an equal slide: the centre stays in place", the case of the convex head in its socket. Labelled Simplified model.

**Posture, balance and gait (core/kineBody.ts).** `setControls` and `readouts` added.
- Posture: a slider for how marked the deviation is (0% ideal, 100% the typical textbook deviation) and, for the side views, a choice among ideal, lordotic, flat back, sway back and forward head. Live numbers: each landmark's distance from the plumb line, coloured green, amber or red.
- Balance: a lean slider, a stoop switch (centre of gravity nearer the toes), and body mass. Live numbers: whether the line of gravity is inside the base of support, the distance to its edge, body weight and the torque of body weight about the ankles (mass × 9.81 × the horizontal distance). One-leg stance: the shift over the standing foot, a weak-abductor switch, the two moment arms about the hip and their ratio. No muscle force figure is shown yet; that waits for the hip torque stage, where Neumann and Winter are checked.
- Gait: a slider to stop the walking at any point in the cycle, a switch for the problem (not on normal gait), and live numbers: position in the cycle, stance or swing and the phase name of each leg, right hip, knee and ankle angles, and the problem shown.
- Every one of these has a predict question: the answer is hidden until the reveal.

**Medicine layer.** A concept with nothing to say in it (roll, slide, spin) no longer shows a Medicine layer button.

**Tested.** All 31 concepts load without errors and return live numbers; the sentences from the course table open the right concept with the right start values (`matchConcept` and `presetValues` on 8 sentences); the lordotic slider moves the landmarks; the balance lean at 16° puts the line of gravity 9 cm outside the base. Not tested: tapping a sentence in a real note with a live lecture (needs LiveKit).
**Known.** In the lordotic view the landmarks stay within about 2 cm of the plumb line at 100%: that is the existing posture model, not changed here.

## Kinesiology library, stage 55a: joint types, motion, planes, elbow and hand, spine (2026-11-02)

Stage 55 was split: 55a here; 55b (hip angles, Q-angle and patellar tracking, ankle and foot, wobble board, jaw) next.

**New concepts (9).** Joint mechanics: Joint types and degrees of freedom (hip, humeroulnar, radioulnar, wrist, thumb CMC, AC joint), Types of motion (rotary, translatory, general plane), Planes and axes in exercises (squat, bridge, side-lying leg raise, clam shell on the hip, with the plane and axis drawn). Elbow and hand: The elbow (flexion and the carrying angle), Forearm pronation and supination, Grips (power, spherical, hook, tip, pad, key), Tenodesis. Spine: Spinal coupling (lumbar), Lumbopelvic rhythm. All Real model tier, with controls, live numbers, predict questions, sentence patterns and presets.

**New models** (`tools/medvr/za_stage55a.py`, Z-Anatomy): `elbow` (capitulum 12.7 mm and trochlea 13.3 mm spheres; flexion axis through both; pronation axis radial head to ulnar head), `hand` (all 27 bones; joint centres between bone ends; palm normal), `spine` (L1 to the pelvis with both femur tops and five discs; femoral heads 16.7 cm apart, radius 23.8 mm; ASIS and PSIS).

**Builders.** `kineElbow.ts`, `kineHand.ts` (wrist about the capitate head; finger joints across each bone; thumb CMC with flexion, abduction and long-axis rotation; the thumb's angles for each pinch are found by a search that brings its tip to the contact point on the index finger: tip pinch 4 mm, pad pinch 10 mm), `kineSpine.ts` (pelvis turns about the femoral heads; discs deform between vertebrae; modes rhythm and coupling), `kineCompare.ts` (several real joints in one view, one at a time; modes types, motion, planes). Also fixed: a strict type error on the knee presets (stage 54b).

**Measured and taught.** Measured: the carrying angle, radial styloid to ulnar head, pinch gaps, fingertip to palm, disc heights, the pelvic tilt (ASIS 6° below PSIS standing). Teaching values: grip angles, tenodesis coupling, lumbar and pelvic shares (after Esola et al. 1996), coupling ratio.

**Where the build differs from the usual figures.** The carrying angle on this skeleton is about 3° (usually 10–15°); the screen says so. Lumbar coupling is shown as a choice, with the note that studies disagree (Legaspi and Edmond 2007); cervical same-side coupling is stated, not modelled.

**Tested.** All 50 kinesiology concepts load with live numbers and no page errors (harness loop over every id).

**Not yet built (55b).** Hip inclination and anteversion, Q-angle and patellar tracking, ankle and foot (subtalar, arches, windlass, sprain), wobble board, jaw opening.

## Stage 55a1: chain words decide which bone moves; short headings open the joint (2026-11-02)

- **Knee.** A sentence such as "closed-chain knee extension: the tibia rolls and slides forwards" started with the tibia moving, because the bone words were checked after the chain words and a later preset wins. Now the bone words come first and "open chain" / "closed chain" (and "weight-bearing", "squat", "kick", "foot free") come last, so they decide. Note for teaching: in closed-chain extension the femur rolls forwards and slides backwards on the fixed tibia; "the tibia rolls and slides forwards" describes open-chain extension.
- **Short headings.** "Open-chain hip abduction" (with no roll or slide word) matched nothing and fell through to the atlas search, which showed the shoulder. Patterns added: open or closed chain with hip, knee, shoulder or ankle opens that joint's playable view, with the chain choosing the moving bone.
- **Ankle.** Roll-and-slide descriptions of the ankle now open "Ankle roll and slide" (stage 54) with the tibia or talus moving as the sentence says; treatment wording (mobilisation, posterior or anterior glide, "glide the talus") still opens the ankle mobilisation.
- Tested on 8 sentences with `matchPattern` and `presetValues`.

## Stage 55a2: treatment and examination sentences open a real shoulder; end-feels only for the knee (2026-11-02)

**Why sentences opened the wrong thing.** A note sentence is matched to a concept by its trigger phrases and sentence patterns; when nothing matches, a tapped word goes to the atlas search. Three gaps showed in a shoulder case: (1) treatment sentences ("Management aims to restore the roll-and-slide balance…") matched no concept, so the atlas showed the spine ("thoracic spine"); (2) "firm end-feel" matched End-feels, which is shown on the knee, so a shoulder sentence opened the knee; (3) case descriptions (the shoulder blade, the painful arc, internal rotation at 90°) had no patterns.

**Fixes.**
- New concept **Shoulder management: restoring roll and slide** (`kine-mobilise`, mode `manage`), real shoulder with its capsule: steps Internal rotation at 90° (with a tight-capsule switch: the turn stops at half range with a firm end-feel), Problem: slide lost (the head rides up, the space under the acromion closes to 0), Strengthen the cuff (slide restored, 6 mm space), Sleeper stretch, Cross-body stretch, Posterior glide. Measured: the space under the acromion and the posterior and inferior capsule (fibres grouped by sector round the face of the glenoid). On these straight fibres the sleeper stretch lengthens the posterior capsule by 15 mm and the cross-body stretch by 5 mm; the posterior glide changes them little (wrapping over the head is not modelled; the screen says so).
- `Concept.notFor` (core/types.ts, conceptPack.ts): if it matches, the concept is skipped entirely, trigger phrases included. End-feels (knee) is not for sentences naming the shoulder, hip, elbow, wrist, hand, ankle or spine.
- Patterns: shoulder management (sleeper and cross-body stretches, posterior capsule, roll-and-slide with cuff/capsule/scapula, strengthening the cuff, internal rotation at 90°, GIRD); a named glide of the humerus opens the glide view; "Maitland" or "grade I–V" opens the Maitland grades with that grade; the shoulder blade's rotation or winging opens the force couple (weak serratus); a painful arc or shoulder pain on lifting opens impingement with the painful tendon on.
- Hip and knee have no mobilisation view: their treatment wording now opens the real joint (only Maitland, Mulligan, SNAG and McKenzie send them elsewhere).
- Ball joints: horizontal adduction added for the shoulder; combined positions `sleeper`, `crossbody`, `ir90`; `blendLast` keeps the earlier movements in full while the slider moves the last.
- Tested: the swimmer case (5 sentences), the management sentence, 8 earlier sentences; all 51 concepts load with live numbers.

## Kinesiology library, stage 55b: hip angles, Q-angle, ankle and foot, wobble board, jaw (2026-11-02)

**New concepts (8).** Hip angles: inclination and anteversion; Q-angle and patellar tracking; The subtalar joint; Arches of the foot and the navicular drop; Windlass mechanism; Lateral ankle sprain; Wobble board training; Jaw opening (TMJ). All Real model tier, with controls, live numbers, predict questions, sentence patterns and presets. 59 kinesiology concepts load with live numbers.

**New models** (`tools/medvr/za_stage55b.py`): `limb` (hip bone, femur cut at the neck base, patella, tibia, fibula), `foot` (lower leg and every foot bone, lateral ankle ligament ends), `jaw` (mandible, temporal bones, maxillae, incisors, TMJ discs).

**Builders.** `kineLimb.ts` (mode hip: the neck angles change at the neck base with the shaft upright, then the whole femur shifts so the head stays in the socket; measured abductor lever arm and leg length. Mode q: Q-angle from ASIS, patella centre and tibial tuberosity with genu valgum, femoral internal rotation, tibial external rotation; lateral pull from equal 1000 N quadriceps and tendon pulls). `kineFoot.ts` (leg → talus at the ankle axis → rest of the foot at the subtalar axis → forefoot at a midtarsal hinge → big toe; modes subtalar, arch, windlass, sprain, wobble; the arch height is the navicular above the heel-to-first-metatarsal line). `kineJaw.ts` (rotation, then glide onto the eminence; a displaced disc on one side blocks that glide: opening 35 mm and the chin deviates 7 mm to that side).

**Measured, and where it differs from the usual figures.** Femoral neck-shaft angle 115° and anteversion about 0° on this femur (usually about 125° and 10–15°). Q-angle on this skeleton about 1° (usually 10–17°): the patella and tuberosity lie almost under the line from the ASIS; with 12° of genu valgum it is 15°. Subtalar axis 45° from horizontal and 27° from the foot axis (Manter 42° and 16°). First metatarsal head radius 9.8 mm. The Z-Anatomy ankle ligaments are short (ATFL about 15 mm); in plantarflexion with inversion the ATFL lengthens most, the CFL slackens. Coxa vara (105°): lever arm +10 mm, leg 7 mm shorter; coxa valga (140°): lever arm −12 mm, leg 14 mm longer.

**Teaching values.** The articular eminence could not be measured on these bones: its slope (38°) and the condylar glide (16 mm) are teaching values (opening measured 48 mm). The share of subtalar eversion and midfoot give in flattening (navicular drop 10.9 mm at 100%), the windlass lever, the quadriceps pull and the patellar shift.

## Kinesiology library, stage 56: forces and stability (2026-11-02)

**New concepts (14).** Forces (Biomechanics · Forces): Newton's laws of motion; Ground reaction force in walking; Forces as vectors; Resolving a muscle force; Angle of pull; Joint reaction force at the elbow; Free-body diagram. Stability (Biomechanics · Stability and balance): What makes a body stable; Centre of pressure and the force plate; Static and dynamic balance; Falls in older adults; Walking aids and the base of support; Standing after stroke: weight bearing. Exercise (Kinesiology · Exercise): Fixation: holding the pelvis in a leg raise. All Real model tier, with controls, live numbers, predict questions, sentence patterns and presets. "Centre of gravity and base of support" is upgraded to the new stability builder (stance, direction of lean). 73 kinesiology concepts load with live numbers.

**Builders.** `kineForces.ts` (the real right elbow and forearm holding a load; one static solve serves the modes vectors, resolve, pull, jrf and fbd: the sum of moments about the measured flexion axis gives the muscle force, the sum of forces gives the joint reaction force; the free-body view prints both sums as checks). `kineStability.ts` (the whole atlas skeleton, posed through the `kineBody.ts` rig, now exported, standing on one or two force plates; segment masses and centres from Winter 2009; the base of support is the hull of the soles and any aid tips; modes newton, grf, cog, factors, cop, balance, falls, aids, stroke). `kineLimb.ts` mode fix (straight-leg raise lying on the back, with no, natural or artificial fixation). `forceArrow` in `kineJointParts.ts` (arrow length follows the force; label in the margin).

**Formulas (stated on screen).** Muscle force = torque of the weights ÷ muscle moment arm; joint reaction = −(muscle + weights); rotary part = F sin(angle of pull), along the forearm = F cos; GRF = m (g + a); limit of stability = tan⁻¹(distance from the line of gravity to the edge of the base ÷ height of the centre of gravity); push to tip = W × that distance ÷ height of the push; push to slide = μ W. Sources: Neumann 2017, LeVeau 2011, Hall 2019, Winter 2009 and 1995, Murray et al. 1995, Horak and Nashner 1986, Duncan et al. 1990, Prieto et al. 1996, Thelen et al. 1996, Rubenstein 2006, Bateni and Maki 2005, Eng and Chu 2002, Gardiner 1981.

**Tendon wrap (decided this stage).** A straight line from the biceps insertion to its origin (taken 30 cm up the humerus) nearly crosses the elbow axis in deep flexion, so the moment arm fell to 5 mm at 140° and the muscle force rose to about 1.1 × body weight. In the living arm the tendon wraps over the front of the joint and its moment arm stays near 25–35 mm (Murray et al. 1995). The line of pull is now kept at least 25 mm in front of the axis (tangent to a 25 mm circle). Biceps moment arm on this model: 26 mm at 0°, 49 mm at 45°, 46 mm at 90°, 25 mm from 120° to 140°.

**Compression or distraction.** The joint reaction readout now shows its part along the forearm as compression or as distraction (held by the capsule and ligaments) instead of clamping distraction to 0 N. At 90° on this skeleton the biceps angle of pull is 103°, so it pulls the radius slightly away from the humerus (36 N with a 2 kg load).

**Where the build differs from the usual figures.** The biceps angle of pull is 90° at about 75° of elbow flexion on this skeleton (textbooks: about 90–100°); the predict answer now says "about 75–100°" and the explanation gives both. The standing line of gravity falls 1.6 cm in front of the ankle axis (often quoted 4–6 cm), so the calf torque in quiet standing is small (10.8 N·m at 70 kg). Functional reach at full lean is 18.8 cm (healthy adults about 25–35 cm; under about 15 cm suggests a raised risk of falls, Duncan et al. 1990). The centre of gravity is 56% of height above the floor.

**Teaching values.** GRF curves in walking (after Winter and Perry and Burnfield), sway amplitudes (in the range of Prieto et al.), the ankle torque older adults can produce quickly, the pelvic tilt in the leg raise without fixation, the weight each aid usually takes.

**Sentences.** Elbow flexion steps aside for force wording (angle or line of pull, joint reaction, free-body, resolving, vectors); the centre of gravity view steps aside for walking-aid wording (frame, stick, cane, crutches, walker). Tested on 26 sentences.

## Kinesiology library, stage 57: levers, pulleys, the pendulum, torque (2026-11-02)

**New concepts (8), shelf Biomechanics · Levers and torque.** Levers: the three classes; Mechanical advantage; Torque in a biceps curl; Hip abductor torque in one-leg stance; Knee extension torque with a cuff weight; Pulleys in the body: the patella; Open and closed kinetic chain exercise; Pendulum and pendular exercise. All Real model tier, with controls, live numbers, predict questions, sentence patterns and presets. 81 kinesiology concepts load with live numbers.

**Builders.** `kineElbowRig.ts` (the stage 56 elbow geometry and static solve, moved out of `kineForces.ts` so the lever views share it; stage 56 numbers checked identical before and after; adds the triceps and a gravity direction for other upper-arm positions). `kineLevers.ts` (key `kine-levers`; modes classes, ma, curl; first class = triceps with the arm overhead, second class = the real foot rising on the toes about the metatarsal heads, third class = biceps). `kineHipTorque.ts` (key `kine-hip-torque`; the limb model from the front, the left half of the pelvis and left leg mirrored about the pubic symphysis; cane, load in either hand, lean, lever-arm change). `kineKneeTorque.ts` (key `kine-knee-torque`; modes pulley, extension, chain; sitting knee extension or a squat on the limb model). `kinePendulum.ts` (key `kine-pendulum`; the whole atlas skeleton in the pendular exercise or with the leg hanging from a step).

**Formulas (stated on screen).** Mechanical advantage = effort arm ÷ load arm. Torque = force × perpendicular distance from the axis. Heel raise (foot as the free body): calf force = W × load arm ÷ (effort arm − load arm), because the load at the ankle is body weight plus the calf pull. Hip in one-leg stance: W' = BW × (1 − 0.161); D = m × (0.678 + 2 × 0.161) ÷ 0.839 (m = head centre to midline, measured); abductor force = (W'D + load torque − cane torque) ÷ d; joint reaction = −(sum of the other forces). Knee: open chain torque = each weight × its horizontal distance from the knee axis; squat torque = (BW/2) × horizontal distance of the ground reaction from the knee, less the shank and foot. Pendulum: T = 2π √(I ÷ m g c) for the limb (two segments, Winter's masses and radii of gyration), T = 2π √(L ÷ g) for a simple pendulum.

**Tendon wrap for the triceps.** The straight line from the olecranon tip up the humerus passed 8 mm from the axis at 90°. The triceps line is now kept at least 18 mm behind the axis (it wraps over the olecranon; Murray et al. 1995 give about 2 cm), as was done for the biceps at stage 56.

**Measured on these bones, and checked against Neumann and Winter.** Hip: head centre to midline 8.1 cm, D = 9.6 cm, abductor moment arm d = 4.6 cm (gluteus medius origin = centre of the lateral 40% of the ilium 6–12 cm above the head), so abductor force 1.76 × body weight and joint reaction 2.59 × body weight at 70 kg (Neumann's teaching figures: about 2 and 2.5–3 × body weight; Orthobullets-style worked examples give 2.5 and about 4 with assumed arms of 5 and 12.5 cm). With 15% of body weight on a cane in the left hand (38 cm from the hip) the abductor force falls to 0.51 × and the joint reaction to 1.20 × body weight. The joint reaction points only 4° from the vertical here (usually drawn 10–20°): the abductor line on this pelvis is nearly vertical. Patella: extensor moment arm 6.9 cm with the patella and 5.7 cm without at 30°, so 19% more quadriceps force (Kaufer 1971: about 15–30%). Heel raise: load arm 11.1 cm, effort arm 16.8 cm (mechanical advantage 1.52), calf force 1.9 × body weight as the heel leaves the floor. Biceps effort arm 4.6 cm, load arm 31.4 cm at 90° (MA 0.15); triceps 1.8 cm (MA 0.06). Pendulum: arm 1.29 s, leg 1.49 s (1.40 s with the knee bent 70°).

**Teaching values.** The patella's glide (65% of the knee angle), the squat posture (shank tilt 45% of the knee angle, pelvis 50%), the centre of pressure over the middle of the foot, the hands 25 cm from the midline, the cane distance (a slider).

**Sentences.** The knee joint view steps aside for chain sentences about torque, weights or exercise that do not mention roll or slide; the chain view steps aside for roll and slide wording. Walking aids step aside for cane wording about the abductors, joint force or torque. Tested on 29 sentences.

## Stage 57a: the pelvis as a seesaw in the hip torque view (2026-11-02)

Agreed with the lecturer from a 2D preview, then built on the real bones. In "Hip abductor torque in one-leg stance" the pelvis is drawn as a seesaw: a see-through purple bar across the real pelvis at the level of the hip centres, balanced on a blue fulcrum at the right femoral head. Every force acts on the bar at its real distance from the fulcrum: the weight above the hip (D), the abductors along their measured line (the arrow ends where that line crosses the bar; d is its perpendicular distance), the cane, a load in either hand; the joint reaction pushes up through the fulcrum. D and d are drawn as brackets along the bar. Two curved arrows round the fulcrum show the turning effect that drops the lifted side (purple) and the one that holds the pelvis level (red); the numbers panel shows the two as bars (new optional `Readout.bar`, drawn by `MedVRPlay.jsx`). New switch "Weak right hip abductors": they can give at most half body weight (teaching value); when that is not enough the pelvis, the left half of the pelvis and the lifted leg tip down on the left about the right femoral head (up to 12°, growing with the missing torque): the Trendelenburg sign. New predict question on it; "Trendelenburg", "weak" and "paralysed" in a sentence switch it on. Camera moved closer to the pelvis. All labels stay in the margins.

## Kinesiology library, stage 58: lifting, disc pressure, school bags, the workstation (2026-11-03)

**New concepts (4), shelf Biomechanics · Lifting and ergonomics.** Lifting: stoop or squat; Disc pressure in daily positions; School bag load; Workstation ergonomics. All Real model tier, with controls, live numbers, predict questions, sentence patterns and presets. 85 kinesiology concepts load with live numbers. (Stage 58 in the plan also lists apparatus and tissues; they follow as 58b.)

**Builders.** `kineLifting.ts` (key `kine-lifting`; the whole atlas skeleton through the `kineBody.ts` rig; modes lift, bag, desk). `kineLumbar.ts` gained mode `load` (`DISC_LOAD` table, exported).

**Formulas (stated on screen).** Torque about L5/S1 = Σ weight × horizontal distance of the head, trunk above L5 (thorax and abdomen, 35.5% of body mass), arms and box (Winter); back extensor force = torque ÷ 5 cm (McGill); disc compression = extensor force + weight above × cos(trunk lean); shear = weight above × sin(lean); NIOSH 3400 N action limit and 6400 N maximum (Waters et al. 1993). School bag: the forward (and, for one strap, side) lean that returns the centre of gravity to where it is without the bag, found by bisection on the posed skeleton. Workstation: knee centre 5 cm above the seat; feet flat if the measured knee height reaches the floor; elbow angle from the keyboard height and the hanging upper arm; gaze angle to the middle of the screen 60 cm away; the eyes take the first 15°, the neck the rest.

**Measured values (70 kg, 15 kg box).** Stoop at the floor: box 46–47 cm in front of L5/S1, 184 N·m, extensors 3685 N, compression about 3780 N. Squat (box in front of the knees): 51 cm, 159 N·m, about 3570 N, so close to the stoop, as reviews find (van Dieën et al. 1999). Holding the box 30 cm further at 30% of the lift: about 4350 N. Upright: about 600 N. Bag of 15% body weight: forward lean 7°; on one shoulder, a 14° side lean away from it. This skeleton's knee is 44 cm above the floor, so the seat default is 40 cm and the desk 68 cm.

**Measured pressures (Wilke et al. 1999, L4-L5 of one 70 kg volunteer).** Lying 0.10, side lying 0.12, standing 0.50, standing bent backwards 0.60, standing bent forwards 1.10, sitting relaxed 0.46, actively straightened 0.55, fully bent 0.83, slouched in an armchair 0.30, lifting 20 kg rounded 2.30, with bent knees 1.70, close to the body 1.10 MPa. Nachemson found sitting about 40% above standing; Wilke found relaxed sitting slightly below it: the screen says both.

**Teaching values.** Lifting postures, the bag 12 cm behind the thoracic spine, the lumbar angles for each disc-pressure position, the neck-load table after Hansraj (2014): 5, 12, 18, 22 and 27 kg at 0, 15, 30, 45 and 60° of neck flexion. An adult skeleton is shown for the school bag (the screen says so).

**Sentences.** Lifting wording that names disc pressure or MPa opens the disc pressure view. Tested on 13 sentences.

## Staff meetings: stay in the meeting, and hear it (2026-11-04)

**Problem.** People were thrown out and shown "rejoining" and some could not hear, on networks that stayed in Google Meet to the end.

**Causes and fixes (MeetingRoom.jsx).** (1) Low-data mode, and its automatic switch after 20 s of a "weak" reading, left the meeting and joined again: it now only resends your own microphone at the new quality while you stay connected. (2) livekit-client makes a full fresh join when the local connection reads "lost" for 10 s while the microphone is on: switched off for meetings (`keepInRoom`, an engine instance patch, re-applied on every connect); a connection that really fails is still repaired by the normal reconnect. (3) livekit-client disconnects on the page "freeze" event (phone screen off, another app): `disconnectOnPageLeave` is off and a cut-off connection rejoins at once as the same person; only closing the tab (beforeunload) leaves. (4) LiveKit's own reconnect now keeps trying about 2.5 minutes; first connection gets 3 tries with 30 s timeouts. (5) Sound: a large "Tap here to hear the meeting" button whenever the phone blocks sound, any tap restarts sound, and waking the page restarts it. (6) Four failed first connections in a row (or a refusal) show "We could not connect you" with Try again, instead of looping; it mentions the service limit (LiveKit Build plan: 100 people at once, 5,000 minutes a month).

**Same person after a drop (meetings.js).** Guests get a signed rejoin pass (HMAC of meeting and identity with the LiveKit secret) and come back with the same identity: no second copy of their name, no waiting room again. Kept 12 hours in the browser for that meeting, so a reopened page says "Welcome back". A person the host removes is recorded as denied; their pass, admitted request and staff join stop working for that meeting.

**Rate limits (meetings.js).** Meeting info 3000 per 10 min per address per meeting (was 120 per address for everything), guest join 600 per meeting, waiting-room checks per request: a campus Wi-Fi or a mobile network shares one address. The "waiting for the host" page asks every 12-16 s (was 5 s).

**People list.** Shows 40 (spotlight, hands, hosts, open microphones first), "Show everyone" and a name search, so big meetings do not slow cheap phones.

**Tested** on a local LiveKit 1.9 server with two guests in Chrome: low-data on and off kept the person in (no new join); a page "freeze" brought them straight back as the same identity (the other person still saw 2, not 3); closing and reopening the page said "Welcome back" and rejoined as the same identity.

## Kinesiology library, stage 58b: apparatus and tissues (2026-11-05)

**New concepts (10), 95 in all, every one loads with live numbers.** Shelf Biomechanics · Apparatus and resistance: Weights and elastic bands: where the exercise is hardest (`resistance-curve`, real elbow); Springs in series and in parallel. Biomechanics · Tissue mechanics: Stretching a tendon or ligament: the stress-strain curve; Creep and stress relaxation; Tendon recoil: the Achilles tendon as a spring. Biomechanics · Forces: Friction: slipping and sliding boards. Biomechanics · Motion and energy: Work, energy and power in lifting; Momentum and impulse: landing softly; Medicine ball: catching and throwing; Moment of inertia: why a bent limb swings faster (real leg, the stage 57 pendulum builder). Each has controls, predict questions, sentence patterns and presets; wording kept plain.

**Builders.** `kineApparatus.ts` (key `kine-apparatus`; Simplified model drawings; modes springs, stress, creep, friction, work, momentum, ball, recoil; every formula stated on screen). `kineLevers.ts` mode `resist`: a dumbbell or an elastic band fixed 40 cm below the hand (just taut with the elbow straight); band pull = pull at double length × stretch (linear, Simoneau et al. 2001); both torque curves are drawn on one graph.

**Teaching values (said so on screen).** Tendon: toe to 2%, linear to 5%, peak 8%, failure 10%, 1200 MPa, area 65 mm² (Achilles); ligament: 3, 7, 11, 14%, 300 MPa, 44 mm² (ACL); creep and relaxation time constant 5 min; friction coefficients for four surface pairs; tendon return about 90%. Measured on this elbow: dumbbell torque peaks at 80° flexion; the band's at about 100°.

**Fixed (stage 57 views).** In `kineLevers.ts` the force arrows were turned into the view with `transformDirection`, which normalises the vector: every arrow was drawn about 1 m long and its label fell off screen (lever classes, mechanical advantage, biceps curl). Now rotated with the matrix's rotation part, keeping the length.

**Sentences.** The ankle sprain view now steps aside for stress-strain wording (elastic limit, plastic region, toe region); momentum steps aside for catching and throwing (medicine ball). 27 sentences tested.

**Tested** in a test page built with esbuild and three.js r186 (the usual vite build could not run in this session): all 95 concepts load with numbers and no page errors; screenshots checked for every new view. Not run: the TypeScript type check and oxlint (not installable here); the installer's `npm run build` on her machine is the full check.

## Kinesiology library, stage 59: muscle mechanics, teamwork and control (2026-11-05)

**New concepts (12), 107 in all, every one loads with live numbers.** Shelf Biomechanics · Muscle mechanics: Types of muscle contraction (`contraction-types`: isometric, concentric, eccentric, isokinetic, real elbow); Static and dynamic muscle work (holding time after Rohmert 1960); Length-tension relation; Force-velocity relation (Hill 1938, lengthening to 1.5 F0); Active and passive insufficiency (hamstrings and rectus femoris on the real limb); Fibre arrangement and pennation angle (drawing). Shelf Kinesiology · Muscle teamwork and control: Group action (prime movers, synergists, antagonists, fixators, co-contraction; real elbow); Motor units: recruitment and rate coding (drawing; Fuglevand et al. 1993 pool); Reflex and voluntary control: the knee jerk (real limb, sitting); Muscle activity in the squat and sit-to-stand (whole skeleton); Eccentric heel drops (real foot on a step; Alfredson 1998); Nordic hamstring curl (whole skeleton kneeling).

**Clinical implication beside the 3D view (owner's rule, 5 Nov).** `Concept.clinical` (one or two plain sentences) is shown under the caption as "In the clinic". Every concept in the pack has one (`packs/kinesiologyClinical.ts`, the 95 earlier concepts filled in too), and `validatePack` reports any playable concept without it.

**Builders.** `muscleModel.ts` (active and passive force-length against fibre length as a share of its best, Hill force-velocity, Rohmert holding time, a motor-unit pool). `kineMuscle.ts` (`kine-muscle`: modes types, lt, fv, group on the elbow rig; pennation and motor drawings). The biceps' length change at every angle comes from its measured moment arm (dL = −r dθ). `kineMuscleLimb.ts` (`kine-muscle-limb`: insuff and reflex on the limb model; heeldrop on the foot model). The ischial tuberosity (lowest point of the hip bone behind the hip centre) and the anterior inferior iliac spine (the most forward point 2.5–5.5 cm above the hip centre) are found on the bone. `kineActivity.ts` (`kine-activity`: emg and nordic on the atlas skeleton). The net joint moments come from Winter's segment masses on the posed skeleton.

**Teaching values (said so on screen).** Elbow flexor strength 60 N·m; biceps best fibre length 13 cm at 70° of flexion, maximum 600 N, fastest fibre speed 6 lengths/s; hamstrings 12 cm (best length in standing), rectus femoris 7.6 cm (best with the knee bent 45°); the shares of flexion torque (brachialis 45%, biceps 40%, brachioradialis 15%); strengths per kg (knee and hip extensors 3, plantarflexors 2, dorsiflexors 0.6, back 3.5 N·m/kg); hamstring moment arm 4 cm; reflex and reaction times. **Measured:** biceps moment arm 2.6 cm (straight) to 4.6 cm (90°); peak biceps torque at about 64°; straight-leg raise reaches the passive limit near 70°; heel drop 15° below the step lengthens the calf and Achilles tendon 1.3 cm, calf force 2.5 × body weight; Nordic break point about 48° of lean at 140 N·m per leg (70 kg).

**Sentences.** Fixation steps aside for sentences about muscle roles (`notFor` prime movers, synergists, group action) and for insufficiency wording; the lifting view steps aside for squat-muscle-activity wording; tendon recoil steps aside for heel drops and tendinopathy, and gained a pattern for "the Achilles tendon stores energy like a spring" (it went to work and energy before). 36 sentences tested.

**Tested** in the esbuild test page (three.js r186): all 107 concepts load with numbers, every predict question too, no page errors; `validatePack` clean; type check against three's type definitions clean (apart from a known MeshoptDecoder typing mismatch in the newer types); screenshots checked for every new view. Not run here: `npm run build` (the installer runs it on her machine).
## Kinesiology library, stage 58c: pause holds, a key for each view, and the forces and levers views fully labelled (2026-11-05)

**Why.** The owner found that what the notes talk about could not be found on the model (in Resolving a muscle force: the brachioradialis, its origin and insertion, the elbow axis, the moment arm, the angle of pull), that the colour key beside every biomechanics view still described the first neck view ("Support holding the head"), and that Pause sent the model back to its start. Agreed: every concept must meet one checklist, done in three stages (58c forces and levers; 58d joints, spine and posture; 58e the rest, with a report on all of them).

**The checklist (every concept).** (1) Every bone, muscle, ligament, origin, insertion, axis, angle and distance named in the notes or numbers is marked on the model. (2) The colour key matches the arrows on screen. (3) Arrows are long enough to see, not stacked, labelled in the side margins. (4) No label is cut off or off screen. (5) Pause holds; Reset goes back to the start; the arrows and numbers stay right when paused. (6) The prediction can be answered by looking at the model. (7) Plain words.

**Pause and Reset (viewer.ts, atlas.ts, sync.ts, MedVRLab.jsx).** The view state has `playT`, the seconds into the movement. Pause keeps it, Play ("Carry on") goes on from it, the new Reset button sets it to 0. A new concept starts at 0. Changing a control (slider, choice, a question's set-up) also goes back to 0, because in most views the movement sets the same joint angle as the slider and would hide it. Students' screens follow the lecturer's `playT`. The atlas muscle actions hold their pose too; another muscle starts at its start. Fixed arrows written into a concept (the stroke shoulder views) are drawn for the resting pose, so they are hidden while it is paused part-way; arrows drawn by the models follow the pose. The automatic play-once still ends at the start.

**The colour key (viewer.legend(), ViewKey in MedVRLab.jsx).** Built every 0.4 s from the arrows and drawn measures on screen, without their numbers ("Brachioradialis: 300 N" is listed as "Brachioradialis"). A label can give its own key words (`keyText`). Names of structures and notes are not in the key; they are on the model. The joint views keep their own key; the atlas keeps its legend.

**Label kinds (overlays.ts).** `kind`: 'arrow' (default), 'measure' (a line, arc or axis drawn on the model; dashed swatch in the key), 'tag' (a note at a point; not in the key), 'name' (a bone, muscle or landmark: white label with dark text; not in the key). Names stay shown while a prediction is open; measures are hidden with the answer.

**New drawing helpers.** `kineMarks.ts`: nameTag, pointMark (dot and name), measureLine (dashed with end dots and its length), angleArc (arc between two directions with its size), muscleBand (see-through band with its name), axisMark (a rod through the joint). `kineElbowMarks.ts`: for the elbow rig, the humerus, ulna and radius names, the muscle band with its insertion (and the brachioradialis origin on the ridge; the biceps and triceps origins are said to be off the model), the elbow axis, the angle of pull arc and the moment arms of the muscle and the load, all from the points measured on the bones.

**Views done in this stage (17).** Forces: force vectors, resolving a muscle force (the two components now drawn to the same scale as the muscle force with dashed sides, so they make a true rectangle; the long axis of the forearm named; the dumbbell hidden, since this view uses a set muscle force), angle of pull, joint reaction force, free-body diagram (the capsule and ligaments named when the joint is pulled apart), Newton's laws (centre of mass named), ground reaction force (the right knee and ankle, the centre of pressure, the line of the force, the quadriceps when the force passes behind the knee). Levers and torque: lever classes (the triceps and olecranon; for rising on the toes the tibia, calcaneus, first metatarsal, toes, the calf through the Achilles tendon and its insertion), mechanical advantage, biceps curl, resistance curve (the dumbbell and the band named; effort and load arms called moment arms too), hip abductors in one-leg stance (the ilium, femur and lifted leg, the head of the femur, the abductors with their origin on the outer ilium and insertion on the greater trochanter, the midline, the line of pull, the load in the hand), knee extension torque, the patella as a pulley and open and closed chain (the femur, tibia, patella, hip bone, femoral condyles, the quadriceps, the tibial tuberosity, the patellar tendon as the quadriceps' line of pull, the ground reaction force and its line), pendulum and moment of inertia (the axis, centre of mass, the two segments and the load).

**Framing.** The elbow forces and lever views (FORCE_CAM) are framed a little wider and higher, so the hand and dumbbell stay on screen when the movement is paused at full elbow bend.

**Margins (labelLayout.ts).** When one margin cannot hold its labels without squeezing them (more than 70% of its height), the labels nearest the middle move to the other margin if it has room.

**Automatic check (test only, not shipped).** For every concept: the names (about 110 anatomical and mechanical words) found in its captions, numbers and questions that no label on the model contains; labels whose point is off screen; page errors; the key. Run at rest and paused part-way. Words that only apply to another setting of the same view (e.g. the triceps in lever classes when the third class is showing) are checked in that setting.

**Tested** (esbuild test page, three.js r186): all 95 concepts load with numbers, at rest and paused part-way, no page errors, no label off screen; Pause holds (biceps curl paused at 89° stays at 89°), Play carries on, Reset returns to 90°, a slider moved while paused shows the slider's angle; screenshots checked for every view in this stage. Not run here: the TypeScript check and oxlint.

## Kinesiology library, stage 58d: the joints, spine and posture views fully labelled (2026-11-05)

Second of the three stages that bring every concept to the 58c checklist. Names are 'name' labels (white, not in the key); lines, axes and planes are 'measure' labels (in the key). Names stay shown while a prediction is open.

**Real joints (kineJoint.ts, kineKnee.ts; also used by kineJointSet.ts, kineMobilise.ts and kineCompare.ts).** Shoulder and hip: the humerus or femur, the convex head ("it moves"), the concave socket (glenoid fossa of the scapula, acetabulum), the scapula or hip bone, the acromion, and the joint capsule named at the socket rim when the ligament fibres are not drawn; the capsule is labelled with the ligaments when they are. The axis of the chosen movement is named at rest too. Knee: femur, tibia, fibula, the medial and lateral femoral condyles, the patella when shown, the joint line ("the menisci sit here; not drawn"); ligament labels give the full name ("ACL (anterior cruciate ligament)") and include the posterior capsule and the iliotibial band, but only when those fibres are drawn; the flexion axis is shown in the pivot shift (the iliotibial band passes it).

**Shoulder complex, ankle, lumbar spine, spine (kineShoulderComplex.ts, kineAnkle.ts, kineLumbar.ts, kineSpine.ts).** Clavicle, scapula, acromion, the inferior angle (where serratus anterior pulls), humerus; the axis of upward rotation also in the rhythm view. Tibia, fibula, both malleoli, the plafond (concave) and the trochlea of the talus (convex), the calcaneus. L1 to L5, the sacrum or pelvis, the L4–L5 disc and its nucleus pulposus, the L4–L5 facet joint (where the SNAG glide runs), the spinous process of L4, the hip joint about which the pelvis tilts, the hamstrings.

**Posture (kineBody.ts, posture mode).** The plumb line is named; the landmark distances are measures in the key. The cervical, thoracic and lumbar curves and the pelvis are named; the muscles the notes give for each posture are named on the body and change with the posture shown (lordosis: hip flexors and back extensors tight, abdominals and gluteals weak; flat back: hamstrings tight; sway back: hamstrings tight, knees pushed back). From behind: the thoracic and lumbar vertebrae and the ribs (rib hump).

**Other views.** Roll, slide and spin (kineArthro.ts): the moving and fixed surfaces, the contact point, and for spin the axis drawn as a rod. Elbow and forearm (kineElbow.ts): humerus, ulna, radius, radial head, head of the ulna, radial styloid, capitulum, trochlea, and the axis of pronation and supination. Hand (kineHand.ts): radius, ulna, carpal bones, palm, thumb and index finger; the tendon arrows in tenodesis moved down so they stay in view. Limb (kineLimb.ts): femur, its head and neck, the greater trochanter, the acetabulum, the ASIS, tibia, patella, tibial tuberosity; in the fixation view the abdominals and the leg's centre of mass (and fewer hip names, so they do not crowd). Jaw (kineJaw.ts): mandible, condyle, disc, fossa, eminence, temporal bone. Planes and axes (kineCompare.ts): the plane and its axis named.

**Fixes found on the way.** A label made by `tag()` started visible with no words, so a few views showed a blank pill; tags now start hidden and hide when they have no words (kineJointParts.ts). Live arrows (`liveArrow()`) that a view never sets (e.g. the rotator cuff arrow outside its step) also start hidden. Elbow flexion has its own camera (ELBOW_FLEX_CAM, still from the front but wider), so the forearm stays in view when the movement is paused near full bend. Forearm rotation has its own camera (FOREARM_CAM, from above and to the side), because the forearm bent to 90° pointed straight at the elbow camera. The hand camera is framed a little higher so the forearm tendons stay in view.

**Not drawn in the models, said on screen instead:** the menisci (the joint line is named), the joint capsule of the shoulder and hip when the fibres are off. Muscles named in notes without a model of their own (e.g. the hamstrings in the drawer test, the rotator cuff in shoulder management) are left to the notes and to stage 58e's report.

**Tested** (esbuild test page, three.js r186): all 95 concepts load with numbers at rest and paused part-way, no page errors, no blank labels; screenshots checked for the views of this stage. Labels of parts outside a view's frame (e.g. the tibia in the hip angles view, which shows the hip) are hidden by the viewer as before.

## Kinesiology library, stage 58e: abnormal gaits beside a normal walker; the rest of the views labelled; a report on every view (2026-11-05)

Last of the three stages that bring every concept to the 58c checklist, including the twelve stage 59 concepts.

**Gait (kineBody.ts, gait mode; kinesiologyPack.ts, gait()).** The owner found the abnormal gaits looked the same as normal. Why: the problem was off until "Show the gait problem" was switched on; the camera only looked from the side, where the frontal-plane problems (pelvic drop, trunk lean, circumduction, hip hiking) hardly show; nothing pointed at what was wrong; nothing showed normal for comparison. Now:
- "Show the gait problem" starts on (the prediction questions still set it off, then reveal it).
- A see-through normal walker walks beside, in step ("Normal walker beside it", on by default). It is a second rig built from the same bone geometry (shared, not copied), with a see-through material.
- "Seen from": the side, the front or behind. Defaults: side for normal and foot drop, behind for Trendelenburg, the front for the lurch, antalgic and hemiplegic gaits. The model turns, so the camera stays the class's.
- Red labels on the body give what differs, with the normal walker's value at the same moment: the pelvis dropping (Trendelenburg, lurch), the trunk lean and why it helps (lurch, antalgic), the ankle pointing down and the hip lifting high (foot drop), the stiff knee, circumduction, hip hiking and the arm held bent (hemiplegic), the short stance on the painful leg (antalgic). The numbers also list the normal values.
- Names: the pelvis, the weak right gluteus medius, the paralysed dorsiflexors and the common fibular nerve, the painful hip.

**Other views.** Balance (kineStability.ts): the line of gravity named in every view; the moment arm of the weight about the ankles drawn in the lean and falls views; the centre of gravity in the walking aids and stroke views; the hip abductors in the walking aids view. Foot (kineFoot.ts): tibia, fibula, talus, calcaneus, navicular, first metatarsal, the tibialis posterior tendon, the spring ligament, the plantar fascia, the lateral ankle ligaments, the wobble board; the ATFL label gives its full name. Lifting (kineLifting.ts): the L5/S1 disc, the back extensors, the forearm, the centre of gravity with the bag; the box's distance is called the moment arm of the load. Apparatus (kineApparatus.ts): the two springs with their stiffness, the load, the tendon or ligament specimen. Stage 59 elbow views (kineMuscle.ts): the bones, the biceps insertion, the elbow axis and the moment arms of the muscle and the load (kineElbowMarks.ts), the dumbbell. Two-joint muscles and the knee jerk (kineMuscleLimb.ts): femur, tibia, patella, tibial tuberosity, patellar tendon, femoral condyles, ischial tuberosity, anterior inferior iliac spine. Heel drops: tibia, calcaneus, the metatarsal heads (the axis), the calf.

**When the 3D lab cannot start (MedVRLab.jsx).** The lab said "WebGL is switched off or not supported" for any error while the viewer started, which hid the real reason (the owner saw it on 5 November). It now tests WebGL separately: if the browser cannot draw 3D it says so and what to do (close every browser window and reopen; hardware acceleration; another browser); otherwise it says "The 3D lab hit an error while starting" with the error's words, and writes the error to the browser console. A lesson that fails to load gives its error too. A "Try again" button starts the viewer afresh without reloading the page.

**Graphics memory.** The owner's Chrome had switched off all graphics acceleration: its GPU report showed the graphics process running out of memory (a Direct3D texture could not be allocated) and crashing four times, after which Chrome turns 3D off until it is fully restarted. Nothing found in the lab leaks graphics memory every frame, but two things were tightened: the viewer now gives its 3D context back at once when the lab closes or restarts (renderer.forceContextLoss()), and the dashed lines and arcs of stage 58c (kineMarks.ts) write into one buffer of fixed size instead of calling setFromPoints on a live geometry, which in three.js r186 only fills the points the buffer already had (so the dashes and arcs were drawn short, with a warning each frame).

**Report.** Every concept was checked at rest and paused part-way against the checklist; the results are in the report page given to the owner. Words the checker flags that are general (load, effort, hand, spring) or only examples in the notes (e.g. "deltoid" as an example of a pennate muscle) are listed there as accepted.

## Kinesiology library, stage 60: assessment and posture (2026-11-05)

**New concepts (10), 117 in all.** Shelf Kinesiology · Assessment: Manual muscle testing 0 to 5 (`manual-muscle-test`, real elbow: each grade is given a strength and the forearm moves as far as that strength allows against the forearm and hand weight and the examiner's push; grades 0–2 can be shown gravity eliminated, drawn as seen from above on a smooth board); Goniometry of the elbow and of the knee (`goniometry`, `goniometry-knee`: axis on the lateral epicondyle, arms to landmarks found on the bones, reading calculated, error when the axis is moved); Passive, active-assisted, active and resisted movement with Cyriax's selective tension (`passive-to-resisted`); Starting positions (`starting-positions`: the five fundamental positions and three derived ones on the whole skeleton). Shelf Kinesiology · Posture: Kyphotic posture (postural, structural, older adult; kyphosis angle and occiput-to-wall distance); Posture photogrammetry (craniovertebral and alignment angles from markers); Scoliosis: Cobb angle and the forward bend test (end vertebrae found from the posed vertebrae, scoliometer angle estimated from the apical vertebra and its ribs); Posture in pregnancy (uterus mass by week, forward shift of the centre of gravity, backward lean and lordosis that bring it back). Shelf Biomechanics · Motion analysis: 3D motion analysis markers (knee angle from the markers beside the true angle through the gait cycle; marker misplacement and skin movement).

**Builders.** `kineAssess.ts` (`kine-assess`: modes mmt, prr, gonio; elbow rig with `elbowMarks`, or the limb model for the knee). `kinePosture.ts` (`kine-posture`: modes positions, kyphosis, photo, cobb, pregnancy, markers; the kineBody rig, landmarks pinned to their bones in the rest pose, centre of gravity from Winter's segment masses).

**Stage 60a (approved 5 Nov): every elbow view now uses true angles.** Z-Anatomy's elbow bones come about 20° bent (humeral shaft to the elbow-to-wrist line, in the plane of movement), and the elbow rig used to count flexion from that pose, so earlier views read about 20° low and let the elbow reach about 160°. `elbowRest0(info)` in `kineElbowRig.ts` measures the starting bend; `solve(flexDeg)` and `kineElbow.ts` now take the true angle (0° = straight). Figures that moved: the biceps angle of pull is 90° at about 95° of flexion (textbooks 90–100°; before, "about 75°"); the dumbbell's torque peaks at 100° and an elastic band's at 110° (the upper arm leans about 9° forward on this model); the biceps' best fibre length is now set at 90° (the same physical point as before), and its active torque peaks near 84°; a goniometer on the landmarks reads within 3° of the true angle. The carrying angle still measures about 4°.

**Measured on these bones.** Elbow goniometer with the axis on the epicondyle: within 3° of the true angle; the knee: within 5°. Grade 3 elbow flexors need the forearm and hand weight's torque at 90° (2.4 N·m for 70 kg), about 4% of a typical 60 N·m. This skeleton's thoracic curve, from the line of the vertebral bodies at T1 and T12: 30° (adults about 20–45°); its occiput sits 2 cm from a wall as built (the distance shown is what the kyphosis adds). Centre of gravity 94 cm above the floor standing, 10 cm above the plinth lying.

**Not modelled (said on screen).** Rounded (protracted) shoulders: the shoulder blades on this skeleton are fixed to the chest, so the photogrammetry shoulder angle is not measured. The pelvis marker (anterior superior iliac spine) is estimated.

**Sentences.** End-feel wording stays with End-feels (passive-to-resisted steps aside); force-velocity steps aside for muscle grading (Oxford, MRC); motion analysis steps aside when a named gait problem is in the sentence; the lordosis, forward-head and scoliosis posture views step aside for kyphosis, craniovertebral/photograph and Cobb/Adams/scoliometer wording; lumbopelvic rhythm steps aside for the forward bend test. 69 sentences tested.

**Tested** in the esbuild test page (three.js r186): every concept loads with numbers and no page errors; `check.cjs` at rest and paused part-way on the ten new concepts: no unlabelled names, no labels off screen; screenshots of each new view checked; type check clean (apart from the known MeshoptDecoder typing mismatch).

## Kinesiology library, stage 61: normal and abnormal gait (2026-11-05)

**New concepts (10), 127 in all, every one loads with numbers.** Normal gait (`kineGait.ts`, key `kine-gait`, whole skeleton): Step length, stride length, cadence and speed (`gait-step-stride`: the walker walks in place on a floor that moves with the standing foot, so the footprints and lengths are measured from its own legs; typical step 69 cm, stride 138 cm, 1.26 m/s at 110 steps a minute); Gait in three planes (sagittal from the side, frontal from the front, transverse from above, with curves); Ground reaction force and joint moments (`gait-moments`, shelf Biomechanics · Gait: typical double-hump force from a centre of pressure running heel to toes; moments by the force-vector method, said to be rough); Muscle sequencing (`gait-muscles`, after Perry and Burnfield); Sit-to-stand phases (`sit-to-stand-phases`, the stage 59 activity view on the sit-to-stand task). Abnormal gaits beside the see-through normal walker (`kineBody.ts` gait variants, each with red "differs from normal" labels and the structures named): Parkinsonian (hip swing 19° against 43°), ataxic (heels 25 cm apart against 15), scissor, crouch and waddling. The stroke (hemiplegic) gait beside normal already existed. `GAIT_VIEW` in `kineBody.ts` gives each gait the view its problem shows best in.

**Sentences.** Squat and sit-to-stand activity steps aside for sit-to-stand phase wording. 87 sentences tested.

**Tested** in the esbuild test page: all 127 concepts load with no page errors; `check.cjs` at rest and paused part-way on the ten new concepts finds nothing unlabelled except the word "load" from the phase name "Loading response" (a general word, accepted); no change in the older concepts' results; screenshots of every new view checked; type check clean.

## Kinesiology library, stage 62: crutches, running, jumping, throwing and neurological movement problems (2026-11-06)

**New concepts (13), 140 in all, every one loads with numbers.**
- Kinesiology · Gait, on the whole skeleton with two elbow crutches (`kineCrutch.ts`, key `kine-crutch`; the right leg is the affected leg): Crutch gaits (`crutch-gaits`: four-point, two-point, three-point non-weight-bearing and partial weight-bearing, swing-to, swing-through; the base of support outlined on the floor and the weight on each crutch and foot found by statics); Weight-bearing status (`partial-weight-bearing`: the affected foot on a bathroom scale, non-, touch-toe, partial, as tolerated and full); Stairs with crutches (`crutch-stairs`: up with the good, down with the bad).
- Biomechanics · Sport movements (`kineSport.ts`, key `kine-sport`): Running compared with walking (`running-gait`: walking, jogging, sprinting on a treadmill; flight phase, stance share, force from the ground with and without a heel-strike impact peak); Jumping and landing (`jump-landing`: countermovement jump, take-off speed and flight time from the height, soft and stiff landings, dynamic knee valgus); Overarm throwing and the kinetic chain (`throwing`: the phases, pelvis-trunk-elbow-shoulder sequence after Fleisig, the ball speed measured from the hand on the model, arm-only comparison).
- Kinesiology · Neurological movement problems: Spasticity, Rigidity (lead-pipe and cogwheel) and Hypotonia on the real elbow (`kineTone.ts`, key `kine-tone`: the examiner moves the elbow passively at a chosen speed; Modified Ashworth grades; Modified Tardieu R1 and R2); Synergy patterns after a stroke, Limb ataxia (finger-nose-finger), Chorea and Tremor (rest, postural, intention) on the whole skeleton (`kineNeuro.ts`, key `kine-neuro`).

**Shared tools (`kineRigTools.ts`).** `legIK` puts an ankle at a point with the foot at a chosen pitch (hip flexion, abduction and knee from the bone lengths; exact to the millimetre on the posed bones). `reach` puts a wrist, or a fingertip beyond it, at a point (elbow from the distance, then abduction and flexion solved exactly; it may also choose the humeral rotation). `cog` is the whole-body centre of gravity from Winter's segment masses. `shareWeight` shares the body weight between the points on the floor so that the forces and their turning effects balance (with more than three points, the least weighted sum of squares, legs preferred to crutches).

**Rig additions (`kineBody.ts`).** Arms take optional humeral rotation (`rot`), horizontal adduction (`hadd`) and wrist flexion (`wrist`); views that do not set them look as before.

**Measured on the model (said on screen).** A jump of 35 cm: take-off 2.6 m/s; soft landing stopping distance 30 cm (average force 2.2 × body weight), stiff 7 cm (6.0 ×). Throw: ball speed about 22 m/s at release (a recreational thrower; elite pitchers about 35–40 m/s); the arm-only throw is set about 30% slower in the elbow and shoulder (a teaching value). Running rise and fall measured per step.

**Teaching values (said on screen).** Crutch move lengths and tip positions; stair rise 17 cm, going 28 cm; the resistance for each kind of tone and each Ashworth grade; synergy angles; the sizes and rates of the ataxic overshoot, chorea and tremors.

**Not modelled (said on screen).** Shoulder blade movement and forearm rotation (synergies), the fingers (pill-rolling), the ACL and the rotator cuff (named, not drawn).

**Sentences.** Ground reaction force, tendon recoil, open and closed chain, elbow flexion, weight-bearing status, throwing and spasticity step aside where the new views own the wording; a plain "landing" now opens Jumping and landing instead of the momentum drawing. 38 new sentences and every concept's triggers tested against the previous version.

**Tested** in the esbuild test page: all 140 concepts load with no page errors; the checker at rest and paused part-way on the 13 new concepts finds no labels off screen and no blank labels; screenshots of each new view checked; type check clean (apart from the known MeshoptDecoder typing mismatch).

## Kinesiology library, stage 63: musculoskeletal problems, breathing and the lifespan (2026-11-06)

**New concepts (13), 153 in all, every one loads with numbers and a clinical note.**
- Kinesiology · Musculoskeletal problems, on the real lower limb (`kinePatho.ts`, key `kine-patho`): Knee osteoarthritis (`knee-osteoarthritis`: single-leg stance from the front; varus measured on the posed bones; the force from the floor, its lever arm at the knee and the knee adduction moment; lateral wedge insole, trunk lean, cane in the other hand and valgus brace); Hip replacement precautions (`hip-replacement-precautions`: posterior and anterior approach, seven daily tasks or own angles, the risk and the head levering out of a simply drawn cup); Knee replacement (`knee-replacement`: the knee flexion each daily task needs after Rowe et al. 2000, extension lag).
- On the whole skeleton (`kineLife.ts`, key `kine-life`): Gowers' sign (`gowers-sign`: four-point kneeling to upright, the hip extensor moment from Winter's segment masses against weak and normal strength); Gross motor milestones (`motor-milestones`: a Simplified infant, adult bones scaled 0.42 with a larger head, against the WHO windows of achievement); Frailty and sarcopenia (`frailty-sarcopenia`: rising from a chair; strength left with age and frailty, the share needed at seat-off, the arms pushing past the limit; grip and walking speed against the EWGSOP2 cut-offs).
- Developmental dysplasia of the hip (`hip-dysplasia`, on the limb: Barlow, Ortolani and the Pavlik harness position; the acetabular index is a teaching control; adult bones show the movement, said on screen).
- Kinesiology · Breathing, on the atlas rib cage (`kineBreath.ts`, key `kine-breath`): Rib movement (`rib-movement`: each rib turns about its own neck, found on the rib from its head and tubercle; pump handle and bucket handle measured as diameters); The diaphragm (`diaphragm-breathing`); Lung volumes and vital capacity (`lung-volumes`: healthy, restrictive and obstructive spirograms); Chest expansion (`chest-expansion`: tapes at the 4th rib and the xiphoid measuring the girth of the posed bones; healthy, ankylosing spondylitis, after surgery, hyperinflation); Breathing exercises (`breathing-exercises`: diaphragmatic, lateral basal, apical, pursed-lip, incentive spirometry); Positions that ease breathlessness (`breathlessness-positions`: forward lean sitting, onto a table, standing at a rail, high side lying; the diaphragm is carried with the lower thorax).

**Knee hinge on the limb model.** Turning the tibia about the posterior condyle points alone opened a gap of about 3 cm between the femur and tibia at 90° of flexion. `kinePatho.ts` now builds a table from the bones (every 10°) that shifts the tibia to stay about 0.5 cm from the condyles (measured: 0.6 cm at 45°, 0.65 cm at 90°, 0.8 cm at 135°). The same hinge is used in `kineAssess.ts` (goniometry of the knee, stage 60) and the older knee views; they were not changed in this stage (reported for approval).

**Measured on the model (said on screen).** Rib turn 11° at a full breath in gives about +1.5 cm front to back at the 4th rib and +1.3 cm side to side at the lower ribs; a healthy chest expands about 6 cm on the tapes. Knee adduction moment about 0.5 N·m/kg with 8° varus. Gowers': the hip extensor moment with the hands on the thighs about 0.9 N·m/kg per leg.

**Teaching values (said on screen).** The rib turn and the tape protocol's breath; the diaphragm dome's size and descent; lung volumes; the force from the floor (1.1 × body weight) and the centre of gravity's position; each intervention's effect on the knee moment; the hip precaution limits and the task angles; the infant's proportions; the yearly loss of strength, the demand at seat-off, grip and walking speed; the strengths in Gowers' sign (a 30 kg child).

**Not modelled (said on screen).** The lungs, the muscles of breathing other than the diaphragm (named, not drawn), the quadriceps and the calf (named), infant bones and cartilage, the prostheses (drawn simply).

**Sentences.** Gowers' sign steps aside for gait and walking wording (waddling gait stays with the gait view); the diaphragm view steps aside for breathing exercises, and lung volumes for incentive spirometry. 42 new sentences; every concept's triggers (1266 sentences) give the same view as at stage 62.

**Tested** in the esbuild test page: all 153 concepts load with no page errors; the checker at rest and paused part-way on the 13 new concepts; screenshots of each new view checked; type check clean (apart from the known MeshoptDecoder typing mismatch).

## Stage 63a: underlined parts of a note sentence, the three laws of motion, and one knee hinge for every leg view (2026-11-06)

**Every note sentence is split into parts (approved by the owner).** A sentence that names several concepts, or one concept with different settings ("Two point gait and four point gait", "Lead-pipe and cogwheel rigidity", "Rest, postural and intention tremor"), is split into parts. `segmentsOf` and `noteParts` in `conceptPack.ts` find the parts: a concept's sentence patterns, its longer trigger phrases, and its options (preset words) when the concept is named in the sentence. Longer parts win where they overlap; an option right beside its concept joins it ("cogwheel rigidity"); parts joined by "and", "or" or a comma stay apart. Each part opens its own concept and setting; tapping between parts opens a structure if one was tapped, otherwise the first part. The note strip gets one chip per part ("Crutch gaits: Four-point"). Sentences with only one part behave as before.
- **Marks in the note (agreed for people who see colour poorly):** no colour change of the text. Each part has a bold black underline; the tapped sentence a dotted underline; a search hit a double underline. In PDFs the same marks are drawn as black lines under the words.
- **Every option has words:** presets were added so that 471 of the 476 options in the library can be named in a sentence (the five without are movement directions in the capsular patterns view and the manual task in hip replacement precautions, chosen with the controls).

**Newton's laws: one demonstration for each law** (`kineNewton.ts`, key `kine-newton`, whole skeleton). First law (human examples, as the owner asked): standing still (forces balance), tripping on a step (the foot is stopped, the body keeps moving forward), slipping on a wet floor (the foot slides, the trunk stays behind), stopping at the end of a run (the floor's braking force). Second law: the force plate reads m (g + a), as before. Third law: feet and force plate, pushing off in walking (the foot pushes the floor back; the floor pushes the person forward), pushing on a wall. Walking and running speeds, the stopping time and the push-off share are teaching values (said on screen).

**One knee hinge for every view of the leg model (approved).** The Stage 63 fix in `kinePatho.ts` is now `kneeHinge(parts, info)` in `kineJointParts.ts`: as the knee bends, the tibia turns about the line through the posterior condyle centres and is shifted (from the bones, every 10°) to stay about 0.5 cm from the femoral condyles, instead of opening a gap of about 3 cm near 90°. Used by `kinePatho.ts`, `kineAssess.ts` (goniometry of the knee), `kineKneeTorque.ts` (patella pulley, knee extension torque, open and closed chain) and `kineMuscleLimb.ts` (active and passive insufficiency, knee jerk). The goniometer still reads within about 3° of the true angle.

**Also:** the weight-bearing view draws the prescription as a bar beside the scale; the jump view's camera is wider so the head stays in view at the top of the jump; "landing" (from a jump, soft or stiff) opens Jumping and landing, while momentum and impulse wording still opens the momentum drawing.

**Tested:** every concept's triggers as sentences against Stage 63 (only the landing wording and "Rest, postural and intention tremor" changed, both on purpose); split sentences checked part by part; the underlines checked in Chromium; all 153 concepts load with numbers and no page errors (the two older views with labels off screen in a small window, knee collateral stress and hip angles, are unchanged); the changed views checked at rest and paused part-way.

## Stage 63b: every control must visibly change the model; body build (height, mass, BMI) and a see-through body outline (2026-11-06)

**Owner's rule (6 Nov), for this stage and every later one:** every control either changes the 3D model visibly, or says plainly under it that it changes the numbers only, or that it acts only with another setting.

**The controls audit.** Each of the 507 controls of the 153 concepts was moved on the test page (to another option, the other toggle state, or 60% across a slider) and the 3D picture compared before and after (paused part-way, labels hidden), with the numbers compared too; the 144 that changed little were retested with the settings the concept's own questions and sentences use. Most of those act only once something else is set (a movement under way, a torn ligament chosen, a push large enough); the rest change the numbers only (mostly body mass in the elbow and lever views, where it sets the weight of the limb). `PlayControl.numbersOnly` and `PlayControl.needs` (types.ts) carry this, and `MedVRPlay.jsx` says it under the control in plain words ("Changes the numbers only, not the model." or, for example, "Choose a torn ligament first: an intact knee stays stable whatever the load.").

**Body build.** `kineBuild.ts`: `bodyOutline(rig)` hangs pale see-through capsules and ellipsoids on the rig's bone groups, so the outline follows every pose; it widens with BMI (the belly and hips most). The name "Body outline (simplified)" is on the model, and a switch hides it. In every whole-body view with a body mass control (walking, running, jumping, crutches, weight-bearing, stairs, balance and stability, Newton's laws, lifting and the school bag, squat and sit-to-stand, Nordic curl) the mass now comes with the height and the outline (`BUILD` in the pack; `stature` in the sport views, where "height" is the jump height).
- **Walking (`kineGait.ts`):** the skeleton is scaled to the height; with a higher BMI the walk changes as published comparisons of adults with obesity describe (Spyropoulos et al. 1991; DeVita and Hortobágyi 2003; Browning and Kram 2007; Lai et al. 2008): shorter steps, steps up to 5 cm wider, stance 60% → about 64.5% (longer double support), arms held about 14° further out, more side-to-side sway, a slightly lower cadence, so about 18% slower at BMI 40. Blended between BMI 22 and 40 (a teaching approximation, said so). The walk now plays at its cadence. Ground reaction force arrows are drawn in newtons.
- **Running:** scaled to the height; the force arrows are drawn in newtons, so they grow with the mass (the multiple of body weight is about the same).
- **Balance and stability:** mass above BMI 25 is placed in front of the belly, so the centre of gravity moves forward and the margin of stability shrinks (a teaching model).

**Other fixes from the audit.** The posture deviations are more marked (lordosis, flat back and sway back now carry the head forward too; forward head 52° across C3–C7); the limb ataxia severity shows clearly even at 10%; in partial weight-bearing the body shifts over the leg as it takes more weight.

**Measured on the model:** 175 cm, 70 kg (BMI 23): step 70 cm, step width 10 cm, 1.29 m/s; 130 kg (BMI 42): step 59 cm, width 17 cm, about 1.05 m/s.

## Stage 63c: other factors that change movement (age, carrying, footwear, slope, weight loss, balance with age) (2026-11-06)

**Owner's request (6 Nov):** "all relevant factors that make academic and clinical sense". Each new control changes the 3D model (the Stage 63b rule), has words a note sentence can use (presets), a source, and a question where useful. The sizes are teaching approximations of the studies cited, said so on screen.

- **Walking (`kineGait.ts`, step-and-stride and three-plane views):**
  - *Age*: older adult (about 70): shorter steps (about 13% here), stance 62% (longer double support), less hip extension and push-off, knees a little more bent, less arm swing, a rounder upper back (Murray et al. 1969; Winter et al. 1990).
  - *Carrying*: a backpack, drawn on the upper back and sized with the load (the trunk leans forward up to 14°, stance lengthens; Kinoshita 1985), or a bag in the right hand, drawn hanging from the hand (the trunk leans away from it, that arm stops swinging, the other arm moves out; more work for the opposite hip abductors, Neumann 1989). Load 0–30 kg, with a guide of 10–15% of body weight.
  - *Footwear*: 7 cm high heels, drawn under each foot; the heel bottom is the contact point, so the ankle is held plantarflexed (about 27° on this skeleton), the knee bends 5° more and the steps are shorter (Snow and Williams 1994; Esenyel et al. 2003).
  - *Speed*: already set by the step-length and cadence sliders; "fast walking" and "slow walking" in a note now set them.
- **Running on a slope (`kineSport.ts`):** level, uphill or downhill 10%. The belt tilts and the feet land on it; uphill the trunk leans forward and the hip and ankle flex more, the heel impact is smaller and the extra power to lift the body is shown (m × g × speed × sine of the slope, about 225 W at 70 kg jogging); downhill the trunk is more upright, the knee bends more, the impact is larger and the quadriceps brake eccentrically (Gottschall and Kram 2005; Vernillo et al. 2017).
- **Balance with age (`kineStability.ts`, centre of pressure):** a young or older adult; the older adult sways about 1.5 times as much and stands with a slightly rounder back (Era et al. 2006; Prieto et al. 1996).
- **Knee osteoarthritis and weight loss (`kinePatho.ts`):** "Weight lost" 0–20 kg shortens the force arrow and lowers the force and the moment in newtons; the moment per kg stays the same (said on screen). About 4 kg less knee load per step for each kg lost (Messier et al. 2005); 5–10% weight loss improves pain and function (Bliddal et al. 2014).
- **Already present (no change needed):** load distance in lifting (the "Box held further away" slider), the school bag on one or both shoulders, eyes closed, foam and feet together in balance, older and stooped people in falls, walking aids and crutch patterns.
- **Also:** the "walking with a higher BMI" note shows only from BMI 25; the stance readout includes the new factors.

**Measured on the model (175 cm, 70 kg):** typical step 70 cm, 1.29 m/s; older adult 61 cm, 1.12 m/s, double support 24%; backpack 20 kg: 66 cm, 1.21 m/s, trunk lean 11°; high heels 67 cm.

## Course registration form: the HOD signs as well as stamps (2026-11-07)

**Owner's request (7 Nov):** the form has a space for the HOD's signature, so the HOD must upload a signature, in the HOD settings, and the Sign button must ask for it first.

- **HOD page, Settings tab:** a "My signature" card (the same `SignatureCard`, with words for the HOD). It is the same one signature per person as in account settings (`staff.signature_key`), so a HOD who also coordinates courses uploads it once.
- **Signing (`POST /staff/hod/reg-forms/:fid/sign`):** refuses, with "Upload your signature first (HOD page, Settings tab, "My signature"), then sign.", when the HOD has no signature, as it already did for a missing seal. The forms panel also warns before the HOD clicks.
- **The form:** the signature in effect is kept with the form (`course_reg_forms.hod_signature_key`) and drawn under "Signed by [name] on [date]", beside the seal. Forms stamped before this change show the name, date and seal only.

## Stage 64: spine and pelvis (2026-11-07)

**Eight concepts on a new shelf "Biomechanics · Spine and pelvis"** (161 in all), each with controls, numbers, two questions, a clinical note, words for every option and sources. No new bone models were needed: the atlas skeleton already has the skull base, C1 to C7, the thoracic spine with ribs and sternum, the lumbar spine, sacrum and hip bones (`kineBody.ts` rig, one joint per vertebra), and the atlas packs have the vertebral and internal carotid artery paths (`head-neck/paths.json`) and the sacroiliac, sacrotuberous, sacrospinous and iliolumbar ligaments (`pelvis/ligament.glb`).

- **`kineSpineSeg.ts`** (key `kine-spine-seg`):
  - *Upper neck* (`upper-neck`): nodding at the occiput on the atlas (C0-C1, the skull turning about the line through the occipital condyles) and turning of the atlas about the dens (C1-C2), with "the lower neck joins in"; the face is see-through so the atlas and axis show. Teaching shares: C0-C1 10° flexion and 15° extension; C1-C2 40° rotation each way, about half of an 80° turn (White and Panjabi 1990). The transverse and alar ligaments are named "not drawn".
  - *Facet orientation* (`facet-orientation`): the facet planes are **measured on these bones** (`client/public/medvr/joints/v1/facets.json`, made by `tools/medvr/facets/`: the triangles of the lower vertebra's superior facet within 2.5-4.5 mm of the upper vertebra and facing it, area-weighted). Angle from the transverse plane / from the frontal plane: C4-C5 44° / 14°, T3-T4 57° / 27°, T6-T7 83° / 22°, L3-L4 83° / 66°, L5-S1 71° / 45°. Textbook: cervical about 45° and near frontal; thoracic about 60° and 20°; lumbar near vertical, 45° at L4-S1 and nearer sagittal above (White and Panjabi; Masharawi et al. 2004; Bogduk). **Differs:** the mid-thoracic facets here are steeper (83°) than the usual 60°; Masharawi also found them steep. These bones have about 500 points each, so the fits are good to about 10°; C0-C1, C6-C7, T1-T2 and some mid-thoracic fits are marked `poor` and not used. The upper vertebra moves through its typical range (White and Panjabi) for flexion-extension, side bending or rotation.
  - *PA pressures* (`pa-pressures`): prone on a plinth, central or unilateral (right, over the facet joint) at C5, T6, L3 or L4; the pressed vertebra moves forward and extends, the neighbours 45% and 15% as much (Powers et al. 2003: 1.2-3.0° at the lumbar level pushed, and the adjacent levels move too); unilateral turns the vertebra away from the side pushed. The graph is pressure against movement under the hand (soft toe, then about 12 N/mm in the low back; first resistance 40 N, end 180 N): teaching values. Ribs and pelvis are see-through; the movement is drawn 5 times larger (switch).
  - *Thrust and mobilisation* (`thrust-mobilisation`): L4-L5 or C4-C5; force-time graph (thrust: slow pre-load, peak in about 0.12 s; mobilisation: 2 oscillations a second); the upper-side facet gaps along its measured normal, 0.75 mm after a lumbar thrust against 0.5 mm with positioning alone (Cramer et al. 2012), drawn 5 times larger; a cavitation bubble (Kawchuk et al. 2015) with the switch "a pop happens" (no pop: outcome no worse, Flynn et al. 2006). The evidence is stated plainly: similar to other recommended treatments for chronic low back pain (Rubinstein et al. 2019), benefits through the nervous system, nothing put back in place (Bialosky et al. 2009); forces vary widely (Gorrell et al. 2023).
  - *Cervical artery safety* (`cervical-artery`): the Z-Anatomy vertebral arteries, each point carried by its nearest bone, and the internal carotids (drawn, not measured); the length is **measured** on the posed paths. At 70° of left rotation the section between C2 and C1 lengthens about 25% on the right (opposite the turn) and 17% on the left; the loop above C1 turns with the atlas and skull and changes little; extension alone changes little. Compared on screen with the cadaver strains (Symons et al. 2002: 13% opposite, 5% toward, 6% in manipulation, failure past about 40%). The warning signs (the 5 Ds and 3 Ns) and the evidence that positional tests do not screen reliably (Hutting et al. 2013; IFOMPT framework 2023) are on screen.
- **`kineSacroiliac.ts`** (key `kine-si`): the sacrum (carrying L5 and the spine) and each hip bone (carrying its leg) are put on their own joints inside the rig's pelvis; each ligament point is blended between its two bones by distance, so it stretches, and turns red when longer by more than 0.4% (blue when shorter). The movements are teaching values (these joints move about 2.5° and 0.7 mm: Sturesson et al. 1989), drawn 5 times larger by default; **ligament lengths are measured at the true size**.
  - *Nutation* (`si-nutation`): the axis runs through the interosseous ligaments (about S2), where textbooks place it. 2° of nutation: sacrotuberous +0.7%, sacrospinous +3.5%, posterior sacroiliac (with the long dorsal part) −0.6%; counternutation lengthens the posterior ligament +0.5% (Vleeming et al. 1996). The interosseous ligament barely changes (the axis runs through it), so the claim names the sacrotuberous and sacrospinous only.
  - *Form and force closure* (`si-closure`): 60% of 70 kg on the sacrum shears each joint by about 206 N and nods the sacrum forward; friction (0.6 ridged, 0.3 smooth) × compression from the muscles (up to 800 N a side) plus about 150 N from the ligaments is compared with it (teaching values; Snijders et al. 1993; Richardson et al. 2002). The pelvic floor and piriformis are the Z-Anatomy muscles; gluteus maximus and transversus abdominis are drawn simply.
  - *Provocation tests* (`si-provocation`): distraction, compression (rolled onto the left side), thigh thrust, sacral thrust (prone) and Gaenslen's (at the couch edge) on the whole skeleton with the examiner's push; Laslett et al. 2005 figures and the cluster rule (2 of 4: 88% and 78%). Measured: distraction lengthens both anterior sacroiliac ligaments about 1%; Gaenslen's the flexed side's sacrospinous 3.6%. **Model choice:** L5 rides with the sacrum, so the iliolumbar ligament lengthens in the thigh and sacral thrusts.
- `kineBody.ts`: `bakeWorld` is exported (used to load the pelvis ligaments and muscles). No other change to older files.
- **Tested:** every concept's triggers as sentences give the same view as at Stage 63c; 30 new lecture sentences open the right view and option; every option of the new concepts has words; every new control changes the 3D picture (the ligament switch in the whole-body test view says the ligaments are small there); the checklist (labels, key, off-screen) passes at rest and paused part-way; screenshots of every view.

## Stage 65: nerves and neurodynamics (2026-11-07)

**Seven concepts on a new shelf "Kinesiology · Nerves and neurodynamics"** (168 in all), each with controls, numbers, two questions, a clinical note, words for every option and sources. No new model files: the atlas already holds the Z-Anatomy nerve paths (`upper-limb`, `lower-limb` and `spine` `paths.json`: brachial plexus roots, trunks and cords, median, ulnar, radial, musculocutaneous, axillary, sciatic, tibial, plantar, fibular and femoral nerves), the dermatome skin areas (`dermatome.glb` per region) and the muscles.

- **`kineNerve.ts`** (key `kine-nerve`). Each nerve path point is carried by a bone of the posed skeleton. Along a limb a point goes to one bone by which side of each joint plane it lies (blending at a joint cancelled the lengthening of a nerve in front of the elbow); the plexus is blended between the neck vertebrae, the shoulder girdle (hung on T2) and the arm. Nerve beds are measured as the posed path lengths plus the gaps that open where two paths join (the tibial and plantar nerves meet at the ankle on different bones). **Only in this view** the neck vertebrae turn about the middle of their bodies (the rig's turning points sit near the front of the canal, which hid the canal's lengthening in neck flexion); the bones keep their places.
  - *Nerves of the limbs* (`nerve-paths`): ten nerves; roots, muscles, skin and the common trap site (dot).
  - *ULTT 1, 2a, 2b, 3* (`ultt`): lying on the back, the components added in order, the neck side-bent away as structural differentiation. **Measured:** ULTT 1 lengthens the plexus (roots to cords) about 12% (14% with the neck side-bent away) and the median nerve in the arm about 2% (wrist extension and elbow extension each add about 10 mm). Shoulder girdle depression, forearm turning and the fingers cannot be posed on this rig (said under each test); so the radial nerve in ULTT 2b changes little here (said). Wainner et al. 2003: ULTT A 97% / 22%. Byl et al. 2002 (median 7.6% in cadavers) shown for comparison.
  - *SLR and slump* (`slr-slump`): sciatic, tibial and medial plantar nerves and the spinal canal (the middle of each vertebra's canal, found on the bone, C1 to the sacrum). **Measured:** SLR 70°: nerve bed +4.5%, +5.3% with dorsiflexion; the canal does not change (the pelvis is not tipped); slump with the neck bent: canal +17 mm. Devillé et al. 2000 (SLR 91% / 26%, crossed SLR 29% / 88%); Majlesi et al. 2008 (slump 84% / 83%).
  - *Spurling's* (`spurling`): extension 30°, side bending 25° and rotation 20° to the right; the C5-C6 foramen depth (C5 body edge to the C5-C6 facet centre, `facets.json`) **measured**: right −7%, left +11%. Wainner et al. 2003: 50% / 86%; distraction 44% / 90%.
  - *Dermatomes, key muscles and reflexes* (`dermatomes`): C5 to T1 and L2 to S1; Z-Anatomy skin area (purple), key muscle (Z-Anatomy, red), reflex tap, where the root leaves the spine (ISNCSCI, Kirshblum et al. 2011; Lee et al. 2008 on overlap). The limb dermatome pieces are named without a side; the label goes on the longest piece.
  - *Carpal tunnel* (`carpal-tunnel`): Phalen's, reverse Phalen's, Tinel's, carpal compression; the Z-Anatomy flexor retinaculum moves with the hand and forearm; canal pressure from Gelberman et al. 1981 (2.5 / 31 / 30 mmHg healthy; 32 / 94 / 110 in carpal tunnel syndrome), joined by a teaching curve; the nerve turns red above 30 mmHg and is drawn swollen with the syndrome. MacDermid and Wessel 2004: Phalen 68% / 73%, Tinel 50% / 77%. Median nerve across the wrist measured: +14% in full extension, −10% in full flexion.
  - *Cubital tunnel, thoracic outlet, piriformis* (`nerve-entrapment`): ulnar nerve across the elbow +4% at 130° (12 cm segment; cadavers 15% or more locally, Wright et al. 2001); plexus +11% in the elevated arm stress position, with the Z-Anatomy scalenes and pectoralis minor (the clavicle and scapula do not move on this rig: said); piriformis +20% in the FAIR position (Fishman et al. 2002: 88% / 83%).
- **Sentences:** plain "straight leg raise" still opens the hamstring insufficiency view and "active straight leg raise" the fixation view, as before; the new view needs test or neural wording. "Reflex" wording stays with the Stage 59 reflex view. Every old trigger gives the same view as at Stage 64; 23 new lecture sentences open the right view and option.
- **Controls:** every new control changes the 3D picture; five change a small area (the chosen nerve, the neck, the foot, the head arrow, the swollen nerve) and say under them what changes.

## Stage 66: special tests by joint (2026-11-08)

**Seven concepts on a new shelf "Kinesiology · Special tests by joint"** (175 in all), nineteen tests, each with controls, numbers, two questions, a clinical note, words for every option and sources. No new model files: Z-Anatomy muscles, ligaments, labra, menisci and fascia of the right limbs are carried by the bones of the posed skeleton (`kineSpecial.ts`, key `kine-special`; same host method as Stage 65, trimmed). **Every view is centred on the joint where it ends up after posing** (owner's correction 8 Nov: the knee and ankle move when the leg is posed), by placing that joint at the camera target after the pose; the patella label is just "Patella".

- *Rotator cuff* (`st-rotator-cuff`): empty can (supraspinatus), external rotation lag sign (infraspinatus, teres minor), belly press (subscapularis); result control shows the lag (forearm drifts back) and the dropped elbow with a bent wrist. Jain et al. 2017 (MRI): empty can 88% / 62%, full can 70% / 81%, lag at 0° 10% / 98%, belly press 28% / 87%; Miller et al. 2008 (ultrasound): external lag 46% / 94%, medial lag 100% / 84%. No muscle length is quoted (a span from shoulder blade to humerus is not meaningful for these muscles).
- *Shoulder instability and labrum* (`st-shoulder-instability`): apprehension, relocation, O'Brien thumb down and palm up; Z-Anatomy glenoid labrum, inferior glenohumeral ligament, long head of biceps. Lo et al. 2004 (surprise 64% / 99%; relocation adds little; combined predictive value 94% / 72%); O'Brien et al. 1998 (100% / 98.5%) against Stetson and Templin 2002 (54% / 31%) and Guanche and Jones 2003 (63% / 73%). Shown standing (often done lying).
- *Hip* (`st-hip-tests`): FABER, FADIR (acetabular labrum), Thomas (iliopsoas, rectus femoris; normal, short iliopsoas, short rectus femoris), Ober (tensor fasciae latae, iliotibial tract; normal, tight). Only the structures of the chosen test are drawn. FADIR for impingement 99% / 5% (Reiman et al. 2015). **No figures are quoted for FABER, Thomas or Ober** (none found that could be checked); the screen says so.
- *Menisci* (`st-meniscus-tests`): McMurray medial (tibia turned out 30°) and lateral (in 25°), the knee straightened from 130° to 90°; Thessaly standing at 20° with the tibia turned about 30° each way. The tibia is turned under the thigh about its long axis (the body turning over a fixed foot is shown as the same relative turn). Smith et al. 2015: McMurray 61% / 84%, Thessaly 20° 75% / 87%, joint line tenderness 83% / 83%.
- *Patellar apprehension* (`st-patellar-apprehension`): the atlas patella moved outward up to half its width (measured, in mm and % of width), knee angle control; medial retinaculum from Z-Anatomy; the medial patellofemoral ligament is not in the atlas and is a labelled point. Ahmad et al. 2009 (moving test 100% / 88.4%, one small study).
- *Finkelstein* (`st-finkelstein`): wrist turned toward the little finger up to 40° (a blue line carries the forearm line past the wrist); abductor pollicis longus and extensor pollicis brevis lengthening measured. No firm figure for the Finkelstein test; Goubau et al. 2014 gives Eichhoff 89% / 14% and the screen says it is a different manoeuvre. Thumb and fingers are not posed (said).
- *Ankle and Achilles* (`st-ankle-tests`): Thompson (prone, calf squeezed; foot points down or does not move), anterior drawer (foot slides 4 mm normal, 11 mm positive; ATFL), talar tilt (8° normal, 22° positive; CFL and ATFL). **A blue copy of the foot in its start position** shows how far it moved; the two small ligaments are also drawn as thick bars between their ends. Thompson 96 to 100% / 93 to 100% (Maffulli 1998; Garras et al. 2012; Schwieterman et al. 2013); drawer and tilt from the review of Larkins et al. 2020.
- **Overlap:** the older ankle sprain concept still lists "talar tilt" and "anterior drawer of the ankle" as triggers; the new concept's longer, test-specific patterns win (checked with the 16 new sentences). Nothing else changed.
- **Not shown (said on screen):** the shoulder blade and collarbone do not move on this skeleton; the examiners' hands; the talus moving inside the joint (the foot moves under the shin); the thumb and fingers.
- Sentences: `s66.txt` in the tools zip (16 sentences).

## Stage 66a: sacroiliac nutation view made easier to read

- Ligament labels now read "stretched X%" or "slack X%" (X is the size of the change; "no change" under 0.05%). The side readouts use the same words, with the change in mm.
- A new readout "What the percentages mean" says the percentage is the change from the ligament's resting length for the movement shown, worked out at true size (only the drawing is 5 times larger), red = stretched, blue = slack.
- The view now starts as a side view from the person's right, with FRONT and BACK marked in the side margins (front on the right of the screen).
- Files: `kineSacroiliac.ts` (labels, readout, FRONT/BACK tags), `kinesiologyPack.ts` (camera `SI_CAM` only). Other sacroiliac views are unchanged (`check.cjs` on all three: 0 problems).

## Stage 67: stretching, facilitation and traction (2026-11-08)

**Five concepts on a new shelf "Kinesiology · Stretching, facilitation and traction"** (180 in all), one new file `kineStretch.ts` (key `kine-stretch`, modes `pnf`, `tech`, `trac`); real bones from the atlas, no new model files.

- *PNF diagonals, arm and leg* (`pnf-arm-diagonals`, `pnf-leg-diagonals`): D1 and D2, flexion and extension patterns, a slider along the diagonal, and a purple line for the path of the hand or foot. The angles are teaching values (D1 arm: from extension 25°, abduction 30°, medial rotation 45° to flexion 140°, adduction 20°, lateral rotation 45°; the rest in the code). The arm angles were solved so that each diagonal ends where it should (D1 across the face, D2 up and out above the head). The elbow and knee are kept straight; the shoulder blade, wrist, fingers, ankle and toes do not move; shown standing.
- *Stretching the hamstrings* (`stretching-techniques`): hold-relax, contract-relax, agonist-contract, muscle energy technique, static and dynamic stretch, on a nine-second timeline (stretch to the first barrier, contraction about 3 s, relax, stretch to the new barrier), with the hip bend against time drawn as a curve and the hamstring line (sit bone to below the knee) measured on the model. **Sourced (checked against the abstract page):** Sharman, Cresswell and Riek 2006: the active technique gave the largest short-term gains, most gain after the first repetition, the static contraction about 3 s at no more than 20% of the maximum, the old inhibition explanations are not supported and the current view is that PNF changes stretch tolerance. **Not sourced, labelled as examples:** the barrier at 55° and the gains (hold-relax 8°, contract-relax 8°, agonist-contract 11°, muscle energy technique 6°, static 3° of creep). The muscle energy technique, static and dynamic stretch carry no figures. The link to the stretch reflex (stage 59) and to creep (58b) is by name in the text.
- *Traction* (`traction-lumbar`, `traction-cervical`): the pull, the friction under the body and the force left for the spine, worked out from Winter's segment masses (pelvis 14.2%, each leg 16.1%, head and neck 8.1% of body mass) and a friction coefficient (0.5 fixed table, 0.1 split table: teaching values). Lumbar: pull, table, legs on a stool, body mass; cervical: pull, angle of the pull (lifts the head, lessening its friction), body mass. **No dose is stated and the separation of the vertebrae is not drawn (no figure found that could be checked).** An earlier course page quoted by search (friction about 25% of body weight, therapeutic force 30 to 60+%) has no author or date and was not used.
- Control `mass` in both traction views is marked `numbersOnly` (newtons change, the arrows do not).
- **Overlaps fixed:** `group-action` now steps aside for sentences with "stretch" (reciprocal inhibition in stretching goes to the new concept); the arm diagonal concept steps aside when a leg word is present.
- Checks: `check.cjs` on the five (0 problems); `audit.cjs` on the five (every control moves the picture except `mass` and the muscle energy technique against hold-relax, which differ only in the label and the later gain); sentences `s67.txt` (16 of 16) and the s62 to s66 lists still match.

## Stage 68: balance organ, BPPV and postural drainage (2026-11-08)

**Five concepts on the shelf "Kinesiology · Balance and chest"** (185 in all); two new files, `kineVestib.ts` (key `kine-vestib`, modes `canals`, `bppv`, `hit`) and `kineDrainage.ts` (key `kine-drain`). No new model files: the semicircular canals, vestibule and cochlea come from the Z-Anatomy head file already in the app, the trachea, bronchi and lung lobes from the thorax file.

- *Semicircular canals* (`semicircular-canals`): the six canals inside the see-through skull, drawn 4 times larger than life about each ear so they can be seen. The plane of each canal is measured on its mesh. A head turn (yaw, pitch, roll, or either diagonal plane) colours each canal red (fires faster) or blue (slower) by the part of the turn in its plane; the pairs work in push-pull. The size of the turn is a teaching value.
- *Dix-Hallpike and Epley* (`dix-hallpike`, `epley-manoeuvre`): the whole body moves through the positions (sit with the head turned 45°, lie back with the head hanging about 20°, turn the head 90°, roll and turn a further 90°, sit up); the canal and the debris turn with the head. The debris is a dot placed along the measured centre line of the real canal at a **scripted position for each step (teaching drawing)**: a gravity simulation was tried and did not move the dot meaningfully. Sources: the BPPV guideline (Bhattacharyya et al. 2017) for the angles, the delay of 5 to 20 s, the resolution within 60 s, the steps of the manoeuvre and the advice against postural restrictions.
- *Head impulse test* (`head-impulse-test`): head turned about 10°, eye lines to the examiner's nose; normal (eyes stay on the nose) or a weak canal (eyes carried off, red lines, then a catch-up jump). Figures (sensitivity 71% / 88% for complete loss, specificity 82%) from Schubert et al. 2004 as summarised by the Shirley Ryan AbilityLab page; the eye position is approximate.
- *Postural drainage* (`postural-drainage`): 19 segmental bronchi (right and left), 10 body positions (sitting, leaning forward, back, front, either side, quarter turns), foot-of-bed tilt 0 to 35° (lying only; the slider says so). For the segment chosen the bronchus is measured on its mesh, and the angle between the way mucus must flow (toward the carina) and gravity is shown for the pose, with a plain verdict (under 30° drains well, under 60° fairly, under 90° poorly, over 90° not at all: **teaching thresholds, not clinical**), the best position of those offered at the tilt chosen, and the position given by the teaching pages. **Sources are two teaching pages (iCliniq and Respiratory Therapy Zone) that differ on some segments and tilts**; where they differ this is said on screen, and for the medial basal segments they give nothing, so only the measurement is shown. Where the measured angle at the sourced position is over 45° the screen says the straight-line measure is rough (real bronchi curve and branch). No head-down tilt is used. Contraindications are listed on screen and in the clinical note.
- **Not shown (said on screen):** the cupulas and hair cells; the examiner's hands; the lung tissue of each segment; the bed, pillows and the percussion or vibration; the person's tolerance of the position.
- Checks: `check.cjs` on the five (0 problems apart from generic words); `audit.cjs`: every control moves the picture except the head impulse test's "weak ear" when the head is turned to the other side, and the tilt when sitting (marked "needs"); sentences `s68.txt` (16 of 16) and the s62 to s67 lists still match.

## Stage 69: function and neuro rehabilitation (2026-11-08)

**Five concepts on a new shelf "Kinesiology · Function and rehabilitation"** (190 in all), one new file `kineFunction.ts` (key `kine-func`, modes `bed`, `xfer`, `pos`, `chair`, `sci`); real bones from the atlas, no new model files. The carer, bed, seats, board and wheelchair are **simplified drawings** (said on screen).

- *Rolling and lying to sitting* (`rolling-sitting-up`): five teaching poses (lying, knees bent with the arm across, rolled onto the side, side-lying with the legs over the edge and the trunk coming up, sitting on the edge), either side. Poses are not measured movement; the screen says the sequence changes with the injury and the instructions given.
- *Transfers* (`patient-transfers`): standing pivot (feet fixed, the body rises, turns 90 degrees and sits) and sliding board (the body slides 50 cm). Forces: weight, the carer's share (slider; **teaching value**), the turning effect on the carer's low back (share x weight x distance, a plain statics product) and, for the board, the pull to slide (friction coefficient 0.2, **teaching value**, x the weight on the board). Mass, share and distance are marked `numbersOnly`.
- *Positioning* (`positioning-pressure-points`): five positions; the pressure points are the **bones that lie lowest in the pose, found vertex by vertex on the real meshes** (within 4.5 cm of the lowest, 3 cm sitting); skin and padding are not drawn. A toggle draws the joint positions that tend to stiffen (teaching picture). From AliMed's positioning page: 30 degree tilt unloads the sacrum, trochanters and heels; head of the bed no more than 30 degrees unless a condition needs more; a two-hour schedule is a common starting point but should follow the person's risk (**no turning figure is built into the view**).
- *Wheelchair* (`wheelchair-stability`): a drawn chair (rear wheel radius 30 cm, casters 10 cm, chair mass 15 kg, rolling resistance 0.02: **teaching values**) with the seated rig. The combined centre of mass uses Winter's segment masses. The tipping angle backward is atan(x / y) from the rear axle, forward atan((wheelbase - x) / y); the plumb line is drawn; ramp pushing force = weight x (sin + 0.02 cos); kerb force = load x sqrt(2rh - h^2) / (r - h) (a caster cannot roll over a kerb as high as its radius). Axle position control (-5 to +10 cm). 1 in 12 (8.3%) is the maximum running slope in the United States access standard (Access Board guide to ramps, section 405); stated as such, not as a rule for every country.
- *Spinal cord injury* (`sci-levels`): thirteen levels (C4 to S1); bones above the lesion green, below red (by region of each bone), the key muscle of each level and what it does, hand function (links tenodesis). Key muscles from the international standards worksheet (ISNCSCI), copy on the Shirley Ryan AbilityLab site: C5 elbow flexors, C6 wrist extensors, C7 elbow extensors, C8 finger flexors, T1 little-finger abductors, L2 hip flexors, L3 knee extensors, L4 ankle dorsiflexors, L5 long toe extensors, S1 ankle plantar flexors. A general myotome page lists C5 as shoulder abduction: the worksheet was used instead. No expected-function-by-level table is given (not sourced).
- **Overlaps:** `dermatomes` owns "key muscles" alone; the new concept needs "key muscles" with "spinal cord". The friction view still owns "sliding board" alone; "sliding board transfer" goes to the new concept. The s62 to s68 sentence lists still match.
- **Not shown (said on screen):** the carer's real posture and hands, belts and hoists, brakes and anti-tip bars, cushion, skin and padding, incomplete injuries, sensation and bladder control. In the board transfer the feet slide with the body.
- Checks: `check.cjs` on the five (0 problems); `audit.cjs`: every control moves the picture except `mass` and `share` (marked `numbersOnly`), `toward` on the first step and `kerb` on a ramp (both marked `needs`); sentences `s69.txt` (16 of 16).

## Stage 70: prosthetic gait, bracing, healing and the female pelvic floor (2026-11-08)

**Seven concepts on a new shelf "Kinesiology · Prosthetics, orthotics and healing"** (197 in all). One new file `kineRehab.ts` (key `kine-rehab`, modes `pf`, `brace`, `tendon`, `bone`); the prosthetic gait uses the existing gait view in `kineBody.ts` (three new variants). No new model files and no change to `MODELS-LICENCE.txt`.

- **Female pelvic floor (decision, 8 Nov):** the agreed plan named the Female Pelvic Floor Visualiser (University of West Bohemia, Zenodo 10.5281/zenodo.17423100, MIT). The record (v3, 23 Oct 2025) holds a 347 MB Windows program (`Pelvic_Visualiser.exe` / `.zip`), a 4 MB manual and `License.txt`; it holds no loose model files and cannot be reached from the build session, so it was **not used**. The atlas already in the app has a female pelvis (`atlas/v10/pelvis-female/`: pubococcygeus, iliococcygeus, coccygeus, pubo-analis, tendinous arch, perineal muscles, external anal sphincter, bladder, urethra, vagina, uterus, rectum, bones), which is Z-Anatomy (CC BY-SA, already credited). The fallback in the plan (male Z-Anatomy pelvis with a drawn female difference) was therefore not needed.
- *Pelvic floor* (`pelvic-floor`): layers (deep, superficial, both), state (rest, late pregnancy, after a vaginal birth) and a contraction slider. **The lift (8 mm at most), the larger uterus (about twice) and the lower, wider floor are teaching values.** Sourced: ICS 2019 workshop summary: levator ani injury in about 15 to 35% of women after a first vaginal delivery (imaging), an MRI model in which the muscle and attachments had not returned to their original length one year later, pelvic floor muscle training as an effective low-threshold treatment without adverse effects, 42% against 53% leaking urine in late pregnancy and 29% against 38% three months after birth in one trial, reduced levator hiatus area with strength training. The page is a conference handout; the original papers were not read (PubMed and PMC cannot be fetched).
- *Prosthetic gait* (`gait-prosthetic-bk`, `gait-prosthetic-ak-circumduction`, `gait-prosthetic-ak-trunk-bend`): new gait variants `pros-bk`, `pros-ak-circ`, `pros-ak-trunk` in `gaitDofs`. The bones below the knee (and the thigh bone for above-knee) are hidden on the right leg and a socket, pylon, knee unit and foot are drawn; the normal see-through walker is beside it as in every gait view. Deviations and causes from Berger (1992), chapter 14 of the Atlas of Limb Prosthetics (O&P Virtual Library). **Angles are teaching values** (ankle moves a quarter as much as a normal ankle; circumduction 16°; trunk lean 10°; knee 55% of normal flexion in swing). The residual limb bones are not drawn.
- *Three-point bracing* (`three-point-bracing`): ankle-foot orthosis (sagittal) and knee brace (frontal). Middle force = sum of the outer two; outer force = moment ÷ lever. The forefoot lever is measured on the foot bones; **the moment (1 to 20 N·m) and the band distance (10 to 35 cm) are teaching values**. The forces are worked out, not measured.
- *Tendon and ligament healing* (`tendon-ligament-healing`): Chisari et al. (2021): inflammatory phase about 3 to 7 days, proliferative phase (mechanical solicitation essential; **no length given: 6 weeks is drawn as an illustration**), remodelling up to two years. **The strength curve is a teaching shape, not data**, and the advice on heavy early loading is a general principle (the review gives no figures).
- *Fracture healing* (`fracture-healing`): Queen's University page: inflammation (peak about 48 hours), soft callus about 6 weeks, hard callus about 3 months, remodelling months to years, Wolff's law, a fracture can angulate until supported. Cast, fixator or implant, osteoporosis toggle (bone drawn thinner). No loading figures; callus sizes are teaching shapes.
- **Overlaps fixed:** the tendon pattern "Achilles rupture" was removed because it took the Thompson test sentence from Stage 66; s62 to s70 still match.
- **Not shown (said on screen):** residual limb bones, skin, scar, blood supply, the real shape of orthoses, fascia and nerves of the pelvic floor.
- Checks: `check.cjs` on the seven (0 problems); `audit.cjs`: every control moves the picture except `problem` on the below-knee view (numbers only) and on the two above-knee views outside the phase where the fault shows (marked); sentences `s70.txt` (14 of 14).

## Stage 71: taping and dry needling (2026-11-08)

**Five concepts on a new shelf "Kinesiology · Taping and dry needling"** (202 in all): `ankle-taping`, `patellar-taping`, `kinesiology-tape`, `dry-needling-upper-trapezius`, `dry-needling-gluteal`. Rigid ankle tape is a new mode `tape` of `kineFoot.ts`; the rest are in the new `kineTaping.ts` (key `kine-taping`, modes `patella`, `kt`, `trap`, `glut`).

- **Plan change (decision, 8 Nov):** the plan said the atlas has no skin and that needle depth should be taken from published depths for small, medium and large builds. The atlas does have a skin shell for every region (`skin.glb`), so the skin-to-lung distance and the needle-to-sciatic-nerve distance are **measured on the atlas body**. The shell is thin (no fat) and is one body, so these figures are **not a safe-depth rule**, and no small, medium or large build is drawn: no sourced depths by build were found. The one published depth used is "a safe needling depth over the lungs may be as shallow as 10 to 20 mm".
- *Ankle taping:* three strips (stirrup, figure of eight, heel lock) drawn 10 to 15 mm outside the bones. Sourced: a summary in American Family Physician (tape loosens in about 10 minutes; little or no measurable support of the inverting ankle by 30 minutes; taping still prevented sprains, the suggested reason being better joint-position sense) and the Amsterdam UMC review abstract (tape restricts inversion and eversion when applied and loosens after standardised exercise). **The tape limit (15° rising to 35° over 30 minutes), the strip paths and which strip backs up which ligament are teaching values**; ATFL and CFL lengths are measured on the Z-Anatomy ligaments (as in the sprain view).
- *Patellar taping:* real knee bones, a drawn strip, none, untailored or tailored tape. Sourced: a BJSM review of 20 studies (tailored taping, adjusted for tilt, glide and spin: immediate pain reduction with a large effect, moderate evidence; untailored: small effect; tailored plus exercise beat exercise alone at 4 weeks, limited evidence; untailored plus exercise no benefit at 3 to 12 months; evaluation beyond the immediate term limited). The authors and year were not on the page read. **The medial glide (0 to 10 mm) is a teaching value.**
- *Kinesiology tape:* the tape is drawn on the skin over the quadriceps or hamstrings from the origin or the insertion. Sourced: the 2014 meta-analysis of 13 articles (limited potential to reduce pain, perhaps not clinically meaningful, no benefit over other treatments). **The effect on the muscle is not drawn and no stretch value is given** because no source for the taught rules (facilitation, inhibition, percentage stretch) was found.
- *Dry needling, upper trapezius:* skin, right lung and the upper trapezius from the atlas; entry point along the muscle, needle tilt and depth; the distance along the needle from the skin to the pleura is measured, with the muscle thickness along the same line. Sourced: APTA Orthopaedic Section paper (areas of increased pneumothorax risk; safe depth over the lungs may be as shallow as 10 to 20 mm; delayed symptoms) and the South African allied health regulation on needling the thorax (lung penetration must be avoided; intercostal muscles never needled; not both sides of the thorax). **Z-Anatomy names the upper fibres of the trapezius "ascending part"** (they lie at 1.42 to 1.57 m, neck to shoulder tip): the piece is chosen by that name and checked by position.
- *Dry needling, gluteal region:* skin, gluteus maximus, medius and piriformis and the sciatic nerve path (atlas `paths.json`, filled in every 3 mm); entry point across and down, depth; the closest approach of the needle to the nerve is measured. Nerve injury and the electrical sensation sign from the APTA paper. No safe distance is stated, and none is given on screen.
- **Scope of practice differs by country and state:** said on every needling view, in the clinical notes, and in the kinesiology tape view. The regulation quoted is a South African allied health regulation; it is not the physiotherapy regulator's, and the page was read only as a summary.
- **Not shown (said on screen):** build, fat, breathing, the other nerves and vessels, retinacula and skin in the knee view, the effect of tape on muscle, skin or fascia, the left side.
- Checks: `check.cjs` on the five (0 problems); `audit.cjs` (every control changes the readouts and, except the needle sliders and the tape direction which move a small object, the picture; `minutes` marked as needing a tape); sentences `s71.txt` (15 of 15); s62 to s70 still match; `ankle-sprain` and `wobble-board` still load.

## Stage 72: electrical stimulation (2026-11-08)

**Eight concepts on a new shelf "Kinesiology · Electrical stimulation"** (210 in all): `nerve-excitation`, `strength-duration-curve`, `nmes-parameters`, `electrode-current-density`, `tens-gate-control`, `interferential-current`, `gait-foot-drop-fes`, `estim-safety-zones`. New file `kineEstim.ts` (key `kine-estim`, modes `recruit`, `sd`, `nmes`, `electrode`, `tens`, `ifc`, `safety`); foot drop with a stimulator is a new gait variant `foot-drop-fes` in `kineBody.ts` (with a "Stimulator on" switch beside "Foot drop present").

- **Left out of this stage (decision, 8 Nov; say if she wants them as Stage 72a):** iontophoresis, EMG biofeedback (link to motor units), motor points on the quadriceps, and FES for shoulder subluxation after stroke. No sourced content was gathered for them and the stage was already large. The seated quadriceps shows pads drawn on the thigh, not measured motor points.
- *Nerve excitation:* a section through skin, fat and muscle with an electrode and a nerve bundle of 40 axons of four sizes. Sourced: McMaster lecture notes (large fibres are recruited before small ones; diameter changes the threshold directly and through the internodal length; electrode-fibre distance matters; in voluntary movement the order is reversed). **The threshold formula (0.05 x distance squared / diameter), the fibre sizes and the action potential values (rest -70, threshold -55, peak +30 mV) are teaching or textbook values, said on screen.**
- *Strength-duration curve:* Physiopedia: rheobase (normal about 2 to 18 mA) and chronaxie (below 1 ms innervated; denervated higher, no number), the curve steep and shifted to the right in complete denervation, with a kink in partial denervation. Curve drawn as I = rheobase x (1 + chronaxie / pulse width). **Innervated 5 mA and 0.3 ms are within the quoted ranges; partly denervated (8 mA, 3 ms) and denervated (14 mA, 30 ms) are teaching values.** A seated quadriceps extends the knee when the chosen pulse is above the curve.
- *NMES parameters:* sourced from one study (7 healthy adults): 100 Hz with 450 µs pulses and 3 s on and 3 s off gave 22% more peak torque than 60 Hz with 250 µs and 10 s on and 20 s off at the same current, which lost 31% and 50% of its torque by the tenth contraction. **The force curve (summed twitches with a 55 ms time constant, saturation, recruitment from the strength-duration curve, fatigue growing with the contractions and the frequency) is a teaching model.** No ramp value is given in the study.
- *Electrodes:* current density = current / area (exact); **the rule that the current reaches about half the electrode spacing, the field lines and the effect of fat are teaching drawings** (no source was fetched for them; electrotherapy.org pages could not be fetched except interferential).
- *TENS:* gate control drawing (teaching diagram). Settings from a university lecture handout whose table headings are misaligned (the low-rate column was inferred): conventional about 80 to 120 Hz, up to 150 µs, 5 to 35 mA; acupuncture-like about 1 to 20 Hz, 150 to 400 µs, up to 60 mA; gate control and beta-endorphin release listed as mechanisms. **The pain signal percentages are drawn values.**
- *Interferential:* electrotherapy.org: two medium-frequency currents (1 to 100 kHz), example 4000 and 3900 Hz giving a 100 Hz beat on 3950 Hz, beats of 1 to 150 Hz on modern machines, skin impedance about 3200 at 50 Hz against about 40 at 4000 Hz (units not stated), no proven special effect of the interference, evidence for pain relief, none that it beats exercise for strengthening. The sum of the two currents is computed exactly (f1 = carrier + beat/2, f2 = carrier - beat/2). The crossing zone is drawn on the real knee bones where the lines between four electrodes meet.
- *Foot drop with a stimulator:* from a review of FES for gait (MIT DSpace): common fibular nerve, heel switch, stimulation in swing and sometimes after heel strike, biphasic about 250 µs and 60 Hz, reported gait speed gains from about 12% to 27% in small studies, evidence does not clearly show it beats a passive AFO. **The size of the lift (ankle 3° below neutral in swing, hip and knee 6° more than the drop-free walker) is a teaching value.**
- *Safety zones:* from a university pain-service handout on TENS: pacemakers and implanted devices (avoid over or close to them), the abdomen in pregnancy (also acupuncture points at knee, hand or ankle), the carotid sinus, DVT or thrombophlebitis, broken skin (strongest rating), epilepsy (head, neck, shoulder), the chest wall in cardiovascular disease, and others. **The zones are approximate places on the atlas skin, drawn for illustration;** other devices and countries have their own lists.
- Every page says settings are teaching values and not a prescription.
- Checks: `check.cjs` on the eight and `gait-foot-drop` (0 problems); `audit.cjs` (controls that change only the numbers or the graph are marked); sentences `s72.txt` (20 of 20); s62 to s71 still match. The sd, nmes, tens, interferential, safety and foot drop views were screenshot-checked; the nerve excitation view was seen before the threshold constant was changed from 0.15 to 0.05 (to make axons fire at default) and rechecked by the audit only.

## Stage 72a: the four items left out of Stage 72 (2026-11-08)

**Four concepts added to the shelf "Kinesiology · Electrical stimulation"** (214 in all): `quadriceps-motor-points`, `emg-biofeedback`, `iontophoresis`, `fes-shoulder-subluxation`. New modes `motor`, `emg`, `ion`, `shoulder` in `kineEstim.ts`.

- *Motor points:* the seated thigh with dots on it (two in the rectus femoris, two in the vastus medialis, three in the vastus lateralis) and a movable pad; the current needed rises with the distance from a point and the knee extends only when the chosen current is above it. Sourced (Brookbush Institute article): a motor point is the place on the skin where a pulse evokes a twitch with the least current; the counts above; positions are given as distances along a line between landmarks and the vastus lateralis varies more than the vastus medialis. **The article gives no numbers (they are in drawings not available to me), and a PubMed study of a quadriceps motor point heat map could not be read (abstract blocked). So the positions of the dots, and the formula for the current needed (8 mA x (1 + (distance / 2.5 cm) squared)), are teaching values, said on screen.**
- *EMG biofeedback:* 24 motor units lit in order of size as the effort rises, a surface EMG bar with a target line, a weak muscle that can recruit only 40% of the units, and the knee extension drawn from the signal. Sourced: the Cochrane review protocol (what EMG biofeedback is; earlier reviews found no clear evidence of benefit; a Royal College of Physicians guideline reported no advantage over traditional therapy and withdrew its recommendation; the protocol has no results) and the McMaster notes already used in Stage 72 (small units first in voluntary movement). **The thresholds, sizes, the 40% figure and the equal drawing of force and signal are teaching values.** One paper found on EMG feedback (a 2021 neurofeedback system paper) was retracted and was not used.
- *Iontophoresis:* a section through skin, fat and muscle with a drug electrode and a dispersive pad. Sourced (a state hospital procedure, policy 41): usual dose 40 mA-min (10 minutes at 4 mA); lower current for sensitive people or sites; dispersive pad over a major muscle at least 6 inches from the drug electrode and proximal to it; leads connected for the polarity of the drug (negative drug: drug electrode on the black lead; positive drug: on the red lead); not over broken or damaged skin; contraindications (pacemakers, drug sensitivity, damaged or scar tissue, temporal or orbital regions); drugs listed: lidocaine HCl 4%, dexamethasone sodium phosphate 4%, acetic acid 2%. **The procedure does not give each drug's charge or the rule that like charges repel: these are standard chemistry, said on screen as teaching values (dexamethasone phosphate negative, acetate negative, lidocaine positive). The depth the ions reach is a schematic.** The dose arithmetic (mA x minutes) is exact.
- *Shoulder subluxation:* the real shoulder bones (shoulder joint file) with the humeral head moved down by a chosen amount (teaching start, 10 mm) and a gap measured from the model (6.1 mm) plus that displacement. Sourced: a 2015 systematic review of functional electrical stimulation for the upper arm after stroke (10 trials; six early trials, 213 people, reduction about 4.9 mm, 95% interval 3.3 to 6.6; two late trials no significant difference, low power; most follow-up found the benefit was not kept; supraspinatus and posterior deltoid; about 10 to 36 Hz, at least 5 days a week for 4 to 8 weeks; should not be used to reduce shoulder pain or improve arm function); the BestBETs summary (an earlier meta-analysis: early stimulation about 6.5 mm, late about 1.9 mm not significant; one 50-patient trial; national guidance that it should not be used on a routine basis; evidence sparse and dated). **The pads and the muscle shapes are approximate and drawn for illustration; the starting displacement is a teaching value; the "treatment stopped" state removes the whole effect (the review says most studies found it was not kept, one kept it at 6 weeks).**
- Every page says settings are teaching values and not a prescription.
- Checks: `check.cjs` on all twelve electrical stimulation concepts (0 problems); `audit.cjs` on the four new ones (the "target" of the EMG bar is marked numbers-only; the iontophoresis drug choice needs a different charge; the shoulder time and treatment choices need stimulation on); sentences `s72a.txt` (15 of 15); s62 to s72 still match. The four views were screenshot-checked, in more than one state.
- Not done: the left side; the vastus intermedius (not described in the source); a way to show real motor point positions; the late-stroke trials in detail.

## Stage 72b: fix for a pack that failed its checks (2026-11-08)

Stage 72 and 72a made the whole 3D lab show "This concept pack failed its checks": four concepts (`nerve-excitation`, `electrode-current-density`, `tens-gate-control`, `iontophoresis`) had the tier "synthetic", and the pack validator (`validatePack` in `core/conceptPack.ts`) accepts only "real" or "simplified". One bad concept hides the whole pack. They are now "simplified" (the pages already say these are drawings). The cause was Claude's: the test tools did not run `validatePack`. **From now on every stage is checked with `val.ts` (in the tools zip) before it is delivered.**

## Stage 73: physical agents (2026-11-08)

**Eight concepts added on a new shelf "Kinesiology · Physical agents"** (222 in all): `ultrasound-depth`, `ultrasound-beam`, `shortwave-diathermy`, `laser-photobiomodulation`, `heat-and-cold-depth`, `shockwave-therapy`, `hydrotherapy-buoyancy`, `nerve-conduction-study`. New file `core/kinePhysAgents.ts` (modes `usd`, `usb`, `swd`, `pbm`, `hc`, `swv`, `hyd`, `ncs`). Tiers: hydrotherapy and nerve conduction 'real' (rig measurements plus exact arithmetic); the rest 'simplified'. `val.cjs` reports issues 0.

- *Ultrasound depth:* half-value thickness at 1 and 3 MHz by tissue. Two sources disagree on muscle (9 and 3 mm in Physiopedia; 24.6 and 8 mm in a university handout), **so both tables are offered as a choice and neither is hidden**. Reflection at the muscle-bone boundary (about 35%) and air (99.9%) from the handout. The handout's bone value at 3 MHz looked wrong and was not used.
- *Ultrasound beam:* near field = D squared / 4 wavelengths and the far-field spread (exact physics, speed of sound 1540 m/s); non-uniformity ratio 4 to 6, hot spots 12 to 15 times, 2 ms pulses and duty cycles from Physiopedia and the handout. **The hot-spot drawing is a teaching drawing.**
- *Shortwave diathermy:* 27.12 MHz, fat about +15 °C, muscle +4 to 6 °C at 4 to 5 cm, 40 to 45 °C target, contraindications from a clinic page (no trial results given). **The split of the rise between capacitive and inductive methods is a teaching value.**
- *Laser / photobiomodulation:* from a 2025 finite-element simulation (not a trial): about 11% loss per mm, doses 0.38 to 9.37 J/cm2, 480 s at 15.62 mW/cm2 and 600 s at 3.10 mW/cm2. **The loss per wavelength (660, 780, 808 nm) is a teaching split; the dose arithmetic is exact.**
- *Heat and cold:* a study of 6 healthy men (1 kg ice bag, cooling at 1 and 2 cm below the fat; the deeper site cooled more slowly) and about 2 m/s of nerve velocity per degree (a second source says 1.7). **The curves come from a diffusion model (diffusivity 1.4e-7 m2/s, fat as extra distance, skin at 5 or 45 °C): teaching values.**
- *Shockwave:* a 2023 trial of 60 people with coccyx pain (radial better than focused and sham at 8 and 16 weeks; one trial of one condition). **The energy-against-depth shapes (focus about 40 mm, radial surface peak) are teaching shapes.**
- *Hydrotherapy:* percentage of body weight carried: about 10% at the neck (C7), 33% at the xiphoid, 50% at the ASIS (lecture notes); an 18-person study's full values were not seen. **Values between those levels are a straight line (teaching assumption).** Buoyancy and the pressure (density x gravity x depth) are exact; levels are placed on the rig.
- *Nerve conduction:* distance from the rig's arm; velocity = distance / difference in latency (exact). Criteria from a median nerve study (100 healthy, 64 carpal tunnel hands): distal motor latency 4.2 ms or more, sensory latency 3.6 ms or more, sensory velocity 40 m/s or less; skin kept at 32 to 34 °C. **The resting 3.4 ms and the 58 m/s are typical teaching values.**
- Every page says settings are teaching values and not a prescription.
- Checks: `check.cjs` on the eight (0 problems); `audit.cjs` (controls that change only the numbers are marked); sentences `s73.txt` (20 of 20); s62 to s72a still match; `val.cjs` issues 0.
- Not done: the left side; a measured ultrasound field; the full hydrotherapy study values; low-level laser trial evidence; the sensory nerve study.

## Maintenance after Stage 73: every concept plays; the gluteal needle (2026-11-08)

A check of the whole library (222 concepts) after Stage 73: `check.cjs --mid` on all of them (0 load errors, 0 page errors; `val.cjs` 0 issues for the three packs the lab loads) and a new play test, `play.cjs` (in the tools folder of the session: it compares the picture at the start with the picture after 0.7, 1.5 and 2.5 s of Play and says STILL when nothing moves). **26 concepts did not move when Play was pressed** (and 3 Stage 71 views moved too far, below). Each now plays something that teaches, and the controls work as before when paused:

- *Posture, plumb line (ideal):* postural sway, about 2 cm each way (teaching value); the other postures still play their deviation.
- *Newton's laws (second law):* the acceleration steps through 0, −3, +3 and +8 m/s².
- *Disc pressure in positions:* a tour of eight positions, 2.5 s each. *School bag:* the bag fills from 0 to 25% of body weight and empties. *Workstation:* the sitter slumps and sits up.
- *Static and dynamic work (isometric):* held still, then lifted 30° and lowered (concentric then eccentric).
- *Starting positions:* a tour of the eight positions, 2 s each. *Dermatomes:* the roots of the same limb in turn, 2 s each. *Knee osteoarthritis:* varus from 0 to 16° and back.
- *Function and rehabilitation (Stage 69):* rolling and sitting up steps 0 to 4; positioning tours the positions; the wheelchair ramp steepens to 16% (or the kerb rises to 12 cm); spinal cord levels in turn.
- *Stage 70:* the brace moment rises from 2 to 15 N·m; tendon and fracture healing run weeks 0 to 26.
- *Stage 71:* kinesiology tape is laid from its base to its end.
- *Stage 72 and 72a:* electrodes move apart from 4 to 16 cm; the safety zones one at a time; the motor point pad slides down the thigh; shoulder FES switches the stimulation on and the reduction builds up.
- *Stage 73:* the ultrasound transducer widens from 10 to 40 mm; shortwave power rises; the shockwave target moves deeper; the pool fills from 10 to 150 cm; in the nerve conduction study an orange impulse runs from the stimulating electrode to the muscle (slowed so it can be seen). The nerve conduction labels now point at the electrodes. Nothing else in Stage 73 was changed.

**Bug in the needling and patellar taping views (Stage 71):** the play time was used in seconds without a limit, so the needle grew by 60 mm every second (and the patellar glide by 8 mm) while the view played: after a few seconds the needle ran out of the body towards the hand. Play now goes in and out over 6 s. In the gluteal view the needle also now **stops at bone** (the ilium or femur, measured on the rig; a readout and a "Bone reached" label say so) and at the skin on the far side, the skin is found beside the gluteal cleft or between the thighs when the line misses it, and the "Sciatic nerve (nearest point)" label points at the nerve itself.

- Not changed: `heat-and-cold-depth` and `interferential-current` move only slightly when played (the colours and numbers change); the upper trapezius needle is small on screen. Three views have a label whose anchor is outside the picture (`knee-collateral-stress` quadriceps, `motion-types`, `hip-angles` tibia and patella): cosmetic, left as they were.
- Checks: `check.cjs --mid` on the 32 changed concepts (0 problems); `play.cjs` on them (all move); `val.cjs` 0 issues. No trigger words or sentence patterns were changed (one caption, the ideal posture's), so the s62 to s73 sentence lists are not affected.
## Stage 74: neuroanatomy and lesion localisation (2026-11-08)

**Eight concepts added on a new shelf "Kinesiology · Neuroanatomy and lesion localisation"** (230 in all): `cortex-body-map`, `cortical-areas`, `stroke-by-artery`, `spinal-tracts-crossing`, `incomplete-cord-syndromes`, `cranial-nerves`, `cerebellar-lesions`, `basal-ganglia-disorders`. New file `core/kineBrain.ts` (registry key `kine-brain`, modes `map`, `areas`, `stroke`, `tracts`, `cord`, `cn`, `cb`, `bg`). Tiers: cranial nerves and cerebellum 'real'; the rest 'simplified'. `val.cjs` reports issues 0. Built to stay out of the way of other edits: the new code is in its own file and the installer inserts a few lines into the shared files at fixed anchors instead of replacing them.

- **Real meshes:** the atlas already held a brain region (`atlas/v4/brain`: 331 structures: gyri by lobe, cerebellar lobules, caudate, putamen, globus pallidus, thalamus, internal capsule, brainstem, 74 arteries, cranial nerves and 19 brainstem nuclei). It is in the same world frame as the rig (front +z, up +y, right -x). Each view loads it from `kineBrain.ts` (the Z-Anatomy structure names; Brainder surfaces via Z-Anatomy, CC BY-SA, as already credited). **Not in the atlas, so drawn and labelled "drawn":** the spinal cord tracts and cord cross-section, the substantia nigra, the subthalamic nucleus and the nigrostriatal pathway. The brain has no model of the cord, so the two cord views are drawings.
- *Body map:* order of the map from an open neuroscience text (face most lateral; hand, arm, shoulder, trunk, hip; leg and toes in the midline fissure; area 4). **Teaching values:** the boundaries along the gyrus are equal steps of its length (hand and face drawn large) and the gyrus long axis is found by fitting a line to the mesh.
- *Cortical areas:* premotor (areas 6 and 8), supplementary motor area, Broca (areas 44 and 45) from the same text; aphasia types, neglect and hemianopia from a stroke study guide and a university page. **Teaching positions:** premotor, SMA and Wernicke are marked on the back half of the real gyri (the atlas does not mark the areas).
- *Stroke by artery:* ACA, MCA, PCA and lacunar syndromes from a stroke study guide and a university neurology page (the page itself gave only MCA and the dominant and non-dominant deficits). **Teaching map:** the territories are painted by position on each gyrus (medial and upper strip for the ACA, the side for the MCA, the occipital lobe and the underside of the temporal lobe for the PCA); the arteries are real and coloured by name.
- *Tracts:* where each tract crosses (pyramids; medulla after the gracile and cuneate nuclei; cord within one or two segments) from a university pathways page. **Drawn:** the levels, tubes and crossings are positioned to teach the sides, not to scale; signal dots stop at the lesion.
- *Cord syndromes:* part of the cord, findings and causes from a musculoskeletal wiki (central, anterior, Brown-Séquard, posterior). **Drawn:** the cross-section and lesion shapes; the strength of each tint is a teaching value (for example central cord arms 1.0 and legs 0.4).
- *Cranial nerves:* type, exit level, test and lesion sign for each nerve from a physiotherapy page (the page gives no exit for nerve II); nerves and nuclei are real; nuclei are drawn 2.4 times larger so they can be seen; the atlas has no nucleus mesh for I, II and V.
- *Cerebellum:* hemisphere signs on the same side (an educational summary and a neurology site); for vermis and flocculonodular lobe neither source states a side. The grouping of lobules is the standard one.
- *Basal ganglia:* Parkinson disease (substantia nigra), Huntington disease (striatum) and ballismus (subthalamic nucleus) from a neurology site and a clinical anatomy page; the opposite side for hemiballismus is standard teaching (the page names only the structure); no loss threshold for Parkinson disease is drawn (the page gives none).
- Every page says: a teaching view, not a diagnostic tool.
- Pattern notes: patterns were narrowed so they do not take sentences that belong to existing concepts (hypotonia, Parkinson's rigidity and tremor, chorea, limb ataxia); all earlier sentence files still match.
- Checks: `check.cjs` on the eight (0 problems); `audit.cjs` (its low-resolution comparison cannot see deep or small changes in these views and its context rule disabled the level control for the central cord, so those were checked by screenshots); `val.cjs` issues 0; `s74.txt` 30 of 30; s62 to s73 still match.
- Not done: tract meshes inside the brainstem (the atlas has only the pyramids and a few nuclei); a cord model; Wernicke area from the real atlas; lacunar sites in the pons; the posterior circulation and lateral medullary syndrome (not in the sources read); visual pathway lesions.
## Stage 74b: typo tolerance (2026-11-08)
- Matching (`core/conceptPack.ts`): when a sentence matches no concept as typed, each unknown word of 5 or more letters is changed to the one known word (from concept titles and trigger phrases) it is one change away from (two for words of 8 or more letters; same first letter; swapped neighbouring letters count as one change; no change when two known words are equally near), and the sentence is tried again. A sentence that already matches is never changed, so every earlier match stays the same. `presetValues` does the same when no preset matched as typed.
- Limits: only words that appear in a concept title or trigger can be corrected to; sentence patterns are not widened; the multi-part split (`segmentsOf`) still uses the sentence as typed.
## Stage 75: spine and joint conditions (2026-11-09)
**Eight concepts on a new shelf "Kinesiology · Spine and joint conditions"** (238 in all). Two new files, `core/kineSpineCond.ts` (key `kine-spine-cond`, modes `disc`, `sten`, `spondy`; the lumbar model) and `core/kineJointCond.ts` (key `kine-joint-cond`, modes `fai`, `wrist`, `fx`, `tendon`; the limb, hand, foot, shoulder and elbow models), and a new mode `pfj` in `core/kineKneeTorque.ts` (the Stage 57 knee; the three existing knee views are unchanged). No new model files and no change to `MODELS-LICENCE.txt`. The work was started in an earlier chat (six concepts) and finished here.
- *Disc herniation* (`disc-herniation`, real): level, type (paracentral, far lateral, large central), side and size; the root pressed turns red with its skin area, key muscle, reflex and stretch test. Sourced: Physiopedia lumbar radiculopathy; Berra et al. 2021; Physiotutors. **Drawn:** the dural sac, the roots and the bulge.
- *Spinal stenosis* (`spinal-stenosis`, real): central or foraminal, severity, seven postures. **Measured:** the L4-L5 foramen height on the posed bones (21 mm upright, about −7% bending backwards, +11% cycling bent forwards). **Teaching values:** the canal depth (15 mm), its change with posture, the posture angles, the flavum, the bulge and the spurs. Sourced: Inufusa et al. 1996 (foramen area +12% in flexion, −15% in extension); AAPM&R (neurogenic claudication); the canal size bands (Wikipedia: over 13 mm normal, 10 mm or less absolute).
- *Spondylolisthesis* (`spondylolisthesis`, real): isthmic at L5-S1 (L5 divided at the pars on the real bone), degenerative at L4-L5, pars defect only; slip in mm and %, Meyerding grade (Koslosky and Gendelberg 2020), foramen and spinous step measured. The pars cut 16 mm behind the L5 body is a teaching choice.
- *Hip impingement* (`hip-impingement`, real): normal, cam, pincer, mixed; flexion, adduction, internal rotation; the angle from the neck axis to the front-top rim is measured as the bones move. **Teaching values:** neck set to 15° anteversion (these bones measure about 0°), junction angle 36°, the bump, the lip and the labrum. Internal rotation before contact at 90° flexion: 30° normal (42° with no adduction), 0° with a marked cam. Sourced: FAI review 2022; alpha over about 55°, centre-edge over 39°.
- *Wrist fractures* (`wrist-fractures`, real): Colles, Smith, scaphoid waist or proximal pole; the radius is cut on the real bone and its joint-surface tilt measured (−10° palmar on the intact bones, usual about 11°; 32° dorsal in the Colles default). Sourced: StatPearls (Colles); WikiMSK (scaphoid blood supply). The reduction limits on screen (dorsal tilt under about 5°, shortening under 5 mm, step under 2 mm) were taken from StatPearls in the earlier chat and not re-read here. **Drawn:** the median nerve and the scaphoid artery.
- *Hip and ankle fractures* (`hip-ankle-fractures`, real): femoral neck (inside the capsule) or intertrochanteric; Weber A, B, C with the syndesmosis and deltoid ligament drawn. The ankle is turned 40° so the fibula faces the viewer; the break is drawn as a red line. **Teaching values:** shortening, external rotation and talar shift. Sourced: a hospital medicine article on proximal femoral fractures; Radiology Assistant (Weber and Lauge-Hansen).
- *Kneecap pain* (`patellofemoral-pain`, real, mode `pfj`): squat or sitting knee extension; the patellar tendon force from the Stage 57 torque and the measured extensor moment arm; the angle between the quadriceps line and the patellar tendon measured on the posed bones; patellofemoral force = tendon force × the sum of the two unit pulls (orange arrow) and a graph for both exercises. **Teaching simplification:** the patella as a frictionless pulley (the same force in both tendons). On this model a squat gives 0.05 × body weight at 30°, 0.84 at 60° and 1.96 at 90° (70 kg): lower than the published squat figures, because the Stage 57 squat is slow and static. Sourced on screen: Hart et al. 2022 (walking 0.9, stairs up 3.2, down 2.8, running 5.2; with kneecap pain 0.8, 2.5, 2.6, 4.1); Steinkamp et al. 1993.
- *Tendon problems* (`tendon-problems`, real): rotator cuff, Achilles, patellar, lateral elbow, with a position slider whose range follows the tendon (`rangeBy`). **Measured:** shoulder: the greater tubercle (highest bone point lateral to and outside the head) to the acromion, 16.7 mm by the side, closest at 65° of arm elevation (4.4 mm) with the 2 : 1 rule (Inman), opening again higher up; in people imaging puts the closest point near or above 90° (Lawrence et al. 2017), and this model leaves out the humerus turning outwards and the scapula tilting backwards (said on screen); McCreesh et al. 2017 (the space is not reliably smaller in painful shoulders). Achilles: the insertion and the back-top corner found on the calcaneus; the corner is 3.0 mm from the tendon's centre line at neutral and 0.3 mm at 25° dorsiflexion, so with a 5 mm thick tendon (teaching value) it presses in from about 10° (sourced: compression at end-range dorsiflexion in insertional tendinopathy; mid-portion 2 to 6 or 7 cm above the heel; WikiMSK, Running Physio; loads from the 2023 review: walking 2.7 to 3.95, running 4.15 to 7.71, exercises 0.41 to 7.3 × body weight). Patellar: extensor moment arm 65 mm straight, 57 mm at 90°; **the patella's turn is solved at each angle so the patellar tendon keeps its length with the knee straight** (with the fixed 65% share of the other knee views it stretched from 26 to 45 mm, which a tendon cannot); the Z-Anatomy tendon is short (26 mm). Lateral elbow: the lateral epicondyle found on the humerus; the tendon path past the wrist and the hand are drawings (path +10 mm at 50° wrist flexion). Sourced: Physiopedia (patellar), Ma and Wang 2020 and Cutts et al. 2019 (lateral elbow).
- **Sentences:** `s75.txt` (32 of 32); s62 to s74 still match. Of 2149 older trigger sentences three now open a Stage 75 view, on purpose: "patellofemoral pain" (was the Q-angle view), "Achilles tendinopathy" (was the heel drop) and "foraminal stenosis" (was Spurling's; neck wording still goes there). Spurling's and the heel drop gained an `avoid` for this; the hip impingement view steps aside for "impingement test" and the tendon view for shockwave, ultrasound, laser, needling and tape wording.
- **Fixes to the earlier chat's work:** two name clashes (`wristC`, `tendonC`) that stopped the pack building; the fracture labels now sit in the same shifted group as their bones; wider hip impingement camera.
- **Checks:** `val.cjs` issues 0; `check.cjs` on the eight (0 problems; the unlabelled words are those of the tendon or fracture not chosen); `audit.cjs` (the small deep changes it could not see, and the tendon slider, were checked by screenshot); type check of the changed files clean.
- **Found, not changed (outside this stage):** `kineFunction.ts` (Stage 69, spinal cord injury levels) calls `levelOf`, which is not defined: the colouring stops at the first spine or skull bone, so at C6 the skull and neck show red. Reported for approval.
- **Not done:** the left side; the patella's contact with the femur in the tendon view; real cuff tendon meshes (Z-Anatomy muscles are carried only in the whole-skeleton views); dynamic squat and landing forces.


## 2026-11-09 — Product renamed: MedVR is now Ossevia

- Every user-facing "MedVR" (titles, buttons, messages, emails, AI prompts, manifest, docs, comments) now reads "Ossevia"; "MedVR Study" is "Ossevia Study". Done by rename-ossevia.mjs.
- Reason: another company already trades as "MedVR" in medical XR training, and the product is browser 3D, not VR. "Ossevia" (os = bone, via = way) had no existing use in a web check; formal trademark search in Nigeria and South Africa (classes 9, 41, 42) to follow, Kyrova as backup.
- Kept on purpose so nothing breaks: code names (MedVRLab, StudentMedVR...), MEDVR_* settings, lower-case paths and addresses (/medvr, divinetech-medvr.onrender.com), the .medvr lesson file type and its "medvr-lesson" format tag, data tags such as MedVR-organ in tools/medvr, the medvr-mark icons, and the history above.
- Rule from now on: new user-facing text says Ossevia, never MedVR.
## Stage 75a: spinal cord injury colours (2026-11-09)
- Fault (from Stage 69): in the spinal cord injury view each bone was coloured by the first matching group above it, and the whole spine, the ribs and the skull hang from the pelvis in the skeleton, so they all took the pelvis level (L2) and showed red at every neck and chest level (at C6 the skull and neck were red). A fallback name, `levelOf`, was never defined and never reached.
- Fix (`core/kineFunction.ts`, `regionOf`): each bone takes the nearest group above it: its own vertebra (C1 to C7 = 1 to 7, T1 to T12 = 9 to 20, L1 to L5 = 21 to 25), the skull (0), an arm or leg part, or the pelvis. Ribs follow their thoracic level, the sternum T5, the shoulder blade and collarbone C5 (as before), the hand C8, the pelvis L2.
- Checked by screenshots at C4, C6, T12 and L4; `check.cjs` on `sci-levels`, `val.cjs` issues 0, `s69.txt` still matches.


## Stage 76: children's conditions (2026-11-09)

**Eight concepts on a new shelf "Kinesiology · Children's conditions"** (246 in all). Two new files: `core/kineChild.ts` (key `kine-child`, modes `cp`, `gmfcs`, `reflex`, `tort`, `brace`, on the atlas skeleton) and `core/kineChildJoint.ts` (key `kine-child-joint`, modes `hip` on the limb model and `club` on the foot model); Osgood-Schlatter is a new mode `osgood` of `core/kineKneeTorque.ts`. No new model files and no change to `MODELS-LICENCE.txt`.

- **Child proportions (`childShape` in kineChild.ts):** the adult rig is scaled so head height and sitting height are the stated shares of stature for the age: the skull, the legs and the arms are scaled about their joints, then the whole body to the stature. Sourced: sitting height / height 0.67 at birth, 0.57 at 4 years, 0.52–0.53 at 12 years (Argentine references 2017); head about a quarter of length at birth and about a seventh in adults (Montreal Children's Hospital). The ages between and the statures (approximate WHO medians) are interpolated: a teaching shape, said on screen ("scaled adult bones").
- *Cerebral palsy types* (`cerebral-palsy-types`): spastic hemiplegia, diplegia, quadriplegia, dyskinetic, ataxic; the limbs affected are coloured; the walking types reuse the gait variants (hemiplegic, scissor with extra knee bend, ataxic) beside a see-through typically developing child; quadriplegic and dyskinetic children sit in a supportive seat (drawing). Sourced: Physiopedia (spastic 70–80%, dyskinetic 10–20%, ataxic 5–10%), a classification review (topography). **Teaching:** the poses, the colours, the brain areas as usual teaching.
- *GMFCS* (`gmfcs-levels`): levels I–V in the five age bands, the child scaled to the middle of the band; walker, powered and pushed wheelchair, back cushion and seat are drawings. The general headings (6–12 years) are sourced (Palisano et al. 2007/2008, CanChild); the per-band descriptions are a short summary in our own words (the GMFCS E&R text itself is not copied).
- *Primitive reflexes* (`primitive-reflexes`): Moro, ATNR, palmar and plantar grasp, rooting, stepping, Galant on a newborn; age slider (the response fades over the usual range), "Persists" switch. Fingers are given pivots at the base of the proximal and middle phalanges for the grasp. Ages from a Lecturio summary, Wikipedia (after Futagi et al. 2012) and reflex timeline summaries; **sources vary and the screen says so**.
- *Torticollis* (`torticollis`): the sternocleidomastoid drawn from the mastoid tip (lowest point of the temporal bone behind the ear) to the manubrium and medial clavicle, all found on the bones; its length is measured in the torticollis posture and in the stretch. Sourced: POSNA study guide; APTA guideline (Kaplan et al. 2018) cited. **Teaching:** the size of the tilt (22°) and turn (25°) at full tightness, the stretch (35° and 60°).
- *Clubfoot and Ponseti* (`clubfoot-ponseti`): cavus, adductus, varus and equinus put on the real ankle, subtalar and midtarsal joints, then the six steps (untreated, first cast, abduction casts, full abduction, tenotomy and final cast, boots and bar). Measured: the talus in the mortise, the forefoot against the heel from above, the heel tilt under the talus. Sourced: the Ponseti method review (PMC6135620), a late-presenting series (PMC2664427). **Teaching:** the size of each deformity and correction; in boots and bar the whole leg is turned out 35° (the bar holds the foot about 70° out).
- *Perthes and SCFE* (`perthes-scfe`): the head and neck cut at a growth plate plane (0.25 × the head radius below the centre along the neck axis: teaching). Perthes: the dome flattens through the four Waldenström stages by lateral pillar group (A, B, C) and the head widens late; the lateral pillar height is measured (A 89%, C 35% at fragmentation). SCFE: the head stays in the socket while the neck and shaft move forward and up (up to 55% of the neck width) and turn out (30° plus 0.6 × hip flexion: the Drehmann sign, teaching); Klein's line is drawn along the top of the neck, parallel to its axis, and the head above it measured: 6 mm in a typical hip, 0.6 mm at 40%, missing the head from about 60%. Sources: Columbia, Orthopaedia and PMM pages (Perthes), Wikipedia and a PEM case (SCFE).
- *Osgood-Schlatter* (`osgood-schlatter`): the tendon pull on the tuberosity is the existing measured patellar tendon force (torque ÷ moment arm) in a squat or sitting extension; the apophysis (coloured by stage) and its growth plate are drawings. Ages and stages from StatPearls. In this mode the view keeps the knee where the squat puts it, so sitting extension stays in the frame.
- *Scoliosis bracing* (`scoliosis-bracing`): an adolescent of about 12 with the Stage 60 curve shape; brace shell and three pads; apex force 60 N with the two counter-forces from statics (inverse to their measured distances); in-brace correction 40% (**teaching**: Boston-type thoracic correction about four times the Milwaukee brace's 10%); the Cobb angle is measured on the posed vertebrae. BrAIST: 72% against 48%, 41% at 0–6 h, 90–93% at 13 h or more (values between 6 and 13 h on a straight line: teaching).
- **Sentences:** `s76.txt` (31 of 31); s62 to s75 still match; all 2225 older trigger sentences open the same view as at 75a. Two older concepts gained an `avoid`: `hip-ankle-fractures` (children's hip words) and `three-point-bracing` (scoliosis brace words).
- **Checks:** `val.cjs` issues 0; `check.cjs` on all eight and their main options, at rest and paused part-way (0 problems; the unlabelled words are general ones); `audit.cjs` (the controls that only act with another setting are marked; Osgood stage changes colour and the growth plate line); type check clean; `vite build` passes; screenshots of every view.
- **Found, not changed (outside this stage, reported for approval):** Stage 75's kneecap pain view (`patellofemoral-pain`) puts the knee off screen in sitting knee extension (its second question uses that setting). The same one-line framing used for Osgood-Schlatter would fix it.
- **Not done:** real child bones (not searched for in this stage; the adult atlas is scaled); the examiner's hands; the left side for the joint views; Perthes containment treatment; brace types other than a generic three-point brace.

## Stage 77: heart, lungs, circulation and lymphatics (2026-11-09)

**Eight concepts on a new shelf "Kinesiology · Heart, lungs and circulation"** (254 in all). One new file `core/kineCardio.ts` (key `kine-cardio`, modes `heart`, `lung`, `exhr`, `rehab`, `dvt`, `abi`, `lymph`, on the atlas body: rig bones, skin shells, thorax organs, right limb arteries and veins); the active cycle of breathing is a new mode `acbt` of `core/kineBreath.ts` (with the real atlas trachea and right bronchial tree). No new model files and no change to `MODELS-LICENCE.txt`.

- **Starting point:** an earlier chat had left an undelivered draft of `kineCardio.ts` and the `acbt` mode in the working folder (no pack entries, no sources, never tested). It was reviewed, tested and corrected here rather than rewritten.
- **Atlas finding (method note for later stages):** the Z-Anatomy skin and lung shells are wound inward, so a one-sided ray skips the near surface and stops on the far one (the "front" listening points first landed on the skin of the back). Every measuring probe in `kineCardio.ts` is two-sided (`probeMesh`). The skin of the back is its own piece (`spine/skin.glb`) and the side of the chest under the arm is part of the right upper-limb skin; the lung view loads both, and a mirrored copy of the arm skin (never drawn) finds the left side.
- *Heart auscultation* (`heart-auscultation`): aortic, pulmonic, Erb's point, tricuspid and mitral areas found on the bones (intercostal space between the front surfaces of two ribs, sternal border, midclavicular line from the clavicle) and put on the skin; the named valve shown and its distance measured; the leaflets flash at S1 and S2. **Measured, agrees with Last's:** aortic valve behind the left half of the sternum at the 3rd space (43 mm left of and 21 mm below the aortic area); pulmonary valve at the left 3rd space; tricuspid valve behind the sternum at the 4th space; mitral valve at the 4th space just left of the sternum (141 mm from the apex point). The atlas lacks the anterior mitral leaflet and one tricuspid leaflet (said on screen). Sourced: Kenhub; teaching sites (Qpercom, Charles University) for the 4th or 5th tricuspid space; Bates' Guide. **Teaching:** the beat timing and the size of the squeeze.
- *Lung auscultation* (`lung-auscultation`): seven points (above the clavicle, front upper and middle, side, back upper, middle and lower), each side; the lobe under the point is found by a line from the skin into the lung meshes: every point finds a lobe (front middle right = middle lobe; back upper = upper lobe; back middle and lower = lower lobes, agreeing with the oblique fissure from about T3). Effusion (the lower lobe pressed to a level, yellow) and consolidation are drawn. Sourced: lung surface-marking teaching notes, Bates' Guide. The side point is measured with the arm down (the screen says it is raised in practice).
- *Active cycle of breathing* (`active-cycle-breathing`): breathing control, deep breaths, long huff, short huff, cough; the equal pressure point drawn on the real airway, the mucus placed in small, segmental or central airways. Sourced: Royal Papworth, CUH, Leeds and Wolverhampton NHS leaflets; Pryor and Prasad 2008. **Teaching:** the lung volume of each part and the point's position for each volume (retuned in this stage so a long huff reaches the small airways, a short huff the central ones and a cough the main bronchi, as the sources describe).
- *Heart rate and blood pressure in exercise* (`exercise-heart-rate-bp`): treadmill walking or a static hold, age, beta-blocker; curves with the 250 mmHg line. Sourced: Tanaka et al. 2001 (208 − 0.7 × age); Sharman and LaGerche 2015 (about 10 ± 2 mmHg per MET; 250/115); Palatini 1988 (isometric effort raises diastolic too); Fletcher et al. 2013 (stopping criteria). **Teaching:** resting 70 beats/min and 120/80, the straight-line rise, the static-hold values, the beta-blocker effect, treadmill speed and grade.
- *Cardiac rehabilitation* (`cardiac-rehabilitation`): phases I, II, III to IV, target by the Karvonen formula, warning signs that stop the person. Sourced: rehabilitation prescription reviews (40–80% of the reserve; resting + 20–30 without a test; effort 11–14); Fletcher et al. 2013. **Teaching:** resting heart rate, walking speeds; phase names differ by country.
- *DVT and the Wells score* (`dvt-wells-score`): the real deep and superficial veins of the right leg; clot (drawn) from the soleal sinus to the iliac veins; Wells items, with calf swelling put on the skin and the girth measured 10 cm below the tibial tuberosity (39.3 cm, +4.0 cm with calf swelling); path of an embolus. Sourced: Wells et al. 2003 (modified score, 2 or more "likely"); WJES table; RCEM Learning (sites, Virchow). The draft's sensitivity and specificity figures and an "outpatients only" line had no source and were removed.
- *Ankle-brachial index* (`ankle-brachial-index`): lying on a couch, arm and ankle cuffs (the ankle cuff width from the ankle girth measured on the skin: 24.9 cm, so 10 cm), Doppler probes, femoral narrowing (the arteries below darken), stiff arteries, after walking. Sourced: Aboyans et al. 2012 (AHA) with the AFP summary. **Teaching:** the ankle pressure for each narrowing, 10% above the arm in health, the stiff-artery reading.
- *Lymphoedema and MLD* (`lymphatic-drainage`): node groups, watersheds (drawings), the right arm or leg swollen by ISL stage (girth measured on the skin), the five steps of drainage, with nodes present or removed. Sourced: ISL consensus 2003/2020; Ezzo et al. 2015 (Cochrane: a further 7.11% with compression bandaging); MD Anderson teaching transcripts and watershed notes. **Teaching:** node positions, watershed lines, stroke paths, the swelling for each stage.
- **Sentences:** `s77.txt` (35 of 35); s62 to s76 still match; all 2295 older trigger sentences open the same view as at Stage 76; the 85 new triggers open the new views. `breathing-exercises`, `contraction-types` and `static-dynamic-work` gained an `avoid` (active cycle and huff wording; blood pressure and heart rate wording). "Airway clearance positioning" stays with postural drainage.
- **Checks:** `val.cjs` issues 0; `check.cjs` on the eight and on the six existing breathing views (the shared `kineBreath.ts` changed), at rest and paused (0 problems); `audit.cjs` (numbers-only controls marked: ages, beta-blocker, arm pressures, after walking, Wells history and alternative diagnosis; the small objects (probe, tender dots, mucus) move a little in a wide view); type check clean; `vite build` passes; screenshots of every view.
- **Not done:** the sounds themselves; the left limbs (bones only); arm raised for the side lung point; a measured equal pressure point; the pericardium; other airway clearance devices (PEP, oscillating devices).

## Stage 78: skin, referred pain and exercise prescription (2026-11-09; the last stage)

**Six concepts on two new shelves** (260 in all): "Kinesiology · Skin and referred pain" (`pressure-injury-stages`, `burn-positioning`, `referred-pain`) and "Kinesiology · Exercise prescription" (`fitt-prescription`, `one-rm-loads`, `load-progression`). One new file `core/kineSkinRx.ts` (key `kine-skinrx`, modes `pi`, `burn`, `refer`, `fitt`, `rm`, `prog`). No new model files. **Stage 78 is the last content stage (owner, 9 Nov); only the release remains.**

- *Pressure injury stages* (`pressure-injury-stages`): sacrum, heel, occiput (lying on the back), greater trochanter (lying on the right side), ischial tuberosity (sitting); the site is the lowest vertex of that bone in the pose. A magnified block (drawn, not to scale) shows epidermis, dermis, fat, muscle and fascia, bone and the depth of each NPIAP stage (1, 2, 3, 4, unstageable with slough and eschar, deep tissue injury with dark muscle under purple skin). Sourced: NPIAP 2016 definitions. **Teaching:** layer thicknesses, wound width, colours. Links by wording to Stage 69's positioning view (which keeps the general pressure-point words; staging words come here).
- *Burn positioning* (`burn-positioning`): the position of comfort (neck flexed on a pillow, arms drawn in, elbows, hips and knees bent, ankles down) against the anti-contracture position (neck about 12° extension without a pillow, shoulders abducted 90° with 15° horizontal flexion, elbows straight, hips straight with about 12° abduction, knees straight, ankles 90°); the bones under the chosen burned area turn orange. Sourced: Burns & Trauma 2015 table and burn rehabilitation teaching summaries (sources give shoulder abduction 90° or 100–120°: said on screen). The hand's safe position is described, not posed.
- *Referred pain* (`referred-pain`): heart, diaphragm, gallbladder, kidney and ureter, appendix (early and late), pancreas, spleen; the real atlas organ drawn over the bones, and the referral area painted on the atlas skin shells from landmarks found on the bones (xiphoid, ASIS, McBurney's point a third of the way from the ASIS to the navel, T12 level, shoulder blades); front and back views. Sourced: Goodman and Snyder (patterns and red flags), Massachusetts Eye and Ear page. The left arm skin is a mirror of the atlas right arm. **Teaching:** the painted areas are approximate.
- *FITT* (`fitt-prescription`): walker on a treadmill; the week as seven columns (minutes, intensity colour), the target line, dumbbells on strength days; weekly minutes, MET-minutes and the WHO 2020 verdict (150–300 moderate or 75–150 vigorous; 1 vigorous minute = 2 moderate; strengthening on 2 or more days). **Teaching:** MET values of each walk (2.5, 4, 7), speeds.
- *Loads from the 1RM* (`one-rm-loads`): barbell curl; the 1RM from a test set by Epley or Brzycki; the goal range under **ACSM 2009 or ACSM 2026 (both offered, they disagree on loads for muscle size)**; the middle of the range is put on the bar as plates. Sourced: ACSM 2009 and 2026 position stands; Epley 1985 and Brzycki 1993. **Teaching:** bar 10 kg, plate sizes, the example repetitions; the 2026 summaries read give no separate endurance load (the 2009 values are shown, said on screen).
- *Progression* (`load-progression`): the load raised by 2–10% whenever the target is passed (ACSM 2009), drawn as plates and a curve over 12 weeks. **Teaching:** how often the target is passed.
- **A web page found while searching (a referred-pain encyclopaedia copy) contained text addressed to AI tools; it was ignored and not used as a source.**
- **Sentences:** `s78.txt` (29 of 29); s62 to s77 still match; all 2380 older trigger sentences open the same view as at Stage 77. `positioning-pressure-points` and `epley-manoeuvre` gained an `avoid` (staging words; the Epley formula).
- **Checks:** `val.cjs` issues 0; `check.cjs` on the six, at rest and paused (0 problems); `audit.cjs` (the appendix time slider needs the appendix; the 1RM formula is marked numbers-only; small objects such as the wound depth move little in a wide view); type check clean; `vite build` passes; screenshots of every view.
- **Not done:** real skin or soft tissue thickness at each site; the hand splint; burns of the trunk; sex differences in cardiac referral (said in words only); other exercises than the curl and walking.

## Stage 78a: shelves regrouped (2026-11-09)

The owner asked that concepts not all sit under Kinesiology and Biomechanics. **Only the shelf names (`theme`) change**; concepts, sentences, links and checks are unchanged. Done by a map at the end of `kinesiologyPack.ts`; the stroke pack's two shelves renamed in `strokeShoulderPack.ts`; the concept picker in `MedVRLab.jsx` now lists shelves by group (`SHELF_GROUPS`), in this order:

- **Anatomy:** Anatomy atlas (unchanged), Anatomy · Neuroanatomy (cortex body map, cortical areas, cranial nerves, spinal tracts), Anatomy · Nerves and dermatomes (nerve paths, dermatomes). Rule used: what is there goes with Anatomy; what goes wrong and how it is tested goes with Neurology.
- **Biomechanics** (unchanged) and **Kinesiology** (joints, muscles, gait, posture, assessment, special tests, musculoskeletal and spine conditions; the stroke pack's normal shoulder joins Kinesiology · Shoulder complex).
- **Neurology:** Stroke and the hemiplegic shoulder, Movement problems, Neurodynamics and entrapment, Vestibular, Lesion localisation.
- **Cardiorespiratory:** Breathing, Airway clearance (postural drainage, active cycle of breathing), Heart, lungs and circulation.
- **Electrophysical agents:** Electrical stimulation, Physical agents.
- **Clinical rehabilitation:** Joint mobilisation, Lifespan, Stretching, facilitation and traction, Function and rehabilitation, Prosthetics, orthotics and healing, Taping and dry needling, Children's conditions, Skin and referred pain, Exercise prescription.
- Checks: `val.cjs` issues 0; s62 to s78 all bad 0; type check clean; `vite build` passes.

## Stage 78b: Study pages name the new groups (2026-11-09)

The Study landing page, dashboard and subscription page still said "Anatomy, Physiology, Biomechanics and Kinesiology". Approved wording: the headline "Study your notes in 3D." followed by the seven groups (a shorter wording was rejected by the owner); the plan lists, dashboard line and FAQ list the seven groups (Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation); each says "Physiology and Dissection coming next" (owner's wording, 9 Nov; Dissection to be built this week). The landing page's "Physiology" subject card is replaced by a "Clinical" card (neurology, heart and lungs, rehabilitation). Subscriptions are unchanged: one plan per role gives every group (owner agreed 9 Nov to keep it so for now).

## Stage 79: notes open the right structures; bold underline on the tapped sentence (2026-11-09)

An upper limb anatomy note (written with Gemini) opened unrelated views: "tens" inside "extensor" and "Tenses" opened TENS (15 times), "power" inside "Powerful" opened work and power, "thr" inside "three" opened hip replacement precautions, "lever" inside "leverage" opened lever classes. Approved by the owner:
- Trigger words match whole words only. A plural ending is allowed on words of five letters or more ("levers", "pressure injuries"); short words take none ("tens" does not take "Tenses").
- Anatomy first: when a sentence opens a concept only through one general word (a single word under 9 letters, such as "lying") and it names structures, the lab shows those structures (tapping the sentence and the chip strip both).
- Two loose links narrowed: "stability" alone no longer opens centre of gravity (the triggers are "limit(s) of stability" and "postural stability"); "costoclavicular" opens nerve entrapment only as "costoclavicular space", "compression" or "syndrome" (not the costoclavicular ligament).
- The tapped sentence is marked with the same bold black underline as the other marks (3 px solid), not the dotted line.
- Checks: the note is kept as a permanent test (note79.txt with note79.ts: 154 sentences, bad 0); s79.txt added; every trigger of the library as a sentence and every sNN sentence (5,392) give the same view as before except the removed "stability" trigger; s62 to s79 all bad 0; `val.cjs` issues 0; `vite build` passes.

## Stage 80: the 3D no longer stops for good in Chrome (2026-11-09)

Chrome sometimes takes the graphics card back from a page ("WebGL context lost": low graphics memory, a driver reset, a hot laptop). The lab had no code for this, so the 3D froze or went black until the page was reloaded; after several times Chrome blocks 3D for the site. Approved by the owner:
- Recover by itself: the viewer reports the loss; the lab shows "3D is restarting…". When Chrome gives the card back (usually within a moment) the picture returns; if it does not within 2.5 s, the 3D starts afresh with the same view (concept, camera, settings; live sync carries on). More than three times in two minutes: a message says what to do instead of retrying again and again.
- Lighter load: the picture is drawn every frame only while something moves (a movement playing, the camera flying, nerve pulses, a touch, a change in the last 1.5 s); a still picture is drawn 4 times a second; nothing is drawn while the 3D is hidden. Sharpness capped at 1.5 times the screen's pixels (was 2).
- Memory: lines and points (outlines, loops, paths) and overlays are freed when the view changes, not only solid parts. Before: 264 → 307 → 350 graphics objects over three rounds of 40 view changes; now 221, 221, 221.
- Checks: in the test browser a forced context loss and restore brings the same view back, and the next view loads; still view 4 pictures a second; `val.cjs` issues 0; `vite build` passes.

## Stage 81: one Ossevia account, 2 devices, one at a time (2026-11-09)

The owner asked that an Ossevia account cannot be shared: two devices or two people must not use the same account at the same time. Approved:
- At most 2 devices per account (a device = one browser on one phone or computer; only a hash of its random id is kept). A third device is refused with the list of the 2 devices ("Chrome on Android, used today"); the person may remove one, at most once every 7 days. The platform admin can clear an account's devices at any time, by its email (`POST /api/subscription/ossevia/devices/reset`), for a lost or stolen phone.
- One at a time: the device that last opened the lab is the one in use. An open lab checks every 30 s (and when the tab comes back); when the other device has taken over, the lab is covered with "Ossevia is now open on your other device" and "Use it here". In a live lecture only the lab gives way, never the lecture.
- Applies to everyone using Ossevia 3D: personal plans, department and institution cover, pilots (live lectures for the lecturer, Prepare lectures, the student portal's Ossevia lab, Ossevia Study). Students following a lecturer's 3D in a live lecture are not checked (they do not open the lab themselves).
- Follows the same switch as the plans: always for Ossevia Study accounts; for Varsitor accounts only when MEDVR_ENFORCE=yes. Any fault lets the person in (a lecture never stops for a billing check). The platform admin is not limited.
- Tables `ossevia_devices` and `ossevia_device_holders` are made by the server itself on first use (no manual migration).
- Checks: the rules run against a real PostgreSQL 16 (third device refused; removal once per 7 days; "Use it here" back and forth; a removed device is told; three new devices at once cannot all get in; Study accounts kept apart; admin reset); `vite build` passes.

## Stage 82: less data (2026-11-09)

- Every phone downloaded 5.6 MB of the app in the background on its first visit (about 1.6 MB of data, compressed), including the 3D lessons (2.3 MB) and the lab's note readers, even students who only write exams. These now download only when the 3D lab is opened, and are then kept: 2.9 MB on the first visit (about 0.84 MB of data).
- The phone kept at most 120 3D model files; the library has about 150, so older ones were thrown out and downloaded again. Now 400.
- The old copy of the head and neck models (atlas/v10/head-neck, 3.8 MB) is removed: only the referred pain view still loaded its skin, and that file is the same in v11.
- Checks: every view of the library opened in the test browser with no missing file; `vite build` passes.

## Stage D0: Ossevia Dissection foundation (2026-11-09)

From the owner's "Ossevia Dissection — Copyright-Safe Build Plan" (8 Nov). Defaults taken (the owner did not answer): D0 then D1 upper limb; model credit "Adapted by DivineTech"; 10 self-test questions per region (D0, the engine demonstration, has 5).
- Engine (client/src/medvr/core/dissect.ts, builder key `dissect`): one region on the real Z-Anatomy models (skin, veins, nerves, arteries, muscles, fascia, bones, ligaments). The skin is opened in a window: dashed incision lines on the skin; Play cuts along them (red line) and folds the two flaps back onto the skin beside the window; a layer of fat (made by us from the skin shell, 3 mm under it) fades as it is cleaned; the deep fascia fades as it is opened; edge muscles turn see-through when reflected. Guided mode (one step at a time; Play does the step; an earlier step undoes it) and Free mode (each layer on or off). Identify: tap a structure (or choose it in "Light up") to light it, name it and tick it off (ticks stay on the device). Live lectures: the mode, step and lit structure are part of the shared view; students can still turn the model. Study: the same view, on its own.
- The viewer passes a tap to a model that names structures (BuiltAsset.pick) when there is no atlas.
- Region data (client/src/medvr/dissection/regions.ts): D0 region the cubital fossa, 6 steps (skin; superficial fascia; deep fascia; boundaries; contents; floor), identify lists, two clinical notes, one gap (bicipital aponeurosis, not in the models: text only). All text original, written from anatomical facts; concept `dissect-cubital-fossa` on a new shelf "Dissection" (after Anatomy).
- Words in a readout longer than one line now show as a paragraph under the label (the step's instruction and identify list), in every view.
- Source log client/src/medvr/dissection/SOURCES.csv; Credits and licences page (/credits, in Varsitor and Ossevia Study, linked from the Study menu) built from it.
- Licence check tools/licence-check.mjs (run before and after each install): client 427 packages, nothing GPL, AGPL, LGPL, SSPL or non-commercial shipped (lightningcss MPL-2.0 is a build tool only).
- Not done yet (clean-room steps 3 to 6): the facts and order were not checked against Last's or Cunningham 2018/1940 (not available to Claude), no similarity check against a digital copy, and the owner's anatomy review is pending. Disagreements list: none recorded yet.
- Checks: every step drawn in the test browser (incision, flaps, fat, fascia, muscles, contents, floor, Free mode, a tap ticks the median cubital vein); the lab checklist passes; s62 to sD0 all bad 0 (sD0: 4 sentences); every older sentence gives the same view as before; `val.cjs` issues 0; `vite build` passes.

## Stage D1: Dissection, upper limb I (2026-11-09)

Four regions on the D0 engine, each with original steps, identify lists, clinical notes and 10 self-test questions (40 in all), on the shelf "Dissection · Upper limb": pectoral region, breast and axilla (7 steps); scapular region (6); front of the arm (6); back of the arm (6).
- Engine: a window can sit on the trunk (a fixed upright axis) as well as on a limb (the axis through its bones), at any angle round it (front, back, side); the skin of several atlas folders is cut together (chest: thorax, abdomen and back skins); structures can be taken from other folders (pectoral and clavipectoral fascia, thoraco-acromial branches, ribs, sternum and intercostal muscles from the thorax); each fascia step opens only its own sheets; a muscle turned aside stays aside in the later steps; incision lines follow the skin nearest the axis (not the trunk beside a limb).
- Gaps (text only): the breast, the axillary lymph nodes, the skin nerves of the chest and back, the posterior cutaneous nerve of the arm.
- Sentences: dissection wording, "contents/walls of the axilla", "clavipectoral fascia", "quadrangular/triangular space", "front/back compartment of the arm" open the new views; a clinical sentence about the radial nerve in the spiral groove still opens the nerve view.
- Known limits: the skin models have gaps at the back of the shoulder and at the junction of arm and trunk, so small holes show there; the axilla is seen from the front through the opened pectoral region (turn and zoom the model to look in).
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in the test browser; every structure on the lists is in the model; the lab checklist passes for all five dissection views; s62 to sD1 all bad 0 (sD1: 7 sentences); every older sentence opens the same view as before; `val.cjs` issues 0; `vite build` passes.

## Stage 83: the explanation panel moves and resizes; Free mode in dissection plays (2026-11-09)

Owner's report: Free mode did not play and it was not clear how it differs from Guided mode; she asked that the explanation panel beside the 3D (caption, clinical note, questions, controls) can be dragged to the right or below.
- The explanation panel has a header ("⋮⋮ Explanation"): drag it and two drop areas light up on the lab (right, below); or press "Move below" / "Move to the right". A bar between the 3D and the panel resizes it (width 200 to 640 px on the right, height 140 to 520 px below; double-click for the usual size; arrow keys too). Below, the panel runs across the full width in two columns. Each person's own choice, kept on the device (localStorage "ossevia-explain-panel"); not sent to students. Phones and the lab beside the slides keep their one-column layout.
- Free mode in dissection: Play peels the layers away in order, about a second each (skin, fat, superficial veins and nerves, deep fascia, then the muscles turn see-through); Reset puts them back; a layer switched off stays away; Free mode starts with what Guided mode had already removed. The layer switches now sit right under the Mode choice and show only in Free mode; the Step choice shows only in Guided mode (new control option showWhen). One line under Mode says how the two differ.
- Checks: in the built Study app (test browser): the panel dragged to the right drop area, resized to 413 px and kept; "Move below" gives two columns; Free mode Play peels the fascia and then the muscles; no page errors; `val.cjs` issues 0; `vite build` passes.

## Stage D2: Dissection, upper limb II (2026-11-09)

Seven regions, each with original steps, identify lists, clinical notes and 10 self-test questions (70 in all): front of the forearm (6 steps), back of the forearm (6), palm (6), back of the hand (5) on the shelf "Dissection · Upper limb"; shoulder joint (7), elbow joint (6), wrist joint and carpal tunnel (6) on the new shelf "Dissection · Joints of the upper limb". The joints are opened by turning the muscles aside, then the capsule, to show the ligaments and the joint surfaces.
- Engine: a soft light from behind, so views of the back of the limb are not in shadow.
- Sentences open a dissection only when they speak of dissection or a whole compartment ("dissection of the palm", "posterior compartment of the forearm", "contents of the carpal tunnel", "capsule of the elbow joint"); names of single structures (snuffbox, palmar arch, thenar muscles, annular ligament...) keep opening the anatomy and clinical views as before.
- Known limits: small holes in the skin models on the back of the hand and wrist; the shoulder window opens part of the chest wall (the inside of the trunk shows dark).
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in the test browser; every structure on the lists is in the model; the lab checklist passes; s62 to sD2 all bad 0 (sD2: 7 sentences); every older sentence opens the same view as before; the upper limb note test bad 0; `val.cjs` issues 0; `vite build` passes.

## Stage D2a: dissection labels (2026-11-09)

Owner: the dissections should be labelled, with the option to hide the labels, and tapping a structure should show its name.
- Guided mode: every structure on the step's identify list is named on the model (up to 12), each label pointing at the part of the structure in the opened window (so the lines spread out). The lab's "Hide labels" button hides them, as in every view.
- Free mode: only what is tapped or lit is named (all the layers at once would bury the model).
- Tapping any structure (with the mouse or a finger) names it on the model, lights it, ticks it off, and shows "Tapped: name" in the explanation (this line stays even with labels hidden).
- Checks: front of the forearm (step 5) and cubital fossa (step 2) drawn with their labels in the test browser; no page errors.

## Stage D3: Dissection, lower limb I (2026-11-09)

Five regions on the shelf "Dissection · Lower limb", each with original steps, identify lists, clinical notes and 10 self-test questions (50 in all): front of the thigh and femoral triangle, with the adductor canal (6 steps); medial side of the thigh (6); gluteal region (6); back of the thigh (6); popliteal fossa (6).
- Clinical notes: varicose veins and bypass grafts (great saphenous vein), meralgia paraesthetica, femoral pulse, catheters and femoral hernia, groin strain, obturator nerve injury, buttock injections and the sciatic nerve, Trendelenburg sign, hamstring strain, common fibular nerve at the neck of the fibula (foot drop), Baker's cyst and popliteal aneurysm.
- Gaps (text only): inguinal ligament, femoral sheath and canal; the cluneal nerves; the skin branches of the posterior cutaneous nerve of the thigh.
- Known limits: the skin models have a large gap over the buttock and gaps near the groin, so the gluteal and medial thigh windows show holes before they are cut.
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in the test browser; every structure on the lists is in the model; the lab checklist passes; s62 to sD3 all bad 0 (sD3: 5 sentences); every older sentence opens the same view as before; `val.cjs` issues 0; `vite build` passes.

## Stage D3a: names point only at what can be seen; shoulder joint step corrected (2026-11-09)

Owner's report (shoulder joint dissection): the label "Subscapularis" pointed at a muscle that was not subscapularis. Cause: the name pointed at a point of subscapularis that lay behind coracobrachialis and the short head of biceps, so its line ended on those muscles (and in Free mode on pectoralis major); and step 5 asked to find subscapularis before the muscles over it were lifted.
- Every dissection name now points at a point of its structure that the camera can actually see from where it is (checked a few times a second as the model is turned). When a listed structure is hidden behind others from this side, its name is not drawn and the explanation says "Hidden from this side: ... turn the model, or press Play to lift what lies over it." (New viewer hook BuiltAsset.frame, called before each picture.)
- Shoulder joint, step 5 is now "lift coracobrachialis and the short head of biceps" (Play), then find subscapularis from the subscapular fossa across the front of the joint to the lesser tubercle, supraspinatus to the greater tubercle, the long head of biceps and the transverse humeral ligament. Step 6 lifts subscapularis and supraspinatus to show the capsule.
- Anatomy as modelled (Z-Anatomy): subscapularis runs from the subscapular fossa to the lesser tubercle of the humerus, directly in front of the capsule.
- Checks: shoulder joint step 5 drawn with subscapularis lit and named on it; lab checklist passes; `val.cjs` issues 0; `vite build` passes.

## Stage D3b: take off the skin (2026-11-09)

Owner: users should be able to take away the skin to see clearly, by clicking any segment; the lecturer's choice is shared, and a student can explore further (take off more skin) and later press Follow to return to the lecturer's view, as with other features.
- The skin outside the dissection window is kept as body segments: shoulder and arm, forearm, hand; buttock and thigh, leg, foot; chest, back, abdomen, hips and buttocks. Tapping the skin takes off that segment (the window's own flaps go with their segment); the structures underneath show at full depth (deep fascia until the step that opens it).
- A "Skin" control in both modes: "On (as dissected)" or "All taken off"; after taps its value is the list of segments taken off and the explanation says which ("Skin taken off: forearm, hand") and how to put it back. Reset of the view puts it back too.
- It is part of the shared view: the lecturer's taps go to the students; a student who taps or changes it leaves Follow as with any other change, and Follow brings back the lecturer's view. A tap keeps the step's progress (nothing already cut closes again). The viewer accepts a tap that returns a change of the view (BuiltAsset.pick may return { play }).
- Checks: front of the arm in the test browser: a tap on the arm skin takes off the shoulder and arm segment (the step's progress kept), "All taken off" removes the rest; the lab checklist passes; s62 to sD3 all bad 0; `vite build` passes.

## Stage D4: Dissection, lower limb II (2026-11-09)

Seven regions, each with original steps, identify lists, clinical notes and 10 self-test questions (70 in all). On the shelf "Dissection · Lower limb": front and lateral side of the leg (6 steps); back of the leg (6); top of the foot (6); sole of the foot, layer by layer (6). On a new shelf "Dissection · Joints of the lower limb": hip joint from the front (6); knee joint from the front (6); ankle joint from the front and the lateral side (6).
- Clinical notes: compartment syndrome of the leg, foot drop, eversion injury and the base of the 5th metatarsal, Achilles tendon rupture (Thompson test), deep vein thrombosis of the calf and the posterior tibial pulse, saphenous cut-down at the medial malleolus, dorsalis pedis pulse, plantar fasciitis, the iliofemoral ligament and fracture of the neck of the femur, backward dislocation of the hip, prepatellar bursitis and the infrapatellar nerve, the tibial collateral ligament and medial meniscus, anterior cruciate tear, inversion sprain of the ankle.
- Engine (dissect.ts): a foot region can be turned so the top or the sole of the foot faces the camera (`tilt: 'foot'`), with a light from below for the sole; a region can keep named deep structures that lie away from its window (`keep`: the cruciate ligaments and menisci of the knee, the medial ligaments of the ankle).
- Openings: only dissection or compartment wording opens these views ("posterior compartment of the leg", "dissection of the dorsum of the foot"); single structure names do not. "Back compartment" of the thigh now needs "of the thigh", so "posterior compartment of the leg" opens the leg, not the thigh.
- Gaps (text only): the quadriceps tendon and the patellar ligament are not separate structures in the model yet.
- Known limits: the foot skin is thin at the toes, and the hip window shows the groin gaps noted in D3.
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in the test browser; every structure on the lists is in the model; the lab checklist passes; s62 to sD4 all bad 0 (sD4: 7 sentences); every older sentence opens the same view as before; the note test (154 sentences) bad 0; `val.cjs` issues 0; `vite build` passes.

## Stage 83b: the 3D went blank when notes were opened (2026-11-10)

Owner's report: tapping a sentence in the notes no longer called up its 3D view; the 3D area was empty.
- Cause (from Stage 83): the 3D area sat inside an extra box only while the explanation was beside or below it. Opening the notes (or Hide controls, or a narrow screen) dropped that box, so the page built a new, empty 3D area while the 3D engine went on drawing into the old one, which was no longer on the screen. Every view called up after that was drawn where it could not be seen.
- Fix: the 3D area always stays in the same box; only the box's place in the layout changes.
- Checks: in the Study build, with pasted notes open the shoulder shows; tapping "roll" shows the roll of a joint surface and "biceps brachii" the elbow; Hide controls and Show controls keep the 3D; the explanation on the right and below still work; `vite build` passes.

## Stage D5: Dissection, the back (2026-11-10)

Four regions on a new shelf "Dissection · Back", each with original steps, identify lists, clinical notes and 10 self-test questions (40 in all): superficial and intermediate muscles (5 steps: trapezius, latissimus dorsi, levator scapulae, rhomboids, serratus posterior); deep muscles of the back (6: thoracolumbar fascia, erector spinae, then multifidus, semispinalis, rotatores, posterior rami, quadratus lumborum); back of the neck and the suboccipital triangle (5); vertebral canal, spinal cord and cauda equina (6).
- Clinical notes: latissimus dorsi flap, accessory nerve injury and the drooping shoulder, weak rhomboids, multifidus in low back pain and nerve blocks for facet joint pain, cervicogenic headache and the suboccipital muscles, lumbar puncture below the end of the cord, cauda equina syndrome.
- Engine: a step can now cut away the back of named structures with a flat cut plane between the window's heights (action `clip`; the viewer turns on local clipping). It is used to take off the laminae and spines (with their ligaments) and then to open the dura. It moves in as Play runs, and in Free mode follows the muscle layer.
- Names: Z-Anatomy calls the upper fibres of trapezius "ascending part" and the lower fibres "descending part". Our text uses the Terminologia Anatomica way round (descending = upper), so the engine swaps the two names for the dissection (the model is not changed). This also puts the right name on the trapezius parts in the scapular region (D1), where the text and the label were the wrong way round.
- Openings: only dissection wording opens these views ("dissection of the superficial back", "dissection of the vertebral canal", "dissection of the back of the neck"); "dissection of the back of the thigh" still opens the thigh.
- Gaps (text only): the skin nerves of the back; the greater occipital nerve and the occipital artery; semispinalis capitis; the skull and the vertebral artery in the suboccipital triangle; the epidural fat and venous plexus; the arachnoid and pia, the filum terminale and the dorsal root ganglia.
- Known limits: the long nerves of the trunk (intercostal and others) are left out of these views because they run out across the skin; a few of their ends still show at the edge of the canal view.
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in the test browser; every structure on the lists is in the model; s62 to sD5 all bad 0 (sD5: 10 sentences); every older sentence opens the same view as before; the note test (154 sentences) bad 0; `val.cjs` issues 0; `vite build` passes.

## Stage 84: Ossevia works without internet (2026-11-10)

Owner: the 3D lab should work when the internet is out, for students and for lecturers (with a projector); after 7 days it must tell the user to connect so the subscription can be tracked; it must work only on the account's registered devices and the downloaded lab must not be shareable with people who are not subscribed.
- Cause of "not working offline": the Ossevia Study site never switched on the service worker (only Varsitor did), so nothing was kept on the device; and the joint models (shoulder, knee, spine and others under /medvr/joints) were not covered by the saved-model rule even where it was on.
- Study now registers the service worker (a new version waits and is switched on when the person leaves the tab or is on a page other than the lab or a live lecture, never in the middle of the 3D lab).
- Build step: `medvr-offline.json` lists every model and the lab's scripts by region (written by vite.config.js from public/medvr), about 30 MB in all: the lab itself 5 MB, Upper limb 2.3, Lower limb 2.9, Chest 4.1, Abdomen 3.0, Pelvis (male) 1.0, Pelvis (female) 1.0, Spine and back 2.5, Head and neck 4.2, Brain 2.3, Joints and movement 1.4, Other 0.5.
- "Use without internet" page (/study/offline, also a button on the dashboard and in the lab's bottom strip): download everything or only the regions ticked, per-region Saved / Partly saved / Not saved with Remove, a progress bar, a Stop button, a check that there is room, and a request that the browser keeps the files. The files go into the two caches the service worker already reads (medvr-lab, medvr-models), so the lab opens and loads them with no network. Saved-model expiry is now 400 days (was 90) so a downloaded model never goes stale before the pass can be renewed.
- 7-day offline pass (lib/offlinePass.js): each time the server accepts this device (the plan and device check that already ran when the lab opens), the 7 days start again. It is kept per device (the device id) and per kind of sign-in, never outlasts the plan (limited to the days left on it), and counts as ended if the clock is put back. With no internet the lab's gate answers from the pass instead of "allowed": inside the 7 days the lab opens ("Offline use: N days left" in the strip, in amber from 2 days), after that, or on a device that never connected, a "Connect to the internet to continue" screen opens instead (notes stay safe). A server fault with internet still lets people in, as before.
- Registered devices and sharing: the pass and the saved files live only in this browser; the device must be one the server has accepted (at most 2 per account, stage 81); the files are not a downloadable file and the lab still needs the pass, so they are of no use to another person or device. This is how "cannot be shared with people who are not subscribed" is met: a copy of the browser files on another device still has no pass for it.
- Lecturers: the prepare-lecture lab (staff) follows the same pass. Live lectures need internet and are unchanged.
- If a lesson's models were not downloaded and there is no internet, a notice says so and points to the download page (instead of an empty 3D area).
- Not done: offline exam answers (exams still need the internet); the live lecture lab offline; the notes' "Make 3D ready" and other server features wait until online (said on the page). Server unchanged: the existing plan and device check is the tracking.
- Checks: in a real browser with the network switched off and the server calls failing: download everything (the lab 9 files, 142 models), open the lab and a dissection offline; pass 7 days left in the strip; pass put in the past gives the connect screen; back online the pass renews; only upper limb downloaded and a lower limb lesson opened offline gives the notice; `vite build` passes for both the main app and the study app.

## Stage 84b: smoother 3D turning, and phones pick up new versions sooner (2026-11-10)

Owner: in a dissection on the laptop the 3D turned once and kept turning where she did not want; the phone had not received any of the changes.
- Turning: the glide after a turn was counted in pictures, not seconds, and the dissection's check of which names are hidden behind other parts (fired at many rays, from Stage D3a, heavier with D5) stalled the picture while she turned. Slower pictures made the glide last much longer. Now the glide runs one step for each 1/60 s that has passed (at most 6; one step when waking from rest), so it stops in the same time on any machine; and the hidden-name check waits until the camera has been still for 0.15 s (at most every 0.8 s while moving, and never closer than 8 times its own cost). In the test page, the glide after a drag stopped within about 2 seconds.
- Updates: Varsitor's update watcher and Study's service worker now look for a new version every time the app comes back on screen (a phone unlocked, the app reopened) as well as every 10 minutes, and switch on a waiting version in the first 20 seconds after the app opens or returns, on a page that is not an exam, live lecture or lecture recording, with nobody typing (Study: not on the 3D lab). Exams and live lectures are protected as before.
- The "Update now" fallback, which clears the site's saved copy, no longer deletes the 3D models saved for use without internet (caches starting "medvr-").

## Stage 84c: the download retries and names what failed (2026-11-10)

Owner saw "6 files did not download" on the first try, with no way to tell which or why.
- Each file is now tried up to 3 times (short waits between), which covers a weak connection dropping single files.
- A reply that is a web page instead of the file (the site answering "not found" with its home page, e.g. a list from an older version) is counted as failed, not saved as if it were the script or model.
- The message names the first four files that still failed, so the cause can be seen; pressing the button again carries on with only those.

## Stage 85: the name is Ossevia, a new headline, and "Make 3D-ready" is switched off (2026-11-10)

Owner: drop "Study" from the name; headline about Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation; and asked whether "Make 3D-ready" is still needed (it is not: the lab links any note to 3D by itself, on the device, with no AI).
- Every name people see now says "Ossevia" (landing, sign-in, dashboard, lab strip, plan and billing, live lecture pages, offline page, Varsitor's links to it, the home-screen app name). The admin cost page still says "Ossevia Study (people with no institution)" to tell it from Varsitor's own customers. Code comments and internal names (StudyApp, /study, study mode) are unchanged.
- Landing headline: "The 3D lab for rehabilitation sciences." with the seven subjects as a line under it. Physiology and Dissection stay "coming next" where they were.
- "Make 3D-ready" is off, not deleted: one switch, MAKE_3D_READY in lib/prepareMode.js (false). Hidden: the button in lecturers' notes, the landing card, "Step 2" wording, the 10-a-month line in the Lecturer plan, the trial wording, the top-up box, two FAQ answers, the monthly-conversions line on both plan pages and the AI conversions / top-up card in the lecturer's billing page. Server routes, pricing config and saved links in old lesson files are untouched, so it can be brought back by changing the switch and the landing text.
- Lecturer price ($12) unchanged; it now covers live lectures, lesson files and the original-file download.

## Stage 86: new Ossevia logo, a ring (the O) with a cross inside (2026-11-10)

Owner asked for a new logo with a cross; chose option C of three. It replaces the cube-and-orbit mark: the letter O as a ring (teal, with a short gold arc) around a white cross, on the dark tile.
- Files: client/public/medvr-mark.svg (the landing, dashboard and plan pages, and the browser tab icon on the Ossevia site), medvr-mark-192.png and medvr-mark-512.png (home-screen icon and install). Varsitor's own icons are unchanged.
- Colours are teal, gold and white only. A red cross on white is the Red Cross emblem, protected in law in many countries, so red is not used.
- Not changed: the link-preview picture medvr-og.jpg (shown when the address is shared) still has the old look; it needs a new picture made from the lab.

## Stage 87: live lectures cannot cost more than the Lecturer plan brings in (2026-11-10)

Cost check (10 Nov 2026): the Student plan is profitable (no per-use cost; only a small download), but a Lecturer plan ($12 a month, about $9.58 on the yearly plan) could lose money on large or long live lectures, because students join free and nothing limited class size, video quality or hours. LiveKit bills by participant-minute (about $0.0005 above its included 150,000) and by video bandwidth ($0.12 a GB above 250 GB); both grow with the number of students.
- Most students in one lecture: 50 (STUDY_LIVE_MAX_STUDENTS on the server can change it). Student 51 sees "This lecture is full (50 students). Please ask your lecturer." Only people already inside are counted; the lecturer is not. Larger classes belong on an institution plan.
- Live hours a month on a paid Lecturer plan: 12 (was 20; STUDY_LIVE_HOURS_PER_MONTH changes it). Free trial stays 2. One lecture is still at most 4 hours.
- The lecturer's video is sent at 360p, 24 pictures a second, at most 0.5 Mbps, one quality only, and only while someone is watching (adaptive stream and dynacast). Students never send video. The lecturer can still turn the camera off from the control bar to save data for everyone.
- Admin costs page: a table of the 10 lecturers with the most live time this month (lectures, hours, participant-minutes, live cost); lecturers whose live cost passes $8 are marked "high".
- Checked: both sites build; server files pass a syntax check. Not run against a live LiveKit room or database from here: the first real lecture should be watched on the costs page.

## Stage 88: lecturer plans by class size, replacing the single $12 Lecturer plan on Ossevia (2026-11-10)

Owner: let lecturers have as many students as they pay for; plans by Study only / Study + live lectures, priced by students per lecture and live lectures; Study only stays at $10. (She did not answer the bundle and "what happens when out of hours" questions; assumed: no bundles, move up a plan; a lecture that is full refuses new students; a lecturer out of hours cannot start a new lecture.)
- Student stays $4 a month ($38 a year). New lecturer plans (lib/pricing.js, LECTURER_STUDY_PLANS), yearly is about 20% off:
  - Lecturer Study: $10 ($96 a year). No live lectures.
  - Lecturer Live 30: $19 ($182). Up to 30 students in a lecture, 8 live hours a month.
  - Lecturer Live 60: $49 ($470). 60 students, 10 hours.
  - Lecturer Live 120: $99 ($950). 120 students, 10 hours.
  - Larger classes: an institution plan or a quote.
- Pricing rule: a student in a live lecture costs about $0.06 an hour (LiveKit participant-minutes and video at 360p). Each Live plan, used to the full (students x hours x $0.06 = $14 / $36 / $72), still earns about 25% or more; typical use is well below the maximum, so typical margins are much higher.
- The limits come from the plan the lecturer pays for (best of their running paid plans): students per lecture, live hours a month, and "no live lectures" for Study. The free trial: 30 students, 2 live hours. The earlier single $12 "lecturer" plan and admin grants keep 50 students and 12 hours a month. This replaces the Stage 87 numbers (50 students, 12 hours, the STUDY_LIVE_MAX_STUDENTS and STUDY_LIVE_HOURS_PER_MONTH settings); STUDY_LIVE_TRIAL_HOURS still sets the trial hours.
- A lecturer on Study who tries to start a live lecture sees "Your plan does not include live lectures. Choose a Live plan..." with a link to the plan page; the dashboard shows hours left and the student limit.
- Checkout: an Ossevia lecturer sends the plan they chose (server defaults to Lecturer Study if none); the plan page has a radio list of the four lecturer plans. The landing page shows five plans (Student plus the four) and a new FAQ answer "Which lecturer plan do I need?".
- Not done: moving between plans is not prorated (a new plan is paid in full and both run; the live limits use the best one); Varsitor's own staff plans and institution plans are unchanged; the cost table from Stage 87 still shows live cost per lecturer so each plan's margin can be watched.

## Stage 89: link previews say Ossevia, and live lecture links get a card like meeting links (2026-11-10)

Owner: the preview shown when the Ossevia address is shared must be smooth and say Ossevia, not MedVR, "just like Varsitor meeting" (the card a /meet/ link shows).
- The Ossevia address now shares as "Ossevia: the 3D lab for rehabilitation sciences" with a new picture (public/ossevia-og.jpg: the ring-and-cross logo, the name, the seven subjects). The home-screen label on phones is "Ossevia". The picture has a new file name so WhatsApp and others fetch it again instead of showing the old cached MedVR card (they may still show the old card for a while for links already shared).
- A live lecture link (/live/CODE) now has a preview card of its own, built like the meeting one: a Vercel function (client/api/share-live.js) answers WhatsApp, Telegram, Facebook, LinkedIn and similar crawlers (vercel.json rewrite by user agent) with the lecture's title and "Hosted by <lecturer>", a "Live lecture / Join on Ossevia" picture (public/ossevia-live-og.jpg), or "This lecture has ended" afterwards. People still get the normal app. The server gives the function only the title, the lecturer's name and whether it ended (GET /api/share/live/:code, public, always 200).
- The address itself (divinetech-medvr.vercel.app) cannot be changed from code. In Vercel the project can be renamed (Settings, General) or a domain such as ossevia.com added (Settings, Domains); then set VITE_SITE_URL on the Study project to the new address so the preview tags point to it.

## Stage 90: the costs page explains what its numbers mean (2026-11-10)

Owner checked the Institutions table (DUFUHS 1,090 meeting minutes = $0.55, CHURCH 527 = $0.26): the sums are right (minutes x $0.0005, components added unrounded, so a row can look one cent off its parts).
- The summary now says how much of LiveKit's included 150,000 participant-minutes has been used (as a percentage), and a short note says how to read the table: the Cost columns price every minute at the per-minute rate (what each institution uses, in fair proportion); the real LiveKit bill is the plan fee until the included minutes run out; an exempt institution has no income, so its margin is minus its cost.

## Stage 91 — Sharper link-preview pictures
- WhatsApp showed the logo as a small, blurry, left-cropped thumbnail because the old picture had the logo at the left edge. WhatsApp cuts a square from the middle of the picture for its small card.
- New pictures (ossevia-og-v2.jpg, ossevia-live-og-v2.jpg) keep the logo, name and tagline inside the middle 600 px of a 1200x630 card, so a square crop loses nothing. The logo is much larger.
- New file names, so WhatsApp and other apps fetch the picture fresh. Apps also remember a preview per link: test with a new form of the link, for example adding ?v=2.

## Stage 92 — Free-trial count for the platform admin
- New read-only card "Free trials of Ossevia" at the top of the platform admin's Ossevia access tab. Route: GET /platform-admin/trials.
- It counts person entitlements marked 'trial': running now (students and lecturers), ending within 3 days, paused (an institution or department covers the person, so the clock waits), started in the last 7 days, and ended (with how many of those now have a paid or granted plan).
- Varsitor itself has no free trial in the code, so the card says so and counts only Ossevia.
- Changes no data and no rules.

## Stage 93 — Ossevia validation study: apply, consent and access
- One link (the Ossevia address plus /research) for people invited to the validation study. They sign in with an Ossevia lecturer account (email confirmed), pass the eligibility questions, read the study information, give consent, fill in a short background form, and apply.
- Eligibility follows the proposal: teaches anatomy, kinesiology or biomechanics, or clinical rehabilitation now or within the past 12 months; at least 2 years of teaching; did not build Ossevia content and is not under the study leader; has a phone or laptop; is 18 or older. Experts also give a qualification. People who fail see the reasons in plain words and nothing about them is kept; only an anonymous count.
- Consent: six required boxes and one optional (recording interviews). Each application keeps the consent version, the boxes ticked and the time.
- Each applicant gets a research code (E or L for expert or lecturer, a group letter, a number, for example LB-07).
- Platform admin gets a "Research study" tab: counts, applicants, Approve (one or everyone waiting), Add days, Close. Approving opens Ossevia free of charge for the chosen number of days, counted from approval, and it closes by itself when they end. A person can leave the study from the same page, which closes access at once.
- Access is an ordinary "granted" entitlement: experts get the 3D lab only; lecturers also get live lectures with the Lecturer Live 30 limits (30 students, 8 hours a month), which caps the live cost per lecturer at about USD 15.
- Only lecturer accounts can apply. Nothing changes for anyone else.
- Next: stage 94 adds the questionnaires (SUS, acceptance, session log, expert rating, student survey) beside the 3D work; stage 95 adds the Excel download and the de-identified export.

## Stage 93b: study access opens automatically, with an email

- Passing eligibility and consent now opens Ossevia at once for the default number of days (30 unless changed). The platform admin no longer has to approve each person.
- The Research study tab has a switch "Open Ossevia automatically for new people" and a "days given" box. Switching it off puts new people back into a waiting list. Add days and Close still work for anyone.
- When access opens, the person gets an email with their research code and dates (soft fail: if the mail server is not set up, access still opens and the tab shows "email not sent").
- Questionnaires (Stage 94) will let people save and come back later to finish.

## Stage 94: study questionnaires online, phases and per-person switches

- Questionnaires run online in a second tab (`/research/forms`). Answers save by themselves and people can come back to finish. A sent form is locked.
- Phase 1 (experts): content rating of items the platform admin lists (accuracy, relevance, clarity, error flag, comment). Phase 2 (lecturers): SUS (Brooke wording, "the system" means Ossevia) and the acceptance questionnaire. Phase 3: teaching session log, repeatable, plus an anonymous student survey link per lecturer (`/research/student/<research code>`).
- The task record sheet, technical check and observation checklist are research-team forms and are not in the app.
- Phase 1 and Phase 2 stay separate groups. Experts can move to Phase 3 only (tagged "Phase 1 then 3"); lecturers can be in Phase 2 or 3.
- Per person the platform admin can switch live lectures (plan Lecturer Live 30 versus the 3D lab only) and the questionnaires on or off. The 3D lab itself is controlled by opening or closing access.
- Tables: research_responses (one row per person per form, draft or submitted) and research_student_responses (anonymous). Stage 95 will export these to Excel.

## Stage 94b: study team and ethics details, editable by the platform admin

- The intro page, the information sheet and the approval email now show the principal investigator, co-investigator(s) with institutions, the ethics committee and a contact email and phone.
- The platform admin edits all of it in the Research study tab ("Study team and contacts"). The starting text is Dr Martins Nweke (PI), Professor Sam Ibeneme (co-investigator), DUFUHS ethics committee, contact nwekemc@dufuhs.edu.ng.
- While the ethics approval number is empty, participants are told "Approval is pending" and the tab shows a warning. The old line "the committee that approved it" was removed because approval is not confirmed.

## Stage 95: Excel download of the study results

- Research study tab has two downloads: the full workbook (names and emails, for the research team) and a de-identified workbook for the independent analyst (research codes only; no names, emails, institutions, countries or exact access dates).
- Sheets: Summary, Participants, SUS (score worked out), Acceptance (construct means), Expert ratings, Content validity (I-CVI per item and criterion, per group for relevance, S-CVI/Ave), Session logs, Student survey. Only sent answers are included; drafts are counted in the Summary.
- Free text is not redacted; the analyst is told to check it.

## Stage 96: research team forms (task record, observer checklist, technical check)

- The platform admin adds moderators, observers and testers by email in the Research study tab. They sign in with an ordinary Ossevia account using that email (verified) at `/research/team`.
- They see research codes and groups only, never participants' names or emails. Each row saves as it is typed.
- Task record: 8 tasks per lecturer, success, seconds, errors, help asked, ease 1 to 7, notes. Observer checklist: one or more observed sessions per lecturer, free text. Technical check: one row per device profile and connection, not tied to a participant.
- The Excel download gains Task record, Task summary (flags a task as an issue when more than 3 lecturers had a problem), Observer checklist and Technical check sheets. The analyst version leaves out who entered each row.
- Participants never see these forms. Tables: research_team and research_team_records.

## Stage 97: medical imaging, a virtual X-ray room and CT and MRI slices (owner, 11 Nov)

- New shelves "Imaging · X-ray" and "Imaging · CT and MRI": **12 concepts** (300 in the kinesiology pack). X-ray: `xray-chest`, `xray-pelvis-hip`, `xray-lumbar-spine`, `xray-shoulder`, `xray-wrist`, `xray-knee-ankle`, `xray-fracture-healing`. CT and MRI: `ct-mri-planes`, `mri-knee`, `mri-lumbar-spine`, `ct-mri-brain`, `mri-soft-tissue-injury`.
- New files: `core/xrayFilm.ts` (the picture maker), `core/kineImaging.ts` (key `kine-imaging`, the X-ray room), `core/kineSlice.ts` (key `kine-slice`, the slices). No new model files: the atlas skeleton, skin, lungs, airway, heart, muscles, ligaments, discs, vessels, nerves, organs, the brain (v4) and the head (v11) are used as they are.
- **How the X-ray is made**: in software, not with a second graphics context (works on the same phones, and can be tested without a browser). Each bone is projected through a point source onto the detector twice (as it is, and shrunk 1.8 mm inwards, 0.8 mm for small bones) to get the path through the cortex and through the cancellous bone; lungs and airway take away soft tissue; the soft tissue comes from the body outline rebuilt in 1 cm slices from all the skin pieces (the atlas skin is in open pieces; a limb seen on its own uses its own skin). Attenuation values are typical (cm⁻¹: soft 0.2, cortex 0.5, cancellous 0.27, lung 0.055). Divergence gives the real magnification (SID ÷ SOD). Lung vessel markings are a drawn branching pattern, not anatomy. Scatter, grid and detector response are not modelled. Said on screen: a teaching model, not a patient film.
- **Views and faults**: chest PA/AP/lateral, AP pelvis and frog-leg, AP and lateral lumbar spine, AP/Grashey/scapular Y shoulder, PA/lateral/oblique/scaphoid wrist, AP/lateral knee, AP/mortise/lateral ankle, AP/lateral tibia. Patient turned, beam angle, distance, exposure, feet turned in or out. Measured on the picture: cardiothoracic ratio, clavicle ends against the spinous process, iliac wing widths, femoral neck foreshortening, L3 end plate (single line or oval), spinous process off centre, beam to the glenoid face, scaphoid length, radius and ulna superimposition, condyle superimposition, knee joint spaces, the ankle lateral gutter.
- **Findings (normal versus abnormal, "Compare with normal" side by side)**, all drawn into the model: enlarged heart, right middle and lower lobe pneumonia (the silhouette sign), right pneumothorax, left pleural effusion; femoral neck fracture, posterior hip dislocation; L1 wedge fracture, L5 spondylolisthesis; anterior shoulder dislocation; scaphoid waist fracture; medial knee osteoarthritis; Weber B fracture. Fractures are real cuts through the bone (closed pieces, capped at the cut).
- **Reading a fracture** (`xray-fracture-healing`, owner request): tibial shaft fracture, transverse, oblique, spiral or comminuted with a butterfly piece; displacement, angulation and shortening sliders; the readouts describe it as a report would and give the reading order (alignment, bone, cartilage and joints, soft tissue). **Healing**: just broken, 2 weeks (line wider, soft callus not seen), 6 weeks (fluffy hard callus), 3 months (bridging, line fading), a year (remodelled). The callus is a ring of woven bone on the film and in 3D; tapping it names it.
- **Slices**: the region is cut by an axial, sagittal or coronal plane; the cut is filled tissue by tissue and shown as CT (soft-tissue, bone and brain windows), MRI (T1, T2, FLAIR, diffusion) or in anatomy colours; fat is what the model leaves empty inside the skin. Shown the way scans are read (axial from the feet, the patient's right on the viewer's left; coronal from the front; sagittal with the front on the left). Regions: knee, lumbar spine, chest, hips, shoulder, wrist (carpal tunnel), head and brain, thigh. Greys are teaching values by tissue (Hounsfield values and the usual T1/T2 description), not a scanner simulation.
- **Brain**: the atlas gyri are solid, so their outer 2.5 mm is shown as cortex and the inside as white matter; empty places deeper than 22 mm from the skull are white matter (the atlas has no piece for it); the space round the brain and in the sulci within 9 mm is CSF; the ventricles are filled shells. Findings: left MCA infarct, right basal ganglia haemorrhage, left extradural (lens) and right subdural (crescent) haematoma, multiple sclerosis plaques. Soft tissue: ACL tear, medial meniscus tear, knee effusion, L4-L5 herniation and dark disc, right lower lobe consolidation, supraspinatus tear, hamstring strain.
- **Study without notes** (owner request): a switch on every imaging concept hides the finding's name, what to look for and the measures (the picture shows "What do you see?"); tapping still names structures.
- Tap any shadow or any part of a slice to name it; the structure lights up in 3D.
- Triggers were checked: every old sentence opens the same concept as before (2,594 sentences); "callus" alone still opens `fracture-healing`.
- **Next (stage 98, needs the owner)**: real images beside the 3D, from openly licensed sources (to be listed with links for the owner to download) and the owner's own films with consent and identifiers removed. Radiopaedia cases are mostly CC BY-NC-SA and need permission for a paid platform.

## Stage 98: phones pick up new versions; every imaging finding visible and pointed at (owner, 12 Nov)
- **Why**: the owner's phone kept showing the old 3D lab shelves after Stage 97 while the laptop had the new ones, and she asked whether the chest X-ray's "left pleural effusion" really showed it. It did not, and a check of all 27 imaging findings found 9 more that could not be seen or did not change the picture at all.
- **Phones (cause)**: Vercel built every stage correctly. When the app is hidden, the waiting version is switched on and the page asked to reload; a phone freezes a hidden page, so that reload could be lost. The old page stayed in front with the new version installed underneath it, and the app then believed it was up to date, so it never reloaded (a full close of the app, or `/reset-cache.html`, was the only way out).
- **Phones (fix)**: each build stamps an id into the code and writes the same id to `/version.json` (`vite.config.js`, `src/lib/appVersion.js`; the file is not pre-cached). A page compares the two when it opens and whenever it comes back on the screen. If the server's is newer: on a page other than an exam, a lecture (Varsitor) or the 3D lab and a live lecture (Ossevia Study), with nobody typing, the newest version loads at once; otherwise a bar offers it ("A new version of Ossevia is ready", now also in the Study lab). At most one such reload per two minutes per tab, so a half-published server cannot loop a page. The 3D models and lab saved for use without internet (`medvr-*` caches), sign-ins and saved answers are kept. Varsitor also loads the new version as soon as the person moves to another page.
- **Version stamp**: the 3D lab header shows when this version was built ("v. 12 Nov, 07:52", in the viewer's own time; the full id on hover), so a phone that is behind can be spotted at a glance.
- **X-ray findings** (each checked side by side with the normal picture, large):
  - Chest picture: the lung fields were mid-grey (the darkest greys now go black at 42% instead of 30%), so changes in the lungs barely showed. Pleural effusion: the left lung was raised 5.5 cm only at its deepest point, behind the diaphragm, which a PA film sees through the abdomen; now the fluid fills the lowest third of the left chest and climbs the side wall in a curve (the meniscus). Lower and middle lobe pneumonia and the enlarged heart now stand out against the darker lungs.
  - Lower leg: the "just broken" tibia had no gap (0 mm): now 2.5 mm (3.5 mm at 2 weeks, 1.5 mm at 6 weeks), on a finer picture (0.6 mm pixels, was 0.95) with more contrast. The Compare view's normal picture had no tibia at all (it stayed hidden after the broken picture was made): fixed.
  - Wrist: the scaphoid waist fracture moved 1 mm almost along the beam, which only shifted its outline; now the far piece is pushed 2 mm in the direction that opens the waist as a dark line on the scaphoid view (found by trying each direction on the picture). Finer picture (0.47 mm pixels) and more contrast.
  - Ankle: the Weber B fibula gap now opens 2.4 mm along the oblique line and the distal piece moves 2.5 mm outward; finer picture and more contrast.
  - Knee: the joint-space measure compared the single lowest femur point with the single highest tibia point, which the plateau rims and the tibial spine upset (a normal knee read 0.2 mm medially, 8.0 mm laterally). Now rays up to the femur and down to the tibia at 9 places across each compartment, front to back; the narrowest gap the beam sees at each place, and the middle value: normal knee 2.6 mm medial, 6.7 mm lateral (measured on these bones). The osteoarthritis knee also had a 2 mm lift that closed the lateral side (6.7 to 1.5 mm); now a 3.5° varus tilt only: medial 0.7 mm, lateral 8.1 mm.
  - Large Compare view: two wide pictures side by side (the pelvis) are made smaller so both fit.
- **Labels point at the finding**: the red finding label pointed at the edge of the film (and the green "Normal" at the space above it). Now it points at the finding itself on the picture: the effusion's meniscus, the consolidated lobe, the air of the pneumothorax, the left heart border, the femoral neck fracture line, the dislocated head, the front of the wedged L1, L5 over S1, the medial knee joint space, the scaphoid waist, the fibula fracture, the tibial fracture line. "Normal" points into the normal picture. With "Study without notes" on, it stays at the foot of the picture.
- **CT and MRI findings**: each slice pixel shows the tissue that ranks highest there, and fluid ranks below ligament, tendon and meniscus. So the torn ACL (turned to fluid), the meniscus tear and the cuff tear (fluid inside them) never showed on any slice, and the ACL prediction question revealed an unchanged knee. A finding can now be drawn on top of the structure it lies in (`over`, limited to soft tissues). Torn ACL: swollen and bright on T2 with a fluid gap across its middle. Cuff tear: placed at the outer end of the model's own supraspinatus (the old fixed point lay above the deltoid) and only over tendon and muscle. Consolidation: the lobe is drawn over the lung's air (a whole-lung outline had covered it). L4-L5 herniation: 5 mm right of the midline and 11 mm wide, so the midline slice cuts it (it ended exactly at the midline); its preset opens 5 mm to the right. Cuff tear preset opens 10 mm in front, where it shows. The finding label points at the finding when it lies within 12 mm of the slice (the MS label at the nearest plaque).
- Checked: `check.cjs` on the 12 imaging concepts gives the same lists as Stage 97 and no page errors; the trigger corpus (2,708 sentences) opens the same concepts; `validatePack` no issues; tapping still names the bones and the callus; the version check was tested with a stand-in server (same version: nothing; newer: one reload keeping the `medvr-*` caches; a second within two minutes held back).
- **Still to come (needs the owner)**: real images beside the 3D, when openly licensed images or her own films (with consent, identifiers removed) are available.

## Stage 98b: the Study lab recovers when it was opened from a page older than the server (owner, 12 Nov)
- **Seen by the owner** after Stage 98 went live: "The 3D lab stopped. Your notes are safe on this device", and "Open it again" did not bring it back.
- **Cause**: her open Ossevia page was the Stage 97 version (pages from before Stage 98 do not have the version check). Opening the lab asked the server for the Stage 97 lab file, which the new version had replaced, so it could not load and the lab's crash guard showed the message. React keeps a failed load, so "Open it again" failed the same way until the whole page reloaded. This could happen after any update. A render test of the lab component itself with the Stage 98 change gave no error.
- **Fix**: the crash guard recognises a failed load of a part of the app (the wording Chrome, Safari and Firefox use) and loads the newest version at once, saying "Ossevia was updated. Loading the newest version…"; "Open it again" then also reloads fully. Study also listens for Vite's own failed-load signal (`vite:preloadError`) and does the same, except in a live lecture. At most one such reload every two minutes. Any other error is written to the console as "[ossevia] 3D lab stopped:" so it can be sent to us.

## Stage 99: women's health (owner, 12 Nov)
- **Why**: the course lists (PST 411 and 402) had no women's-health concepts; the female pelvis atlas already existed.
- **Seven new concepts** on a new shelf "Clinical rehabilitation · Women's health", all built by `core/kineWomen.ts` (`kine-women`), each with presets for every option, two predictions, claims, a clinical note and sources:
  - `diastasis-recti`: gap between the recti measured at three levels, finger widths (1.5 cm each), states none / late pregnancy / six weeks / one year, curl-up toggle with doming.
  - `fundal-height`: uterus by week (8–40) with tape toggle. The skeleton is the male atlas one, so the tape reads as expected ≈ week in cm rather than a fitted measurement.
  - `supine-hypotension`: uterus on the real IVC and aorta; positions supine / tilt / left / right. Narrowing measured per slice: supine 74%, tilt 68%, left side 0%, right side 8% (teaching values).
  - `pelvic-organ-prolapse`: cystocele, rectocele, uterine; POP-Q stage 0–4 against the hymen. Pack `avoid` keeps disc, rectal, mitral, valve and cord prolapse out.
  - `labour-pelvis`: obstetric conjugate ≈ 13.0 cm, inlet width 14.4 cm, interspinous 8.5 cm, outlet AP 9.1 cm → 10.4 cm squatting with the coccyx back, intertuberous 13.6 cm; baby's head 11.5 × 9.5 cm descent and internal rotation.
  - `pelvic-girdle-pain`: symphysis gap 6 mm, widening drawn ×3; tests none / one leg / Trendelenburg / palpation / ASLR / P4.
  - `urinary-incontinence`: none / stress / urge / mixed; rest, cough, urge; the knack toggle.
  Diastasis gaps 1.5–1.7 cm at baseline, 3.1–3.8 cm late pregnancy with curl-up.
- **Routing**: "active straight leg raise" (alone) stays with `fixation` and "urinary incontinence pelvic floor" stays with `pelvic-floor` (`avoid` on the new concepts). Generic pregnancy-exercise triggers were left to `posture-pregnancy`. Checked against the 2,708-sentence corpus: 0 differences from Stage 98b; coverage check: 0 misses over 307 concepts.
- **Files**: `core/kineWomen.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts` (7 "In the clinic" notes).

## Stage 100: neurology gaps (owner, 12 Nov)
- **Why**: the course gap list named peripheral nerve injuries (claw hand and others), Guillain-Barré, treatment approaches (Bobath and others) and central sensitisation and pain pathways. Psychiatry and mental health stays as text and MCQs (not a 3D subject).
- **Four new concepts**, on three new shelves ("Neurology · Nerve injuries", "Neurology · Stroke recovery and treatment approaches", "Neurology · Pain"):
  - `hand-nerve-palsies` (`kine-hand`, new mode `palsy`, real hand bones): ulnar (claw hand, Froment, Wartenberg; low and high, the ulnar paradox), median (ape hand; benediction sign at the elbow), radial (wrist drop in the upper arm; finger drop from the posterior interosseous nerve); rest, open, fist, pinch; muscles lost, numb area, sign, causes, splinting. Wrist drop on its own still opens `nerve-paths`.
  - `brunnstrom-hand-recovery` (`kine-hand`, new mode `recovery`): Brunnstrom stages 1 to 6, grasp or let go, tone and treatment emphasis. It carries the treatment approaches (Bobath, Rood, motor relearning, constraint-induced, task-oriented) honestly: the Cochrane review found no approach better than the others, so the concept does not present one as best.
  - `guillain-barre` (`kine-neurolab`, mode `gbs`, drawn schematic): four fibres with myelin sleeves and nodes; AIDP (stripped sleeves, slow stretches, block when three bare sleeves lie in a row) and AMAN (axon cut, normal velocity, small response); week 0 to 26; mild, moderate, severe. Velocity, latency and the share of fibres reaching the muscle are computed from the drawn fibres (healthy 55 m/s, 3.5 ms). Moderate at week 3: 1 of 4 fibres, 25 m/s; mild: 4 of 4 at 34 m/s; severe: 0 of 4.
  - `central-sensitisation` (`kine-neurolab`, mode `pain`, drawn schematic): Aβ, Aδ and C fibres to the dorsal horn (nociceptive-specific and wide dynamic range neurons), spinothalamic tract, thalamus, cortex, descending control from the brainstem; healthy / peripheral / central / central with weak descending inhibition; touch, pinprick, heat; on the injury or beside it; 1 to 10 repeated stimuli (wind-up). Scores are teaching values.
- **Not built, and why**: Erb's and Klumpke's palsies need the arm posed with the forearm turned, which the rig cannot do (said earlier for the nerve views); left for a later stage. Bobath handling is not drawn: there is no honest 3D picture of it.
- **Routing**: the two concepts with the hand signs take "claw hand", "ape hand", "benediction", "Froment", "Wartenberg" and "finger drop" (`avoid` added on `nerve-paths`); "Brunnstrom stages" alone stays with `synergy-patterns`; "gate control" stays with `tens-gate-control`. Corpus of 2,708 sentences: 0 differences from Stage 99.
- **Files**: `core/kineNeuroLab.ts` (new), `core/kineHand.ts`, `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Stage 101: the perineum and the whole pelvis (owner, 12 Nov)
- **Asked for:** a perineum diagram like her textbook figure (urogenital and anal triangles), built from the real atlas; and tapping the word "pelvis" showed only "hip bone" instead of the complete pelvis with its floor muscles.
- **Built** (`core/kinePerineum.ts`, registry `'kine-perineum'`): on the female pelvis from the atlas.
  - `perineum-triangles`: seen from below as in lithotomy, front at the top. Layers: superficial muscles, deep transverse perineal and perineal body, levator ani and coccygeus, all. The two triangles are drawn between the pubic arch, the two ischial tuberosities and the coccyx tip; the interischial distance and the triangle lengths are measured on the bones. Muscle actions and the pudendal nerve supply are listed.
  - `pelvis-overview`: the pelvis from the front built up in four steps (bones; joints and ligaments; muscles of the floor and walls, with the bones made see-through; organs).
  - **3D is the default; the flat textbook diagram is a toggle** (her choice). "Name it" hides the names and letters the structures P, Q, R… as in her exam figure; "Show the answers" writes them beside the letters (shown only when Name it is on).
- **Tap fix** (`core/atlasQuery.ts`): "pelvis" / "the pelvis" / "whole pelvis" now opens bones, joints, ligaments, levator ani, coccygeus, the perineal muscles, obturator internus and piriformis. "Bony pelvis", "pelvic girdle", "pelvic bones" still give bones and ligaments only; "pelvic floor" is unchanged; "renal pelvis" and similar are skipped by a new `unless` field on the group.
- **Not broken:** the existing `pelvic-floor` concept keeps its own sentences (avoid patterns); the generic word "pelvis" is routed only when it stands alone, so "stabilisation of the pelvis" and "diameters of the pelvis" go where they did. Corpus of 2,708 sentences: 0 differences.
- **Limits:** the triangles are drawn between bony points, so the anal triangle is short (about 2.7 cm on this model) compared with the skin surface in life; the screen says the triangles are drawn between bony points. The organs run far up the pelvis, so only their lowest part is drawn in the perineum view. The perineal membrane, skin, nerves and vessels are not shown.
- Sources added: Standring (Gray's Anatomy, 42nd ed.) and Moore (Clinically Oriented Anatomy, 8th ed.).

## Stage 102: massage (owner, 12 Nov)
- **Why**: the course gap list named massage (effleurage toward the nodes, petrissage, tapotement, depth through skin, fat and muscle, transverse friction). Nothing for it existed apart from a line on ultrasound depth.
- **Three new concepts**, on a new shelf "Clinical rehabilitation · Massage" (`core/kineMassage.ts`, registry `'kine-massage'`, no body rig: the right leg or arm straight from the atlas):
  - `massage-strokes`: the hand's path over the real right leg or arm (bones, muscles and the atlas skin surface, `skin.glb`). Effleurage: a long stroke from the foot or hand toward the groin or armpit, firm on the way up and light on the way back, with the regional nodes drawn (popliteal then superficial inguinal; epitrochlear then axillary). Petrissage: a kneading ring working up the muscle belly. Tapotement: bouncing in one place (thigh or upper arm) with hacking, clapping, pounding and beating differing in speed, height and hand size. Limb, front or back, stroke, tapotement type, and a "hand position" slider for when it is paused. Play runs the hand.
  - `massage-depth`: a drawn column through skin, fat, muscle and bone. Stroke (effleurage, petrissage, tapotement, transverse friction), pressure (light, medium, deep) and a fat thickness slider (3 to 40 mm). It says which layers that pressure reaches by teaching convention and which layer the stroke is meant to act on, and whether the two meet. **No depth in millimetres is claimed for any stroke**; the thicknesses are what the user chooses. Play presses the hand in and lifts it off.
  - `transverse-friction`: Cyriax transverse friction on a real structure: calcaneal tendon, superficial tibial collateral ligament, anterior talofibular ligament, supraspinatus, extensor carpi radialis brevis at its origin. The fibre direction is the long axis of the atlas mesh (power iteration on its vertices); the view is turned so the side the finger touches (toward the nearest skin) faces the viewer with the fibres vertical; the sweep is drawn at right angles to the fibres and the angle between sweep and fibres is computed. "Along the fibres (wrong)" shows the wrong direction in red with an angle near 0. Play sweeps the finger.
- **Said on screen**: the atlas has no lymph nodes or fat, so the nodes are drawn from bony landmarks and called approximate, and the fat exists only in the depth drawing. The evidence is stated plainly: benefits of massage are mostly short-term (pain, relaxation) from small, low-quality studies, and systematic reviews of deep transverse friction found little good evidence; the names, directions and order of strokes are called teaching convention. Contraindications are listed as not complete (suspected DVT first, with the existing DVT note), and the clinical notes tell the learner to refer a hot, swollen, painful calf before any massage.
- **Sources**: only ones already in the pack are used (Standring, Moore, Cyriax 1982). The stroke names and evidence statements are marked illustrative with no source, rather than citing a book that has not been checked. A better-sourced massage text can be added if the owner names one.
- **Routing**: "massage", "effleurage", "petrissage", "tapotement" and the stroke names open the strokes view; "depth of massage" and "massage pressure" the depth view; "transverse friction", "Cyriax friction", "friction massage" and "DTFM" the friction view (`avoid` added on the older `friction` concept for those words). `notFor` keeps "cardiac massage", "chest compressions", "scar massage", "perineal massage", "micromassage" and "myofascial" out. Check run on 9,010 sentences (every trigger and title of all 316 concepts, each also as "show me ..." and "what is ...?", plus 17 hand-written cases): the only changes from Stage 101 are the new phrases, and two older sentences that now go to the friction view on purpose ("deep transverse friction of the achilles tendon", "tennis elbow friction massage"). Pack validation: 0 issues; 316 concepts (313 plus 3).
- **Checked here**: each mode rendered in Chromium (swiftshader) with 0 page errors; every control changes the picture; Play changes the picture in all three; all five friction structures load and give a measured axis (ATFL is 1.3 cm on this model, the small ligament it is).
- **Not checked here**: `npm run build` (no packages can be installed in the workspace); the concepts inside the real lab viewer (labels in the margins, the camera framing, tap-to-name); a phone. The cameras were set from the test renders and may need a nudge.
- **Limits**: the right limb only; the hand is a ball (no hand shape, no grip); the path hugs the skin surface found from the atlas and wobbles a little where the surface does; the node positions are approximate; nothing is shown of the skin's thickness, the fat (outside the depth drawing), fascia or the lymph vessels; friction positioning (which position of the limb for which structure) is deliberately left to the textbook; Erb's palsy and the other leftovers stay in Stage 109.
- **Files**: `core/kineMassage.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Stage 103: tendon reflexes, upper motor neuron signs and pulse sites (owner, 12 Nov)
- **Why**: the course gap list named the neurological and vascular examination (reflex testing with its root levels and grades, the plantar response, Hoffmann's sign, ankle clonus, and where to feel each pulse). The pack only had the knee jerk as a spinal-pathway teaching view (`reflex-voluntary`). The blood pressure cuff and the ECG leads were split off as Stage 103b to keep this stage checkable.
- **Three new concepts**, on a new shelf "Clinical rehabilitation · Neurological examination" (`core/kineVitals.ts`, registry `'kine-vitals'`; real bones, muscles, tendons, arteries and the atlas skin surface):
  - `tendon-reflexes`: biceps (C5–C6, musculocutaneous), brachioradialis (C5–C6, radial), triceps (C7–C8, radial), patellar (L3–L4, femoral) and ankle (S1–S2, tibial). The strike point is placed on the real tendon (axis measured on the muscle mesh; the tibial tuberosity landmark for the patellar tendon; the calcaneal tendon mesh for the ankle). Grade slider 0 to 4 (the arrow length stands for the grade, not a measurement), a reinforcement toggle, and a hammer that swings in during Play; grade 4 beats the arrow as clonus.
  - `plantar-hoffmann-clonus`: the plantar stroke along the sole (up the outer edge, then across the ball) with a normal (toes curl) or extensor (great toe up, others fan) response; Hoffmann's sign (the flick of the middle fingernail, thumb and index flex); ankle clonus (the real foot bones turn about the ankle at about 6 beats a second while Play runs). A normal / positive switch for each.
  - `pulse-sites`: radial, brachial, carotid, temporal, femoral, popliteal, posterior tibial and dorsalis pedis. The artery is the real atlas artery; two finger pads and a ring sit on it at the site found by a rule (an end of the artery, its middle, or the nearest landmark such as the medial malleolus or the mid-inguinal point), the ring swells at a teaching rate during Play. Where, how and what to avoid are shown for each (carotid: one side at a time, no rubbing). Bones and other arteries can be switched off.
- **Said on screen**: the finger pads, the hammer, the arrows and the ring are drawn; the toe and finger movements are arrows, not moved bones; the strength of the pulse and the thickness of the skin are not shown. Each UMN sign carries the warning that a new sign needs prompt medical review and is read with the other signs and between the sides (infants have an upgoing toe; Hoffmann's sign can occur in healthy people with brisk reflexes).
- **Sources**: only ones already in the pack are used (Standring, Moore, Kandel, Hallett 1993 for the reflex scale). Statements without a checked source are marked illustrative with no source.
- **Routing**: "tendon reflexes", "reflex hammer", "reflex grading", the named reflexes (biceps, brachioradialis, supinator, triceps, ankle jerk, Achilles) open the new reflex view; "Babinski", "plantar response", "Hoffmann", "ankle clonus", "upper motor neuron signs" the plantar view; "pulse sites", the named pulses and "take a pulse at the wrist" the pulse view. The singular "knee jerk", "patellar reflex", "stretch reflex", "reflex arc", "clonus", "deep tendon reflex" and "hyperreflexia" still open the older `reflex-voluntary` concept (`notFor` entries added to it for the new phrases). Compared old against new over every trigger, title and a set of near-miss phrases (pulse oximetry, pulsed shortwave, pulse width, primitive reflexes, gag reflex, blood pressure): the only changes are the new concepts' own phrases; `validatePack` has 0 issues.
- **Checked here**: each mode rendered in Chromium (swiftshader) with 0 page errors; every control changes the picture; Play changes the picture in all three; all eight pulse sites and all five reflexes load and sit on the right structure in the renders.
- **Not checked here**: `npm run build` (no packages can be installed in the workspace); the concepts inside the real lab viewer (margin labels, camera framing, tap-to-name); a phone. The cameras were set from the test renders and may need a nudge. The great-toe arrow in the Babinski view can be near the top edge of the frame.
- **Limits**: the right limb and the right side of the neck only; the strike point and the response are drawn on one body; no examiner's hand shape; the pulse rate in the animation is a teaching value; the BP cuff and ECG leads are Stage 103b.
- **Files**: `core/kineVitals.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Stage 103b: blood pressure cuff and ECG electrode places (owner, 12 Nov)
- **Why**: the second half of the Stage 103 plan (the examination and vital signs): how to measure blood pressure and where the ECG electrodes go. The pack had only the exercise blood-pressure curves, not the technique, and nothing on electrode places.
- **Two new concepts**, on the shelf "Clinical rehabilitation · Neurological examination" (`core/kineBpEcg.ts`, registry `'kine-bpecg'`; the existing `core/kineCardio.ts` and its `'kine-cardio'` key are not touched):
  - `blood-pressure-cuff`: a cuff on the real right upper arm (bones, brachial artery, skin surface), its lower edge 3 cm above the elbow crease, centred over the artery, with the stethoscope over the brachial artery. The arm circumference is measured on the atlas skin at mid upper arm (about 32 cm on this body, so the adult cuff fits). Four adult cuffs (small, adult, large, thigh: arm ranges 22–26, 27–34, 35–44, 45–52 cm; bladder 12×22, 16×30, 16×36, 16×42 cm); the cuff is blue when the bladder is about 80% round and about 40% wide and orange when it is too small or too large, with the error direction stated (too small reads high). Sliders for the cuff pressure and the person's systolic and diastolic pressures show the artery closed, tapping or open and the sound phase (Korotkoff I to V). Play deflates the cuff from 25 mmHg above the systolic to 10 below the diastolic at 20 mmHg a second (faster than the 2 to 3 mmHg a second in practice, said on screen) and repeats.
  - `ecg-electrode-placement`: V1 to V6 on the real chest wall, found from the atlas: the 4th and 5th spaces from the rib and costal cartilage meshes, the midclavicular line from the clavicle landmarks, the axillary lines from the width of the rib cage; the heart (the four chambers) is drawn behind as an outline. A lead can be chosen to read where it sits and what it looks at; a "V1 and V2 one space too high" toggle shows the common slip; a front or left side view. The limb set shows RA, LA, LL and RL at the wrists and ankles of the whole body (the left limbs are the mirror of the right ones) with the Einthoven triangle and an arrow for leads I, II and III. Play steps through the leads.
- **Said on screen**: the cuff, stethoscope, blood column, electrodes and arrows are drawn; the sounds are not played; the places are approximate (one body); the electrode colour codes differ between the American and international systems; a very high or low reading or chest pain is reported, and the tracing is for the trained reader.
- **Sources**: only ones already in the pack (Standring, Moore). The cuff sizes, the bladder rules, the sound phases, the deflation rate and the lead territories are teaching conventions, so they are marked illustrative with no source, rather than citing a guideline that has not been checked here. A BP guideline (for example the AHA statement) can be added later and linked to them.
- **Routing**: "measuring/taking blood pressure", "blood pressure cuff", "cuff size", "sphygmomanometer", "Korotkoff" open the cuff view; "ECG electrode placement", "chest leads", "precordial leads", "V1 to V6", "12-lead ECG", "Einthoven", "limb leads" the ECG view. `notFor` keeps exercise, EMG, TENS, stimulation, biofeedback, defibrillator and pacemaker phrases out. Compared against the Stage 103 routing over every trigger, title and near-miss phrase (blood pressure during exercise, TENS or EMG electrode placement, heart rate, cardiac cycle, tourniquet and blood flow restriction cuffs): the only changes are the new concepts' own phrases; `validatePack` has 0 issues.
- **Checked here**: both modes rendered in Chromium (swiftshader) with 0 page errors; every control changes the picture (the one that matches the default value shows as "same" in the audit, as expected); Play changes the picture in both; all four cuffs load and the fit colour follows the arm size.
- **Not checked here**: `npm run build` (no packages can be installed in the workspace), the real lab viewer, a phone. The cameras were set from the test renders. Lead V3 is placed halfway between V2 and V4 on the skin, which can fall over a rib in the picture.
- **Limits**: the right arm only for the cuff; the left limbs are mirrored copies; no tracing is drawn; aVR, aVL and aVF are not shown; no sounds; the heart outline is one body.
- **Files**: `core/kineBpEcg.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Stage 104: sports injuries and screening (owner, 12 Nov)
- **Why**: the course gap list named the sports topics (ACL and hamstring mechanisms, AC joint grades, the Ottawa ankle and knee rules, golfer's elbow, concussion, hop tests, skinfolds). Stage 104 does the five that sit on the real atlas anatomy; concussion, the hop tests and skinfolds are Stage 104b.
- **Five new concepts**, on a new shelf "Clinical rehabilitation · Sports injuries" (`core/kineInjury.ts`, registry `'kine-injury'`; real bones, ligaments, menisci, muscles, ulnar nerve and the atlas skin surface):
  - `acl-injury-mechanisms`: the real knee with the ACL, PCL, menisci and collaterals. Four mechanisms (landing or stopping with no contact, planting and cutting, a blow to the outside of the knee, hyperextension) with drawn force arrows; an "ACL torn" toggle cuts the real ligament mesh in two (femoral and tibial stumps) and slides the shin forward (exaggerated, 8 mm in the drawing).
  - `hamstring-strain`: the four real hamstring muscles from behind. A sprinting strain (long head of biceps femoris at about 30% of its length from the top) or a stretching strain (the upper free tendon of semimembranosus, 3.5 cm from the top), one muscle can be highlighted; Play pulses arrows along the muscle to show it lengthening. The site is worked out from the muscle shape and the ischial tuberosity landmark.
  - `ac-joint-sprain`: the real shoulder, with the acromioclavicular ligament and the conoid and trapezoid ligaments, grades I to III (Rockwood): sprained ligaments are orange, torn ones are cut in two and red, the clavicle rides higher (0, 4 and 14 mm, exaggerated); in grade III Play shows the piano-key sign. Grades IV to VI are described in text only.
  - `ottawa-rules`: the real ankle bones with the places for bone tenderness (back edge and tip of the lateral and medial malleolus with an amber bar for the lowest 6 cm, the base of the 5th metatarsal, the navicular), or the knee (the patella and the head of the fibula); lateral, medial and front views. The rules are written out in full with how to examine and what they are for.
  - `golfers-elbow`: the real elbow with the flexor-pronator muscles and the medial epicondyle (golfer's elbow) or the wrist extensors and the lateral epicondyle (tennis elbow), the ulnar nerve behind the medial epicondyle, and a resisted-test arrow pair.
- **Said on screen**: the arrows, markers, rings and bars are drawn; the slides, the step of the clavicle and the stump gap are exaggerated; the ligaments are cut at their middle; the sites are worked out from the atlas and vary between people; the Ottawa rules are a screening aid for adults and used with judgement; a locked or hot knee, a nerve sign or a severe injury is for a doctor.
- **Sources**: only ones already in the pack (Standring, Moore) for the attachments and functions; the mechanisms, grades, rules, rehabilitation statements and the sprinting or stretching sites are marked illustrative with no source rather than citing papers that have not been checked here. The Ottawa rules (Stiell et al.), the Rockwood grading and the hamstring injury papers can be added with checked citations later.
- **Routing**: "ACL injury or tear", "unhappy triad", "hamstring strain or tear or pulled hamstring", "AC joint injury", "shoulder separation", "Rockwood", "Ottawa ankle or knee rules", "golfer's elbow", "medial epicondylitis" and "common flexor origin" open the new views. The Lachman and drawer tests, ACL reconstruction, the Nordic curl, hamstring tightness, ankle sprain, the sternoclavicular joint and tennis elbow friction or taping keep their old concepts (`notFor` entries). Compared against the Stage 103b routing over every trigger, title and near-miss phrase: the only changes are the new concepts' own phrases; `validatePack` has 0 issues. The plain phrase "tennis elbow" still opens the older `tendon-problems` concept.
- **Checked here**: each mode rendered in Chromium (swiftshader) with 0 page errors; every control changes the picture; Play changes the picture in all five.
- **Not checked here**: `npm run build` (no packages can be installed in the workspace); the real lab viewer (margin labels, camera framing, tap-to-name); a phone. The cameras were set from the test renders and may need a nudge. The cut ligament pieces are flat, angular slices of the atlas meshes.
- **Limits**: the right limbs only; no examiner's hands; no bone bruise, swelling or tendon changes; the ACL torn state is one picture (no partial tear); the cuts are at the middle of the ligaments.
- **Files**: `core/kineInjury.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Fix: note underlines and taps (owner, 12 Nov)
- **Why**: in the note panel a sentence with "Bell's palsy" had the whole sentence underlined, and a sentence with two useful things opened only the first.
- **Underline only the words that open something**: for a concept, the words and phrases of that concept found in the sentence (`matchedPhrases`, longest first, none inside another). For the atlas, each word (with its neighbour, then alone) is tried the way a tap tries it, and only those that open a view are underlined. A sentence with two things now underlines both, and a tap on either opens its own view. A concept named once opens when its words are tapped.
- **Misspelt words**: the atlas now tolerates typing mistakes like the concepts already did. A word of 5 or more letters that is not a known name is changed to the one known name one change away (two for 8 or more letters, same first letter, swapped neighbouring letters count as one; nothing when two names are equally near). The underline shows the word as written.
- **Checked here**: a node probe over the real atlas indexes: "Bell's palsy" alone; "suprspinatus" and "delotid"; "brachail" and "facail nerve"; "quadricpes" and "hamstirng"; "Levator scapulea", "rhomboids", "scapula".
- **Not checked here**: `npm run build`, the real lab viewer, a phone. A tap between two underlined words still opens the first part.
- **Files**: `core/conceptPack.ts`, `core/atlasQuery.ts`, `components/MedVRLab.jsx`, `DECISIONS.md`.

## Stage 104b: hop tests, skinfolds, concussion (owner, 12 Nov)
- **Why**: the course gap list named the screening and return-to-sport topics still missing after Stage 104: concussion, the hop tests and skinfolds.
- **Three new concepts**, on the shelf "Clinical rehabilitation · Sports injuries" (`core/kineScreen.ts`, registry `'kine-screen'`):
  - `hop-tests`: the real right leg hopping on a floor with a start line, a landing mark and bars for the other and the tested leg. Single, triple, crossover and 6 m timed hops; one slider gives the limb symmetry index (distance of the tested leg ÷ the other leg, or for the timed hop the other leg's time ÷ the tested leg's time, × 100) and the readout says whether it is above 90%. Play hops the leg and the view follows it.
  - `skinfold-sites`: the real skin surface with six sites on the right side (triceps, biceps, subscapular, suprailiac, thigh, medial calf), found from the bone landmarks with a ray to the skin, the pinched fold (thickness slider) and the caliper jaws; fold direction (vertical or oblique) and how to find each site in the readout. Play closes the jaws on the fold.
  - `concussion`: the real skull and skin with the brainstem, cerebellum, falx and tentorium and a schematic soft brain volume. Blow from the front, side or back, an optional turn of the head; Play knocks the skull and the brain volume slides to the near wall then the far wall. Signs, red flags, removal from play and the stepwise return are in the readout.
- **Said on screen**: the brain volume is schematic (the atlas has the brainstem and cerebellum but no cerebral hemispheres), the movements are exaggerated, the other leg's distances are typical teaching values, the 90% index is the usual criterion and varies, and the skinfold sites are approximate (skin shows no fat; no equations are given).
- **Sources**: none of the sources already in the pack covers these topics, so every statement is marked `illustrative` with no source ids. The atlas is the only source for shapes.
- **Routing**: hop tests, limb symmetry index, skinfold (and site names with fold), concussion, coup and contrecoup. The hop concept is not used for the hopping reflex or hop gait; the skinfold concept is not used for ice packs.
- **Checked here**: each mode rendered in Chromium (swiftshader) with 0 page errors; every control changes the picture; Play changes the picture in all modes; concept routing tested on 13 sentences; the pack validates with no errors.
- **Not checked here**: `npm run build` (no packages can be installed in the workspace); the real lab viewer (margin labels, camera framing, tap-to-name); a phone. The cameras were set from the test renders. The atlas skin is patchy in places (several overlapping skin pieces), which is how the atlas is.
- **Limits**: the right limbs only; no examiner's hands or fingers; the hop is a simple arc of the leg; no brain tissue, bleeding or swelling; no skinfold equations.
- **Files**: `core/kineScreen.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Fix: Ossevia without internet inside Varsitor, for students and lecturers (owner, 12 Nov)
- **Why**: the "Use without internet" page, the downloads and the 7-day offline pass (stage 84) were only on the Ossevia Study site. Inside Varsitor the student lab and the lecturer's Prepare lectures had no way to save the lab, and the student lab let anyone in with no internet for ever (no pass check).
- **New page** `/student/offline` and `/staff/offline` (`pages/VarsitorOffline.jsx`): the same download panel as Ossevia Study (whole lab or chosen regions, saved or not per region, remove, progress, stop, room check), with the pass kept for this kind of sign-in. The lab's "Open the 3D lab" button now goes to the right lab for the person (`OfflinePanel` takes `labTo`).
- **Where it is**: a "Use without internet" button in the student portal header, "Ossevia without internet" in the lecturer menu under Teaching, and a "Use without internet" button in the strip under the lab (Prepare lectures and the student's Ossevia lab).
- **In the lab strip**: an "Offline" mark when there is no internet, how many days of offline use are left (amber from 2 days), and, if a lesson's models were not downloaded, a notice that says so and points to the download page (instead of an empty 3D area).
- **Student lab offline**: with no internet the 7-day pass decides, as for lecturers and Ossevia Study; a device that never connected, or whose 7 days have run out, sees "Connect to the internet to continue" (notes stay safe). A server hiccup with internet still lets people in.
- **Unchanged**: live lectures need internet; exams need internet; the server, the plan and device checks; no new files are downloadable (the pass and the files live in this browser only).
- **Checked here**: every changed file parses (esbuild). **Not checked here**: `npm run build`, running the app, the service worker and the downloads in a browser with the network off, a phone. Please test: sign in as a student online, open Use without internet, download, switch the network off, open the Ossevia lab.
- **Files**: `App.jsx`, `pages/VarsitorOffline.jsx` (new), `pages/StudentLab.jsx`, `pages/StudentPortal.jsx`, `pages/PrepareLecture.jsx`, `components/PrepareLab.jsx`, `components/OfflinePanel.jsx`, `components/StaffNav.jsx`, `DECISIONS.md`.

## Stage 106: orthopaedics on the real bones (owner, 12 Nov)
- **Why**: the owner asked for the musculoskeletal stages. Much already existed (fracture healing, hip and knee replacement precautions and range, wrist and hip fractures, scoliosis and its bracing, X-ray reading), so this stage adds only what was missing: the types of break, the parts of an implant, dislocations, and osteoporosis. Scoliosis was not repeated.
- **Four new concepts**, on the shelf "Clinical rehabilitation · Orthopaedics" (`core/kineOrtho.ts`, registry `'kine-ortho'`; the real atlas bones cut cleanly at the plane of the break, nerves and skin surface):
  - `fracture-types-healing`: a real tibia, femur or humerus broken transverse, oblique, spiral or comminuted; sliders for the slide and the angle of the ends; stages haematoma, soft callus, hard callus and remodelling (Play goes through them).
  - `joint-replacement`: a total hip (ball on a stem, cup, the ball turns red past 90° of bending, crossing the midline or turning in) and a total knee (femoral part, tibial plate and plastic insert) that bends.
  - `joint-dislocations`: the anterior shoulder dislocation (head in front of and below the glenoid, Bankart and Hill-Sachs lesions, axillary nerve) and the posterior hip dislocation (leg bent, adducted, turned in; the sciatic nerve); Play shows the reduction.
  - `osteoporosis-fractures`: the distal radius, the neck of the femur and T12 and L1 with a slider for weaker bone (paler, thinner) and a compression fracture; the readout gives the T-score bands, risk factors and the physiotherapy.
- **Changed existing concept**: `fracture-healing` no longer answers to plain "osteoporosis" (its trigger and pattern were removed); it keeps "osteoporosis bone loading". The new concepts leave the phrases of the existing fracture healing, hip and knee replacement, wrist and hip fracture concepts alone (types of fracture, the parts of an implant, dislocations and osteoporosis open the new ones).
- **Said on screen**: the implants are drawn as simple shapes in a typical position; the fracture, callus, displacements and dislocations are drawn and exaggerated; the healing times, the hip precautions, the knee range goals and the T-score bands are typical teaching values and surgeons differ; the bone slider is not a density; no soft tissue or fixation.
- **Sources**: none of the sources already in the pack covers these topics, so every statement is marked `illustrative` with no source ids. The atlas is the only source for shapes.
- **Checked here**: every mode rendered in Chromium (swiftshader) with 0 page errors; every control changes the picture; Play changes the picture in all modes; concept routing tested on sentences (including that the old concepts still answer their own phrases); the pack validates with no errors.
- **Not checked here**: `npm run build` (no packages can be installed in the workspace); the real lab viewer (margin labels, camera framing, tap-to-name); a phone. The cameras were set from the test renders. The cut ends of the broken bones are hollow.
- **Limits**: the right limbs only; no muscles, capsule, cement, fixation or soft tissue; the knee is a simple hinge; no cap on the cut bone; the ball of the hip implant is hidden in some views by the bone.
- **Files**: `core/kineOrtho.ts` (new), `packs/kinesiologyPack.ts`, `packs/kinesiologyClinical.ts`, `DECISIONS.md`.

## Stage 106b: orthopaedics, surgery and skin, part 1 (bone surgery) (owner, 12 Nov)
- **Why**: the owner's syllabus list for Orthopaedics, surgery and skin (PST 416, 432, 424) names amputation levels and the stump lever, high tibial osteotomy, arthrodesis positions, the Ilizarov frame, and casts, external fixators and skeletal traction. Stage 106 was built from a guess at the topics; it is kept (fractures, implants, dislocations, osteoporosis), and these topics are added beside it.
- **New** `core/kineSurgery.ts` on the real right-leg atlas bones, five modes, with five concepts added from `packs/kineSurgeryConcepts.ts` (theme "Clinical rehabilitation · Orthopaedics and surgery"):
  - **Amputation levels and the stump lever** (`amputation-levels`): Syme, short, standard and long below-knee, knee disarticulation, short, standard and long above-knee. The bones are cut cleanly at the level, the removed part is a ghost, with a socket, pylon, knee unit and foot. The stump lever is drawn and measured in cm (joint to bone end), with an arrow that grows as the stump shortens. Play goes through the levels.
  - **High tibial osteotomy** (`high-tibial-osteotomy`): a varus knee (slider), an opening wedge about a lateral hinge (slider; Play opens it), a medial plate and screws, the hip-to-ankle load line and where it crosses the plateau as a percentage from the medial edge, against a target of about 62 per cent (Fujisawa point), and the opening that would reach it, found by the model.
  - **Arthrodesis positions** (`arthrodesis-positions`): hip, knee or ankle fused in a set position (slider; Play sweeps it), with the usual range marked and whether the set position is inside it, and what a position outside it does.
  - **Ilizarov frame** (`ilizarov-frame`): rings, crossed wires and rods on the tibia, the corticotomy, a latency of about 7 days, distraction at a set rate (slider, default 1 mm a day), consolidation taken as twice as long, new bone in the gap by day (slider; Play runs the weeks).
  - **Casts, external fixators and skeletal traction** (`cast-fixator-traction`): a below-knee or long-leg cast, a unilateral fixator with pins and a bar (bar distance slider), skeletal traction with a Steinmann pin through the tibia or femur, a bow, rope, pulley and weight (weight slider shows the overlap of a femoral fracture closing).
- **Placed in the pack** by three small anchored insertions in `kinesiologyPack.ts` (an import, the registry key `kine-surgery`, one call), so the stage installs whether or not Stage 106 is installed. The existing `gait-prosthetic-bk` concept is told to leave "stump lever" and "levels of amputation" to the new concept.
- **Sources**: none of the statements has a source in the library, so all are marked illustrative with no source (levels, positions, the 62 per cent point, the distraction rate and times are typical teaching values). Nothing is claimed about one patient.
- **Not shown**: soft tissue, skin flaps, nerve ends, the exact cut planes, grafts, fixation detail, the fibula kept whole in the real HTO (cut here only so the parts move), real pin positions, and the lying position in traction.
- **Still to come**: ACL reconstruction rehab, rule of nines, wound healing and scars, venous and arterial ulcers with Buerger's test (part 2); the rheumatology stage (rheumatoid hand, ankylosing spondylitis with Schober's test, fibromyalgia tender points, trigger point referral maps).
- **Checked here**: every mode rendered in a browser with the real atlas and read; Play on each mode; concept routing against the whole pack, with and without Stage 106 (no existing concept lost its questions, and the validator returns no problems). **Not checked here**: `npm run build`, a phone, and the clinical wording by a clinician; please check the numbers and the positions against your own notes.
- **Files**: `core/kineSurgery.ts` (new), `packs/kineSurgeryConcepts.ts` (new), `packs/kinesiologyPack.ts`, `DECISIONS.md`.

## Stage 106c: orthopaedics, surgery and skin, part 2 (ACL rehab, rule of nines, wound healing, leg ulcers) (owner, 12 Nov)
- **Why**: the rest of the owner's list for PST 416, 432 and 424 that is not bone surgery: rehab after ACL reconstruction, the rule of nines (adult against child), wound healing and scars, and venous and arterial ulcers with Buerger's test. Rheumatology comes next as its own stage.
- **New** `core/kineRehabSkin.ts`, four modes, with four concepts added from `packs/kineRehabSkinConcepts.ts`:
  - **Rehab after ACL reconstruction** (`acl-reconstruction-rehab`, real bones): the graft passed through a femoral and a tibial tunnel with a button and a screw; a week slider (0 to 40, Play runs it) that changes the graft's colour and healing stage (not yet joined, early healing, weakest and most cellular at about weeks 6 to 12, maturing, ligamentisation) and the rehab phase (five phases to return to sport); the knee bend slider; open chain against closed chain, shown by a forward-pull arrow on the shin that is large near straight in open chain and small in closed chain.
  - **Rule of nines** (`rule-of-nines`, a simple drawn figure, tier simplified): adult and child, front and back, eight regions chosen by toggles, the total body surface area added up (adult 9, 18, 18, 9, 9, 18, 18, 1; child head 18, legs 14 each, perineum counted in the trunk), with the usual fluid-resuscitation thresholds (about 15% adult, 10% child) said to be the local protocol's to set; Play adds the regions one at a time.
  - **Wound healing and scars** (`wound-healing-scars`, a drawn block of skin, tier simplified): epidermis, dermis, fat and muscle; a clean cut healed by first intention or an open wound healed by second intention; the four phases (fresh, inflammation, proliferation, remodelling) with clot and white cells, granulation tissue, and the epidermal edge; and the normal, hypertrophic and keloid scars. Play goes through the phases.
  - **Venous and arterial leg ulcers and Buerger's test** (`leg-ulcers-buerger`, real leg skin and bones): the venous ulcer in the gaiter area with a brown ring, and the arterial ulcers at the outer ankle, heel and toe tip (placed on the real skin by ray cast); the leg is raised and lowered about the hip (slider); the foot goes pale above the set Buerger's angle and dusky red (rubor) on hanging in the arterial leg, while the venous leg does not blanch. Play runs the whole test.
- **Placed in the pack** by three short anchored insertions in `kinesiologyPack.ts` (import, registry key `kine-rehabskin`, one call), so it installs whether or not 106 and 106b are installed. The existing `burn-positioning` and `ankle-brachial-index` concepts are told to leave the rule of nines and Buerger's test to the new concepts; pressure injury stages, burn positioning and the ankle-brachial index keep their own concepts and are not repeated.
- **Sources**: none of the statements has a source in the library, so all are marked illustrative with no source (the weeks, the percentages, the thresholds, the angles and the times are typical teaching values).
- **Not shown**: the menisci, real tunnel positions and the real graft strength; burn depth and real burn patterns; real cells, the contraction of a whole wound and the true times; veins, arteries, oedema, infection and other ulcer types (neuropathic, pressure); the leg is kept straight as it is raised and lowered.
- **Checked here**: every mode rendered in a browser and read; Play on each mode; routing against the whole pack, with and without Stage 106 (the validator returns no problems). **Not checked here**: `npm run build`, a phone, and the clinical wording by a clinician; please check the numbers (thresholds, phases, Buerger's angle) against your notes.
- **Files**: `core/kineRehabSkin.ts` (new), `packs/kineRehabSkinConcepts.ts` (new), `packs/kinesiologyPack.ts`, `DECISIONS.md`.

## Stage 107: electrophysical additions (infrared and UV lamps, microwave diathermy, paraffin wax and contrast baths, basic circuits, electrical safety) (owner, 12 Nov)
- **Why**: the owner's list for PHY 201/202 and PST 322/326: infrared and ultraviolet lamps with the inverse square and cosine laws and UV erythema doses, microwave diathermy, paraffin wax and contrast baths, basic circuits and electrical safety. The existing shortwave diathermy, ultrasound, laser, heat and cold and electrical stimulation concepts are kept as they are.
- **New** `core/kineElectro.ts`, five modes (`lamp`, `mw`, `bath`, `circuit`, `safety`), with six concepts added from `packs/kineElectroConcepts.ts`:
  - **Infrared and ultraviolet lamps** (`ir-uv-lamps`, tier simplified): a small lamp over a patch of skin with a ruler; the distance slider (20 to 100 cm) shows the inverse square law, the tilt slider the cosine law (relative intensity = cos of the angle times (30 cm over the distance) squared, and the skin patch colour follows it); for ultraviolet an E1 test dose at 30 cm (a slider) gives the time for E1, E2, E3 or E4 at the set distance and angle (multiples taken as 1, 2.5, 5 and 10 times E1); for infrared the usual 45 to 75 cm and 10 to 15 minutes. Play moves the lamp away and back.
  - **Microwave diathermy** (`microwave-diathermy`, tier simplified): a block of skin, fat, muscle and bone cut in thin slices and coloured by absorbed energy at 2450 MHz (a plain exponential fall with depth and a weight for each tissue); sliders for the fat thickness and the applicator distance; toggles for a metal implant and wet skin that make a hot spot; the share of the energy absorbed in each layer is read out. Compared with shortwave in the readouts.
  - **Paraffin wax bath** (`paraffin-wax`, real hand skin): the atlas hand skin cut at the wrist and dipped in a wax bath; the number of dips (0 to 10) builds a wax glove by pushing the skin surface outwards (drawn thicker than real) and the wax temperature (46 to 58 degrees) is checked against the usual 52 to 54. Play dips and lifts.
  - **Contrast baths** (`contrast-baths`, real foot skin): the atlas foot skin between a hot and a cold bath with temperatures, the skin colour and a skin blood flow bar; Play cycles about four minutes hot and one minute cold. The readouts say plainly that the change is mostly in the skin and that the clinical evidence is limited.
  - **Basic circuits** (`basic-circuits`, tier simplified): a battery and two resistors in series or parallel with Ohm's law, the voltage and current for each resistor, the total resistance and the power; yellow dots show the conventional current at a speed that follows the current in each branch.
  - **Electrical safety** (`electrical-safety`, tier simplified): an appliance with a metal case, live, neutral and earth wires, a 13 A fuse, an optional 30 mA RCD and a person touching the case; toggles for the fault, the earth wire, the RCD and wet hands (body resistance taken as 3000 or 1000 ohms), the current through the body and a second view with a scale of current effects (1, 5, 10, 30 and 75 mA). Play runs a fault and how it is cleared.
- **Placed in the pack** by three short anchored insertions in `kinesiologyPack.ts` (import, registry key `kine-electro`, one call), so it installs whether or not 106, 106b and 106c are installed. The existing `shortwave-diathermy`, `heat-and-cold-depth` and `estim-safety-zones` concepts are told to leave microwave, wax and contrast baths, and mains safety.
- **Sources**: none of the statements has a source in the library, so all are marked illustrative with no source (the distances, times, erythema multiples, temperatures, resistances and current effects are typical teaching values).
- **Not shown**: the real lamp size and wavelengths, alternating current, capacitors, the real tissue absorption and heating, the real wax gradient, real skin blood flow, the real earth path and the fuse time, the three-pin plug.
- **Checked here**: every mode rendered in a browser and read; Play on the lamp, wax, contrast bath, circuit and safety modes; routing against the whole pack (the validator returns no problems). **Not checked here**: `npm run build`, a phone, and the clinical wording by a clinician; please check the numbers (UV multiples, wax and bath temperatures, current effects).
- **Files**: `core/kineElectro.ts` (new), `packs/kineElectroConcepts.ts` (new), `packs/kinesiologyPack.ts`, `DECISIONS.md`.

## Pilot access: only the named students while a pilot runs (owner, 12 Nov)
- **Why**: the 3D lab pilot only held students back when the institution's lab switch was closed. With the switch open, every student of the institution got in and the pilot's list, consent and camera check were skipped.
- **Change**: while a pilot is switched on and its impact assessment is confirmed, a student's access to the lab is decided by the pilot alone: the named students get in (with the consent and camera gate), every other student of that institution is told the lab is closed, whatever the open or closed switch says. Lecturers are not affected. Ending or switching off the pilot returns the institution to its normal open or closed switch.
- **Files**: `server/src/lib/medvrPilot.js` (new `pilotRunning`), `server/src/lib/medvrAccess.js`, `server/src/routes/subscription.js` (`/subscription/me`, `/subscription/medvr-open`), `DECISIONS.md`.
- **Not checked here**: a live run with a real pilot; please test with one named and one unnamed student after it deploys.

## Stage 108: pilot hardening (camera lost, online only, pilot survey) (owner, 12 Nov)
- **Why**: three gaps found while reviewing the 3D lab pilot: a camera switched off or unplugged mid-session left the last picture on the screen and the check kept "seeing" the student; a pilot student could open the lab offline with no consent screen and no camera check; and the end-of-pilot survey went to every student on the platform instead of the pilot students.
- **Camera lost** (`MedvrPilotGate.jsx`): the camera track is watched (ended or muted). The lab pauses with "Paused: your camera stopped" and a "Turn the camera on again" button, a `camera_lost` event is logged (counted with the other monitoring records and deleted on the same retention), and a frozen picture is never counted as someone being there.
- **Online only for pilot students** (`StudentLab.jsx`, `pilotFlag.js`, `/subscription/medvr-open`): the portal tells the browser, while online, that the student is in a running pilot; with no internet the 7-day offline pass then does not open the lab for them ("The pilot needs the internet"). Everyone else keeps offline use. Monitoring offline (option B: face tool hosted and bundled, events queued) was not built.
- **Pilot survey** (`medvrPilot.js`, `routes/surveys.js`, `MedvrPilotPanel.jsx`): a pilot can be linked to one survey (new settings `surveyId`, `surveyWeeks`). A linked survey is shown only to that pilot's students who agreed to take part, never to staff or other students, either on the survey's own dates or a number of weeks after each student's own consent (default 4 in the panel). The survey must still be open on its own dates, with the usual 3 reminders and the option to decline. Answers stay anonymous (no person id is stored with an answer). The pilot panel shows counts only (agreed, due now, shown, answered, declined). Students who agreed and later left the pilot are still eligible for the survey. Surveys not linked to a pilot behave as before.
- **Consent text**: the default text now says the camera must stay on, that a small face-detection tool is downloaded the first time and the lab needs the internet during the pilot, and that an anonymous survey may be offered. The consent version was not raised, so students who already agreed are not asked again; a custom consent text written in the panel is not changed and should get the same lines.
- **Panel**: the note about the student switch now says the pilot decides who gets in while it is on; the pilot log names `camera_lost`.
- **Not checked here**: a live pilot, a real camera being switched off, offline use on a device, and the survey timing against a real database (only syntax and the edits were checked). Please test with one named and one unnamed student after it deploys.
- **Files**: `server/src/lib/medvrPilot.js`, `server/src/routes/medvrPilot.js`, `server/src/routes/surveys.js`, `server/src/routes/subscription.js`, `client/src/components/MedvrPilotGate.jsx`, `client/src/components/MedvrPilotPanel.jsx`, `client/src/pages/StudentLab.jsx`, `client/src/pages/StudentPortal.jsx`, `client/src/lib/pilotFlag.js` (new), `DECISIONS.md`.

## Pilot check: why a student cannot see Ossevia (owner, 12 Nov)
- **Why**: an invited pilot student did not see Ossevia although the institution's student switch was closed. The pilot is meant to work with the switch closed, so the cause is one of the pilot's own conditions, and it was invisible.
- **Change**: the platform-admin pilot panel has a "Why can't a student see Ossevia?" box. Type a matric number and it lists each condition (pilot on, impact assessment saved, student in the list and not removed, account active, not paused) as OK or Problem with the fix, and says whether the lab is open for everyone.
- **Files**: `server/src/routes/medvrPilot.js` (`GET /platform-admin/medvr-pilot/:iid/check`), `client/src/components/MedvrPilotPanel.jsx`, `DECISIONS.md`.
- **Not checked here**: a live run; it reads the same functions the student's access uses, so its verdict matches what the student gets.
## Pilot invitations: portal notice, email, one reminder (owner, 12 Nov)
- **Why**: students added to the Ossevia pilot were not told. They had to find the button themselves.
- **Change**: next to "Add to the pilot" there are two tick boxes: a notice in the student's portal (in the announcements list, shown only while they are invited and have not agreed, and it goes away once they agree or leave) and an email. "Send invitation to ticked" sends it again to students already added. One reminder goes automatically 3 days after the invitation to anyone who has not agreed, by the same ways they were first told; it stops once they agree or leave.
- **Wording**: voluntary and plain. It says taking part is their choice, what the camera check does and does not do (runs in their browser, nothing recorded or sent, no identification), that the lab pauses if the camera is off, that a survey is anonymous and optional, that they can leave and their pilot data is deleted, and that ignoring the message is fine. The wording is in `server/src/lib/medvrPilotInvite.js`.
- **Email**: uses the platform's existing SMTP mailer; if it is not configured nothing is sent and the panel says so. Students with no email address on file are listed. No new consent is implied: agreeing still happens only on the consent screen inside Ossevia.
- **Files**: `server/src/lib/medvrPilotInvite.js` (new), `server/src/lib/platformNotices.js`, `server/src/routes/medvrPilot.js`, `server/src/index.js`, `client/src/components/MedvrPilotPanel.jsx`, `DECISIONS.md`. New columns on `medvr_pilot_students` (`invite_portal`, `invite_email`, `invited_at`, `reminded_at`) and table `medvr_pilot_notices` are created automatically.
- **Not checked here**: a live run, a real email, and the reminder after 3 days (no database or mail server here).
## Note tapping: hyphens, plurals, no first-idea fallback (owner, 12 Nov)
- **Why**: in the PST 312 note, "Identify normal and abnormal end-feels, and capsular and non-capsular patterns of restriction" gave wrong views: tapping "capsular" opened End-feels (knee) or the shoulder, "non-capsular" opened the knee, and tapping "Identify", "normal" or "restriction" opened the first idea (knee). The underline also broke "non-capsular" in the middle.
- **Cause**: (1) a part could start or end inside a hyphenated word; (2) plurals were matched for the whole sentence but not for the parts ("patterns of restriction" missed "pattern of restriction"); (3) "capsular" alone counted as an option of End-feels; (4) a tap on a word outside every part opened the first part.
- **Change**: parts grow to the whole hyphenated word (not through "and/or/to/of": "roll-and-slide" stays two ideas); plurals match in parts and underlines; on a tie the phrase written exactly as the trigger wins; "Capsular and non-capsular patterns" and "patterns of restriction" are now sentence patterns of that concept, so the whole phrase is one idea; a tap outside every underlined part opens nothing and says "Tap an underlined part".
- **Checked**: about 11,000 phrases (every trigger of every concept, with "show me", plus every sentence of the PST 312 note) before and after: no concept changed; 19 sentences changed their parts, all by whole phrases or plurals now caught, plus "guillain barré" with the accent.
- **Not fixed yet**: a lone option word can still count as a mention of a concept when the concept is named elsewhere in the sentence (e.g. a word like "capsular" beside a differently-worded concept); a note-wide audit and a lecturer "Not useful" button are next.
- **Files**: `client/src/medvr/core/conceptPack.ts`, `client/src/medvr/packs/kinesiologyPack.ts`, `client/src/components/MedVRLab.jsx`, `DECISIONS.md`.
## Note tapping: Check this note and Not useful (owner, 12 Nov)
- **Why**: matching rules cannot foresee every sentence a lecturer writes. We needed a way to find wrong taps and underlines without asking lecturers to rewrite notes, and without letting an AI decide what opens at tap time.
- **Change**: in the lab's note strip (lecturers only): "Check this note" sends each sentence of the page with its underlined parts and what each opens to Claude, which only reports the ones that look clearly wrong or unrelated (nothing in the note or the views is changed). "Not useful" appears after a tap: it reports that tap. Both go into one list in Platform admin > "Note tapping reports", where the matching rules are fixed from, then the row is marked Done.
- **Cost and limits**: one Claude call per check (the existing AI key and model, `MEDVR_AI_MODEL`), up to 50 sentences each, 12 checks per lecturer per hour, usage recorded as `note_check`. It does not use the Make 3D-ready conversion credits. Claude's answer is cleaned: only sentences and underlined parts that were really sent can be flagged.
- **Tap time is unchanged**: the fixed rules still decide what opens, so taps stay instant, offline-capable and the same every day.
- **Not covered**: Ossevia Study lecturers (a different sign-in); only Varsitor staff in the lab. Sentences with no underline are not checked (no "missed" detection yet).
- **Files**: `server/src/routes/medvrNoteCheck.js` (new), `server/src/index.js`, `client/src/lib/noteCheckApi.js` (new), `client/src/components/TapReportsPanel.jsx` (new), `client/src/components/MedvrAccessPanel.jsx`, `client/src/components/MedVRLab.jsx`, `DECISIONS.md`. The table `medvr_tap_reports` is created automatically.
- **Not checked here**: a live run with the Claude key and a real note.
## Note tapping round 2: audit of PST 312 (owner, 12 Nov)
- **Why**: after round 1 the owner reported "roll, slide and spin" underlined as one phrase with all three words opening Roll. A deterministic audit of every sentence of the PST 312 note (parts, and what each underline probes in the atlas) found more of the same kind.
- **Fixed**: (1) "roll, slide and spin" is no longer one phrase; roll, slide and spin are three parts, each opening its own view. (2) "angle" no longer opens the ankle, "valgus"/"varus" no longer open the vagus nerve, "corner" no longer opens the cornea (the atlas's spelling correction skips these words). (3) the bare words "resistance" and "current" no longer open Basic circuits (it keeps "electrical resistance", "tissue resistance", Ohm's law, circuits). (4) two words are tried together only when plain space lies between them, so no more underlines like "angle (degrees". (5) a concept found only through one short general word ("work", "compare", "power", "gait") opens only for a short heading of 3 words or fewer, not inside a long sentence.
- **Tried and not applied**: two stricter rules for option words ("plane", "pain", "knee" counting as a concept when far from its name). Both also removed legitimate list taps ("Tendon reflexes: biceps, triceps", "Chest X-ray: PA, AP and lateral"), so they were left out. These cases go through "Check this note" and "Not useful" instead.
- **Known, not fixed**: "Roll and slide" as a pair still opens one view; "knee instability ... roll, slide" in one sentence opens the knee roll view for the whole stretch; "femoral epicondyles" opens the humerus epicondyles (the lower-limb atlas lacks them); option words such as "pain" and "plane" can still be underlined as a concept in some sentences.
- **Checked**: about 11,000 phrases before and after. Only the five changes above moved. No other concept changed.
- **Files**: `client/src/medvr/packs/kinesiologyPack.ts`, `client/src/medvr/packs/kineElectroConcepts.ts`, `client/src/medvr/core/atlasQuery.ts`, `client/src/components/MedVRLab.jsx`, `DECISIONS.md`.
## Check this note: say what went wrong (owner, 12 Nov)
- **Why**: pressing "Check this note" showed only "Internal error". The server's generic error handler hides the message of any 5xx error, so a missing AI key (503) or an AI service error (502) looked like a crash.
- **Change**: the note-check route now answers with its own message (for example "The AI service is not set up yet."), and for a platform admin adds a short technical detail. The client shows both. A failure to create the report table on "Not useful" is answered the same way.
- **Files**: `server/src/routes/medvrNoteCheck.js`, `client/src/lib/noteCheckApi.js`, `DECISIONS.md`.
- **Likely cause to confirm**: `ANTHROPIC_API_KEY` (and optionally `MEDVR_AI_MODEL`) is set on the Ossevia Study server for Make 3D-ready but may not be set on the main Varsitor server, which now runs "Check this note".
## Tap reports: download and archive (owner, 13 Nov)
- **Why**: the owner needs the report list as a file to read or send to Claude, and a way to tidy it without losing history.
- **Change**: a "Download CSV" button (opens in Excel; cells starting with = + - @ are neutralised) and an "Include finished" tick. "Done" now sets `done_at` instead of deleting. Reports older than 90 days are removed automatically.
- **Access**: the list and the CSV both require a signed-in platform admin (same checks as the existing list). Lecturers and students cannot see or download either.
- **Files**: `server/src/routes/medvrNoteCheck.js`, `client/src/components/TapReportsPanel.jsx`, `DECISIONS.md`.
- **Not built yet**: a privacy line on the Not useful / Check this note buttons; grouping duplicate reports; a confidence score for tapping.
## Keep the free database awake (owner, 13 Nov)
- **Why**: the free Supabase project pauses after about a week without activity, which would take Varsitor and Ossevia down until someone un-pauses it by hand.
- **Change**: a scheduled GitHub job (`.github/workflows/keepalive.yml`) calls the health addresses four times a day. Both servers' `/api/health` now run `SELECT 1` against the database (the Ossevia server's did not before). The addresses are set in the repository variable `KEEPALIVE_URLS`, not in the code.
- **Limits**: this keeps the database from pausing. It does not stop Render's free servers sleeping after 15 minutes, so the first visitor after a quiet spell still waits 30 to 60 seconds; a 10-minute ping from cron-job.org (see DEPLOYMENT.md) fixes that. If a project stays paused longer than the provider's restore window, the data may not come back, so keep backups.
- **Files**: `server/src/study.js`, `.github/workflows/keepalive.yml`, `DECISIONS.md`.
## Hide the Ossevia site from search engines (owner, 13 Nov)
- **Why**: before a patent filing and while the pilot runs, the owner wants the Ossevia site (divinetech-medvr.vercel.app) kept out of search results.
- **Change**: the Ossevia build (VITE_APP_MODE=study) now has a `noindex, nofollow, noarchive` robots tag and a `robots.txt` that disallows everything; `client/vercel.json` adds an `X-Robots-Tag: noindex, nofollow, noarchive` header for that host only. The Varsitor site is unchanged. Sign-in, invitations and shared links still work.
- **Limits**: this asks well-behaved search engines not to list the site. It does not make it private: anyone with the address can open the start page. A password or invitation-only sign-up would be the stronger step. If the site later gets its own domain, add that host to `vercel.json`.
- **Files**: `client/vite.config.js`, `client/vercel.json`, `DECISIONS.md`.
- **Name check (separate)**: a company called OSSEVIA (ossevia.com, "Medical Engineering Services", page under construction, © 2026) exists. A trade mark clearance search is needed before filing Ossevia as a trade mark.
## Ossevia accounts page for the platform admin (owner, 13 Nov)
- **Why**: the owner needs to see who is using Ossevia, from where, and whether they are on trial or subscribed, without querying the database.
- **What the page shows**: name, email, role, optional country, institution, status (Not confirmed, Trial, Trial ended, Subscribed, Granted), days left, last sign-in, sign-up date, device count and lectures hosted. Totals by status and country, new and active in the last 7 days. Search and status filter, plus a CSV download. It is in the Varsitor platform-admin area (Ossevia access panel) and both routes are platform-admin only.
- **What it never shows**: notes, concept packs, lecture content or anything a person studied. Account facts only.
- **Country**: an optional field on the Ossevia sign-up form with a plain notice of what the team can see. Accounts made before this change show no country. It is not detected from the IP address on purpose.
- **Privacy**: personal data of Nigerian and other users (NDPA 2023). The sign-up notice states what is visible. Do not share the CSV outside the team.
- **Also**: repaired garbled characters (UTF-8 read as Windows-1252, e.g. the stray "A-circumflex" before a dot) in DECISIONS.md, DepartmentPlanCard.jsx, MedvrPilotPanel.jsx, TapReportsPanel.jsx and server/src/db/pool.js. Installers must stay pure ASCII.
- **Files**: `server/src/routes/medvrOssevia.js` (new), `client/src/components/OsseviaAccountsPanel.jsx` (new), `server/src/routes/studyAuth.js`, `server/src/lib/studyAuth.js`, `server/src/index.js`, `client/src/pages/StudyAuth.jsx`, `client/src/components/MedvrAccessPanel.jsx`, plus the repaired files.

## 2026-11-15 — Restricted department folders, exam officer and document activity

- The HOD names one exam officer for the department (Department documents, top of the page).
- The HOD or the exam officer can tick "Restricted" on any folder, whoever created it or uploaded into it. It then covers every subfolder and file inside it.
- Only the HOD, the exam officer and the staff ticked on that folder's access list can open, upload into, add subfolders to, move files in or out of, download or copy links from a restricted folder; removing files and folders stays HOD only. Everyone else sees the folder with a lock and no contents or counts. Two-step sign-in must be on before anyone (HOD included) can open one.
- Uploads into a restricted folder notify only the people who may open it.
- Files now open through the server (view, Download, Copy link) and the link it gives lasts one minute; the listing no longer carries file links. Copy link gives an in-app link that opens only for signed-in staff allowed into that folder.
- The HOD's "Activity" shows who opened which folder and who viewed, downloaded, shared, uploaded, moved or removed which file, with date and time, plus every restriction, access and exam-officer change (latest 500, filter by folder, person, action). Folder opens are recorded once per person per folder per 10 minutes.
- New tables: department_folder_access, department_document_events; new columns: departments.exam_officer_staff_id, department_folders.restricted (schema.sql, applied with npm run migrate).


## 2026-11-15 — Ossevia pilot for lecturers (no camera)

- The platform admin can name lecturers in an institution's Ossevia pilot (Platform admin > 3D lab pilot > Lecturers in the pilot), by email address. While Ossevia is closed to that institution's staff, only these lecturers can open it; when it is open to staff, everyone gets in as before and the list changes nothing.
- Everything else is the student pilot's: the pilot must be switched on and the impact assessment confirmed; the same privacy settings, start, switch off and end; a consent screen first (its own lecturer text, editable); Leave the pilot at any time; the invitation as a notice in Varsitor and/or an email, with one automatic reminder after 3 days; the pilot survey (when the survey is also for staff), on the same timing rule; the pilot log; a "Why can't this lecturer open it?" check.
- No camera check for lecturers, so there is no pause or unblock for them.
- Ending the pilot takes the lecturers out too. A student pilot running at the same institution does not affect staff access.
- New table medvr_pilot_staff and columns medvr_pilot_events.staff_id / staff_email, created by the server on first use (no migration needed).


## 2026-11-15 — Department Documents: who created each folder

- Folders now show who created them, in the column renamed "Uploaded / created by" (files still show who uploaded them). Shown for locked restricted folders too; their contents and counts stay hidden.
- The two-step reminders now say where to turn it on: staff menu > Security (the page is /staff/security), not "Account settings".


## 2026-11-15 — Kraist PDF Editor is the PDF editor's name everywhere

- Every user-facing "PDF editor" and "PDF Studio" now reads "Kraist PDF Editor": the Your access card on Subscription (whether or not the institution is onboarded), the home page, department plans, the platform admin (Institutions and the outside-access page), and the extension's sign-up emails and messages. Done by rename-kraist.mjs.
- Code names stay (pdfStudioRouter, PdfStudioAccess, pdf_studio_enabled, the /pdfstudio routes) so nothing breaks. Rule from now on: new user-facing text says Kraist PDF Editor.
- The browser extension itself lives in its own repository (kraist-pdf-editor) and is not changed by this.


## 2026-11-15 - Meetings v2 stage A1: student meetings, invites, branding, open floor, safeguards

- Plan: "Varsitor Meetings v2 - Revised Build Plan" (owner accepted all decisions on 15 Nov 2026). Audio only; video later.
- Students can start meetings (60 minutes, 50 people, institution only, no guest link); "Meetings" button in the student portal (/student/meetings).
- Hosts invite people within one institution: staff may invite any staff or student, by name or as a group (my department's staff, all staff, a course, my department's students by level, all students; big groups ask to confirm the count). Students may invite students (one by one, classmates on a course, department by level) and staff one at a time. Invited people see the meeting in their list and join it; ringing is stage A2.
- Branding: institution logo and short name - "DUFUHS Staff Meeting" (staff host, only staff invited) or "DUFUHS Meeting" (any student involved), the host's title under it; the department brand (The Church) still wins.
- Open floor (everyone unmuted at the start) or hand-raise, chosen per meeting; open floor is ticked by default.
- Safeguards: each lecturer chooses calls from students on / only students on my courses (default) / off; a student may invite 20 people a day; anyone can block a caller; the HOD sees blocks in their department. Quiet hours (07:00-20:00) are stored for stage A2 ringing.
- Switches: Platform admin > Meetings turns each part off for every institution or for one (off = as before), and sets the limits.
- Undo: node apply-meetings-a1.mjs --undo (files), then optionally node cleanup-meetings-a1.mjs (database). Restore point tag: before-meetings-v2.
- Database (added by the server on first use): staff_meetings.host_kind, .audience, .open_floor; institutions.meetings_features; tables meeting_invites, meeting_call_prefs, meeting_blocks; platform_settings keys meetings_features, meetings_limits.
- Tested on a local Postgres: 35 server checks (start, branding, invites and every rule, blocks, daily limit, joining, lists, room-key host controls, cancel, switches, directory) and a whole-client bundle check. Not tested: real phones, real LiveKit audio and the open-floor microphone in a live room.


## 2026-11-15 - Meetings v2 stage A2: ringing, reminders, call hours, field-test log

- Plan: "Varsitor Meetings v2 - Revised Build Plan", stage A2. Audio only.
- Ringing: when a meeting is running, people invited to it are rung at once; a planned meeting rings its invited people when the host starts it. The call screen (components/MeetingRingWatcher.jsx, on every page for signed-in staff and students) shows the institution logo, "DUFUHS Meeting" / "DUFUHS Staff Meeting", the caller and Accept / Decline, rings and vibrates for 30 seconds. The phone notification has Accept and Decline (Decline is a signed link, so no page opens). No answer in 30 seconds = missed: a "Missed call" note with Join stays for a day.
- Busy: a page in a live lecture, an exam or another meeting tells the server the person is busy (meeting_presence, 45 seconds), so they are not rung and get a missed-call note instead. No ring sound on exam pages.
- The host sees Ringing / Accepted / Declined / Missed / Busy for each person, live, with Ring again (one person or everyone not here; at most 5 rings per person, 3 for a student host). The host can invite and ring from inside the room too.
- Call hours: a student calling a staff member outside the call hours (Platform admin > Meetings limits, default 07:00 to 20:00, MEETING_TIMEZONE, default Africa/Lagos) does not ring them; a missed-call note is left. Student-to-student calls are not limited by hours.
- Reminders: invited people get a notification 10 minutes before a planned meeting (sweep once a minute in lib/meetingRings.js).
- Field-test log: the host ticks it when starting a meeting. Every 20 seconds each person's page sends connection quality, round trip, lost packets, data used and network type, plus reconnect and ring events (no voices, no chat). Everyone in the room sees that it is on. Kept 14 days; Platform admin > Meetings shows each meeting, a summary per person and a CSV download.
- Optional server setting: PUBLIC_API_URL (Render already sets RENDER_EXTERNAL_URL) for the Decline button on notifications.
- Switches: "Ringing" and "Field-test log" in Platform admin > Meetings (off = as in stage A1).
- Undo: node apply-meetings-a2.mjs --undo (files), then optionally node cleanup-meetings-a2.mjs --yes (database).
- Database (added by the server on first use): meeting_invites.ring_status, .ring_at, .ring_count, .answered_at, .reminded_at, .ring_seen; staff_meetings.test_log; tables meeting_presence, meeting_test_log.
- Tested on a local Postgres: 41 server checks (ring on invite and on start, accept, decline, missed, busy, ring again and its limits, signed Decline link, call hours, reminders, switch off, test log with room key and as a beacon, admin-only view, 14-day purge) plus the 35 stage A1 checks, and a whole-client bundle check. Not tested: real phones (ring sound, vibration, notification buttons) and real LiveKit statistics.


## 2026-11-15 - Meetings v2 stage B: messages and voice notes that get through when the sound does not

- Plan: "Varsitor Meetings v2 - Revised Build Plan", stage B.
- The room's Messages box becomes "Messages and voice notes" (components/MeetingNotes.jsx). Messages and voice notes go through the Varsitor server (routes/meetingNotes.js), not the sound connection, so they still arrive when the sound breaks up. It also shows on the "Reconnecting" and "Could not connect" screens.
- Offline: anything sent while the phone has no internet waits on the phone (IndexedDB, kept even if the page is closed and reopened) and sends itself when the internet is back. Each note carries its own id, so one sent twice is kept once.
- Voice notes: up to 60 seconds, recorded at low quality (about 16 kbps, about 120 KB a minute) and played only when tapped, to save data. A meeting holds up to 20 MB of voice notes; typing still works when that is full.
- Everyone in the meeting, guests included, can use it; the room key proves who they are. The sender or the host / a co-host can delete a note.
- Deleted when the meeting ends (checked every minute) and never kept longer than a day. The audio is stored in the database only for the meeting's length.
- Checks for new messages every 15 seconds while the sound is connected (and at once when someone sends, by a one-byte signal over the sound connection), every 5 seconds while it is not, and every 30 seconds while the page is in the background.
- Switch: "Messages and voice notes" in Platform admin > Meetings (off = the old live-only messages).
- Undo: node apply-meetings-b.mjs --undo (files), then optionally node cleanup-meetings-b.mjs --yes (database).
- Database (added by the server on first use): table meeting_notes.
- Tested on a local Postgres: 20 server checks (typed message, resend kept once, guest voice note, order, playback byte for byte, 60-second and size limits, 20 MB meeting limit, wrong key, another meeting's key, delete rights, switch off, ended meeting, delete on end, one-day limit) plus the stage A1 and A2 checks, and a whole-client bundle check. Not tested: recording on real phones (Android Chrome, iPhone Safari) and the offline queue on a real phone.


## 2026-11-15 - Meetings: an expired sign-in on a device no longer blocks joining

- Since stage A1 the meeting page joins a signed-in student automatically (as it does staff). A phone with an old, expired sign-in saved therefore stopped at "Your session has expired - sign in again" instead of showing the guest form.
- Now (pages/MeetingRoom.jsx): if the automatic join is refused as expired, the page forgets that sign-in and shows the guest form with "Your Varsitor sign-in on this device had expired. Sign in again to join as yourself, or join as a guest below." (or joins with the other sign-in, if the device has one).
- The incoming-call checker (components/MeetingRingWatcher.jsx) stops asking the server with an expired sign-in until the person signs in again. lib/meetingsApi.js errors now carry the HTTP status.


## 2026-11-15 - Meetings: everyone joins muted (open floor removed)

- Owner's choice: everyone joins every meeting muted, small or large, and unmutes themselves to speak (unless the host uses "Let only chosen people speak"). This avoids echo from microphones switched on at the start.
- The stage A1 "open floor" is gone: no tick box on the staff or student start forms (a one-line note says everyone joins muted), no switch or limit in Platform admin > Meetings, the server never sets it, and the room never switches a microphone on by itself (meetings created earlier with it ticked also join muted). The open_floor column stays, unused.


## 2026-11-15 - Meetings v2 stage C: automatic low-data switching from measured loss and delay

- Plan: "Varsitor Meetings v2 - Revised Build Plan", stage C (the last stage; video calls later).
- Every 5 seconds the room measures the person's connection: sound packets lost on the way (sending and receiving), round-trip delay and LiveKit's connection quality.
- Steps: normal (24 kbps speech, 48 kbps music) -> low (12 / 24) -> extra-low (8 / 12, new). Down a step after two bad readings (loss 8% or more, delay 700 ms or more, or quality poor) or one very bad reading (loss 20%, delay 1200 ms, or quality lost); at least 10 s between two steps down. Up a step after 30 s of good readings (loss under 3%, delay under 400 ms); if it has to come straight back down within a minute, it waits twice as long next time (up to 2 minutes).
- The rate is changed in place on the microphone's sender (no re-sending, no gap in the sound). The Low-data button still works: on, the voice stays at low or below; off, back to normal at once.
- The room says when it has lowered the rate, and the Low-data button reads "Low-data: automatic (low / extra-low)". The old one-time switch after 20 s of a weak reading is replaced.
- Field-test log: each switch (from, to, why, loss, delay) and how each device is connected (direct UDP / TCP, or relayed, with "relay/tls" = over the web port 443). The room shows "Connection: ..." while the log is on. Platform admin > Meetings shows the switches and connection types per person.
- Rules in client/src/lib/meetingNet.js (no React, tested on their own).
- Switch: "Automatic low-data switching" in Platform admin > Meetings (off = only the Low-data button). The meeting info (GET /api/meetings/:code) now says smartLowData.
- Strict networks: strict-network-test.ps1 (run as administrator) blocks everything on one Windows computer except web traffic (TCP 80 and 443, and DNS), to check that a meeting still holds sound when only port 443 is allowed; -Off removes the block.
- Undo: node apply-meetings-c.mjs --undo. No database changes.
- Tested: 27 checks on the switching rules (steps down and up, timing, bouncing, the Low-data button, loss counting, connection type), the server checks of stages A1, A2 and B plus 3 for stage C, and a whole-client bundle check. Not tested: real phones on weak networks, and a real strict network.


## 2026-11-15 - Meetings: tidy room layout

- Owner-approved drawing, in its colours (pages/MeetingRoomTidy.css, components/MeetingIcons.jsx: line icons drawn in the app, no icon library).
- Header: white, with the institution's logo and "DUFUHS Staff Meeting" / "DUFUHS Meeting" and the meeting title. Under it a small timer chip ("0:07:35 - ends in 2:52:24", red in the last 10 minutes) and, for everyone but the host, a Leave button.
- Notices are one short line each (host lost connection, only chosen people can speak, several microphones open, weak connection, headphones tip).
- In the meeting: one line per person - coloured initials, name (cut short with ... if long), host / co-host / spotlight pill, raised hand, signal bars (4 green = good, 2 amber = weak, 1 red = lost, grey = not measured) and microphone (green = on, crossed out = muted). The host's and co-hosts' actions (Spotlight, Make co-host, Allow to speak, Mute, Remove) open from a menu button at the end of the line.
- Messages and voice notes: the explanation paragraph is gone; Send and the voice-note button are icons.
- Folded until tapped: "Sound, low-data and invite link" (Microphone, Speaker, Low-data mode, link and Copy link) and, for the host and co-hosts, "Host tools" (Let only chosen people speak, Mute everyone, Music, Invite and ring people, End meeting for everyone). The music player stays mounted while folded, so music keeps playing; listeners see the player in the page while music plays.
- Field-test log wording: "Records only how well each person's internet connection holds up ... It never records what anyone says or types."
- The bottom bar (Unmute, Hand, React) is unchanged. No server or database changes.
- Checked: whole-client bundle, the same JSX check Vercel uses, and screenshots of the participant and host views on a 390-pixel phone screen.


## 2026-11-15 - Meetings: field-test log ticked by default

- Owner's choice: the "Field-test log" box on the staff and student start forms starts ticked; the host can untick it for one meeting. It still records only connection quality (never what anyone says or types), is kept 14 days and only the platform admin sees it. Platform admin > Meetings can still switch the whole feature off.


## 2026-11-15 - Meetings page: compact layout

- Owner-approved drawing (pages/MeetingsCompact.css, scoped to the staff Meetings page; the student page and the meeting room are unchanged).
- A slim dark-green title bar replaces the large banner.
- Start a meeting comes first: title and Start now on one line, a Now / Later switch (Later adds date and time), and the options as chips (green with a tick when on): Guests with link, My institution only, Admit one by one, Singing or music, Field-test log. "What do these options do?" opens a short explanation of each.
- Open now: one line per meeting (name, host, time) with Copy link, Join and, for your own, Invite and ring.
- Scheduled: one line each with the date in a blue label, Copy link, and for your own a menu button with Invite, Edit, Cancel meeting and Start now.
- My room: one line with the link, Copy and Open; the description and the name of the link open with the arrow.
- Calls from students: one line with the current choice and how many you blocked; the choice and the block lists (yours, and the department's for the HOD) open when tapped.
- No server or database changes. Checked: whole-client bundle, the JSX check Vercel uses, and screenshots at phone and desktop width.


## 2026-11-15 - Meetings: microphone help, and 'connection is better'

- components/MicHelp.jsx: when Unmute (or the voice-note button) is refused, a card says why, from the browser's reason and whether the microphone is allowed, blocked or not decided yet: covered (Android will not show the question while another app draws on the screen - close chat bubbles, screen recorders, dimmers), blocked (steps to allow it for Android Chrome, iPhone Safari or a computer), busy (another call is using it), or no microphone found. Try again and Close. The Unmute card sits just above the bottom buttons; the voice-note card sits in the Messages card. Nobody whose microphone works sees it.
- Automatic low-data: once the readings are good again, the notice says "Your connection is better. Your voice goes back to normal shortly" instead of still saying weak (the step back up still waits about 30 seconds, on purpose).
- No server or database changes. Checked: whole-client bundle, the JSX check Vercel uses, and a screenshot of the card on a phone-sized screen with a refused microphone.


## 2026-11-15 - Meetings: low-data switching tuned from the first field test

- Field test (meeting ZU6NQQWF): a phone on 4G lost 11-16% of its sound on the way up to the meeting server, but the listener lost 0% (each packet carries a spare copy of the one before, so the server repairs it). The switch still lowered the phone's voice to extra-low and said "weak". Later the delay rose to 2-7 seconds and both devices reconnected, while LiveKit's score (the signal bars) still said "excellent".
- Now (lib/meetingNet.js): sound lost on the way to you (what you hear) counts from 8% (very bad 20%), as before; sound lost on the way up counts only from 25% (very bad 40%). Delay limits unchanged (700 ms, 1200 ms), which caught the real drop. Replayed against the field-test readings: the phone stays normal; the drop is caught.
- Your own signal bars turn amber while the room's own measurement says your connection is weak, so the bars and the notice agree. Other people's bars still come from LiveKit.
- Field-test log: each entry keeps the time it happened on the device (it showed when it arrived, which made switches 10 s apart look simultaneous); "stats" lossPct is now what that person heard, with the loss going up in sendLossPct; the admin column says "Most sound lost (heard)".
- Tested: switching rules (33 checks, including the field-test replay), server checks of stages A1, A2 (plus 2 for the device time) and B, whole-client bundle and the JSX check Vercel uses.

## Stage D6: Dissection, head and neck (2026-11-16)

Four regions on a new shelf "Dissection · Head and neck", each with original steps, identify lists, clinical notes and 10 self-test questions (40 in all): the posterior triangle of the neck (6 steps); the anterior triangle, with the strap muscles, larynx and trachea, the carotid sheath and the submandibular region (7); the face and parotid region (6); the scalp, temporal and infratemporal fossae and the jaw joint (6).
- Clinical notes: accessory nerve injury at lymph node biopsy and nerve blocks of the brachial plexus; the phrenic nerve and thoracic outlet syndrome; cricothyroidotomy and the laryngeal nerves in thyroid surgery; the carotid pulse, carotid sinus and central lines in the internal jugular vein; removing the submandibular gland (marginal mandibular branch); the danger area of the face; Bell's palsy and parotid surgery; trigeminal neuralgia; scalp wounds and the danger layer; dislocation of the jaw; the inferior alveolar nerve block; the middle meningeal artery and extradural haematoma.
- Engine (dissect.ts): the head and neck models are loaded from the v11 atlas folder (beside the v10 base, as other views already do); a region can join its own skin to the skins of other folders at one height (`skinJoin`), because the head and neck skin and the trunk's skin both cover the neck; a cut plane can come from the side (`clip.x`: the ramus of the mandible taken away to open the infratemporal fossa); structures can be taken from another folder's organ file (the trachea and oesophagus from the thorax); the external and anterior jugular veins count as superficial veins.
- Openings: only dissection or whole-region wording opens these views ("posterior triangle of the neck", "contents of the carotid sheath", "carotid triangle", "dissection of the face", "infratemporal fossa", "layers of the scalp"); names of single structures (facial nerve, accessory nerve, temporomandibular joint, muscles of facial expression) keep opening the atlas and cranial nerve views as before.
- Drawn by Ossevia in the head and neck atlas (marked "added" in its index; checked by an anatomy reviewer in October 2026): the skin, the facial nerve branches, the ansa cervicalis, the cervical plexus rami, the phrenic nerve and the lingual and superior thyroid arteries. Each D6 view says so in its model note, and the source log has a row for them.
- Gaps (text only): the skin nerves of the cervical plexus; the prevertebral fascia; the lymph nodes; the thyroid and parathyroid glands and the laryngeal nerves; the carotid sinus and body; the submandibular and parotid glands and their ducts; buccinator; the supra-orbital, supratrochlear and infra-orbital nerves; the auriculotemporal nerve.
- Known limits: the head and neck skin model has a hole under the chin, so the anterior triangle shows a small gap there before it is cut; the back of the zygomatic arch is part of the temporal bone in the model, so it stays when the ramus is cut away.
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in a test browser (with Play run to the end for the reflect and cut steps); every structure named in the steps, the turned-aside lists and the questions is in the loaded model; the pack check (validatePack) gives no issues; 8,949 sentences from every concept open the same view as before (none changed); new dissection and structure sentences open the intended views; the cubital fossa, pectoral region and vertebral canal dissections still draw as before; `vite build` passes for the main app and the Ossevia app; the licence check passes.

## Stage D7: Dissection, thorax (2026-11-16)

Four regions on a new shelf "Dissection · Thorax", each with original steps, identify lists, clinical notes and 10 self-test questions (40 in all): the chest wall and an intercostal space (6 steps, right side); opening the chest, the pleura and the lungs (7); the heart and great vessels, ending with the inside of the right ventricle (9); the posterior mediastinum and the sympathetic trunk (8). The last three open the chest the same way (skin, fat, pectoral fascia, pectorals turned back, front of the chest wall lifted off) and keep both sides of the body.
- Clinical notes: needles and drains above the rib, shingles, the internal thoracic artery as a bypass graft, the costodiaphragmatic recess and pleural effusion, pneumothorax and the safe triangle, inhaled objects and the right main bronchus, referred heart pain, the anterior interventricular and right coronary arteries, listening areas of the valves, the left atrium and the oesophagus, narrowings of the oesophagus, pleural pain, sympathectomy and Horner syndrome.
- Engine (dissect.ts): a region can load its folder's organs (`organs`: lungs by lobe, heart chambers and valves, airways), with their own colours; a cut can come from the front (`clip.front`: the front of the chest wall lifted off; the front wall of the right ventricle opened); a turned-aside step can take parts right out (`lift`: the lungs lifted out for the posterior mediastinum, so they do not cloud the view).
- Openings: only dissection or whole-region wording opens these views ("contents of an intercostal space", "root of the lung", "dissection of the heart", "interior of the right ventricle", "posterior mediastinum"); "mediastinum", "chest wall", heart and lung sounds, pleural effusion and the coronary arteries by name keep opening their existing views.
- Gaps (text only): the breast and the skin nerves; the superior epigastric artery; the visceral pleura and the fissures (the lobes show them); the pericardium and the thymus; the tendinous cords, the moderator band and the anterior tricuspid leaflet; the thoracic duct, the oesophageal plexus and the splanchnic nerves.
- Known limits: the costal groove is not modelled, so the intercostal vessels and nerve are seen as thin lines in the space; the lower thoracic aorta and oesophagus are partly behind the dome of the diaphragm from the front, so the posterior mediastinum opens looking down from above.
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in a test browser with Play run to the end; every structure named in the steps, the turned-aside lists and the questions is in the loaded model; the pack check gives no issues; every sentence of the library opens the same view as before D6 (none changed); new thorax sentences open the intended views; earlier dissections still draw; `vite build` passes for the main app and the Ossevia app; the licence check passes.

## Stage D8: Dissection, abdomen (2026-11-16)

Four regions on a new shelf "Dissection · Abdomen", each with original steps, identify lists, clinical notes and 10 self-test questions (40 in all): the anterior abdominal wall and the rectus sheath (6 steps, right side); opening the abdomen, the peritoneal cavity and the gut in place (6); the arteries of the gut and the portal vein, with the pancreas, duodenum and spleen (8); the posterior abdominal wall, kidneys, great vessels and lumbar plexus (7). The last three open the wall the same way (skin, fat, deep fascia, front of the wall taken off with the front of the diaphragm) and keep both sides.
- Clinical notes: caput medusae, the TAP block and the dermatome of the umbilicus, the inferior epigastric vessels and the two kinds of inguinal hernia, appendicitis and McBurney's point, the Pringle manoeuvre, a bleeding duodenal ulcer, gallstones with jaundice and pancreatitis, a torn spleen, acute mesenteric ischaemia, portal hypertension, kidney stones and the narrow places of the ureter, nutcracker syndrome, the psoas sign, meralgia paraesthetica.
- Engine (dissect.ts): a step can take out every part whose name matches a pattern (`liftMatch`: the whole gut, its vessels and folds lifted out to show the posterior wall); the superficial epigastric vessels count as superficial (in the fat).
- Openings: only dissection or whole-region wording opens these views ("layers of the anterior abdominal wall", "contents of the rectus sheath", "opening the abdomen", "branches of the coeliac trunk", "formation of the portal vein", "posterior abdominal wall", "relations of the kidney"); the kidney, appendix, femoral nerve, psoas and breathing sentences keep their existing views.
- Gaps (text only): the inguinal ligament, rings and spermatic cord; the layers of the rectus sheath and the arcuate line; the ileum and caecum as separate parts; the mesentery, falciform ligament and epiploic foramen; the superior rectal artery; the perirenal fat and renal fascia.
- Known limits: the ribs are not loaded in the abdomen views, so the liver and spleen are seen without the costal margin over them; the fascia over psoas is left out (no step opens it).
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in a test browser with Play run to the end; every structure named in the steps, the turned-aside lists and the questions is in the loaded model; the pack check gives no issues; every sentence of the library opens the same view as before D6 (none changed); new abdomen sentences open the intended views ("posterior abdominal wall" opens the posterior wall, not the front); earlier dissections still draw; `vite build` passes for the main app and the Ossevia app; the licence check passes.

## Stage D9: Dissection, pelvis and perineum (2026-11-16)

Four regions on a new shelf "Dissection · Pelvis and perineum", each with original steps, identify lists, clinical notes and 10 self-test questions (40 in all): the male pelvis (bladder, ductus deferens, seminal glands, prostate, rectum, root of the penis; 6 steps); the female pelvis (uterus, tubes, ovaries, vagina, bladder, rectum; 5); the pelvic walls and floor (internal iliac artery, sacral plexus and piriformis, levator ani; 6); the female perineum from below in the lithotomy position (superficial perineal muscles, erectile tissue and glands, the pelvic floor from below; 5). The three pelvis regions are opened from the front by taking away the pubic bones and looking in from above, after the abdomen has been emptied (Dissection · Abdomen); the perineum is worked in the turned frame first used for the sole of the foot.
- Clinical notes: the suprapubic catheter, examining the prostate through the rectum, the ureter under the uterine artery in hysterectomy, ovarian pain in the inner thigh, the recto-uterine pouch, the short female urethra, the pudendal nerve block, sciatica from pelvic tumours, the pelvic floor in childbirth and prolapse, horseshoe abscess, episiotomy and the perineal body, Bartholin abscess.
- Openings: only dissection or whole-region wording opens these views ("dissection of the male pelvis", "relations of the prostate", "recto-uterine pouch", "branches of the internal iliac artery", "parts of levator ani", "dissection of the perineum", "contents of the ischio-anal fossa"). "Pelvis", "pelvic floor", "perineum", "uterus", "female pelvis", the urogenital and anal triangles and the perineal body keep opening the atlas and the perineum-triangles views.
- Gaps (text only): the peritoneum and pelvic fascia, the pelvic ureters, the broad, round and ovarian ligaments, the uterine artery, the male perineal muscles and the testis, the pelvic sympathetic trunk and pelvic splanchnic nerves, the pudendal canal and the perineal membrane. The sympathetic trunk in the pelvis atlas folder is its thoracic part, so it is left out of the pelvis views.
- Known limits: the abdomen's skin is not loaded, so the pelvis is seen from above through an open top; the male model has no perineal muscles (they are shown on the female perineum).
- Not done yet (clean-room steps 3 to 6): check against Last's and Cunningham, similarity check, the owner's anatomy review.
- Checks: every step of each region drawn in a test browser with Play run to the end; every structure named in the steps, the turned-aside lists and the questions is in the loaded model; the pack check gives no issues; every sentence of the library opens the same view as before D6 (none changed, after taking out four perineum phrases that belonged to the perineum-triangles view); earlier dissections still draw; `vite build` passes for the main app and the Ossevia app; the licence check passes.

## Stage D10: dissection wording, labels, and steps that show done (2026-11-16)

Owner's report: "turn back" was unclear (a reflected muscle looked white); everything on the screen should be labelled; choosing a step should not need Play; choosing Free mode should play by itself.
- Wording: every "Turn back ..." / "Turn ... aside" step is now "Lift ... aside (reflect)", and the instructions say "lift it aside (reflect it; Play shows this)" in every dissection (D0 to D9). The view descriptions and the Mode and Step hints say how the modes now work.
- Choosing a step in Guided mode shows it done at once (skin opened, fat cleaned, fascia opened, muscles lifted aside, cuts made). Play is optional: it shows the step happening from its start. The viewer tells each model whether Play is running (new hook BuiltAsset.setPlaying).
- Choosing Free mode starts Play by itself (new concept setting play.autoPlay, here mode = free), so the layers peel away in order; switching a layer keeps it running.
- Labels in Guided mode (now up to 16): the step's list as before, plus the deep fascia while a later step still has to open it, every part lifted aside (named "... (lifted aside)"), and the layer of fat ("Superficial fascia (fat)") while it is there. Parts already cut away are not named as lifted. "(left)" names lose the word "muscle".
- Fix: the check that hides names behind other structures now ignores parts that have been cut (rays do not see cut planes), so names behind the lifted chest wall, the removed laminae or the cut ramus show without pressing Play. The "Hidden from this side" note now says to turn the model or go on to a later step.
- Checks: abdominal wall steps 1 to 5, cubital fossa, anterior triangle, heart, vertebral canal and infratemporal fossa drawn without Play with the expected names; Free mode starts Play and keeps it running when a layer is switched; `vite build` passes for the main app and the Ossevia app.

## Dissection clean-room steps 3 and 5: check against Last's and Cunningham; similarity check (2026-11-16)

Owner sent Last's Anatomy (9th edition, McMinn, Churchill Livingstone; Word file of 701 page scans, read by OCR) and a 44-page sample of Cunningham's Manual of Practical Anatomy, 16th edition (2018), Volume 3 (front matter and chapters 1 to 4: head and neck introduction, cervical vertebrae, skull, scalp and face), with the Copyright-Safe Build Plan. As the plan requires, the books were used only to check facts and order; nothing from them was copied into the project, and the working copies were deleted after the check.
- Similarity check (plan step 5): every 8-word run of the dissection text (steps, identify lines, clinical notes, questions, summaries; 25,164 runs) was compared with both books. 81 runs (0.3%) match, all stock anatomical phrases or lists of muscle names ("the marginal mandibular branch of the facial nerve", "flexor carpi radialis, palmaris longus, flexor carpi ulnaris"). No run of 12 words or more matches. Nothing needed rewriting.
- Fact check (plan step 3): 170 statements with hard facts (vertebral levels, nerve roots, attachments, supplies, measurements) were drawn from D0 to D9, and those where books commonly differ were looked up in Last's. Agreed with Last's: spinal cord ends at L1 to L2; aorta divides on L4 (Last's adds "to the left of the midline"); coeliac trunk and superior mesenteric artery at T12 and L1, inferior mesenteric at L3; sigmoid colon becomes the rectum in front of S3; cricoid at C6; ansa cervicalis C1 to C3; lingual artery at the hyoid; pudendal nerve S2 to S4; sciatic nerve L4 to S3; female urethra about 4 cm; parotid duct opposite the upper second molar; inferior pulmonary vein the lowest structure of the lung root.
- Changed to agree with Last's: the accessory nerve runs almost straight down across the posterior triangle from about halfway down sternocleidomastoid (was "downwards and backwards"); the phrenic nerve is C3 to C5, mainly C4; the carotid bifurcation is at about the upper border of the thyroid cartilage, often a little higher near the greater horn of the hyoid; the ureter crosses the pelvic brim where the common iliac artery divides, usually over the start of the external iliac artery (was "crosses the common iliac artery"); the trachea divides at about the sternal angle in the dissected body, lower in a deep breath.
- Disagreement kept (for the owner): Last's gives the pelvic splanchnic nerves as S2, 3; our text says S2 to S4, the more usual figure in current books. Order: Cunningham (2018) opens the face with a midline incision from the root of the nose; Ossevia opens a window over the side of the face because the 3D skin is cut in one window per region. The order of the face and scalp layers otherwise matches.
- Not covered: Cunningham 2018 beyond chapter 4 and the 1940 edition (not sent); the public-domain Cunningham editions can be added later.
- Still to do: the owner's anatomy review (plan step 6).

## Wording: structures drawn by Ossevia are "from anatomical facts", not "after Last's" (2026-11-16)

The public licence file (client/public/medvr/MODELS-LICENCE.txt) said several added structures were drawn "after Last's Anatomy", which could be read as copied from its figures. The records of 27 Oct 2026 show they were drawn on the model's own bones, muscles and vessels from Last's written descriptions ("its wording, tables and figures are not used"), and the owner marked all 18 added structures correct on the review sheet. The wording now says what was done: drawn from anatomical facts, positions checked against Last's Anatomy (9th ed.) and by an anatomy reviewer. Changed: the added nerves of the back, neck and buttock; the nerve to levator ani and nerve to obturator internus; the female perineal muscles; the vagina, female urethra, clitoris, vestibular bulbs and glands; the dermatome and skin-nerve areas (ISNCSCI key sensory points, checked against Last's; nerve areas from the known nerve territories). Two code comments in anatomyAtlasPack.ts were changed to match. Rule for the future: never write "after" a copyrighted book; write "from anatomical facts; checked against …", and never draw from a copyrighted figure.

## Physiology P0: foundation (2026-11-16)
**New group "Physiology"** (shelf "Physiology · Foundation"), listed after Dissection in the lab. Plan approved by the owner on 16 Nov 2026: 115 concepts in 13 stages, P0 to P12, following the units of Guyton and Hall, *Textbook of Medical Physiology*, 12th ed. (2011), in the book's order. Defaults taken when she said "start now": short overviews for biochemistry-heavy topics, built alongside Dissection, OpenStax Anatomy and Physiology 2e as the open second source. The plan is in the owner's Claude doc "Ossevia Physiology: build stages and concept list".
- **Copyright rule (owner, 16 Nov; applies to every physiology stage):** Guyton is the benchmark for facts and normal values only, cited by chapter. No text, captions, figures, tables, redrawn figures, chapter heading order or questions from the book; all wording, questions and graphs are Ossevia's own, and graphs are computed by Ossevia's models. OpenStax is cited by name for facts only (its notice forbids ingesting the book into generative AI without permission). The book's PDF is never added to the repository, the server or any download. Models: Z-Anatomy (CC BY-SA) or Ossevia's own drawings.
- **Files:** `core/physFoundation.ts` (key `phys-foundation`; modes `feedback`, `fluids`; and the shared physiology kit `physTank`, `physBox`, `physArrow`, `PCOL` for later stages), `packs/physiologyConcepts.ts` (`addPhysiologyConcepts`, its sources and "In the clinic" notes), three lines in `kinesiologyPack.ts`, `SHELF_GROUPS` in `MedVRLab.jsx`.
- *Feedback control and homeostasis* (`phys-feedback`, simplified, drawn): negative or positive loop for arterial pressure, body temperature or blood glucose; gain and disturbance. Simulated x' = (D + G·x − x)/τ, which settles at D/(1 − G). Gain −2 leaves 17 of 50 mmHg; −33 leaves 0.29 °C of a 10 °C cold load; positive gain of 1 or more runs away. Sourced: Guyton ch. 1 (gains about −2 and −33). **Teaching values:** the time course, the glucose loop and its gain.
- *Body fluid compartments* (`phys-fluid-compartments`, simplified, drawn tanks to one scale): weight, fat, haematocrit; give water, 0.9% or 3% saline (0 to 3 L) and solve the osmotic balance between the inside and outside of the cells. 70 kg at 15% fat: 43.4 L water (62%), 29.0 L intracellular, 10.9 L interstitial, 3.6 L plasma; 1 L water puts 0.67 L into the cells; 1 L 3% saline pulls 1.56 L out of them (osmolality 290 → 307). Sourced: Guyton ch. 25 (60%, 42 L, two thirds and one third, quarter plasma, blood 7%); OpenStax 26.1 (75% infants, 50 to 60% adults, 45% old age; it gives intracellular fluid as about 60% of body water, Guyton about two thirds: Ossevia follows Guyton and says so); Wang et al. 1999 (73% water in the fat-free mass). **Teaching values:** 290 mOsm both sides, saline at 290 and 1026 mOsm per litre, the splits.
- The "physiology toolkit" in the plan is the shared kit above, not a student concept, so P0 has 2 concepts (the plan's total is now 114).
- **Checks:** `val.cjs` issues 0; `check.cjs` 0 problems; `sp0.txt` 11 of 11; of 3504 older trigger sentences none changed; type check clean.
- **Not changed:** the Study pages still list Physiology as "coming next"; to switch when P3 or P4 lands (owner to confirm).

## Physiology P1: cell and membranes (2026-11-16)
**Shelf "Physiology · Cell and membranes"**, 7 concepts, after the two of P0. Same copyright rule as P0: Guyton and Hall, 12th ed., chapters 2 to 5, is the benchmark for facts and normal values only, cited by chapter; all wording, questions, drawings and graphs are Ossevia's own and the graphs are computed from Ossevia's equations; OpenStax Anatomy and Physiology 2e (sections 3.1, 3.4, 12.4) is cited by name for facts only.
- **Files:** `core/physCell.ts` (key `phys-cell`; modes `diffusion`, `osmosis`, `transport`, `pump`, `nernst`, `goldman`, `protein`; uses the P0 kit), `packs/physiologyP1.ts` (`addPhysiologyP1`, sources `guyton12-ch2` to `ch5` and three OpenStax sections, "In the clinic" notes), `physiologyConcepts.ts` now exports `Cam` and `Helpers` and adds the P1 concepts after P0's, two lines in `kinesiologyPack.ts` (import and registry).
- *Diffusion across a membrane* (`phys-diffusion`): substance, the two concentrations, area, thickness; net flux = P · A · ΔC ÷ Δx and a graph of flux against thickness. Twice as thick, half the flux; equal concentrations, no net flux. **Teaching values:** arbitrary units, relative permeabilities (oxygen 1, water 0.4, sodium 0.02, glucose 0.001).
- *Osmosis and tonicity* (`phys-osmosis`): a drawn red cell in 0.9%, 0.45% or 3% saline, water, urea at 290 mOsm, or a chosen strength. Volume = 0.4 + 0.6 × 290 ÷ tonicity: 0.45% gives 160%, 3% gives 57%; it bursts at 170% (below about 134 mOsm), and in water or urea. Osmotic pressure 19.3 mmHg per mOsm (Guyton ch. 4). Urea is isosmotic but hypotonic (Guyton ch. 25). **Teaching values:** 290 mOsm inside, 40% osmotically inactive, bursting at 170%, 3% saline as 1026 mOsm.
- *Channels, carriers and pumps* (`phys-transport`): six routes (lipid, channel, carrier, pump, co-transport, counter-transport), concentration and ATP; direction, energy, and rate against concentration (straight line, or a carrier that saturates, maximum 10, half at 4 mmol/L: 71% at 10, 83% at 20). Without ATP the pump stops at once and secondary transport falls to 30%. **Teaching values:** the rates and those constants.
- *The sodium–potassium pump* (`phys-na-k-pump`): the four steps (3 Na⁺ out, 2 K⁺ in per ATP), and the pump stopped by lack of ATP or by digoxin/ouabain, with time since it stopped (0 to 180 min). Working: −91 mV including the pump's −4 mV (Guyton ch. 5). Stopped for 60 min: Na⁺ inside 81, K⁺ inside 77 mmol/L, cell 119%, −71 mV. **Teaching values:** the time constant of an hour, the end points and the swelling.
- *Equilibrium potential* (`phys-nernst`): K⁺, Na⁺, Cl⁻ or Ca²⁺, each side as % of normal, temperature; E = (RT ÷ zF) ln(Co ÷ Ci) with the real constants (61.5 mV per tenfold at 37 °C). K⁺ −95.0 mV (Guyton, with 61, says −94), Na⁺ +61.9, Cl⁻ −86.8, Ca²⁺ +134.8; outside K⁺ doubled, −76.5. **Teaching value:** inside Ca²⁺ 0.0001 mmol/L.
- *Resting membrane potential* (`phys-resting-potential`): outside K⁺ (1 to 12 mmol/L), sodium permeability (0.2 to 20% of potassium's), pump on or off; Goldman–Hodgkin–Katz for K⁺ and Na⁺ (chloride at equilibrium) plus the pump's −4 mV. Normal −91 mV (Guyton: about −94 for K⁺ alone, −86 with the sodium leak, −90 with the pump); K⁺ 8 mmol/L, −76; K⁺ 2.5, −100. OpenStax gives −70 mV as the usual figure for cells in general; Ossevia follows Guyton's large nerve fibre and says so.
- *Cell organelles and protein making* (`phys-protein-synthesis`, a short overview as chosen): a drawn cell; six steps from gene to destination (secreted, membrane, or lysosome).
- **Checks** (the hand-over tools were not attached, so equivalent checks were rebuilt on the library's own `validatePack` and `matchConcept`): pack issues 0; every physiology title and trigger opens its own concept; `sp1.txt` 31 of 31 (27 P1 and neighbour sentences, including MRI diffusion, isotonic contraction and the hypotonic child, plus 4 P0 sentences); of 3950 older title and trigger sentences, none changed; type check clean; screenshots of every mode, paused and playing.

## Physiology P2: nerve and muscle (2026-11-16)
**Shelf "Physiology · Nerve and muscle"**: 7 new concepts and 3 links. Same copyright rule as P0 and P1: Guyton and Hall, 12th ed., chapters 5 to 8, gives facts and normal values only, cited by chapter; all wording, questions, drawings and graphs are Ossevia's own; OpenStax Anatomy and Physiology 2e (sections 10.3, 10.5, 10.8) is cited by name only. Built on P1 (installer `install-physiology-P1.ps1`), which has to be installed first.
- **Links, not repeats (the plan's rule):** a new optional field `alsoOn` (types.ts) lists other shelves that also show a concept; the lab's View list (MedVRLab.jsx) shows a linked concept after the shelf's own ones, as "Title (from Kinesiology)". `length-tension` (Biomechanics), `motor-units` (Kinesiology) and `nerve-conduction-study` now also appear on Physiology · Nerve and muscle. So the plan's "Length–tension" became the sarcomere part of *Sliding filaments*, and "Motor units and fibre types" became the link plus the fibre types in *Twitch*. Nothing else reads `alsoOn`.
- **Real models now used** (Z-Anatomy, upper and lower limb): the median nerve, biceps brachii (both heads), soleus, gastrocnemius (both heads), brachial artery. They are loaded by name with `loadReal` and fitted beside the drawing; if a model is missing, the drawing still works.
- **Files:** `core/physNerve.ts` (key `phys-nerve`; modes `ap`, `refractory`, `conduction`, `nmj`; exports `hhRun`, `hhThreshold`, `spikeCount`, `toDisplayMv`, `neededCurve`, `loadReal`, `fitInto`, `ionChannel`, `eppOf`), `core/physMuscle.ts` (key `phys-muscle`; modes `sliding`, `twitch`, `smooth`; exports `activeForce`, `forceTrain`, `fusionRate`), `packs/physiologyP2.ts` (`addPhysiologyP2`, sources, notes, links), and small changes to `physiologyConcepts.ts`, `kinesiologyPack.ts` (2 imports, 2 registry lines), `types.ts` and `MedVRLab.jsx`.
- *The action potential* (`phys-action-potential`): the Hodgkin–Huxley equations (1952) with the gates sped up 3.8 times (a spike of about 0.7 ms), the voltage shown on Guyton's large-nerve scale (rest −90; at 1.5 × threshold the peak is +34 mV). Stimulus 0 to 3 × threshold (threshold 15.8 µA/cm² for 0.5 ms), local anaesthetic (half the sodium channels blocked: no spike at 1.5 ×, a smaller one at 3 ×), tetrodotoxin, and a time slider. A potassium-channel blocker was tried and dropped: in this model it gives repeated firing rather than a slow fall. **Teaching values:** the speed-up and the voltage rescale.
- *Refractory periods* (`phys-refractory`): two stimuli; the strength needed for a second spike is computed for each interval. Model: absolute up to about 1.8 ms, relative up to about 5.3 ms (Guyton: about 0.4 ms absolute in large myelinated fibres; this is said on screen).
- *Conduction* (`phys-conduction`, real median nerve): myelinated speed 6 m/s per µm (Hursh 1939, capped at 120), unmyelinated √diameter, damaged myelin a quarter. 15 µm gives 90 m/s (11 ms over 1 m); 1 µm bare, 1.0 m/s; damaged, 23 m/s. **Teaching values:** the √d rule, the quarter, the fibre-class labels.
- *Neuromuscular junction* (`phys-nmj`): five steps; normal, myasthenia gravis, neostigmine, both together, curare, botulinum toxin; impulse 1 to 10 of a 3-per-second train. End-plate potential 60 mV, needing 20 (×3, Guyton's safety factor); myasthenia 24 then 18 mV at the 5th impulse (fails); with neostigmine 28 (holds). **Teaching values:** those numbers, the run-down to 75%.
- *Sliding filaments and cross-bridges* (`phys-sliding-filaments`, real biceps): calcium, ATP (rigor without it), sarcomere length 1.4 to 3.8 µm; the A band stays 1.6 µm. Force from the overlap: 100% at 2.0 to 2.2 µm (Guyton), 43% at 3.0, 0 at 3.6. **Teaching values:** the filament lengths and the passive curve.
- *Twitch, summation and tetanus* (`phys-twitch-tetanus`, real soleus and gastrocnemius): twitch 1/5 s and 1/15 s (Guyton); summed twitches with saturation; fused at about 27 per second (soleus) and 76 (gastrocnemius); slow and fast fibre types. **Teaching values:** the twitch shape, the saturation curve, a twitch at 20% of the maximum.
- *Smooth muscle* (`phys-smooth-muscle`, real brachial artery): resting tone, noradrenaline (radius 83%, flow 48%), nitric oxide (108%, 138%); calcium–calmodulin–MLCK, latch; the time course beside a skeletal twitch (Guyton: about 30 times as long). **Teaching values:** the tone levels, the radius change, the curve.
- **Checks:** pack issues 0; every physiology title and trigger opens its own concept (3 P2 triggers that tied with Guillain–Barré and central sensitisation were dropped); `sp2.txt` 69 of 69 (P2 sentences, neighbours such as the lumbar X-ray "end plates", saltatory conduction, NMES and nerve excitation, and all P0 and P1 sentences); of 3950 pre-P1 and 4069 pre-P2 title and trigger sentences, none changed; type check and lint clean; MedVRLab lint warnings unchanged (3, all older); readouts and screenshots of every mode, paused and playing.

## Physiology P3: the heart (2026-11-16)
**Shelf "Physiology · The heart"**: 11 concepts and 2 links. Same copyright rule as P0 to P2: Guyton and Hall, 12th ed., chapters 9 to 13, 21 and 23, gives facts and normal values only, cited by chapter. No figure is redrawn: the cardiac cycle (the "Wiggers" picture), the pressure–volume loop, the Starling curves, the ECG traces and the coronary flow are computed by Ossevia's own heart model. OpenStax 19.2 and 19.3 are cited by name only. Built on P2 (commit 48f501c).
- **Links, not repeats:** `heart-auscultation` and `ecg-electrode-placement` (Cardiorespiratory) are now also listed on the heart shelf (`alsoOn`); the new valves concept leaves "heart sounds", "murmur" and "first/second heart sound" to the auscultation concept, and the axis concept leaves "limb leads" to electrode placement; "angina" stays with cardiac rehabilitation.
- **Real models:** the Z-Anatomy thorax heart (four chambers, valve leaflets, papillary muscles), aorta, pulmonary trunk, venae cavae, coronary arteries and veins, vagus and sympathetic trunks, placed with one fixed transform (`toScene`). Drawn: the conduction pathway (approximate positions), valve rings, lead lines and vectors, the coronary narrowing, and the two cells of the action-potential view.
- **Files:** `core/physHeartModel.ts` (no three.js: `beat` time-varying elastance left ventricle (Suga et al. 1973) with a compliant left atrium filled from the lung veins, mitral and aortic valves that can be narrowed or leak, and a two-element aorta; `ecgStrip`/`rhythmEvents` synthetic lead II for 11 rhythms; `ventricularAp`, `sinusAp`; `hrFromTone`; `coronary`), `core/physHeart.ts` (key `phys-heart`, 11 modes), `packs/physiologyP3.ts` (`addPhysiologyP3`, sources `guyton12-ch9` to `ch13`, `ch21`, `ch23`, `suga1973`, OpenStax 19.2 and 19.3, notes, links), two lines each in `physiologyConcepts.ts` and `kinesiologyPack.ts`.
- **The model at normal settings** (72 per minute): end-diastolic 108 mL, end-systolic 43 mL, stroke volume 65 mL, ejection fraction 60%, aorta 115/73 mmHg, output 4.7 L/min, end-diastolic pressure 8 mmHg (Guyton: 110 to 120, 40 to 50, 70 mL, 60%, 120/80). At 150 per minute the filling volume falls to 87 mL and the stroke volume to 40 mL. Filling 18 mmHg gives a stroke volume of 80 mL (Starling); afterload ×1.8 gives an end-systolic volume of 55 mL; contractility ×1.8 gives 31 mL. Severe aortic stenosis gives a peak gradient of 112 mmHg; aortic regurgitation gives 101/44 mmHg; severe mitral regurgitation sends 43 of 98 mL back; mitral stenosis gives a mean gradient of 7 mmHg with a left atrial pressure of 13. **Teaching values:** all the model constants, and the rise in lung pressure that comes with each valve lesion.
- *Cardiac action potentials* (drawn cells): ventricular rest −90, plateau about 0.3 s (shorter at fast rates); sinus node −60 to −40 then fires; rate from the autonomic drive (75 at rest, 159 sympathetic, 30 strong vagal). *Conduction system*: Guyton's times (AV node at 0.03 s, held 0.09 s, ventricles at about 0.16 s); first-degree block (PR 0.31 s), left or right bundle branch block (QRS 0.13 s), complete block. *ECG*: lead II built wave by wave, PR 0.16, QRS 0.08, QT 0.4·√RR (0.36 s at 75). *Axis*: −90 to +180°, each lead the projection of a 1.5 mV vector; Einthoven's law shown. *Arrhythmias*: 11 rhythms as six-second strips with what to do. *Cardiac cycle*, *pressure–volume loop*, *Frank–Starling*: from the beat model. *Autonomic control*: rate 100 + 110·S − 70·V; force, filling and resistance gains (resistance falls with sympathetic drive, as in exercise, which the screen says); output 5.2 at rest and 10.8 L/min with strong sympathetic drive. *Valves and murmurs*: four lesions at three severities, with a sound trace computed from the flow. *Coronary flow*: left flow = (aortic − 0.9 × LV pressure)/R, right with 0.3; rest 225 mL/min (Guyton); a narrowing (resistance ∝ 1/(1 − s)⁴) limits flow in hard exercise at 70%, in brisk walking at 80% and at rest at 90%.
- **Checks:** pack issues 0; every physiology title and trigger opens its own concept (7 P3 triggers that tied with older concepts were dropped); `sp3.txt` 113 of 113 (P3, heart neighbours such as auscultation, ECG electrodes, rehabilitation, electrical safety, dissection and blood pressure, and all P0 to P2 sentences); of 3950, 4069 and 4207 older title and trigger sentences, none changed; type check and lint clean; readouts of every mode (no graph or bar while answers are hidden); screenshots of every mode, paused and playing.


## 2026-11-16 - Meetings: sound fix (clearer voices, smoother playback, Krisp)

- Field test (meeting 34MCNHB2, 15 Nov, South Africa - Nigeria, 50 min): noisy, unclear, breaking; WhatsApp and Zoom did better. The log showed almost no sound lost on the way to either person (0% in nearly every reading; loss going up was repaired at the server), but voices were squeezed to 8-12 kbps again and again (16 and 14 switches; one person had low-data mode on throughout), mostly because of short delay spikes, and stalls of 1-6 s broke speech.
- Voices: speech 32 kbps (low-data 24), music 48 (low-data 32); automatic steps 32 / 24 / 16 kbps for speech, never lower.
- Switching (lib/meetingNet.js): only sound really lost counts - heard loss 8% for 15 s (or 20% for 10 s), loss going up 40% for 15 s (or 60% for 10 s). Delay spikes and LiveKit's score no longer switch. Replayed against both field tests: 30 switches became 2, and 10 became 0.
- Smoother playback (lib/meetingSound.js): each device keeps about 0.2 s of incoming sound in reserve (jitterBufferTarget), so short stalls do not break speech.
- Krisp noise removal (@livekit/krisp-noise-filter 0.4.6, LiveKit Cloud, included in the Ship plan): an AI filter on the microphone, about 2 MB downloaded the first time a person unmutes (never for listeners) and kept by the browser; "low" model on low-end phones. Not on Safari (iPhones keep the browser's own noise removal); off in music meetings; starts off on phones saving data or in low-data mode. Each person can switch it in "Sound, low-data and invite link"; Platform admin > Meetings can switch it off for everyone.
- Field-test log: each reading also records noise removal (on / off / not on this browser) and the playback reserve.
- Tested: switching rules (24 checks plus replays of both field tests), server checks of stages A1, A2 and B, whole-client bundle, the JSX check Vercel uses, and a render of the room on a phone-sized screen. Not tested: Krisp itself (it needs a real LiveKit Cloud meeting) and real calls.


## 2026-11-16 - Build fix: Krisp kept out of the offline copy

- The Vercel build stopped after the sound fix: vite-plugin-pwa refuses files over maximumFileSizeToCacheInBytes (3 MB), and the Krisp filter chunk is 6.1 MB (2 MB compressed).
- Krisp is now imported through client/src/lib/krispFilter.js, so its chunk is named krispFilter-*.js, and vite.config.js lists it in workbox globIgnores with the 3D lab and other large, rarely used files. It is never pre-downloaded; the browser fetches it the first time someone unmutes in a meeting and keeps it.
- Checked with the real build (vite build with vite-plugin-pwa): built; precache 130 files, 3.05 MB; krispFilter chunk 6.1 MB not precached.

## Physiology P4: the circulation (2026-11-16)
**Shelf "Physiology · The circulation"**: 11 concepts and 4 links. Same copyright rule as P0 to P3: Guyton and Hall, 12th ed., chapters 14 to 22 and 24 (and 38 for lung oedema), gives facts and normal values only, cited by chapter. No figure is redrawn: the pressure profile, the pulse in a stiff aorta, the Starling forces along a capillary, the lymph and interstitial volume curves, the autoregulation curve, the renal output curves, the cardiac output and venous return curves and the courses of heart failure and shock are all computed by Ossevia's own circulation model, which runs the P3 heart model (`beat()`, unchanged). OpenStax 20.2, 20.3 and 20.4 are cited by name only. Built on P3 (commit 78024e8).
- **Links, not repeats:** `blood-pressure-cuff`, `exercise-heart-rate-bp`, `lymphatic-drainage` and `leg-ulcers-buerger` are now also listed on the circulation shelf (`alsoOn`). The P2 smooth muscle view keeps its one-artery fourth-power rule; the new Poiseuille concept adds length, viscosity, series and parallel and says so. Two P4 triggers that tied with older concepts were dropped ("lymphatic system" stays with lymphatic drainage, "reactive hyperaemia" with leg ulcers).
- **Real models:** Z-Anatomy arteries and veins of the thorax, abdomen, right upper and lower limb; the heart chambers and lungs; the kidneys, ureters, adrenal glands, abdominal aorta and renal vessels; the calf muscles; the leg's skin; the vagus and sympathetic trunks. Vessels are coloured by the computed pressure at their height. Drawn: the magnified Poiseuille segment, the capillary and tissue, the lymph vessels and inguinal node, the cuff, the carotid sinus marker, the pulse-wave ring and the drops in the ureters.
- **Files:** `core/physCircModel.ts` (no three.js: `poiseuille`, `pressureProfile`, `windkessel`, `capillary`, `oedema`, `localFlow` and `hyperaemia`, the whole circulation (`coCurve` from `beat()` at each right atrial pressure, `venousReturn`, `equilibrium`, `eqU`), the baroreceptor reflex (`reflexSteady`, `baroCourse`), the kidneys (`renalPressure`, `renalCourse`), `failureCourse`, `shockCourse` with six causes), `core/physCirc.ts` (key `phys-circ`, 11 modes), `packs/physiologyP4.ts` (`addPhysiologyP4`, sources `guyton12-ch14` to `ch20`, `ch22`, `ch24`, `ch38`, OpenStax 20.2 to 20.4, notes, links), two lines each in `physiologyConcepts.ts` and `kinesiologyPack.ts`.
- **The circulation at normal settings:** output 4.77 L/min at a right atrial pressure of 0, mean systemic filling pressure 7 mmHg, resistance to venous return 1.47 mmHg per L/min, aorta 115/73 (Guyton: 5 L/min, 7 mmHg, 1.4). Mean arterial pressure is worked out as output × resistance + right atrial pressure (beat() gives the pulse shape). Transfusing 1 L moves the crossing to 5.6 L/min at +5.8 mmHg; half heart strength to 3.8 L/min at +1.4. **Known difference:** Ossevia's heart levels off at about 7 L/min with resting drive, where Guyton's normal heart reaches about 13; the screen says so.
- **Reflex and stress tests:** the baroreceptor gain is about −2 to −3 for small changes (Guyton −2); standing up (400 mL pooled) dips the mean pressure to 70 and the reflex brings it to 89; a 500 mL bleed dips it to 56 and back to 85; carotid sinus pressure lowers it to 70 with a heart rate of 53. Blood loss with reflexes: 10% keeps about 90% of pressure and output; 30% recovers (nonprogressive); 35% turns irreversible after about 3.5 h; 40% is irreversible at about 86 min and fatal at about 2 h unless blood is given (at 30 min it is rescued, at 90 min it fails); 45% is fatal in under an hour; without reflexes 20% is fatal (Guyton: 10% little effect, 30 to 40% survivable with reflexes, 15 to 20% without, 40 to 45% fatal). Septic shock keeps a high output at first; neurogenic shock slows the heart. Heart failure at 40% strength compensates over two weeks (output 4.1 L/min, right atrial pressure 13 mmHg, 1.8 L extra volume); at 20% it decompensates (right atrial pressure 24, lungs flooding), helped by an inotrope or held by a diuretic.
- **Other views:** Poiseuille (1 mm, 10 cm, 10 mmHg: 97 mL/min; half the radius: a sixteenth); pressures round the circulation (standing: foot veins 77 mmHg, walking 19); compliance (a third of young compliance: 164/40, pulse pressure 123, same mean); Starling forces (17.3, −3, 28, 8: net +0.3 mmHg, 2 mL/min); oedema (safety margin 17 mmHg; lymph blocked or protein low or capillaries leaky gives oedema); local flow (3.5 mL/min per 100 g at rest, 52.5 at 15 × metabolism, held from 70 to 175 mmHg); kidneys (six times the salt: +8 mmHg; with angiotensin fixed: +31; resistance doubled alone: 164 at half a day, back to 100 by day 10). **Teaching values:** all the model constants, reflex gains and time constants, the shock and failure rates, and the size of each cause.
- **Checks:** pack issues 0; every physiology title and trigger opens its own concept; `sp4.txt` 159 of 159 (P4, circulation neighbours, and all of sp3); of 4399 older title and trigger sentences, none changed; type check and lint clean for the P4 files (the four `kineSlice.ts` type errors are older and unchanged); readouts of 61 view states (no graph or bar while answers are hidden, no NaN); screenshots of every mode, paused and playing; production build passes.


## 2026-11-16 - Lectures held in class (part 1: recording lectures and attendance)

- Why: so the course coordinator and HOD can see who is delivering lectures held in the classroom, and so class attendance counts with online attendance.
- Lecturer (Classroom page, "Held in class" card): Start in-class lecture (topic, type: lecture / practical / tutorial / clinical, week and venue optional) shows a 6-digit check-in code that changes every minute, with a QR code, a "Show bigger" view for the projector, and the count checked in; End lecture. Only one in-class lecture runs per course at a time. A lecture left running ends itself after 4 hours and counts 2 hours (flagged "ended automatically").
- Record a lecture already held: up to 7 days back, 10 minutes to 6 hours, not in the future; older needs the HOD (part 2). Flagged "recorded after the lecture".
- Attendance for an in-class lecture: students check in with the code (current or previous minute accepted; 20 tries per 5 minutes) or by scanning the QR; the lecturer can also tick names, or download the Excel template (the course's students, present already filled with Y) and upload it back. Unknown matric numbers are reported by row. Every change is logged (lecture_mark_log). Changes allowed by the lecturer who held it or the course coordinator, up to 7 days after; others teaching the course can view.
- Co-lecturers' in-class lectures count straight away (decided by Uchay).
- Course attendance (lecturers' sheet, students' own) now counts online and in-class lectures together, labelled "online" / "in class".
- HOD/Dean staff activity shows "Teaching in class now" / "Taught in class (type)" with minutes and students present.
- Database: new columns on lectures (class_type, venue, checkin_secret, recorded_after, auto_ended), kind 'inclass', tables lecture_marks and lecture_mark_log; all added by the server itself when first used.
- New client package: qrcode 1.5.4.
- Part 2 (next): semester dates and break weeks, expected hours per course from credit units (minimum 2 a week), the Lecture delivery summary for HOD and coordinators, late-entry requests, and the optional location check.
- Tested: 38 server checks (code rules, start, check-in, end, tick list, Excel download and upload, 7-day limits, who may change what, auto-end, combined attendance, HOD activity), earlier meetings and access tests, a real Vite build, and renders of the four screens. Not tested: on real phones in a classroom.

## Physiology P5: body fluids and kidneys (2026-11-16)
**Shelf "Physiology · Body fluids and kidneys"**: 10 concepts and 3 links. Same copyright rule as P0 to P4: Guyton and Hall, 12th ed., chapters 25 to 31, gives facts and normal values only, cited by chapter. No figure is redrawn: glomerular filtration, autoregulation, the tubule, clearances and the glucose transport curve, the medullary gradient, the water balance course, the hormone curves, the acid–base graph and the diuretic effects are all computed by Ossevia's own kidney model. OpenStax 25.5, 25.6, 25.8 and 26.4 are cited by name only. Built on P4 (commit 9d63b24).
- **Links, not repeats:** P0's `phys-fluid-compartments`, P4's `phys-renal-pressure-control` and P1's `phys-na-k-pump` are now also listed on this shelf (`alsoOn`). Six P5 triggers that tied with P1 concepts were dropped ("transport maximum" and "sodium glucose cotransport" stay with membrane transport; hyper- and hypokalaemia with the resting potential); specific longer patterns catch kidney sentences instead (for example "thiazides cause hypokalaemia").
- **Real models:** Z-Anatomy kidneys, ureters, adrenal glands, abdominal aorta, renal arteries and veins, and the lungs. Drawn: the nephron with its cortex and medulla (the medulla coloured by the computed osmolality), the glomerulus and its arterioles, the macula densa, the hypothalamus and pituitary, and the moving particles.
- **Files:** `core/physKidneyModel.ts` (no three.js: `glomerulus` (filtration integrated along the capillary with the Landis–Pappenheimer oncotic pressure and the resistances in series), `autoregulate`, `tubule` (six segments, eight substances, diuretic blocks), `clearance` and `gluReabs` (splay), `medulla` (stepwise countercurrent multiplier with vasa recta washout and urea) and `urineOsm`, `waterCourse`, `raas` (uses P4's `renalPressure`), `acidBase`, `diuretic`), `core/physKidney.ts` (key `phys-kidney`, 10 modes), `packs/physiologyP5.ts`; `core/physCirc.ts` now exports its scene helpers (`real`, `asset`, `tubeAlong`, `centreline`, `dots`, `vessels`, `HEART`, `BODY`) and reaches the lymph vessels' material through the mesh; two lines each in `physiologyConcepts.ts` and `kinesiologyPack.ts`.
- **Viewer rule found:** the viewer clones every material in a scene when a concept loads, so drawn parts must reach their material through the mesh at each update (real parts load later and are not affected). This fixes P4's lymph vessels, which never turned grey when blocked.
- **The kidney at normal settings:** GFR 124 mL/min, renal blood flow 1100, filtration fraction 0.21, glomerular pressure 60 mmHg; autoregulation holds GFR from 75 to 160 mmHg; urine 1.15 L/day at 726 mOsm/kg with half ADH (0.57 L at 1403 with full ADH, 17 L at 50 without); sodium excreted 130 mEq/day (0.5% of filtered), potassium 93; clearances inulin 125, creatinine 137, PAH 585, urea 54, sodium 0.6, potassium 15 mL/min; glucose appears in the urine from about 200 mg/dL with a transport maximum of 375 mg/min. **Known difference:** this model's oncotic pressure rises a little more steeply than the textbook's, so the net filtration pressure is about 6 rather than 10 mmHg for the same GFR; the screen says so.
- **Stress tests:** moderate efferent constriction raises GFR (141), strong lowers it (109); medullary tip 1432 mOsm/kg with ADH (urea 520), 413 with the loop pump blocked; about 80% of a 1 L drink is cleared within 3 hours as ADH falls to zero; central diabetes insipidus keeps sodium at 146 with thirst, 156 after a day without water; SIADH lowers sodium slowly (139 at 48 h); five times the salt lowers renin to 0.3 and aldosterone to 0.6 with pressure +7 mmHg; Conn's gives potassium 3.1 and pressure 117, Addison's potassium 5.8 and pressure 78, an ACE inhibitor potassium 4.4; metabolic acidosis (bicarbonate 16) has pH 7.22 uncompensated and 7.32 with PCO₂ 32; diuretics excrete 20.8% (loop), 4.6% (thiazide), 3.7% (acetazolamide, with 15% of bicarbonate lost), 2.4% (mannitol), 2.1% (amiloride) and 1.6% (spironolactone) of filtered sodium, with potassium and calcium moving the textbook way. **Teaching values:** segment shares, limits, gains, set points, rates and drug block sizes.
- **Checks:** pack issues 0; every physiology title and trigger opens its own concept; `sp5.txt` 201 of 201 (P5 and all of sp4); of 4563 older title and trigger sentences, none changed; type check and lint clean for the P5 files (the `kineSlice.ts` type errors are older and unchanged); readouts of 77 P5 states and 61 P4 states (no graph or bar while answers are hidden, no NaN); screenshots of every mode, paused and playing; production build passes.


## 2026-11-16 - Lecture delivery tracking (part 2: semester dates, hours, HOD summary, late entries, location check)

- Needs part 1 (lectures held in class) installed first.
- Semester dates: the institution admin sets start, end and break weeks for a session and semester (Institution admin > Structure); an HOD can set different dates for the department, or go back to the institution's (Lecture delivery > Semester dates). Week 1 starts on the start date.
- Expected hours: max(2, credit units) hours a week, which the HOD can raise (2 to 30), times the teaching weeks that have fully passed (break weeks left out), so nothing is expected in week 1.
- Delivered: every online (live) and in-class lecture held in the semester, each counted at most 6 hours; late entries count only once approved. Green 90%+, amber 60-89%, red under 60%.
- Lecture delivery page for the HOD and Dean (new tab) and a box for the course's lecturers on the Classroom page; each course opens to its lectures; Excel download.
- Late entries: a lecture more than 7 days ago (up to 180) needs a reason and goes to the HOD; it does not count, and attendance cannot be marked, until approved. Approving opens its attendance for 7 days; rejecting needs a note the lecturer sees. Pending requests show in the HOD's bell.
- The HOD can reopen attendance on an older in-class lecture for 7 days.
- Location check (department switch, off by default): the lecturer's phone records where the class is at Start; students must be within 150 m (plus the phone's accuracy, up to 100 m) to check in; otherwise they ask the lecturer to tick them.
- Database: tables semester_calendars, course_hours, department_delivery_settings, inclass_late_requests; lectures gain approval, marks_unlocked_until, geo_lat, geo_lng. All added by the server itself when first used.
- Tested: 48 server checks (weeks and bands, dates and who may set them, summary sums, the 6-hour cap and 2-hour minimum, department dates over institution dates, hours, Excel, late entry approve and reject, reopening, location near and far), part 1's 38 checks, earlier meetings and access tests, a real Vite build, and renders of the new screens. Not tested: location on real phones in a lecture hall.


## 2026-11-17 - Location check for in-class check-ins: on by default

- Why (Uchay): in-class check-in should prove the student is in the room, so a code forwarded to someone at home does not work.
- On for every department unless the HOD turns it off (Lecture delivery > Semester dates).
- Start form: "Check students are in the room", ticked by default; the lecturer can untick it for one lecture where phones get no location (basement lab, ward).
- Distance: 200 m (was 150 m) plus the phone's own accuracy, up to 100 m. Students refused are told to ask the lecturer to tick them.
- Tested: 54 lecture-delivery checks (default on, skip for one lecture, HOD off and on, 170 m accepted, 1 km refused), part 1's checks, a real Vite build and a render of the Start form.


## 2026-11-17 - Location check: clearer messages, waits longer on laptops

- Found when Uchay tested on her Windows laptop: the same general message whatever went wrong.
- Finding the location: an accurate fix for up to 15 s (phones answer at once), then a rough Wi-Fi fix for up to 30 s (laptops without GPS). The button says "Finding your location..." meanwhile.
- The message now says which problem it is: blocked for this site (how to allow it), the device cannot find its location (Windows settings, or phone Location on), took too long, or the browser cannot share location; lecturers are reminded they can untick the check for this lecture, students that they can ask to be ticked.
- Tested: a real Vite build, and in Chrome with location allowed (found at once) and blocked (the blocked message).


## 2026-11-17 - Student portal: side menu

- Why (Uchay): the student top bar had nine buttons. Now a side menu like the lecturers': Learning (My courses, Check in, Ossevia), Communication (Meetings, Messages with the unread count), My account folding open (Account security, Subscription, Tutorials). The top bar keeps the name line, the survey prompt and Sign out.
- The menu shows on the portal, Check in, Meetings, Messages, Account security, Subscription and Tutorials; the 3D lab stays full-screen. On a phone it is a drawer that closes after a tap. "Back to portal" buttons removed (My courses is in the menu).
- Ossevia always shows, as for lecturers (before, the student switch hid it). Who gets in is unchanged and decided by the lab page: pilot students go in; others see "The 3D lab isn't open to students yet"; anyone with access once it opens or with a plan goes in.
- Tested: a real Vite build, and renders on desktop and phone.


## 2026-11-17 - Live lectures: fast End, recording saved in the background, notes kept as uploaded

- Found from Uchay's report (ending a live lecture takes long; after it you can't find the lecture properly; notes come out unlike what was uploaded).
- End: the server no longer waits for the AI quiz; it is made in the background and Classroom shows "generating" until done, failed or skipped. The lecturer goes back to Classroom at once.
- Recording: it keeps uploading in the background on Classroom with a progress bar, a warning before the tab is closed, and on failure Try again / Save it to this computer / Discard (it stays in the tab, so nothing is lost). Before, End waited for the whole upload and a failure was only written to the browser's hidden log.
- Students see "Watch recording" only when a recording exists, otherwise "No recording yet".
- Notes: an uploaded Word / PDF / PowerPoint file is now kept as uploaded (table lecture_note_files, in lecture storage) and students open (PDF, in the browser) or download exactly that file; its text is still added to the notes box for the AI quiz. Typed notes alone still download as text. Lecturers see the files under Lecture notes and can remove one.
- Still to do (after Uchay's screenshots): upload the recording in pieces during the lecture, and look at what the ended-lecture page shows.
- Tested: 9 server checks (file kept and returned byte for byte, PDF inline, other students refused, remove, End returns at once and the quiz still records its outcome), the in-class and delivery suites, a real Vite build.


## 2026-11-17 - Delete a lecture's notes in one step

- Why (Uchay): a clear way to delete existing notes so students no longer see them (before, only by emptying the notes box and saving).
- Classroom > lecture > Lecture notes: "Delete notes" (lecturer who made it, or the coordinator), with a confirmation. Removes the notes text and every uploaded file (and the stored files). A CA quiz already made is not touched.
- Tested: 5 more server checks (another lecturer refused, text and files gone, students see no notes, text download and file link both 404), a real Vite build.


## 2026-11-17 - Ended lectures: recording page for students, attendance loophole closed, safety copy of recordings

- Found from Uchay's report ("after the lecture you only find something that doesn't make sense"): Watch recording sent students to the join-a-live-lecture form (matric number, "Where are you? online / in the classroom").
- Loophole: choosing "I am in the classroom" there after the lecture had ended marked the student fully present. Now "where are you" only counts while the lecture is live, and an "in the classroom" record counts only if the student joined before the lecture ended (this also removes past misuse from attendance sheets).
- Students: Watch recording (ended live lectures) opens a recording page in the portal (/student/recording/:id) with their own sign-in and the side menu: title, lecturer and time, the video, notes as uploaded, whiteboard pictures. Watching never touches attendance. No recording: "Your lecturer hasn't saved a recording for this lecture." Pre-recorded lectures keep their old Watch route.
- Lecturers: the recording is also saved every 5 seconds in the browser's own storage (IndexedDB) on the lecturer's computer. If the tab closes or crashes before upload, Classroom shows "A recording of ... wasn't uploaded" with Upload now / Save it to this computer / Discard. The copy is removed after a successful upload, on Discard, or after 14 days. Not chosen: uploading pieces to the server during the lecture (Render would have to join a ~150 MB video in memory).
- Tested: 7 more server checks (ended join not recorded as in the room, not counted, old misuse not counted, a real in-room join still counts, recording page and its access, watching doesn't touch attendance), all other suites, a real Chrome test of the safety copy (recorded, "crashed", recovered byte for byte and played), renders of the recording page, a real Vite build.


## 2026-11-17 - Notes download: the file as uploaded everywhere

- Why (Uchay): after uploading a Word file she still got a .txt. The server keeps Word files correctly (checked with a real .docx through the file check and the text extraction); the lecturer's own "Download notes" button in Classroom still gave the plain text, and an old copy of the app on a phone does too.
- Classroom: with uploaded files, "Download notes" downloads the files as uploaded; the plain text has its own button "Quiz text (.txt)". Each listed file says "students download this file as it is".
- Server: when a lecture has uploaded files, the old text download for students answers "Reload Varsitor ... to download the notes exactly as your lecturer uploaded them" instead of a .txt.
- Tested: 22 server checks, a real Vite build.


## 2026-11-17 - Notes upload: a file whose text can't be read is still kept

- Why (Uchay): uploading a password-protected PDF stopped the whole save with "No password given" (the text reader can't open it), so nothing was kept.
- Now the file is kept for students anyway and the lecturer sees why the AI quiz has no text from it: a password-protected PDF (students will need the password; better to upload a copy without one), or a file whose text can't be read (damaged, or a scanned picture). File types that aren't notes are still refused.
- Tested: 24 server checks (a real password-protected PDF saved with the warning; an .exe still refused), a real Vite build.


## 2026-11-17 - Lecture notes buttons on one line

- Why (Uchay): the file picker, Save notes, Download notes, Quiz text and Delete notes took two lines. Now smaller buttons (13 px) and a narrower file picker fit on one line (checked at about 900 px; they still wrap on a phone).
- The chosen file is cleared after Save notes and Delete notes, so pressing Save again doesn't upload the same file twice.


## 2026-11-17 - Lecture notes for in-class lectures

- Why (Uchay): in-class lectures had no place for notes, unlike online ones; lecturers should add notes before or after the class.
- Start form and "Record a lecture already held": optional notes file, uploaded as soon as the lecture is created (a problem with the notes never undoes the lecture).
- While the lecture runs: a small "Lecture notes" line under the code screen (hidden in Show bigger) that opens the same notes panel.
- After the lecture: the full notes panel under the tick list, the same as an online lecture's (files as uploaded, Open / Remove, notes text, Save, Download, Quiz text, Delete notes). Lecturer who held it or the coordinator can change it; others on the course can see and download.
- Students already see an in-class lecture's notes in their course list (no change needed there). The server's notes routes already served every kind of lecture.
- Tested: 26 server checks (an in-class lecture's notes file accepted and listed for students), a real Vite build, renders of the start form, code screen and after-class view.


## 2026-11-17 - Live lectures: record only when the lecturer presses Record

- Why (Uchay): recording should not be automatic, and the choice should be in the live lecture with a record symbol. Before, a "Record this lecture" tickbox on Classroom (ticked by default) decided it, and opening or refreshing the lecture page without it recorded by default.
- Classroom: the tickbox is gone; Start broadcasting only starts the lecture.
- Live lecture top bar: a red-dot Record button. While recording: a red REC sign with the time recorded, and Pause; paused: "Paused" with the time, and Resume. Pausing leaves the break out of the one recording file. End lecture saves what was recorded (background upload and safety copy as before); nothing recorded, nothing uploaded.
- Students see a small blinking "Recording" sign while it records (sent every 10 s, so late joiners see it; gone when paused, or 25 s after the last message).
- After a reload mid-lecture the lecturer presses Record again; the part before the reload is offered on Classroom afterwards.
- Tested: in real Chrome, record 2 s, pause 3 s, record 2 s, end while paused: the file plays and is 3.9 s long (the pause left out). A real Vite build.


## 2026-11-17 - Phones: back to the page you were on

- Why (Uchay): on her Android phone (installed app), leaving Varsitor and coming back started again at the dashboard. The phone closes the app in the background; it reopens at /app, which sent everyone to their dashboard.
- Each page you open (with its tab, e.g. ?tab=past) is noted on the device, one for staff and one for students, with who was signed in. /app goes back there if it was within 12 hours and the same person is signed in; otherwise the dashboard as before.
- Never remembered: sign-in and password pages, exams (they keep their own resume rules), the exam builder.
- A meeting or live lecture is never rejoined by itself: you land on Meetings / Classroom / your courses with a bar "You were in ... when the app closed. Rejoin".
- Tested in Chrome: same page and tab; sign-in not remembered; meeting and live lecture land on the list page with Rejoin; after 13 hours, or for another person, the dashboard; students separately; exams not remembered. A real Vite build.


## 2026-11-17 - Department Documents: zip files, folder upload, bulk move

- Why (Uchay): zip files were refused, folders could not be uploaded, and files could only be moved one at a time.
- Zip files allowed in department Documents (up to 20 MB, like other documents); kept as uploaded, never unpacked by Varsitor. Programs are still refused.
- Upload a folder: a button, and folders can be dragged in from the computer. The folder and its subfolders are made here (an existing one with the same name is used) and each file goes into its place, with "Uploading N of M"; files that fail are listed, the rest still upload. Thumbs.db, .DS_Store, desktop.ini and Office "~$" lock files are skipped.
- Bulk: tickboxes on files and "tick all"; a bar with Move to..., Download (one after another) and Remove (HOD only), and Clear. Dragging a ticked file onto a folder moves all ticked files. Files the person may not move are skipped and reported. Each move, download and removal goes through the same checks and Activity log as before.
- Tested: the file check with a real zip (as application/zip and as octet-stream), a .docx and a program; in Chrome, uploading a folder with a subfolder, ticking and moving three files (the one the person may not move skipped), and dragging two ticked files onto a folder. A real Vite build.


## Physiology P6: blood cells, immunity and clotting (2026-11-17)
**Shelf "Physiology · Blood, immunity and clotting"**: 9 concepts and 3 links. Same copyright rule as P0 to P5: Guyton and Hall, 12th ed., chapters 32 to 36, gives facts and normal values only, cited by chapter. No figure is redrawn: the red cell response, viscosity and oxygen delivery, the white cell counts, the course of an infection, the antibody response, the allergic reaction, blood group compatibility and inheritance, bleeding time and the clotting tests are all computed by Ossevia's own blood model. Open cross-check: OpenStax Anatomy and Physiology 2e, by name only. Respiration is P7.
- **Concepts (key `phys-blood`, one scene builder, mode per concept):** `phys-erythropoiesis` (kidney, marrow and vessel; nine causes), `phys-haematocrit-oxygen`, `phys-white-cells`, `phys-inflammation`, `phys-antibody-response`, `phys-allergy`, `phys-blood-groups` (transfusion and inheritance), `phys-platelet-plug`, `phys-clotting-cascade`. Everything is drawn (tier simplified); no Z-Anatomy parts are used in this stage.
- **Links, not repeats:** P4's `phys-local-blood-flow` and `phys-shock` and P0's `phys-fluid-compartments` are also listed on this shelf (`alsoOn`). Blood viscosity itself stays with P4 (its sentences still open P4); the P6 concept is about oxygen delivery against thickness. Sentences about anaphylactic shock stay with P4's shock; wound, tendon and fracture healing keep their own "inflammatory phase" concepts.
- **Files:** `core/physBloodModel.ts` (no three.js: `erythro`, `visc`, `o2Delivery`, `wbc`, `inflam`, `antibody`, `allergy`, `reaction`, `child`, `bleedingTime`, `clotting`), `core/physBlood.ts` (the scenes), `packs/physiologyP6.ts` (concepts, questions, sources, clinical notes), plus one import and one registry line each in `physiologyConcepts.ts` and `kinesiologyPack.ts`.
- **Model at normal settings:** red cells live 120 days; after losing a unit of blood the haematocrit starts at 0.32 and returns to 0.43 by day 28 and 0.45 by day 60 (erythropoietin about 31 times normal, marrow output capped at 2.5 times, new cells after 5 days); living at 4,000 m gives 0.49 after 120 days; iron lack gives haemoglobin 10.5 g/dL with small cells; kidney disease about 11.9; polycythaemia vera 0.67; marrow failure 0.20 by day 120. Viscosity 3.3 at 0.45, 7.2 at 0.6 and 14.3 at 0.7 (a smooth fit through the textbook anchors of about 3 and about 10); oxygen delivery at one driving pressure peaks at a haematocrit of 0.34 (the body's compensation is left out and said so on screen). Normal differential 62, 2.3, 0.4, 5.3 and 30% of 7,000; a bacterial infection 16,000 with 82% neutrophils.
- **Teaching values (said on screen as illustrative):** the strength of the erythropoietin loop and the 2.5 times ceiling; every rate in the infection model (clears in 13 hours at the starting dose, neutrophils peak near hour 9; neutropenia 47 hours; antibiotic 7 hours); the antibody curves (first peak 1, second peak 8 after a gap of 30 days, third about 16; a second dose 3 days after the first acts like a first); allergy release and treatment effects (adrenaline restores airway and pressure, an antihistamine mainly the skin); the weight each factor has in the PT (12 s) and aPTT (30 s): warfarin 0.8 gives INR 2.5, haemophilia A an aPTT of 133 s with a normal PT, heparin an aPTT of 96 s; platelets 30 thousand give a bleeding time of 17 minutes, aspirin 5.7 against 2.5.
- **Checks run:** pack issues 0; every P6 title and trigger opens its own concept; of 4614 older title and trigger sentences, none changed; every mode, every control combination tried, with answers hidden and shown and paused and playing: no NaN, no undefined; type check of the P6 files clean against a loose three.js shim. **Not run here (no browser or three.js types in the build machine): the picture itself (screenshots), lint, the production build, the 201-sentence `sp5`-style test.** Please run `npm run dev`, open the shelf, and run the client build before committing.


## 2026-11-17 - Meetings: reconnect a connection that carries nothing; noise removal on phones

- From two field logs Uchay sent (16 Nov). E39SRSHT (10 people, 45 min): no heard loss for anyone and no low-data flip-flopping (the sound fixes work); reconnects only on 3G; noise removal was off for 6 of 10 because phones start in low-data mode. K4SQ6BFZ (2 people): after a reconnect one phone's quality went "poor"/"lost" in turns for 45 minutes without ever disconnecting, so nothing reacted.
- Noise removal: on by default in low-data mode too (it adds no call data, only a one-time ~2 MB download); off by default only when the browser is set to save data. Anyone can still switch it.
- Stuck connection (lib/meetingNet.js connectionStuck): while the page is on screen, if the last 30 s were never better than "poor" and "lost" came at least once, Varsitor reconnects in full and turns the mic back on if it was on, with a short note. At most once every 2 minutes and 3 times in 15 minutes; after that it gives advice (better signal, Wi-Fi/mobile data, low-data mode) instead.
- Phones: back on screen after more than 15 s in the background, a note says the phone may have paused the sound (keep Varsitor open); if the connection is poor or lost then, it reconnects.
- Replayed on both logs: the stuck phone would have been reconnected about a minute in; nobody in the 10-person meeting (3G users included) would have been. A real Vite build; meetingNet tests pass.


## 2026-11-17 - Meetings: a larger playback buffer for very uneven connections

- Why: in field log E39SRSHT one listener on 3G (Frank) received sound up to 0.9 s unevenly, more than the fixed 0.2 s playback buffer absorbs, so he heard breaks.
- Each listener's device checks every 5 s how unevenly sound arrives (worst of everyone heard). If 2 of the last 6 readings (30 s) are over 150 ms, the buffer goes to 0.4 s; when the last 12 (60 s) are all under 80 ms, it goes back to 0.2 s (lib/meetingSound.js chooseCushion). The field log records it (playoutMs).
- Affects only that listener's own playback: up to 0.2 s more delay, fewer breaks. No extra data; how others hear that person, and everyone else's sound, are unchanged.
- Replayed on E39SRSHT: Frank on 0.4 s about 40% of the meeting; four others briefly (3-8%) during hiccups; the five on steady connections never.


## 2026-11-17 - Meetings: document share (PDF, Word, PowerPoint, pictures)

- Anyone in a meeting (host, staff, students, guests) can share with "Share a document" in the bottom bar. One share at a time; sharing while someone else shares asks "X is sharing. Share yours instead?". The sharer or the host / a co-host can stop a share.
- Not a LiveKit screen share (no video costs): the file is stored once (lecture media storage, meetings/<meeting id>/docs, table meeting_documents) and each device downloads it once and draws it itself, as the 3D lab documents do. Page, scroll and a red pointer travel as data messages (topic "doc"), repeated every 10 s so late joiners catch up. Viewers can "Browse on my own" and come "Back to" the presenter; zoom and full screen are each person's own.
- PDF exact; Word converted to a readable page (mammoth); pictures as pages; text files as notes. PowerPoint is turned into slide pictures in the sharer's own browser (pptx-preview + html-to-image, loaded only then): simple slides come out well, some fonts, table borders and bullets do not. The sharer is told: for an exact copy, save the slides as PDF.
- Server: routes/meetingDocuments.js (room key check as for meeting messages; 40 MB per file; 40 documents per meeting). A stopped share's file is removed by the sharer's device.


## 2026-11-17 - Documents: red pointer in lectures, tied to the page

- Live lecture room (document filling the lecture area): the lecturer's "Pointer" button beside the document picker, or the P key, shows students a red dot where the mouse is (topic "lecture-ptr", lossy; "off" reliable). Also in Ossevia Study live lectures, which use the same document area.
- The dot is tied to the page, not the screen (lib/docPointer.js): PDF and picture pages by page number and place on that page; Word / text notes by paragraph. It lands on the same word on a laptop, a phone or a zoomed view. Meeting document share now uses the same pointer (it used the window's proportions, which drifted on phones).
- Nothing covers the document while the pointer is on: the mouse wheel, arrow keys and Page Up / Down keep scrolling (the presenter's arrow keys scroll the document wherever the mouse is; for pictures and slides Up / Down also turn pages). On a tablet a finger drag points while the pointer is on.
- The dot fades 3 s after the presenter stops moving. Not in the 3D lab's side-by-side document view, nor in recordings (sound only).


## 2026-11-17 - Meetings: screen share (pictures by default, live video when something moves)

- Anyone in a meeting can share their screen from a computer (Share > Share my screen); phones share documents only (phone browsers cannot share a screen). The meeting key now allows a screen for everyone, and the microphone only to those allowed to speak, so someone muted by "Let only chosen people speak" can still share a screen. The host and co-hosts can stop anyone's share. One share at a time with document share; each takes over from the other after "Share yours instead?".
- Pictures (default): the sharer's browser takes a picture whenever the screen changes (checked every 2 s), in two sizes (small for a quick first look, sharp after). Stored once (lecture media, meetings/<id>/screen, last 3 kept, removed when the share stops; route POST/DELETE /meetings/:code/screen-shots) and downloaded by everyone: no LiveKit video.
- Live video (the sharer chooses it for things that move): VP9 (VP8 for older devices), 3 speed levels at full sharpness (L1T3), at most 1280 x 720 and 5 frames a second, 0.9 Mbit/s, keeping sharpness and dropping frames on weak networks, and lower priority than voices. The room now uses adaptive stream and dynacast: the video goes only to people who are looking at it.
- A viewer whose own connection is poor for 10 s gets pictures instead of the live video (refreshed every 5 s while live) until it is good for 15 s ("Weak connection: showing pictures of the screen").
- Cost: pictures are near zero; live video is LiveKit data (roughly 0.1 GB per watching viewer per hour).


## 2026-11-17 - Documents: zoom and page controls in a strip under the document

- The A- / A+ buttons, the page number and (pictures and slides) the previous / next buttons floated over the bottom-right of the document and covered words. They now sit in a thin dark strip (36 px) under the document, so nothing covers the text.
- One change in the shared document viewer (MedVRDocument.jsx DocumentView), so it applies everywhere: the live lecture room, the 3D lab's document panel, Ossevia Study and meeting document share.


## 2026-11-17 - Nigeria only, plain front page, hidden from search engines

- Owner's choice: offer Varsitor only to institutions in Nigeria for now (lowest patent and legal exposure while growing).
- institutions.country (added on first use, existing institutions become NG). The platform admin's "New institution" form shows Country: Nigeria; the server refuses any other country (ALLOWED_COUNTRIES in routes/platformAdmin.js, widen later). An email domain not ending in .ng needs a second confirmation.
- The front page (/) is now a plain sign-in door (pages/FrontDoor.jsx): Staff sign in, Student sign in, Join with a code (exam, lecture, meeting), "Available to institutions in Nigeria", Terms. No feature descriptions. The old marketing page (pages/Home.jsx) stays in the code but is not shown.
- /terms: a plain first version of the terms of use (Nigeria only, Nigerian law, NDPA 2023). For the owner's lawyer to check; put the registered business name in OPERATOR in pages/Terms.jsx.
- Hidden from search engines: X-Robots-Tag noindex on every page (vercel.json) and a robots meta tag; the link preview text no longer describes features.
- Unchanged: meeting guest links, exam and lecture codes, admission applications, and the public help page (applicants' how-to videos, linked from the application portal).
- Fix: vercel.json's Permissions-Policy said geolocation=(), which made browsers block location on the whole site, so in-class check-in location could never work. Now geolocation=(self).


## 2026-11-17 - Ossevia: Nigeria and South Africa only

- Owner's choice: the standalone Ossevia site is offered in Nigeria and South Africa (no patent covering Ossevia was found for either in the online pre-search; the Nigerian Registry check and a South African register search are still to do). Ossevia inside Varsitor follows Varsitor (Nigeria only).
- Sign-up: Country is now required, a choice of Nigeria or South Africa; the server refuses anything else (OSS_COUNTRIES in routes/studyAuth.js). Self-declared; card payments in naira and rand will back it up.
- Landing page footer: "Available in Nigeria and South Africa · Terms · Credits". /terms on the Ossevia site shows the Ossevia version of the terms (operator DivineTech, NDPA 2023 and POPIA 2013); for the owner's lawyer to check.
- Unchanged: existing accounts, students joining a live lecture by link or code, pilot and study invitations.


## Ossevia logo in the side menus drawn in the page (2026-11-17)
- Why: when the network dropped, only the Ossevia entry in the staff and student side menus lost its icon. Every other icon is drawn by the page itself; the Ossevia one was a separate picture file (`/medvr-mark.svg`) fetched from the server, so it failed whenever that file was not already saved on the device.
- Change: new `components/OsseviaMark.jsx` draws the same logo as inline SVG (the same shapes and colours as `public/medvr-mark.svg`, 519 bytes of drawing instructions); `StaffNav.jsx` and `StudentNav.jsx` use it instead of the `<img>`. The picture file stays: the sign-in, dashboard and offline pages still use it.
- Tested: the component renders the same drawing as the file (server-side render compared by eye in markup); installer files checked by hash. Not run here: screenshots, lint, the production build, and a real network-off test in the browser.


## Meetings: End, waiting, joining time (2026-11-17)
- From the field-test log of 17 Nov (Martins and Maryjane) and the code. Log: voice went both ways at 25 to 45 kbps with 0% loss, so the one-way sound was not a sending failure; Martins's account was in the room twice for a minute (desktop and phone) and one of the two never connected properly.
- **End was slow:** the End button waited for the server, which waited for LiveKit to confirm the room was closed, with no time limit. Now you leave at once and the server closes the room in the background (it is already marked ended in the database first).
- **"Loading..." for ever:** the meeting page's requests to the server had no time limit. After 30 seconds the page now says "This is taking longer than usual", with a Try again button.
- **Noise filter:** it started 6 MB after the first unmute with no time limit, and a failed start could leave the voice silent. After 12 seconds it gives up, takes the filter off the microphone and keeps the browser's own noise removal.
- **Field-test log:** a new "connected" event with the time from the meeting key arriving, and from the page opening, to being connected, so joining time can be measured next time.
- Not changed: a second sign-in of the same account already closes the older one with a message; the "Tap to hear" button for blocked sound already exists.
- Tested: the changed files parse; installer checked by hash. Not run: a real meeting, lint, the production build.


## Meetings: Unmute that never answers (2026-11-17)
- Report: a listener could hear but the Unmute button did nothing. If the phone neither allows nor refuses the microphone (something drawn over the screen, or a link opened inside another app), the app waited for ever and showed nothing; the microphone help box only appeared when the phone refused.
- Now: after 8 seconds without an answer the microphone help box shows, with Try again. Muting is not given a time limit.
- Field-test log: new lines `mic_try`, `mic_on` (with the milliseconds it took), `mic_fail` (with the browser's reason) and `mic_mute_try`, `mic_off`, so one-way sound can be traced next time. No sound is recorded.
- Not known: why the button did nothing in that meeting (it may also have been switched off by the host's "Let only chosen people speak").
- Tested: the file parses; installer checked by hash. Not run: a real meeting, lint, the production build.

## Meetings: Unmute shows it is working; a Sound problem button for the field test (2026-11-17)
- Report: one phone tapped Unmute 9 times in 6 seconds because the button looked the same while the phone started the microphone (it took up to 6 seconds the first time). All nine taps were answered together afterwards.
- Now: after a tap the button reads "Turning on..." (or "Muting...") and further taps are ignored until the microphone answers. The 8-second limit and the help box are unchanged.
- New: in a meeting with the field-test log on (it is ticked by default), a "Sound problem" button sits beside React. A listener picks Crackle, Cuts out, Echo or Too quiet. The log gets one line `sound_problem` with what was chosen, the names of the people who spoke in the last 8 seconds, and the reporter's noise-filter state and connection type. No sound is recorded.
- Why: the first class log showed clean receiving for everyone, so crackle is most likely created on a speaker's phone; the log could not say whose voice was heard when. This button lets the next log say.
- Not known: whether the crackle is the speaker's weak upload or their noise filter; compare the `sound_problem` lines with that speaker's `sendLossPct` and `noise` in the same minute.
- Tested: the file parses and builds; installer checked by hash. Not run: a real meeting, lint, the production build.
## Physiology P7: respiration (2026-11-18)
- Added eight playable respiration concepts: breathing mechanics, lung volumes/spirometry, alveolar ventilation and dead space, gas exchange, ventilation-perfusion matching, oxygen transport, carbon dioxide transport, and breathing control.
- The scenes are drawn in code; the model contains simplified teaching equations only. Outputs are labelled illustrative and are not clinical measurements or predictions.
- Sources cite Guyton and Hall 12th ed., chapters 37 to 41, and OpenStax Anatomy and Physiology 2e sections 22.3 to 22.5 as references. No textbook passages, figures, tables or assessments were copied; the wording, questions and scenes are original Ossevia content.
- Linked respiration to the existing capillary exchange and acid-base concepts with `alsoOn` rather than repeating those topics.
- Verified: client production build succeeds; client lint exits 0 with existing warnings; focused lint on P7 files exits 0. Not run: pack runtime validation, browser interaction, or visual review.



## 2026-11-23 - My account > Tools, with Kraist PDF Editor download

- New page Tools under My account in the staff and student side menus (/staff/tools, /student/tools). One card per tool; first card: Kraist PDF Editor. Badge from the person's subscription (feature "pdf"): "Included in your plan" or "Not on your plan" (with a link to Subscription).
- Owner's choice: no Chrome Web Store for now (no money for the developer fee). Kraist is downloaded from Varsitor (client/public/downloads/kraist-pdf-editor-1.8.0.zip, files at the top of the zip) and installed with Developer mode and Load unpacked; seven numbered steps on the page. No PowerShell; installing works offline once downloaded; signing in needs internet once, then 7 days offline. Store buttons appear when an address is put in KRAIST.chromeStore / KRAIST.edgeStore in pages/Tools.jsx (Edge Add-ons is free).
- Updates: extract the new version into the same folder and reload; a different folder counts as a new install (signatures and sign-in would not carry over).
- The service worker never answers /downloads/ with the app page (navigateFallbackDenylist), and the zip is not pre-cached.
- New Kraist version: build the zip from the Kraist project (files at the top), put it in client/public/downloads, and change KRAIST.version and KRAIST.file in pages/Tools.jsx.


## 2026-11-23 - Thesis format checker, package 1

- Tools > Thesis format checker (/student/thesis-check, /staff/thesis-check) and the department page (/staff/thesis-rules).
- Rules per department and kind of work ("MSc dissertation"), optionally tied to a programme. Set by the HOD or the thesis (PG) coordinator the HOD names (departments.thesis_coordinator_staff_id). Start from a template (Vancouver health sciences, APA 7, Harvard UK), a copy, or a sample thesis whose settings are read for review. Saved as a draft; Publish makes a numbered version (thesis_rule_versions). Students check against the latest version.
- International: paper size, cm or inches, UK/US spelling, the word used (thesis, dissertation...), chapter labels are all settings.
- Checks: page size, margins, landscape, page numbers (front i, ii; chapters 1 from 1; position); body/heading/table/reference fonts, sizes, spacing, alignment; front pages and their order (title page items, certification, declaration, AI use declaration with department wording, abstract words/keywords/structure, contents...); ethics approval number and letter; required chapters and their sections; heading numbering; captions (wording, numbering, separator, position, mentioned in text, source); references (APA 7, Vancouver, Harvard: style points, order, cited vs listed both ways, recency); required appendices; clean-up (tracked changes, comments, broken cross-references, placeholders, highlighting, empty headings, out-of-date contents); UK/US spelling (advice).
- Levels: must fix (only the student can), auto-fix (formatting; the Fix button comes in package 2), advice (not scored). Score = weighted share of checks passed.
- No AI. Same file + same rules = same report. The uploaded file is not kept; only the report and the file's SHA-256 fingerprint.
- Page numbers in reports are estimates ("about page 21"): Word does not store pages.
- Final submissions: a student submits a check as final once it has no must-fix items. The HOD/thesis coordinator sees them under Final submissions, opens the report, uploads the handed-in copy to confirm it is the same file (fingerprint; a different file is re-checked), then confirms or returns it with a note.
- Rules PDF made from the rules themselves (pdf-lib), so it never disagrees with the checker. Similarity settings (Turnitin limit, past-thesis library) are in the rules and PDF; their checks come in packages 2 and 3.
- Tables are created on first use (lib/thesis/store.js) and are also in schema.sql.


## 2026-11-23 - Thesis format checker: Fix button and page limit

- "Fix the auto-fixable" on a report (lib/thesis/fix.js). Groups the formatting problems (margins and paper, page numbers, body text, headings, table text, chapter labels, captions, reference list, highlighting, empty headings, table of contents); each can be unticked. Option: make the fixes tracked changes.
- Owner's choice: nothing is stored, so the student chooses the same file again; its SHA-256 must match the check's file_hash. The corrected copy (name_formatted.docx) is checked straight away and saved as a new check; the new check id comes back in X-Thesis-Check.
- Words are never changed, except a chapter label, a caption's label and number, and the matching "Table 2.1" mentions when captions are renumbered.
- Page numbers: a section break is added before Chapter One when front pages and chapters share one numbering; front pages get the front format, Chapter One restarts at 1; the number is aligned, moved off the wrong edge if it stands alone, or a footer/header with a PAGE field is added. Table of contents: Word is asked to update fields on opening (settings.xml updateFields).
- Optional page limit in the rules (Page tab): at least / at most N pages, counted from Chapter One to the end of the references or over the whole document. Pages are estimated, so within 3% gives advice to check in Word rather than a fail.
- Fixed: a chapter label ending in a number ("Chapter 1") right after a typed table of contents was taken as a contents line; places in a report are listed once per section.


## 2026-11-23 - Thesis format checker: compliance certificate

- Certificate of format compliance (one-page PDF): ready when the final submission is confirmed by the HOD/thesis coordinator and nothing is left to must-fix. Shows title (read from the title page), student, rules version, score, who confirmed, the final file's fingerprint, a code TC-XXXX-XXXX and a QR code.
- Code made on first download (thesis_checks.certificate_code). Public page /verify/<code> (API GET /api/thesis/verify/:code, no sign-in) shows only what is printed on the certificate plus "valid"; it stops being valid if the confirmation is undone or a newer final version is submitted.
- QR link uses the site the certificate was downloaded from (origin), else CLIENT_URL.
- Owner's decision: no Turnitin upload (no access to Turnitin reports). "Turnitin report required" now defaults to off and only adds a line to the rules PDF for departments that collect reports themselves.


## 2026-11-23 - Thesis format checker: compliance certificate

- Certificate of format compliance (one-page PDF): ready when the final submission is confirmed by the HOD/thesis coordinator and nothing is left to must-fix. Shows title (read from the title page), student, rules version, score, who confirmed, the final file's fingerprint, a code TC-XXXX-XXXX and a QR code.
- Code made on first download (thesis_checks.certificate_code). Public page /verify/<code> (API GET /api/thesis/verify/:code, no sign-in) shows only what is printed on the certificate plus "valid"; it stops being valid if the confirmation is undone or a newer final version is submitted.
- QR link uses the site the certificate was downloaded from (origin), else CLIENT_URL.
- Owner's decision: no Turnitin upload (no access to Turnitin reports). "Turnitin report required" now defaults to off and only adds a line to the rules PDF for departments that collect reports themselves.


## 2026-11-23 - Look and feel, stage 1 (A/B/C)

- Three looks from the owner's designs: A Academic editorial (forest green sidebar, white top bar, warm paper, serif headlines; default), B Modern SaaS (white sidebar, cool blue, sans headlines), C Immersive learning (owner's choice: dark top bar and sidebar, light content pages; exam, grading, results and forms stay light).
- lib/theme.js puts data-theme on <html> before the first page draws (remembered in localStorage, then GET /api/ui-theme). themes.css restyles the shared frame: .dash-header (top bar, with initials avatar), .staff-sidebar, page background, .btn.primary, headline font. Page interiors keep their own colours until later stages move them onto the theme settings.
- Platform admin > Look and feel: make A/B/C the default (platform_settings 'ui_theme'), or preview a look in this browser only. Institution admin > Branding: follow the Varsitor default or pick A/B/C (institutions.ui_theme, owner's choice: institutions can override).
- Next stages: 2 new staff overview and student home; 3 homepage and Ossevia per look; 4 move every page's own colours onto the theme settings.


## 2026-11-23 - Look and feel, stage 2 (home screens)

- Staff overview (/staff/overview, first page after staff sign-in; "Overview" first in the sidebar): live exams (open now or with someone writing), alerts to review (unresolved flags, 14 days, challenged first), classes today (live lectures + meetings hosted today), student connection (writing students heard in the last 90 s), live monitoring table with Monitor links (/staff?exam=<id>), newest alerts, next up (soonest scheduled meeting or exam). Refreshes every 30 s.
- Student home (/student/home, first page after student sign-in; "Home" first): continue learning (course last attended, or LIVE NOW), this week (live lectures, exams opening within 7 days not yet submitted, scheduled meetings), course cards with lectures attended out of held, Ossevia, quick access (/student?tab=Courses|Grades|Academic record, Tools).
- One call each: GET /api/staff/home, GET /api/student/home (routes/home.js). Lectures have no clock time in Varsitor, so they appear only while live. In look C both screens are dark.


## 2026-11-23 - Menu tidy-up

- Owner-approved drawing. Avatar menu (components/AvatarMenu.jsx) in the top bar for staff and students: Security, Subscription, Tools, Tutorials, Sign out. The "My account" sidebar group is gone, and each page's own top-bar "Sign out" button is hidden while the menu is there (matched by its text).
- Exams is one menu item: Build (/staff/builder), Monitor (/staff), Grade (/staff/grading) become tabs under the top bar (components/SectionTabs.jsx). The exam chosen on any of them is remembered (localStorage varsitor_exam_ctx) and passed as ?exam=. Messages is one item with Messages and Announcements tabs. Old links still work.
- Staff sidebar groups (Teaching, Communication, My office) fold; remembered in localStorage varsitor_nav_folded; the group holding the open page always shows; a folded group shows its count. "Hide menu" is now an icon button (☰).
- Staff: about 10 items instead of up to 21; students: 6.
- Built on the project's own menu files (which use the OsseviaMark logo component); the student home's Ossevia card uses OsseviaMark too.


## 2026-11-23 - Exams tab badges

- Monitor tab shows "LIVE" while any student is writing the chosen exam; Grade tab shows how many students have submitted answers not yet marked (answers.submitted and score NULL). GET /api/staff/home/exam-badges/:examId, only for exams in the staff member's own courses; checked on page or exam change and every 30 s.


## 2026-11-23 - Manuscript checker (package 1 of 3)

- Tools > Manuscript checker (/staff/manuscript-check, /student/manuscript-check). Journal found in OpenAlex (free; optional OPENALEX_EMAIL). Its requirements (article types and limits, sections, declarations, reference style, layout, title page, tables/figures placement, reporting guidelines, AI policy, scope, impact factor as stated, acceptance rate, APC, checklist, drafting tips) are read once with OpenAI's Responses API + web search (owner's choice: the existing OPENAI_API_KEY; JOURNAL_AI_MODEL default gpt-5.4-mini; JOURNAL_AI_PRICES to set real rates) and shared by everyone; refreshed after 180 days. If reading fails, the person pastes the guidelines text (read without web search).
- Manuscripts are never sent to OpenAI. Checks are fixed rules (lib/journals/checkManuscript.js, reusing the thesis checker's Word reader and reference checks). Fix adds line numbers, sets spacing/font where the journal states them, adds page numbers if none, removes highlighting; same-file fingerprint rule as theses.
- Impact factor shown only when credited to Clarivate; any other "impact factor" shows a caution.
- People can edit requirements for their own check and suggest them for everyone; platform admin > Journals approves or rejects, sees this month's spend and sets the monthly cap (default US$20; when reached, new journals wait, saved ones keep working).
- Author-guide summary PDF and pre-submission certificate (codes MC-…, checked at /verify, public API /api/manuscripts/verify/:code). The certificate says it is from Varsitor, not the journal.
- Next: package 2 journal finder (topic, indexing, quartile, model, APC filters), package 3 scope fit.


## 2026-11-23 - Journal finder (package 2 of 3)

- Manuscript checker step 1 has two tabs: "I know the journal" and "Find a journal for my topic" (lib/journals/finder.js, components/JournalFinder.jsx).
- Topic match: OpenAlex works of the last 5 years grouped by journal (free). DOAJ, open access, fee, citations per paper from OpenAlex; PubMed from NCBI E-utilities (free, saved 60 days per ISSN in journal_flags).
- Scopus, Web of Science, DHET, AJOL: lists the platform admin uploads (Excel/CSV; every ISSN in each row read; journal_index_lists). Without a list: "?" and a "Check WoS / Scopus / AJOL" button = one OpenAI web search per journal, saved for everyone, counted in the monthly cap. AJOL also when the homepage is on ajol.info. Every badge links to the index's own site to verify.
- Google Scholar always "likely" (it indexes almost every journal online), with a link.
- Impact factor (Clarivate only) and acceptance rate come from guidelines already read; otherwise "not known yet", with an option to include unknowns when filtering. OpenAlex citations per paper shown and labelled as not an impact factor.


## 2026-11-23 - OpenAlex API key

- Journal search returned nothing on Render: OpenAlex has refused requests without an API key since 13 Feb 2026. Calls now send OPENALEX_API_KEY (free key, $1 of free use a day; a name search about $0.001). Errors are shown instead of "No journal found", and the person can continue with the journal name as typed (guidelines are still found by web search).


## 2026-11-23 - Study planner (package 1 of 2)

- Tools > Study planner (/staff/study-planner, /student/study-planner). Tabs: Design, Sample size, Analysis plan (next package).
- Design: topic, objective, population, then only the follow-up questions the answers need (client/src/lib/planner/design.js, a fixed decision tree: same answers, same design; no AI). Gives the design, reasons tied to the answers, alternatives, weaknesses with fixes, reporting guideline, registration, evidence level and a paragraph in future (proposal) and past (manuscript) tense.
- Sample size: 19 calculators (means, paired, proportions, ANOVA, non-inferiority/equivalence, prevalence/Cochran with finite population correction, Yamane, estimate a mean, correlation, linear and logistic regression, case-control, cohort, survival, diagnostic accuracy, ICC, factor analysis, cluster design effect, qualitative saturation) plus power for a fixed sample. Working shown, "why each number", write-up, references and reviewer questions. Checked against textbook values and G*Power (ANOVA and regression use the exact noncentral F).
- The calculator is named Innokoye (owner's choice): every write-up says the calculation was done with Innokoye version 1.0 and the reference list cites it.
- The work is kept in the browser (localStorage varsitor_study_plan); the server only makes the PDF (routes/planner.js).


## 2026-11-23 - Study planner (package 2 of 2): analysis plan

- Analysis plan tab: one card per objective; the outcome type, what it is compared across and how often it is measured pick one of 29 tests (client/src/lib/planner/analysis.js, fixed rules; no AI). Each gives why, checks, fall-back, what to report, how to run it in SPSS, R or Stata, and a dummy results table. Objective 1 is pre-filled from the Design tab and its design.
- The statistical analysis paragraph (proposal and manuscript tense) is built from all objectives, with intention-to-treat for trials and the chosen software.
- Downloads: the full plan (design, sample size, analysis) as PDF or Word (.docx written directly with JSZip, no new package).


## 2026-11-23 - Manuscript checker: journal reading fix

- Owner's feedback on Frontiers in Cardiovascular Medicine: no font/size fields, structured abstract unticked although the journal lists abstract parts, only one article type, and a caution "Frontiers 3 isn't a Clarivate impact factor".
- Requirements form: font (with suggestions) and font size; structured abstract explained (headings, not one paragraph; default headings when ticked); article types can be added (original research, review, systematic review, trial protocol, review protocol), matched to the journal's own names.
- OpenAI instructions: include original research, reviews and protocols with their own limits; abstract structured when the guidelines list its parts; a journal's "Impact Factor" is Clarivate's (never the publisher as source); CiteScore/SJR are not impact factors.
- Impact factor caution only for known non-Clarivate metrics (Global Impact Factor, SJIF, Index Copernicus...); otherwise "as stated, verify on the Master Journal List".
- "Read the guidelines again": once a day per journal, or straight away when the saved reading is thin (one article type or no limits). Counts against the monthly cap.


## 2026-11-23 - Study planner: Aim / main objective

- Owner's request: the Design tab field and the PDF/Word plan say "Aim / main objective" instead of "Main objective".


## 2026-11-23 - Catch-up: spelling-tolerant journal search, Tools tiles, Msiri version 1.0

- spelling-fix, tools-grid, msiri, msiri-2 and msiri-3 had not installed (the first openalex-key was already in place, so the chain stopped). This single package, built from the owner's own files, does all of it. See the entries for those packages for details: spelling-tolerant journal names; Tools page as tiles with Ossevia, Journal finder and Msiri; platform admin tool switches; Msiri version 1.0 (sequence generation, envelopes, audit, team roles, central randomisation, unblinding, kits, minimisation, cluster).

## 2026-11-29 - Meetings: final build (clean, Meet-style room)

- Why (Uchay): the meeting room had grown over about 20 stages into one 1,600-line page with overlapping rules, and felt messy next to Google Meet. Owner chose a clean rebuild keeping messages and voice notes, document and screen share, and ringing and reminders; music and the field-test log are removed.
- Room (components/MeetRoomView.jsx, pages/MeetRoom.css): dark stage with one tile per person (initials, green ring while speaking, mic, hand, reaction), recent speakers first; up to 12 tiles on a computer, 6 on a phone, then "+N more". A shared document or screen takes the stage with the people in a strip. One bottom bar: Mic (red when muted, space bar on computers), Hand, React, Share, Chat, People, More, Leave. People and Chat in a side panel (a sheet on phones); the waiting room and host actions (allow to speak, mute, spotlight, co-host, remove) are in People. More: microphone and speaker, noise removal, data saver, copy link; host: only chosen people speak, mute everyone, invite and ring. The host's End button asks "Leave (meeting goes on)" or "End for everyone". Your hand comes down by itself when you unmute.
- Sound: left to LiveKit and the browser, as Meet does: Opus 32 kbps (data saver 20 kbps), silence sends nothing (dtx), packet repair (red), the browser's echo/noise/volume control, Krisp noise removal where it works. Removed: automatic low-data switching (meetingNet), forced "stuck connection" rejoins, the adaptive playback cushion, re-sending the microphone for low-data mode (data saver now only caps the rate in place). Kept: LiveKit's lost-quality full rejoin stays off; disconnectOnPageLeave off; a fresh key and rejoin as the same person only when LiveKit gives up; the mic is got ready muted after joining so the first unmute is quick.
- Joining (pages/MeetingRoom.jsx): same as before (staff, students, guests with rejoin pass, waiting room, expired sign-in falls back to the guest form). "You left" now offers Rejoin.
- Start forms: the "Singing or music" and "Field-test log" options are gone (Meetings.jsx, StudentMeetings.jsx). The server, database, links, invites and ringing are unchanged; MeetingMusic.jsx, lib/meetingNet.js and the field-test log routes stay in the code, unused by the room.
- Undo: git checkout before-meetings-final -- client/src/pages/MeetingRoom.jsx client/src/pages/Meetings.jsx client/src/pages/StudentMeetings.jsx client/src/components/MeetingDocShare.jsx, then delete client/src/components/MeetRoomView.jsx and client/src/pages/MeetRoom.css.
- Tested: Vite production build; renders of the room on a laptop and phone screen (tiles, speaking ring, hands, People panel, Chat panel, More menu, 15 people with "+4 more"). Not tested: real calls on LiveKit Cloud and real phones.
