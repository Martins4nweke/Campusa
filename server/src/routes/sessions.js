// "Sign out everywhere" for staff (path-scoped to /staff/sign-out-everywhere).
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, signStaffToken } from "../lib/auth.js";
import { revokeAllSessions } from "../lib/sessions.js";
import { ah } from "../lib/asyncRoute.js";

export const sessionsRouter = Router();

sessionsRouter.post("/staff/sign-out-everywhere", requireStaff, ah(async (req, res) => {
  await revokeAllSessions(req.staff.staffId);
  const r = await pool.query("SELECT * FROM staff WHERE id = $1", [req.staff.staffId]);
  if (!r.rows[0]) return res.status(404).json({ error: "Account not found." });
  // A fresh token so THIS device stays signed in; every other sign-in stops working.
  res.json({ ok: true, token: signStaffToken(r.rows[0]) });
}));
