// Make sure the departments that teach service courses to Physiotherapy exist at David Umahi Federal University of Health Sciences
// (Pathology, Pharmacology, Medical Laboratory) and that Dr Martins Nweke heads them.
//   node scripts/ensureServiceDepartments.mjs            report only
//   node scripts/ensureServiceDepartments.mjs --apply    create what is missing and set the head (one transaction)
// A department that exists keeps its head unless it has none. Nothing is deleted.
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const HOD_EMAIL = "nwekemc@dufuhs.edu.ng";
const WANT = [
  { label: "Pathology", match: ["patholog"], name: "Pathology", code: "PTH" },
  { label: "Pharmacology", match: ["pharmacolog"], name: "Pharmacology", code: "PHC" },
  { label: "Medical Laboratory", match: ["medical lab", "laboratory"], name: "Medical Laboratory Science", code: "MLS" },
];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const hod = (await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1 AND lower(email) = lower($2)", [I, HOD_EMAIL])).rows[0];
  if (!hod) throw new Error(`No staff account with email ${HOD_EMAIL} at ${inst[0].name}.`);
  console.log(`Institution: ${inst[0].name}\nHead to appoint: ${hod.full_name} (${HOD_EMAIL})\n`);
  const depts = (await pool.query("SELECT d.id, d.name, d.short_code, d.faculty_id, d.head_staff_id, s.full_name AS head FROM departments d LEFT JOIN staff s ON s.id = d.head_staff_id WHERE d.institution_id = $1", [I])).rows;
  const phys = depts.find((d) => d.short_code === "PHT") || depts.find((d) => /physiotherap/i.test(d.name));
  if (!phys) throw new Error("Could not find the Physiotherapy department (to use its faculty for new departments).");
  const plan = [];
  for (const w of WANT) {
    const hit = depts.filter((d) => w.match.some((m) => (d.name + " " + d.short_code).toLowerCase().includes(m)));
    if (hit.length > 1) console.log(`${w.label}: ${hit.length} matching departments (${hit.map((d) => `${d.name} [${d.short_code}]`).join("; ")}). Leaving them for you to choose.`);
    else if (hit.length === 1) {
      const d = hit[0];
      const act = !d.head_staff_id ? "set head" : d.head_staff_id === hod.id ? "none" : "none (already headed by " + d.head + ")";
      console.log(`${w.label}: exists as "${d.name}" [${d.short_code}]. Head: ${d.head || "nobody"}. -> ${act}`);
      if (!d.head_staff_id) plan.push({ kind: "head", id: d.id, label: w.label });
    } else {
      const clash = depts.find((d) => d.short_code === w.code);
      console.log(`${w.label}: missing. -> create "${w.name}" [${w.code}] under the same faculty as Physiotherapy, head ${hod.full_name}${clash ? ` (CODE ${w.code} IS TAKEN by ${clash.name}; will not create)` : ""}`);
      if (!clash) plan.push({ kind: "create", w });
    }
  }
  if (!plan.length) console.log("\nNothing to do.");
  else if (!APPLY) console.log("\nRun again with --apply to make these changes.");
  else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      for (const p of plan) {
        if (p.kind === "create") await c.query("INSERT INTO departments (institution_id, faculty_id, name, short_code, head_staff_id) VALUES ($1,$2,$3,$4,$5)", [I, phys.faculty_id, p.w.name, p.w.code, hod.id]);
        else await c.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [p.id, hod.id]);
      }
      await c.query("COMMIT");
      console.log(`\nDone: ${plan.length} change(s) made.`);
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }
} catch (e) {
  console.error("Failed:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
