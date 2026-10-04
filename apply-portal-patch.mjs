// One-time patch: adds Undergraduate / Postgraduate "level" to programmes.
// Run from the project root:  node apply-portal-patch.mjs
import fs from "fs";
import path from "path";

const root = process.cwd();
let failed = false;

function patch(rel, pairs) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    console.log(`MISSING  ${rel}`);
    failed = true;
    return;
  }
  const raw = fs.readFileSync(file, "utf8");
  const crlf = raw.includes("\r\n");
  let s = raw.replace(/\r\n/g, "\n");
  if (pairs.every(([, , newStr]) => s.includes(newStr))) {
    console.log(`SKIPPED  ${rel} (already patched)`);
    return;
  }
  for (const [label, oldStr, newStr] of pairs) {
    const n = s.split(oldStr).length - 1;
    if (n !== 1) {
      console.log(`FAILED   ${rel}: "${label}" matched ${n} places (expected 1). Nothing was changed in this file.`);
      failed = true;
      return;
    }
    s = s.replace(oldStr, () => newStr);
  }
  fs.copyFileSync(file, file + ".bak");
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
  console.log(`PATCHED  ${rel} (backup: ${path.basename(file)}.bak)`);
}

// ---- server: applicant-facing programme list ----
patch("server/src/routes/applications.js", [
  ["select level", "SELECT p.id, p.name, p.degree_awarded, p.duration_years, p.jamb_cutoff,", "SELECT p.id, p.name, p.degree_awarded, p.duration_years, p.level, p.jamb_cutoff,"],
  ["return level", "    durationYears: p.duration_years,\n    departmentName: p.department_name,", "    durationYears: p.duration_years,\n    level: p.level,\n    departmentName: p.department_name,"],
]);

// ---- server: admissions HOD setup ----
patch("server/src/routes/admissionSetup.js", [
  ["select level", "SELECT p.id, p.name, p.degree_awarded, p.duration_years, p.accepting_applications, p.jamb_cutoff, p.entrance_exam_cutoff,", "SELECT p.id, p.name, p.degree_awarded, p.duration_years, p.level, p.accepting_applications, p.jamb_cutoff, p.entrance_exam_cutoff,"],
  ["return level", "      durationYears: p.duration_years,\n      acceptingApplications: p.accepting_applications,", "      durationYears: p.duration_years,\n      level: p.level,\n      acceptingApplications: p.accepting_applications,"],
  ["read level", "    const accepting = !!b.acceptingApplications;", "    const accepting = !!b.acceptingApplications;\n    const level = b.level === \"postgraduate\" || b.level === \"undergraduate\" ? b.level : null;"],
  ["save level", "\"UPDATE programmes SET degree_awarded = $2, accepting_applications = $3, jamb_cutoff = $4, entrance_exam_cutoff = $5 WHERE id = $1\",\n        [req.params.id, String(b.degreeAwarded || \"\").trim() || null, accepting, jambCutoff, entranceCutoff]", "\"UPDATE programmes SET degree_awarded = $2, accepting_applications = $3, jamb_cutoff = $4, entrance_exam_cutoff = $5, level = COALESCE($6, level) WHERE id = $1\",\n        [req.params.id, String(b.degreeAwarded || \"\").trim() || null, accepting, jambCutoff, entranceCutoff, level]"],
]);

// ---- client: admissions HOD programme form ----
patch("client/src/components/AdmissionSetup.jsx", [
  ["draft level", "      degreeAwarded: p.degreeAwarded || \"\",\n      acceptingApplications: p.acceptingApplications,", "      level: p.level || \"undergraduate\",\n      degreeAwarded: p.degreeAwarded || \"\",\n      acceptingApplications: p.acceptingApplications,"],
  ["level picker", "                            <label className=\"fee-field\">\n                              <span>Degree awarded</span>", "                            <label className=\"fee-field\">\n                              <span>Level</span>\n                              <select value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value })}>\n                                <option value=\"undergraduate\">Undergraduate</option>\n                                <option value=\"postgraduate\">Postgraduate</option>\n                              </select>\n                            </label>\n                            <label className=\"fee-field\">\n                              <span>Degree awarded</span>"],
  ["level in table", "{p.departmentName} · {p.durationYears} yrs</div>", "{p.departmentName} · {p.durationYears} yrs · {p.level === \"postgraduate\" ? \"Postgraduate\" : \"Undergraduate\"}</div>"],
]);

// ---- database ----
const schemaRel = "server/src/db/schema.sql";
const schemaFile = path.join(root, schemaRel);
if (!fs.existsSync(schemaFile)) {
  console.log(`MISSING  ${schemaRel}`);
  failed = true;
} else {
  const raw = fs.readFileSync(schemaFile, "utf8");
  if (raw.includes("programmes ADD COLUMN IF NOT EXISTS level")) {
    console.log(`SKIPPED  ${schemaRel} (already has the level column)`);
  } else {
    fs.copyFileSync(schemaFile, schemaFile + ".bak2");
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    const add = [
      "",
      "-- Programme level (2026-10-02): undergraduate or postgraduate, shown separately on the applicant portal.",
      "ALTER TABLE programmes ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'undergraduate' CHECK (level IN ('undergraduate', 'postgraduate'));",
      "",
    ].join(eol);
    fs.writeFileSync(schemaFile, raw + (raw.endsWith("\n") ? "" : eol) + add, "utf8");
    console.log(`PATCHED  ${schemaRel} (backup: schema.sql.bak2)`);
  }
}

console.log(failed ? "\nSome files could not be patched - send me this output." : "\nAll done. Now run: cd server ; npm run migrate");
