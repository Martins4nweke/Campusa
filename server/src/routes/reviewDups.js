// Jesse (2026-11-24): duplicates, beyond the automatic check at import.
//  GET  /projects/:id/duplicates/summary            how many were removed: automatically (within a file / across sources), by the team, put back
//  GET  /projects/:id/duplicates/possible           (lead) pairs of kept records that may be the same report (see lib/review/dedupe.js)
//  POST /projects/:id/duplicates/merge {keep, drop} (lead) drop becomes a duplicate of keep (counted in PRISMA as a duplicate removed)
//  POST /projects/:id/duplicates/separate {a, b}    (lead) not duplicates: the pair isn't listed again
// Registered from review.js, so the same sign-in, tool lock and permissions apply.
import { pool } from "../db/pool.js";
import { possibleDuplicates, pairKey } from "../lib/review/dedupe.js";

let ready = null;
const ensure = () =>
  (ready ||= pool
    .query(
      `CREATE TABLE IF NOT EXISTS review_dup_separate (
         review_id UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
         a BIGINT NOT NULL, b BIGINT NOT NULL,
         marked_by TEXT, marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
         PRIMARY KEY (review_id, a, b))`
    )
    .catch((e) => ((ready = null), Promise.reject(e))));

export function registerDups({ both, me, access, needLead, bad }) {
  both("get", "/projects/:id/duplicates/summary", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const [c] = (
      await pool.query(
        `SELECT count(*) FILTER (WHERE r.duplicate_of IS NOT NULL)::int AS total,
                count(*) FILTER (WHERE r.duplicate_of IS NOT NULL AND NOT r.dup_checked)::int AS automatic,
                count(*) FILTER (WHERE r.duplicate_of IS NOT NULL AND NOT r.dup_checked AND k.source_id = r.source_id)::int AS within_file,
                count(*) FILTER (WHERE r.duplicate_of IS NOT NULL AND r.dup_checked)::int AS by_team,
                count(*) FILTER (WHERE r.duplicate_of IS NULL AND r.dup_checked)::int AS put_back,
                count(*)::int AS identified
           FROM review_records r LEFT JOIN review_records k ON k.id = r.duplicate_of
          WHERE r.review_id = $1`,
        [p.id]
      )
    ).rows;
    res.json({ identified: c.identified, total: c.total, automatic: c.automatic, withinFile: c.within_file, acrossSources: c.automatic - c.within_file, byTeam: c.by_team, putBack: c.put_back, unique: c.identified - c.total });
  });

  both("get", "/projects/:id/duplicates/possible", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    needLead(role);
    await ensure();
    const recs = (
      await pool.query(
        `SELECT r.id, r.title, r.authors, r.year, r.doi, r.journal, r.ta_decision, r.ft_decision, s.name AS source,
                EXISTS (SELECT 1 FROM review_votes v WHERE v.record_id = r.id) AS voted
           FROM review_records r LEFT JOIN review_sources s ON s.id = r.source_id
          WHERE r.review_id = $1 AND r.duplicate_of IS NULL`,
        [p.id]
      )
    ).rows.map((r) => ({ ...r, id: Number(r.id) }));
    const ignored = new Set((await pool.query("SELECT a, b FROM review_dup_separate WHERE review_id = $1", [p.id])).rows.map((x) => pairKey(x.a, x.b)));
    const out = possibleDuplicates(recs, ignored);
    // which to keep by default: the one further on in screening, then the one with a DOI, then the one imported first
    const stage = (r) => (r.ft_decision ? 3 : r.ta_decision ? 2 : r.voted ? 1 : 0);
    const pick = (a, b) => (stage(a) !== stage(b) ? (stage(a) > stage(b) ? a : b) : !!a.doi !== !!b.doi ? (a.doi ? a : b) : a.id < b.id ? a : b);
    const show = (r) => ({ id: r.id, title: r.title, authors: r.authors, year: r.year, doi: r.doi, journal: r.journal, source: r.source, screened: !!r.voted, stage: r.ft_decision ? `full text: ${r.ft_decision.replace("_", " ")}` : r.ta_decision ? `title/abstract: ${r.ta_decision}` : r.voted ? "being screened" : "not screened yet" });
    res.json({
      checked: out.checked,
      total: out.total,
      separate: ignored.size,
      pairs: out.pairs.map((x) => ({ a: show(x.a), b: show(x.b), level: x.level, similarity: x.similarity, reasons: x.reasons, keep: pick(x.a, x.b).id, blocked: x.a.voted && x.b.voted })),
    });
  });

  both("post", "/projects/:id/duplicates/merge", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    needLead(role);
    const keep = Number(req.body?.keep);
    const drop = Number(req.body?.drop);
    if (!keep || !drop || keep === drop) throw bad(400, "Choose the record to keep and the duplicate.");
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const rs = (await c.query("SELECT id, duplicate_of FROM review_records WHERE review_id = $1 AND id = ANY($2) FOR UPDATE", [p.id, [keep, drop]])).rows;
      if (rs.length < 2 || rs.some((r) => r.duplicate_of)) throw bad(400, "One of these records is no longer in the review, or is already a duplicate. Refresh the list.");
      if ((await c.query("SELECT 1 FROM review_votes WHERE record_id = $1 LIMIT 1", [drop])).rows[0])
        throw bad(400, `Record ${drop} already has screening votes, so it can't be set aside as a duplicate. Keep it instead, or (if both were screened) exclude one at screening with the reason "duplicate".`);
      await c.query("UPDATE review_records SET duplicate_of = $2, dup_checked = true WHERE id = $1", [drop, keep]);
      await c.query("UPDATE review_records SET duplicate_of = $2 WHERE duplicate_of = $1 AND review_id = $3", [drop, keep, p.id]); // its own duplicates follow it
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
    res.json({ ok: true });
  });

  both("post", "/projects/:id/duplicates/separate", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    needLead(role);
    await ensure();
    const [a, b] = [Number(req.body?.a), Number(req.body?.b)].sort((x, y) => x - y);
    if (!a || !b || a === b) throw bad(400, "Choose the two records.");
    const n = (await pool.query("SELECT count(*)::int AS n FROM review_records WHERE review_id = $1 AND id = ANY($2)", [p.id, [a, b]])).rows[0].n;
    if (n < 2) throw bad(404, "These records weren't found.");
    await pool.query("INSERT INTO review_dup_separate (review_id, a, b, marked_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [p.id, a, b, who.name || null]);
    res.json({ ok: true });
  });
}
