// Class list upload (2026-11-05): one Excel/CSV file per department creates or updates its student records, so the
// students can sign up (an email on file is needed for the sign-up code) and, where the programme has automatic
// rosters, are put on their level's courses straight away.
// Columns (any order, loose header matching): Matric number, Surname, Other names (or Name), Email, Programme, Level,
// Professional exam (optional, a number such as 2).
// Rules:
// - A new matric number becomes a student of this department.
// - A student already in ANOTHER department is skipped (that department manages them).
// - A student who already has a portal account keeps their email if they have one (the Institution admin changes it).
// - Graduated, suspended and withdrawn students are skipped. The plan's student limit is respected for new students.
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { parseTableFile } from "./parseTable.js";
import { ensureStandingColumns, validLevel, validStage, stageAllowed } from "./studentStanding.js";
import { properName } from "./nameCase.js";
import { makeSeatGuard } from "./planUsage.js";
import { syncAutoRoster } from "./autoRoster.js";

const BLOCKED = new Set(["graduated", "suspended", "withdrawn"]);
const norm = (k) => String(k).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function classListTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Matric number", "Surname", "Other names", "Email", "Programme", "Level", "Professional exam"],
    ["DUFUHS/PST/2024/00001", "Okafor", "Chinedu Emmanuel", "c.okafor@example.com", "Doctor of Physiotherapy (DPT)", 200, ""],
  ]);
  ws["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 24 }, { wch: 30 }, { wch: 32 }, { wch: 7 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Class list");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

export async function importClassList({ institutionId, departmentId, buffer, filename }) {
  await ensureStandingColumns();
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS surname TEXT");
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS other_names TEXT");
  const rows = parseTableFile(buffer, filename);
  if (!rows.length) return { error: "The file has no rows." };
  if (rows.length > 5000) return { error: "Upload at most 5,000 students at a time." };
  const progs = (await pool.query("SELECT id, name, exam_first, exam_last FROM programmes WHERE department_id = $1", [departmentId])).rows;
  const progByName = new Map(progs.map((p) => [p.name.trim().toLowerCase(), p]));
  const seat = await makeSeatGuard(institutionId);
  const pick = (row, ...names) => {
    for (const [k, v] of Object.entries(row)) if (names.includes(norm(k)) && v !== undefined && String(v).trim() !== "") return String(v).trim();
    return "";
  };
  const out = { created: 0, updated: 0, noEmail: [], skipped: [], touched: [] };
  const skip = (line, matric, why) => out.skipped.length < 200 && out.skipped.push({ line, matric, why });
  let line = 1;
  for (const row of rows) {
    line++;
    const matric = pick(row, "matric_number", "matric", "matric_no", "matriculation_number").toUpperCase();
    if (!matric) { skip(line, "", "No matric number."); continue; }
    let surname = pick(row, "surname", "last_name");
    let other = pick(row, "other_names", "othernames", "first_name", "first_names", "given_names");
    const whole = pick(row, "name", "full_name", "names");
    if (!surname && whole) { const parts = whole.split(/\s+/); surname = parts.shift() || ""; other = other || parts.join(" "); }
    if (!surname) { skip(line, matric, "No name."); continue; }
    const email = pick(row, "email", "email_address", "e_mail").toLowerCase();
    if (email && !EMAIL.test(email)) { skip(line, matric, `Email "${email}" doesn't look right.`); continue; }
    const progText = pick(row, "programme", "program", "programme_name");
    let prog = null;
    if (progText) {
      prog = progByName.get(progText.toLowerCase()) || progs.find((p) => p.name.toLowerCase().includes(progText.toLowerCase())) || null;
      if (!prog) { skip(line, matric, `Programme "${progText}" is not one of this department's.`); continue; }
    } else if (progs.length === 1) prog = progs[0];
    const levelText = pick(row, "level", "level_of_study", "current_level").replace(/[^0-9]/g, "");
    const level = levelText ? Number(levelText) : null;
    if (level !== null && !validLevel(level)) { skip(line, matric, `Level "${levelText}" should be 100 to 900.`); continue; }
    const stageText = pick(row, "professional_exam", "exam", "professional_stage").replace(/[^0-9]/g, "");
    const stage = stageText ? Number(stageText) : null;
    if (stage !== null && (!validStage(stage) || (prog && !stageAllowed(stage, prog)))) { skip(line, matric, `Professional exam "${stageText}" is not in the programme's range.`); continue; }
    const fullName = properName(`${surname} ${other}`.trim());

    const existing = (await pool.query("SELECT id, department_id, status, password_hash, email FROM students WHERE institution_id = $1 AND matric_number = $2", [institutionId, matric])).rows[0];
    if (existing) {
      if (existing.department_id && existing.department_id !== departmentId) { skip(line, matric, "Already a student of another department."); continue; }
      if (BLOCKED.has(existing.status)) { skip(line, matric, `Student is ${existing.status}.`); continue; }
      if (existing.status === "applicant") { skip(line, matric, "This is an admission applicant's number."); continue; }
      // A portal account keeps the email it has; an empty email is always filled in.
      const keepEmail = !email || (!!existing.password_hash && !!existing.email);
      await pool.query(
        `UPDATE students SET department_id = $2, surname = $3, other_names = $4, full_name = $5,
                email = CASE WHEN $6 THEN email ELSE $7 END,
                programme_id = COALESCE($8, programme_id),
                current_level = COALESCE($9, current_level),
                professional_stage = COALESCE($10, professional_stage),
                level_source = CASE WHEN $9::int IS NOT NULL OR $10::int IS NOT NULL THEN 'staff' ELSE level_source END
          WHERE id = $1`,
        [existing.id, departmentId, properName(surname), properName(other), fullName, keepEmail, email || null, prog?.id || null, level, stage]);
      out.updated++;
      out.touched.push(existing.id);
      if (!(existing.email || email)) out.noEmail.length < 500 && out.noEmail.push(matric);
    } else {
      const ok = await seat(matric);
      if (!ok.ok) { skip(line, matric, ok.message); continue; }
      const ins = await pool.query(
        `INSERT INTO students (institution_id, matric_number, full_name, surname, other_names, email, department_id, programme_id, current_level, professional_stage, level_source, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $9::int IS NOT NULL OR $10::int IS NOT NULL THEN 'staff' END, 'active') RETURNING id`,
        [institutionId, matric, fullName, properName(surname), properName(other), email || null, departmentId, prog?.id || null, level, stage]);
      out.created++;
      out.touched.push(ins.rows[0].id);
      if (!email) out.noEmail.length < 500 && out.noEmail.push(matric);
    }
  }
  const roster = out.touched.length ? await syncAutoRoster({ institutionId, studentIds: out.touched }).catch(() => null) : null;
  return { created: out.created, updated: out.updated, skipped: out.skipped, noEmail: out.noEmail, rosterPlacesAdded: roster?.added || 0 };
}
