// Matric-number generation (see PLATFORM_BLUEPRINT.md §3, DECISIONS.md
// "Phase 5"). Two independent pieces: learning the institution's own
// pattern from one sample string (done once, by an Institution
// Coordinator, via routes/institutionAdmin.js), and handing out the
// next number in that pattern at HOD-admission time (used by
// routes/admission.js), which is the only piece that touches the
// database.

// Learn {prefix, delimiter, yearDigits, seqDigits} from one sample like
// "DUFUHS/MED/21/001" plus the department's own short_code ("MED") —
// the department code anchors where in the sample the institution code,
// year, and sequence sit, so this doesn't have to guess field order
// beyond "department code is one of the parts."
export class UnrecognizedMatricSampleError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

export function learnMatricPattern(sample, departmentShortCode) {
  const trimmedSample = (sample || "").trim();
  const deptCode = (departmentShortCode || "").trim().toUpperCase();
  if (!trimmedSample) throw new UnrecognizedMatricSampleError("A sample matric number is required.");
  if (!deptCode) throw new UnrecognizedMatricSampleError("A department short code is required to anchor the sample.");

  // First run of non-alphanumeric characters is treated as the
  // delimiter — covers "/", "-", "_" and similar single-character
  // separators, which is every convention we've seen described.
  const delimiterMatch = trimmedSample.match(/[^A-Za-z0-9]+/);
  if (!delimiterMatch) {
    throw new UnrecognizedMatricSampleError(
      `Couldn't find a separator in "${trimmedSample}" — expected something like "DUFUHS/MED/21/001".`
    );
  }
  const delimiter = delimiterMatch[0];
  const parts = trimmedSample.split(delimiter).map((p) => p.trim()).filter(Boolean);
  if (parts.length !== 4) {
    throw new UnrecognizedMatricSampleError(
      `Expected 4 parts separated by "${delimiter}" (institution/department/year/sequence), found ${parts.length} in "${trimmedSample}".`
    );
  }

  const deptIdx = parts.findIndex((p) => p.toUpperCase() === deptCode);
  if (deptIdx === -1) {
    throw new UnrecognizedMatricSampleError(
      `Couldn't find department code "${deptCode}" anywhere in "${trimmedSample}" — check the sample matches this department.`
    );
  }
  // Institution code is expected immediately before the department code
  // (matches every example given: INST/DEPT/YEAR/SEQ). The remaining two
  // parts, in whatever order they appear after the department code, are
  // year then sequence — both purely numeric.
  if (deptIdx === 0) {
    throw new UnrecognizedMatricSampleError(
      `Expected an institution code before the department code in "${trimmedSample}".`
    );
  }
  const prefix = parts[deptIdx - 1];
  const remaining = parts.filter((_, i) => i !== deptIdx - 1 && i !== deptIdx);
  if (remaining.length !== 2 || remaining.some((p) => !/^\d+$/.test(p))) {
    throw new UnrecognizedMatricSampleError(
      `Expected the remaining two parts of "${trimmedSample}" to be plain numbers (year, then sequence).`
    );
  }
  const [yearPart, seqPart] = remaining;

  return {
    prefix: prefix.toUpperCase(),
    delimiter,
    yearDigits: yearPart.length,
    seqDigits: seqPart.length,
  };
}

// Render one matric number from the institution's learned pattern.
export function formatMatricNumber(institution, departmentShortCode, admissionYear, seq) {
  const yearStr = String(admissionYear).slice(-institution.matric_year_digits).padStart(institution.matric_year_digits, "0");
  const seqStr = String(seq).padStart(institution.matric_seq_digits, "0");
  return [institution.matric_prefix, departmentShortCode.toUpperCase(), yearStr, seqStr].join(institution.matric_delimiter);
}

// Hands out the next available sequence number for (institution,
// department, admissionYear) — freed-pool first (lowest seq — see
// schema.sql's matric_number_freed_pool comment), else the running
// counter. Must run inside a transaction on `client` (a checked-out
// pool client, already BEGINned by the caller) since this does a
// read-then-write that must not race with another admission happening
// at the same moment.
export async function nextMatricSeq(client, { institutionId, departmentId, admissionYear }) {
  const freed = await client.query(
    `SELECT id, seq FROM matric_number_freed_pool
     WHERE institution_id = $1 AND department_id = $2 AND admission_year = $3
     ORDER BY seq ASC LIMIT 1 FOR UPDATE SKIP LOCKED`,
    [institutionId, departmentId, admissionYear]
  );
  if (freed.rowCount > 0) {
    await client.query("DELETE FROM matric_number_freed_pool WHERE id = $1", [freed.rows[0].id]);
    return freed.rows[0].seq;
  }

  // Seed the row at 1 if this is the first candidate ever admitted for
  // this (institution, department, year) — a no-op if it already
  // exists. Then atomically increment and hand out the PRE-increment
  // value, so two concurrent admissions can never receive the same
  // sequence number.
  await client.query(
    `INSERT INTO matric_number_counters (institution_id, department_id, admission_year, next_seq)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (institution_id, department_id, admission_year) DO NOTHING`,
    [institutionId, departmentId, admissionYear]
  );
  const counter = await client.query(
    `UPDATE matric_number_counters SET next_seq = next_seq + 1
     WHERE institution_id = $1 AND department_id = $2 AND admission_year = $3
     RETURNING next_seq - 1 AS assigned_seq`,
    [institutionId, departmentId, admissionYear]
  );
  return counter.rows[0].assigned_seq;
}
