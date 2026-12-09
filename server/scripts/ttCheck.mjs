import "dotenv/config";
import pg from "pg";
const p = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const run = async (label, sql) => {
  try { console.log("\n" + label); console.table((await p.query(sql)).rows); }
  catch (e) { console.log(label, "-> error:", e.message); }
};
await run("PHT courses by term / session / programme",
  `select c.term, c.academic_session_id::text as session_id, c.programme_id::text as programme_id, count(*) n
     from courses c join departments d on d.id=c.department_id
    where d.short_code='PHT' and c.archived_at is null group by 1,2,3 order by n desc`);
await run("Latest timetables",
  `select name, term, session_id::text, programme_id::text, department_id::text from tt_timetables order by created_at desc limit 3`);
await run("Sessions", `select id::text, name from academic_sessions order by 2 desc limit 6`);
await run("Programmes", `select id::text, name from programmes order by 2 limit 10`);
await p.end();
