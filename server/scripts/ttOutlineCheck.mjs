// Where did the outlines go? Lists the 2026/2027 courses in the latest DPT timetable and whether each has a saved outline.
import "dotenv/config";
import pg from "pg";
const p = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
try {
  const [t] = (await p.query(`SELECT t.id, t.title, t.session_id::text AS session_id, t.items FROM tt_timetables t WHERE t.title ILIKE '%Physiotherapy%' ORDER BY t.created_at DESC LIMIT 1`)).rows;
  if (!t) throw new Error("No physiotherapy timetable found.");
  console.log("Timetable:", t.title, "| session", t.session_id, "| items", t.items.length);
  const ids = t.items.map((i) => i.courseId).filter(Boolean);
  const rows = (await p.query(
    `SELECT c.code, c.term, s.name AS session, (c.academic_session_id::text = $2) AS in_timetable_session, o.source, o.file_name, jsonb_array_length(coalesce(o.weeks,'[]'::jsonb)) AS weeks, (o.file_data IS NOT NULL) AS has_word_file
       FROM courses c LEFT JOIN academic_sessions s ON s.id = c.academic_session_id LEFT JOIN tt_outlines o ON o.course_id = c.id WHERE c.id = ANY($1) ORDER BY c.code`, [ids, t.session_id])).rows;
  console.table(rows);
  console.log("Courses on the timetable:", rows.length, "| with an outline:", rows.filter((r) => r.weeks > 0).length);
  const stray = (await p.query(
    `SELECT c.code, s.name AS session, o.file_name, o.updated_at FROM tt_outlines o JOIN courses c ON c.id = o.course_id LEFT JOIN academic_sessions s ON s.id = c.academic_session_id WHERE o.updated_at > now() - interval '1 day' AND NOT (c.id = ANY($1)) ORDER BY o.updated_at DESC LIMIT 20`, [ids])).rows;
  if (stray.length) { console.log("\nOutlines saved in the last day to courses NOT on this timetable:"); console.table(stray); }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await p.end(); }
