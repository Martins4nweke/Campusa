// Removes ONE institution and everything that belongs to it, after saving a
// copy of its database records to a backup file. Built for
// David Umahi Federal University of Health Sciences (short name DUFUHS), but
// works for any institution by its short name.
//
//   node src/db/removeInstitution.js --institution DUFUHS         (shows what would be removed, changes nothing)
//   node src/db/removeInstitution.js --institution DUFUHS --yes    (saves the backup, asks you to type a
//                                                                  confirmation, then removes it)
//
// What it does, in order:
//   1. Finds the institution and counts what is in it.
//   2. Keeps every platform-admin login: platform admins can be filed under an
//      institution only as a formality, so they are moved to a small holding
//      institution first. Without this you would lose your platform-admin login.
//   3. Writes ALL of the institution's database records to backups/<name>-<time>.json
//      (everything that will be deleted, found by following the database links).
//      If the backup cannot be written, nothing is deleted.
//   4. Deletes the institution row. Everything under it (staff, students, courses,
//      exams, lectures, applications, payments, receipts, audit log...) goes with it
//      in ONE database transaction: either all of it goes or none of it.
//   5. Removes the institution's files from storage (snapshots, voice clips,
//      lecture recordings, documents, receipts, logo, letterhead).
//
// Adding it back later: create it again from the platform admin page (or the
// onboarding script). Nothing else is needed. The backup file is a safety copy
// for you; this script does not restore from it.
//
// The backup file contains real people's personal information. Keep it somewhere
// private, and delete it once you are sure you do not need it.
import fs from "fs";
import path from "path";
import readline from "readline";
import { pool } from "./pool.js";

const HOLDING_INSTITUTION_NAME = "Platform Admin (reset holding institution)"; // same name resetKeepPlatformAdmins.js uses
const BUCKETS = ["proctor-media", "lecture-media", "admission-documents", "institution-assets", "department-documents"];

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const YES = args.includes("--yes");
const SHORT = (arg("--institution") || "").trim();

const ask = (q) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (a) => {
      rl.close();
      resolve(a.trim());
    });
  });

const looksLikeKeyColumn = (col) => /(^|_)(path|key|object)$|logo|letterhead|signature|stamp|image|video|photo|file|clip|snapshot|receipt/i.test(col);
const looksLikeKey = (v) => typeof v === "string" && v.length > 3 && v.length < 600 && !/\s/.test(v) && !/^https?:\/\//i.test(v) && (v.includes("/") || /\.[A-Za-z0-9]{2,5}$/.test(v));

async function storageClient() {
  const url = (process.env.SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return null;
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function removeFiles(keys, institutionId) {
  const supabase = await storageClient();
  if (!supabase) {
    console.log("Storage is not configured here (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing), so files were NOT removed.");
    return;
  }
  const report = {};
  for (const bucket of BUCKETS) {
    let removed = 0;
    let failed = 0;
    const list = [...keys];
    // Also anything stored under a folder named after the institution id.
    try {
      const { data } = await supabase.storage.from(bucket).list(institutionId, { limit: 1000 });
      for (const f of data || []) if (f.name) list.push(`${institutionId}/${f.name}`);
    } catch {
      /* folder may not exist */
    }
    for (let i = 0; i < list.length; i += 100) {
      const batch = list.slice(i, i + 100);
      try {
        const { data, error } = await supabase.storage.from(bucket).remove(batch);
        if (error) failed += batch.length;
        else removed += (data || []).length;
      } catch {
        failed += batch.length;
      }
    }
    report[bucket] = { removed, failed };
  }
  for (const [b, r] of Object.entries(report)) console.log(`  storage ${b}: ${r.removed} file(s) removed${r.failed ? `, ${r.failed} could not be removed` : ""}`);
}

async function main() {
  if (!SHORT) {
    console.error('Tell me which institution, e.g.\n  node src/db/removeInstitution.js --institution DUFUHS');
    process.exitCode = 1;
    return;
  }
  const target = (process.env.DATABASE_URL || "").replace(/:\/\/[^@]*@/, "://***@");
  console.log(`Database: ${target || "(DATABASE_URL not set)"}`);

  const client = await pool.connect();
  let inTx = false;
  try {
    const inst = (await client.query("SELECT id, name, short_name, is_exempt FROM institutions WHERE lower(short_name) = lower($1)", [SHORT])).rows;
    if (inst.length === 0) {
      console.log(`No institution with short name "${SHORT}" in this database. Nothing to remove.`);
      return;
    }
    if (inst.length > 1) {
      console.error(`More than one institution uses the short name "${SHORT}". Stopping so the wrong one is not removed.`);
      process.exitCode = 1;
      return;
    }
    const I = inst[0];
    if (I.name === HOLDING_INSTITUTION_NAME) {
      console.error("That is the holding institution that keeps platform-admin logins. It cannot be removed.");
      process.exitCode = 1;
      return;
    }

    // ---- what is in it
    const counts = {};
    for (const [label, sql] of [
      ["staff accounts", "SELECT count(*)::int n FROM staff WHERE institution_id = $1 AND NOT is_platform_admin"],
      ["students", "SELECT count(*)::int n FROM students WHERE institution_id = $1"],
      ["courses", "SELECT count(*)::int n FROM courses WHERE institution_id = $1"],
      ["exams", "SELECT count(*)::int n FROM exams WHERE institution_id = $1"],
      ["live lectures", "SELECT count(*)::int n FROM lectures WHERE institution_id = $1"],
      ["applications", "SELECT count(*)::int n FROM applications WHERE institution_id = $1"],
    ]) {
      try {
        counts[label] = (await client.query(sql, [I.id])).rows[0].n;
      } catch {
        counts[label] = "?";
      }
    }
    const admins = (await client.query("SELECT email FROM staff WHERE institution_id = $1 AND is_platform_admin = true", [I.id])).rows;
    console.log(`\nInstitution: ${I.name} (${I.short_name})${I.is_exempt ? "  [exempt from billing]" : ""}`);
    for (const [k, v] of Object.entries(counts)) console.log(`  ${k}: ${v}`);
    if (admins.length) console.log(`  platform-admin logins that will be KEPT (moved to the holding institution): ${admins.map((a) => a.email).join(", ")}`);
    const staffList = (await client.query("SELECT email FROM staff WHERE institution_id = $1 AND NOT is_platform_admin ORDER BY email LIMIT 40", [I.id])).rows;
    if (staffList.length) console.log(`  staff who will lose their accounts: ${staffList.map((s) => s.email).join(", ")}${counts["staff accounts"] > 40 ? ", ..." : ""}`);

    if (!YES) {
      console.log("\nNothing was changed. To go ahead (it saves a backup first, then asks you to confirm):");
      console.log(`  node src/db/removeInstitution.js --institution ${I.short_name} --yes`);
      return;
    }

    console.log("\nThis permanently deletes the institution and all its data and files. A database backup is saved first, but stored files (snapshots, clips, recordings, documents) cannot be restored.");
    const typed = await ask(`Type  REMOVE ${I.short_name}  to confirm: `);
    if (typed !== `REMOVE ${I.short_name}`) {
      console.log("Not confirmed. Nothing was changed.");
      return;
    }

    await client.query("BEGIN");
    inTx = true;

    // ---- 1. keep platform admins
    if (admins.length) {
      let holding = (await client.query("SELECT id FROM institutions WHERE name = $1", [HOLDING_INSTITUTION_NAME])).rows[0];
      if (!holding) holding = (await client.query("INSERT INTO institutions (name, is_exempt) VALUES ($1, true) RETURNING id", [HOLDING_INSTITUTION_NAME])).rows[0];
      await client.query("UPDATE institutions SET is_exempt = true WHERE id = $1", [holding.id]); // never lock the institution that holds the platform-admin login
      await client.query("UPDATE staff SET institution_id = $1 WHERE institution_id = $2 AND is_platform_admin = true", [holding.id, I.id]);
      console.log(`Moved ${admins.length} platform-admin login(s) to the holding institution.`);
    }

    // ---- 2. work out every row that deleting the institution will delete
    const edges = (
      await client.query(`
        SELECT quote_ident((SELECT relname FROM pg_class WHERE oid = c.conrelid)) AS child, quote_ident((SELECT relname FROM pg_class WHERE oid = c.confrelid)) AS parent,
               (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
                  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS ccols,
               (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
                  JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS pcols
          FROM pg_constraint c
         WHERE c.contype = 'f' AND c.confdeltype = 'c' AND c.connamespace = 'public'::regnamespace`)
    ).rows;
    const tables = new Map(); // name -> temp table
    const tmp = (name) => {
      if (!tables.has(name)) {
        const t = `rs_${tables.size}`;
        tables.set(name, t);
      }
      return tables.get(name);
    };
    const q = (s) => `"${s.replace(/"/g, '""')}"`;
    const mk = async (name) => {
      const t = tmp(name);
      await client.query(`CREATE TEMP TABLE IF NOT EXISTS ${t} (ct tid PRIMARY KEY) ON COMMIT DROP`);
      return t;
    };
    const root = await mk("institutions");
    await client.query(`INSERT INTO ${root} SELECT ctid FROM public.institutions WHERE id = $1`, [I.id]);
    for (const e of edges) {
      await mk(e.child);
      await mk(e.parent);
    }
    for (let round = 0; round < 40; round++) {
      let changed = false;
      for (const e of edges) {
        const on = e.ccols.map((cc, i) => `p.${q(e.pcols[i])} = c.${q(cc)}`).join(" AND ");
        const r = await client.query(
          `INSERT INTO ${tmp(e.child)} SELECT c.ctid FROM public.${e.child} c
            WHERE EXISTS (SELECT 1 FROM public.${e.parent} p JOIN ${tmp(e.parent)} rp ON rp.ct = p.ctid WHERE ${on})
           ON CONFLICT DO NOTHING`
        );
        if (r.rowCount > 0) changed = true;
      }
      if (!changed) break;
    }
    // Tables that carry institution_id without a cascading link: include them too.
    const loose = (
      await client.query(`
        SELECT quote_ident(c.table_name) AS table_name FROM information_schema.columns c
          JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
         WHERE c.table_schema = 'public' AND c.column_name = 'institution_id'`)
    ).rows.map((r) => r.table_name);
    for (const name of loose) {
      const t = await mk(name);
      await client.query(`INSERT INTO ${t} SELECT ctid FROM public.${name} WHERE institution_id = $1 ON CONFLICT DO NOTHING`, [I.id]);
    }

    // ---- 3. save the backup BEFORE deleting anything
    const dir = path.resolve(process.cwd(), "backups");
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(dir, `${String(I.short_name).replace(/[^A-Za-z0-9_-]/g, "_")}-${stamp}.json`);
    const fd = fs.openSync(file, "w");
    fs.writeSync(fd, `{"institution":${JSON.stringify({ id: I.id, name: I.name, short_name: I.short_name })},"savedAt":${JSON.stringify(new Date().toISOString())},"tables":{\n`);
    const keys = new Set();
    let first = true;
    let totalRows = 0;
    for (const [name, t] of [...tables.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const rows = (await client.query(`SELECT to_jsonb(x) AS r FROM public.${name} x WHERE x.ctid IN (SELECT ct FROM ${t})`)).rows.map((r) => r.r);
      if (!rows.length) continue;
      totalRows += rows.length;
      for (const row of rows)
        for (const [col, val] of Object.entries(row)) if (looksLikeKeyColumn(col) && looksLikeKey(val)) keys.add(val);
      fs.writeSync(fd, `${first ? "" : ",\n"}${JSON.stringify(name)}:${JSON.stringify(rows)}`);
      first = false;
    }
    fs.writeSync(fd, "\n}}\n");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    console.log(`Backup saved: ${file}  (${totalRows} rows)`);

    // ---- 4. delete
    await client.query("DELETE FROM institutions WHERE id = $1", [I.id]);
    for (const name of loose) {
      try {
        await client.query("SAVEPOINT s");
        await client.query(`DELETE FROM public.${name} WHERE institution_id = $1`, [I.id]);
        await client.query("RELEASE SAVEPOINT s");
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT s");
      }
    }
    const left = (await client.query("SELECT count(*)::int n FROM institutions WHERE id = $1", [I.id])).rows[0].n;
    if (left !== 0) throw new Error("The institution row is still there after delete.");
    await client.query("COMMIT");
    inTx = false;
    console.log(`\nDatabase records removed. ${I.name} is no longer on the platform.`);

    // ---- 5. files in storage (after the database commit)
    console.log(`Removing files from storage (${keys.size} known file name(s))...`);
    await removeFiles(keys, I.id);
    console.log("\nDone. To add the institution again later, create it from the platform admin page.");
    console.log(`Safety copy of the records: ${file}`);
  } catch (err) {
    if (inTx) await client.query("ROLLBACK").catch(() => {});
    console.error("\nFAILED - nothing was removed.\n", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
