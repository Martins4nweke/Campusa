// Ossevia validation study (2026-11-10, stage 95): the Excel workbook of everything collected.
// Two versions: the full one for the research team (names and emails, so people can be followed up) and a de-identified one
// for the independent analyst (research codes only; no names, emails, institutions, countries or exact access dates).
// Only SENT answers are exported; drafts are counted in the Summary but not included.
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { GROUPS, listApplications } from "./research.js";
import { allTeamRecords, TASKS } from "./researchTeam.js";
import { ensureFormTables, FORMS, SESSION_FIELDS, STUDENT_FIELDS, getRatingItems } from "./researchForms.js";

const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : "");
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const groupName = (k) => GROUPS[k]?.label || k;

// System Usability Scale: odd items score (answer - 1), even items score (5 - answer), the sum is multiplied by 2.5 (0 to 100).
export function susScore(a) {
  let sum = 0;
  for (let i = 1; i <= 10; i++) {
    const v = Number(a["q" + i]);
    if (!(v >= 1 && v <= 5)) return NaN;
    sum += i % 2 ? v - 1 : 5 - v;
  }
  return sum * 2.5;
}
const ACCEPT_CONSTRUCTS = [["Performance expectancy", 3], ["Effort expectancy", 2], ["Social influence", 2], ["Facilitating conditions", 3], ["Behavioural intention", 2]];
const ACCEPT_ITEM_TEXT = FORMS.acceptance.items.map((i) => i.text);

// Item-level content validity: the share of experts rating 3 or 4. Thresholds as in the proposal (Lynn, 1986; Polit and Beck, 2006).
const cviLimit = (n) => (n >= 9 ? 0.78 : n >= 6 ? 0.83 : 1);

export async function buildResearchWorkbook({ deidentified = false } = {}) {
  await ensureFormTables();
  const list = await listApplications();
  const apps = new Map();
  const full = (await pool.query("SELECT id, research_code, full_name, email, track, group_key, screening, background, consent, access_start, access_end, status, phase, first_phase, live_on, forms_on, consented_at FROM research_applications ORDER BY research_code")).rows;
  for (const r of full) apps.set(r.id, r);
  const resp = (await pool.query("SELECT application_id, form_key, entry_key, answers, status, updated_at, submitted_at FROM research_responses ORDER BY application_id, form_key, created_at")).rows;
  const sent = resp.filter((r) => r.status === "submitted" && apps.has(r.application_id));
  const drafts = resp.filter((r) => r.status === "draft").length;
  const students = (await pool.query("SELECT lecturer_code, answers, created_at FROM research_student_responses ORDER BY id")).rows;
  const codeGroup = new Map(full.map((r) => [r.research_code, r.group_key]));
  const items = await getRatingItems();
  const phaseOf = (r) => r.phase ?? (r.track === "expert" ? 1 : 2);
  const days = (r) => (r.access_start && r.access_end ? Math.round((new Date(r.access_end) - new Date(r.access_start)) / 86_400_000) : "");
  const dt = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

  // ---- Participants ----
  const pHead = deidentified
    ? ["Research code", "Taking part as", "Group", "Phase", "Moved from phase", "Years taught", "Level taught", "Main device", "Connection", "Data cost a problem", "Used a 3D tool before", "3D tool", "Comfort with new technology (1-5)", "How they teach", "Class size", "Days of access", "Live lectures on", "Recording consent"]
    : ["Research code", "Name", "Email", "Taking part as", "Group", "Phase", "Moved from phase", "Institution", "Country", "Years taught", "Courses", "Level taught", "Main device", "Connection", "Data cost a problem", "Used a 3D tool before", "3D tool", "Comfort with new technology (1-5)", "How they teach", "Class size", "Status", "Access from", "Access to", "Live lectures on", "Questionnaires on", "Consented on", "Recording consent"];
  const pRows = full.map((r) => {
    const b = r.background || {};
    const s = r.screening || {};
    const moved = r.first_phase && r.first_phase !== phaseOf(r) ? r.first_phase : "";
    const common = [r.track, groupName(r.group_key), phaseOf(r), moved];
    const bg = [b.level, b.device, b.connection, b.dataCost, b.used3d, b.toolName || "", b.comfort ?? "", b.teachingMode, b.classSize];
    const rec = r.consent?.ticks?.recording ? "Yes" : "No";
    if (deidentified) {
      return [r.research_code, ...common, s.years ?? "", ...bg.slice(0, 6).map((x) => x ?? ""), ...bg.slice(6).map((x) => x ?? ""), days(r), (r.live_on ?? r.track === "lecturer") ? "Yes" : "No", rec];
    }
    return [r.research_code, r.full_name, r.email, ...common, s.institution || "", s.country || "", s.years ?? "", b.courses || "", ...bg.map((x) => x ?? ""), r.status, dt(r.access_start), dt(r.access_end), (r.live_on ?? r.track === "lecturer") ? "Yes" : "No", r.forms_on === false ? "No" : "Yes", dt(r.consented_at), rec];
  });

  // ---- SUS ----
  const susRows = [];
  const susAll = [];
  for (const r of sent.filter((x) => x.form_key === "sus")) {
    const code = apps.get(r.application_id).research_code;
    const sc = susScore(r.answers);
    susAll.push({ group: codeGroup.get(code), score: sc });
    susRows.push([code, groupName(codeGroup.get(code)), ...Array.from({ length: 10 }, (_, i) => r.answers["q" + (i + 1)] ?? ""), round(sc, 1)]);
  }

  // ---- Acceptance ----
  const accRows = [];
  const accSets = [];
  for (const r of sent.filter((x) => x.form_key === "acceptance")) {
    const code = apps.get(r.application_id).research_code;
    const vals = ACCEPT_ITEM_TEXT.map((_, i) => Number(r.answers["q" + (i + 1)]));
    let k = 0;
    const cons = ACCEPT_CONSTRUCTS.map(([, n]) => { const part = vals.slice(k, k + n); k += n; return mean(part); });
    accSets.push({ group: codeGroup.get(code), cons });
    accRows.push([code, groupName(codeGroup.get(code)), ...vals, ...cons.map((c) => round(c))]);
  }

  // ---- Expert ratings and content validity ----
  const ratingRows = [];
  const byItem = new Map(items.map((i) => [i.id, []]));
  for (const r of sent.filter((x) => x.form_key === "expert_rating")) {
    const a = apps.get(r.application_id);
    for (const [id, v] of Object.entries(r.answers)) {
      const it = items.find((x) => x.id === id);
      ratingRows.push([a.research_code, groupName(a.group_key), id, it?.label || "", v.accuracy ?? "", v.relevance ?? "", v.clarity ?? "", v.error ?? "", v.comment || ""]);
      byItem.get(id)?.push({ group: a.group_key, ...v });
    }
  }
  const crit = ["accuracy", "relevance", "clarity"];
  const icvi = (rows, k) => { const v = rows.map((x) => x[k]).filter(Boolean); return v.length ? v.filter((n) => n >= 3).length / v.length : NaN; };
  const cviRows = [];
  const sCvi = { all: { accuracy: [], relevance: [], clarity: [] } };
  for (const it of items) {
    const rows = byItem.get(it.id) || [];
    const n = rows.length;
    const line = [it.id, it.label, n];
    for (const k of crit) {
      const v = icvi(rows, k);
      line.push(round(v), Number.isFinite(v) ? (v >= cviLimit(n) ? "Meets" : "Below") : "");
      if (Number.isFinite(v)) sCvi.all[k].push(v);
    }
    for (const g of Object.keys(GROUPS)) line.push(round(icvi(rows.filter((x) => x.group === g), "relevance")));
    line.push(round(mean(rows.map((x) => x.accuracy).filter(Boolean))), rows.filter((x) => x.error === "minor").length, rows.filter((x) => x.error === "major").length, rows.filter((x) => x.error === "critical").length);
    cviRows.push(line);
  }

  // ---- Session logs ----
  const logRows = sent.filter((x) => x.form_key === "session_log").map((r) => {
    const a = apps.get(r.application_id);
    return [a.research_code, groupName(a.group_key), ...SESSION_FIELDS.map((f) => (Array.isArray(r.answers[f.key]) ? r.answers[f.key].join("; ") : r.answers[f.key] ?? ""))];
  });

  // ---- Student survey ----
  const stuRows = students.map((s) => [s.lecturer_code, groupName(codeGroup.get(s.lecturer_code)), ...STUDENT_FIELDS.map(([id]) => s.answers[id] ?? ""), s.answers.J7 || "", s.answers.year || "", s.answers.device || ""]);

  // ---- Team forms: task record, observer checklist, technical check ----
  const team = await allTeamRecords();
  const SUCC = { done: "Done", hint: "Done with a hint", "not-done": "Not done" };
  const taskRecs = team.filter((x) => x.kind === "task");
  const taskRows = taskRecs.map((x) => {
    const n = Number(x.entry_key.split(":")[1]);
    const d = x.data;
    return [x.research_code, groupName(x.group_key), n, TASKS[n - 1], SUCC[d.success] || "", d.seconds ?? "", d.errors ?? "", d.help === "yes" ? "Yes" : d.help === "no" ? "No" : "", d.ease ?? "", d.notes || "", ...(deidentified ? [] : [x.entered_by])];
  }).sort((a, b) => String(a[0]).localeCompare(String(b[0])) || a[2] - b[2]);
  // A task is a "problem" for a lecturer when it was not done, needed a hint, help was asked or errors were made. More than 3 lecturers = an issue.
  const taskSummary = TASKS.map((name, i) => {
    const rs = taskRecs.filter((x) => Number(x.entry_key.split(":")[1]) === i + 1).map((x) => x.data);
    const prob = rs.filter((d) => d.success !== "done" || d.help === "yes" || (d.errors || 0) > 0).length;
    return [i + 1, name, rs.length, rs.length ? `${Math.round((rs.filter((d) => d.success === "done").length / rs.length) * 100)}%` : "", round(median(rs.map((d) => d.seconds).filter(Number.isFinite)), 0), round(mean(rs.map((d) => d.ease).filter(Number.isFinite))), prob, prob > 3 ? "Issue (more than 3 lecturers)" : ""];
  });
  const obsRows = team.filter((x) => x.kind === "observation").map((x) => [x.research_code, groupName(x.group_key), x.data.date, x.data.features || "", x.data.minutesOssevia ?? "", x.data.minutesSession ?? "", x.data.participation || "", x.data.problems || "", x.data.confusion || "", x.data.studentRemarks || "", ...(deidentified ? [] : [x.entered_by])]);
  const techRows = team.filter((x) => x.kind === "tech").map((x) => { const d = x.data; return [d.build || "", d.profile, d.device || "", d.connection, d.secondsFirst3D ?? "", d.smoothness || "", d.fps ?? "", d.offlineMB ?? "", d.offlineSeconds ?? "", d.offlineResult || "", d.drop || "", d.errors || "", d.notes || "", ...(deidentified ? [] : [x.entered_by])]; });

  // ---- Summary ----
  const sum = [
    ["Ossevia validation study: data export", deidentified ? "DE-IDENTIFIED (for the independent analyst)" : "FULL (research team only; contains names and emails)"],
    ["Exported on", new Date().toISOString().slice(0, 10)],
    ["Included", "Sent answers only. Drafts are not included."],
    ["Drafts not yet sent", drafts],
    [],
    ["Took the eligibility check (anonymous count)", list.screened],
    ["Were eligible", list.screenedEligible],
    ["Applied and consented", full.length],
    [],
    ["SUS (System Usability Scale)", "Answers", "Mean", "Median", "Share scoring 68 or more"],
  ];
  const susLine = (label, xs) => { const v = xs.map((x) => x.score).filter(Number.isFinite); sum.push([label, v.length, round(mean(v), 1), round(median(v), 1), v.length ? `${Math.round((v.filter((x) => x >= 68).length / v.length) * 100)}%` : ""]); };
  susLine("All lecturers", susAll);
  for (const g of Object.keys(GROUPS)) susLine(groupName(g), susAll.filter((x) => x.group === g));
  sum.push([], ["Acceptance (mean, 1-5)", "Answers", ...ACCEPT_CONSTRUCTS.map(([c]) => c)]);
  const accLine = (label, sets) => sum.push([label, sets.length, ...ACCEPT_CONSTRUCTS.map((_, i) => round(mean(sets.map((s) => s.cons[i]).filter(Number.isFinite))))]);
  accLine("All lecturers", accSets);
  for (const g of Object.keys(GROUPS)) accLine(groupName(g), accSets.filter((x) => x.group === g));
  sum.push([], ["Content validity (experts)", "Items", ...crit.map((k) => `S-CVI/Ave ${k}`)]);
  sum.push(["All items", items.length, ...crit.map((k) => round(mean(sCvi.all[k])))]);
  sum.push(["Target", "", "0.90 or more", "0.90 or more", "0.90 or more"]);
  sum.push([], ["Sent session logs", logRows.length], ["Student survey answers", stuRows.length]);
  sum.push([], ["Notes", "Free-text answers are not redacted. The analyst should remove anything that names a person or place before quoting. SUS: odd items score answer minus 1, even items score 5 minus answer, total times 2.5. I-CVI: share of experts rating 3 or 4; thresholds 1.00 for fewer than 6 experts, 0.83 for 6 to 8, 0.78 for 9 or more."]);

  const wb = XLSX.utils.book_new();
  const add = (name, aoa, w) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = w.map((x) => ({ wch: x }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add("Summary", sum, [46, 22, 14, 14, 22, 22]);
  add("Participants", [pHead, ...pRows], pHead.map(() => 18));
  const susHead = ["Research code", "Group", ...Array.from({ length: 10 }, (_, i) => `SUS ${i + 1}`), "SUS score (0-100)"];
  add("SUS", [susHead, ...susRows], susHead.map(() => 12));
  const accHead = ["Research code", "Group", ...ACCEPT_ITEM_TEXT.map((_, i) => `Item ${i + 1}`), ...ACCEPT_CONSTRUCTS.map(([c]) => c)];
  add("Acceptance", [accHead, ...accRows], accHead.map(() => 14));
  const rHead = ["Research code", "Group", "Item id", "Item", "Accuracy (1-4)", "Relevance (1-4)", "Clarity (1-4)", "Error", "Comment"];
  add("Expert ratings", [rHead, ...ratingRows], [14, 18, 8, 50, 10, 10, 10, 10, 60]);
  const cHead = ["Item id", "Item", "Experts", "I-CVI accuracy", "Accuracy", "I-CVI relevance", "Relevance", "I-CVI clarity", "Clarity", ...Object.keys(GROUPS).map((g) => `I-CVI relevance: ${groupName(g)}`), "Mean accuracy", "Minor errors", "Major errors", "Critical errors"];
  add("Content validity", [cHead, ...cviRows], [8, 50, 9, 12, 10, 12, 10, 12, 10, 18, 18, 18, 12, 10, 10, 10]);
  const lHead = ["Research code", "Group", ...SESSION_FIELDS.map((f) => f.label)];
  add("Session logs", [lHead, ...logRows], lHead.map(() => 22));
  const sHead = ["Lecturer code", "Group", ...STUDENT_FIELDS.map(([id]) => id), "Comment", "Year of study", "Device"];
  add("Student survey", [sHead, ...stuRows], sHead.map(() => 14));
  const by = deidentified ? [] : ["Entered by"];
  const tHead = ["Research code", "Group", "Task", "Task name", "Success", "Time (seconds)", "Errors", "Help asked", "Ease (1-7)", "Notes", ...by];
  add("Task record", [tHead, ...taskRows], [14, 18, 6, 44, 16, 12, 8, 10, 10, 40, 24]);
  add("Task summary", [["Task", "Task name", "Lecturers", "Done without help or hint", "Median seconds", "Mean ease (1-7)", "Lecturers with a problem", "Flag"], ...taskSummary], [6, 44, 10, 20, 14, 14, 20, 30]);
  const oHead = ["Research code", "Group", "Session date", "Features used, in order", "Minutes in Ossevia", "Minutes in session", "How students took part", "Technical problems and how handled", "Moments of confusion", "What students said (no names)", ...by];
  add("Observer checklist", [oHead, ...obsRows], [14, 18, 12, 40, 12, 12, 40, 40, 40, 40, 24]);
  const kHead = ["Build", "Device profile", "Device and browser", "Connection", "Seconds to first 3D view", "Smoothness", "Frame rate", "Offline size (MB)", "Offline seconds", "Offline result", "When the connection drops", "Errors or crashes", "Notes", ...by];
  add("Technical check", [kHead, ...techRows], [14, 24, 24, 26, 14, 14, 10, 12, 12, 14, 18, 30, 30, 24]);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}
