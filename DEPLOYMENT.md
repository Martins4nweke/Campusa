# Deploying Varsitor (Vercel + Render + Supabase)

This is a step-by-step checklist for taking Varsitor from "runs on my
laptop" to a real deployment: **client on Vercel, server on Render,
database + file storage on Supabase**. It assumes no prior familiarity
with any of the three platforms beyond clicking around their websites —
just follow the steps in order.

See `DECISIONS.md`'s "Production hosting readiness" section for *why*
each of these pieces works the way it does; this file is just the *how*,
in order.

---

## 0. Put this project on GitHub (PowerShell, one-time)

Both Render (step 4) and Vercel (step 5) deploy by connecting to a git
repo — they pull your code from there, not from your own computer
directly. So before either platform can see this project, it needs to
exist on GitHub. Everything below runs in **PowerShell**, from the
project's root folder (`C:\Users\USER\Projects\varsitor-app`, or wherever
you have it).

1. **Check git is installed:**
   ```powershell
   git --version
   ```
   If PowerShell says it doesn't recognize `git`, install it from
   <https://git-scm.com/download/win> first (accept the defaults), then
   close and reopen PowerShell and try again.

2. **Go to the project folder and check whether it's already a git repo:**
   ```powershell
   cd C:\Users\USER\Projects\varsitor-app
   git status
   ```
   - If this prints a branch name and file changes, it's already a repo
     — skip to step 4.
   - If it says `fatal: not a git repository`, continue to step 3.

3. **Initialize it:**
   ```powershell
   git init
   git branch -M main
   ```

4. **Confirm secrets won't be committed.** This project's `.gitignore`
   already excludes `.env` files and `node_modules/`, but it's worth a
   quick check before your first commit ever leaves your machine:
   ```powershell
   git status
   ```
   Look through the list of files it plans to add — you should **not**
   see `server/.env` or `client/.env` (only `client/.env.example` is
   meant to be tracked, since it has no real secrets in it). If you do
   see a real `.env` file listed, stop and tell me before committing.

5. **Stage and commit everything:**
   ```powershell
   git add -A
   git commit -m "Initial commit"
   ```
   (If git asks you to configure `user.name`/`user.email` first, it'll
   print the exact two commands to run — paste those in, then re-run
   the commit.)

6. **Create an empty repository on GitHub** (in your browser, not
   PowerShell):
   1. Go to <https://github.com/new> (sign up first if you don't have an
      account).
   2. Give it a name (e.g. `varsitor-app`), leave it **Private** unless
      you want it public, and **do not** check "Add a README" or any
      other initialize option — it needs to start empty, since your
      local folder already has all the files.
   3. Click **Create repository**. GitHub will show you a page with a
      URL like `https://github.com/yourusername/varsitor-app.git` — copy
      it.

7. **Connect your local folder to that GitHub repo and push:**
   ```powershell
   git remote add origin https://github.com/yourusername/varsitor-app.git
   git push -u origin main
   ```
   (Replace the URL with the one you copied in step 6.) The first push
   may open a browser window asking you to sign in to GitHub — sign in
   and it'll continue automatically.

8. **Verify:** refresh the GitHub page from step 6 — you should see all
   your project's files there (`client/`, `server/`, `DECISIONS.md`,
   etc.), and importantly **not** any `.env` file.

**From now on**, whenever you make changes locally and want them live
on Render/Vercel (which auto-deploy from this repo once step 4/5 below
are set up), the whole update is just:
```powershell
git add -A
git commit -m "describe what changed"
git push
```
No need to repeat steps 1–7 again — those were one-time setup.

## 1. Create a Supabase project and get your database + storage credentials

1. Go to <https://supabase.com>, sign up / log in, and click **New
   project**.
2. Pick an organization, give the project a name (e.g. "varsitor"), set a
   database password (write it down somewhere safe — you'll need it in
   step 1c), and pick a region close to your users. Click **Create new
   project** and wait a minute or two for it to finish setting up.
3. Once it's ready, collect three values from the project's settings:
   - **a. `SUPABASE_URL`** — in the left sidebar, go to **Project
     Settings → Data API**. Copy the **Project URL** (looks like
     `https://abcdefghijk.supabase.co`).
   - **b. `SUPABASE_SERVICE_ROLE_KEY`** — in the same **Project
     Settings**, go to **API Keys**. Copy the **`service_role`** key
     (NOT the `anon`/`public` key — the service role key is secret and
     must never be put in the client app; it only ever goes into the
     server's environment variables in step 4).
   - **c. `DATABASE_URL`** — go to **Project Settings → Database**,
     find **Connection string**, and choose the **Connection pooling**
     tab (recommended for Render, which opens/closes connections a lot).
     Copy the URI and replace `[YOUR-PASSWORD]` in it with the database
     password you set in step 2. It looks like:
     `postgres://postgres.abcdefghijk:YOUR-PASSWORD@aws-0-region.pooler.supabase.com:6543/postgres`

Keep these three values somewhere handy — you'll paste them into Render
in step 4.

## 2. Create the storage bucket (one-time, manual — cannot be automated from app code)

Varsitor stores exam-proctoring photos (face/screen snapshots, handwritten
answer pages) in Supabase Storage. The bucket itself has to be created
once, by hand, in the dashboard — the server code uploads *into* an
existing bucket, it doesn't create one.

1. In your Supabase project, go to **Storage** in the left sidebar.
2. Click **New bucket**.
3. Name it exactly: **`proctor-media`** (the server code looks for this
   exact name).
4. **Leave "Public bucket" turned OFF.** This is important: this bucket
   holds exam-integrity surveillance photos of students, and a public
   bucket means anyone with a guessed or leaked URL could view them
   forever. Keeping it private means the server hands out short-lived
   signed links instead (they expire after about 10 minutes), which is
   the whole point.
5. Click **Create bucket**. No further policy configuration is needed —
   the server connects using the **service role** key (from step 1b),
   which bypasses Storage's row-level-security policies entirely, so no
   bucket policies need to be written by hand.
6. Repeat steps 2-5 to create a **second** bucket named exactly
   **`lecture-media`** (also with "Public bucket" turned OFF) — this
   one holds Classroom's uploaded lecture videos and notes attachments
   (see `DECISIONS.md` "Classroom"). Same reasoning as above: private,
   signed-URL-on-read, no bucket policy needed.
7. Repeat again for a **third** bucket named exactly
   **`admission-documents`** (also "Public bucket" OFF) — holds
   admission candidates' signed acceptance-letter scans (see
   `DECISIONS.md` "Phase 5").
8. Repeat again for a **fourth** bucket named exactly
   **`institution-assets`** (also "Public bucket" OFF) — holds the
   institution's letterhead and VC/Registrar/Accounts signature images
   used to stamp generated documents (see `DECISIONS.md` "Phase 5b"),
   plus the University logo shown in every page header.
9. Repeat again for a **fifth** bucket named exactly
   **`department-documents`** (also "Public bucket" OFF) — holds each
   department's shared documents (the staff "Documents" tab).

That's it — these are the only manual steps in the whole deployment
that can't be scripted or automated from the app.

## 3. Run the database migration + seed once, against Supabase

You need Node 18+ installed on your own computer for this one-time step
(it's the same `server/` folder you'd run locally, just pointed at the
Supabase database instead of a local one).

1. On your computer, open a terminal in the `server/` folder of this
   project.
2. Create a file called `.env` in that folder (copy `server/.env` if one
   already exists and edit it, or create a new one) with at least:
   ```
   DATABASE_URL=<the connection string from step 1c>
   JWT_SECRET=<see step 4 for how to generate one — reuse the same value>
   ```
3. Run:
   ```bash
   npm install
   npm run migrate
   ```
   This creates all the tables in your Supabase database. It's safe to
   re-run later (it only adds what's missing).
4. **Do not run `npm run seed` against your real (Supabase) database.** It
   creates demo logins whose passwords are written in the code, including a
   platform admin, so anyone who has read the code could sign in. It is for
   a local demo copy only and refuses any database that isn't on your own
   computer (unless `VARSITOR_DEMO_DB=yes` is set on purpose for a separate
   demo database).

## 4. Deploy the server to Render

1. Push this repository to a GitHub (or GitLab) repo if it isn't already
   there — Render deploys from a git repo.
2. Go to <https://render.com>, sign up / log in, click **New +** →
   **Web Service**, and connect your repo.
3. Configure the service:
   - **Root directory**: `server`
   - **Runtime**: Node
   - **Build command**: `npm install`
   - **Start command**: `npm start`
   - **Instance type**: the free tier works for testing; note that
     Render's free tier spins down when idle, which means the first
     request after idle time takes ~30–60 seconds to respond — fine for
     a pilot, worth upgrading before a real exam sitting.
4. Under **Environment**, add these environment variables:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | from step 1c |
   | `SUPABASE_URL` | from step 1a |
   | `SUPABASE_SERVICE_ROLE_KEY` | from step 1b |
   | `JWT_SECRET` | a long random string — generate one by running `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` on your own computer, and paste the result here. **Do not reuse the value in `server/.env`'s comments** — that one is a publicly-known placeholder and the server will refuse to start in production if it's left at that default. |
   | `NODE_ENV` | `production` |
   | `GEMINI_API_KEY` | (optional) your key from <https://aistudio.google.com/apikey>, if you want AI question generation / essay grading to work |
   | `OPENAI_API_KEY` | (optional) for voice suggestions in the Ossevia 3D lab (live speech-to-text, about $0.36 per lecture-hour). Without it, voice uses the browser's own recognition (Chrome/Edge). |
   | `MEDVR_TRANSCRIBE_MODEL` | (optional) speech-to-text model for the 3D lab; default `gpt-4o-transcribe` |
   | `MEDVR_INTENT_MODEL` | (optional) model that interprets the lecturer's speech in the 3D lab; default `gpt-4o-mini` |
   | `CORS_ORIGIN` | leave unset for now — you'll come back and set this in step 6, once you know your Vercel URL |

5. Click **Create Web Service** and wait for the first deploy to finish.
   Once it's live, note the server's URL — it looks like
   `https://varsitor-server.onrender.com`. Check it's alive by opening
   `https://varsitor-server.onrender.com/api/health` in a browser — it
   should show `{"ok":true}`. (Varsitor's live server is
   `https://varsitor.onrender.com`; the address above is only an example.)

## 5. Deploy the client to Vercel

1. Go to <https://vercel.com>, sign up / log in, click **Add New →
   Project**, and import the same repo.
2. Configure the project:
   - **Root directory**: `client`
   - **Framework preset**: Vite (should be auto-detected)
   - **Build command**: `npm run build` (default)
   - **Output directory**: `dist` (default)
3. Under **Environment Variables**, add:

   | Key | Value |
   |---|---|
   | `VITE_API_URL` | your Render server's URL from step 4, with `/api` on the end, e.g. `https://varsitor-server.onrender.com/api` — see `client/.env.example` for why the `/api` matters |

4. Click **Deploy**. Once it finishes, note the client's URL — it looks
   like `https://varsitor-app.vercel.app`.

## 6. Lock down CORS now that you know the client's real URL

1. Go back to the Render dashboard for your server, and under
   **Environment**, add (or edit):

   | Key | Value |
   |---|---|
   | `CORS_ORIGIN` | your Vercel URL from step 5, e.g. `https://varsitor-app.vercel.app` (comma-separate more than one URL if you also have a preview deployment, e.g. `https://varsitor-app.vercel.app,https://varsitor-app-git-preview.vercel.app`) |

2. Save — Render will automatically redeploy the server with the new
   setting.

## Done — verify it

1. Open your Vercel client URL.
2. Try logging in as a staff member (the seeded demo login, if you ran
   `npm run seed` in step 3, or a self-registered account).
3. Join an exam as a student in another tab, allow the camera/screen
   prompts, and confirm a face snapshot appears on the staff's
   monitoring wall after a few seconds — this confirms the Supabase
   Storage upload + signed-URL read-back path is actually working end to
   end, which local development in this project could not fully test
   without real Supabase credentials.

If something doesn't work, check the Render service's **Logs** tab first
— the config-error messages (e.g. missing `SUPABASE_URL`) are written to
be read directly by whoever is running the deployment, not just by a
developer.

## 7. Keeping the free tiers awake

Two separate things go to sleep if nobody uses the app for a while, and
neither can wake itself up — something outside the app has to poke it:

- **Render's free web service** spins down after about 15 minutes with
  no incoming traffic, and takes 30-60 seconds to wake back up on the
  next request (the first visitor after a quiet spell sees a slow
  load).
- **Supabase's free database** pauses the whole project after about a
  week with no activity, which would break the app until you manually
  un-pause it from the Supabase dashboard.

The server now has a `/api/health` endpoint (e.g.
`https://your-app.onrender.com/api/health`) that runs a real database
query, not just a process check — so pinging it on a schedule solves
both problems in one shot: it counts as traffic to Render (keeps it
awake) and as activity to Supabase (keeps it from pausing).

**Set up a free external scheduler to ping it** — pick one:

**Option A — cron-job.org (simplest, no code, no account needed beyond signup):**
1. Go to cron-job.org and create a free account.
2. Create a new cron job:
   - URL: `https://your-app.onrender.com/api/health` (your real Render URL)
   - Schedule: every 10 minutes (keeps Render from ever sleeping —
     well within Render's free 750 hours/month, since a month has
     about 720 hours total)
   - Leave everything else as default.
3. Save. That's it — no code, no redeploying.

**Option B — GitHub Actions (if you're already using GitHub for this project):**
Add a file `.github/workflows/keepalive.yml`:
```yaml
name: Keep Varsitor awake
on:
  schedule:
    - cron: "*/10 * * * *"   # every 10 minutes, UTC
  workflow_dispatch: {}       # lets you trigger it manually too
jobs:
  ping:
    runs-on: ubuntu-latest
    steps:
      - run: curl -fsS https://your-app.onrender.com/api/health
```
GitHub's scheduled-workflow timing isn't perfectly exact (it can drift
a few minutes under load), which is fine here — it doesn't need to be
precise, just frequent enough that gaps never approach Render's 15
minute or Supabase's 1 week thresholds.

Either option is free and needs no changes to the app itself.

## 8. TURN relay (optional, recommended for production)

Every live video feature in this app — proctoring's live-watch
escalation, and Classroom's live lecture broadcast — is peer-to-peer
WebRTC. Two browsers try to find a direct path to each other using
STUN (already configured, no signup needed, no cost — see
`client/src/lib/rtc.js`), and that's genuinely enough for two people on
the same open network, which covers most local testing.

It is **not always enough in the real world**: behind a restrictive or
"symmetric" NAT — common on campus/corporate wifi and some mobile
carriers — no direct path can be found at all, and the connection just
silently never comes up (no error, the video tile just stays empty).
**TURN** is a relay server both browsers *can* always reach, which
relays the media when a direct path fails. You don't need this to test
locally or on a single open wifi network; you do want it before relying
on this for a real cohort on campus networks you don't control.

**This build doesn't hardcode a TURN provider** — that's a real account
with real (if often free-tier) usage limits, not something to invent a
default for.

**The provider's secret key belongs on the server, never the client.**
A TURN provider (Metered, Twilio, etc.) gives you a long-lived secret
key meant to mint short-lived, safe-to-expose credentials on request —
Metered's own dashboard says outright "Never expose your SECRET KEY
publicly or in the front-end." A Vite env var (anything prefixed
`VITE_`) gets compiled straight into this app's public JS bundle, which
anyone can read — so that key can never go there. Instead:
`server/src/routes/turn.js` holds the secret key server-side, calls the
provider's API with it, and hands the browser back only the resulting
short-lived credentials via a `GET /api/turn-credentials` endpoint;
`client/src/lib/rtc.js` fetches from that endpoint rather than reading
any TURN config of its own. If the server has no provider configured,
that endpoint just returns an empty list and every caller falls back to
STUN-only — exactly the same as before TURN support existed at all.

**Option A — Metered (easiest free option, what these routes are built
for):**
1. Go to <https://dashboard.metered.ca>, sign up, and create an app —
   it gives you a domain like `yourapp.metered.live`.
2. On that app's **Developers** page you'll see **METERED DOMAIN** and
   **SECRET KEY**. Add both to your **Render** server's environment
   variables (same place as `DATABASE_URL`/`JWT_SECRET` in step 4) and
   let it redeploy:

   | Key | Value |
   |---|---|
   | `METERED_DOMAIN` | `yourapp.metered.live` (no `https://`, no trailing slash) |
   | `METERED_SECRET_KEY` | the SECRET KEY from that same page |

   That's the whole setup — nothing changes on the Vercel/client side at
   all. `turn.js` calls Metered's `/api/v1/turn/credentials` endpoint
   with that key and forwards the (short-lived) result to the browser.

**Option B — Twilio's Network Traversal Service:** same shape (a
server-side secret that mints short-lived credentials via an API call),
just a different provider and a different upstream URL/response shape
inside `turn.js` if you'd rather use it — free trial credit,
pay-as-you-go after.

**Option C — self-hosted coturn:** full control, genuinely free if you
already have an always-on VM (a free-tier Oracle Cloud instance, for
example) to run it on, but it's real infrastructure you maintain
yourself — patching, a TLS cert for `turns:`, credential rotation. If
you go this route, coturn's static long-lived credentials (or its own
shared-secret/TURN REST API mechanism) can just be read directly by
`turn.js` without any provider API call at all. Only worth it if A/B's
usage limits become a real constraint.

For local dev, add the same two keys to `server/.env` (right alongside
`DATABASE_URL`) — no client-side env changes needed there either.

**Nothing else changes** — this only affects which `iceServers` entries
get handed to `RTCPeerConnection`; every other part of proctoring and
Classroom (the signaling relay in `ws/signaling.js`, the floor-control
protocol, everything in `classroomRtc.js`) works identically whether or
not TURN is configured, it's purely about whether a *direct* connection
can be found.

## 9. Email + scheduled jobs (registration reminders, retention purge)

Background jobs live in `server/src/jobs/` and are meant to run on a
schedule, not as part of the normal request/response server —
`purgeRetention.js` (deletes old proctoring snapshot images once their
retention window has passed) and `registrationReminders.js` (see
DECISIONS.md "Registration deadline reminder emails" — emails a student
who hasn't registered a course yet, at 14 days / 5 days / 24 hours
before that course's registration deadline). Each is idempotent — safe
to run as often as you like, on any schedule.

**One runner, one schedule** (see DECISIONS.md "One daily cron runner")
— rather than a separate Render Cron Job per script, `npm run daily`
(`src/jobs/runDaily.js`) runs every job in one process, one after
another, and reports each one's own result; one job throwing doesn't
stop the others. Use `npm run daily` for your actual schedule; the two
individual scripts (`npm run purge`, `npm run remind-registration`)
still work standalone too, for a one-off manual run or to debug a
single job without the others.

**Sending the reminder emails needs an SMTP provider** — this app never
had a reason to send email before, so nothing is preconfigured. Any
provider that speaks SMTP works (a free Gmail account for testing, or a
real transactional provider like Brevo/SendGrid/Mailgun/Amazon SES for
production — Gmail's sending limits are much too low for a real
cohort). Add these to your **Render** server's environment variables
(same place as `DATABASE_URL`/`JWT_SECRET`):

| Key | Value |
|---|---|
| `SMTP_HOST` | e.g. `smtp.gmail.com`, or your provider's SMTP host |
| `SMTP_PORT` | usually `587` (or `465` for implicit TLS) |
| `SMTP_USER` | your SMTP login (often the full email address) |
| `SMTP_PASS` | your SMTP password or app-specific password |
| `SMTP_FROM` | *(optional)* the "From" address shown to students, if different from `SMTP_USER` |
| `CLIENT_URL` | your Vercel URL (e.g. `https://your-app.vercel.app`) — used to link students to the student portal from inside the email; falls back to `CORS_ORIGIN` if unset |

Without these, `remind-registration` still runs safely — it just logs
that SMTP isn't configured and sends nothing, exactly like `turn.js`
falling back to STUN-only above.

**Scheduling on Render**: create ONE Render **Cron Job** (a separate
service type from your web service, same dashboard) running `npm run
daily` against the same repo/build, on an **hourly** schedule — hourly
because the reminder job wants that cadence (so nobody waits much more
than an hour after crossing a threshold), and running the purge job
hourly too costs nothing extra: it only actually deletes anything once
a retention window has passed, and is a no-op query the rest of the
time. Any other scheduler that can run a shell command against this
repo (a GitHub Actions scheduled workflow hitting a small trigger
endpoint, an always-on VM's system cron, etc.) works identically —
`npm run daily` is just a Node script.
