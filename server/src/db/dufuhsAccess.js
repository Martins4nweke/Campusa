// One-off, after `npm run onboard` for DUFUHS:
//  1. Direct access for the two staff emails that cannot receive mail:
//     password "varsitor" (change it as soon as they sign in).
//  2. The nine pilot students are marked registration-fee exempt (no
//     fees in the pilot) so they can register courses straight away.
// Safe to run again. Touches only the DUFUHS institution.
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";

const DIRECT = ["fataidayo@dufuhs.edu.ng", "chidiebele.ojukwu@dufuhs.edu.ng"];

const inst = await pool.query("SELECT id FROM institutions WHERE short_name = 'DUFUHS'");
if (inst.rowCount === 0) { console.error("DUFUHS not found. Run the onboarding first."); process.exit(1); }
const id = inst.rows[0].id;

const hash = await bcrypt.hash("varsitor", 10);
for (const email of DIRECT) {
  const r = await pool.query("UPDATE staff SET password_hash = $1 WHERE institution_id = $2 AND lower(email) = $3", [hash, id, email]);
  console.log(r.rowCount ? `direct access set: ${email}` : `NOT FOUND: ${email}`);
}
const s = await pool.query("UPDATE students SET registration_fee_exempt = true WHERE institution_id = $1", [id]);
console.log(`students marked fee-exempt: ${s.rowCount}`);
await pool.end();
