// Sets seven Physiotherapy course titles to the wording of the department's curriculum list (curriculum.json). Preview by default.
//   node src/db/fixTitles.js          -> shows what it WOULD change
//   node src/db/fixTitles.js --go     -> does it
// Settings (environment): INSTITUTION (default DUFUHS), DEPARTMENT (default Physiotherapy).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const GO = process.argv.includes("--go");
const INSTITUTION = process.env.INSTITUTION || "DUFUHS";
const DEPARTMENT = process.env.DEPARTMENT || "Physiotherapy";
const CODES = ["PST311", "PST312", "PST320", "PST324", "PST427", "PST426", "PST516"];
const norm = (c) => String(c || "").toUpperCase().replace(/^DUFUHS-/, "").replace(/\s+/g, "");
const list = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "curriculum.json"), "utf8"));
const title = new Map(list.map((c) => [norm(c.code), c.title]));

try {
  const insts = (await pool.query("SELECT id, name FROM institutions WHERE lower(short_name) = lower($1) OR name ILIKE $2", [INSTITUTION, `%${INSTITUTION}%`])).rows;
  if (insts.length !== 1) throw new Error(`${insts.length ? "More than one" : "No"} institution matches "${INSTITUTION}". Set INSTITUTION.`);
  const deps = (await pool.query("SELECT id, name FROM departments WHERE institution_id = $1 AND name ILIKE $2", [insts[0].id, `%${DEPARTMENT}%`])).rows;
  if (deps.length !== 1) throw new Error(`${deps.length ? "More than one" : "No"} department matches "${DEPARTMENT}". Set DEPARTMENT.`);
  const rows = (await pool.query("SELECT id, code, title FROM courses WHERE institution_id = $1 AND department_id = $2 AND archived_at IS NULL", [insts[0].id, deps[0].id])).rows;
  let n = 0;
  console.log(`${insts[0].name} / ${deps[0].name}\n`);
  for (const r of rows) {
    const k = norm(r.code);
    if (!CODES.includes(k) || !title.has(k) || title.get(k) === r.title) continue;
    n++;
    console.log(`${r.code}\n   now:  ${r.title}\n   new:  ${title.get(k)}`);
    if (GO) await pool.query("UPDATE courses SET title = $2 WHERE id = $1", [r.id, title.get(k)]);
  }
  console.log(`\n${GO ? "Changed" : "WOULD change"} ${n} title(s).${GO ? "" : " Nothing was changed."}`);
} catch (e) {
  console.error("Stopped:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
