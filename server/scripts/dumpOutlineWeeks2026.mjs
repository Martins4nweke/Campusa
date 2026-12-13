// Read only: saves who teaches each week of every 2026/2027 course outline in Varsitor into outline-weeks-dump.json (in the folder you run it from).
// Send that file back so the Word outlines can be made to match what is in Varsitor. Nothing is changed in the database.
//   node scripts/dumpOutlineWeeks2026.mjs
import "dotenv/config";
import pg from "pg";
import fs from "fs";
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [I])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session, found ${sess.length}.`);
  const names = new Map((await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1", [I])).rows.map((r) => [r.id, r.full_name]));
  const rows = (await pool.query(
    `SELECT c.code, c.title, o.weeks, co.full_name AS coordinator
       FROM tt_outlines o JOIN courses c ON c.id = o.course_id LEFT JOIN staff co ON co.id = c.coordinator_id
      WHERE c.institution_id = $1 AND c.academic_session_id = $2 AND c.archived_at IS NULL ORDER BY c.code`, [I, sess[0].id])).rows;
  const out = rows.map((r) => ({
    code: r.code, title: r.title, coordinator: r.coordinator || null,
    weeks: (Array.isArray(r.weeks) ? r.weeks : []).map((w) => ({ week: w.week, topic: w.topic, lecturer: names.get(w.lecturerId) || null })),
  }));
  fs.writeFileSync("outline-weeks-dump.json", JSON.stringify(out, null, 1));
  console.log(`Saved ${out.length} outlines to outline-weeks-dump.json (${process.cwd()}).`);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
