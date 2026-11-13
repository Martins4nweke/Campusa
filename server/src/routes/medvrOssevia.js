// Platform admin: every Ossevia Study account, its trial or plan, and when it was last used (13 Nov 2026).
// Shows account facts only (name, email, role, country, status, last sign-in, device and lecture counts).
// It never shows notes or anything a person studied. Platform admin only; the CSV uses the same checks.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { ensureStudyTables } from "../lib/studyAuth.js";
import { ensureEntitlementTables } from "../lib/entitlements.js";
import { ensureDeviceTables } from "../lib/osseviaDevices.js";
import { settleEntitlement } from "../lib/entitlementLogic.js";
import { csvCell } from "./medvrNoteCheck.js";

export const medvrOsseviaRouter = Router();
const admin = [requireStaff, requirePlatformAdmin];
const DAY = 86_400_000;

export function describeAccount(r, now = Date.now()) {
  if (!r.email_verified) return { status: "Not confirmed", daysLeft: null };
  if (!r.source) return { status: "No trial started", daysLeft: null };
  const left = settleEntitlement({ remainingSec: r.remaining_sec, clockStartedAt: r.clock_started_at }, false, now).remainingSec / 86400;
  const live = left > 0;
  const daysLeft = Math.round(left * 10) / 10;
  if (r.source === "trial") return { status: live ? "Trial" : "Trial ended", daysLeft };
  if (r.source === "granted") return { status: live ? "Granted" : "Granted, ended", daysLeft };
  return { status: live ? "Subscribed" : "Subscription ended", daysLeft };
}

async function loadAccounts() {
  await ensureStudyTables();
  await ensureEntitlementTables();
  await ensureDeviceTables();
  const rows = (await pool.query(
    `SELECT u.id, u.email, u.full_name, u.role, u.institution, u.country, u.email_verified, u.created_at, u.last_login_at,
            e.source, e.plan_key, e.remaining_sec, e.clock_started_at,
            (SELECT count(*)::int FROM ossevia_devices d WHERE d.holder_id = u.id::text) AS devices
       FROM study_users u
       LEFT JOIN LATERAL (
         SELECT source, plan_key, remaining_sec, clock_started_at FROM entitlements
          WHERE scope = 'person' AND holder_id = u.id
          ORDER BY (source = 'paid') DESC, (source = 'granted') DESC, updated_at DESC LIMIT 1) e ON true
      ORDER BY u.created_at DESC LIMIT 5000`)).rows;
  const lectures = new Map();
  try {
    for (const l of (await pool.query("SELECT host_id::text AS id, count(*)::int AS n FROM study_lectures GROUP BY host_id")).rows) lectures.set(l.id, l.n);
  } catch { /* the lectures table may not exist yet */ }
  const now = Date.now();
  return rows.map((r) => ({
    id: r.id, email: r.email, name: r.full_name, role: r.role, country: r.country || "", institution: r.institution || "",
    plan: r.plan_key || "", devices: r.devices || 0, lectures: lectures.get(String(r.id)) || 0,
    signedUp: r.created_at, lastSignIn: r.last_login_at, ...describeAccount(r, now),
  }));
}

medvrOsseviaRouter.get("/platform-admin/ossevia/accounts", ...admin, ah(async (_req, res) => {
  const all = await loadAccounts();
  const now = Date.now();
  const byStatus = {};
  const byCountry = {};
  let active7 = 0;
  let new7 = 0;
  for (const a of all) {
    byStatus[a.status] = (byStatus[a.status] || 0) + 1;
    const c = a.country || "Not given";
    byCountry[c] = (byCountry[c] || 0) + 1;
    if (a.lastSignIn && now - new Date(a.lastSignIn).getTime() < 7 * DAY) active7++;
    if (now - new Date(a.signedUp).getTime() < 7 * DAY) new7++;
  }
  const countries = Object.entries(byCountry).sort((x, y) => y[1] - x[1]).slice(0, 12).map(([country, n]) => ({ country, n }));
  res.json({ total: all.length, byStatus, countries, active7, new7, accounts: all.slice(0, 1000) });
}));

medvrOsseviaRouter.get("/platform-admin/ossevia/accounts.csv", ...admin, ah(async (_req, res) => {
  const all = await loadAccounts();
  const head = ["Name", "Email", "Role", "Country", "Institution", "Status", "Plan", "Days left", "Signed up", "Last sign-in", "Devices", "Lectures hosted"];
  const lines = [head.map(csvCell).join(",")].concat(
    all.map((a) => [a.name, a.email, a.role, a.country, a.institution, a.status, a.plan, a.daysLeft, a.signedUp, a.lastSignIn, a.devices, a.lectures].map(csvCell).join(","))
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ossevia-accounts.csv"');
  res.send("\ufeff" + lines.join("\r\n") + "\r\n");
}));