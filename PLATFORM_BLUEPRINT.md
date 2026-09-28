# Varsitor Platform Blueprint — Department/Session/Admission/Transcript System

Status: **design complete, nothing built yet.** This is the reference document for the
phase-by-phase build that follows. Update it as decisions change; treat it the same way
as `DECISIONS.md` but as the forward-looking blueprint rather than a changelog.

---

## 1. Role hierarchy

```
Platform Admin
  └─ Institution Coordinator   (per institution; FULL write access everywhere;
                                 assigns everyone below, incl. VC's account)
       ├─ VC (Vice Chancellor)         ─┐  Institution-wide Signatories.
       ├─ Registrar                    ─┤  Either VC or Registrar signature
       ├─ Accounts (Bursary)           ─┘  is sufficient for transcript sign-off.
       └─ Dean (one per Faculty)
            └─ HOD (one per Department, self-serve promotion/handoff among
                     coordinators in that department)
                 └─ Course Coordinator (transferable, can be anyone in the
                                        institution; a person can hold this AND
                                        be a Lecturer, HOD, or Dean at once)
                      └─ Lecturer
                           └─ Student
```

Key rule: **HOD, Dean, Institution Coordinator can all simultaneously be a
Lecturer/Course Coordinator elsewhere.** These are role flags on a staff
account, not exclusive job titles.

---

## 2. Structural hierarchy (where a course lives)

```
Institution
  └─ Faculty            (new; Dean assigned by Institution Coordinator)
       └─ Department     (short code, e.g. MED; created by Institution Coordinator)
            └─ Academic Session   (e.g. 2025/2026; is_current flag; created by
            │                       Institution Coordinator)
            │    └─ Term/Semester (current_term flag)
            │         └─ Course   (department_id, academic_session_id, level, term;
            │                      code unique per institution+session)
            └─ course_roster       (per-student, per-course, per-session registration;
                                     level asked again at registration even though the
                                     course itself carries a level)
```

Student/lecturer UI drills down Session → Term → Courses (same for Exams/CA),
defaulting to the institution's current session/term.

**Institution-level settings to configure:**
- `term_system` (semester/trimester/etc.)
- Matric number pattern — learned once from a real sample the institution provides
  (delimiter, institution code, year digits, sequence padding); each Department
  supplies its own short code to slot into the learned pattern.
- Institution letterhead/logo (used for admission letters and transcripts).
- Max credit load per Semester, and per Session (hard block at registration, with
  a manual per-student exception path for Course Coordinator/HOD).
- Grading scale / CGPA formula — **still open, see §8**.

---

## 3. Admission pipeline (batch-only; self-registration removed)

1. **Registrar** uploads a batch (fixed template) for one Department + Academic
   Session.
2. **Registrar** approves the batch (QA pass) →
   - every student gets an email with a signed/stamped **Admission Offer Letter
     PDF** (institution letterhead + Registrar's stored signature)
   - students are attached to their Department, visible read-only on the HOD's
     roster (not yet actionable)
3. **Student** downloads the acceptance letter, signs by hand, scans, re-uploads.
   Registrar verifies the scan → status `Accepted (pending)` → `Accepted`.
4. **Accounts** (one institution-wide office) confirms fee payment: Paid/Unpaid
   toggle + amount + reference number. **Registrar** can alternatively flip a
   manual "ban lifted" override (scholarship/waiver) without payment.
5. The moment a student is **Accepted + Cleared**, they appear live in the
   Registrar's "ready to forward" queue (no extra notification — just a live
   list).
6. **Registrar** forwards cleared names into the HOD's actionable desk
   (additive across multiple batches).
7. **HOD** bulk- or individually approves. **HOD cannot reject** — only the
   Registrar can withdraw a student, at any point.
8. Approval triggers:
   - matric number generation: reuse pool first (lowest freed number), else
     next in the running per-Department-per-Session counter
   - a second email: welcome to department + "proceed with course
     registration"

**Matric number reuse rule:** a number only returns to the reuse pool if the
student is withdrawn **before** any course/exam record exists under it. Once
academic history exists, the number is retired with that student permanently
(no transcript collision risk).

---

## 4. Course registration & academic life

- Course Coordinator manages roster: bulk actions, search, archive, and
  approves/rejects student drop requests.
- Course Coordinator is **transferable** to any other coordinator in the
  institution; transfer UI decides what happens to the outgoing coordinator's
  course access.
- Credit load caps enforced at registration (see §2).
- **Carry-over / re-sit** (see §7): `course_roster` allows multiple rows per
  (student, course) — one per attempt, each tagged with its own
  session/term/attempt number. A student can be registered for a lower-level
  carry-over course alongside their current level's normal courses.
- Lectures: live lecture recording is **optional** (toggle before going live);
  recordings and whiteboard snapshots are individually deletable/downloadable
  (single file or all-as-zip), shown as small icons that expand only on click.
- Exams/CA: existing invigilation features (unchanged by this design).

---

## 5. Results pipeline (editable at every stage, fully audited)

```
Course Coordinator  (edits scores directly in the results table, same
                      manual-override room as the existing grading UI)
     │  Forward
     ▼
HOD  (can edit, same table)
     │  Forward
     ▼
Dean  (can edit, same table; oversees ALL departments in their Faculty —
       read access to all students/courses/lecturers there, edit access
       specifically within this results chain)
     │  Forward
     ▼
Registrar / VC  (final sign-off — this is the point a result becomes
                  eligible to appear in the student's transcript section)
```

- **Rejection/return**: goes back one stage only (Dean→HOD, HOD→Coordinator) —
  never skips a stage.
- **CGPA** computes automatically the moment **HOD** approves a course's
  results (does not wait for Dean/Registrar/VC) — visible to HOD, Dean,
  Registrar, VC, and the student (via their own free transcript view).
- **Retake policy**: only the final passing attempt counts toward CGPA and
  appears on the transcript.

---

## 6. Graduation & transcript

- **Graduation requirements** per Department/Program: minimum credit units,
  minimum CGPA, zero outstanding carry-overs — **thresholds themselves still
  need defining, see §8**.
- **Dean** declares a student eligible for graduation; **Registrar or VC**
  ratifies before the final degree transcript (with computed classification —
  First Class, 2:1, etc.) unlocks.
- **Ongoing free transcript**: always available in-app, no payment, shows
  everything approved so far.
- **Official transcript**: formal request → manual payment (Accounts, same
  office as admission fees) → Registrar or VC signs → generated as a
  watermarked PDF (institution letterhead; signature + stamp repeating
  semi-transparently on every page, overlapping the text/values as an
  anti-tamper measure) → emailed + stays downloadable in-app.

---

## 7. Student status

New field beyond Admitted/Active:
`Active | Suspended | Withdrawn | On Probation | Graduated`
- Suspended/Withdrawn block new course registration.
- On Probation is visible but non-blocking (unless tied to a repeat-the-level
  trigger — still open, see §8).
- Graduated locks the record (no further roster changes); unlocks the final
  transcript.

---

## 8. Explicitly open — decide before/while building the relevant phase

These were flagged but not yet resolved. Don't let the build silently assume
an answer — surface these when the relevant phase comes up:

1. **Recurring session/tuition fees.** Everything designed so far only gates
   the one-time admission fee. A continuing student also needs an
   Accounts-confirmed payment gate *every session* before registering for that
   session's courses. Not yet modeled.
2. **Grading scale / CGPA formula.** Institution-configurable letter-grade →
   grade-point table, how CA + Exam combine into a course grade, and the
   credit-weighted GPA roll-up formula. CGPA can't actually compute without
   this.
3. **Incomplete/deferred results** for a student absent from an exam for cause
   — distinct from a fail, usually with a make-up exam + possible resit fee.
4. **Repeat-the-whole-level** trigger — a CGPA floor below which a student
   repeats an entire level/session, distinct from single-course carry-over.
   Ties into the Probation status above.
5. **Course prerequisites** — not enforced anywhere yet.
6. **Registration window** — open/close dates per term; currently open-ended.
7. **Student-initiated result appeal** — the results chain is entirely
   staff-driven; no student-facing dispute path exists yet.
8. **Admission document uploads** beyond the signed acceptance letter (WAEC/
   secondary certs, ID, passport photo) — in scope only if you want it.
9. **Graduation requirement thresholds** — the actual numbers (min CGPA, min
   credit units) per Department/Program.

---

## 9. Build phases

- **Phase 1 — Foundation**: `institutions.term_system`, `faculties`,
  `departments` (+ short code), `staff.department_id`/`faculty_id`,
  `academic_sessions` (is_current, current_term), `courses`
  (department_id/academic_session_id/level/term), course-code uniqueness
  change, `course_roster.level` kept, credit-load-cap settings, drill-down UI
  skeleton (Session → Term → Courses/Exams).
- **Phase 2 — Course Coordinator transfer**.
- **Phase 3 — HOD**: self-serve promotion/handoff, read-only department
  dashboard, results-approval step (return-only-one-stage-back), admission
  approval desk (bulk/individual, approve-only).
- **Phase 4 — Dean + Institution Coordinator + Signatories + Transcripts**:
  Faculty/Dean, Institution Coordinator full-access + assignment powers,
  Registrar/VC/Accounts roles, stored signatures, watermarked transcript
  generation, CGPA computation.
- **Phase 5 — Admission pipeline**: matric-number pattern learning, batch
  upload/approval, offer-letter generation + email, acceptance-scan upload +
  verification, Accounts payment confirmation, forward-to-HOD queue, HOD
  approve, matric-number reuse pool.
- **Phase 6 — Carry-over/re-sit + Graduation**: multi-attempt roster rows,
  carry-over dashboard, graduation-requirement config, Dean declaration +
  Registrar/VC ratification, final degree transcript with classification.
- **Phase 7 — Audit log**: cross-cutting log across Results, Transcript, and
  Accounts (who did what, when, old value → new value), queryable per
  student/course/institution.

Phases 1–4 have no unresolved dependencies. Phase 5 depends on Phase 1
(Departments/Sessions must exist first). Phase 6 depends on Phases 3–5. The
§8 open items should each be resolved by the time their owning phase starts,
not left implicit.
