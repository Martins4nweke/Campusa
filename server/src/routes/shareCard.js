// Tiny public lookup used by the client's link-preview function (the
// Vercel function in client/api/share-apply.js) so a shared application
// link such as https://your-app.vercel.app/apply/KFU can show the
// university's name and logo in WhatsApp / Facebook / LinkedIn / Telegram
// previews before anyone opens it.
//
// Public on purpose (a university's name and logo are already on its
// public application page) and deliberately small: one indexed lookup, no
// programme list, so the crawler's request returns quickly. Always answers
// 200 with { found: false } for an unknown name rather than a 404, so it
// cannot be used to probe which universities exist any more than
// /apply/:short/info already allows.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { logoPath } from "./logo.js";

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
    res.json({
      found: true,
      name: inst.name,
      shortName: inst.short_name,
      logoPath: logoPath(inst.id, inst.logo_key),
      closeDate: inst.application_close_date || null,
    });
  } catch (err) {
    console.error("Share card lookup failed:", err.message);
    res.json({ found: false });
  }
});
