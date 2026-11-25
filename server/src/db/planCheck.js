// Shows, for every university, what would happen if TOOL_PLAN_ENFORCE=yes were switched on today. Reports only; changes nothing.
//   node src/db/planCheck.js
import { pool } from "./pool.js";
import { PLAN_GATED, toolsIncludedBy, planEnforcing } from "../lib/toolPlans.js";
import { TOOL_KEYS } from "../lib/toolLocks.js";

const name = (k) => TOOL_KEYS[k] || k;
const today = new Date().toISOString().slice(0, 10);
const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
try {
  const insts = (await pool.query("SELECT id, name, short_name, plan, is_exempt FROM institutions ORDER BY name")).rows;
  const adds = (await pool.query("SELECT institution_id, tool_key, note, to_char(ends_at, 'YYYY-MM-DD') AS ends_at FROM institution_tool_addons")).rows.filter(Boolean);
  const count = async (sql, id) => Number((await pool.query(sql, [id])).rows[0].n);
  console.log(`Enforcement is ${planEnforcing() ? "ON" : "OFF"} on this machine (it is set on Render, so this only shows what THIS shell has). Tools decided by plans: ${PLAN_GATED.map(name).join(", ")}.\n`);
  let notReady = 0;
  for (const i of insts) {
    const staff = await count("SELECT count(*) AS n FROM staff WHERE institution_id = $1", i.id);
    const students = await count("SELECT count(*) AS n FROM students WHERE institution_id = $1", i.id);
    const a = adds.filter((x) => x.institution_id === i.id);
    const live = a.filter((x) => !x.ends_at || x.ends_at >= today).map((x) => x.tool_key);
    const covered = i.is_exempt ? PLAN_GATED.slice() : [...new Set([...toolsIncludedBy(i.plan), ...live])];
    const lost = PLAN_GATED.filter((k) => !covered.includes(k));
    console.log(`${i.name}${i.short_name ? ` (${i.short_name})` : ""}  -  ${staff} staff, ${students} students`);
    console.log(`   plan: ${i.is_exempt ? "EXEMPT (every tool)" : i.plan || "NOT SET"}`);
    for (const x of a) {
      const expired = x.ends_at && x.ends_at < today;
      const soon = x.ends_at && x.ends_at >= today && x.ends_at <= in30;
      console.log(`   add-on: ${name(x.tool_key)}${x.ends_at ? ` until ${x.ends_at}` : " (no end date)"}${expired ? "  ** EXPIRED **" : soon ? "  ** ends within 30 days **" : ""}${x.note ? `  [${x.note}]` : ""}`);
    }
    console.log(`   covered: ${covered.map(name).join(", ") || "none"}`);
    if (lost.length) { notReady++; console.log(`   WOULD LOSE (${lost.length}): ${lost.map(name).join(", ")}${!i.is_exempt && !i.plan ? "   <- no plan set, so every plan-based tool is lost" : ""}`); }
    else console.log("   would lose: nothing");
    console.log("");
  }
  console.log(`${insts.length} universities. ${notReady} would lose at least one tool if enforcement were switched on now.`);
  console.log(notReady ? "Fix those first (set the plan, or give an add-on / exempt), then run this again." : "Every university keeps every tool. It is safe to switch on.");
} catch (e) {
  console.error("Stopped:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
