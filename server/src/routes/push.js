// Push notification subscriptions (2026-10-06). Mounted above every blanket
// requireStaff router, so it checks the token itself: a student token goes
// through requireStudent, anything else through requireStaff.
import { Router } from "express";
import jwt from "jsonwebtoken";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { publicKey, saveSubscription, removeSubscription, sendTestPush } from "../lib/push.js";

export const pushRouter = Router();

function authAny(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = token ? jwt.decode(token) : null;
  if (payload && payload.studentId) return requireStudent(req, res, next);
  return requireStaff(req, res, next);
}

function who(req, res) {
  if (req.student?.studentId) return { kind: "student", userId: req.student.studentId, institutionId: req.student.institutionId };
  if (req.staff?.staffId) return { kind: "staff", userId: req.staff.staffId, institutionId: req.staff.institutionId };
  res.status(401).json({ error: "Sign in required." });
  return null;
}

pushRouter.get("/push/public-key", (_req, res) => {
  res.json({ publicKey: publicKey() });
});

pushRouter.post("/push/subscribe", authAny, async (req, res, next) => {
  try {
    const me = who(req, res);
    if (!me) return;
    await saveSubscription({ ...me, subscription: req.body?.subscription });
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

pushRouter.post("/push/unsubscribe", authAny, async (req, res, next) => {
  try {
    const me = who(req, res);
    if (!me) return;
    if (typeof req.body?.endpoint === "string") await removeSubscription(req.body.endpoint, me.kind, me.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

pushRouter.post("/push/test", authAny, async (req, res) => {
  const me = who(req, res);
  if (!me) return;
  sendTestPush(me.kind, me.userId);
  res.json({ ok: true });
});
