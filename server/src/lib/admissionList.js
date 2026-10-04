// Admission lists (2026-10-04, Uchay). Every candidate the Registrar has
// approved (offer sent) appears on their session's admission list:
//   - in batches: Batch A is the first set released, Batch B the second...
//     Department batches created by one "offer" action (same release_no)
//     that the Registrar approves one after another stay in one list
//     batch, as long as no later batch has been released in between.
//   - with a continuous serial number across batches (Batch A 1-148,
//     Batch B 149-...), ordered inside each approval by programme, then
//     surname.
// Both are fixed at approval and never renumbered. Withdrawn candidates
// keep their line, marked Withdrawn.

import { pool } from "../db/pool.js";

export function batchLetter(n) {
  if (!n || n < 1) return "";
  let s = "";
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

// Called after the Registrar approves a batch (offers sent). Gives the
// batch its list letter and its candidates their serial numbers.
export async function assignListNumbers(batchId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const b = (
      await client.query("SELECT id, institution_id, academic_session_id, release_no, list_batch_no FROM admission_batches WHERE id = $1", [batchId])
    ).rows[0];
    if (!b) {
      await client.query("ROLLBACK");
      return null;
    }
    // One numbering at a time per institution + session.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`admission-list:${b.institution_id}:${b.academic_session_id}`]);

    let batchNo = b.list_batch_no;
    if (!batchNo) {
      const latest = (
        await client.query(
          "SELECT COALESCE(max(list_batch_no), 0) AS n FROM admission_batches WHERE institution_id = $1 AND academic_session_id = $2",
          [b.institution_id, b.academic_session_id]
        )
      ).rows[0].n;
      let sibling = null;
      if (b.release_no != null) {
        sibling = (
          await client.query(
            `SELECT max(list_batch_no) AS n FROM admission_batches
             WHERE institution_id = $1 AND academic_session_id = $2 AND release_no = $3 AND id <> $4`,
            [b.institution_id, b.academic_session_id, b.release_no, b.id]
          )
        ).rows[0].n;
      }
      batchNo = sibling && sibling === latest ? sibling : latest + 1;
      await client.query("UPDATE admission_batches SET list_batch_no = $2 WHERE id = $1", [b.id, batchNo]);
    }

    const base = (
      await client.query(
        "SELECT COALESCE(max(list_position), 0) AS n FROM admission_candidates WHERE institution_id = $1 AND academic_session_id = $2",
        [b.institution_id, b.academic_session_id]
      )
    ).rows[0].n;
    await client.query(
      `WITH ordered AS (
         SELECT c.id, row_number() OVER (
                  ORDER BY p.name NULLS LAST,
                           COALESCE(ap.surname, regexp_replace(c.full_name, '^.*\\s', '')), c.full_name) AS rn
         FROM admission_candidates c
         LEFT JOIN programmes p ON p.id = c.programme_id
         LEFT JOIN applications ap ON ap.id = c.application_id
         WHERE c.batch_id = $1 AND c.list_position IS NULL AND c.offer_sent_at IS NOT NULL
       )
       UPDATE admission_candidates c SET list_position = $2 + ordered.rn FROM ordered WHERE ordered.id = c.id`,
      [b.id, base]
    );
    await client.query("COMMIT");
    return batchNo;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Plain-language stage of a candidate on the list.
export function listStatus(c) {
  switch (c.status) {
    case "admitted":
      return { key: "admitted", label: "Admitted" };
    case "forwarded_to_hod":
      return { key: "with_hod", label: "With HOD for approval" };
    case "withdrawn":
      return { key: "withdrawn", label: "Withdrawn" };
    case "accepted":
      return c.payment_confirmed && c.school_fees_confirmed
        ? { key: "fees_paid", label: "Fees paid" }
        : { key: "accepted", label: "Accepted" };
    default:
      return { key: "offered", label: "Offered" };
  }
}

const LIST_SELECT = `
  SELECT c.id, c.full_name, c.email, c.phone, c.status, c.matric_number, c.student_id,
         c.payment_confirmed, c.school_fees_confirmed, c.offer_sent_at, c.list_position,
         ab.list_batch_no, s.id AS session_id, s.name AS session_name,
         COALESCE(p.degree_awarded, p.name) AS programme_name, d.name AS department_name
  FROM admission_candidates c
  JOIN admission_batches ab ON ab.id = c.batch_id
  JOIN academic_sessions s ON s.id = c.academic_session_id
  JOIN departments d ON d.id = c.department_id
  LEFT JOIN programmes p ON p.id = c.programme_id`;

export function rowOut(r) {
  const st = listStatus(r);
  return {
    id: r.id,
    sn: r.list_position,
    batch: batchLetter(r.list_batch_no),
    batchNo: r.list_batch_no,
    fullName: r.full_name,
    email: r.email,
    phone: r.phone,
    programme: r.programme_name,
    department: r.department_name,
    matricNumber: r.matric_number,
    status: st.key,
    statusLabel: st.label,
    hasAccount: !!r.student_id,
    addedAt: r.offer_sent_at,
    sessionId: r.session_id,
    sessionName: r.session_name,
  };
}

// Sessions that have an admission list, newest first.
export async function listSessions(institutionId) {
  const r = await pool.query(
    `SELECT s.id, s.name, s.is_current, count(c.id)::int AS total,
            count(c.id) FILTER (WHERE c.status = 'admitted')::int AS admitted,
            count(DISTINCT ab.list_batch_no)::int AS batches
     FROM academic_sessions s
     JOIN admission_candidates c ON c.academic_session_id = s.id AND c.list_position IS NOT NULL
     JOIN admission_batches ab ON ab.id = c.batch_id
     WHERE s.institution_id = $1
     GROUP BY s.id
     ORDER BY s.name DESC`,
    [institutionId]
  );
  return r.rows.map((s) => ({ id: s.id, name: s.name, isCurrent: s.is_current, total: s.total, admitted: s.admitted, batches: s.batches }));
}

// One session's full list (in serial order), or a search across sessions
// by name, matric number or session/year.
export async function listRows(institutionId, { sessionId = null, q = "" } = {}) {
  const params = [institutionId];
  const where = ["c.institution_id = $1", "c.list_position IS NOT NULL"];
  if (sessionId) {
    params.push(sessionId);
    where.push(`c.academic_session_id = $${params.length}`);
  }
  const term = String(q || "").trim().slice(0, 80);
  if (term) {
    params.push(`%${term}%`);
    const p = `$${params.length}`;
    where.push(`(c.full_name ILIKE ${p} OR c.matric_number ILIKE ${p} OR s.name ILIKE ${p} OR c.email ILIKE ${p})`);
  }
  const limit = !sessionId || term ? 500 : 20000;
  const r = await pool.query(
    `${LIST_SELECT} WHERE ${where.join(" AND ")}
     ORDER BY s.name DESC, c.list_position LIMIT ${limit}`,
    params
  );
  return { rows: r.rows.map(rowOut), truncated: r.rowCount >= limit };
}

// Candidates a message goes to, checked against the institution.
export async function loadRecipients(institutionId, { candidateIds, sessionId, batchNo }) {
  if (Array.isArray(candidateIds) && candidateIds.length) {
    const r = await pool.query(`${LIST_SELECT} WHERE c.institution_id = $1 AND c.list_position IS NOT NULL AND c.id = ANY($2::uuid[])`, [
      institutionId,
      candidateIds.slice(0, 20000),
    ]);
    return r.rows;
  }
  if (!sessionId) return [];
  const params = [institutionId, sessionId];
  let extra = "";
  if (batchNo) {
    params.push(batchNo);
    extra = " AND ab.list_batch_no = $3";
  }
  const r = await pool.query(
    `${LIST_SELECT} WHERE c.institution_id = $1 AND c.list_position IS NOT NULL AND c.academic_session_id = $2${extra}`,
    params
  );
  return r.rows;
}
