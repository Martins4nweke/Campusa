// Adds ONE separate Institution Coordinator to an existing Peaceland demo
// (coordinator@peacelanduni.edu.ng). Safe to run twice. Removed by clearPeaceland.js.
//   PLU_DEMO_PASSWORD='...' node src/db/addPeacelandCoordinator.js
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";

const EMAIL = "coordinator@peacelanduni.edu.ng";
const pw = process.env.PLU_DEMO_PASSWORD || "";
if (pw.length < 8) { console.error("Set PLU_DEMO_PASSWORD (8+ characters)."); process.exit(1); }
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE short_name = 'PLU'")).rows[0];
  if (!inst) throw new Error("Peaceland (PLU) is not in this database. Run install-peaceland.ps1 first.");
  const have = await pool.query("SELECT 1 FROM staff WHERE institution_id = $1 AND lower(email) = $2", [inst.id, EMAIL]);
  if (have.rowCount) { console.log(`${EMAIL} already exists. Nothing changed.`); }
  else {
    const hash = await bcrypt.hash(pw, 10);
    await pool.query(
      "INSERT INTO staff (institution_id, email, password_hash, full_name, is_institution_coordinator) VALUES ($1,$2,$3,'Mrs. Ngozi Eneh',true)",
      [inst.id, EMAIL, hash]
    );
    console.log(`Added Institution Coordinator: ${EMAIL} (demo password).`);
  }
} catch (err) {
  console.error("FAILED - nothing was added.\n", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
