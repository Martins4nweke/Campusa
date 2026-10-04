// One-time patch: postgraduate admission rules (2026-10-03).
// Run from the project root:  node postgrad-patch.mjs
// Needs apply-portal-patch.mjs to have been applied first (programme "level").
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
  fs.copyFileSync(file, file + ".pgbak");
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
  console.log("PATCHED  " + rel + " (backup: " + path.basename(file) + ".pgbak)");
}

const LIB_SOURCE = String.raw`// Postgraduate admission rules (2026-10-03). Postgraduate programmes don't
// use JAMB or WAEC: an applicant qualifies on their first degree (class and
// CGPA), and applies with a transcript, two academic referees and an
// optional research proposal.

import { NIGERIAN_STATES } from "./admissionLists.js";

export const DEGREE_CLASSES = [
  { key: "first_class", label: "First Class", rank: 5 },
  { key: "second_upper", label: "Second Class Upper (2:1)", rank: 4 },
  { key: "second_lower", label: "Second Class Lower (2:2)", rank: 3 },
  { key: "third_class", label: "Third Class", rank: 2 },
  { key: "pass", label: "Pass", rank: 1 },
];
export const DEGREE_CLASS_KEYS = DEGREE_CLASSES.map((c) => c.key);

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function looksLikeEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ""));
}

export function degreeClassLabel(key) {
  return DEGREE_CLASSES.find((c) => c.key === key)?.label || null;
}

// A CGPA on one scale compared with a minimum on another (e.g. 3.6/4.0
// against a minimum of 3.5/5.0) by comparing the share of the scale.
export function cgpaMeets(cgpa, scale, minCgpa, minScale) {
  return Number(cgpa) / Number(scale) + 1e-9 >= Number(minCgpa) / Number(minScale);
}

// "at least a Second Class Upper (2:1) and a CGPA of at least 3.50 on a 5.0 scale"
export function minimumsText(programme) {
  if (!programme) return "";
  const parts = [];
  const label = degreeClassLabel(programme.min_degree_class);
  if (label) parts.push("at least a " + label);
  if (programme.min_cgpa != null) {
    parts.push("a CGPA of at least " + Number(programme.min_cgpa).toFixed(2) + " on a " + (programme.min_cgpa_scale || 5) + ".0 scale");
  }
  return parts.join(" and ");
}

// Referees: up to 2 entries, each with name, institution, position, email, phone.
export function cleanReferees(list) {
  if (!Array.isArray(list)) throw badRequest("Referees must be a list.");
  if (list.length > 2) throw badRequest("Give exactly 2 academic referees.");
  return list.map((r) => {
    const clean = {};
    for (const key of ["name", "institution", "position", "email", "phone"]) {
      clean[key] = String((r && r[key]) || "").trim().slice(0, 200);
    }
    if (clean.email && !looksLikeEmail(clean.email)) throw badRequest("Enter a valid email address for each referee.");
    return clean;
  });
}

// Eligibility rules for a postgraduate application. Returns plain-English
// reasons (empty = meets the programme's minimums) plus display text.
export function evaluatePostgradRules(app, programme) {
  const reasons = [];
  const degree = (programme && (programme.degree_awarded || programme.name)) || "this programme";
  const cls = DEGREE_CLASSES.find((c) => c.key === app.first_degree_class) || null;
  const scale = Number(app.first_degree_cgpa_scale) === 4 ? 4 : 5;
  const cgpa = app.first_degree_cgpa != null ? Number(app.first_degree_cgpa) : null;

  if (programme && programme.min_degree_class) {
    const min = DEGREE_CLASSES.find((c) => c.key === programme.min_degree_class);
    if (!cls) reasons.push("First degree class missing.");
    else if (min && cls.rank < min.rank) reasons.push("First degree: " + cls.label + " \u2014 " + min.label + " or better required for " + degree + ".");
  }
  if (programme && programme.min_cgpa != null) {
    const minScale = Number(programme.min_cgpa_scale) === 4 ? 4 : 5;
    if (cgpa == null) reasons.push("CGPA missing.");
    else if (!cgpaMeets(cgpa, scale, programme.min_cgpa, minScale)) {
      reasons.push("CGPA " + cgpa.toFixed(2) + " out of " + scale + ".0 \u2014 at least " + Number(programme.min_cgpa).toFixed(2) + " out of " + minScale + ".0 required for " + degree + ".");
    }
  }
  return {
    reasons,
    degreeClassLabel: cls ? cls.label : null,
    cgpaText: cgpa == null ? null : cgpa.toFixed(2) + " / " + scale + ".0",
  };
}

// Everything that must be in place before a postgraduate application can
// be submitted (the research proposal is optional).
export function missingForPostgrad(app, applicant, inst) {
  const missing = [];
  if (!applicant.email_verified_at) missing.push("Confirm your email address (check your inbox for the link).");
  if (!app.programme_id) missing.push("Choose a programme.");
  const need = [
    ["first_name", "First name"], ["surname", "Surname"], ["certificate_name", "Name as it should appear on your degree certificate"],
    ["country", "Country"], ["state_of_origin", "State of origin"], ["state_of_residence", "State of residence"],
    ["gender", "Gender"], ["date_of_birth", "Date of birth"], ["contact_address", "Contact address"],
    ["guardian_name", "Name of parent/guardian"], ["email", "Email address"], ["phone", "Phone number"],
    ["first_degree_title", "Degree obtained (your first degree)"], ["first_degree_institution", "Institution that awarded your first degree"],
    ["first_degree_year", "Year you graduated"],
  ];
  for (const [col, label] of need) if (!app[col]) missing.push(label + ".");
  if (app.country === "Nigeria") {
    if (app.state_of_origin && !NIGERIAN_STATES.includes(app.state_of_origin)) missing.push("Choose your state of origin from the list.");
    if (app.state_of_residence && !NIGERIAN_STATES.includes(app.state_of_residence)) missing.push("Choose your state of residence from the list.");
  }
  if (!app.first_degree_class) missing.push("Your class of degree.");
  const scale = Number(app.first_degree_cgpa_scale) === 4 ? 4 : 5;
  if (app.first_degree_cgpa == null) missing.push("Your CGPA.");
  else if (Number(app.first_degree_cgpa) > scale) missing.push("Your CGPA can't be more than " + scale + ".0.");

  const refs = Array.isArray(app.referees) ? app.referees : [];
  for (let i = 0; i < 2; i += 1) {
    const r = refs[i] || {};
    if (!r.name || !r.institution || !r.email) missing.push("Referee " + (i + 1) + ": name, institution and email address.");
    else if (!looksLikeEmail(r.email)) missing.push("Referee " + (i + 1) + ": a valid email address.");
  }
  if (refs[0] && refs[1] && refs[0].email && refs[0].email.toLowerCase() === String(refs[1].email || "").toLowerCase()) {
    missing.push("The two referees need different email addresses.");
  }

  if (!app.passport_key) missing.push("Upload your passport photograph.");
  if (!app.birth_cert_key) missing.push("Upload your birth certificate.");
  if (!app.transcript_key) missing.push("Upload your academic transcript.");
  if (inst.application_fee_amount != null && Number(inst.application_fee_amount) > 0) {
    if (!app.receipt_key) missing.push("Upload your application fee receipt.");
    if (!app.payment_reference) missing.push("Enter the payment reference on your receipt.");
  }
  return missing;
}
`;

// ---------------------------------------------------------------- new lib file
const libRel = "server/src/lib/postgradAdmission.js";
const libFile = path.join(root, libRel);
if (fs.existsSync(libFile)) {
  console.log("SKIPPED  " + libRel + " (already exists)");
} else if (!fs.existsSync(path.dirname(libFile))) {
  console.log("MISSING  " + path.dirname(libRel));
  failed = true;
} else {
  fs.writeFileSync(libFile, LIB_SOURCE, "utf8");
  console.log("CREATED  " + libRel);
}

// ---------------------------------------------------------------- applicant API
patch("server/src/routes/applications.js", [
  ["import", 'import { logoPath } from "./logo.js";', 'import { logoPath } from "./logo.js";\nimport { DEGREE_CLASSES, DEGREE_CLASS_KEYS, cleanReferees, missingForPostgrad } from "../lib/postgradAdmission.js";'],
  ["select", "p.duration_years, p.level, p.jamb_cutoff,", "p.duration_years, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff,"],
  ["return", "    level: p.level,\n    departmentName: p.department_name,", "    level: p.level,\n    minDegreeClass: p.min_degree_class,\n    minCgpa: p.min_cgpa != null ? Number(p.min_cgpa) : null,\n    minCgpaScale: p.min_cgpa_scale || 5,\n    departmentName: p.department_name,"],
  ["lists", "      lists: admissionLists(),", "      lists: { ...admissionLists(), degreeClasses: DEGREE_CLASSES },"],
  ["doc slots", '  receipt: { column: "receipt_key", label: "Application fee receipt" },\n};', '  receipt: { column: "receipt_key", label: "Application fee receipt" },\n  // Postgraduate only:\n  transcript: { column: "transcript_key", label: "Academic transcript", postgradOnly: true },\n  research_proposal: { column: "research_proposal_key", label: "Research proposal", postgradOnly: true, allowWord: true },\n};'],
  ["text fields", '  paymentReference: "payment_reference",\n};', '  paymentReference: "payment_reference",\n  firstDegreeTitle: "first_degree_title",\n  firstDegreeInstitution: "first_degree_institution",\n};'],
  ["output", "    waecResults: app.waec_results || [],\n", "    waecResults: app.waec_results || [],\n    firstDegreeTitle: app.first_degree_title,\n    firstDegreeInstitution: app.first_degree_institution,\n    firstDegreeYear: app.first_degree_year,\n    firstDegreeClass: app.first_degree_class,\n    firstDegreeCgpa: app.first_degree_cgpa != null ? Number(app.first_degree_cgpa) : null,\n    firstDegreeCgpaScale: app.first_degree_cgpa_scale || 5,\n    referees: app.referees || [],\n"],
  ["save fields", "    if (b.programmeId !== undefined) {\n      if (b.programmeId) {", `    if (b.firstDegreeYear !== undefined) {
      if (b.firstDegreeYear === null || b.firstDegreeYear === "") sets.first_degree_year = null;
      else {
        const y = Number(b.firstDegreeYear);
        if (!Number.isInteger(y) || y < 1950 || y > new Date().getFullYear()) throw badRequest("Enter a valid year of graduation.");
        sets.first_degree_year = y;
      }
    }
    if (b.firstDegreeClass !== undefined) {
      if (b.firstDegreeClass && !DEGREE_CLASS_KEYS.includes(b.firstDegreeClass)) throw badRequest("Choose your class of degree from the list.");
      sets.first_degree_class = b.firstDegreeClass || null;
    }
    if (b.firstDegreeCgpaScale !== undefined) sets.first_degree_cgpa_scale = Number(b.firstDegreeCgpaScale) === 4 ? 4 : 5;
    if (b.firstDegreeCgpa !== undefined) {
      if (b.firstDegreeCgpa === null || b.firstDegreeCgpa === "") sets.first_degree_cgpa = null;
      else {
        const c = Number(b.firstDegreeCgpa);
        const scale = sets.first_degree_cgpa_scale || (ctx.app && ctx.app.first_degree_cgpa_scale) || 5;
        if (!Number.isFinite(c) || c < 0 || c > scale) throw badRequest("Your CGPA must be between 0 and " + scale + ".");
        sets.first_degree_cgpa = c;
      }
    }
    if (b.referees !== undefined) sets.referees = JSON.stringify(cleanReferees(b.referees));
    if (b.programmeId !== undefined) {
      if (b.programmeId) {`],
  ["jsonb", 'c === "jamb_subjects" || c === "waec_results"', 'c === "jamb_subjects" || c === "waec_results" || c === "referees"'],
  ["file types", 'const okTypes = slot.imageOnly ? ["image/jpeg", "image/png"] : ["image/jpeg", "image/png", "application/pdf"];', 'const WORD_TYPES = ["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];\n    const okTypes = slot.imageOnly ? ["image/jpeg", "image/png"] : ["image/jpeg", "image/png", "application/pdf", ...(slot.allowWord ? WORD_TYPES : [])];'],
  ["file ext", '    const ext = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" }[req.file.mimetype];\n    const key = `${ctx.inst.id}/applications/${ctx.app.id}/${req.params.slot}-${Date.now()}.${ext}`;', '    const ext = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" }[req.file.mimetype];\n    const key = `${ctx.inst.id}/applications/${ctx.app.id}/${req.params.slot}-${Date.now()}.${ext}`;'],
  ["undergrad docs", '    if (slot === "receipt") continue;', '    if (slot === "receipt" || d.postgradOnly) continue;'],
  ["rename", "export function missingForSubmit(app, applicant, inst) {", "function missingForSubmitUndergraduate(app, applicant, inst) {"],
  ["wrapper", "  return missing;\n}\n", "  return missing;\n}\n\n// Postgraduate programmes have their own checklist (no JAMB / WAEC).\nexport function missingForSubmit(app, applicant, inst, programme) {\n  if (programme && programme.level === \"postgraduate\") return missingForPostgrad(app, applicant, inst);\n  return missingForSubmitUndergraduate(app, applicant, inst);\n}\n"],
  ["submit", "    const missing = missingForSubmit(ctx.app, ctx.applicant, ctx.inst);", '    const subProgramme = ctx.app.programme_id ? (await pool.query("SELECT id, level FROM programmes WHERE id = $1", [ctx.app.programme_id])).rows[0] : null;\n    const missing = missingForSubmit(ctx.app, ctx.applicant, ctx.inst, subProgramme);'],
]);

// ---------------------------------------------------------------- admissions setup (HOD)
patch("server/src/routes/admissionSetup.js", [
  ["import", 'import { recordActivity } from "../lib/auditLog.js";', 'import { recordActivity } from "../lib/auditLog.js";\nimport { DEGREE_CLASSES, DEGREE_CLASS_KEYS } from "../lib/postgradAdmission.js";'],
  ["select", "p.level, p.accepting_applications, p.jamb_cutoff, p.entrance_exam_cutoff,", "p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.accepting_applications, p.jamb_cutoff, p.entrance_exam_cutoff,"],
  ["return", "      level: p.level,\n      acceptingApplications: p.accepting_applications,", "      level: p.level,\n      minDegreeClass: p.min_degree_class,\n      minCgpa: p.min_cgpa != null ? Number(p.min_cgpa) : null,\n      minCgpaScale: p.min_cgpa_scale || 5,\n      acceptingApplications: p.accepting_applications,"],
  ["lists", "    lists: admissionLists(),", "    lists: { ...admissionLists(), degreeClasses: DEGREE_CLASSES },"],
  ["programme row", 'const prog = await pool.query("SELECT id FROM programmes WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId]);', 'const prog = await pool.query("SELECT id, level FROM programmes WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId]);'],
  ["level", '    const level = b.level === "postgraduate" || b.level === "undergraduate" ? b.level : null;', `    const level = b.level === "postgraduate" || b.level === "undergraduate" ? b.level : null;
    const isPg = (level || prog.rows[0].level) === "postgraduate";
    const minDegreeClass = DEGREE_CLASS_KEYS.includes(b.minDegreeClass) ? b.minDegreeClass : null;
    const minCgpaScale = Number(b.minCgpaScale) === 4 ? 4 : 5;
    let minCgpa = null;
    if (b.minCgpa !== "" && b.minCgpa !== null && b.minCgpa !== undefined) {
      minCgpa = Number(b.minCgpa);
      if (!Number.isFinite(minCgpa) || minCgpa < 0 || minCgpa > minCgpaScale) throw badRequest("Minimum CGPA must be between 0 and " + minCgpaScale + ".");
    }`],
  ["accepting", '    if (accepting) {\n      if (waec.length !== 5) throw badRequest("Choose all 5 required WAEC subjects before opening this programme for applications.");', '    if (accepting && isPg) {\n      if (!minDegreeClass) throw badRequest("Choose the minimum first-degree class before opening this postgraduate programme.");\n      if (minCgpa == null) throw badRequest("Enter the minimum CGPA before opening this postgraduate programme.");\n    }\n    if (accepting) {\n      if (!isPg && waec.length !== 5) throw badRequest("Choose all 5 required WAEC subjects before opening this programme for applications.");'],
  ["jamb 4", 'if (jamb.length !== 4) throw badRequest("Choose all 4 required JAMB subjects', 'if (!isPg && jamb.length !== 4) throw badRequest("Choose all 4 required JAMB subjects'],
  ["jamb english", "if (!jamb.includes(JAMB_ENGLISH)) throw badRequest(", "if (!isPg && !jamb.includes(JAMB_ENGLISH)) throw badRequest("],
  ["update", '"UPDATE programmes SET degree_awarded = $2, accepting_applications = $3, jamb_cutoff = $4, entrance_exam_cutoff = $5, level = COALESCE($6, level) WHERE id = $1",\n        [req.params.id, String(b.degreeAwarded || "").trim() || null, accepting, jambCutoff, entranceCutoff, level]', '"UPDATE programmes SET degree_awarded = $2, accepting_applications = $3, jamb_cutoff = $4, entrance_exam_cutoff = $5, level = COALESCE($6, level), min_degree_class = $7, min_cgpa = $8, min_cgpa_scale = $9 WHERE id = $1",\n        [req.params.id, String(b.degreeAwarded || "").trim() || null, accepting, jambCutoff, entranceCutoff, level, minDegreeClass, minCgpa, minCgpaScale]'],
  ["roster select", "SELECT p.id, p.name, p.degree_awarded, p.jamb_cutoff, p.entrance_exam_cutoff,", "SELECT p.id, p.name, p.degree_awarded, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff, p.entrance_exam_cutoff,"],
]);

// ---------------------------------------------------------------- staff review (server)
patch("server/src/routes/admissionReview.js", [
  ["import", 'import { evaluateApplication, admissionStatus } from "../lib/admissionEligibility.js";', 'import { evaluateApplication, admissionStatus } from "../lib/admissionEligibility.js";\nimport { minimumsText } from "../lib/postgradAdmission.js";'],
  ["programmes select", "SELECT p.id, p.name, p.degree_awarded, p.jamb_cutoff, p.entrance_exam_cutoff, p.entrance_exam_id, p.department_id, d.name AS department_name,", "SELECT p.id, p.name, p.degree_awarded, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff, p.entrance_exam_cutoff, p.entrance_exam_id, p.department_id, d.name AS department_name,"],
  ["row", "    jambTotal: ev.jambTotal,\n    jambCutoff: ev.jambCutoff,", '    level: programme?.level || "undergraduate",\n    degreeClassLabel: ev.degreeClassLabel,\n    cgpaText: ev.cgpaText,\n    jambTotal: ev.jambTotal,\n    jambCutoff: ev.jambCutoff,'],
  ["doc cols", 'birthCertificate: "birth_cert_key", receipt: "receipt_key" };', 'birthCertificate: "birth_cert_key", receipt: "receipt_key", transcript: "transcript_key", researchProposal: "research_proposal_key" };'],
  ["detail", "        waecResults: a.waec_results,\n", "        waecResults: a.waec_results,\n        firstDegreeTitle: a.first_degree_title,\n        firstDegreeInstitution: a.first_degree_institution,\n        firstDegreeYear: a.first_degree_year,\n        referees: a.referees || [],\n        minRequirementText: minimumsText(programme),\n"],
]);

// ---------------------------------------------------------------- Admissions setup screen
patch("client/src/components/AdmissionSetup.jsx", [
  ["draft", '      level: p.level || "undergraduate",\n      degreeAwarded: p.degreeAwarded || "",', '      level: p.level || "undergraduate",\n      minDegreeClass: p.minDegreeClass || "",\n      minCgpa: p.minCgpa ?? "",\n      minCgpaScale: p.minCgpaScale || 5,\n      degreeAwarded: p.degreeAwarded || "",'],
  ["jamb cutoff field", `                            <label className="fee-field">
                              <span>JAMB cut-off for this programme (blank = university-wide)</span>
                              <input type="number" min="0" max="400" value={draft.jambCutoff} onChange={(e) => setDraft({ ...draft, jambCutoff: e.target.value })} />
                            </label>`, `                            {draft.level !== "postgraduate" && (
                              <label className="fee-field">
                                <span>JAMB cut-off for this programme (blank = university-wide)</span>
                                <input type="number" min="0" max="400" value={draft.jambCutoff} onChange={(e) => setDraft({ ...draft, jambCutoff: e.target.value })} />
                              </label>
                            )}
                            {draft.level === "postgraduate" && (
                              <>
                                <label className="fee-field">
                                  <span>Minimum first-degree class</span>
                                  <select value={draft.minDegreeClass} onChange={(e) => setDraft({ ...draft, minDegreeClass: e.target.value })}>
                                    <option value="">Choose…</option>
                                    {(data.lists.degreeClasses || []).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                                  </select>
                                </label>
                                <label className="fee-field">
                                  <span>Minimum CGPA</span>
                                  <input type="number" min="0" max={draft.minCgpaScale} step="0.01" value={draft.minCgpa} onChange={(e) => setDraft({ ...draft, minCgpa: e.target.value })} />
                                </label>
                                <label className="fee-field">
                                  <span>CGPA scale</span>
                                  <select value={draft.minCgpaScale} onChange={(e) => setDraft({ ...draft, minCgpaScale: Number(e.target.value) })}>
                                    <option value={5}>Out of 5.0</option>
                                    <option value={4}>Out of 4.0</option>
                                  </select>
                                </label>
                              </>
                            )}`],
  ["subjects start", `                          <div className="fee-grid" style={{ marginTop: 10 }}>
                            {draft.waecSubjects.map((subj, i) => (`, `                          {draft.level !== "postgraduate" && (<>
                          <div className="fee-grid" style={{ marginTop: 10 }}>
                            {draft.waecSubjects.map((subj, i) => (`],
  ["subjects end", `                          </div>
                          <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
                            <input type="checkbox" checked={draft.acceptingApplications}`, `                          </div>
                          </>)}
                          <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
                            <input type="checkbox" checked={draft.acceptingApplications}`],
  ["table cell", `                        WAEC: {p.waecSubjects.length ? p.waecSubjects.join(", ") : "not set"}
                        <br />JAMB: {p.jambSubjects.length ? p.jambSubjects.join(", ") : "not set"}`, `                        {p.level === "postgraduate" ? (
                          <>
                            Min. degree: {(data.lists.degreeClasses || []).find((c) => c.key === p.minDegreeClass)?.label || "not set"}
                            <br />Min. CGPA: {p.minCgpa != null ? \`\${Number(p.minCgpa).toFixed(2)} / \${p.minCgpaScale}.0\` : "not set"}
                          </>
                        ) : (
                          <>
                            WAEC: {p.waecSubjects.length ? p.waecSubjects.join(", ") : "not set"}
                            <br />JAMB: {p.jambSubjects.length ? p.jambSubjects.join(", ") : "not set"}
                          </>
                        )}`],
]);

// ---------------------------------------------------------------- staff applications screen
patch("client/src/components/ApplicationsPanel.jsx", [
  ["column", "<th>JAMB</th>", "<th>JAMB / degree</th>"],
  ["cell", `                <td>
                  {a.jambTotal}
                  {a.jambCutoff != null && <div className="dash-sub" style={{ marginBottom: 0 }}>cut-off {a.jambCutoff}</div>}
                </td>`, `                <td>
                  {a.level === "postgraduate" ? (
                    <>
                      {a.degreeClassLabel || "—"}
                      <div className="dash-sub" style={{ marginBottom: 0 }}>CGPA {a.cgpaText || "—"}</div>
                    </>
                  ) : (
                    <>
                      {a.jambTotal}
                      {a.jambCutoff != null && <div className="dash-sub" style={{ marginBottom: 0 }}>cut-off {a.jambCutoff}</div>}
                    </>
                  )}
                </td>`],
  ["docs", `  const docs = [
    ["passport", "Passport photo"],
    ["waec", "WAEC result"],
    ["jamb", "JAMB slip"],
    ["birthCertificate", "Birth certificate"],
    ["receipt", "Fee receipt"],
  ];`, `  const isPg = app.level === "postgraduate";
  const docs = isPg
    ? [
        ["passport", "Passport photo"],
        ["birthCertificate", "Birth certificate"],
        ["transcript", "Transcript"],
        ["researchProposal", "Research proposal (optional)"],
        ["receipt", "Fee receipt"],
      ]
    : [
        ["passport", "Passport photo"],
        ["waec", "WAEC result"],
        ["jamb", "JAMB slip"],
        ["birthCertificate", "Birth certificate"],
        ["receipt", "Fee receipt"],
      ];`],
  ["results start", `      <div className="app-results">
        <div>
          <strong>JAMB</strong> <span className="dash-sub">{app.jambRegNumber}</span>`, `      {isPg ? (
        <>
          <div className="app-results">
            <div>
              <strong>First degree</strong>
              <table className="data-table">
                <tbody>
                  <tr><td>Degree</td><td>{app.firstDegreeTitle || "—"}</td></tr>
                  <tr><td>Institution</td><td>{app.firstDegreeInstitution || "—"}</td></tr>
                  <tr><td>Year</td><td>{app.firstDegreeYear || "—"}</td></tr>
                  <tr><td>Class</td><td>{app.degreeClassLabel || "—"}</td></tr>
                  <tr><td>CGPA</td><td>{app.cgpaText || "—"}</td></tr>
                </tbody>
              </table>
            </div>
            <div>
              <strong>Academic referees</strong>
              <table className="data-table">
                <tbody>
                  {(app.referees || []).map((r, i) => (
                    <tr key={i}>
                      <td>
                        {r.name}
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{r.institution}{r.position ? \` · \${r.position}\` : ""}</div>
                      </td>
                      <td>{r.email}{r.phone ? \` · \${r.phone}\` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="dash-sub">Minimum for {app.programmeName}: {app.minRequirementText || "not set"}.</p>
        </>
      ) : (
        <>
      <div className="app-results">
        <div>
          <strong>JAMB</strong> <span className="dash-sub">{app.jambRegNumber}</span>`],
  ["results end", '      <p className="dash-sub">* required for {app.programmeName}.</p>', '      <p className="dash-sub">* required for {app.programmeName}.</p>\n        </>\n      )}'],
]);

// ---------------------------------------------------------------- database
const schemaRel = "server/src/db/schema.sql";
const schemaFile = path.join(root, schemaRel);
if (!fs.existsSync(schemaFile)) {
  console.log("MISSING  " + schemaRel);
  failed = true;
} else {
  const raw = fs.readFileSync(schemaFile, "utf8");
  if (raw.includes("first_degree_title")) {
    console.log("SKIPPED  " + schemaRel + " (already has the postgraduate columns)");
  } else {
    fs.copyFileSync(schemaFile, schemaFile + ".pgbak");
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    const add = [
      "",
      "-- Postgraduate admission (2026-10-03): minimum first-degree class and CGPA per programme;",
      "-- first degree details, two referees, transcript and optional research proposal per application.",
      "ALTER TABLE programmes ADD COLUMN IF NOT EXISTS min_degree_class TEXT CHECK (min_degree_class IN ('first_class', 'second_upper', 'second_lower', 'third_class', 'pass'));",
      "ALTER TABLE programmes ADD COLUMN IF NOT EXISTS min_cgpa NUMERIC(4,2);",
      "ALTER TABLE programmes ADD COLUMN IF NOT EXISTS min_cgpa_scale INTEGER NOT NULL DEFAULT 5 CHECK (min_cgpa_scale IN (4, 5));",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_title TEXT;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_institution TEXT;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_year INTEGER;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_class TEXT;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_cgpa NUMERIC(4,2);",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_cgpa_scale INTEGER NOT NULL DEFAULT 5;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS referees JSONB NOT NULL DEFAULT '[]'::jsonb;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS transcript_key TEXT;",
      "ALTER TABLE applications ADD COLUMN IF NOT EXISTS research_proposal_key TEXT;",
      "",
    ].join(eol);
    fs.writeFileSync(schemaFile, raw + (raw.endsWith("\n") ? "" : eol) + add, "utf8");
    console.log("PATCHED  " + schemaRel + " (backup: schema.sql.pgbak)");
  }
}

console.log(failed ? "\nSome files could not be patched - send me this output." : "\nAll done. Now run: cd server ; npm run migrate");
