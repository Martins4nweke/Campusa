// Essentials of Clinical Practice, 2026/2027 First semester (David Umahi Federal University of Health Sciences).
//   PST 539  NEW   "Essentials of Clinical Practice II"  (500 level, 1 unit) - made as a copy of its neighbour PST 537's settings
//   PST 623  RETITLED "Clinical Practice – III" -> "Essentials of Clinical Practice III"  (600 level, stays 1 unit)
// Only the 2026/2027 records change. Default is a report only; add --apply to make the change.
//   node scripts/essentialsClinicalPractice2026.mjs            report
//   node scripts/essentialsClinicalPractice2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const NEW = { code: "PST 539", title: "Essentials of Clinical Practice II", units: 1, like: "PST 537", team: ["Chioma", "John"] }; // lecturers: they join the course team; the weeks each takes come from the outline
const RENAME = { code: "PST 623", title: "Essentials of Clinical Practice III" };
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const bare = "regexp_replace(upper(code), '^[A-Z]{3,}-', '')";
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [inst[0].id])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session, found ${sess.length}.`);
  const find = async (code) => (await pool.query(`SELECT * FROM courses WHERE institution_id = $1 AND academic_session_id = $2 AND archived_at IS NULL AND ${bare} = $3`, [inst[0].id, sess[0].id, code])).rows;

  const [ren, like, have] = [await find(RENAME.code), await find(NEW.like), await find(NEW.code)];
  let doRename = null, doNew = null;
  if (ren.length !== 1) console.log(RENAME.code, ren.length ? `DUPLICATE (${ren.length})` : "MISSING in 2026/2027 (run the Copy first)");
  else {
    console.log(RENAME.code, ren[0].title === RENAME.title ? "already right" : "WILL CHANGE", `\n   now : "${ren[0].title}" · ${ren[0].term} · ${ren[0].credit_units} unit(s)\n   to  : "${RENAME.title}"`);
    if (ren[0].title !== RENAME.title) doRename = ren[0];
  }
  if (have.length) console.log(NEW.code, `already exists: "${have[0].title}" · ${have[0].term} · ${have[0].credit_units} unit(s)${have[0].title === NEW.title ? "" : "  <- different title, left alone"}`);
  else if (like.length !== 1) console.log(NEW.code, `cannot be made: ${NEW.like} was ${like.length ? "found twice" : "not found"} in 2026/2027 (needed to copy its settings).`);
  else {
    const l = like[0];
    console.log(NEW.code, `WILL BE MADE\n   "${NEW.title}" · ${NEW.units} unit(s) · term ${l.term} · level ${l.level} · settings copied from ${NEW.like} "${l.title}"`);
    doNew = l;
  }
  // the lecturers of PST 539: each name must match exactly one staff member
  const people = [];
  for (const n of NEW.team) {
    const m = (await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1 AND full_name ILIKE $2", [inst[0].id, `%${n}%`])).rows;
    console.log(`lecturer "${n}":`, m.length === 1 ? `${m[0].full_name}` : m.length ? `${m.length} matches (${m.map((x) => x.full_name).join("; ")}) - NOT added, add them under the course team` : "no match - NOT added");
    if (m.length === 1) people.push(m[0]);
  }
  if (!doRename && !doNew) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change.");
  else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      if (doRename) await c.query("UPDATE courses SET title = $2 WHERE id = $1", [doRename.id, RENAME.title]);
      if (doNew) {
        const l = doNew;
        const made = await c.query(
          `INSERT INTO courses (institution_id, code, title, coordinator_id, department_id, academic_session_id, level, term, credit_units, programme_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING code`,
          [l.institution_id, l.code.replace(/PST\s*\d+\s*$/i, NEW.code), NEW.title, l.coordinator_id, l.department_id, l.academic_session_id, l.level, l.term, NEW.units, l.programme_id]
        );
        for (const p of people) await c.query("INSERT INTO course_invigilators (course_id, staff_id, added_by, role) SELECT id, $2, $3, 'co_lecturer' FROM courses WHERE institution_id = $4 AND academic_session_id = $5 AND code = $1 ON CONFLICT (course_id, staff_id) DO NOTHING", [made.rows[0]?.code, p.id, l.coordinator_id, l.institution_id, l.academic_session_id]);
      }
      await c.query("COMMIT");
      console.log("\nDone.");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
