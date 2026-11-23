// Msiri (2026-11-23), Tools > Msiri: randomisation for clinical trials. Package 1: trial setup, the allocation sequence
// (generated and locked on the server with a secret seed; reproducible and verifiable), the sealed-envelope kit
// (labels, allocation cards, log), the sequence for the trial statistician, and the tamper-evident audit trail.
// Package 3: minimisation (Pocock-Simon with a random element; kit pools per arm; replayable from the seed) and cluster
// randomisation (all clusters allocated at once, optionally within cluster groups).
// Package 2: the team (invitation codes and roles), live central randomisation (and recording sealed envelopes opened
// offline), participants, emergency unblinding, kit lists for the pharmacist, live balance. Package 3: minimisation, cluster.
// Roles: the trial's creator is the statistician (sets up, sees the sequence); PI (unblinds in emergencies); recruiter
// (randomises, at their sites); pharmacist (kit code -> arm); assessor (blinded: never sees allocations); monitor (DSMB).
// Open to all Varsitor staff and students unless the platform admin turns Msiri off (tool lock "msiri").
import { Router } from "express";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { requireTool } from "../lib/toolLocks.js";
import { ensureMsiri, audit, verifyAudit } from "../lib/msiri/store.js";
import { generate, checkSettings, newSeed, seedHash, sequenceHash, strataCells, MSIRI, minimise, kitPools, allocateClusters } from "../lib/msiri/generate.js";
import { envelopesPdf } from "../lib/msiri/pdf.js";

export const msiriRouter = Router();
msiriRouter.use("/staff/msiri", requireStaff, requireTool("msiri"));
msiriRouter.use("/student/msiri", requireStudent, requireTool("msiri"));
const bad = (status, message) => Object.assign(new Error(message), { status });
const UUID = /^[0-9a-f-]{36}$/i;
const str = (x, n) => String(x ?? "").trim().slice(0, n);

function both(method, path, fn) {
  for (const kind of ["staff", "student"]) msiriRouter[method](`/${kind}/msiri${path}`, ah((req, res) => fn(req, res, kind)));
}
async function me(req, kind) {
  await ensureMsiri();
  const r =
    kind === "staff"
      ? await pool.query("SELECT id, full_name, institution_id FROM staff WHERE id = $1", [req.staff.staffId])
      : await pool.query("SELECT id, full_name, institution_id FROM students WHERE id = $1", [req.student.studentId]);
  if (!r.rows[0]) throw bad(401, "Sign in required.");
  return { kind, id: r.rows[0].id, name: r.rows[0].full_name, institutionId: r.rows[0].institution_id };
}
async function myTrial(id, who) {
  if (!UUID.test(id || "")) throw bad(404, "This trial wasn't found.");
  const t = (await pool.query("SELECT * FROM msiri_trials WHERE id = $1 AND owner_kind = $2 AND owner_id = $3", [id, who.kind, who.id])).rows[0];
  if (!t) throw bad(404, "This trial wasn't found.");
  return t;
}

// Tidy the settings a person sends.
function clean(b) {
  const int = (x, d) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : d);
  const method = ["simple", "block", "stratified", "minimisation", "cluster"].includes(b.method) ? b.method : "block";
  const dynamic = method === "minimisation" || method === "cluster";
  return {
    design: ["parallel", "crossover", "factorial"].includes(b.design) ? b.design : "parallel",
    method,
    arms: (Array.isArray(b.arms) ? b.arms : []).slice(0, 12).map((a) => ({ name: str(a?.name, 80), ratio: int(a?.ratio, 1), description: str(a?.description, 300) })),
    blockSizes: method === "simple" || dynamic ? [] : [...new Set((Array.isArray(b.blockSizes) ? b.blockSizes : []).map((x) => int(x, 0)).filter((x) => x > 0))].sort((x, y) => x - y).slice(0, 6),
    strata:
      method === "stratified" || method === "minimisation"
        ? (Array.isArray(b.strata) ? b.strata : []).slice(0, method === "minimisation" ? 8 : 4).map((s) => ({ name: str(s?.name, 40), levels: [...new Set((Array.isArray(s?.levels) ? s.levels : []).map((l) => str(l, 40)).filter(Boolean))].slice(0, 12), weight: Math.min(5, Math.max(0.5, Number(s?.weight) || 1)) }))
        : [],
    probability: Math.min(1, Math.max(0.5, Number(b.probability) || 0.8)),
    clusters: method === "cluster" ? (Array.isArray(b.clusters) ? b.clusters : []).slice(0, 500).map((c) => ({ name: str(c?.name, 80), group: str(c?.group, 40) })).filter((c) => c.name) : [],
    listLength: int(b.listLength, 100),
    plannedN: b.plannedN ? int(b.plannedN, null) : null,
    blinded: method === "cluster" ? false : !!b.blinded,
    kitPrefix: str(b.kitPrefix, 6).toUpperCase().replace(/[^A-Z0-9]/g, "") || "K",
    concealment: dynamic ? "central" : ["central", "envelopes", "both"].includes(b.concealment) ? b.concealment : "central", // minimisation and cluster: no envelopes
  };
}
const out = (t, extra = {}) => ({
  id: t.id,
  title: t.title,
  shortName: t.short_name,
  registryId: t.registry_id,
  settings: t.settings,
  status: t.status,
  seedHash: t.seed_hash,
  sequenceHash: t.sequence_hash,
  generatedAt: t.generated_at,
  createdAt: t.created_at,
  software: MSIRI,
  role: "statistician", // the creator; members get their own role from access()
  roleName: "Trial statistician",
  ...extra,
});

both("get", "/trials", async (req, res, kind) => {
  const who = await me(req, kind);
  const own = await pool.query("SELECT * FROM msiri_trials WHERE owner_kind = $1 AND owner_id = $2 ORDER BY created_at DESC", [who.kind, who.id]);
  const mem = await pool.query("SELECT t.*, m.role AS my_role FROM msiri_team m JOIN msiri_trials t ON t.id = m.trial_id WHERE m.member_kind = $1 AND m.member_id = $2 AND m.revoked_at IS NULL ORDER BY t.created_at DESC", [who.kind, who.id]);
  res.json({ trials: [...own.rows.map((t) => out(t, { role: "statistician" })), ...mem.rows.map((t) => out(t, { role: t.my_role, settings: publicSettings(t.settings) }))] });
});

// ---------------- package 2: roles
const ROLE = { statistician: "Trial statistician", pi: "Principal investigator", recruiter: "Recruiter", pharmacist: "Pharmacist", assessor: "Outcome assessor (blinded)", monitor: "Monitor / DSMB" };
// Settings without anything that could hint at the list (block sizes help predict allocations).
const publicSettings = (s) => ({ ...s, blockSizes: s.blockSizes?.length ? ["hidden"] : [] });
async function access(id, who) {
  if (!UUID.test(id || "")) throw bad(404, "This trial wasn't found.");
  const t = (await pool.query("SELECT * FROM msiri_trials WHERE id = $1", [id])).rows[0];
  if (!t) throw bad(404, "This trial wasn't found.");
  if (t.owner_kind === who.kind && t.owner_id === who.id) return { t, role: "statistician", sites: [] };
  const m = (await pool.query("SELECT * FROM msiri_team WHERE trial_id = $1 AND member_kind = $2 AND member_id = $3 AND revoked_at IS NULL", [id, who.kind, who.id])).rows[0];
  if (!m) throw bad(404, "This trial wasn't found.");
  return { t, role: m.role, sites: m.sites || [] };
}
const need = (role, ...ok) => {
  if (!ok.includes(role)) throw bad(403, "Your role in this trial doesn't allow this.");
};
// Who may see which arm a participant is in.
const seesArm = (role, blinded) => (blinded ? ["statistician", "pharmacist", "monitor"].includes(role) : role !== "assessor");
const siteFactor = (s) => (s.strata || []).find((f) => /^(site|centre|center|clinic|hospital)s?$/i.test(f.name));
const code = () => {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.randomBytes(8);
  return `MSR-${[...b.subarray(0, 4)].map((x) => A[x % 32]).join("")}-${[...b.subarray(4)].map((x) => A[x % 32]).join("")}`;
};
async function logged(trialId, who, action, detail) {
  const c = await pool.connect();
  try {
    await audit(c, trialId, who, action, detail);
  } finally {
    c.release();
  }
}

// Join with an invitation code.
both("post", "/join", async (req, res, kind) => {
  const who = await me(req, kind);
  const c = String(req.body?.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const m = (await pool.query("SELECT * FROM msiri_team WHERE invite_code = $1 AND revoked_at IS NULL", [c])).rows[0];
  if (!m) throw bad(404, "This invitation code isn't valid. Check it with the trial statistician.");
  if (m.member_id && !(m.member_kind === who.kind && m.member_id === who.id)) throw bad(400, "This invitation has already been used by someone else. Ask for a new one.");
  const t = (await pool.query("SELECT * FROM msiri_trials WHERE id = $1", [m.trial_id])).rows[0];
  if (t.owner_kind === who.kind && t.owner_id === who.id) throw bad(400, "You created this trial, so you're already its statistician.");
  await pool.query("UPDATE msiri_team SET member_kind = $1, member_id = $2, member_name = $3, joined_at = coalesce(joined_at, now()) WHERE id = $4", [who.kind, who.id, who.name, m.id]);
  await logged(t.id, who, "joined the team", { role: m.role, sites: m.sites });
  res.json({ trialId: t.id, role: m.role });
});

both("get", "/trials/:id/team", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  need(role, "statistician", "pi");
  const r = await pool.query("SELECT id, role, sites, invite_code, note, member_name, joined_at, revoked_at, created_at FROM msiri_team WHERE trial_id = $1 ORDER BY created_at", [t.id]);
  res.json({ team: r.rows.map((m) => ({ ...m, invite_code: role === "statistician" && !m.joined_at && !m.revoked_at ? m.invite_code : null })), roles: ROLE });
});
both("post", "/trials/:id/team", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  need(role, "statistician");
  const r0 = String(req.body?.role || "");
  if (!ROLE[r0] || r0 === "statistician") throw bad(400, "Choose a role.");
  const sites = (Array.isArray(req.body?.sites) ? req.body.sites : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 20);
  const m = (await pool.query("INSERT INTO msiri_team (trial_id, role, sites, invite_code, note) VALUES ($1,$2,$3,$4,$5) RETURNING *", [t.id, r0, sites, code(), str(req.body?.note, 120) || null])).rows[0];
  await logged(t.id, who, "invitation created", { role: r0, sites, note: m.note });
  res.json({ id: m.id, code: m.invite_code });
});
both("post", "/trials/:id/team/:mid/revoke", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  need(role, "statistician");
  const m = (await pool.query("UPDATE msiri_team SET revoked_at = now() WHERE id = $1 AND trial_id = $2 AND revoked_at IS NULL RETURNING *", [req.params.mid, t.id])).rows[0];
  if (!m) throw bad(404, "Not found.");
  await logged(t.id, who, "access removed", { role: m.role, member: m.member_name });
  res.json({ ok: true });
});

// Randomise a participant (or record a sealed envelope opened at an offline site).
both("post", "/trials/:id/randomise", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role, sites } = await access(req.params.id, who);
  need(role, "statistician", "pi", "recruiter");
  if (t.status !== "locked") throw bad(400, "The trial's sequence isn't locked yet, so nobody can be randomised.");
  const b = req.body || {};
  const pid = str(b.participant, 40);
  if (!pid) throw bad(400, "Enter the participant ID.");
  if (b.eligible !== true || b.consent !== true) throw bad(400, "Confirm eligibility and consent first: a participant can't be randomised without both.");
  const S = t.settings;
  if (S.method === "minimisation" || S.method === "cluster") return dynamicRandomise(req, res, t, role, sites, who, pid, b);
  const levels = {};
  let key = "";
  let label = "All participants";
  if (S.method === "stratified") {
    const parts = [];
    for (const f of S.strata) {
      const v = str(b.levels?.[f.name], 40);
      if (!f.levels.includes(v)) throw bad(400, `Choose the participant's ${f.name.toLowerCase()}.`);
      levels[f.name] = v;
      parts.push(`${f.name}=${v}`);
    }
    key = parts.join("|");
    label = Object.values(levels).join(" · ");
    const sf = siteFactor(S);
    if (role === "recruiter" && sites.length && sf && !sites.includes(levels[sf.name])) throw bad(403, `You can randomise only at: ${sites.join(", ")}.`);
  }
  const env = b.envelopeNo ? str(b.envelopeNo, 20) : null;
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM msiri_trials WHERE id = $1 FOR UPDATE", [t.id]); // one randomisation at a time per trial
    if ((await c.query("SELECT 1 FROM msiri_participants WHERE trial_id = $1 AND lower(participant) = lower($2)", [t.id, pid])).rows[0]) throw bad(400, `${pid} has already been randomised. Each participant is randomised once.`);
    const next = (await c.query("SELECT * FROM msiri_sequence WHERE trial_id = $1 AND stratum = $2 AND used_at IS NULL ORDER BY position LIMIT 1", [t.id, key])).rows[0];
    if (!next) throw bad(400, `The list for ${label} is used up. Ask the trial statistician.`);
    let slot = next;
    let outOfOrder = false;
    if (env) {
      slot = (await c.query("SELECT * FROM msiri_sequence WHERE trial_id = $1 AND stratum = $2 AND envelope_no = $3", [t.id, key, env])).rows[0];
      if (!slot) throw bad(400, `Envelope ${env} isn't in the list for ${label}.`);
      if (slot.used_at) throw bad(400, `Envelope ${env} has already been recorded.`);
      outOfOrder = slot.position !== next.position;
    }
    await c.query("UPDATE msiri_sequence SET used_at = now(), participant = $1 WHERE trial_id = $2 AND stratum = $3 AND position = $4", [pid, t.id, key, slot.position]);
    await c.query("INSERT INTO msiri_participants (trial_id, participant, stratum, stratum_label, position, levels, via, envelope_no, randomised_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [t.id, pid, key, label, slot.position, levels, env ? "envelope" : "web", env, who.name]);
    const detail = { participant: pid, stratum: label, position: slot.position, via: env ? "envelope" : "web", envelope: env, kit: slot.kit_code || undefined, outOfOrder: outOfOrder || undefined };
    if (!S.blinded) detail.arm = S.arms[slot.arm]?.name;
    await audit(c, t.id, who, env ? "envelope recorded" : "participant randomised", detail);
    await c.query("COMMIT");
    res.json({
      participant: pid,
      stratum: label,
      at: new Date().toISOString(),
      by: who.name,
      kit: slot.kit_code,
      arm: S.blinded ? null : S.arms[slot.arm]?.name,
      envelope: env,
      warning: outOfOrder ? `Envelope ${env} was opened out of order (the next one was ${next.envelope_no}). This is recorded; tell the trial statistician.` : null,
    });
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
});

// Minimisation (next arm chosen from the balance so far) or cluster (the participant takes their cluster's arm).
async function dynamicRandomise(req, res, t, role, sites, who, pid, b) {
  const S = t.settings;
  if (b.envelopeNo) throw bad(400, "Envelopes aren't used with this method.");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM msiri_trials WHERE id = $1 FOR UPDATE", [t.id]);
    if ((await c.query("SELECT 1 FROM msiri_participants WHERE trial_id = $1 AND lower(participant) = lower($2)", [t.id, pid])).rows[0]) throw bad(400, `${pid} has already been randomised. Each participant is randomised once.`);
    let slot, label, levels = {}, how = null;
    if (S.method === "cluster") {
      const cl = S.clusters.find((x) => x.name === str(b.cluster, 80));
      if (!cl) throw bad(400, "Choose the participant's cluster.");
      if (role === "recruiter" && sites.length && !sites.includes(cl.name)) throw bad(403, `You can register participants only in: ${sites.join(", ")}.`);
      slot = (await c.query("SELECT * FROM msiri_sequence WHERE trial_id = $1 AND stratum = $2", [t.id, `cluster:${cl.name}`])).rows[0];
      label = slot.stratum_label;
      levels = { Cluster: cl.name };
      await c.query("UPDATE msiri_sequence SET used_at = coalesce(used_at, now()) WHERE trial_id = $1 AND stratum = $2", [t.id, slot.stratum]);
    } else {
      for (const f of S.strata) {
        const v = str(b.levels?.[f.name], 40);
        if (!f.levels.includes(v)) throw bad(400, `Choose the participant's ${f.name.toLowerCase()}.`);
        levels[f.name] = v;
      }
      const sf = siteFactor(S);
      if (role === "recruiter" && sites.length && sf && !sites.includes(levels[sf.name])) throw bad(403, `You can randomise only at: ${sites.join(", ")}.`);
      const prev = (await c.query("SELECT p.levels, s.arm FROM msiri_participants p JOIN msiri_sequence s ON s.trial_id = p.trial_id AND s.stratum = p.stratum AND s.position = p.position WHERE p.trial_id = $1 ORDER BY p.randomised_at, p.participant", [t.id])).rows.map((r) => ({ arm: r.arm, levels: r.levels || {} }));
      const r = minimise(S, t.seed, prev, levels, prev.length + 1);
      how = r.how;
      slot = (await c.query("SELECT * FROM msiri_sequence WHERE trial_id = $1 AND stratum = $2 AND used_at IS NULL ORDER BY position LIMIT 1", [t.id, `pool:${r.arm}`])).rows[0];
      if (!slot) throw bad(400, "The kits for one arm are used up. Ask the trial statistician.");
      await c.query("UPDATE msiri_sequence SET used_at = now(), participant = $1 WHERE trial_id = $2 AND stratum = $3 AND position = $4", [pid, t.id, slot.stratum, slot.position]);
      label = Object.values(levels).join(" · ");
    }
    await c.query("INSERT INTO msiri_participants (trial_id, participant, stratum, stratum_label, position, levels, via, randomised_by) VALUES ($1,$2,$3,$4,$5,$6,'web',$7)", [t.id, pid, slot.stratum, label, slot.position, levels, who.name]);
    const detail = { participant: pid, stratum: label, method: S.method, kit: slot.kit_code || undefined, how: how || undefined };
    if (!S.blinded) detail.arm = S.arms[slot.arm]?.name;
    await audit(c, t.id, who, S.method === "cluster" ? "participant registered in cluster" : "participant randomised (minimisation)", detail);
    await c.query("COMMIT");
    res.json({ participant: pid, stratum: label, at: new Date().toISOString(), by: who.name, kit: slot.kit_code, arm: S.blinded ? null : S.arms[slot.arm]?.name, envelope: null, warning: null });
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

both("get", "/trials/:id/participants", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  const S = t.settings;
  const rows = (await pool.query("SELECT p.*, s.arm, s.kit_code FROM msiri_participants p JOIN msiri_sequence s ON s.trial_id = p.trial_id AND s.stratum = p.stratum AND s.position = p.position WHERE p.trial_id = $1 ORDER BY p.randomised_at DESC", [t.id])).rows;
  const arm = seesArm(role, S.blinded);
  res.json({
    role,
    participants: rows.map((r) => ({
      participant: r.participant,
      stratum: r.stratum_label,
      at: r.randomised_at,
      by: r.randomised_by,
      via: r.via,
      envelope: r.envelope_no,
      kit: role === "assessor" ? null : r.kit_code,
      arm: arm || r.unblinded_at && ["pi", "statistician"].includes(role) ? S.arms[r.arm]?.name : null,
      unblinded: r.unblinded_at ? { at: r.unblinded_at, by: r.unblinded_by, reason: role === "assessor" ? null : r.unblind_reason } : null,
    })),
  });
});

// Emergency unblinding (PI or statistician): the reason is required and logged.
both("post", "/trials/:id/participants/:pid/unblind", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  need(role, "pi", "statistician");
  if (!t.settings.blinded) throw bad(400, "This trial isn't blinded.");
  const reason = str(req.body?.reason, 500);
  if (reason.length < 10) throw bad(400, "Give the clinical reason for unblinding (it goes in the audit trail).");
  const p = (await pool.query("SELECT p.*, s.arm FROM msiri_participants p JOIN msiri_sequence s ON s.trial_id = p.trial_id AND s.stratum = p.stratum AND s.position = p.position WHERE p.trial_id = $1 AND p.participant = $2", [t.id, req.params.pid])).rows[0];
  if (!p) throw bad(404, "This participant wasn't found.");
  await pool.query("UPDATE msiri_participants SET unblinded_at = coalesce(unblinded_at, now()), unblinded_by = coalesce(unblinded_by, $1), unblind_reason = coalesce(unblind_reason, $2) WHERE trial_id = $3 AND participant = $4", [who.name, reason, t.id, p.participant]);
  await logged(t.id, who, "EMERGENCY UNBLINDING", { participant: p.participant, reason });
  res.json({ participant: p.participant, arm: t.settings.arms[p.arm]?.name });
});

// Kit list for the pharmacist (kit code -> arm), to label the packs. Logged.
both("get", "/trials/:id/kits.csv", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  need(role, "pharmacist", "statistician");
  if (!t.settings.blinded) throw bad(400, "This trial doesn't use kit codes.");
  const rows = (await pool.query("SELECT kit_code, arm, stratum_label, used_at, participant FROM msiri_sequence WHERE trial_id = $1 ORDER BY kit_code", [t.id])).rows;
  const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
  const csv = [`# ${t.title} - CONFIDENTIAL kit list (kit code to arm). For the pharmacist only.`, "kit_code,arm,stratum,used,participant", ...rows.map((r) => [q(r.kit_code), q(t.settings.arms[r.arm]?.name), q(r.stratum_label), r.used_at ? "yes" : "", q(r.participant)].join(","))].join("\r\n");
  await logged(t.id, who, "kit list downloaded", {});
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${(t.short_name || "trial").replace(/[^\w-]+/g, "_")} kit list CONFIDENTIAL.csv"`);
  res.send("\ufeff" + csv);
});

both("post", "/trials", async (req, res, kind) => {
  const who = await me(req, kind);
  const b = req.body || {};
  const title = str(b.title, 300);
  if (!title) throw bad(400, "Give the trial a title.");
  const settings = clean(b.settings || { arms: [{ name: "Intervention", ratio: 1 }, { name: "Control", ratio: 1 }], blockSizes: [4, 6], method: "block" });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const t = (await c.query("INSERT INTO msiri_trials (owner_kind, owner_id, institution_id, title, short_name, registry_id, settings) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *", [who.kind, who.id, who.institutionId, title, str(b.shortName, 40) || null, str(b.registryId, 60) || null, settings])).rows[0];
    await audit(c, t.id, who, "trial created", { title });
    await c.query("COMMIT");
    res.json(out(t));
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
});

both("get", "/trials/:id", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role, sites } = await access(req.params.id, who);
  const counts = (await pool.query("SELECT stratum, stratum_label, arm, count(*)::int AS n, count(used_at)::int AS used FROM msiri_sequence WHERE trial_id = $1 GROUP BY stratum, stratum_label, arm ORDER BY stratum, arm", [t.id])).rows;
  const unblindedView = ["statistician", "monitor"].includes(role) || (!t.settings.blinded && role !== "assessor");
  // Blinded roles see only how many were randomised per stratum, never per arm (and never the planned list).
  const shown = unblindedView ? counts.map((c) => (role === "statistician" ? c : { ...c, n: null })) : Object.values(counts.reduce((m, c) => ((m[c.stratum] = m[c.stratum] || { stratum: c.stratum, stratum_label: c.stratum_label, arm: null, n: null, used: 0 }), (m[c.stratum].used += c.used), m), {}));
  let randomised = counts.reduce((a, c) => a + c.used, 0);
  if (t.settings.method === "cluster") randomised = Number((await pool.query("SELECT count(*)::int AS n FROM msiri_participants WHERE trial_id = $1", [t.id])).rows[0].n);
  // Minimisation: balance on each factor level by arm (what minimisation is meant to keep even).
  let margins = null;
  if (t.settings.method === "minimisation" && unblindedView) {
    const ps = (await pool.query("SELECT p.levels, s.arm FROM msiri_participants p JOIN msiri_sequence s ON s.trial_id = p.trial_id AND s.stratum = p.stratum AND s.position = p.position WHERE p.trial_id = $1", [t.id])).rows;
    margins = t.settings.strata.flatMap((f) => f.levels.map((l) => ({ factor: f.name, level: l, arms: t.settings.arms.map((_, i) => ps.filter((p) => p.arm === i && p.levels?.[f.name] === l).length) })));
  }
  // Cluster: each cluster's arm and how many participants it has registered.
  let clusters = null;
  if (t.settings.method === "cluster") {
    const pc = (await pool.query("SELECT stratum, count(*)::int AS n FROM msiri_participants WHERE trial_id = $1 GROUP BY stratum", [t.id])).rows;
    const sq = (await pool.query("SELECT stratum, stratum_label, arm FROM msiri_sequence WHERE trial_id = $1 ORDER BY stratum_label", [t.id])).rows;
    clusters = sq.map((x) => ({ name: x.stratum.slice(8), label: x.stratum_label, arm: unblindedView ? t.settings.arms[x.arm]?.name : null, participants: pc.find((p) => p.stratum === x.stratum)?.n || 0 }));
  }
  if (t.settings.method === "minimisation" && !unblindedView) shown.splice(0, shown.length, { stratum: "all", stratum_label: "All participants", arm: null, n: null, used: randomised });
  res.json(out(t, { role, roleName: ROLE[role], sites, counts: shown, randomised, margins, clusters, settings: role === "statistician" ? t.settings : publicSettings(t.settings), seedHash: t.seed_hash, audit: ["statistician", "pi", "monitor"].includes(role) ? await verifyAudit(t.id) : null }));
});

both("put", "/trials/:id", async (req, res, kind) => {
  const who = await me(req, kind);
  const t = await myTrial(req.params.id, who);
  if (t.status !== "draft") throw bad(400, "The sequence is locked: settings can't change. (Before anyone is randomised you can unlock it from the Setup tab.)");
  const b = req.body || {};
  const settings = clean(b.settings || t.settings);
  const r = await pool.query("UPDATE msiri_trials SET title = $1, short_name = $2, registry_id = $3, settings = $4, updated_at = now() WHERE id = $5 RETURNING *", [str(b.title, 300) || t.title, str(b.shortName, 40) || null, str(b.registryId, 60) || null, settings, t.id]);
  res.json(out(r.rows[0]));
});

// The stored list for any method: blocks per stratum, kit pools (minimisation) or the cluster allocation.
const buildList = (S, seed) => (S.method === "minimisation" ? kitPools(S, seed) : S.method === "cluster" ? allocateClusters(S, seed) : generate(S, seed));
const listOrder = (S, seed) => [...new Set(buildList(S, seed).map((x) => x.stratum))];

// Generate and lock the sequence (a new secret seed each time).
both("post", "/trials/:id/generate", async (req, res, kind) => {
  const who = await me(req, kind);
  const t = await myTrial(req.params.id, who);
  if (t.status !== "draft") throw bad(400, "The sequence is already locked.");
  const err = checkSettings(t.settings);
  if (err) throw bad(400, err);
  const seed = newSeed();
  const seq = buildList(t.settings, seed);
  const sh = sequenceHash(seq);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM msiri_sequence WHERE trial_id = $1", [t.id]);
    for (let k = 0; k < seq.length; k += 2000) {
      const part = seq.slice(k, k + 2000);
      await c.query(
        `INSERT INTO msiri_sequence (trial_id, stratum, stratum_label, position, block_no, block_size, arm, kit_code, envelope_no)
         SELECT $1, * FROM unnest($2::text[], $3::text[], $4::int[], $5::int[], $6::int[], $7::int[], $8::text[], $9::text[])`,
        [t.id, part.map((s) => s.stratum), part.map((s) => s.stratumLabel), part.map((s) => s.position), part.map((s) => s.block), part.map((s) => s.blockSize), part.map((s) => s.arm), part.map((s) => s.kit), part.map((s) => s.envelope)]
      );
    }
    const r = await c.query("UPDATE msiri_trials SET seed = $1, seed_hash = $2, sequence_hash = $3, generated_at = now(), status = 'locked', updated_at = now() WHERE id = $4 RETURNING *", [seed, seedHash(seed), sh, t.id]);
    await audit(c, t.id, who, "sequence generated and locked", { method: t.settings.method, slots: seq.length, seedHash: seedHash(seed), sequenceHash: sh, settings: t.settings });
    await c.query("COMMIT");
    res.json(out(r.rows[0]));
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
});

// Unlock (discard the sequence) - only while nobody has been randomised; logged with a reason.
both("post", "/trials/:id/unlock", async (req, res, kind) => {
  const who = await me(req, kind);
  const t = await myTrial(req.params.id, who);
  const reason = str(req.body?.reason, 500);
  if (reason.length < 5) throw bad(400, "Give the reason for discarding the sequence (it goes in the audit trail).");
  const used = (await pool.query("SELECT count(*)::int AS n FROM msiri_sequence WHERE trial_id = $1 AND used_at IS NOT NULL", [t.id])).rows[0].n;
  if (used) throw bad(400, "Participants have already been randomised, so the sequence can't be discarded.");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM msiri_sequence WHERE trial_id = $1", [t.id]);
    const r = await c.query("UPDATE msiri_trials SET status = 'draft', seed = NULL, sequence_hash = NULL, updated_at = now() WHERE id = $1 RETURNING *", [t.id]);
    await audit(c, t.id, who, "sequence discarded", { reason, oldSeedHash: t.seed_hash, oldSequenceHash: t.sequence_hash });
    await c.query("COMMIT");
    res.json(out(r.rows[0]));
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
});

// Regenerate from the seed and compare; check the audit chain.
both("get", "/trials/:id/verify", async (req, res, kind) => {
  const who = await me(req, kind);
  const t = await myTrial(req.params.id, who);
  if (!t.seed) throw bad(400, "There's no sequence yet.");
  const again = sequenceHash(buildList(t.settings, t.seed));
  const stored = (await pool.query("SELECT stratum, position, arm, kit_code FROM msiri_sequence WHERE trial_id = $1", [t.id])).rows;
  const order = listOrder(t.settings, t.seed);
  stored.sort((a, b) => order.indexOf(a.stratum) - order.indexOf(b.stratum) || a.position - b.position);
  const storedHash = sequenceHash(stored.map((s) => ({ stratum: s.stratum, position: s.position, arm: s.arm, kit: s.kit_code })));
  // Minimisation: replay every allocation from the seed, in the order participants were randomised.
  let replay = null;
  if (t.settings.method === "minimisation") {
    const ps = (await pool.query("SELECT p.participant, p.levels, s.arm FROM msiri_participants p JOIN msiri_sequence s ON s.trial_id = p.trial_id AND s.stratum = p.stratum AND s.position = p.position WHERE p.trial_id = $1 ORDER BY p.randomised_at, p.participant", [t.id])).rows;
    const prev = [];
    let mismatch = null;
    ps.forEach((p, k) => {
      const r = minimise(t.settings, t.seed, prev, p.levels || {}, k + 1);
      if (r.arm !== p.arm && !mismatch) mismatch = p.participant;
      prev.push({ arm: p.arm, levels: p.levels || {} });
    });
    replay = { participants: ps.length, ok: !mismatch, firstMismatch: mismatch };
  }
  res.json({ fromSeed: again === t.sequence_hash, stored: storedHash === t.sequence_hash, replay, audit: await verifyAudit(t.id) });
});

// The full sequence for the trial statistician (CSV), with the seed so it can be reproduced. Logged.
both("get", "/trials/:id/sequence.csv", async (req, res, kind) => {
  const who = await me(req, kind);
  const t = await myTrial(req.params.id, who);
  if (!t.seed) throw bad(400, "There's no sequence yet.");
  const rows = (await pool.query("SELECT * FROM msiri_sequence WHERE trial_id = $1 ORDER BY stratum, position", [t.id])).rows;
  const order = listOrder(t.settings, t.seed);
  rows.sort((a, b) => order.indexOf(a.stratum) - order.indexOf(b.stratum) || a.position - b.position);
  const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
  const csv = [
    `# ${t.title}${t.registry_id ? ` (${t.registry_id})` : ""} - CONFIDENTIAL allocation sequence. ${MSIRI.name} version ${MSIRI.version} (Varsitor). Generated ${new Date(t.generated_at).toISOString()}.`,
    `# Seed (keep secret): ${t.seed}  Seed SHA-256: ${t.seed_hash}  Sequence SHA-256: ${t.sequence_hash}`,
    ["stratum", "position", "block", "block_size", "arm", "kit_code", "envelope", "used_at", "participant"].join(","),
    ...rows.map((r) => [q(r.stratum_label), r.position, r.block_no ?? "", r.block_size ?? "", q(t.settings.arms[r.arm]?.name), q(r.kit_code), q(r.envelope_no), r.used_at ? new Date(r.used_at).toISOString() : "", q(r.participant)].join(",")),
  ].join("\r\n");
  const c = await pool.connect();
  try {
    await audit(c, t.id, who, "sequence exported", {});
  } finally {
    c.release();
  }
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${(t.short_name || "trial").replace(/[^\w-]+/g, "_")} allocation sequence CONFIDENTIAL.csv"`);
  res.send("﻿" + csv);
});

// Sealed-envelope kit: ?part=labels | cards | log
both("get", "/trials/:id/envelopes", async (req, res, kind) => {
  const who = await me(req, kind);
  const t = await myTrial(req.params.id, who);
  if (!t.seed) throw bad(400, "Generate the sequence first.");
  if (["minimisation", "cluster"].includes(t.settings.method)) throw bad(400, "Sealed envelopes can't be used with minimisation or cluster allocation: each allocation depends on the ones before (minimisation) or all clusters are allocated at once (cluster).");
  const part = ["labels", "cards", "log"].includes(req.query.part) ? req.query.part : "labels";
  const rows = (await pool.query("SELECT * FROM msiri_sequence WHERE trial_id = $1 ORDER BY stratum, position", [t.id])).rows;
  const order = strataCells(t.settings.method === "stratified" ? t.settings.strata : []).map((x) => x.key);
  rows.sort((a, b) => order.indexOf(a.stratum) - order.indexOf(b.stratum) || a.position - b.position);
  const items = rows.map((r) => ({ envelope: r.envelope_no, stratumLabel: r.stratum_label, armName: t.settings.arms[r.arm]?.name, kit: r.kit_code }));
  const buf = await envelopesPdf({ trial: t, items, part });
  const c = await pool.connect();
  try {
    await audit(c, t.id, who, `envelope ${part} downloaded`, { count: items.length });
  } finally {
    c.release();
  }
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${(t.short_name || "trial").replace(/[^\w-]+/g, "_")} envelope ${part}.pdf"`);
  res.send(buf);
});

both("get", "/trials/:id/audit", async (req, res, kind) => {
  const who = await me(req, kind);
  const { t, role } = await access(req.params.id, who);
  need(role, "statistician", "pi", "monitor");
  const rows = (await pool.query("SELECT id, at, actor_name, action, detail, hash FROM msiri_audit WHERE trial_id = $1 ORDER BY id DESC LIMIT 500", [t.id])).rows;
  res.json({ entries: rows.map((r) => ({ ...r, detail: r.detail && { ...r.detail, settings: undefined } })), check: await verifyAudit(t.id) });
});
