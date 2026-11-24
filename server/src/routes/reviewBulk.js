// Jesse (2026-11-24): bulk upload of extracted data from Excel, and the readiness report.
//  GET  /projects/:id/bulk/template?type=trials|observational|prevalence|prepost|all&prefill=1   the Excel template
//  POST /projects/:id/bulk/check    (lead; file)  what would happen: matches, problems by sheet/row, readiness report
//  POST /projects/:id/bulk/import   (lead; file)  the same, then saves (refused while the check finds errors)
//  GET  /projects/:id/readiness     readiness report for the data already in Jesse
// Uploaded data are saved as each study's final extraction ("Uploaded from Excel by …"); blank cells keep what Jesse
// already had. Studies not in Jesse can be added as included studies (source "Excel upload (screened outside Jesse)").
// Registered from review.js, so the same sign-in, tool lock and permissions apply.
import multer from "multer";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { doiKey, titleKey, ROB_TOOLS, robToolFor, robToolsInUse } from "../lib/review/logic.js";
import { TEMPLATES, buildTemplate, parseWorkbook, mergeDict, toExtraction, readiness, harmonise, buildRobTemplate, parseRobWorkbook } from "../lib/review/bulk.js";
import { cleanExtraction } from "../lib/review/logic.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const FINAL = { kind: "final", id: "00000000-0000-0000-0000-000000000000" };
const IMPORT_SOURCE = "Excel upload (screened outside Jesse)";

export function registerBulk({ router, both, me, access, needLead, bad, str, cleanSettings, fileName, settled, build }) {
  const settingsOf = (p) => cleanSettings(p.settings || {}, p.settings || {});
  const robOf = (st) => ({ robTool: st.robToolName || st.robTool, robDomains: st.robDomains || [], robLevels: (ROB_TOOLS[st.robTool] || ROB_TOOLS.other).levels, tools: robToolsInUse(st), toolFor: (design) => robToolFor(st, design) });
  const labelOf = (r, data) => data?.study_id || `${String(r?.authors || "").split(/[;,]/)[0] || "Record " + r?.id}${r?.year ? " " + r.year : ""}`;

  both("get", "/projects/:id/bulk/template", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const st = settingsOf(p);
    const type = TEMPLATES[req.query.type] ? req.query.type : "all";
    let studies = [];
    if (req.query.prefill === "1") {
      const { rows } = await settled(p);
      studies = rows.map(({ r, x }) => ({ id: Number(r.id), studyId: labelOf(r, x?.data), title: r.title, authors: r.authors, year: r.year, journal: r.journal, doi: r.doi }));
    }
    const buf = buildTemplate(type, { fields: st.fields, ...robOf(st), dict: st.harmonise, studies });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - Jesse data template (${type}).xlsx"`);
    res.send(buf);
  });

  // Work out everything the upload would do, without saving.
  async function plan(p, buffer, opts) {
    const st = settingsOf(p);
    const rob = robOf(st);
    const parsed = parseWorkbook(buffer, { fields: st.fields, ...rob });
    if (parsed.fatal) throw bad(400, parsed.fatal);
    const issues = parsed.issues;
    // match to records in Jesse
    const all = (await pool.query("SELECT id, title, authors, year, journal, doi, doi_key, title_key, ta_decision, ft_decision, study_of FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL", [p.id])).rows;
    const { rows: done } = await settled(p);
    const byStudyId = new Map(done.filter((d) => d.x?.data?.study_id).map((d) => [String(d.x.data.study_id).toLowerCase().replace(/\s+/g, " "), d]));
    const included = (r) => r.ta_decision === "include" && r.ft_decision === "include";
    const used = new Set();
    for (const s of parsed.studies) {
      let r = null;
      let how = "";
      if (s.record) (r = all.find((x) => Number(x.id) === s.record)), (how = "record number");
      if (!r && s.doi && doiKey(s.doi)) (r = all.find((x) => x.doi_key && x.doi_key === doiKey(s.doi))), (how = "DOI");
      if (!r && s.title && titleKey(s.title)) (r = all.find((x) => x.title_key && x.title_key === titleKey(s.title))), (how = "title");
      if (!r) {
        const d = byStudyId.get(s.studyId.toLowerCase().replace(/\s+/g, " "));
        if (d) (r = all.find((x) => String(x.id) === String(d.r.id))), (how = "study_id");
      }
      if (s.record && !all.some((x) => Number(x.id) === s.record)) issues.push({ level: "error", sheet: "Studies", row: s.row, col: "jesse_record", msg: `There's no record ${s.record} in this review.` });
      if (r && r.study_of) r = all.find((x) => String(x.id) === String(r.study_of)) || r; // a linked report: data go to the main report
      if (r && !included(r)) {
        issues.push({ level: "error", sheet: "Studies", row: s.row, col: "study_id", msg: `${s.studyId} matches record ${r.id} (by ${how}), which wasn't included at full text in Jesse. Include it first, or remove it from the upload.` });
        s.match = { status: "blocked", record: Number(r.id), how };
        continue;
      }
      if (r && used.has(String(r.id))) {
        issues.push({ level: "error", sheet: "Studies", row: s.row, col: "study_id", msg: `${s.studyId} matches record ${r.id}, which another row already matched. Check the DOI/record numbers.` });
        continue;
      }
      if (r) {
        used.add(String(r.id));
        const d = done.find((x) => String(x.r.id) === String(r.id));
        s.match = { status: "matched", record: Number(r.id), how, hasData: !!d?.x, title: r.title };
        s.base = d?.x || null;
        s.recordRow = r;
      } else if (opts.createMissing) s.match = { status: "new" };
      else s.match = { status: "missing" };
    }
    const missing = parsed.studies.filter((s) => s.match?.status === "missing");
    if (missing.length === 1) issues.push({ level: "error", sheet: "Studies", row: missing[0].row, col: "study_id", msg: `${missing[0].studyId} isn't in Jesse (no matching record number, DOI or title). Tick "Add studies that aren't in Jesse", or give its record number.` });
    else if (missing.length) issues.push({ level: "error", sheet: "Studies", row: null, col: "study_id", msg: `${missing.length === parsed.studies.length ? "None of the" : missing.length} studies ${missing.length === parsed.studies.length ? "are" : "aren't"} in Jesse${missing.length === parsed.studies.length ? "" : ` (${missing.map((x) => x.studyId).join(", ")})`}: no matching record number, DOI or title. If screening was done outside Jesse, tick "Add studies that aren't in Jesse"; otherwise give each study's Jesse record number.` });
    // dictionary
    const { dict, added } = mergeDict(st.harmonise, parsed.dict, parsed.studies, opts.addNames);
    // readiness on the data as they would be
    const studies = [];
    const touched = new Set(parsed.studies.filter((s) => s.match?.record).map((s) => String(s.match.record)));
    for (const { r, x } of done) {
      if (!x || touched.has(String(r.id))) continue;
      studies.push({ id: Number(r.id), label: labelOf(r, x.data), design: x.data?.design || "", rob: x.rob?.overall || "", rows: x.outcomes || [] });
    }
    let fake = -1;
    for (const s of parsed.studies) {
      if (!["matched", "new", "missing"].includes(s.match?.status)) continue; // missing: shown as if added, so the report is useful before the box is ticked
      const x = toExtraction(s, s.base, st.fields, st);
      s.extraction = x;
      studies.push({ id: s.match.record || fake--, label: x.data.study_id || s.studyId, design: x.data.design || "", rob: x.rob.overall || "", rows: x.outcomes });
    }
    const result = harmonise(studies, dict);
    const pending = done.filter(({ r, x }) => !x && !touched.has(String(r.id))).length;
    const report = readiness(result, { studies: studies.length, pending, results: studies.reduce((n, x) => n + (x.rows?.length || 0), 0), dictSize: dict?.outcomes?.length ?? null });
    const errors = issues.filter((i) => i.level === "error").length;
    if (errors) report.general.unshift({ level: "amber", text: `This report shows what the data would give once the ${errors} problem${errors > 1 ? "s" : ""} above ${errors > 1 ? "are" : "is"} fixed (rows with problems are left out${missing.length ? ", and studies not yet in Jesse are counted as if added" : ""}).` });
    return {
      parsed,
      dict,
      out: {
        sheets: parsed.sheets,
        issues: issues.sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1)).slice(0, 400),
        errors,
        warnings: issues.length - errors,
        studies: parsed.studies.map((s) => ({ studyId: s.studyId, row: s.row, outcomes: s.outcomes.length, ...(s.match || { status: "error" }) })),
        dictionaryAdded: added,
        readiness: report,
      },
    };
  }
  const opts = (b) => ({ createMissing: b?.createMissing === "true" || b?.createMissing === true, addNames: b?.addNames === undefined ? true : b.addNames === "true" || b.addNames === true });

  for (const kind of ["staff", "student"]) {
    for (const action of ["check", "import"]) {
      router.post(
        `/${kind}/review/projects/:id/bulk/${action}`,
        upload.single("file"),
        ah(async (req, res) => {
          const who = await me(req, kind);
          const { p, role } = await access(req.params.id, who);
          needLead(role);
          if (!req.file) throw bad(400, "Choose the Excel file to upload.");
          if (!/\.(xlsx|xlsm|xls|ods)$/i.test(req.file.originalname || "")) throw bad(400, "Upload the Excel template (.xlsx). CSV can't hold the several sheets the template needs.");
          const o = opts(req.body);
          const { parsed, dict, out } = await plan(p, req.file.buffer, o);
          if (action === "check") return res.json(out);
          if (out.errors) throw bad(400, `The upload has ${out.errors} problem${out.errors > 1 ? "s" : ""} to fix first. Run the check to see them.`);
          const go = parsed.studies.filter((s) => ["matched", "new"].includes(s.match?.status));
          if (!go.length) throw bad(400, "Nothing to import.");
          const c = await pool.connect();
          let created = 0;
          try {
            await c.query("BEGIN");
            await c.query("SELECT id FROM review_projects WHERE id = $1 FOR UPDATE", [p.id]);
            const news = go.filter((s) => s.match.status === "new");
            if (news.length) {
              let src = (await c.query("SELECT id, count FROM review_sources WHERE review_id = $1 AND name = $2", [p.id, IMPORT_SOURCE])).rows[0];
              if (!src) src = (await c.query("INSERT INTO review_sources (review_id, name, kind, filename, count, added_by) VALUES ($1,$2,'other',$3,0,$4) RETURNING id, count", [p.id, IMPORT_SOURCE, str(req.file.originalname, 200), who.name])).rows[0];
              const pos0 = (await c.query("SELECT coalesce(max(import_pos), -1) + 1 AS n FROM review_records WHERE source_id = $1", [src.id])).rows[0].n;
              for (const [i, s] of news.entries()) {
                const title = s.title || s.studyId;
                const r = (
                  await c.query(
                    `INSERT INTO review_records (review_id, source_id, import_pos, title, authors, year, journal, doi, doi_key, title_key, dup_checked, ta_decision, ta_resolved_by, ft_decision, ft_resolved_by)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,'include',$11,'include',$11) RETURNING id`,
                    [p.id, src.id, pos0 + i, str(title, 1000), str(s.authors, 2000) || null, s.year, str(s.journal, 300) || null, str(s.doi, 200) || null, doiKey(s.doi) || null, titleKey(title) || null, `Screened outside Jesse (Excel upload by ${who.name})`]
                  )
                ).rows[0];
                s.match.record = Number(r.id);
                created++;
              }
              await c.query("UPDATE review_sources SET count = count + $2 WHERE id = $1", [src.id, news.length]);
            }
            for (const s of go) {
              const x = s.extraction;
              await c.query(
                `INSERT INTO review_extractions (record_id, review_id, extractor_kind, extractor_id, extractor_name, data, outcomes, rob, done, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true, now())
                 ON CONFLICT (record_id, extractor_kind, extractor_id) DO UPDATE SET data = EXCLUDED.data, outcomes = EXCLUDED.outcomes, rob = EXCLUDED.rob, done = true, extractor_name = EXCLUDED.extractor_name, updated_at = now()`,
                [s.match.record, p.id, FINAL.kind, FINAL.id, `Uploaded from Excel (${who.name})`, x.data, JSON.stringify(x.outcomes), x.rob]
              );
            }
            const settings = { ...(p.settings || {}), harmonise: dict };
            await c.query("UPDATE review_projects SET settings = $2, updated_at = now() WHERE id = $1", [p.id, settings]);
            await c.query("COMMIT");
          } catch (e) {
            await c.query("ROLLBACK").catch(() => {});
            throw e;
          } finally {
            c.release();
          }
          res.json({ ...out, imported: go.length, created });
        })
      );
    }
  }

  // ---------------- risk of bias from Excel
  both("get", "/projects/:id/bulk/rob-template", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const st = settingsOf(p);
    const { rows } = await settled(p);
    const studies = rows.map(({ r, x }) => ({ id: Number(r.id), studyId: labelOf(r, x?.data), design: x?.data?.design || "", outcomes: [...new Set((x?.outcomes || []).map((o) => o.outcome))], rob: x?.rob || null }));
    const buf = buildRobTemplate({ tools: robToolsInUse(st), perOutcome: !!st.robPerOutcome, studies, toolFor: (d) => robToolFor(st, d) });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - risk of bias template.xlsx"`);
    res.send(buf);
  });
  async function planRob(p, buffer) {
    const st = settingsOf(p);
    const tools = robToolsInUse(st);
    const parsed = parseRobWorkbook(buffer, { tools });
    if (parsed.fatal) throw bad(400, parsed.fatal);
    const issues = parsed.issues;
    const err = (j, col, msg) => issues.push({ level: "error", sheet: j.sheet, row: j.row, col, msg });
    const { rows } = await settled(p);
    const allRecs = (await pool.query("SELECT id, study_of, ta_decision, ft_decision FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL", [p.id])).rows;
    const byLabel = new Map(rows.map((d) => [labelOf(d.r, d.x?.data).toLowerCase().replace(/\s+/g, " "), d]));
    const per = new Map(); // record id -> { d, whole, outcomes: Map }
    for (const j of parsed.rows) {
      let d = j.record ? rows.find((x) => Number(x.r.id) === j.record) : null;
      if (j.record && !d) {
        const rec = allRecs.find((x) => Number(x.id) === j.record);
        const main = rec?.study_of ? rows.find((x) => String(x.r.id) === String(rec.study_of)) : null;
        if (main) d = main;
        else {
          err(j, "jesse_record", rec ? `Record ${j.record} isn't an included study.` : `There's no record ${j.record} in this review.`);
          continue;
        }
      }
      if (!d && j.studyId) d = byLabel.get(j.studyId.toLowerCase().replace(/\s+/g, " "));
      if (!d) {
        err(j, "study_id", `"${j.studyId}" doesn't match an included study (give its jesse_record number).`);
        continue;
      }
      const t = robToolFor(st, d.x?.data?.design);
      if (t.key !== j.tool.key) {
        err(j, "study_id", `${labelOf(d.r, d.x?.data)} (${d.x?.data?.design || "no design recorded"}) is assessed with ${t.name} in this review: move it to the ${t.name} sheet, or change its design or the tool for that design in Settings.`);
        continue;
      }
      if (st.extractionMode === "double" && !d.x) {
        err(j, "study_id", `${labelOf(d.r, d.x?.data)} has no final version yet (double extraction). Set the final version in Extraction first, then upload its risk of bias.`);
        continue;
      }
      if (j.outcome && !st.robPerOutcome) {
        err(j, "outcome", "Judgements per outcome are switched off for this review (Settings > Risk of bias). Leave outcome blank, or switch it on.");
        continue;
      }
      const names = (d.x?.outcomes || []).map((o) => o.outcome);
      const oName = j.outcome ? names.find((n) => n.trim().toLowerCase() === j.outcome.trim().toLowerCase()) : "";
      if (j.outcome && !oName) {
        err(j, "outcome", `${labelOf(d.r, d.x?.data)} has no outcome called "${j.outcome}"${names.length ? ` (its outcomes: ${[...new Set(names)].join(", ")})` : " (no outcome data extracted yet)"}.`);
        continue;
      }
      const e = per.get(String(d.r.id)) || { d, tool: t, whole: null, outcomes: new Map() };
      if (oName ? e.outcomes.has(oName) : e.whole) {
        err(j, "study_id", `${labelOf(d.r, d.x?.data)}${oName ? ` (${oName})` : ""} appears twice.`);
        continue;
      }
      if (oName) e.outcomes.set(oName, j);
      else e.whole = j;
      per.set(String(d.r.id), e);
    }
    // the judgements as they will be
    const merge = (old, j) => (j ? { overall: j.overall || old?.overall || null, domains: { ...(old?.domains || {}), ...j.domains }, note: j.note || old?.note || "" } : old);
    const out = [];
    for (const [rid, e] of per) {
      const x = e.d.x;
      const old = x?.rob?.tool && x.rob.tool !== e.tool.key ? {} : x?.rob || {};
      const byOutcome = { ...(old.byOutcome || {}) };
      for (const [o, j] of e.outcomes) byOutcome[o] = merge(byOutcome[o], j);
      const rob = { ...merge(old, e.whole), byOutcome };
      const clean = cleanExtraction({ data: x?.data || { study_id: labelOf(e.d.r, null) }, outcomes: x?.outcomes || [], rob }, st.fields, st);
      out.push({ record: Number(rid), label: labelOf(e.d.r, x?.data), tool: e.tool.name, before: x?.rob?.overall || null, overall: clean.rob.overall, outcomes: Object.keys(clean.rob.byOutcome || {}).length, hadData: !!x, clean });
    }
    const errors = issues.filter((i) => i.level === "error").length;
    return { out, report: { sheets: parsed.sheets, issues: issues.sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1)).slice(0, 400), errors, warnings: issues.length - errors, studies: out.map(({ clean, ...o }) => o), notCovered: rows.filter((d) => !per.has(String(d.r.id)) && !d.x?.rob?.overall).map((d) => labelOf(d.r, d.x?.data)) } };
  }
  for (const kind of ["staff", "student"])
    for (const action of ["check", "import"])
      router.post(
        `/${kind}/review/projects/:id/bulk/rob-${action}`,
        upload.single("file"),
        ah(async (req, res) => {
          const who = await me(req, kind);
          const { p, role } = await access(req.params.id, who);
          needLead(role);
          if (!req.file) throw bad(400, "Choose the Excel file to upload.");
          if (!/\.(xlsx|xlsm|xls|ods)$/i.test(req.file.originalname || "")) throw bad(400, "Upload the risk-of-bias template (.xlsx).");
          const { out, report } = await planRob(p, req.file.buffer);
          if (action === "check") return res.json(report);
          if (report.errors) throw bad(400, `The upload has ${report.errors} problem${report.errors > 1 ? "s" : ""} to fix first. Run the check to see them.`);
          if (!out.length) throw bad(400, "No judgements to import.");
          const c = await pool.connect();
          try {
            await c.query("BEGIN");
            for (const o of out) {
              const x = o.clean;
              await c.query(
                `INSERT INTO review_extractions (record_id, review_id, extractor_kind, extractor_id, extractor_name, data, outcomes, rob, done, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true, now())
                 ON CONFLICT (record_id, extractor_kind, extractor_id) DO UPDATE SET data = EXCLUDED.data, outcomes = EXCLUDED.outcomes, rob = EXCLUDED.rob, done = true, updated_at = now()`,
                [o.record, p.id, FINAL.kind, FINAL.id, `Uploaded from Excel (${who.name})`, x.data, JSON.stringify(x.outcomes), x.rob]
              );
            }
            await c.query("COMMIT");
          } catch (e) {
            await c.query("ROLLBACK").catch(() => {});
            throw e;
          } finally {
            c.release();
          }
          res.json({ ...report, imported: out.length });
        })
      );

  both("get", "/projects/:id/readiness", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const { st, studies, pending, result } = await build(p);
    res.json(readiness(result, { studies: studies.length, pending, results: studies.reduce((n, x) => n + (x.rows?.length || 0), 0), dictSize: st?.harmonise?.outcomes?.length ?? null }));
  });
}
