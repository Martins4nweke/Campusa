// "Make 3D-ready" for Ossevia Study (2026-11-01): Claude reads a lecturer's note and says which phrases should open
// which 3D view. Claude may only pick from the list of views the page sends (checked again here), and every phrase
// must really be in the note. One conversion is taken first and given back if anything fails.
import { Router } from "express";
import { requireStudyUser } from "../lib/studyAuth.js";
import { requireStaff } from "../lib/auth.js";
import { medvrAllowedForStaff, whoFromStaff } from "../lib/medvrAccess.js";
import { recordUsage } from "../lib/usage.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { spendConversion, refundConversion, aiStatus } from "../lib/aiCredits.js";

export const make3dRouter = Router();

const MODEL = process.env.MEDVR_AI_MODEL || "claude-haiku-5-5";
const MAX_NOTE = 15000;
const MAX_VIEWS = 40;
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

const SYSTEM = `You help a lecturer prepare study notes for a 3D anatomy and physiotherapy lab.
You are given the notes and a fixed list of 3D views (id | title | words that already trigger it).
Choose the phrases in the notes that should open one of those views. Rules:
- Use ONLY ids from the list. Never invent an id.
- "phrase" must be copied exactly from the notes (3 to 8 words, a distinctive part of a sentence, same spelling), and must be enough to show which sentence is meant.
- Pick the most fitting view for each sentence; skip sentences that no listed view fits.
- At most ${MAX_VIEWS} entries. Do not repeat a phrase.
Answer with JSON only, no other text: {"views":[{"phrase":"...","conceptId":"..."}]}`;

async function askClaude(text, concepts) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw Object.assign(new Error("The AI service is not set up yet."), { status: 503 });
  const list = concepts.map((c) => `${c.id} | ${c.title} | ${(c.words || []).join(", ")}`).join("\n");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 3000,
        system: SYSTEM,
        messages: [{ role: "user", content: `3D VIEWS:\n${list}\n\nNOTES:\n${text}` }],
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("[make3d] Claude error", r.status, data?.error?.message || "");
      throw Object.assign(new Error("The AI service could not do this just now. Please try again."), { status: 502 });
    }
    recordUsage({ kind: "make3d", model: MODEL, input: data.usage?.input_tokens, output: data.usage?.output_tokens });
    return (data.content || []).map((b) => b.text || "").join("");
  } finally {
    clearTimeout(timer);
  }
}

// Pure and exported so it can be tested: keep only views that are valid and really in the note.
export function cleanViews(raw, text, ids) {
  let j;
  try {
    const m = String(raw).match(/\{[\s\S]*\}/);
    j = JSON.parse(m ? m[0] : raw);
  } catch {
    return null;
  }
  const hay = norm(text);
  const seen = new Set();
  const out = [];
  for (const v of Array.isArray(j?.views) ? j.views : []) {
    const phrase = String(v?.phrase || "").replace(/\s+/g, " ").trim();
    const id = String(v?.conceptId || "");
    if (phrase.length < 3 || phrase.length > 90 || !ids.has(id)) continue;
    if (!hay.includes(norm(phrase)) || seen.has(norm(phrase))) continue;
    seen.add(norm(phrase));
    out.push({ phrase, conceptId: id });
    if (out.length >= MAX_VIEWS) break;
  }
  return out;
}

make3dRouter.post("/study/make-3d-ready", requireStudyUser, rateLimit({ name: "study-make3d", max: 30, minutes: 60, who: (r) => r.study?.studyUserId }));
// Shared by the Study route and the Varsitor staff route: read the note and 3D list, spend one conversion, ask Claude.
async function runMake3d(req, res, who) {
  const text = String(req.body?.text || "").slice(0, MAX_NOTE);
  const concepts = (Array.isArray(req.body?.concepts) ? req.body.concepts : [])
    .slice(0, 300)
    .map((c) => ({ id: String(c?.id || "").slice(0, 80), title: String(c?.title || "").slice(0, 120), words: (Array.isArray(c?.words) ? c.words : []).slice(0, 8).map((w) => String(w).slice(0, 40)) }))
    .filter((c) => c.id);
  if (text.trim().length < 40) return res.status(400).json({ error: "This note is too short to make 3D-ready." });
  if (!concepts.length) return res.status(400).json({ error: "The 3D list is missing. Please reload the page." });
  const spent = await spendConversion(who, "study-make-3d");
  if (!spent.ok) return res.status(spent.status || 402).json({ error: spent.reason });
  try {
    const raw = await askClaude(text, concepts);
    const views = cleanViews(raw, text, new Set(concepts.map((c) => c.id)));
    if (!views) throw Object.assign(new Error("The AI answer could not be read. Please try again."), { status: 502 });
    if (!views.length) await refundConversion(spent.id).catch(() => {}); // nothing found: no charge
    const st = await aiStatus(who).catch(() => null);
    res.json({ views, left: st ? (Number.isFinite(st.left) ? st.left + st.topupLeft : null) : null });
  } catch (err) {
    await refundConversion(spent.id).catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Something went wrong. Please try again." });
  }
}

make3dRouter.post(
  "/study/make-3d-ready",
  requireStudyUser,
  ah(async (req, res) => {
    if (req.study.role !== "lecturer") return res.status(403).json({ error: "Make 3D-ready is for lecturers." });
    const who = { kind: "staff", id: req.study.studyUserId, institutionId: null, departmentId: null };
    return runMake3d(req, res, who);
  })
);

// Varsitor staff preparing a lecture: the conversion comes from the institution's, the department's or their own pool.
make3dRouter.post("/staff/make-3d-ready", requireStaff, rateLimit({ name: "staff-make3d", max: 30, minutes: 60, who: (r) => r.staff?.staffId }));
make3dRouter.post(
  "/staff/make-3d-ready",
  requireStaff,
  ah(async (req, res) => {
    if (!(await medvrAllowedForStaff(req.staff))) return res.status(402).json({ error: "Ossevia needs a plan. Open Subscription to start or renew one." });
    return runMake3d(req, res, await whoFromStaff(req.staff));
  })
);