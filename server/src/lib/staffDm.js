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
export async function listStaffDmContacts(institutionId, staff) {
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

  if (isRegistrarOrVc) {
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

  if (isDean || isHod) {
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

  return [...contacts.values()];
}

// Re-derives the allowed contact list and checks whether `otherId` is
// in it — deliberately not a cheaper standalone query, so a pair that
// was allowed yesterday (a Dean who's since been replaced, say) is
// correctly refused today without needing a separate revocation step.
export async function canStaffDm(institutionId, staff, otherId) {
  const contacts = await listStaffDmContacts(institutionId, staff);
  return contacts.some((c) => c.id === otherId);
}
