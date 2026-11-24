// Jesse, a review workspace (2026-11-24), Tools > Jesse: systematic review screening. Package 1:
//  - a review with its question, eligibility criteria, exclusion reasons and highlight words
//  - the team (invitation codes; lead or reviewer); the creator is a lead
//  - import of references (the browser reads RIS, PubMed/MEDLINE, BibTeX or CSV files and sends the records in parts),
//    one source per file (database, register or other), with automatic duplicate removal (DOI, or title + year)
//  - title/abstract screening and full-text screening, by one or two reviewers per record, blind by default;
//    disagreements become conflicts that a lead resolves; full-text exclusions need a reason
//  - Cohen's kappa and agreement per stage, progress per reviewer, PRISMA 2020 flow counts, exports (CSV, RIS)
// Package 2 (routes in reviewMore.js): full-text PDFs, finding free full text, data extraction, risk-of-bias judgements.
// Open to all Varsitor staff and students unless the platform admin turns it off (tool lock "review").
import { Router } from "express";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { requireTool } from "../lib/toolLocks.js";
import { ensureReview } from "../lib/review/store.js";
import { doiKey, titleKey, findDuplicates, decide, kappa, kappaLabel, prisma, cleanFields, cleanRobSettings, DEFAULT_FIELDS } from "../lib/review/logic.js";
import { registerPackage2, dropFiles } from "./reviewMore.js";
import { registerPackage3 } from "./reviewHarmonise.js";
import { registerPackage4 } from "./reviewAnalysis.js";
import { registerRequests } from "./reviewRequests.js";
import { registerReport } from "./reviewReport.js";
import { registerBulk } from "./reviewBulk.js";
import { registerDups } from "./reviewDups.js";
import { runValidation } from "../lib/review/validation.js";
import { REVIEW_TYPES } from "../lib/review/checklists.js";
import { cleanDict } from "../lib/review/harmonise.js";

export const reviewRouter = Router();
reviewRouter.use("/staff/review", requireStaff, requireTool("review"));
reviewRouter.use("/student/review", requireStudent, requireTool("review"));
// Public: Jesse's statistical validation against metafor, run live (page /jesse/validation). No sign-in, no data.
let validationCache = null;
reviewRouter.get("/public/jesse/validation", (req, res) => {
  if (!validationCache || Date.now() - validationCache.at > 10 * 60 * 1000) validationCache = { at: Date.now(), body: runValidation() };
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json(validationCache.body);
});
const bad = (status, message) => Object.assign(new Error(message), { status });
const UUID = /^[0-9a-f-]{36}$/i;
const str = (x, n) => String(x ?? "").trim().slice(0, n);
const STAGES = ["ta", "ft"];
export const DEFAULT_REASONS = ["Wrong population", "Wrong intervention or exposure", "Wrong comparator", "Wrong outcomes", "Wrong study design", "Wrong setting", "No full data (abstract or protocol only)"];

function both(method, path, fn) {
  for (const kind of ["staff", "student"]) reviewRouter[method](`/${kind}/review${path}`, ah((req, res) => fn(req, res, kind)));
}
async function me(req, kind) {
  await ensureReview();
  const r =
    kind === "staff"
      ? await pool.query("SELECT id, full_name, institution_id FROM staff WHERE id = $1", [req.staff.staffId])
      : await pool.query("SELECT id, full_name, institution_id FROM students WHERE id = $1", [req.student.studentId]);
  if (!r.rows[0]) throw bad(401, "Sign in required.");
  return { kind, id: r.rows[0].id, name: r.rows[0].full_name, institutionId: r.rows[0].institution_id };
}
// The review and the person's role in it: "lead" (the creator, or invited as lead) or "reviewer".
async function access(id, who) {
  if (!UUID.test(id || "")) throw bad(404, "This review wasn't found.");
  const p = (await pool.query("SELECT * FROM review_projects WHERE id = $1", [id])).rows[0];
  if (!p) throw bad(404, "This review wasn't found.");
  if (p.owner_kind === who.kind && p.owner_id === who.id) return { p, role: "lead", owner: true };
  const m = (await pool.query("SELECT role FROM review_team WHERE review_id = $1 AND member_kind = $2 AND member_id = $3 AND revoked_at IS NULL", [id, who.kind, who.id])).rows[0];
  if (!m) throw bad(404, "This review wasn't found.");
  return { p, role: m.role, owner: false };
}
const needLead = (role) => {
  if (role !== "lead") throw bad(403, "Only a review lead can do this.");
};
const code = () => {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.randomBytes(8);
  return `REV-${[...b.subarray(0, 4)].map((x) => A[x % 32]).join("")}-${[...b.subarray(4)].map((x) => A[x % 32]).join("")}`;
};

function cleanSettings(b = {}, old = {}) {
  const list = (x, n, m) => [...new Set((Array.isArray(x) ? x : []).map((s) => str(s, m)).filter(Boolean))].slice(0, n);
  return {
    reviewersPerRecord: [1, 2].includes(Number(b.reviewersPerRecord)) ? Number(b.reviewersPerRecord) : old.reviewersPerRecord || 2,
    blind: b.blind === undefined ? (old.blind ?? true) : !!b.blind,
    include: b.include === undefined ? old.include || "" : str(b.include, 4000),
    exclude: b.exclude === undefined ? old.exclude || "" : str(b.exclude, 4000),
    reasons: b.reasons === undefined ? old.reasons || DEFAULT_REASONS : list(b.reasons, 30, 80),
    highlightInclude: b.highlightInclude === undefined ? old.highlightInclude || [] : list(b.highlightInclude, 60, 40),
    highlightExclude: b.highlightExclude === undefined ? old.highlightExclude || [] : list(b.highlightExclude, 60, 40),
    // package 2: data extraction form and risk-of-bias tool
    extractionMode: ["single", "double"].includes(b.extractionMode) ? b.extractionMode : old.extractionMode || "single",
    fields: b.fields === undefined ? (old.fields ? cleanFields(old.fields) : DEFAULT_FIELDS) : cleanFields(b.fields),
    ...cleanRobSettings(b, old),
    // package 3: outcome dictionary (reference definitions, crosswalks, units) and time windows
    harmonise: b.harmonise === undefined ? cleanDict(old.harmonise || {}) : cleanDict(b.harmonise),
    // package 5: review type (decides the reporting checklist, certainty approach and which tabs show)
    reviewType: REVIEW_TYPES[b.reviewType] ? b.reviewType : REVIEW_TYPES[old.reviewType] ? old.reviewType : "intervention",
  };
}
const outProject = (p, role, extra = {}) => ({
  id: p.id,
  title: p.title,
  question: p.question,
  settings: cleanSettings(p.settings || {}, p.settings || {}),
  ownerName: p.owner_name,
  createdAt: p.created_at,
  role,
  ...extra,
});
const outRecord = (r) => ({
  id: Number(r.id),
  title: r.title,
  abstract: r.abstract,
  authors: r.authors,
  year: r.year,
  journal: r.journal,
  volume: r.volume,
  issue: r.issue,
  pages: r.pages,
  doi: r.doi,
  pmid: r.pmid,
  url: r.url,
  keywords: r.keywords,
  source: r.source_name,
  duplicateOf: r.duplicate_of ? Number(r.duplicate_of) : null,
  ta: r.ta_decision,
  ft: r.ft_decision,
  ftReason: r.ft_reason,
});

// ---------------- reviews
both("get", "/projects", async (req, res, kind) => {
  const who = await me(req, kind);
  const r = await pool.query(
    `SELECT p.*, CASE WHEN p.owner_kind = $1 AND p.owner_id = $2 THEN 'lead' ELSE m.role END AS my_role,
            (SELECT count(*) FROM review_records x WHERE x.review_id = p.id AND x.duplicate_of IS NULL)::int AS records
       FROM review_projects p
       LEFT JOIN review_team m ON m.review_id = p.id AND m.member_kind = $1 AND m.member_id = $2 AND m.revoked_at IS NULL
      WHERE (p.owner_kind = $1 AND p.owner_id = $2) OR m.id IS NOT NULL
      ORDER BY p.updated_at DESC`,
    [who.kind, who.id]
  );
  res.json({ projects: r.rows.map((p) => outProject(p, p.my_role, { records: p.records })) });
});
both("post", "/projects", async (req, res, kind) => {
  const who = await me(req, kind);
  const title = str(req.body?.title, 300);
  if (!title) throw bad(400, "Give the review a title.");
  const p = (
    await pool.query("INSERT INTO review_projects (owner_kind, owner_id, owner_name, institution_id, title, question, settings) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *", [
      who.kind,
      who.id,
      who.name,
      who.institutionId,
      title,
      str(req.body?.question, 2000) || null,
      cleanSettings(req.body?.settings || {}),
    ])
  ).rows[0];
  res.json(outProject(p, "lead", { owner: true }));
});
both("get", "/projects/:id", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role, owner } = await access(req.params.id, who);
  res.json(outProject(p, role, { owner }));
});
both("put", "/projects/:id", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role, owner } = await access(req.params.id, who);
  needLead(role);
  const settings = cleanSettings(req.body?.settings || {}, p.settings || {});
  const title = str(req.body?.title, 300) || p.title;
  const question = req.body?.question === undefined ? p.question : str(req.body.question, 2000) || null;
  const u = (await pool.query("UPDATE review_projects SET title = $2, question = $3, settings = $4, updated_at = now() WHERE id = $1 RETURNING *", [p.id, title, question, settings])).rows[0];
  if (settings.reviewersPerRecord !== (p.settings?.reviewersPerRecord || 2)) await recomputeAll(p.id, settings.reviewersPerRecord);
  res.json(outProject(u, role, { owner }));
});
both("delete", "/projects/:id", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, owner } = await access(req.params.id, who);
  if (!owner) throw bad(403, "Only the person who created the review can delete it.");
  if (str(req.body?.confirm, 300) !== p.title) throw bad(400, "Type the review's title exactly to confirm.");
  await dropFiles("review_id = $1", [p.id]);
  await pool.query("DELETE FROM review_projects WHERE id = $1", [p.id]);
  res.json({ ok: true });
});

// ---------------- team
both("post", "/join", async (req, res, kind) => {
  const who = await me(req, kind);
  const c = String(req.body?.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const m = (await pool.query("SELECT * FROM review_team WHERE invite_code = $1 AND revoked_at IS NULL", [c])).rows[0];
  if (!m) throw bad(404, "This invitation code isn't valid. Check it with the review lead.");
  if (m.member_id && !(m.member_kind === who.kind && m.member_id === who.id)) throw bad(400, "This invitation has already been used by someone else. Ask for a new one.");
  const p = (await pool.query("SELECT * FROM review_projects WHERE id = $1", [m.review_id])).rows[0];
  if (p.owner_kind === who.kind && p.owner_id === who.id) throw bad(400, "You created this review, so you're already its lead.");
  const dup = (await pool.query("SELECT 1 FROM review_team WHERE review_id = $1 AND member_kind = $2 AND member_id = $3 AND revoked_at IS NULL AND id <> $4", [p.id, who.kind, who.id, m.id])).rows[0];
  if (dup) throw bad(400, "You're already on this review's team.");
  await pool.query("UPDATE review_team SET member_kind = $1, member_id = $2, member_name = $3, joined_at = coalesce(joined_at, now()) WHERE id = $4", [who.kind, who.id, who.name, m.id]);
  res.json({ reviewId: p.id, role: m.role });
});
both("get", "/projects/:id/team", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  const r = await pool.query("SELECT id, role, invite_code, note, member_name, joined_at, revoked_at, created_at FROM review_team WHERE review_id = $1 ORDER BY created_at", [p.id]);
  res.json({
    owner: { name: p.owner_name, role: "lead" },
    team: r.rows.filter((m) => role === "lead" || (m.joined_at && !m.revoked_at)).map((m) => ({ ...m, invite_code: role === "lead" && !m.joined_at && !m.revoked_at ? m.invite_code : null })),
  });
});
both("post", "/projects/:id/team", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  const r0 = req.body?.role === "lead" ? "lead" : "reviewer";
  const m = (await pool.query("INSERT INTO review_team (review_id, role, invite_code, note) VALUES ($1,$2,$3,$4) RETURNING *", [p.id, r0, code(), str(req.body?.note, 120) || null])).rows[0];
  res.json({ id: m.id, code: m.invite_code });
});
both("post", "/projects/:id/team/:mid/revoke", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  if (!UUID.test(req.params.mid)) throw bad(404, "Not found.");
  const m = (await pool.query("UPDATE review_team SET revoked_at = now() WHERE id = $1 AND review_id = $2 AND revoked_at IS NULL RETURNING id", [req.params.mid, p.id])).rows[0];
  if (!m) throw bad(404, "Not found.");
  res.json({ ok: true });
});

// ---------------- import
const year = (x) => {
  const m = /(1[89]\d\d|20\d\d|2100)/.exec(String(x ?? ""));
  return m ? Number(m[1]) : null;
};
function cleanRecord(r) {
  const authors = Array.isArray(r?.authors) ? r.authors.map((a) => str(a, 200)).filter(Boolean).slice(0, 200).join("; ") : str(r?.authors, 6000);
  const rec = {
    title: str(r?.title, 1500) || null,
    abstract: str(r?.abstract, 12000) || null,
    authors: authors || null,
    year: year(r?.year),
    journal: str(r?.journal, 500) || null,
    volume: str(r?.volume, 40) || null,
    issue: str(r?.issue, 40) || null,
    pages: str(r?.pages, 60) || null,
    doi: str(r?.doi, 300) || null,
    pmid: str(r?.pmid, 30).replace(/\D/g, "") || null,
    url: str(r?.url, 1000) || null,
    keywords: (Array.isArray(r?.keywords) ? r.keywords.map((k) => str(k, 100)).join("; ") : str(r?.keywords, 3000)) || null,
  };
  rec.doiKey = doiKey(rec.doi);
  rec.titleKey = titleKey(rec.title);
  return rec;
}
const COLS = ["review_id", "source_id", "import_pos", "title", "abstract", "authors", "year", "journal", "volume", "issue", "pages", "doi", "pmid", "url", "keywords", "doi_key", "title_key", "duplicate_of"];
async function insertRows(client, rows) {
  if (!rows.length) return [];
  const vals = [];
  const ph = rows.map((r, i) => `(${COLS.map((_, j) => `$${i * COLS.length + j + 1}`).join(",")})`);
  for (const r of rows) vals.push(...COLS.map((c) => r[c]));
  return (await client.query(`INSERT INTO review_records (${COLS.join(",")}) VALUES ${ph.join(",")} RETURNING id, import_pos`, vals)).rows;
}
both("post", "/projects/:id/import", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  const recs = (Array.isArray(req.body?.records) ? req.body.records : []).slice(0, 1000).map(cleanRecord);
  const offset = Math.max(0, Math.round(Number(req.body?.offset) || 0));
  const usable = recs.filter((r) => r.title || r.abstract);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM review_projects WHERE id = $1 FOR UPDATE", [p.id]); // one import at a time per review, so duplicates are found reliably
    let sourceId = req.body?.sourceId;
    if (sourceId) {
      if (!UUID.test(sourceId) || !(await c.query("SELECT 1 FROM review_sources WHERE id = $1 AND review_id = $2", [sourceId, p.id])).rows[0]) throw bad(404, "That source wasn't found.");
    } else {
      const s = req.body?.source || {};
      const name = str(s.name, 120);
      if (!name) throw bad(400, "Name the source (e.g. PubMed, Scopus, AJOL).");
      const searched = /^\d{4}-\d{2}-\d{2}$/.test(String(s.searchedOn || "")) ? s.searchedOn : null;
      sourceId = (await c.query("INSERT INTO review_sources (review_id, name, kind, filename, searched_on, added_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [p.id, name, ["database", "register", "other"].includes(s.kind) ? s.kind : "database", str(s.filename, 200) || null, searched, who.name])).rows[0].id;
    }
    const doiKeys = [...new Set(usable.map((r) => r.doiKey).filter(Boolean))];
    const titleKeys = [...new Set(usable.map((r) => r.titleKey).filter(Boolean))];
    const existing = (doiKeys.length || titleKeys.length)
      ? (await c.query("SELECT id, doi_key AS \"doiKey\", title_key AS \"titleKey\", year FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND (doi_key = ANY($2) OR title_key = ANY($3))", [p.id, doiKeys, titleKeys])).rows
      : [];
    const refs = findDuplicates(usable, existing);
    const row = (r, i, dupOf) => ({ review_id: p.id, source_id: sourceId, import_pos: offset + i, title: r.title, abstract: r.abstract, authors: r.authors, year: r.year, journal: r.journal, volume: r.volume, issue: r.issue, pages: r.pages, doi: r.doi, pmid: r.pmid, url: r.url, keywords: r.keywords, doi_key: r.doiKey, title_key: r.titleKey, duplicate_of: dupOf });
    const firsts = [];
    usable.forEach((r, i) => refs[i] === null && firsts.push(row(r, i, null)));
    const posToId = new Map();
    for (let k = 0; k < firsts.length; k += 300) for (const x of await insertRows(c, firsts.slice(k, k + 300))) posToId.set(x.import_pos, x.id);
    const dups = [];
    usable.forEach((r, i) => {
      const ref = refs[i];
      if (ref) dups.push(row(r, i, ref.existingId ?? posToId.get(offset + ref.batchIndex)));
    });
    for (let k = 0; k < dups.length; k += 300) await insertRows(c, dups.slice(k, k + 300));
    await c.query("UPDATE review_sources SET count = count + $2 WHERE id = $1", [sourceId, usable.length]);
    await c.query("UPDATE review_projects SET updated_at = now() WHERE id = $1", [p.id]);
    await c.query("COMMIT");
    res.json({ sourceId, added: usable.length, duplicates: dups.length, skipped: recs.length - usable.length });
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
});
both("get", "/projects/:id/sources", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p } = await access(req.params.id, who);
  const r = await pool.query(
    `SELECT s.*, (SELECT count(*) FROM review_records x WHERE x.source_id = s.id AND x.duplicate_of IS NOT NULL)::int AS dups
       FROM review_sources s WHERE s.review_id = $1 ORDER BY s.created_at`,
    [p.id]
  );
  res.json({ sources: r.rows.map((s) => ({ id: s.id, name: s.name, kind: s.kind, filename: s.filename, searchedOn: s.searched_on, count: s.count, duplicates: s.dups, addedBy: s.added_by, createdAt: s.created_at })) });
});
// Remove a source and its records (e.g. the wrong file was imported). Records from other sources that were marked as
// duplicates of these become unique again and go back for duplicate checking on the next import.
both("delete", "/projects/:id/sources/:sid", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  if (!UUID.test(req.params.sid)) throw bad(404, "Not found.");
  if ((await pool.query("SELECT 1 FROM review_sources WHERE id = $1 AND review_id = $2", [req.params.sid, p.id])).rows[0]) await dropFiles("record_id IN (SELECT id FROM review_records WHERE source_id = $1)", [req.params.sid]);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const s = (await c.query("SELECT id FROM review_sources WHERE id = $1 AND review_id = $2", [req.params.sid, p.id])).rows[0];
    if (!s) throw bad(404, "Not found.");
    // A record elsewhere that duplicated one of these: promote the earliest such record to be the kept one.
    const orphans = (await c.query("SELECT id, duplicate_of FROM review_records WHERE review_id = $1 AND source_id <> $2 AND duplicate_of IN (SELECT id FROM review_records WHERE source_id = $2) ORDER BY id", [p.id, s.id])).rows;
    const promoted = new Map();
    for (const o of orphans) {
      const k = String(o.duplicate_of);
      if (!promoted.has(k)) {
        promoted.set(k, o.id);
        await c.query("UPDATE review_records SET duplicate_of = NULL WHERE id = $1", [o.id]);
      } else await c.query("UPDATE review_records SET duplicate_of = $2 WHERE id = $1", [o.id, promoted.get(k)]);
    }
    await c.query("DELETE FROM review_records WHERE source_id = $1", [s.id]);
    await c.query("DELETE FROM review_sources WHERE id = $1", [s.id]);
    await c.query("COMMIT");
    res.json({ ok: true });
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
});

// ---------------- screening
const stageOf = (x) => (STAGES.includes(x) ? x : "ta");
const needed = (p) => (p.settings?.reviewersPerRecord === 1 ? 1 : 2);
// Work out the record's decision at a stage from its votes (unless a lead already resolved it).
async function recompute(client, recordId, stage, need) {
  const col = stage === "ta" ? "ta" : "ft";
  const r = (await client.query(`SELECT ${col}_resolved_by AS resolved, ft_decision FROM review_records WHERE id = $1`, [recordId])).rows[0];
  if (!r || r.resolved) return;
  if (stage === "ft" && r.ft_decision === "not_retrieved") return;
  const votes = (await client.query("SELECT vote, reason FROM review_votes WHERE record_id = $1 AND stage = $2 ORDER BY at", [recordId, stage])).rows;
  const d = decide(votes, need, stage);
  if (stage === "ta") await client.query("UPDATE review_records SET ta_decision = $2 WHERE id = $1", [recordId, d.decision]);
  else await client.query("UPDATE review_records SET ft_decision = $2, ft_reason = $3 WHERE id = $1", [recordId, d.decision, d.decision === "exclude" ? d.reason : null]);
}
async function recomputeAll(reviewId, need) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    for (const stage of STAGES) {
      const col = stage === "ta" ? "ta" : "ft";
      const ids = (await c.query(`SELECT DISTINCT v.record_id FROM review_votes v JOIN review_records r ON r.id = v.record_id WHERE v.review_id = $1 AND v.stage = $2 AND r.${col}_resolved_by IS NULL`, [reviewId, stage])).rows;
      for (const x of ids) await recompute(c, x.record_id, stage, need);
    }
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
// Records waiting for this person at a stage: not decided, not in conflict, fewer votes than needed, not voted by them.
function queueSql(stage) {
  const col = stage === "ta" ? "ta" : "ft";
  const inStage = stage === "ta" ? "TRUE" : "r.ta_decision = 'include' AND (r.ft_decision IS NULL OR r.ft_decision <> 'not_retrieved')";
  return `FROM review_records r
          WHERE r.review_id = $1 AND r.duplicate_of IS NULL AND ${inStage}
            AND r.${col}_decision IS NULL AND r.${col}_resolved_by IS NULL
            AND NOT EXISTS (SELECT 1 FROM review_votes v WHERE v.record_id = r.id AND v.stage = $2 AND v.voter_kind = $3 AND v.voter_id = $4)
            AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = $2) < $5`;
}
both("get", "/projects/:id/next", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p } = await access(req.params.id, who);
  const stage = stageOf(req.query.stage);
  const args = [p.id, stage, who.kind, who.id, needed(p)];
  const first = Number.isSafeInteger(Number(req.query.first)) ? Number(req.query.first) : 0; // after Undo: that record comes back first
  const recs = (await pool.query(`SELECT r.*, (SELECT name FROM review_sources s WHERE s.id = r.source_id) AS source_name ${queueSql(stage)} ORDER BY (r.id = $6::bigint) DESC, r.id LIMIT 10`, [...args, first])).rows;
  const left = (await pool.query(`SELECT count(*)::int AS n ${queueSql(stage)}`, args)).rows[0].n;
  const mine = (await pool.query("SELECT count(*)::int AS n FROM review_votes WHERE review_id = $1 AND stage = $2 AND voter_kind = $3 AND voter_id = $4", [p.id, stage, who.kind, who.id])).rows[0].n;
  res.json({ records: recs.map(outRecord), left, mine });
});
both("post", "/projects/:id/records/:rid/vote", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p } = await access(req.params.id, who);
  const stage = stageOf(req.body?.stage);
  const vote = ["include", "exclude", "maybe"].includes(req.body?.vote) ? req.body.vote : null;
  if (!vote) throw bad(400, "Choose include, exclude or maybe.");
  if (stage === "ft" && vote === "maybe") throw bad(400, "At full text, decide include or exclude.");
  const reasons = cleanSettings(p.settings || {}, p.settings || {}).reasons;
  const reason = stage === "ft" && vote === "exclude" ? str(req.body?.reason, 80) : null;
  if (stage === "ft" && vote === "exclude" && !reasons.includes(reason)) throw bad(400, "Choose the reason for excluding this report.");
  const rid = Number(req.params.rid);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = (await c.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2 FOR UPDATE", [rid, p.id])).rows[0];
    if (!r || r.duplicate_of) throw bad(404, "This record wasn't found.");
    if (stage === "ft" && r.ta_decision !== "include") throw bad(400, "This record isn't at the full-text stage.");
    if ((stage === "ta" ? r.ta_resolved_by : r.ft_resolved_by)) throw bad(400, "A review lead has already decided this record.");
    await c.query(
      `INSERT INTO review_votes (record_id, review_id, stage, voter_kind, voter_id, voter_name, vote, reason, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (record_id, stage, voter_kind, voter_id) DO UPDATE SET vote = EXCLUDED.vote, reason = EXCLUDED.reason, note = EXCLUDED.note, at = now()`,
      [rid, p.id, stage, who.kind, who.id, who.name, vote, reason, str(req.body?.note, 500) || null]
    );
    await recompute(c, rid, stage, needed(p));
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  res.json({ ok: true });
});
// Take back my most recent vote at a stage (if a lead hasn't resolved that record yet).
both("post", "/projects/:id/undo", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p } = await access(req.params.id, who);
  const stage = stageOf(req.body?.stage);
  const col = stage === "ta" ? "ta" : "ft";
  const v = (await pool.query(`SELECT v.record_id FROM review_votes v JOIN review_records r ON r.id = v.record_id WHERE v.review_id = $1 AND v.stage = $2 AND v.voter_kind = $3 AND v.voter_id = $4 AND r.${col}_resolved_by IS NULL ORDER BY v.at DESC LIMIT 1`, [p.id, stage, who.kind, who.id])).rows[0];
  if (!v) throw bad(400, "There's no vote of yours to undo here.");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM review_votes WHERE record_id = $1 AND stage = $2 AND voter_kind = $3 AND voter_id = $4", [v.record_id, stage, who.kind, who.id]);
    await recompute(c, v.record_id, stage, needed(p));
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  res.json({ ok: true, recordId: Number(v.record_id) });
});
// Disagreements a lead must resolve.
both("get", "/projects/:id/conflicts", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  const stage = stageOf(req.query.stage);
  const col = stage === "ta" ? "ta" : "ft";
  const inStage = stage === "ta" ? "TRUE" : "r.ta_decision = 'include'";
  const recs = (
    await pool.query(
      `SELECT r.*, (SELECT name FROM review_sources s WHERE s.id = r.source_id) AS source_name
         FROM review_records r
        WHERE r.review_id = $1 AND r.duplicate_of IS NULL AND ${inStage} AND r.${col}_decision IS NULL AND r.${col}_resolved_by IS NULL
          AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = $2) >= $3
        ORDER BY r.id LIMIT 200`,
      [p.id, stage, needed(p)]
    )
  ).rows;
  const votes = recs.length ? (await pool.query("SELECT record_id, voter_name, vote, reason, note FROM review_votes WHERE stage = $1 AND record_id = ANY($2) ORDER BY at", [stage, recs.map((r) => r.id)])).rows : [];
  res.json({ records: recs.map((r) => ({ ...outRecord(r), votes: votes.filter((v) => String(v.record_id) === String(r.id)).map((v) => ({ name: v.voter_name, vote: v.vote, reason: v.reason, note: v.note })) })) });
});
// A lead decides a record (resolves a conflict, or overrides). decision "undo" removes a lead's decision.
both("post", "/projects/:id/records/:rid/resolve", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  const stage = stageOf(req.body?.stage);
  const d = req.body?.decision;
  const ok = stage === "ta" ? ["include", "exclude", "undo"] : ["include", "exclude", "not_retrieved", "undo"];
  if (!ok.includes(d)) throw bad(400, "Choose a decision.");
  const reasons = cleanSettings(p.settings || {}, p.settings || {}).reasons;
  const reason = stage === "ft" && d === "exclude" ? str(req.body?.reason, 80) : null;
  if (stage === "ft" && d === "exclude" && !reasons.includes(reason)) throw bad(400, "Choose the reason for excluding this report.");
  const rid = Number(req.params.rid);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = (await c.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2 AND duplicate_of IS NULL FOR UPDATE", [rid, p.id])).rows[0];
    if (!r) throw bad(404, "This record wasn't found.");
    if (stage === "ft" && r.ta_decision !== "include") throw bad(400, "This record isn't at the full-text stage.");
    if (d === "undo") {
      if (stage === "ta") await c.query("UPDATE review_records SET ta_resolved_by = NULL, ta_decision = NULL WHERE id = $1", [rid]);
      else await c.query("UPDATE review_records SET ft_resolved_by = NULL, ft_decision = NULL, ft_reason = NULL WHERE id = $1", [rid]);
      await recompute(c, rid, stage, needed(p));
    } else if (stage === "ta") await c.query("UPDATE review_records SET ta_decision = $2, ta_resolved_by = $3 WHERE id = $1", [rid, d, who.name]);
    else await c.query("UPDATE review_records SET ft_decision = $2, ft_reason = $3, ft_resolved_by = $4 WHERE id = $1", [rid, d, reason, who.name]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  res.json({ ok: true });
});

// ---------------- records
const FILTERS = {
  all: "r.duplicate_of IS NULL",
  duplicates: "r.duplicate_of IS NOT NULL",
  ta_pending: "r.duplicate_of IS NULL AND r.ta_decision IS NULL",
  ta_excluded: "r.duplicate_of IS NULL AND r.ta_decision = 'exclude'",
  fulltext: "r.duplicate_of IS NULL AND r.ta_decision = 'include'",
  ft_pending: "r.duplicate_of IS NULL AND r.ta_decision = 'include' AND r.ft_decision IS NULL",
  ft_excluded: "r.duplicate_of IS NULL AND r.ft_decision = 'exclude'",
  not_retrieved: "r.duplicate_of IS NULL AND r.ft_decision = 'not_retrieved'",
  included: "r.duplicate_of IS NULL AND r.ft_decision = 'include'",
};
both("get", "/projects/:id/records", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  const f = FILTERS[req.query.filter] ? req.query.filter : "all";
  const q = str(req.query.q, 100);
  const page = Math.max(0, Math.round(Number(req.query.page) || 0));
  const args = [p.id];
  let where = `r.review_id = $1 AND ${FILTERS[f]}`;
  if (q) {
    args.push(`%${q.replace(/[%_\\]/g, (m) => "\\" + m)}%`);
    where += ` AND (r.title ILIKE $2 OR r.authors ILIKE $2 OR r.doi ILIKE $2 OR r.abstract ILIKE $2)`;
  }
  const total = (await pool.query(`SELECT count(*)::int AS n FROM review_records r WHERE ${where}`, args)).rows[0].n;
  const rows = (await pool.query(`SELECT r.*, (SELECT name FROM review_sources s WHERE s.id = r.source_id) AS source_name FROM review_records r WHERE ${where} ORDER BY r.id LIMIT 50 OFFSET ${page * 50}`, args)).rows;
  // Votes: everyone sees their own; leads (or anyone, when the review isn't blind) see all.
  const open = role === "lead" || p.settings?.blind === false;
  const votes = rows.length ? (await pool.query(`SELECT record_id, stage, voter_name, vote, reason, voter_kind, voter_id FROM review_votes WHERE record_id = ANY($1) ORDER BY at`, [rows.map((r) => r.id)])).rows : [];
  res.json({
    total,
    page,
    records: rows.map((r) => ({
      ...outRecord(r),
      votes: votes.filter((v) => String(v.record_id) === String(r.id) && (open || (v.voter_kind === who.kind && v.voter_id === who.id))).map((v) => ({ stage: v.stage, name: v.voter_name, vote: v.vote, reason: v.reason })),
    })),
  });
});
// A lead says an automatically found duplicate is in fact a separate study (or marks a missed one by its record number).
both("post", "/projects/:id/records/:rid/duplicate", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p, role } = await access(req.params.id, who);
  needLead(role);
  const rid = Number(req.params.rid);
  const r = (await pool.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2", [rid, p.id])).rows[0];
  if (!r) throw bad(404, "This record wasn't found.");
  const of = req.body?.of == null ? null : Number(req.body.of);
  if (of === null) {
    await pool.query("UPDATE review_records SET duplicate_of = NULL, dup_checked = true WHERE id = $1", [rid]);
  } else {
    if (of === rid) throw bad(400, "A record can't be a duplicate of itself.");
    const k = (await pool.query("SELECT id FROM review_records WHERE id = $1 AND review_id = $2 AND duplicate_of IS NULL", [of, p.id])).rows[0];
    if (!k) throw bad(400, `Record ${of} wasn't found among the kept records.`);
    const votes = (await pool.query("SELECT 1 FROM review_votes WHERE record_id = $1 LIMIT 1", [rid])).rows[0];
    if (votes) throw bad(400, "This record already has screening votes. Exclude it at screening instead.");
    await pool.query("UPDATE review_records SET duplicate_of = $2, dup_checked = true WHERE id = $1", [rid, of]);
    await pool.query("UPDATE review_records SET duplicate_of = $2 WHERE duplicate_of = $1 AND review_id = $3", [rid, of, p.id]); // its own duplicates follow it
  }
  res.json({ ok: true });
});

// ---------------- progress, agreement and PRISMA
async function counts(p) {
  const q = (sql, a = [p.id]) => pool.query(sql, a).then((r) => r.rows);
  const [c] = await q(`SELECT
      count(*) FILTER (WHERE duplicate_of IS NOT NULL)::int AS duplicates,
      count(*) FILTER (WHERE duplicate_of IS NULL)::int AS screened,
      count(*) FILTER (WHERE duplicate_of IS NULL AND ta_decision = 'exclude')::int AS ta_excluded,
      count(*) FILTER (WHERE duplicate_of IS NULL AND ta_decision = 'include')::int AS sought,
      count(*) FILTER (WHERE duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'not_retrieved')::int AS not_retrieved,
      count(*) FILTER (WHERE duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'include' AND study_of IS NULL)::int AS included,
      count(*) FILTER (WHERE duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'include')::int AS included_reports
    FROM review_records WHERE review_id = $1`);
  const reasons = await q("SELECT coalesce(ft_reason, 'Reason not recorded') AS reason, count(*)::int AS n FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'exclude' GROUP BY 1 ORDER BY 2 DESC");
  const sources = await q("SELECT name, kind, count FROM review_sources WHERE review_id = $1 ORDER BY created_at");
  return prisma(sources, {
    duplicates: c.duplicates,
    screened: c.screened,
    taExcluded: c.ta_excluded,
    sought: c.sought,
    notRetrieved: c.not_retrieved,
    assessed: c.sought - c.not_retrieved,
    ftExcludedByReason: Object.fromEntries(reasons.map((r) => [r.reason, r.n])),
    included: c.included,
    includedReports: c.included_reports,
  });
}
both("get", "/projects/:id/stats", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p } = await access(req.params.id, who);
  const flow = await counts(p);
  const agreement = {};
  const reviewers = {};
  for (const stage of STAGES) {
    const votes = (await pool.query("SELECT record_id, voter_kind, voter_id, voter_name, vote FROM review_votes WHERE review_id = $1 AND stage = $2 ORDER BY record_id, at", [p.id, stage])).rows;
    const byRec = new Map();
    for (const v of votes) {
      const l = byRec.get(String(v.record_id)) || [];
      l.push(v);
      byRec.set(String(v.record_id), l);
      const k = `${v.voter_kind}:${v.voter_id}`;
      reviewers[k] = reviewers[k] || { name: v.voter_name, ta: 0, ft: 0 };
      reviewers[k][stage]++;
    }
    const side = (x) => (x === "exclude" ? "exclude" : "include");
    const pairs = [];
    const perPair = new Map();
    for (const l of byRec.values()) {
      if (l.length < 2) continue;
      const [a, b] = l;
      pairs.push([side(a.vote), side(b.vote)]);
      const names = [a.voter_name, b.voter_name].sort();
      const key = names.join(" & ");
      const arr = perPair.get(key) || [];
      arr.push([side(a.vote), side(b.vote)]);
      perPair.set(key, arr);
    }
    const k = kappa(pairs);
    const conflicts = (
      await pool.query(
        `SELECT count(*)::int AS n FROM review_records r WHERE r.review_id = $1 AND r.duplicate_of IS NULL AND ${stage === "ta" ? "TRUE" : "r.ta_decision = 'include'"}
           AND r.${stage}_decision IS NULL AND r.${stage}_resolved_by IS NULL AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = $2) >= $3`,
        [p.id, stage, needed(p)]
      )
    ).rows[0].n;
    agreement[stage] = { ...k, label: kappaLabel(k.kappa), conflicts, pairs: [...perPair.entries()].map(([names, arr]) => ({ names, ...kappa(arr) })) };
  }
  res.json({ flow, agreement, reviewers: Object.values(reviewers), reviewersPerRecord: needed(p) });
});

// ---------------- exports
const csvCell = (x) => {
  if (typeof x === "number") return Number.isFinite(x) ? String(x) : ""; // numbers as they are (a minus sign is not a formula)
  const s = x == null ? "" : String(x);
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; // stop spreadsheet formulas
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const fileName = (s) => String(s || "review").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "review";
both("get", "/projects/:id/export", async (req, res, kind) => {
  const who = await me(req, kind);
  const { p } = await access(req.params.id, who);
  const set = ["included", "fulltext", "all", "duplicates"].includes(req.query.set) ? req.query.set : "included";
  const where = { included: FILTERS.included, fulltext: FILTERS.fulltext, all: FILTERS.all, duplicates: FILTERS.duplicates }[set];
  const rows = (await pool.query(`SELECT r.*, (SELECT name FROM review_sources s WHERE s.id = r.source_id) AS source_name FROM review_records r WHERE r.review_id = $1 AND ${where} ORDER BY r.id`, [p.id])).rows;
  const label = { included: "included studies", fulltext: "full-text stage", all: "all records", duplicates: "duplicates removed" }[set];
  if (req.query.format === "ris") {
    const lines = [];
    for (const r of rows) {
      lines.push("TY  - JOUR");
      if (r.title) lines.push(`TI  - ${r.title}`);
      for (const a of (r.authors || "").split(/;\s*/).filter(Boolean)) lines.push(`AU  - ${a}`);
      if (r.year) lines.push(`PY  - ${r.year}`);
      if (r.journal) lines.push(`JO  - ${r.journal}`);
      if (r.volume) lines.push(`VL  - ${r.volume}`);
      if (r.issue) lines.push(`IS  - ${r.issue}`);
      if (r.pages) lines.push(`SP  - ${r.pages}`);
      if (r.doi) lines.push(`DO  - ${r.doi}`);
      if (r.pmid) lines.push(`AN  - ${r.pmid}`);
      if (r.url) lines.push(`UR  - ${r.url}`);
      if (r.abstract) lines.push(`AB  - ${r.abstract.replace(/\r?\n/g, " ")}`);
      for (const k of (r.keywords || "").split(/;\s*/).filter(Boolean)) lines.push(`KW  - ${k}`);
      lines.push("ER  - ", "");
    }
    res.setHeader("Content-Type", "application/x-research-info-systems; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - ${label}.ris"`);
    return res.send(lines.join("\r\n"));
  }
  const head = ["record", "title", "authors", "year", "journal", "volume", "issue", "pages", "doi", "pmid", "source", "title_abstract", "full_text", "full_text_exclusion_reason", "duplicate_of"];
  const csv = [head.join(","), ...rows.map((r) => [r.id, r.title, r.authors, r.year, r.journal, r.volume, r.issue, r.pages, r.doi, r.pmid, r.source_name, r.ta_decision, r.ft_decision, r.ft_reason, r.duplicate_of].map(csvCell).join(","))].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - ${label}.csv"`);
  res.send("﻿" + csv);
});

// ---------------- package 2 (full texts, extraction, risk of bias): routes live in reviewMore.js
const package2 = registerPackage2({ router: reviewRouter, both, me, access, needLead, bad, str, cleanSettings, csvCell, fileName, UUID });
const package3 = registerPackage3({ both, me, access, needLead, bad, str, cleanSettings, csvCell, fileName, settled: package2.settled });
const package4 = registerPackage4({ both, me, access, bad, str, cleanSettings, build: package3.build, UUID });
registerReport({ both, me, access, bad, str, cleanSettings, csvCell, fileName, build: package3.build, analyse: package4.analyse, counts, UUID }); // checklists, certainty, integrity
registerBulk({ router: reviewRouter, both, me, access, needLead, bad, str, cleanSettings, fileName, settled: package2.settled, build: package3.build }); // Excel upload of extracted data, readiness report
registerRequests({ both, me, access, bad, str, UUID }); // asking authors for full texts
registerDups({ both, me, access, needLead, bad }); // duplicates: summary, possible duplicates the automatic check misses
