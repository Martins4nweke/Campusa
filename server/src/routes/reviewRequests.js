// Jesse (2026-11-24): asking authors for full texts that couldn't be found.
//  - Email lookup: Europe PMC (by PMID or DOI) returns the authors' affiliations, which often carry the corresponding
//    author's email address. The reviewer can always type an address instead (e.g. from the journal's site).
//  - Sending: "through Varsitor" (from Varsitor's address, replies go to the reviewer's own email) or "in my own
//    email" (the browser opens the reviewer's email app; Jesse only records it). Either way the request is logged.
//  - Tracking: sent -> received / no reply; a reminder is due after 14 days. Limits: 20 Varsitor-sent requests per
//    person per day, and no second message to the same address about the same report within 7 days.
// Registered from review.js, so the same sign-in, tool lock and permissions apply.
import { pool } from "../db/pool.js";
import { sendMail, isMailerConfigured } from "../lib/mailer.js";

const DAILY = 20;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
let web = (url, opt) => fetch(url, opt);
let mail = sendMail;
export const __test = { setFetch: (f) => (web = f), setMail: (f) => (mail = f) };

// Emails in Europe PMC's author affiliations, with the author they belong to.
export async function findAuthorEmails(rec) {
  const q = rec.pmid ? `EXT_ID:${rec.pmid} AND SRC:MED` : rec.doi_key ? `DOI:"${rec.doi_key}"` : null;
  if (!q) return [];
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    const r = await web(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&resultType=core&format=json`, { signal: ac.signal }).finally(() => clearTimeout(t));
    if (!r.ok) return [];
    const hit = (await r.json())?.resultList?.result?.[0];
    if (!hit) return [];
    const out = [];
    const add = (email, name) => {
      const e = email.replace(/[.,;)]+$/, "").toLowerCase();
      if (!out.some((x) => x.email === e)) out.push({ email: e, name: name || "", source: "Europe PMC (author affiliation)" });
    };
    for (const a of hit.authorList?.author || []) {
      const affs = (a.authorAffiliationDetailsList?.authorAffiliation || []).map((x) => x.affiliation || "").join(" ");
      for (const m of affs.match(EMAIL) || []) add(m, a.fullName || [a.firstName, a.lastName].filter(Boolean).join(" "));
    }
    for (const m of JSON.stringify(hit.affiliation || "").match(EMAIL) || []) add(m, "");
    return out;
  } catch {
    return [];
  }
}

export function registerRequests({ both, me, access, bad, str, UUID }) {
  const ensure = () =>
    pool.query(`CREATE TABLE IF NOT EXISTS review_requests (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      review_id   UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
      record_id   BIGINT NOT NULL REFERENCES review_records(id) ON DELETE CASCADE,
      to_email    TEXT NOT NULL,
      to_name     TEXT,
      subject     TEXT NOT NULL,
      body        TEXT NOT NULL,
      via         TEXT NOT NULL CHECK (via IN ('varsitor', 'own')),
      reminder    BOOLEAN NOT NULL DEFAULT false,
      status      TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'received', 'no_reply', 'failed')),
      sent_kind   TEXT,
      sent_id     UUID,
      sent_by     TEXT,
      sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_review_requests_review ON review_requests (review_id, record_id);
    CREATE INDEX IF NOT EXISTS idx_review_requests_sender ON review_requests (sent_kind, sent_id, sent_at);`);
  let ready = null;
  const ready_ = () => (ready ||= ensure().catch((e) => ((ready = null), Promise.reject(e))));
  async function emailOf(who) {
    const r = await pool.query(who.kind === "staff" ? "SELECT email FROM staff WHERE id = $1" : "SELECT email FROM students WHERE id = $1", [who.id]);
    return r.rows[0]?.email || null;
  }
  async function record(p, rid) {
    const r = (await pool.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2 AND duplicate_of IS NULL", [Number(rid) || 0, p.id])).rows[0];
    if (!r) throw bad(404, "This record wasn't found.");
    if (r.ta_decision !== "include") throw bad(400, "Full texts are requested only for records that passed title and abstract screening.");
    return r;
  }
  const out = (x) => ({ id: x.id, recordId: Number(x.record_id), to: x.to_email, toName: x.to_name, subject: x.subject, via: x.via, reminder: x.reminder, status: x.status, sentBy: x.sent_by, sentAt: x.sent_at, dueReminder: x.status === "sent" && Date.now() - new Date(x.sent_at).getTime() > 14 * 864e5 });

  // Who to write to, and what Jesse knows to fill in the message.
  both("get", "/projects/:id/records/:rid/contact", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ready_();
    const r = await record(p, req.params.rid);
    const [found, mine, prev] = await Promise.all([
      findAuthorEmails(r),
      emailOf(who),
      pool.query("SELECT * FROM review_requests WHERE record_id = $1 ORDER BY sent_at", [r.id]),
    ]);
    const inst = (await pool.query("SELECT i.name FROM institutions i WHERE i.id = $1", [who.institutionId])).rows[0]?.name || "";
    res.json({
      found,
      me: { name: who.name, email: mine, institution: inst },
      record: { id: Number(r.id), title: r.title, authors: r.authors, year: r.year, journal: r.journal, volume: r.volume, issue: r.issue, pages: r.pages, doi: r.doi },
      review: { title: p.title },
      requests: prev.rows.map(out),
      varsitorMail: isMailerConfigured(),
    });
  });
  // Send through Varsitor (via "varsitor"), or record a message sent from the reviewer's own email (via "own").
  both("post", "/projects/:id/records/:rid/request", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ready_();
    const r = await record(p, req.params.rid);
    const to = str(req.body?.to, 200).toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to)) throw bad(400, "Enter the author's email address.");
    const subject = str(req.body?.subject, 250);
    const body = String(req.body?.body ?? "").trim().slice(0, 5000);
    if (!subject || body.length < 40) throw bad(400, "Write a subject and a message.");
    const via = req.body?.via === "own" ? "own" : "varsitor";
    const recent = (await pool.query("SELECT sent_at FROM review_requests WHERE record_id = $1 AND to_email = $2 AND sent_at > now() - interval '7 days' AND status <> 'failed' ORDER BY sent_at DESC LIMIT 1", [r.id, to])).rows[0];
    if (recent && via === "varsitor") throw bad(429, `This author was already asked about this report on ${new Date(recent.sent_at).toLocaleDateString("en-GB")}. Wait a week before a reminder.`);
    let status = "sent";
    if (via === "varsitor") {
      if (!isMailerConfigured()) throw bad(503, "Varsitor can't send email right now. Use \"Open in my email\" instead.");
      const mine = await emailOf(who);
      if (!mine) throw bad(400, "Your Varsitor account has no email address for the author to reply to. Use \"Open in my email\" instead.");
      const today = (await pool.query("SELECT count(*)::int AS n FROM review_requests WHERE sent_kind = $1 AND sent_id = $2 AND via = 'varsitor' AND sent_at > now() - interval '1 day'", [who.kind, who.id])).rows[0].n;
      if (today >= DAILY) throw bad(429, `You've sent ${DAILY} requests through Varsitor in the last 24 hours. Send more tomorrow, or use "Open in my email".`);
      const html = body
        .split(/\n{2,}/)
        .map((para) => `<p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#222">${para.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/\n/g, "<br>")}</p>`)
        .join("") + `<p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#888">Sent for ${who.name} with Jesse, the systematic review workspace in Varsitor. Replying reaches ${who.name} directly.</p>`;
      const ok = await mail({ to, subject, text: `${body}\n\n--\nSent for ${who.name} with Jesse (Varsitor). Replying reaches ${who.name} directly.`, html, replyTo: `"${who.name.replace(/"/g, "")}" <${mine}>`, plain: true });
      if (!ok) status = "failed";
    }
    const x = (await pool.query("INSERT INTO review_requests (review_id, record_id, to_email, to_name, subject, body, via, reminder, status, sent_kind, sent_id, sent_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *", [p.id, r.id, to, str(req.body?.toName, 120) || null, subject, body, via, !!req.body?.reminder, status, who.kind, who.id, who.name])).rows[0];
    if (status === "failed") throw bad(422, "The email couldn't be sent (the address may be wrong, or the mail service refused it). Check the address, or use \"Open in my email\".");
    res.json(out(x));
  });
  both("post", "/projects/:id/requests/:qid/status", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ready_();
    if (!UUID.test(req.params.qid)) throw bad(404, "Not found.");
    const s = ["sent", "received", "no_reply"].includes(req.body?.status) ? req.body.status : null;
    if (!s) throw bad(400, "Choose a status.");
    const x = (await pool.query("UPDATE review_requests SET status = $3, updated_at = now() WHERE id = $1 AND review_id = $2 RETURNING *", [req.params.qid, p.id, s])).rows[0];
    if (!x) throw bad(404, "Not found.");
    res.json(out(x));
  });
  both("get", "/projects/:id/requests", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ready_();
    const rows = (await pool.query("SELECT q.*, r.title, r.authors, r.year, r.ft_decision FROM review_requests q JOIN review_records r ON r.id = q.record_id WHERE q.review_id = $1 ORDER BY q.sent_at DESC", [p.id])).rows;
    const reports = new Set(rows.filter((x) => x.status !== "failed").map((x) => String(x.record_id)));
    const got = new Set(rows.filter((x) => x.status === "received").map((x) => String(x.record_id)));
    res.json({
      requests: rows.map((x) => ({ ...out(x), title: x.title, authors: x.authors, year: x.year, ftDecision: x.ft_decision })),
      summary: { reports: reports.size, received: got.size, due: rows.filter((x) => out(x).dueReminder).length },
    });
  });
}
