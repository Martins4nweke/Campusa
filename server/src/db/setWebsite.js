// Saves a college's own website address into its front page content (other saved content is kept).
//   $env:SHORT="GATEWAY"; $env:WEBSITE="https://gatewaycitycollege.edu.za/"; node src/db/setWebsite.js
import pg from "pg";

const e = (k) => (process.env[k] || "").trim();
const short = e("SHORT");
const site = e("WEBSITE");
if (!/^[A-Za-z0-9_-]{2,40}$/.test(short) || !/^https?:\/\/[^\s<>"]+$/i.test(site)) {
  console.log("Set SHORT (the college's short name) and WEBSITE (a full address starting with https://).");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const r = await pool.query("SELECT id, brand_content FROM institutions WHERE lower(short_name) = lower($1)", [short]);
if (!r.rows[0]) { console.log("No college with SHORT=" + short); await pool.end(); process.exit(1); }
let c = r.rows[0].brand_content;
if (typeof c === "string") { try { c = JSON.parse(c); } catch { c = {}; } }
if (!c || typeof c !== "object") c = {};
c.website = site;
await pool.query("UPDATE institutions SET brand_content = $1 WHERE id = $2", [JSON.stringify(c), r.rows[0].id]);
console.log("Saved website for " + short + ": " + site);
await pool.end();
