// Tool switches (2026-11-23): who may see which tools. Signed-in people read them (the Tools page greys out what is
// off); the platform admin turns tools on and off.
import { Router } from "express";
import { requireStaff, requireStudent, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { toolLocks, setToolLock, TOOL_KEYS } from "../lib/toolLocks.js";

export const toolLocksRouter = Router();
toolLocksRouter.get("/staff/tool-locks", requireStaff, ah(async (req, res) => res.json({ locks: await toolLocks() })));
toolLocksRouter.get("/student/tool-locks", requireStudent, ah(async (req, res) => res.json({ locks: await toolLocks() })));
toolLocksRouter.get("/platform-admin/tool-locks", requireStaff, requirePlatformAdmin, ah(async (req, res) => res.json({ locks: await toolLocks(), tools: TOOL_KEYS })));
toolLocksRouter.put("/platform-admin/tool-locks/:key", requireStaff, requirePlatformAdmin, ah(async (req, res) => res.json({ locks: await setToolLock(req.params.key, !!req.body?.off) })));
