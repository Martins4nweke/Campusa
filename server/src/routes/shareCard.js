// Tiny public lookup used by the client's link-preview function (the
// Vercel function in client/api/share-apply.js) so a shared application
// link such as https://your-app.vercel.app/apply/KFU can show the
// university's name and logo in WhatsApp / Facebook / LinkedIn / Telegram
// previews before anyone opens it.
//
// Public on purpose (a university's name, logo and the programmes it is
// admitting are already on its public application page) and deliberately
// small: three indexed lookups, so the crawler's request returns quickly.
// Besides the name and logo it returns up to 3 featured programme names
// (the live adverts, else the first programmes) and how many programmes are
// open, so the preview can say "Now admitting: MBA, Executive MBA, DBA and
// 25 more programmes". Always answers
// 200 with { found: false } for an unknown name rather than a 404, so it
// cannot be used to probe which universities exist any more than
// /apply/:short/info already allows.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { logoPath } from "./logo.js";
import { brandForMeeting } from "./departmentBrand.js";

export const shareCardRouter = Router();

shareCardRouter.get("/share/apply/:short", async (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  try {
    const short = String(req.params.short || "").trim().slice(0, 40);
    if (!short) return res.json({ found: false });
    const r = await pool.query(
      "SELECT id, name, short_name, logo_key, application_close_date FROM institutions WHERE lower(short_name) = lower($1) LIMIT 1",
      [short]
    );
    const inst = r.rows[0];
    if (!inst) return res.json({ found: false });
    const [count, adverts, firsts] = await Promise.all([
      pool.query("SELECT count(*)::int AS n FROM programmes WHERE institution_id = $1 AND accepting_applications", [inst.id]),
      pool.query(
        `SELECT p.name FROM programme_adverts a JOIN programmes p ON p.id = a.programme_id
         WHERE a.institution_id = $1 AND p.accepting_applications
           AND (a.show_from IS NULL OR a.show_from <= CURRENT_DATE)
           AND (a.show_until IS NULL OR a.show_until >= CURRENT_DATE)
         ORDER BY a.position, a.created_at LIMIT 3`,
        [inst.id]
      ),
      pool.query("SELECT name FROM programmes WHERE institution_id = $1 AND accepting_applications ORDER BY name LIMIT 3", [inst.id]),
    ]);
    const featured = (adverts.rowCount ? adverts.rows : firsts.rows).map((x) => x.name);
    res.json({
      found: true,
      name: inst.name,
      shortName: inst.short_name,
      logoPath: logoPath(inst.id, inst.logo_key),
      closeDate: inst.application_close_date || null,
      featured,
      programmeCount: count.rows[0].n,
    });
  } catch (err) {
    console.error("Share card lookup failed:", err.message);
    res.json({ found: false });
  }
});

// Link preview for a meeting link (/meet/:code). Returns only what the card needs:
// the title, the host's name, the planned start and whether it is a singing meeting.
// Staff-only and approval meetings return no title or host, so a forwarded link
// tells a stranger nothing. Always 200, never a 404.
shareCardRouter.get("/share/meet/:code", async (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  try {
    const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    if (!code) return res.json({ found: false });
    const r = await pool.query(
      `SELECT m.*, s.full_name AS host_name
         FROM staff_meetings m JOIN staff s ON s.id = m.host_id WHERE m.code = $1`,
      [code]
    );
    const m = r.rows[0];
    if (!m) return res.json({ found: false });
    const hidden = !!(m.inst_only || m.approval);
    const brand = hidden ? null : await brandForMeeting(m.department_id);
    res.json({
      brand,
      found: true,
      ended: !!m.ended_at && !m.is_room,
      private: hidden,
      music: !!m.music,
      title: hidden ? null : m.title,
      host: hidden ? null : m.host_name,
      scheduledAt: hidden || m.begun_at ? null : m.scheduled_at,
    });
  } catch (err) {
    console.error("Meeting preview lookup failed:", err.message);
    res.json({ found: false });
  }
});


// Link preview for an Ossevia live lecture link (/live/:code), the same way as a meeting link: only what the card needs,
// the lecture title, the lecturer's name and whether it has ended. Always 200, never a 404.
shareCardRouter.get("/share/live/:code", async (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  try {
    const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    if (!code) return res.json({ found: false });
    const r = await pool.query(
      `SELECT l.title, l.ended_at, u.full_name AS host_name
         FROM study_lectures l LEFT JOIN study_users u ON u.id = l.host_id WHERE l.code = $1`,
      [code]
    );
    const l = r.rows[0];
    if (!l) return res.json({ found: false });
    res.json({ found: true, ended: !!l.ended_at, title: l.title, host: l.host_name || null });
  } catch (err) {
    console.error("Live lecture preview lookup failed:", err.message);
    res.json({ found: false });
  }
});
