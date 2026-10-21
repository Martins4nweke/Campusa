// Tutorial videos: the platform admin adds them, and each person sees only the ones for their role.
// A tutorial is either an uploaded video file (private storage, watched through short-lived links)
// or a link to a video elsewhere (YouTube / Vimeo). Table is created on first use, so no SQL step.
import { pool } from "../db/pool.js";
import { isNonAcademicOfficer } from "./staffGuard.js";
import { isAdmissionsHod } from "./admissionsAccess.js";
import { lectureMedia } from "./storage.js";

export const TUTORIAL_AUDIENCES = [
  ["applicant", "Applicants"],
  ["student", "Students"],
  ["staff", "All staff"],
  ["lecturer", "Lecturers"],
  ["hod", "HODs"],
  ["dean", "Deans"],
  ["registrar", "Registrar / VC"],
  ["accounts", "Accounts"],
  ["exams_records", "Exams & Records"],
  ["admissions", "Admission Office"],
  ["coordinator", "Institution admin"],
];
export const AUDIENCE_KEYS = TUTORIAL_AUDIENCES.map((a) => a[0]);

let schemaReady = null;
export function ensureTutorialSchema() {
  if (!schemaReady) {
    schemaReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS tutorials (
           id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
           title text NOT NULL,
           description text,
           topic text NOT NULL DEFAULT 'General',
           audiences text[] NOT NULL DEFAULT '{}',
           is_public boolean NOT NULL DEFAULT false,
           video_path text,
           video_url text,
           hidden boolean NOT NULL DEFAULT false,
           sort_order integer NOT NULL DEFAULT 0,
           created_by uuid,
           created_at timestamptz NOT NULL DEFAULT now(),
           updated_at timestamptz NOT NULL DEFAULT now()
         )`
      )
      // "Show on the home page" (2026-10-21): chosen showcase videos for universities considering Varsitor.
      .then(() => pool.query("ALTER TABLE tutorials ADD COLUMN IF NOT EXISTS show_on_home boolean NOT NULL DEFAULT false"))
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

// Which tutorial audiences a staff member belongs to (checked fresh from the database).
export async function staffAudiences(staff) {
  const out = new Set(["staff"]);
  const { staffId, institutionId } = staff;
  if (!(await isNonAcademicOfficer(institutionId, staffId))) out.add("lecturer");
  const [hod, dean, office] = await Promise.all([
    pool.query("SELECT 1 FROM departments WHERE head_staff_id = $1 AND institution_id = $2 LIMIT 1", [staffId, institutionId]),
    pool.query("SELECT 1 FROM faculties WHERE dean_staff_id = $1 AND institution_id = $2 LIMIT 1", [staffId, institutionId]),
    pool.query(
      `SELECT is_vc, is_registrar, is_accounts, is_institution_coordinator,
              (exams_records_office_id IS NOT NULL) AS in_exams_records
       FROM staff WHERE id = $1 AND institution_id = $2`,
      [staffId, institutionId]
    ),
  ]);
  if (hod.rowCount) out.add("hod");
  if (dean.rowCount) out.add("dean");
  const me = office.rows[0] || {};
  if (me.is_vc || me.is_registrar) out.add("registrar");
  if (me.is_accounts) out.add("accounts");
  if (me.in_exams_records) out.add("exams_records");
  if (me.is_institution_coordinator) out.add("coordinator");
  if (await isAdmissionsHod(staff).catch(() => false)) out.add("admissions");
  return [...out];
}

// "https://youtu.be/ID", "youtube.com/watch?v=ID", "youtube.com/shorts/ID", "vimeo.com/ID" -> embeddable address.
export function embedFor(url) {
  if (!url) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");
  let m;
  if (host === "youtu.be") return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
  if (host.endsWith("youtube.com")) {
    if (u.searchParams.get("v")) return `https://www.youtube.com/embed/${u.searchParams.get("v")}`;
    if ((m = u.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)/))) return `https://www.youtube.com/embed/${m[1]}`;
  }
  if (host === "vimeo.com" && (m = u.pathname.match(/^\/(\d+)/))) return `https://player.vimeo.com/video/${m[1]}`;
  return null;
}

// Row -> what the browser gets (a short-lived watch link for uploaded files).
export async function present(row, { admin = false } = {}) {
  const isFile = !!row.video_path;
  let url = row.video_url || null;
  if (isFile) url = await lectureMedia.signedUrl(row.video_path, 60 * 60).catch(() => null);
  const out = {
    id: row.id,
    title: row.title,
    description: row.description || "",
    topic: row.topic,
    kind: isFile ? "file" : "link",
    url,
    embedUrl: isFile ? null : embedFor(row.video_url),
    createdAt: row.created_at,
  };
  if (admin) Object.assign(out, { audiences: row.audiences, isPublic: row.is_public, showOnHome: !!row.show_on_home, hidden: row.hidden, sortOrder: row.sort_order });
  return out;
}

// home: the videos chosen for the home page (for universities considering Varsitor), whoever else sees them.
export async function listFor(audiences, { isPublic = false, home = false } = {}) {
  await ensureTutorialSchema();
  const open = isPublic || home;
  const r = await pool.query(
    `SELECT * FROM tutorials
     WHERE hidden = false AND (${home ? "show_on_home = true" : isPublic ? "is_public = true" : "audiences && $1::text[]"})
     ORDER BY sort_order, created_at`,
    open ? [] : [audiences]
  );
  return Promise.all(r.rows.map((x) => present(x)));
}