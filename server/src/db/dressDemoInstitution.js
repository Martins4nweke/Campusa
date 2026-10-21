// Dress the demo institution as another school, for VideoScript's welcome videos (DEMO COPY ONLY).
//
// VideoScript makes a school's videos from tutorials filmed on the DUFUHS demo data. Before filming a copy, it runs
// the demo-data reset with the copy's names in VIDEOSCRIPT_NAMES, for example
//   [{"from":"David Umahi Federal University of Health Sciences","to":"University of Lagos"},
//    {"from":"DUFUHS","to":"UNILAG"},
//    {"from":"Nursing Science (Demo)","to":"Chemistry"},
//    {"from":"B.N.Sc.","to":"B.Sc."}]
// This script then renames, in the demo data only:
//   - the institution: its full name and short name (so the application page becomes /apply/UNILAG), and hides
//     its logo (another school's video must not show the DUFUHS logo);
//   - faculty, department and programme names, the degree a programme awards, and the programme adverts' text,
//     wherever a name to change appears in them (whole words, same capital letters, as VideoScript does).
// The demo accounts keep their emails, so VideoScript still signs in with them. A programme's LEVEL (undergraduate
// or postgraduate) does not change: renaming Nursing to Chemistry works fully; an undergraduate programme renamed
// to "MBA" still behaves like an undergraduate one (plan a real postgraduate demo video for that).
//
// Run order (VideoScript Connect -> Demo-data reset):
//   node src/db/dressDemoInstitution.js --undo && npm run seed && node src/db/seedAdmissionsDemo.js && node src/db/dressDemoInstitution.js
// --undo first puts every original name back, so the seeds find "DUFUHS" again. With no names (an ordinary
// video), the last step does nothing. Everything happens in one transaction: a problem changes nothing.
//
// SAFETY: refuses to run unless DATABASE_URL points at this computer (localhost), or VARSITOR_DEMO_DB=yes is set
// on purpose for a demo database kept online. It never runs against the live database.
import pg from "pg";
import dotenv from "dotenv";
dotenv.config();

const DEMO_SHORT = process.env.VARSITOR_DEMO_SHORT || "DUFUHS";
const url = process.env.DATABASE_URL || "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) || /^postgres(ql)?:\/\/(localhost|127\.0\.0\.1)/.test(url);
if (!local && process.env.VARSITOR_DEMO_DB !== "yes") {
  console.error("Not run: DATABASE_URL is not on this computer. This script is for the demo copy only (set VARSITOR_DEMO_DB=yes only for a demo database kept online).");
  process.exit(1);
}

const undo = process.argv.includes("--undo");
let names = [];
try {
  names = JSON.parse(process.env.VIDEOSCRIPT_NAMES || "[]");
  if (!Array.isArray(names)) names = [];
} catch {
  names = [];
}
names = names.map((n) => ({ from: String(n?.from ?? "").trim(), to: String(n?.to ?? "").trim() })).filter((n) => n.from && n.to && n.from !== n.to);

// Text the demo data shows on screen, besides the institution's own names.
const TARGETS = [
  ["faculties", ["name"]],
  ["departments", ["name"]],
  ["programmes", ["name", "degree_awarded"]],
  ["programme_adverts", ["headline", "description", "school_name", "mark", "button_text"]],
];

// Same rules as VideoScript's own swap: exact text, whole words, longest names first.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const AL = /[\p{L}\p{N}]/u;
function replacer(list) {
  if (!list.length) return (t) => t;
  const order = [...list].sort((a, b) => b.from.length - a.from.length);
  const one = (f) => `${AL.test(f[0]) ? "(?<![\\p{L}\\p{N}])" : ""}${esc(f)}${AL.test(f[f.length - 1]) ? "(?![\\p{L}\\p{N}])" : ""}`;
  const re = new RegExp(order.map((n) => one(n.from)).join("|"), "gu");
  const to = new Map(order.map((n) => [n.from, n.to]));
  return (t) => (typeof t === "string" && t ? t.replace(re, (m) => to.get(m)) : t);
}

const pool = new pg.Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });

async function columnsOf(db, table) {
  const r = await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1", [table]);
  return new Set(r.rows.map((x) => x.column_name));
}

async function main() {
  const db = await pool.connect();
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS demo_dressing (
      institution_id UUID PRIMARY KEY,
      original_name TEXT NOT NULL,
      original_short TEXT,
      original_logo_key TEXT,
      dressed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    await db.query(`CREATE TABLE IF NOT EXISTS demo_dressing_rows (
      table_name TEXT NOT NULL,
      row_id UUID NOT NULL,
      column_name TEXT NOT NULL,
      original TEXT,
      PRIMARY KEY (table_name, row_id, column_name)
    )`);
    await db.query("BEGIN");

    if (undo) {
      const rows = await db.query("SELECT * FROM demo_dressing_rows");
      for (const r of rows.rows) {
        const [, cols] = TARGETS.find(([t]) => t === r.table_name) ?? [];
        if (!cols || !cols.includes(r.column_name)) continue; // only the tables and columns this script changes
        await db.query(`UPDATE ${r.table_name} SET ${r.column_name} = $1 WHERE id = $2`, [r.original, r.row_id]);
      }
      await db.query("DELETE FROM demo_dressing_rows");
      const inst = await db.query("SELECT * FROM demo_dressing");
      for (const d of inst.rows) {
        await db.query("UPDATE institutions SET name = $1, short_name = $2, logo_key = $3 WHERE id = $4", [d.original_name, d.original_short, d.original_logo_key, d.institution_id]);
        console.log(`Demo institution back to "${d.original_name}" (${d.original_short}).`);
      }
      await db.query("DELETE FROM demo_dressing");
      await db.query("COMMIT");
      if (!inst.rowCount && !rows.rowCount) console.log("Demo data already has its own names.");
      else if (rows.rowCount) console.log(`Put back ${rows.rowCount} programme, department and advert name${rows.rowCount === 1 ? "" : "s"}.`);
      return;
    }

    if (!names.length) {
      await db.query("COMMIT");
      console.log("No other names for this video: the demo data keeps its own names.");
      return;
    }
    const inst = (await db.query("SELECT id, name, short_name, logo_key FROM institutions WHERE short_name = $1", [DEMO_SHORT])).rows[0];
    if (!inst) {
      const dressed = await db.query("SELECT 1 FROM demo_dressing LIMIT 1");
      throw new Error(dressed.rowCount
        ? "Not dressed again: the demo data is still dressed from the last video. Put --undo before the seeds in the reset command (see the top of this file)."
        : `Not dressed: no demo institution with short name ${DEMO_SHORT}. Run the seed first.`);
    }

    // 1. The institution: its full name and short name are replaced when they match a name exactly.
    let name = inst.name;
    let short = inst.short_name;
    for (const n of names) {
      if (n.from === inst.name) name = n.to;
      if (n.from === inst.short_name) short = n.to;
    }
    if (short && /\s/.test(short)) throw new Error(`Not dressed: the short name "${short}" has spaces. Use letters and numbers only (it is part of the application page address).`);
    if (name !== inst.name || short !== inst.short_name) {
      const clash = await db.query("SELECT 1 FROM institutions WHERE id <> $1 AND (name = $2 OR short_name = $3)", [inst.id, name, short]);
      if (clash.rowCount) throw new Error(`Not dressed: another institution in the demo database is already called "${name}" or "${short}".`);
      await db.query("INSERT INTO demo_dressing (institution_id, original_name, original_short, original_logo_key) VALUES ($1, $2, $3, $4) ON CONFLICT (institution_id) DO NOTHING", [inst.id, inst.name, inst.short_name, inst.logo_key]);
      await db.query("UPDATE institutions SET name = $1, short_name = $2, logo_key = NULL WHERE id = $3", [name, short, inst.id]);
    }

    // 2. Faculties, departments, programmes (and their degree), adverts: names inside their text.
    const sw = replacer(names);
    const changed = [];
    for (const [table, wanted] of TARGETS) {
      const have = await columnsOf(db, table);
      const cols = wanted.filter((c) => have.has(c));
      if (!cols.length || !have.has("institution_id")) continue;
      const rows = await db.query(`SELECT id, ${cols.join(", ")} FROM ${table} WHERE institution_id = $1`, [inst.id]);
      for (const row of rows.rows) {
        for (const c of cols) {
          const next = sw(row[c]);
          if (next === row[c]) continue;
          await db.query("INSERT INTO demo_dressing_rows (table_name, row_id, column_name, original) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [table, row.id, c, row[c]]);
          try {
            await db.query(`UPDATE ${table} SET ${c} = $1 WHERE id = $2`, [next, row.id]);
          } catch (err) {
            if (err.code === "23505") throw new Error(`Not dressed: renaming "${row[c]}" to "${next}" would give two ${table} the same name. Nothing was changed.`);
            throw err;
          }
          changed.push(`${row[c]} -> ${next}`);
        }
      }
    }
    await db.query("COMMIT");
    if (name !== inst.name || short !== inst.short_name) console.log(`Demo institution dressed as "${name}" (${short}) for this video.`);
    if (changed.length) console.log(`Also renamed for this video: ${[...new Set(changed)].join("; ")}.`);
    if (name === inst.name && short === inst.short_name && !changed.length) console.log(`None of the names (${names.map((n) => n.from).join(", ")}) is in the demo data; nothing changed.`);
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    db.release();
  }
}

main()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
