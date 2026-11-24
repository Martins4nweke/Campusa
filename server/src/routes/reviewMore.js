// Jesse, package 2 (2026-11-24): what happens after screening.
//  - Full texts: reviewers attach the PDF of a record at the full-text stage (private bucket "review-files", up to
//    25 MB each, a storage cap per review). "Find free full text" asks Unpaywall (by DOI) and Europe PMC (by PMID or
//    DOI) for open-access copies; an open-access PDF can be saved into Jesse in one step.
//  - Data extraction: the lead's form (fields + an outcome data table ready for meta-analysis + risk-of-bias
//    judgements). Single extraction (one person per study) or double (two people, the lead compares and picks the
//    final version, which is stored with extractor_kind 'final').
//  - Risk of bias: Jesse records only the judgements (overall and per domain) made with the official tool, which the
//    reviewers use on its own website. Nothing of the tools' questions or guidance is shown here.
//  - Exports: study characteristics, outcome data (long format, one row per outcome) and risk of bias, as CSV.
// Registered from review.js (registerPackage2), so the same sign-in, tool lock and permissions apply.
import crypto from "crypto";
import multer from "multer";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { reviewFiles } from "../lib/storage.js";
import { cleanExtraction, differences, ROB_TOOLS, robToolFor, robToolsInUse } from "../lib/review/logic.js";

const MB = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * MB } });
const capMb = () => Number(process.env.JESSE_MB_PER_REVIEW) || 1000; // storage allowed per review
const FINAL = { kind: "final", id: "00000000-0000-0000-0000-000000000000" };
const contactEmail = () => process.env.UNPAYWALL_EMAIL || "info@divinetech.africa"; // Unpaywall asks callers for an e-mail address

// Tests can swap the storage and the web lookups (see the package's test script); the app never calls these.
let store = reviewFiles;
let web = (url, opt) => fetch(url, opt);
export const __test = { setStore: (x) => (store = x), setFetch: (f) => (web = f) };

async function timed(url, ms, opt = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    return await web(url, { ...opt, signal: ac.signal, headers: { "User-Agent": `Varsitor-Jesse/1.0 (mailto:${contactEmail()})`, ...(opt.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
}

// Open-access copies of a record: [{ url, pdf, where, version, license }]
export async function findOpenAccess(rec) {
  const found = [];
  const add = (x) => x.url && /^https:\/\//i.test(x.url) && !found.some((f) => f.url === x.url) && found.push(x);
  const jobs = [];
  if (rec.doi_key) {
    jobs.push(
      timed(`https://api.unpaywall.org/v2/${encodeURIComponent(rec.doi_key)}?email=${encodeURIComponent(contactEmail())}`, 8000)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          for (const l of j?.oa_locations || []) {
            const where = l.host_type === "publisher" ? "Publisher (free to read)" : l.repository_institution || l.endpoint_id ? `Repository${l.repository_institution ? ": " + l.repository_institution : ""}` : "Repository";
            if (l.url_for_pdf) add({ url: l.url_for_pdf, pdf: true, where, version: l.version || "", license: l.license || "" });
            if (l.url_for_landing_page) add({ url: l.url_for_landing_page, pdf: false, where, version: l.version || "", license: l.license || "" });
            // a PubMed Central copy: Europe PMC serves its PDF to programs (PMC's own site usually doesn't)
            const pmc = /\b(PMC\d{4,9})\b/i.exec(`${l.url_for_pdf || ""} ${l.url_for_landing_page || ""}`)?.[1]?.toUpperCase();
            if (pmc) add({ url: `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmc}&blobtype=pdf`, pdf: true, where: "Europe PMC (copy of the PubMed Central version)", version: l.version || "", license: l.license || "" });
          }
        })
        .catch(() => {})
    );
  }
  if (rec.pmid || rec.doi_key) {
    const q = rec.pmid ? `EXT_ID:${rec.pmid} AND SRC:MED` : `DOI:"${rec.doi_key}"`;
    jobs.push(
      timed(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&resultType=lite`, 8000)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          const hit = j?.resultList?.result?.[0];
          if (hit?.pmcid && (hit.isOpenAccess === "Y" || (hit.inEPMC === "Y" && hit.hasPDF === "Y"))) {
            add({ url: `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${hit.pmcid}&blobtype=pdf`, pdf: true, where: "Europe PMC (open access)", version: "publishedVersion", license: "" });
            add({ url: `https://pmc.ncbi.nlm.nih.gov/articles/${hit.pmcid}/`, pdf: false, where: "PubMed Central", version: "publishedVersion", license: "" });
          } else if (hit?.pmcid) add({ url: `https://pmc.ncbi.nlm.nih.gov/articles/${hit.pmcid}/`, pdf: false, where: "PubMed Central", version: "", license: "" });
        })
        .catch(() => {})
    );
  }
  await Promise.all(jobs);
  return found.sort((a, b) => Number(b.pdf) - Number(a.pdf));
}

// Remove stored PDFs (rows and files) before a review or a source is deleted, so no unused files stay in storage.
export async function dropFiles(where, args) {
  const rows = (await pool.query(`DELETE FROM review_files WHERE ${where} RETURNING storage_key`, args)).rows;
  for (const r of rows) await store.removeObject(r.storage_key).catch(() => {});
  return rows.length;
}

export { FINAL };
export function registerPackage2({ router, both, me, access, needLead, bad, str, cleanSettings, csvCell, fileName, UUID }) {
  const settingsOf = (p) => cleanSettings(p.settings || {}, p.settings || {});
  // A record at the full-text stage (or later) of this review.
  async function ftRecord(p, rid) {
    const r = (await pool.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2 AND duplicate_of IS NULL", [Number(rid) || 0, p.id])).rows[0];
    if (!r) throw bad(404, "This record wasn't found.");
    if (r.ta_decision !== "include") throw bad(400, "Full texts can be added only to records that passed title and abstract screening.");
    return r;
  }
  async function usedBytes(p) {
    return (await pool.query("SELECT coalesce(sum(bytes), 0)::bigint AS b FROM review_files WHERE review_id = $1", [p.id])).rows[0].b * 1;
  }
  async function keep(p, r, who, buffer, filename, origin, sourceUrl) {
    if ((await usedBytes(p)) + buffer.length > capMb() * MB) throw bad(413, `This review has used its ${capMb()} MB of full-text storage. Remove PDFs you no longer need (e.g. of excluded reports).`);
    const key = `review/${p.id}/${r.id}/${crypto.randomUUID()}.pdf`;
    await store.uploadBuffer(key, buffer, "application/pdf");
    const name = (str(filename, 150) || `record ${r.id}`).replace(/[\\/:*?"<>|]+/g, " ").replace(/\.pdf$/i, "") + ".pdf";
    const f = (await pool.query("INSERT INTO review_files (review_id, record_id, storage_key, filename, bytes, origin, source_url, added_kind, added_id, added_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id", [p.id, r.id, key, name, buffer.length, origin, sourceUrl || null, who.kind, who.id, who.name])).rows[0];
    return f.id;
  }

  // ---------------- full texts
  for (const kind of ["staff", "student"]) {
    router.post(
      `/${kind}/review/projects/:id/records/:rid/files`,
      upload.single("file"),
      ah(async (req, res) => {
        const who = await me(req, kind);
        const { p } = await access(req.params.id, who);
        const r = await ftRecord(p, req.params.rid);
        if (!req.file) throw bad(400, "Choose the PDF to attach.");
        const id = await keep(p, r, who, req.file.buffer, req.file.originalname, "upload", null);
        res.json({ id });
      })
    );
  }
  both("get", "/projects/:id/records/:rid/files", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    const r = await ftRecord(p, req.params.rid);
    const rows = (await pool.query("SELECT * FROM review_files WHERE record_id = $1 ORDER BY created_at", [r.id])).rows;
    const urls = rows.length ? await store.signedUrls(rows.map((f) => f.storage_key), 30 * 60) : {};
    res.json({
      files: rows.map((f) => ({ id: f.id, filename: f.filename, bytes: f.bytes, origin: f.origin, sourceUrl: f.source_url, addedBy: f.added_by, createdAt: f.created_at, url: urls[f.storage_key] || null, canRemove: role === "lead" || (f.added_kind === who.kind && f.added_id === who.id) })),
      usedMb: Math.round(((await usedBytes(p)) / MB) * 10) / 10,
      capMb: capMb(),
    });
  });
  both("delete", "/projects/:id/records/:rid/files/:fid", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    if (!UUID.test(req.params.fid)) throw bad(404, "Not found.");
    const f = (await pool.query("SELECT * FROM review_files WHERE id = $1 AND review_id = $2", [req.params.fid, p.id])).rows[0];
    if (!f) throw bad(404, "Not found.");
    if (role !== "lead" && !(f.added_kind === who.kind && f.added_id === who.id)) throw bad(403, "Only the person who added this file, or a lead, can remove it.");
    await pool.query("DELETE FROM review_files WHERE id = $1", [f.id]);
    await store.removeObject(f.storage_key);
    res.json({ ok: true });
  });
  both("post", "/projects/:id/records/:rid/find-text", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const r = await ftRecord(p, req.params.rid);
    if (!r.doi_key && !r.pmid) return res.json({ found: [], note: "This record has no DOI or PubMed ID, so free copies can't be looked up. Search the title in Google Scholar or ask your library." });
    res.json({ found: await findOpenAccess(r) });
  });
  // Save an open-access PDF into Jesse. Only a link that the lookup itself returned is fetched (never any address
  // sent from the browser), so this can't be used to make the server visit other places.
  both("post", "/projects/:id/records/:rid/save-open-pdf", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const r = await ftRecord(p, req.params.rid);
    const want = str(req.body?.url, 2000);
    const offered = (await findOpenAccess(r)).filter((x) => x.pdf);
    const first = offered.find((x) => x.url === want);
    if (!first) throw bad(400, "That link is no longer offered as an open-access PDF. Search again.");
    // the chosen copy first, then every other free PDF (Europe PMC last but one, publishers often refuse programs)
    const tries = [first, ...offered.filter((x) => x !== first)];
    const problems = [];
    for (const hit of tries) {
      const got = await download(hit.url);
      if (got.buf) {
        const id = await keep(p, r, who, got.buf, r.title ? `${(r.authors || "").split(/[;,]/)[0]} ${r.year || ""} ${r.title}`.trim().slice(0, 120) : null, "open_access", hit.url);
        return res.json({ id, from: hit.where, triedOthers: hit !== first });
      }
      problems.push(`${hit.where}: ${got.why}`);
    }
    throw bad(422, `None of the free copies could be downloaded automatically (${problems.join("; ")}). Publishers often allow only a person in a browser: open the link, save the PDF, then use "Attach PDF".`);
  });
  // Download one PDF: { buf } or { why }. Never throws for a site's refusal.
  async function download(url) {
    try {
      const resp = await timed(url, 30000, { redirect: "follow", headers: { Accept: "application/pdf,*/*;q=0.8" } });
      if (!resp.ok) return { why: resp.status === 403 || resp.status === 401 ? "the site refused (it allows only browsers)" : `the site answered ${resp.status}` };
      const len = Number(resp.headers.get("content-length") || 0);
      if (len > 25 * MB) return { why: "over 25 MB" };
      if (!resp.body) return { why: "empty answer" };
      const chunks = [];
      let size = 0;
      for await (const c of resp.body) {
        size += c.length;
        if (size > 25 * MB) return { why: "over 25 MB" };
        chunks.push(Buffer.from(c));
      }
      const buf = Buffer.concat(chunks);
      if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") return { why: "it opened a web page, not the PDF" };
      return { buf };
    } catch (e) {
      return { why: e?.name === "AbortError" ? "the site was too slow" : "the download failed" };
    }
  }

  // ---------------- data extraction
  const outEx = (x) => (x ? { name: x.extractor_name, data: x.data, outcomes: x.outcomes, rob: x.rob, done: x.done, updatedAt: x.updated_at, mine: false } : null);
  // Included studies with where each one is in extraction.
  both("get", "/projects/:id/included", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    const st = settingsOf(p);
    const all = (await pool.query("SELECT id, title, authors, year, journal, doi, study_of FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'include' ORDER BY id", [p.id])).rows;
    const recs = all.filter((r) => !r.study_of); // package 3: one entry per study; linked reports are listed under it
    const ex = recs.length ? (await pool.query("SELECT record_id, extractor_kind, extractor_id, extractor_name, done, data, rob FROM review_extractions WHERE record_id = ANY($1)", [recs.map((r) => r.id)])).rows : [];
    const files = recs.length ? (await pool.query("SELECT record_id, count(*)::int AS n FROM review_files WHERE record_id = ANY($1) GROUP BY 1", [recs.map((r) => r.id)])).rows : [];
    res.json({
      mode: st.extractionMode,
      studies: recs.map((r) => {
        const mine = ex.filter((e) => String(e.record_id) === String(r.id));
        const people = mine.filter((e) => e.extractor_kind !== FINAL.kind);
        const fin = mine.find((e) => e.extractor_kind === FINAL.kind);
        const my = people.find((e) => e.extractor_kind === who.kind && e.extractor_id === who.id);
        return {
          id: Number(r.id),
          title: r.title,
          authors: r.authors,
          year: r.year,
          journal: r.journal,
          doi: r.doi,
          studyId: fin?.data?.study_id || my?.data?.study_id || people.find((e) => e.done)?.data?.study_id || null,
          mine: my ? (my.done ? "done" : "draft") : null,
          done: people.filter((e) => e.done).length,
          by: role === "lead" || st.extractionMode === "single" ? people.map((e) => ({ name: e.extractor_name, done: e.done })) : undefined,
          final: !!fin,
          files: files.find((f) => String(f.record_id) === String(r.id))?.n || 0,
          reports: all.filter((x) => String(x.study_of) === String(r.id)).map((x) => ({ id: Number(x.id), title: x.title, year: x.year })),
        };
      }),
    });
  });
  async function included(p, rid) {
    const r = (await pool.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2 AND duplicate_of IS NULL AND ft_decision = 'include'", [Number(rid) || 0, p.id])).rows[0];
    if (!r) throw bad(404, "This study isn't among the included studies.");
    if (r.study_of) throw bad(400, `This report is linked to record ${r.study_of} (the same study). Extract the study there.`);
    return r;
  }
  both("get", "/projects/:id/records/:rid/extraction", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    const st = settingsOf(p);
    const r = await included(p, req.params.rid);
    const rows = (await pool.query("SELECT * FROM review_extractions WHERE record_id = $1 ORDER BY updated_at", [r.id])).rows;
    const my = rows.find((e) => e.extractor_kind === who.kind && e.extractor_id === who.id);
    const fin = rows.find((e) => e.extractor_kind === FINAL.kind);
    // Others' extractions: leads always; everyone in single mode (one extractor per study) or once the study's final is set.
    const seeOthers = role === "lead" || st.extractionMode === "single" || !!fin;
    const others = seeOthers ? rows.filter((e) => e !== my && e.extractor_kind !== FINAL.kind).map(outEx) : [];
    const people = rows.filter((e) => e.extractor_kind !== FINAL.kind);
    const diff = role === "lead" && people.length >= 2 ? differences(people[0], people[1], st.fields) : [];
    res.json({ mine: my ? { ...outEx(my), mine: true } : null, others, final: outEx(fin), differences: diff, othersHidden: !seeOthers && people.length > (my ? 1 : 0) });
  });
  both("put", "/projects/:id/records/:rid/extraction", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const st = settingsOf(p);
    const r = await included(p, req.params.rid);
    if (st.extractionMode === "single") {
      const other = (await pool.query("SELECT extractor_name FROM review_extractions WHERE record_id = $1 AND extractor_kind <> $2 AND NOT (extractor_kind = $3 AND extractor_id = $4) LIMIT 1", [r.id, FINAL.kind, who.kind, who.id])).rows[0];
      if (other) throw bad(409, `${other.extractor_name} is already extracting this study (single extraction). Ask a lead to switch the review to double extraction if a second person should do it.`);
    }
    const x = cleanExtraction(req.body || {}, st.fields, st);
    await pool.query(
      `INSERT INTO review_extractions (record_id, review_id, extractor_kind, extractor_id, extractor_name, data, outcomes, rob, done, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
       ON CONFLICT (record_id, extractor_kind, extractor_id) DO UPDATE SET data = EXCLUDED.data, outcomes = EXCLUDED.outcomes, rob = EXCLUDED.rob, done = EXCLUDED.done, extractor_name = EXCLUDED.extractor_name, updated_at = now()`,
      [r.id, p.id, who.kind, who.id, who.name, x.data, JSON.stringify(x.outcomes), x.rob, !!req.body?.done]
    );
    res.json({ ok: true });
  });
  // A lead sets the final version (in double extraction): from one person's extraction, or their own edited copy.
  both("put", "/projects/:id/records/:rid/extraction/final", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    needLead(role);
    const st = settingsOf(p);
    const r = await included(p, req.params.rid);
    if (req.body?.clear) {
      await pool.query("DELETE FROM review_extractions WHERE record_id = $1 AND extractor_kind = $2", [r.id, FINAL.kind]);
      return res.json({ ok: true });
    }
    const x = cleanExtraction(req.body || {}, st.fields, st);
    await pool.query(
      `INSERT INTO review_extractions (record_id, review_id, extractor_kind, extractor_id, extractor_name, data, outcomes, rob, done, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true, now())
       ON CONFLICT (record_id, extractor_kind, extractor_id) DO UPDATE SET data = EXCLUDED.data, outcomes = EXCLUDED.outcomes, rob = EXCLUDED.rob, extractor_name = EXCLUDED.extractor_name, updated_at = now()`,
      [r.id, p.id, FINAL.kind, FINAL.id, `Final (${who.name})`, x.data, JSON.stringify(x.outcomes), x.rob]
    );
    res.json({ ok: true });
  });

  // The version of each included study that counts: the final one; in single extraction, the finished one.
  async function settled(p) {
    const st = settingsOf(p);
    const recs = (await pool.query("SELECT id, title, authors, year, journal, doi FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND ft_decision = 'include' AND study_of IS NULL ORDER BY id", [p.id])).rows;
    const ex = recs.length ? (await pool.query("SELECT * FROM review_extractions WHERE record_id = ANY($1) ORDER BY updated_at DESC", [recs.map((r) => r.id)])).rows : [];
    return {
      st,
      rows: recs.map((r) => {
        const mine = ex.filter((e) => String(e.record_id) === String(r.id));
        // double: the lead's final version. single: the most recent finished version (a person's, or data uploaded from Excel)
        const use = st.extractionMode === "single" ? mine.find((e) => e.extractor_kind === FINAL.kind || e.done) : mine.find((e) => e.extractor_kind === FINAL.kind);
        return { r, x: use || null, pending: !use };
      }),
    };
  }
  // Risk-of-bias table for the figures: one group per tool (a tool per study design), with per-outcome judgements.
  both("get", "/projects/:id/rob", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const { st, rows } = await settled(p);
    const tools = robToolsInUse(st);
    const label = (r, x) => x?.data?.study_id || `${(r.authors || "").split(/[;,]/)[0] || "Record " + r.id}${r.year ? " " + r.year : ""}`;
    const groups = tools.map((t) => ({ key: t.key, name: t.name, levels: t.levels, domains: t.domains, stars: t.stars, designs: t.designs, studies: [] }));
    for (const { r, x, pending } of rows) {
      const t = robToolFor(st, x?.data?.design);
      const g = groups.find((y) => y.key === t.key) || groups[0];
      const old = x?.rob?.tool && x.rob.tool !== t.key; // judged with another tool before the design or mapping changed
      g.studies.push({ id: Number(r.id), label: label(r, x), design: x?.data?.design || "", overall: old ? null : x?.rob?.overall || null, domains: old ? {} : x?.rob?.domains || {}, byOutcome: old ? {} : x?.rob?.byOutcome || {}, outcomes: [...new Set((x?.outcomes || []).map((o) => o.outcome))], pending, oldTool: old ? x.rob.tool : null });
    }
    res.json({ perOutcome: !!st.robPerOutcome, tools: groups,
      // kept for older screens
      tool: st.robTool, toolName: st.robToolName, levels: groups[0].levels, domains: groups[0].domains, studies: groups.flatMap((g) => g.studies) });
  });
  both("get", "/projects/:id/extraction-export", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const { st, rows } = await settled(p);
    const part = ["studies", "outcomes", "rob"].includes(req.query.part) ? req.query.part : "studies";
    let head;
    let lines;
    const base = (r, x) => [r.id, x?.data?.study_id || "", r.title, r.authors, r.year, r.journal, r.doi];
    if (part === "studies") {
      head = ["record", "study_id", "title", "authors", "year", "journal", "doi", ...st.fields.filter((f) => f.id !== "study_id").map((f) => f.label), "status"];
      lines = rows.map(({ r, x, pending }) => [...base(r, x), ...st.fields.filter((f) => f.id !== "study_id").map((f) => x?.data?.[f.id] ?? ""), pending ? "not final yet" : "final"]);
    } else if (part === "outcomes") {
      head = ["record", "study_id", "title", "authors", "year", "journal", "doi", "outcome", "timepoint", "measure", "unit", "intervention_mean", "intervention_sd", "intervention_n", "control_mean", "control_sd", "control_n", "intervention_events", "intervention_total", "control_events", "control_total", "notes"];
      lines = rows.flatMap(({ r, x }) => (x?.outcomes || []).map((o) => [...base(r, x), o.outcome, o.timepoint, o.measure, o.unit, o.i_mean, o.i_sd, o.i_n, o.c_mean, o.c_sd, o.c_n, o.i_events, o.i_total, o.c_events, o.c_total, o.notes]));
    } else {
      // one column per domain of every tool in use; a row per study, plus a row per outcome judged separately
      const doms = [...new Set(robToolsInUse(st).flatMap((t) => t.domains))];
      head = ["record", "study_id", "title", "authors", "year", "journal", "doi", "design", "tool", "outcome", ...doms, "overall", "note"];
      lines = rows.flatMap(({ r, x }) => {
        const t = robToolFor(st, x?.data?.design);
        const line = (outcome, j) => [...base(r, x), x?.data?.design || "", t.name, outcome, ...doms.map((d) => j?.domains?.[d] ?? ""), j?.overall || "", j?.note || ""];
        return [line("(whole study)", x?.rob), ...Object.entries(x?.rob?.byOutcome || {}).map(([o, j]) => line(o, j))];
      });
    }
    const csv = [head.map(csvCell).join(","), ...lines.map((l) => l.map(csvCell).join(","))].join("\r\n");
    const label = { studies: "study characteristics", outcomes: "outcome data", rob: "risk of bias" }[part];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - ${label}.csv"`);
    res.send("﻿" + csv);
  });
  return { settled }; // used by package 3 (harmonisation)
}
