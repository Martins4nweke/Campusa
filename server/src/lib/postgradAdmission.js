// Postgraduate admission rules (2026-10-03). Postgraduate programmes don't
// use JAMB or WAEC: an applicant qualifies on their first degree (class and
// CGPA), and applies with a transcript, two academic referees and an
// optional research proposal.

import { NIGERIAN_STATES } from "./admissionLists.js";
import { feeForLevel } from "./applicationFee.js";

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
    ["guardian_name", "Name of next of kin"], ["email", "Email address"], ["phone", "Phone number"],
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
  if (feeForLevel(inst, "postgraduate") > 0) {
    if (!app.receipt_key) missing.push("Upload your application fee receipt.");
    if (!app.payment_reference) missing.push("Enter the payment reference on your receipt.");
  }
  return missing;
}
