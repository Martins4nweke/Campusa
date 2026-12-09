import "dotenv/config";
import pg from "pg";
const p = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const run = async (label, sql) => {
  try { console.log("\n" + label); console.table((await p.query(sql)).rows); }
  catch (e) { console.log(label, "-> error:", e.message); }
};
await run("Latest timetables (all columns)", `select * from tt_timetables order by created_at desc limit 3`);
await run("Sessions used by PHT courses and by timetables",
  `select s.id::text, s.name, s.institution_id::text from academic_sessions s
    where s.id in ('8786de6c-e8c2-4639-ba3f-9faf67084377','3eb0e15a-cc9c-477f-8f24-64c00fb1e38b')
       or s.id in (select session_id from tt_timetables)`);
await run("Programmes used by PHT courses and by timetables",
  `select pr.id::text, pr.name from programmes pr
    where pr.id in ('9ee4d4cc-763e-4b05-bda5-6f620ada1e3e','f9e26c86-ad64-421d-ae62-78d670483046','35b95c53-db97-4f00-ba64-d2dcd8f04236')
       or pr.id in (select programme_id from tt_timetables)`);
await run("Which PHT courses sit under programme 9ee4d4cc (sample)",
  `select c.code, c.title, c.term from courses c join departments d on d.id=c.department_id
    where d.short_code='PHT' and c.programme_id='9ee4d4cc-763e-4b05-bda5-6f620ada1e3e' and c.archived_at is null order by c.code limit 8`);
await p.end();
