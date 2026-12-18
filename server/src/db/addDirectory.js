// Adds the directory columns to institutions, and optionally lists a college.
//   node src/db/addDirectory.js                        (just adds the columns)
//   $env:SHORT="GATEWAY"; $env:CITY="Durban"; $env:PROVINCE="KwaZulu-Natal"; $env:LISTED="1"; node src/db/addDirectory.js
// LISTED=1 shows the college in the campusa.co.za directory; LISTED=0 hides it. Colleges are hidden until you list them.
import pg from "pg";

const e = (k) => (process.env[k] || "").trim();
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS city TEXT");
await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS province TEXT");
await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS is_listed BOOLEAN NOT NULL DEFAULT false");
console.log("Directory columns are in place.");
if (e("SHORT")) {
  const f = await pool.query("SELECT id FROM institutions WHERE lower(short_name) = lower($1)", [e("SHORT")]);
  if (!f.rows[0]) { console.log("No college with SHORT=" + e("SHORT")); await pool.end(); process.exit(1); }
  const id = f.rows[0].id;
  if (e("CITY")) await pool.query("UPDATE institutions SET city = $1 WHERE id = $2", [e("CITY"), id]);
  if (e("PROVINCE")) await pool.query("UPDATE institutions SET province = $1 WHERE id = $2", [e("PROVINCE"), id]);
  if (e("LISTED")) await pool.query("UPDATE institutions SET is_listed = $1 WHERE id = $2", [e("LISTED") === "1", id]);
  const out = await pool.query("SELECT name, short_name, city, province, is_listed FROM institutions WHERE id = $1", [id]);
  console.table(out.rows);
}
await pool.end();
