// One-off: attach the co-lecturers listed on the DUFUHS Courses tab.
// Each becomes a 'co_lecturer' on the course (same as the coordinator
// inviting them in the app). Safe to run again. Touches only DUFUHS.
import { pool } from "./pool.js";

const MAP = {
  "PHT 801": [
    "nwekemc@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 803": [
    "nwekemc@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 805": [
    "nwekemc@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 807": [
    "nwekemc@dufuhs.edu.ng",
    "ekowajl@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 809": [
    "nwekemc@dufuhs.edu.ng",
    "ekowajl@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 841": [
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 842": [
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 844": [
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 852": [
    "ekowajl@dufuhs.edu.ng"
  ],
  "PHT 821": [
    "ibenemesc@dufuhs.edu.ng"
  ],
  "PHT 822": [
    "ibenemesc@dufuhs.edu.ng"
  ],
  "PHT 824": [],
  "PHT 830": [
    "ibenemesc@dufuhs.edu.ng"
  ],
  "PHT 802": [
    "nwekemc@dufuhs.edu.ng",
    "ekowajl@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 804": [
    "nwekemc@dufuhs.edu.ng",
    "ekowajl@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ],
  "PHT 890": [
    "nwekemc@dufuhs.edu.ng",
    "ekowajl@dufuhs.edu.ng",
    "chidiebele.ojukwu@dufuhs.edu.ng"
  ]
};

const inst = await pool.query("SELECT id FROM institutions WHERE short_name = 'DUFUHS'");
if (inst.rowCount === 0) { console.error("DUFUHS not found."); process.exit(1); }
const id = inst.rows[0].id;
let added = 0, skipped = 0, missing = 0;
for (const [code, emails] of Object.entries(MAP)) {
  const c = await pool.query("SELECT id, coordinator_id FROM courses WHERE institution_id = $1 AND code = $2", [id, code]);
  if (c.rowCount === 0) { console.warn("course not found: " + code); missing++; continue; }
  for (const email of emails) {
    const s = await pool.query("SELECT id FROM staff WHERE institution_id = $1 AND lower(email) = $2", [id, email]);
    if (s.rowCount === 0) { console.warn("staff not found: " + email); missing++; continue; }
    if (s.rows[0].id === c.rows[0].coordinator_id) { skipped++; continue; }
    const r = await pool.query(
      `INSERT INTO course_invigilators (course_id, staff_id, added_by, role) VALUES ($1,$2,$3,'co_lecturer')
       ON CONFLICT (course_id, staff_id) DO UPDATE SET role = 'co_lecturer'`,
      [c.rows[0].id, s.rows[0].id, c.rows[0].coordinator_id]
    );
    added += r.rowCount;
  }
}
console.log(`co-lecturer assignments: ${added} set, ${skipped} skipped (already the coordinator), ${missing} problems`);
await pool.end();
