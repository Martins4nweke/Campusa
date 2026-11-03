// Department branding for an institution that switches it on (The Church).
// Each department gets its own display name and logo; the colours stay Varsitor's.
// A person can belong to more than one department: their home department
// (staff.department_id) plus any extra ones in staff_department_members.
// Everything is off unless institutions.brand_by_department is true, so every
// other institution behaves exactly as before.
// Per-route auth (this router sits above the blanket requireStaff routers).
import { Router } from "express";
import multer from "multer";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { sendMail } from "../lib/mailer.js";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { institutionAssets } from "../lib/storage.js";
import { logoPath as institutionLogoPath } from "./logo.js";

export const departmentBrandRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024 } });

let ready = null;
function ensureSchema() {
  if (!ready) {
    ready = (async () => {
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS brand_by_department BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS display_name TEXT");
      await pool.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS logo_key TEXT");
      await pool.query(
        `CREATE TABLE IF NOT EXISTS staff_department_members (
           staff_id      UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
           department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
           created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
           PRIMARY KEY (staff_id, department_id)
         )`
      );
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const version = (key) => crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 12);
const deptLogoPath = (id, key) => (key ? `/dept-logo/${id}?v=${version(key)}` : null);
const typeFor = (key) => (String(key).toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
const shown = (d) => (d.display_name && d.display_name.trim()) || d.name;

// ---- Public: the sign-in page for one department (…/staff/login?u=CHURCH&d=PHMM) ----
departmentBrandRouter.get("/login-brand-dept/:short/:code", async (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  try {
    await ensureSchema();
    const short = String(req.params.short || "").trim().slice(0, 40);
    const code = String(req.params.code || "").trim().slice(0, 40);
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(short)) return res.json({ found: false });
    const inst = (await pool.query("SELECT id, name, short_name, logo_key, brand_by_department FROM institutions WHERE lower(short_name) = lower($1) LIMIT 1", [short])).rows[0];
    if (!inst) return res.json({ found: false });
    const plain = { found: true, name: inst.name, shortName: inst.short_name, logoPath: institutionLogoPath(inst.id, inst.logo_key) };
    if (!inst.brand_by_department || !code) return res.json(plain);
    const d = (await pool.query("SELECT id, name, display_name, logo_key FROM departments WHERE institution_id = $1 AND lower(short_code) = lower($2)", [inst.id, code])).rows[0];
    if (!d) return res.json(plain);
    res.json({ found: true, name: shown(d), parent: inst.name, shortName: inst.short_name, logoPath: deptLogoPath(d.id, d.logo_key) || plain.logoPath });
  } catch (err) {
    console.error("Department login brand failed:", err.message);
    res.json({ found: false });
  }
});

const bytesCache = new Map();
departmentBrandRouter.get("/dept-logo/:id", async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end();
    const key = (await pool.query("SELECT logo_key FROM departments WHERE id = $1", [req.params.id])).rows[0]?.logo_key;
    if (!key) return res.status(404).end();
    let hit = bytesCache.get(key);
    if (!hit) {
      hit = { buf: await institutionAssets.downloadObject(key), type: typeFor(key) };
      if (bytesCache.size > 200) bytesCache.clear();
      bytesCache.set(key, hit);
    }
    res.set("Content-Type", hit.type);
    res.set("Cache-Control", req.query.v === version(key) ? "public, max-age=31536000, immutable" : "public, max-age=300");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(hit.buf);
  } catch (err) {
    console.error("Department logo failed:", err.message);
    res.status(404).end();
  }
});

// True when the person's institution shows department branding (The Church). Used so its meetings never say "staff".
export async function brandedInstitution(institutionId) {
  try {
    await ensureSchema();
    return !!(await pool.query("SELECT 1 FROM institutions WHERE id = $1 AND brand_by_department", [institutionId])).rows[0];
  } catch {
    return false;
  }
}
// For meetings: the department a meeting is hosted for. Only a department the person belongs to counts, and only when the institution has branding on.
export async function departmentForMeeting(staff, wanted) {
  try {
    await ensureSchema();
    const id = String(wanted || "").slice(0, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const r = await pool.query(
      `SELECT d.id FROM departments d JOIN institutions i ON i.id = d.institution_id
        WHERE d.id = $1 AND i.brand_by_department
          AND (d.id = (SELECT department_id FROM staff WHERE id = $2) OR d.id IN (SELECT department_id FROM staff_department_members WHERE staff_id = $2))`,
      [id, staff.staffId]
    );
    return r.rows[0] ? r.rows[0].id : null;
  } catch {
    return null;
  }
}
// What a meeting shows: the department's name and logo, and the institution it is part of.
export async function brandForMeeting(departmentId) {
  if (!departmentId) return null;
  try {
    await ensureSchema();
    const d = (await pool.query(
      `SELECT d.id, d.name, d.display_name, d.logo_key, i.name AS inst_name, i.brand_by_department
         FROM departments d JOIN institutions i ON i.id = d.institution_id WHERE d.id = $1`,
      [departmentId]
    )).rows[0];
    if (!d || !d.brand_by_department) return null;
    return { name: shown(d), parent: d.inst_name, logoPath: deptLogoPath(d.id, d.logo_key) };
  } catch {
    return null;
  }
}

// ---- Signed-in: my departments and who may edit them ----
const instOf = async (req) => (await pool.query("SELECT id, name, short_name, logo_key, brand_by_department FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];

departmentBrandRouter.get(
  "/staff/my-brand",
  requireStaff,
  ah(async (req, res) => {
    await ensureSchema();
    const inst = await instOf(req);
    // Departments I belong to, in my own institution or in another one that shows department branding (for example The Church).
    const r = await pool.query(
      `SELECT d.id, d.short_code, d.name, d.display_name, d.logo_key, d.institution_id, i.name AS inst_name, i.logo_key AS inst_logo_key,
              (d.institution_id = $2) AS own
         FROM departments d JOIN institutions i ON i.id = d.institution_id
        WHERE i.brand_by_department
          AND (d.id = (SELECT department_id FROM staff WHERE id = $1)
               OR d.id IN (SELECT department_id FROM staff_department_members WHERE staff_id = $1))
        ORDER BY own DESC, d.name`,
      [req.staff.staffId, req.staff.institutionId]
    );
    if (!r.rows.length) return res.json({ enabled: false });
    const homeBranded = !!(inst && inst.brand_by_department);
    const heads = homeBranded ? (await pool.query("SELECT 1 FROM departments WHERE institution_id = $1 AND head_staff_id = $2 LIMIT 1", [inst.id, req.staff.staffId])).rowCount > 0 : false;
    const first = r.rows[0];
    res.json({
      enabled: true,
      homeBranded,
      institution: homeBranded ? { name: inst.name, logoPath: institutionLogoPath(inst.id, inst.logo_key) } : { name: first.inst_name, logoPath: institutionLogoPath(first.institution_id, first.inst_logo_key) },
      canManage: homeBranded && (!!req.staff.isInstitutionCoordinator || heads),
      departments: r.rows.map((d) => ({ id: d.id, code: d.short_code, name: shown(d), logoPath: deptLogoPath(d.id, d.logo_key), own: !!d.own, parent: d.inst_name, parentLogoPath: institutionLogoPath(d.institution_id, d.inst_logo_key) })),
    });
  })
);
// A person can leave a department they were added to in another institution. Their own home department stays.
departmentBrandRouter.post(
  "/staff/brand/leave",
  requireStaff,
  ah(async (req, res) => {
    await ensureSchema();
    const id = String(req.body?.departmentId || "").slice(0, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "Department not found." });
    const home = (await pool.query("SELECT department_id FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
    if (home && home.department_id === id) return res.status(400).json({ error: "This is your home department." });
    await pool.query("DELETE FROM staff_department_members WHERE staff_id = $1 AND department_id = $2", [req.staff.staffId, id]);
    res.json({ ok: true });
  })
);

async function manageable(req, res, id) {
  await ensureSchema();
  const inst = await instOf(req);
  if (!inst || !inst.brand_by_department) {
    res.status(403).json({ error: "Department branding is not switched on for this institution." });
    return null;
  }
  const d = (await pool.query("SELECT * FROM departments WHERE id = $1 AND institution_id = $2", [String(id || "").slice(0, 40), inst.id])).rows[0];
  if (!d) {
    res.status(404).json({ error: "Department not found." });
    return null;
  }
  if (!req.staff.isInstitutionCoordinator && d.head_staff_id !== req.staff.staffId) {
    res.status(403).json({ error: "Only the institution admin or the head of this department can change this." });
    return null;
  }
  return d;
}

async function membersOf(deptId) {
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.email, true AS home FROM staff s WHERE s.department_id = $1
     UNION ALL
     SELECT s.id, s.full_name, s.email, false AS home FROM staff s JOIN staff_department_members m ON m.staff_id = s.id
      WHERE m.department_id = $1 AND (s.department_id IS DISTINCT FROM $1)
     ORDER BY 2`,
    [deptId]
  );
  return r.rows.map((m) => ({ id: m.id, name: m.full_name, email: m.email, home: m.home }));
}

departmentBrandRouter.get(
  "/staff/brand/manage",
  requireStaff,
  ah(async (req, res) => {
    await ensureSchema();
    const inst = await instOf(req);
    if (!inst || !inst.brand_by_department) return res.json({ enabled: false, departments: [] });
    const r = await pool.query(
      `SELECT * FROM departments WHERE institution_id = $1 ${req.staff.isInstitutionCoordinator ? "" : "AND head_staff_id = $2"} ORDER BY name`,
      req.staff.isInstitutionCoordinator ? [inst.id] : [inst.id, req.staff.staffId]
    );
    const departments = [];
    for (const d of r.rows) departments.push({ id: d.id, code: d.short_code, name: d.name, displayName: d.display_name || "", logoPath: deptLogoPath(d.id, d.logo_key), members: await membersOf(d.id) });
    res.json({ enabled: true, institutionName: inst.name, institutionShort: inst.short_name || "", departments });
  })
);

departmentBrandRouter.patch(
  "/staff/brand/departments/:id",
  requireStaff,
  ah(async (req, res) => {
    const d = await manageable(req, res, req.params.id);
    if (!d) return;
    const name = String(req.body?.displayName || "").replace(/\s+/g, " ").trim().slice(0, 80);
    await pool.query("UPDATE departments SET display_name = $2 WHERE id = $1", [d.id, name || null]);
    res.json({ ok: true, displayName: name });
  })
);

departmentBrandRouter.post(
  "/staff/brand/departments/:id/logo",
  requireStaff,
  upload.single("file"),
  ah(async (req, res) => {
    const d = await manageable(req, res, req.params.id);
    if (!d) return;
    if (!req.file) return res.status(400).json({ error: "Please choose an image file." });
    if (!/^image\/(png|jpeg)$/.test(req.file.mimetype)) return res.status(400).json({ error: "Only PNG or JPEG images are accepted." });
    const ext = req.file.mimetype === "image/png" ? "png" : "jpg";
    const key = `${d.institution_id}/dept-${d.id}-${Date.now()}.${ext}`;
    await institutionAssets.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    if (d.logo_key) await institutionAssets.removeObject(d.logo_key).catch(() => {});
    await pool.query("UPDATE departments SET logo_key = $2 WHERE id = $1", [d.id, key]);
    res.json({ logoPath: deptLogoPath(d.id, key) });
  })
);

departmentBrandRouter.delete(
  "/staff/brand/departments/:id/logo",
  requireStaff,
  ah(async (req, res) => {
    const d = await manageable(req, res, req.params.id);
    if (!d) return;
    if (d.logo_key) await institutionAssets.removeObject(d.logo_key).catch(() => {});
    await pool.query("UPDATE departments SET logo_key = NULL WHERE id = $1", [d.id]);
    res.json({ logoPath: null });
  })
);

// Add a person to a department, or take them out of an extra one. Their home department is changed elsewhere.
departmentBrandRouter.post(
  "/staff/brand/departments/:id/members",
  requireStaff,
  ah(async (req, res) => {
    const d = await manageable(req, res, req.params.id);
    if (!d) return;
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 160);
    let person = (await pool.query("SELECT id, department_id FROM staff WHERE institution_id = $1 AND lower(email) = $2", [d.institution_id, email])).rows[0];
    // Someone who works at another institution can still be a member of this department.
    if (!person) person = (await pool.query("SELECT id, department_id FROM staff WHERE lower(email) = $1", [email])).rows[0];
    if (!person && req.body?.on !== false) {
      // Any e-mail address can be invited. The account is created here and the person is told how to sign in.
      const fullName = String(req.body?.name || "").trim().slice(0, 120);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "Enter a valid e-mail address." });
      if (!fullName) return res.status(404).json({ error: "This person has no account yet. Type their full name as well, and an account will be created." });
      if ((await pool.query("SELECT 1 FROM staff WHERE lower(email) = $1", [email])).rowCount) return res.status(409).json({ error: "That e-mail already belongs to an account in another institution." });
      const hash = await bcrypt.hash("varsitor", 10);
      person = (await pool.query(
        "INSERT INTO staff (institution_id, email, password_hash, full_name, department_id) VALUES ($1,$2,$3,$4,$5) RETURNING id, department_id",
        [d.institution_id, email, hash, fullName, d.id]
      )).rows[0];
      const base = (String(process.env.CLIENT_URL || process.env.CORS_ORIGIN || "").split(",")[0] || "").trim().replace(/\/$/, "");
      const inst = await instOf(req);
      const link = base ? `${base}/staff/login?u=${encodeURIComponent(inst.short_name || "")}&d=${encodeURIComponent(d.short_code || "")}` : "";
      sendMail({
        to: email,
        subject: `Welcome to ${shown(d)}`,
        text: `Hello ${fullName},\n\nYou have been added to ${shown(d)}, part of ${inst.name}, on Varsitor.\n\nSign in with this e-mail address and the temporary password: varsitor\nYou can choose your own password afterwards with "Forgot password" on the sign-in page.\n${link ? `\nSign in here: ${link}\n` : ""}`,
      }).catch(() => {});
    }
    if (!person) return res.status(404).json({ error: "No staff member in this institution has that e-mail address." });
    if (req.body?.on === false) {
      if (person.department_id === d.id) return res.status(400).json({ error: "This is their home department. Change it in the department settings." });
      await pool.query("DELETE FROM staff_department_members WHERE staff_id = $1 AND department_id = $2", [person.id, d.id]);
    } else if (person.department_id !== d.id) {
      const added = await pool.query("INSERT INTO staff_department_members (staff_id, department_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [person.id, d.id]);
      if (added.rowCount && person.id !== req.staff.staffId) {
        const inst2 = await instOf(req);
        sendMail({
          to: email,
          subject: `You were added to ${shown(d)}`,
          text: `Hello,\n\nYou have been added to ${shown(d)}, part of ${inst2.name}, on Varsitor.\n\nSign in as usual. At the top of your dashboard, choose ${shown(d)} in the department switch to work as that department. You can leave it there at any time.`,
        }).catch(() => {});
      }
    }
    res.json({ members: await membersOf(d.id) });
  })
);