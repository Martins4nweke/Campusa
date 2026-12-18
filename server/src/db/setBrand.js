// Create or update a college and its brand profile.
//   $env:SHORT="GATEWAY"; $env:NAME="Gateway City College"; $env:TAGLINE="Ignite Your Future"
//   $env:PRIMARY="#0a5cad"; $env:ACCENT="#f5a623"; $env:EMAIL_DOMAIN="gatewaycitycollege.edu.za"
//   $env:CUSTOM_DOMAIN="portal.gatewaycitycollege.edu.za"   (optional)
//   node src/db/setBrand.js
// SHORT is the college's address name: GATEWAY -> gateway.campusa.co.za. Leave a value unset to keep what is saved.
import fs from "node:fs";
import pg from "pg";

const e = (k) => (process.env[k] || "").trim();
const short = e("SHORT");
if (!/^[A-Za-z0-9_-]{2,40}$/.test(short)) { console.log("Set SHORT (2-40 letters, digits, - or _)."); process.exit(1); }
for (const k of ["PRIMARY", "ACCENT"]) {
  if (e(k) && !/^#[0-9a-fA-F]{6}$/.test(e(k))) { console.log(k + " must look like #0a5cad"); process.exit(1); }
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const found = await pool.query("SELECT id, name FROM institutions WHERE lower(short_name) = lower($1)", [short]);
let id;
if (found.rows[0]) {
  id = found.rows[0].id;
  if (e("NAME")) await pool.query("UPDATE institutions SET name = $1 WHERE id = $2", [e("NAME"), id]);
  console.log("Updating", e("NAME") || found.rows[0].name);
} else {
  if (!e("NAME")) { console.log("No college with SHORT=" + short + " yet. Set NAME to create it."); await pool.end(); process.exit(1); }
  const c = await pool.query("INSERT INTO institutions (name, short_name) VALUES ($1, $2) RETURNING id", [e("NAME"), short.toUpperCase()]);
  id = c.rows[0].id;
  console.log("Created", e("NAME"));
}
const set = { brand_tagline: e("TAGLINE"), brand_primary: e("PRIMARY"), brand_accent: e("ACCENT"), email_domain: e("EMAIL_DOMAIN").toLowerCase(), custom_domain: e("CUSTOM_DOMAIN").toLowerCase() };
for (const [col, val] of Object.entries(set)) {
  if (val) await pool.query(`UPDATE institutions SET ${col} = $1 WHERE id = $2`, [val, id]);
}
if (e("CONTENT_FILE")) {
  const content = JSON.parse(fs.readFileSync(e("CONTENT_FILE"), "utf8"));
  await pool.query("UPDATE institutions SET brand_content = $1 WHERE id = $2", [JSON.stringify(content), id]);
  console.log("Saved front page content from", e("CONTENT_FILE"));
}
const out = await pool.query("SELECT name, short_name, brand_tagline, brand_primary, brand_accent, email_domain, custom_domain FROM institutions WHERE id = $1", [id]);
console.table(out.rows);
await pool.end();
