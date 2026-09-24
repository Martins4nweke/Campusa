# Invigil — proctored exam platform (working prototype)

Institution-scoped proctored exam platform. Two working sides now: the
**student flow** (join → device check → consent → timed exam → submit)
and the **examiner dashboard** (live monitoring wall + WebRTC escalation
+ alert feed + appeal resolution). Seeded for **David Umahi Federal
University of Health Sciences (DUFUHS)**.

Stack: **React (Vite) + Node/Express + Postgres + WebSocket (WebRTC signaling)**.

## What's real and working

- **Institution scoping.** `institutions` table; exams, students, and
  rosters all hang off `institution_id`. Joining requires a matric number
  that's on the exam's pre-authorized roster (loaded by CSV import), not
  a free-typed name.
- **Cohort size.** Exams default to a 150-student cap (`exams.max_students`),
  enforced at join, and any institution can set it lower per exam. The
  monitoring architecture is snapshot tiles by default (cheap at any
  cohort size) with per-tile livestream escalation reserved for whichever
  few students an examiner actually opens — that's a decision this build
  makes structurally, not something the examiner dashboard (not yet
  built) will need to re-architect around.
- **Data retention — actually enforced.** `institutions.snapshot_retention_days`
  / `flagged_hold_buffer_days` are real columns, and
  `server/src/jobs/purgeRetention.js` is a runnable job (`npm run purge`)
  that deletes snapshot/screen image files once an exam's grade is
  finalized, its appeal window has closed, and the retention window has
  elapsed — skipping any session with an unresolved contested flag. See
  `DECISIONS.md`. Consent copy shows the institution's actual numbers,
  not a placeholder promise.
- **Automatic photo-quality check.** Captured pages run through a
  blur (Laplacian-variance) and cutoff (border-content) heuristic
  *before* upload; a flagged page pauses on a retake prompt instead of
  uploading silently. A student can still choose "use anyway."
- **Exam scheduling windows + late-join proration.** `starts_at`/`ends_at`
  on the exam; joining or starting outside the window is rejected;
  starting late prorates the deadline to the window close rather than
  granting the full duration on top of a late start.
- **Extended-time accommodations.** Per-roster-row `extra_minutes`,
  carried onto the session and added to the deadline calculation.
- **Question & option randomization.** Shuffled once per student at
  exam start and stored on the session, so a refresh is stable but no
  two students see an identical paper layout.
- **Network resilience.** A localStorage-backed offline queue
  (`src/lib/offlineQueue.js`) catches failed autosaves, MCQ picks, and
  proctoring events and retries them in order once reconnected. A
  15-second heartbeat lets the server mark a session `connection_status:
  'lost'` — distinct from any integrity flag — rather than silently
  reading a dropped connection as a student having left.
- **Appeals — student side.** A student can contest any warn/flag event
  with a short note (`proctor_events.status`/`contest_note`); it shows as
  "pending review." Resolving a contest is an examiner action — see
  "Structurally blocked" below.
- **Browser deterrents.** Right-click, copy, cut, and paste are blocked
  during the exam and logged; a window-size heuristic logs a "devtools
  possibly open" flag. These are deterrents, explicitly not a lockdown —
  see the note in `ProctorRuntime.jsx`.
- Everything from the previous milestone still holds: server-issued
  deadline, live camera/screen capture, the essay type/photo toggle with
  watermarked captures, and the hard submission gate.

## Examiner dashboard (new)

- **Auth**: local email+password examiner accounts, JWT-based, scoped to
  institution — an examiner can only ever see their own institution's
  exams (enforced in every query, not just at login).
- **Monitoring wall**: one tile per rostered student, polling every 5s —
  integrity status, connection status (distinguishing a dropped
  connection from anything integrity-related), and the latest face
  snapshot.
- **Live escalation, real WebRTC**: clicking "Watch live" opens an actual
  peer-to-peer video connection to that student's camera/screen, not a
  faster snapshot poll. Signaling (`server/src/ws/signaling.js`, a plain
  WebSocket relay — no media touches the server) is tested end-to-end;
  the browser `RTCPeerConnection`/camera side is not machine-testable
  from here, same caveat as the original camera/screen prompts.
- **Alert feed + appeals resolution**: examiners see every warn/flag
  event exam-wide and can accept or reject a student's contest. Accepting
  recomputes that session's integrity_status immediately — verified a
  session actually drops from `flagged` back to `clean` on accept.

**Scale note**: this is the on-demand-escalation architecture from
DECISIONS.md, not "watch all 150 live at once" — that would need a media
relay server (SFU), not peer-to-peer WebRTC. Also no TURN server is
configured (STUN only — see `src/lib/rtc.js`), so a live connection can
fail to establish on a restrictive/NAT-heavy network; that's real
infrastructure to add before relying on this outside an open network.

Demo login: `invigilator@dufuhs.edu.ng` / `invigil-demo` (seeded — change
before this goes anywhere real).

## Question builder + AI grading (new)

Reached at `/examiner/builder` and `/examiner/grading` (nav tabs on any
examiner page). Three sides:

- **Exam creation.** An examiner creates an exam as a **draft**
  (`exams.is_published = false`) — invisible to students, since
  `/join` and `/start` both reject unpublished exams. It stays a draft
  until explicitly published, which requires at least one question.
- **Questions, three ways** — matching the original brief:
  1. **Manual entry** — MCQ (radio-select the correct option) or essay
     (with a rubric) via a form.
  2. **CSV upload** — a prepared question set
     (`type,prompt,points,rubric,option_1,option_1_correct,…`).
  3. **AI-generated from notes** — paste text or upload a `.txt`/`.md`
     file, choose how many MCQs/essays, and Gemini drafts them. Drafts
     are shown for review/edit and are **not** added to the exam until
     you explicitly save them — nothing goes on an exam without a human
     step in between generation and publishing.
- **Grading**, also two mechanisms:
  1. **MCQ auto-score** — exact match against the option marked correct
     at question-creation time. Idempotent, re-runnable.
  2. **AI-assisted essay grading** — Gemini scores each *typed* essay
     answer against its rubric and returns a score, a 0–1 confidence,
     and rubric-coverage feedback. This is a **suggestion only**:
     `answers.score` (what exports and totals read) stays `NULL` until
     an examiner clicks "Accept" or enters an override score — see the
     column comments in `schema.sql`. A **photo-only** essay answer
     (handwritten page, no typed text) is explicitly flagged as needing
     manual grading — there's no OCR/vision step here, so it's routed
     to a human rather than silently skipped or scored blind.
  - **Finalize grades** stamps `exams.grades_finalized_at`, which is
    what starts the appeal window and the retention purge countdown
    (see `DECISIONS.md`) — refused if any submitted answer is still
    ungraded.
  - **CSV export** of per-student totals, from the grading page.

**Needs `GEMINI_API_KEY`** in `server/.env` (get one at
<https://aistudio.google.com/apikey>) — both AI features return a clear
"add a key" error, not a silent failure, if it's missing. Everything
else in the builder (manual entry, CSV import, publish, MCQ
auto-grading, accepting/overriding scores, export) works with no key at
all.

## Structurally blocked (not a gap — a dependency)

- **Results release for students** — grades exist and export now, but
  there's no student-facing "see your score" screen yet (deliberately
  out of scope until an institution says how much a student should see
  before/without a formal appeal path).
- **OCR/vision grading of handwritten essay photos** — AI grading only
  reads typed text; a photo-only answer is routed to manual grading.
- **True lockdown/kiosk mode** — a web page cannot force this the way a
  native proctoring client can; what's built is the realistic subset
  (copy/paste block, devtools heuristic).
- **TURN relay for restrictive networks** — real infrastructure
  (e.g. self-hosted coturn), not a code change; noted above.

## Running it

Requires Node 18+ and a local Postgres server.

```bash
# 1. Database
psql -c "CREATE ROLE invigil WITH LOGIN PASSWORD 'invigil_dev';"
psql -c "CREATE DATABASE invigil OWNER invigil;"
# (or edit server/.env's DATABASE_URL to point at your own Postgres)

# 2. Server
cd server
npm install
npm run migrate            # applies schema.sql
npm run seed                 # DUFUHS + exam PHY204, 150-cap, 3-student demo roster
npm run dev                    # http://localhost:4000

# Load a real roster (CSV: matric_number,full_name,email,extra_minutes):
npm run import-roster -- PHY204 path/to/roster.csv

# Run the retention purge job (schedule this with cron in production):
npm run purge               # add --dry-run to preview without deleting

# Optional — enables the question builder's AI generation and essay grading:
# edit server/.env and set GEMINI_API_KEY=... (https://aistudio.google.com/apikey)

# 3. Client (separate terminal)
cd client
npm install
npm run dev               # http://localhost:5173, proxies /api to :4000
```

**Student**: open `http://localhost:5173`, join exam code **PHY204** with
matric number **DUFUHS/MED/21/0142** (or `...0158`, or `...0163` —
15-minute extended-time accommodation). Camera and screen-share prompts
are real — allow them to proceed past the device check.

**Examiner**: open `http://localhost:5173/examiner/login`, sign in with
the demo login above. Open the student flow in a second tab/browser
first so there's a live session on the wall to watch.

## Deploying (Vercel + Render + Supabase)

See `DEPLOYMENT.md` for a full step-by-step checklist — Supabase project
setup (database + storage bucket), Render for the server, Vercel for the
client, and the environment variables each one needs. `DECISIONS.md`'s
"Production hosting readiness" section covers the reasoning behind each
piece (SSL, storage, CORS, the production JWT_SECRET guard).

## Next milestone

Student-facing results/grade release, and OCR/vision grading for
handwritten essay photos (today's AI grading only reads typed text —
see "Structurally blocked" above).
