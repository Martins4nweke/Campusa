// Usage (from C:\Users\USER\Projects\invigil-app\server):
//   node run-fees-check.mjs 1     -> show why PLU/CSC/2023/003 can't find its fee (read-only)
//   node run-fees-check.mjs 2     -> fill missing student departments from the matric number
//   node run-fees-check.mjs 3     -> give already-exempt students their Accounts record
// Put this file and stage1-fees-check.sql in the server folder.
import "dotenv/config";
import { readFileSync } from "fs";
import { pool } from "./src/db/pool.js";

const n = process.argv[2];
if (!["1", "2", "3"].includes(n)) { console.log("Pass 1, 2 or 3."); process.exit(1); }
const text = readFileSync(new URL("./stage1-fees-check.sql", import.meta.url), "utf-8");
const parts = text.split(/^-- (?=\d\))/m).filter((p) => /^\d\)/.test(p));
const part = parts.find((p) => p.startsWith(n + ")"));
const sql = part.split("\n").slice(1).filter((l) => !l.trim().startsWith("--")).join("\n").trim().replace(/;\s*$/, "");
try {
  const r = await pool.query(sql);
  if (r.rows && r.rows.length) console.table(r.rows);
  else console.log(r.command, "rows affected/returned:", r.rowCount);
} catch (e) { console.error("Error:", e.message); }
await pool.end();
