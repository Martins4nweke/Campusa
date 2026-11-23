// Study planner (2026-11-23), under Tools for staff and students. The design and sample-size work happens in the
// browser (fixed rules and formulas, no AI); the server only turns the plan into a PDF with the person's name and
// institution, so it looks the same as Varsitor's other documents.
import { Router } from "express";
import { PDFDocument } from "pdf-lib";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { Writer, safe } from "../lib/thesis/pdf.js";

export const plannerRouter = Router();
plannerRouter.use("/staff/planner", requireStaff);
plannerRouter.use("/student/planner", requireStudent);
const bad = (status, message) => Object.assign(new Error(message), { status });
// The PDF's built-in font has no Greek letters, sub/superscripts or maths signs: write them out instead.
const GREEK = [[/Zα\/2/g, "Z(alpha/2)"], [/Zβ\/2/g, "Z(beta/2)"], [/Zα/g, "Z(alpha)"], [/Zβ/g, "Z(beta)"], [/α/g, "alpha"], [/β/g, "beta"], [/σd/g, "SD(diff)"], [/σ/g, "SD"], [/ρ/g, "rho"], [/λ/g, "lambda"], [/η/g, "eta"], [/χ/g, "chi"], [/√/g, "sqrt"], [/p̄/g, "p-bar"], [/q̄/g, "q-bar"], [/²/g, "^2"], [/³/g, "^3"], [/₀/g, "0"], [/₁/g, "1"], [/₂/g, "2"], [/×/g, "x"], [/−/g, "-"], [/≥/g, ">="], [/≤/g, "<="], [/★/g, "*"], [/±/g, "+/-"]];
const str = (x, n = 4000) => GREEK.reduce((t, [re, to]) => t.replace(re, to), String(x ?? "").slice(0, n));

async function who(req, kind) {
  const r =
    kind === "staff"
      ? await pool.query("SELECT s.full_name, i.name AS institution FROM staff s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1", [req.staff.staffId])
      : await pool.query("SELECT s.full_name, i.name AS institution FROM students s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1", [req.student.studentId]);
  if (!r.rows[0]) throw bad(401, "Sign in required.");
  return r.rows[0];
}

// Body: { title, subtitle, sections: [{ heading, text, bullets: [], steps: [], box, note }] }
async function planPdf(body, person) {
  const sections = Array.isArray(body.sections) ? body.sections.slice(0, 30) : [];
  if (!sections.length) throw bad(400, "There's nothing in the plan yet.");
  const doc = await PDFDocument.create();
  doc.setTitle(safe(str(body.title, 200)) || "Study plan");
  const w = await new Writer().init(doc);
  await w.header({
    institution: person.institution,
    department: `Study planner · ${person.full_name}`,
    title: str(body.title, 200) || "Study plan",
    sub: `${str(body.subtitle, 600)}${body.subtitle ? " " : ""}Made with Varsitor on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. Check every value and fill in the [brackets] before using the text.`,
  });
  for (const s of sections) {
    if (s.heading) w.heading(str(s.heading, 200), s.level === 2 ? 11 : 12.5);
    if (s.label) w.text(str(s.label, 300), { font: w.bold, size: 10, gap: 1 });
    if (s.text) w.text(str(s.text), { size: 10 });
    for (const b of (s.bullets || []).slice(0, 40)) w.bullet(str(b, 1000), { size: 10 });
    for (const b of (s.steps || []).slice(0, 20)) w.text(str(b, 600), { size: 9.5, font: w.font, indent: 12, gap: 1 });
    if (s.box) w.box(str(s.box, 3000));
    if (s.note) w.text(str(s.note, 1000), { size: 8.5, font: w.italic, gap: 4 });
  }
  w.footer(`${safe(str(body.title, 80))} · ${safe(person.full_name)}`);
  return Buffer.from(await doc.save());
}

for (const kind of ["staff", "student"]) {
  plannerRouter.post(
    `/${kind}/planner/pdf`,
    ah(async (req, res) => {
      const buf = await planPdf(req.body || {}, await who(req, kind));
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="Study plan.pdf"`);
      res.send(buf);
    })
  );
}
