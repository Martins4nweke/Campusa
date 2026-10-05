// Programme adverts (2026-10-04). The Admissions HOD features up to 3
// programmes on the application portal: a short mark (e.g. "MBA"), a
// headline, ribbon, short description, up to 4 key facts, an apply-by
// date, button text, optional show-from / show-until dates and an
// optional banner image. Live adverts appear top right of the portal's
// welcome panel (rotating when there are several) and their programmes
// are marked "Featured" in the programme finder.
//
//   Admissions HOD:  /staff/admissions/adverts...  (list, create, edit,
//                    move up/down, delete, banner image)
//   Public:          GET /advert-image/:id  (the banner image, cached)
//   Used by applications.js:  loadLiveAdverts(institutionId)
import { Router } from "express";
import crypto from "crypto";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { requireAdmissionsHod } from "../lib/admissionsAccess.js";
import { ah } from "../lib/asyncRoute.js";
import { institutionAssets } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";

export const programmeAdvertsRouter = Router();
programmeAdvertsRouter.use("/staff/admissions/adverts", requireStaff, requireAdmissionsHod);

const MAX_ADVERTS = 3;

// The school_name column (2026-10-05) is also in schema.sql; this makes sure
// it exists on a database that hasn't had `npm run migrate` run yet.
const ensureSchoolColumn = pool
  .query("ALTER TABLE programme_adverts ADD COLUMN IF NOT EXISTS school_name TEXT")
  .catch((err) => console.error("programme_adverts.school_name:", err.message));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function dateOnly(d) {
  if (!d) return null;
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

function imagePath(row) {
  if (!row.image_key) return null;
  const v = crypto.createHash("sha1").update(String(row.image_key)).digest("hex").slice(0, 12);
  return `/advert-image/${row.id}?v=${v}`;
}

function text(value, max, label, required = false) {
  const s = String(value ?? "").trim();
  if (required && !s) throw badRequest(`Enter the ${label}.`);
  if (s.length > max) throw badRequest(`The ${label} is too long (${max} characters at most).`);
  return s || null;
}

function dateValue(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const s = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s).getTime())) throw badRequest(`Enter a valid ${label}.`);
  return s;
}

function cleanFacts(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw badRequest("Key facts must be a list.");
  const facts = list.map((f) => String(f ?? "").trim()).filter(Boolean);
  if (facts.length > 4) throw badRequest("Add at most 4 key facts.");
  for (const f of facts) if (f.length > 60) throw badRequest("Each key fact can be at most 60 characters.");
  return facts;
}

function statusOf(row) {
  const today = dateOnly(new Date());
  const from = dateOnly(row.show_from);
  const until = dateOnly(row.show_until);
  if (!row.accepting_applications) return "paused";
  if (from && from > today) return "scheduled";
  if (until && until < today) return "ended";
  return "live";
}

function advertOut(row) {
  return {
    id: row.id,
    programmeId: row.programme_id,
    programmeName: row.degree_awarded || row.programme_name,
    programmeLevel: row.programme_level || "undergraduate",
    position: row.position,
    schoolName: row.school_name || null,
    mark: row.mark,
    headline: row.headline,
    ribbon: row.ribbon,
    description: row.description,
    facts: row.facts || [],
    applyBy: dateOnly(row.apply_by),
    buttonText: row.button_text,
    showFrom: dateOnly(row.show_from),
    showUntil: dateOnly(row.show_until),
    imagePath: imagePath(row),
    status: statusOf(row),
  };
}

const SELECT = `SELECT a.*, p.name AS programme_name, p.degree_awarded, p.level AS programme_level, p.accepting_applications
                FROM programme_adverts a JOIN programmes p ON p.id = a.programme_id`;

async function listAll(institutionId) {
  await ensureSchoolColumn;
  const r = await pool.query(`${SELECT} WHERE a.institution_id = $1 ORDER BY a.position, a.created_at`, [institutionId]);
  return r.rows.map(advertOut);
}

// The adverts applicants see right now: within their dates, and only for
// programmes still accepting applications.
export async function loadLiveAdverts(institutionId) {
  await ensureSchoolColumn;
  const r = await pool.query(
    `${SELECT}
     WHERE a.institution_id = $1 AND p.accepting_applications
       AND (a.show_from IS NULL OR a.show_from <= CURRENT_DATE)
       AND (a.show_until IS NULL OR a.show_until >= CURRENT_DATE)
     ORDER BY a.position, a.created_at
     LIMIT ${MAX_ADVERTS}`,
    [institutionId]
  );
  return r.rows.map((row) => {
    const a = advertOut(row);
    delete a.showFrom;
    delete a.showUntil;
    delete a.status;
    return a;
  });
}

// Renumber 1..n in the current order.
async function renumber(institutionId) {
  await pool.query(
    `UPDATE programme_adverts a SET position = o.rn
     FROM (SELECT id, row_number() OVER (ORDER BY position, created_at) AS rn FROM programme_adverts WHERE institution_id = $1) o
     WHERE a.id = o.id`,
    [institutionId]
  );
}

async function fieldsFrom(b, institutionId) {
  if (!b.programmeId) throw badRequest("Choose the programme to advertise.");
  const p = await pool.query("SELECT id FROM programmes WHERE id = $1 AND institution_id = $2", [b.programmeId, institutionId]);
  if (!p.rowCount) throw badRequest("That programme doesn't belong to your institution.");
  const showFrom = dateValue(b.showFrom, "'show from' date");
  const showUntil = dateValue(b.showUntil, "'show until' date");
  if (showFrom && showUntil && showUntil < showFrom) throw badRequest("'Show until' must be on or after 'show from'.");
  return {
    programme_id: b.programmeId,
    school_name: text(b.schoolName, 60, "school or institute name"),
    mark: text(b.mark, 6, "short mark"),
    headline: text(b.headline, 80, "headline", true),
    ribbon: text(b.ribbon, 24, "ribbon text"),
    description: text(b.description, 160, "short description"),
    facts: JSON.stringify(cleanFacts(b.facts)),
    apply_by: dateValue(b.applyBy, "apply-by date"),
    button_text: text(b.buttonText, 30, "button text"),
    show_from: showFrom,
    show_until: showUntil,
  };
}

async function audit(req, action, entityId, after) {
  await recordActivity({
    institutionId: req.staff.institutionId,
    actorStaffId: req.staff.staffId,
    actorRole: "admissions_hod",
    action,
    entityType: "programme_advert",
    entityId,
    matricNumber: null,
    before: null,
    after,
  });
}

programmeAdvertsRouter.get(
  "/staff/admissions/adverts",
  ah(async (req, res) => {
    res.json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS });
  })
);

programmeAdvertsRouter.post(
  "/staff/admissions/adverts",
  ah(async (req, res) => {
    const count = (await pool.query("SELECT count(*)::int AS n FROM programme_adverts WHERE institution_id = $1", [req.staff.institutionId])).rows[0].n;
    if (count >= MAX_ADVERTS) throw badRequest(`You can feature up to ${MAX_ADVERTS} programmes. Remove one first.`);
    const f = await fieldsFrom(req.body || {}, req.staff.institutionId);
    const r = await pool.query(
      `INSERT INTO programme_adverts (institution_id, programme_id, position, mark, headline, ribbon, description, facts, apply_by, button_text, show_from, show_until, created_by, school_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [req.staff.institutionId, f.programme_id, count + 1, f.mark, f.headline, f.ribbon, f.description, f.facts, f.apply_by, f.button_text, f.show_from, f.show_until, req.staff.staffId, f.school_name]
    );
    await audit(req, "programme_advert.create", r.rows[0].id, { headline: f.headline });
    res.status(201).json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS, createdId: r.rows[0].id });
  })
);

programmeAdvertsRouter.put(
  "/staff/admissions/adverts/:id",
  ah(async (req, res) => {
    const f = await fieldsFrom(req.body || {}, req.staff.institutionId);
    const r = await pool.query(
      `UPDATE programme_adverts SET programme_id = $3, mark = $4, headline = $5, ribbon = $6, description = $7, facts = $8::jsonb,
              apply_by = $9, button_text = $10, show_from = $11, show_until = $12, school_name = $13, updated_at = now()
       WHERE id = $1 AND institution_id = $2 RETURNING id`,
      [req.params.id, req.staff.institutionId, f.programme_id, f.mark, f.headline, f.ribbon, f.description, f.facts, f.apply_by, f.button_text, f.show_from, f.show_until, f.school_name]
    );
    if (!r.rowCount) return res.status(404).json({ error: "Advert not found." });
    await audit(req, "programme_advert.update", req.params.id, { headline: f.headline });
    res.json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS });
  })
);

programmeAdvertsRouter.post(
  "/staff/admissions/adverts/:id/move",
  ah(async (req, res) => {
    const dir = req.body?.direction === "up" ? -1 : 1;
    await renumber(req.staff.institutionId);
    const me = (await pool.query("SELECT id, position FROM programme_adverts WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
    if (!me) return res.status(404).json({ error: "Advert not found." });
    const other = (
      await pool.query("SELECT id, position FROM programme_adverts WHERE institution_id = $1 AND position = $2", [req.staff.institutionId, me.position + dir])
    ).rows[0];
    if (other) {
      await pool.query("UPDATE programme_adverts SET position = $2 WHERE id = $1", [me.id, other.position]);
      await pool.query("UPDATE programme_adverts SET position = $2 WHERE id = $1", [other.id, me.position]);
    }
    res.json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS });
  })
);

programmeAdvertsRouter.delete(
  "/staff/admissions/adverts/:id",
  ah(async (req, res) => {
    const r = await pool.query("DELETE FROM programme_adverts WHERE id = $1 AND institution_id = $2 RETURNING image_key, headline", [req.params.id, req.staff.institutionId]);
    if (!r.rowCount) return res.status(404).json({ error: "Advert not found." });
    if (r.rows[0].image_key) await institutionAssets.removeObject(r.rows[0].image_key).catch(() => {});
    await renumber(req.staff.institutionId);
    await audit(req, "programme_advert.delete", req.params.id, { headline: r.rows[0].headline });
    res.json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS });
  })
);

// Banner image (optional) — shown instead of the coloured band. JPEG/PNG/WebP, up to 2 MB.
programmeAdvertsRouter.post(
  "/staff/admissions/adverts/:id/image",
  upload.single("image"),
  ah(async (req, res) => {
    const ad = (await pool.query("SELECT id, image_key FROM programme_adverts WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
    if (!ad) return res.status(404).json({ error: "Advert not found." });
    if (!req.file) throw badRequest("Choose an image to upload.");
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[req.file.mimetype];
    if (!ext) throw badRequest("Upload a JPEG, PNG or WebP image.");
    const key = `${req.staff.institutionId}/adverts/${ad.id}-${Date.now()}.${ext}`;
    await institutionAssets.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    await pool.query("UPDATE programme_adverts SET image_key = $2, updated_at = now() WHERE id = $1", [ad.id, key]);
    if (ad.image_key) await institutionAssets.removeObject(ad.image_key).catch(() => {});
    res.json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS });
  })
);

programmeAdvertsRouter.delete(
  "/staff/admissions/adverts/:id/image",
  ah(async (req, res) => {
    const ad = (await pool.query("SELECT id, image_key FROM programme_adverts WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
    if (!ad) return res.status(404).json({ error: "Advert not found." });
    if (ad.image_key) await institutionAssets.removeObject(ad.image_key).catch(() => {});
    await pool.query("UPDATE programme_adverts SET image_key = NULL, updated_at = now() WHERE id = $1", [ad.id]);
    res.json({ adverts: await listAll(req.staff.institutionId), max: MAX_ADVERTS });
  })
);

// Public banner image, served by the platform and cached like the logo.
const imageCache = new Map(); // image_key -> { buf, type }
programmeAdvertsRouter.get("/advert-image/:id", async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end();
    const row = (await pool.query("SELECT id, image_key FROM programme_adverts WHERE id = $1", [req.params.id])).rows[0];
    if (!row || !row.image_key) return res.status(404).end();
    let hit = imageCache.get(row.image_key);
    if (!hit) {
      const buf = await institutionAssets.downloadObject(row.image_key);
      const k = row.image_key.toLowerCase();
      hit = { buf, type: k.endsWith(".png") ? "image/png" : k.endsWith(".webp") ? "image/webp" : "image/jpeg" };
      if (imageCache.size > 100) imageCache.clear();
      imageCache.set(row.image_key, hit);
    }
    const versioned = imagePath(row) === `/advert-image/${row.id}?v=${req.query.v}`;
    res.set("Content-Type", hit.type);
    res.set("Cache-Control", versioned ? "public, max-age=31536000, immutable" : "public, max-age=300");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(hit.buf);
  } catch (err) {
    console.error("Advert image: could not load:", err.message);
    res.status(404).end();
  }
});
