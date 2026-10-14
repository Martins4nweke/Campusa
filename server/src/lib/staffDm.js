// Institution-level staff direct messages (see DECISIONS.md "Staff chat
// channels: institution role DMs"). Confirmed with Uchay: one-on-one
// within each relationship, never a shared group channel — the pairs
// allowed to message each other are:
//
//   Registrar/VC  <-> any Dean
//   Registrar/VC  <-> any HOD
//   Registrar/VC  <-> any Accounts officer
//   Dean          <-> any HOD in that Dean's own faculty
//   HOD           <-> any lecturer "in" that HOD's own department — same
//                      scoping as hod.js's department-overview "Lecturers
//                      in <department>" list: home department
//                      (staff.department_id), OR course coordinator on
//                      a course in that department, OR co-lecturer/
//                      co-invigilator on one. Course chat (a separate
//                      feature) only covers people actually co-teaching a
//                      shared course; this covers the HOD's whole
//                      department, including a lecturer they've never
//                      shared a course with.
//   Institution admin <-> Registrar/VC, any Dean, any HOD, any Accounts
//                      officer (two-way: each of those also sees the admin)
//   HOD           <-> the Institution admin (in addition to the above)
//   Head of Accounts <-> each Accounts officer (see
//                      institutions.accounts_head_staff_id — a
//                      distinguishing title within the plain is_accounts
//                      flag, assigned by the Institution Coordinator).
//                      Not any-to-any between ordinary Accounts officers
//                      — matches what Uchay actually asked for ("between
//                      head of account and members"), not a peer group.
//
// Dean/HOD are positions (faculties.dean_staff_id/departments.
// head_staff_id), not static flags on the staff/JWT the way
// isVc/isRegistrar/isAccounts are, and they can change without the
// person re-logging in — so every check here re-queries the current
// holder rather than trusting anything cached, same reasoning as
// StaffNav.jsx's "am I a Dean" round trip.

import { pool } from "../db/pool.js";

// Deterministic pair key — both participants compute the same string
// regardless of who's asking, since a DM has exactly one fixed pair,
// never a membership list.
export function dmThreadKey(institutionId, staffIdA, staffIdB) {
  const [a, b] = [staffIdA, staffIdB].sort();
  return `dm:${institutionId}:${a}:${b}`;
}

// Every staff this `staff` is currently allowed to message, with
// which relationship earns it — used both to render the contact list
// and (by staffDm.js's routes) to check one specific pair before
// reading/sending. `staff` is req.staff (institutionId,
// staffId, isVc, isRegistrar, isAccounts — the JWT-baked flags).
async function loadStaffDmContacts(institutionId, staff) {
  const contacts = new Map();
  function add(rows, relationship) {
    for (const r of rows) {
      if (r.id === staff.staffId) continue;
      if (!contacts.has(r.id)) contacts.set(r.id, { id: r.id, fullName: r.full_name, email: r.email, relationship });
    }
  }

  const isRegistrarOrVc = !!(staff.isVc || staff.isRegistrar);

  // My own Dean/HOD position(s), if any — not on the JWT (see file
  // comment), so this is a real query every time, not a cached flag.
  const myDeanFaculties = await pool.query(
    "SELECT id FROM faculties WHERE institution_id = $1 AND dean_staff_id = $2",
    [institutionId, staff.staffId]
  );
  const myHodDepartments = await pool.query(
    "SELECT id, faculty_id FROM departments WHERE institution_id = $1 AND head_staff_id = $2",
    [institutionId, staff.staffId]
  );
  const isDean = myDeanFaculties.rowCount > 0;
  const isHod = myHodDepartments.rowCount > 0;

  if (isRegistrarOrVc || staff.isInstitutionCoordinator) {
    add(
      (await pool.query(
        "SELECT ex.id, ex.full_name, ex.email FROM faculties f JOIN staff ex ON ex.id = f.dean_staff_id WHERE f.institution_id = $1",
        [institutionId]
      )).rows,
      "Dean"
    );
    add(
      (await pool.query(
        "SELECT ex.id, ex.full_name, ex.email FROM departments d JOIN staff ex ON ex.id = d.head_staff_id WHERE d.institution_id = $1",
        [institutionId]
      )).rows,
      "HOD"
    );
    add(
      (await pool.query(
        "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND is_accounts",
        [institutionId]
      )).rows,
      "Accounts"
    );
  }

  if (isDean || isHod || staff.isInstitutionCoordinator) {
    add(
      (await pool.query(
        "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND (is_vc OR is_registrar)",
        [institutionId]
      )).rows,
      "Registrar/VC"
    );
  }

  if (isDean) {
    const facultyIds = myDeanFaculties.rows.map((r) => r.id);
    add(
      (await pool.query(
        "SELECT ex.id, ex.full_name, ex.email FROM departments d JOIN staff ex ON ex.id = d.head_staff_id WHERE d.faculty_id = ANY($1)",
        [facultyIds]
      )).rows,
      "HOD"
    );
  }

  if (isHod) {
    const facultyIds = myHodDepartments.rows.map((r) => r.faculty_id).filter(Boolean);
    if (facultyIds.length) {
      add(
        (await pool.query(
          "SELECT ex.id, ex.full_name, ex.email FROM faculties f JOIN staff ex ON ex.id = f.dean_staff_id WHERE f.id = ANY($1)",
          [facultyIds]
        )).rows,
        "Dean"
      );
    }

    // Every lecturer "in" a department I head — same three-way scoping
    // as hod.js's department overview (home department, OR course
    // coordinator on a course in it, OR co-lecturer/co-invigilator on
    // one), so this list always matches what the HOD dashboard already
    // shows as "Lecturers in <department>".
    const myDeptIds = myHodDepartments.rows.map((r) => r.id);
    add(
      (await pool.query(
        `SELECT DISTINCT ex.id, ex.full_name, ex.email
         FROM staff ex
         WHERE ex.department_id = ANY($1)
            OR ex.id IN (SELECT coordinator_id FROM courses WHERE department_id = ANY($1))
            OR ex.id IN (
                 SELECT ci.staff_id FROM course_invigilators ci
                 JOIN courses c2 ON c2.id = ci.course_id WHERE c2.department_id = ANY($1)
               )`,
        [myDeptIds]
      )).rows,
      "Lecturer"
    );
  }

  // The reverse direction: every department I count as "in" (by that
  // same three-way rule), so a lecturer who's never been HOD of
  // anything can still see and message their own HOD.
  const myDepartments = await pool.query(
    `SELECT DISTINCT d.id, d.head_staff_id
     FROM departments d
     WHERE d.institution_id = $1
       AND (
         d.id = (SELECT department_id FROM staff WHERE id = $2)
         OR d.id IN (SELECT department_id FROM courses WHERE coordinator_id = $2 AND department_id IS NOT NULL)
         OR d.id IN (
              SELECT c2.department_id FROM course_invigilators ci
              JOIN courses c2 ON c2.id = ci.course_id
              WHERE ci.staff_id = $2 AND c2.department_id IS NOT NULL
            )
       )`,
    [institutionId, staff.staffId]
  );
  const myHods = myDepartments.rows.filter((r) => r.head_staff_id && r.head_staff_id !== staff.staffId);
  if (myHods.length) {
    add(
      (await pool.query(
        "SELECT id, full_name, email FROM staff WHERE id = ANY($1)",
        [myHods.map((r) => r.head_staff_id)]
      )).rows,
      "HOD"
    );
  }

  // Head of Accounts <-> each Accounts officer, one-on-one — not a
  // peer group. institutions.accounts_head_staff_id is who currently
  // holds the title (assigned by the Institution Coordinator, same
  // single-holder pattern as Dean/HOD), re-queried every time for the
  // same "positions can change" reason as Dean/HOD above.
  const institutionRow = await pool.query(
    "SELECT accounts_head_staff_id FROM institutions WHERE id = $1",
    [institutionId]
  );
  const accountsHeadId = institutionRow.rows[0]?.accounts_head_staff_id || null;
  const isAccountsHead = accountsHeadId === staff.staffId;

  if (isAccountsHead) {
    add(
      (await pool.query(
        "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND is_accounts AND id != $2",
        [institutionId, staff.staffId]
      )).rows,
      "Accounts"
    );
  } else if (staff.isAccounts && accountsHeadId) {
    add(
      (await pool.query(
        "SELECT id, full_name, email FROM staff WHERE id = $1",
        [accountsHeadId]
      )).rows,
      "Head of Accounts"
    );
  }

  // Grandfather in anyone this staff already has a real conversation
  // with, even if the role rules above no longer allow starting a NEW
  // one with them — e.g. two Accounts officers who messaged each other
  // back when there was no Head-of-Accounts distinction. The rule
  // recompute above is correct for deciding who a NEW thread can be
  // opened with; it shouldn't also retroactively lock someone out of
  // their own message history. thread_key is "dm:<institutionId>:<a>:
  // <b>" (see dmThreadKey below) — both ids are always the 3rd/4th
  // colon-separated segments, so this reads them back out rather than
  // needing separate participant columns. Added LAST so a role-based
  // label (e.g. "Head of Accounts") wins over the generic one below
  // when both apply.
  add(
    (await pool.query(
      `SELECT DISTINCT ex.id, ex.full_name, ex.email
       FROM staff_dm_messages m
       JOIN staff ex ON ex.id = (
         CASE WHEN split_part(m.thread_key, ':', 3) = $2
              THEN split_part(m.thread_key, ':', 4)::uuid
              ELSE split_part(m.thread_key, ':', 3)::uuid END
       )
       WHERE m.institution_id = $1
         AND $2 IN (split_part(m.thread_key, ':', 3), split_part(m.thread_key, ':', 4))`,
      [institutionId, staff.staffId]
    )).rows,
    "Past conversation"
  );

  // Institution admin (coordinator): two-way with Registrar/VC, Deans,
  // HODs and Accounts — whoever the admin can message must also see the
  // admin, or the thread would be one-sided. Position abbreviations come
  // from the faculty/department short codes (one parallel round trip).
  const [adminQ, deanQ, hodQ] = await Promise.all([
    pool.query(
      "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND is_institution_coordinator",
      [institutionId]
    ),
    pool.query(
      "SELECT dean_staff_id AS id, short_code AS code FROM faculties WHERE institution_id = $1 AND dean_staff_id IS NOT NULL",
      [institutionId]
    ),
    pool.query(
      `SELECT d.head_staff_id AS id, d.short_code AS dept, f.short_code AS fac
       FROM departments d JOIN faculties f ON f.id = d.faculty_id
       WHERE d.institution_id = $1 AND d.head_staff_id IS NOT NULL`,
      [institutionId]
    ),
  ]);
  // Every staff member can reach the Institution admin (lecturers included). The admin
  // reaches ordinary staff by SEARCH (see searchStaffForAdmin / canStaffDm), not through
  // this list, so it stays short even at a university with thousands of staff.
  add(adminQ.rows, "Institution admin");

  const adminIds = new Set(adminQ.rows.map((r) => r.id));
  const deanOf = new Map();
  for (const r of deanQ.rows) deanOf.set(r.id, [...(deanOf.get(r.id) || []), r.code]);
  const hodOf = new Map();
  for (const r of hodQ.rows) hodOf.set(r.id, [...(hodOf.get(r.id) || []), `${r.dept} (${r.fac})`]);

  // Final label: Institution admin wins; a Dean/HOD is shown with their
  // faculty/department abbreviations; otherwise the relationship stands.
  const KEEP = new Set(["Registrar/VC", "Accounts", "Head of Accounts"]);
  for (const c of contacts.values()) {
    if (adminIds.has(c.id)) {
      c.relationship = "Institution admin";
      continue;
    }
    if (KEEP.has(c.relationship)) continue;
    const parts = [];
    if (deanOf.has(c.id)) parts.push(`Dean, ${deanOf.get(c.id).join("/")}`);
    if (hodOf.has(c.id)) parts.push(`HOD, ${hodOf.get(c.id).join("/")}`);
    if (parts.length) c.relationship = parts.join(" / ");
  }

  return [...contacts.values()];
}

// Re-derives the allowed contact list and checks whether `otherId` is
// in it — deliberately not a cheaper standalone query, so a pair that
// was allowed yesterday (a Dean who's since been replaced, say) is
// correctly refused today without needing a separate revocation step.
// Working out who someone may message takes about a dozen database round
// trips, and it was being recomputed on every message poll, every send and
// every notification-bell poll. So: keep the answer per person for 30 s;
// for the next 90 s serve the old answer instantly while one background
// refresh runs; and if several requests arrive together on a cold start,
// they share a single computation instead of each running their own.
// (A role change can therefore take up to about 2 minutes to show.)
const CONTACTS_FRESH_MS = 30000;
const CONTACTS_MAX_STALE_MS = 120000;
const contactsCache = new Map();
const contactsInFlight = new Map();

function loadShared(institutionId, staff, key) {
  if (!contactsInFlight.has(key)) {
    const p = loadStaffDmContacts(institutionId, staff)
      .then((contacts) => {
        if (contactsCache.size > 2000) contactsCache.clear();
        contactsCache.set(key, { at: Date.now(), contacts });
        return contacts;
      })
      .finally(() => contactsInFlight.delete(key));
    contactsInFlight.set(key, p);
  }
  return contactsInFlight.get(key);
}

export async function listStaffDmContacts(institutionId, staff) {
  const key = `${institutionId}:${staff.staffId}:${staff.isVc ? 1 : 0}${staff.isRegistrar ? 1 : 0}${staff.isAccounts ? 1 : 0}${staff.isInstitutionCoordinator ? 1 : 0}`;
  const hit = contactsCache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < CONTACTS_FRESH_MS) return hit.contacts;
  if (hit && age < CONTACTS_MAX_STALE_MS) {
    loadShared(institutionId, staff, key).catch(() => {});
    return hit.contacts;
  }
  return loadShared(institutionId, staff, key);
}

const DM_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The Institution admin can message ANY staff member of their own institution.
export async function adminCanReachStaff(institutionId, otherId) {
  if (!DM_UUID_RE.test(String(otherId || ""))) return false;
  const r = await pool.query(
    "SELECT 1 FROM staff WHERE id = $1 AND institution_id = $2 AND NOT COALESCE(is_platform_admin, false) LIMIT 1",
    [otherId, institutionId]
  );
  return r.rowCount > 0;
}

// Name / email search across the institution's staff, for the Institution admin.
// Capped, so it stays fast with 1000+ staff.
export async function searchStaffForAdmin(institutionId, selfId, q) {
  const like = `%${String(q || "").trim().slice(0, 60).replace(/[%_\\]/g, (m) => "\\" + m)}%`;
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.email, d.short_code AS dept
     FROM staff s LEFT JOIN departments d ON d.id = s.department_id
     WHERE s.institution_id = $1 AND s.id <> $2 AND NOT COALESCE(s.is_platform_admin, false)
       AND (s.full_name ILIKE $3 OR s.email ILIKE $3)
     ORDER BY s.full_name LIMIT 40`,
    [institutionId, selfId, like]
  );
  return r.rows.map((x) => ({ id: x.id, fullName: x.full_name, email: x.email, relationship: x.dept ? `Staff, ${x.dept}` : "Staff" }));
}

export async function canStaffDm(institutionId, staff, otherId) {
  if (staff.isInstitutionCoordinator && (await adminCanReachStaff(institutionId, otherId))) return true;
  const contacts = await listStaffDmContacts(institutionId, staff);
  return contacts.some((c) => c.id === otherId);
}
