# Bulk-onboarding a real pilot institution

This is for the situation in section 01 of the Kingsford runbook made real:
a department has agreed to pilot Varsitor, and instead of clicking through
the UI to create everyone by hand (like the Kingsford demo walkthrough),
you want to hand the institution one template, get their data back, and
have a script create it all at once.

## Why this exists, and its one real limitation

Everything **except staff passwords** gets created exactly as if someone
had clicked through the app. The one thing this script cannot do is make
up real passwords for real people — the app only ever lets a staff member
choose their own password (there's no "admin creates a staff login"
route). So every staff account this script creates gets a random,
never-used temp password, and the very first thing each person should do
is click **"Forgot password?"** on the staff login page with their own
email — that's the real hand-off, not the temp password.

Nothing about exam sessions, grades, lectures, recordings, or chat is
ever touched by this script — a freshly onboarded institution should look
exactly like it does the moment everyone has an account and a timetable,
and nobody has done anything yet.

## What to ask the institution for

Send them the `onboarding-template/` folder (13 CSV files, each with a
filled-in Kingsford example row so they can see the shape). Ask them to
either edit these files directly or hand you the equivalent as a
spreadsheet — either way, you end up with the same 13 files. Every file
is optional; only fill in what you actually have information for:

| File | What goes in it |
|---|---|
| `institution.csv` | Name, short name, staff email domain |
| `settings.csv` | Term system, credit-load caps, carry-over policy, admission fee + bank details |
| `matric_pattern.csv` | The shape of their existing matric numbers (prefix/delimiter/digit counts) |
| `faculties.csv` | Faculty name + short code |
| `departments.csv` | Department name + short code + which faculty |
| `programmes.csv` | Degree programmes per department + duration |
| `academic_sessions.csv` | The current academic session/term |
| `staff.csv` | Every staff member: name, email, and which role(s) they hold |
| `courses.csv` | Every course: code, title, department, coordinator |
| `students.csv` | Every student: matric number, name, email, department, level/year of study, which course(s) |
| `grading_bands.csv` | Their score → letter grade → grade point table |
| `degree_classifications.csv` | Their CGPA → classification bands (First Class, etc.) |
| `graduation_requirements.csv` | Minimum CGPA/credit units to graduate |

A student who takes 5 courses needs 5 rows in `students.csv` (same
matric number, different `course_code` each time) — one row per
course enrollment, not one row per student. `department_short_code`
and `current_level` (their department and year/level of study) only
need to be filled in on one of those rows — once set, a later row for
the same student that leaves them blank won't clear them.

## Running it (from PowerShell, on your machine)

```powershell
cd C:\Users\USER\Projects\invigil-app\server
npm run onboard -- --institution KFU C:\path\to\the\filled-in\folder
```

`--institution` is the institution's short name — it's required on
every run, even the first, as a guard against pointing a batch at the
wrong institution by mistake. On the very first run it also has to
appear inside `institution.csv` and match.

It prints a summary of what it created/updated, and if it created any
new staff accounts, it writes `onboarding-report.csv` into the same
folder — that's for your own records only (who now has an account),
not something to hand out; nobody needs the temp password in it.

## Batching — "it should add up"

Every file is optional and every write is an upsert keyed on the same
thing the app itself treats as unique (institution short name, staff
email, department short code, course code, student matric number +
course). That means:

- You can run it again and again against the **same folder** as more
  rows get added — nothing gets duplicated, only new/changed rows do
  anything.
- You can run it against **a folder with only some of the files** —
  e.g. just this week's new `students.csv` — and it'll only touch
  what's in it, leaving everything else alone.
- Two batches, run in either order, land the same way — **except** if
  the same row (say, the same student) appears in both with different
  values (like a different `extra_minutes`), whichever batch you run
  **last** wins. If you need to re-run an older batch later for some
  reason, re-run the newer one again afterward too, so the final state
  is still the one you meant.

So the practical pattern for a big institution: send the template once,
get back what they have ready today, run it — then whenever more data
comes in (a late batch of students, a course added mid-term), drop just
that file in a new folder and run the same command again with that
folder instead.

## What it deliberately leaves empty

Grades, exam sessions, lecture recordings, course chat, DMs, the audit
log — none of that is seeded, on purpose. A freshly onboarded
institution should show up with real people, real departments, real
courses and real rosters, and a completely blank activity history, same
as if it just went live.
