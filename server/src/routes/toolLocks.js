// Tool access (2026-11-23; staff / students and pilot 2026-11-25): signed-in people read what is closed for them (the Tools page
// greys it out); the platform admin closes and opens tools per audience and keeps the pilot list.
import { Router } from "express";
import { requireStaff, requireStudent, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { listAddons, setAddon, removeAddon, PLAN_GATED, planEnforcing } from "../lib/toolPlans.js";
import { toolAccess, setToolAccess, setToolLock, setAllAccess, myTools, listPilot, addPilot, removePilot, TOOL_KEYS } from "../lib/toolLocks.js";

export const toolLocksRouter = Router();
// `locks` = closed for this person and not in the pilot (what to grey out); `closed` and `pilot` let the page say "not open yet".
toolLocksRouter.get("/staff/tool-locks", requireStaff, ah(async (req, res) => res.json(await myTools({ kind: "staff", id: req.staff.staffId, institutionId: req.staff.institutionId, isPlatformAdmin: !!req.staff.isPlatformAdmin }))));
toolLocksRouter.get("/student/tool-locks", requireStudent, ah(async (req, res) => res.json(await myTools({ kind: "student", id: req.student.studentId, institutionId: req.student.institutionId }))));

const admin = [requireStaff, requirePlatformAdmin];
const send = (res, fn) => fn().then((d) => res.json(d)).catch((e) => res.status(e.status || 500).json({ error: e.message, matches: e.matches }));
toolLocksRouter.get("/platform-admin/tool-locks", ...admin, ah(async (req, res) => res.json({ access: await toolAccess(), tools: TOOL_KEYS, pilot: await listPilot() })));
// the old switch (closed or open for both audiences)
toolLocksRouter.put("/platform-admin/tool-locks/:key", ...admin, (req, res) => send(res, async () => (await setToolLock(req.params.key, !!req.body?.off), { access: await toolAccess() })));
// per audience: { staff?: bool, students?: bool }, true = closed
toolLocksRouter.put("/platform-admin/tool-access/:key", ...admin, (req, res) => send(res, async () => (await setToolAccess(req.params.key, req.body || {}), { access: await toolAccess() })));
// every tool at once: { audience: "staff" | "students" | "both", closed: bool }
toolLocksRouter.post("/platform-admin/tool-access", ...admin, (req, res) => send(res, async () => (await setAllAccess(req.body?.audience, !!req.body?.closed), { access: await toolAccess() })));
toolLocksRouter.post("/platform-admin/tool-pilot", ...admin, (req, res) => send(res, async () => ({ added: await addPilot({ ...(req.body || {}), addedBy: req.staff.staffId }), pilot: await listPilot() })));
toolLocksRouter.delete("/platform-admin/tool-pilot/:id", ...admin, (req, res) => send(res, async () => (await removePilot(req.params.id), { pilot: await listPilot() })));

// Tools on each university's plan, and the ones the platform admin has added to one university.
toolLocksRouter.get("/platform-admin/tool-addons", ...admin, ah(async (req, res) => res.json({ tools: Object.fromEntries(PLAN_GATED.map((k) => [k, TOOL_KEYS[k]])), enforcing: planEnforcing(), institutions: await listAddons() })));
toolLocksRouter.put("/platform-admin/tool-addons/:institutionId/:tool", ...admin, (req, res) => send(res, async () => (await setAddon(req.params.institutionId, req.params.tool, req.body || {}, req.staff.staffId), { institutions: await listAddons() })));
toolLocksRouter.delete("/platform-admin/tool-addons/:institutionId/:tool", ...admin, (req, res) => send(res, async () => (await removeAddon(req.params.institutionId, req.params.tool), { institutions: await listAddons() })));
