// Report only (changes nothing): why can Martins Nweke open and edit the DUFUHS timetable?
// The timetable can be managed by: the department's HOD, the department's timetable coordinator (named by the HOD), or an institution coordinator.
//   node scripts/whoManagesTimetable.mjs
import "dotenv/config";
import pg from "pg";
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const rows = (await pool.query(
    `SELECT d.name, d.short_code, h.full_name AS head, t.full_name AS tt_coordinator
       FROM departments d LEFT JOIN staff h ON h.id = d.head_staff_id LEFT JOIN staff t ON t.id = d.timetable_coordinator_staff_id
      WHERE d.institution_id = $1 AND (d.short_code = 'PHT' OR d.name ILIKE '%physiotherap%')`, [I])).rows;
  console.log("Physiotherapy department:");
  for (const r of rows) console.log(`  ${r.name} [${r.short_code}]  HOD: ${r.head || "none"}  |  timetable coordinator: ${r.tt_coordinator || "none"}`);
  const cols = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'staff' AND (column_name ILIKE '%coordinator%' OR column_name ILIKE '%admin%' OR column_name ILIKE '%role%')")).rows.map((c) => c.column_name);
  console.log(`Staff columns that grant wider access: ${cols.join(", ") || "none found"}`);
  for (const c of cols) {
    const r = (await pool.query(`SELECT full_name, ${c} AS v FROM staff WHERE institution_id = $1 AND full_name ILIKE '%nweke%'`, [I])).rows;
    for (const x of r) console.log(`  ${x.full_name}: ${c} = ${x.v}`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
