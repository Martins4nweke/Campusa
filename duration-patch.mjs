// One-time patch: lets the Admissions HOD set each programme's duration
// (a postgraduate programme was showing the undergraduate 4 years), and
// hides the JAMB cut-off for postgraduate programmes in the setup table.
// Run from the project root:  node duration-patch.mjs
import fs from "fs";
import path from "path";

const root = process.cwd();
let failed = false;

function patch(rel, pairs) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    console.log("MISSING  " + rel);
    failed = true;
    return;
  }
  const raw = fs.readFileSync(file, "utf8");
  const crlf = raw.includes("\r\n");
  let s = raw.replace(/\r\n/g, "\n");
  if (pairs.every(([, , newStr]) => s.includes(newStr))) {
    console.log("SKIPPED  " + rel + " (already patched)");
    return;
  }
  for (const [label, oldStr, newStr] of pairs) {
    const n = s.split(oldStr).length - 1;
    if (n !== 1) {
      console.log("FAILED   " + rel + ': "' + label + '" matched ' + n + " places (expected 1). Nothing was changed in this file.");
      failed = true;
      return;
    }
    s = s.replace(oldStr, () => newStr);
  }
  fs.copyFileSync(file, file + ".durbak");
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
  console.log("PATCHED  " + rel + " (backup: " + path.basename(file) + ".durbak)");
}

patch("server/src/routes/admissionSetup.js", [
  ["read duration", "    const minCgpaScale = Number(b.minCgpaScale) === 4 ? 4 : 5;", `    const minCgpaScale = Number(b.minCgpaScale) === 4 ? 4 : 5;
    let durationYears = null;
    if (b.durationYears !== "" && b.durationYears !== null && b.durationYears !== undefined) {
      durationYears = Number(b.durationYears);
      if (!Number.isInteger(durationYears) || durationYears < 1 || durationYears > 10) throw badRequest("Duration must be a whole number of years from 1 to 10.");
    }`],
  ["save duration", 'min_cgpa_scale = $9 WHERE id = $1"', 'min_cgpa_scale = $9, duration_years = COALESCE($10, duration_years) WHERE id = $1"'],
  ["duration param", "level, minDegreeClass, minCgpa, minCgpaScale]", "level, minDegreeClass, minCgpa, minCgpaScale, durationYears]"],
]);

patch("client/src/components/AdmissionSetup.jsx", [
  ["draft", '      minCgpaScale: p.minCgpaScale || 5,\n      degreeAwarded: p.degreeAwarded || "",', '      minCgpaScale: p.minCgpaScale || 5,\n      durationYears: p.durationYears ?? "",\n      degreeAwarded: p.degreeAwarded || "",'],
  ["duration field", `                            <label className="fee-field">
                              <span>Degree awarded</span>`, `                            <label className="fee-field">
                              <span>Duration (years){draft.level === "postgraduate" ? " — postgraduate is usually 1 to 2" : ""}</span>
                              <input type="number" min="1" max="10" step="1" value={draft.durationYears} onChange={(e) => setDraft({ ...draft, durationYears: e.target.value })} />
                            </label>
                            <label className="fee-field">
                              <span>Degree awarded</span>`],
  ["jamb in table", `                        JAMB: {p.jambCutoff ?? (settings.jambCutoff || "—")}
                        <br />Pass mark:`, `                        {p.level !== "postgraduate" && (<>JAMB: {p.jambCutoff ?? (settings.jambCutoff || "—")}<br /></>)}Pass mark:`],
]);

console.log(failed ? "\nSome files could not be patched - send me this output." : "\nAll done. Restart the server (no migration needed).");
