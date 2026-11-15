// Meetings v2, stage A2 (2026-11-15): ringing, invite reminders, quiet hours, "busy", and the field-test log.
// See DECISIONS.md "Meetings v2 stage A2".
//
//  - When a meeting is running and someone is invited (or a planned meeting is started by its host), the invited
//    people's phones and open Varsitor pages ring for 30 seconds with Accept / Decline. No answer = "missed", and the
//    meeting stays in their list with a Join button. The host sees who accepted, declined, missed or is busy, and can
//    ring again.
//  - A person whose open Varsitor page is in a live lecture, an exam or another meeting is "busy" and is not rung.
//  - A student calling a staff member outside call hours (Platform admin > Meetings, default 07:00 to 20:00, in
//    MEETING_TIMEZONE, default Africa/Lagos) does not ring them: a missed-call note is left instead.
//  - Planned meetings: invited people get a reminder 10 minutes before the start.
//  - Field-test log: the host ticks it for one meeting; connection quality and events are kept 14 days and only the
//    platform admin can see them.
// Everything is switched off with "Ringing" / "Field-test log" in Platform admin > Meetings.
import crypto from "node:crypto";
import { pool } from "../db/pool.js";
import { notifyMeetingPeople } from "./push.js";
import { ensureMeetingV2Schema, meetingSettings, meetingDisplayName, institutionLabel, personOf } from "./meetingRules.js";

export const RING_SECONDS = 30;
export const TEST_LOG_DAYS = 14;
export const REMIND_MINUTES = 10;
const TZ = process.env.MEETING_TIMEZONE || "Africa/Lagos";

// ---------- small helpers ----------
export function hourIn(date = new Date(), tz = TZ) {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(date)) % 24;
  } catch {
    return date.getUTCHours();
  }
}
// Call hours are [quietStart, quietEnd): 7 and 20 mean 07:00 to 19:59 may ring.
export function quietNow(limits, date = new Date()) {
  const h = hourIn(date);
  const a = Number(limits?.quietStart ?? 7);
  const b = Number(limits?.quietEnd ?? 20);
  if (a === b) return false;
  return a < b ? !(h >= a && h < b) : !(h >= a || h < b);
}
const clockAt = (d) => {
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(d));
  } catch {
    return new Date(d).toISOString().slice(11, 16);
  }
};
const secret = () => process.env.LIVEKIT_API_SECRET || process.env.JWT_SECRET || "varsitor-dev-secret-change-me";
export const declineSig = (meetingId, kind, id) => crypto.createHmac("sha256", secret()).update(`decline|${meetingId}|${kind}|${id}`).digest("hex").slice(0, 32);
const apiBase = () => String(process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");

export const meetingLabel = (m) => (m.brand?.name ? `${m.brand.name} Meeting` : meetingDisplayName(m.inst, m.audience));
const pageFor = (kind, code) => `/${kind === "student" ? "student" : "staff"}/meetings?ring=${encodeURIComponent(code)}`;

// ---------- the field-test log ----------
// at: when it happened on the person's device (ms); used when it is within the last hour, otherwise the time it arrives.
export async function testLog(m, who, name, kind, data, at = null) {
  if (!m?.test_log) return;
  if (!(await meetingSettings(m.institution_id)).features.testLog) return;
  const when = Number.isFinite(at) && Math.abs(Date.now() - at) < 3600000 ? new Date(at) : new Date();
  await pool
    .query("INSERT INTO meeting_test_log (meeting_id, who, name, kind, data, at) VALUES ($1,$2,$3,$4,$5,$6)", [m.id, String(who).slice(0, 80), name ? String(name).slice(0, 120) : null, String(kind).slice(0, 40), data ? JSON.stringify(data).slice(0, 4000) : null, when])
    .catch(() => {});
}

// ---------- ringing ----------
// Rings that were not answered in 30 seconds become "missed". Scoped to one meeting or one person when given.
export async function settleRings({ meetingId = null, kind = null, id = null } = {}) {
  await ensureMeetingV2Schema();
  const r = await pool.query(
    `UPDATE meeting_invites i SET ring_status = 'missed'
       FROM staff_meetings m
      WHERE m.id = i.meeting_id AND i.ring_status = 'ringing'
        AND (i.ring_at < now() - make_interval(secs => $4) OR m.ended_at IS NOT NULL)
        AND ($1::uuid IS NULL OR i.meeting_id = $1) AND ($2::text IS NULL OR i.user_kind = $2) AND ($3::uuid IS NULL OR i.user_id = $3)
      RETURNING i.meeting_id, i.user_kind, i.user_id, m.test_log, m.institution_id`,
    [meetingId, kind, id, RING_SECONDS]
  );
  for (const x of r.rows) if (x.test_log) await testLog({ id: x.meeting_id, test_log: true, institution_id: x.institution_id }, `${x.user_kind}-${x.user_id}`, null, "ring_missed", null);
  return r.rowCount;
}

const NOT_AGAIN = ["accepted", "ringing"];

// Ring people invited to a running meeting. people = [{kind, id}] or null for everyone invited who has not joined
// or accepted. again = the host pressed "Ring again". Returns counts.
export async function ringPeople(m, people = null, { again = false } = {}) {
  const out = { rang: 0, busy: 0, quiet: 0, skipped: 0 };
  if (!m || m.ended_at || (m.scheduled_at && !m.begun_at)) return out;
  await ensureMeetingV2Schema();
  const { features, limits } = await meetingSettings(m.institution_id);
  if (!features.ringing) return out;
  await settleRings({ meetingId: m.id });
  const maxRings = m.host_kind === "student" ? 3 : 5;
  const rows = (
    await pool.query(
      `SELECT user_kind, user_id, status, ring_status, ring_count FROM meeting_invites
        WHERE meeting_id = $1 AND status <> 'joined'`,
      [m.id]
    )
  ).rows;
  const wanted = people ? new Set(people.map((p) => `${p.kind}:${p.id}`)) : null;
  const targets = [];
  for (const r of rows) {
    if (wanted && !wanted.has(`${r.user_kind}:${r.user_id}`)) continue;
    if (NOT_AGAIN.includes(r.ring_status) || (!again && r.ring_status === "declined") || r.ring_count >= maxRings) {
      out.skipped += 1;
      continue;
    }
    targets.push({ kind: r.user_kind, id: r.user_id });
  }
  if (!targets.length) return out;

  const busyRows = await pool.query(
    "SELECT user_kind || ':' || user_id AS k FROM meeting_presence WHERE busy_until > now() AND user_kind = ANY($1::text[]) AND user_id = ANY($2::uuid[])",
    [targets.map((t) => t.kind), targets.map((t) => t.id)]
  );
  const busySet = new Set(busyRows.rows.map((x) => x.k));
  const quiet = m.host_kind === "student" && features.studentSafeguards && quietNow(limits);
  const groups = { ringing: [], busy: [], quiet: [] };
  for (const t of targets) {
    if (busySet.has(`${t.kind}:${t.id}`)) groups.busy.push(t);
    else if (quiet && t.kind === "staff") groups.quiet.push(t);
    else groups.ringing.push(t);
  }
  for (const [status, list] of Object.entries(groups)) {
    if (!list.length) continue;
    await pool.query(
      `UPDATE meeting_invites SET ring_status = $2, ring_at = now(), ring_count = ring_count + 1, answered_at = NULL, ring_seen = false
        WHERE meeting_id = $1 AND (user_kind, user_id) IN (SELECT * FROM unnest($3::text[], $4::uuid[]))`,
      [m.id, status, list.map((t) => t.kind), list.map((t) => t.id)]
    );
  }
  out.rang = groups.ringing.length;
  out.busy = groups.busy.length;
  out.quiet = groups.quiet.length;

  if (!m.inst) m.inst = await institutionLabel(m.institution_id).catch(() => null);
  const caller = await personOf(m.host_kind === "student" ? "student" : "staff", m.host_id).catch(() => null);
  const label = meetingLabel(m);
  const what = m.title && !["Meeting", "Staff meeting"].includes(m.title) ? `: ${m.title}` : "";
  const base = apiBase();
  if (groups.ringing.length) {
    notifyMeetingPeople(groups.ringing, (p) => ({
      title: label,
      body: `${caller?.name || "Someone"} is calling you${what}. Tap to answer.`,
      url: pageFor(p.kind, m.code),
      tag: `ring-${m.code}`,
      alarm: true,
      ring: { code: m.code, decline: base ? `${base}/api/meeting-rings/decline?m=${m.id}&k=${p.kind}&u=${p.id}&s=${declineSig(m.id, p.kind, p.id)}` : null },
    }));
  }
  if (groups.quiet.length) {
    notifyMeetingPeople(
      groups.quiet,
      (p) => ({ title: `Missed call: ${label}`, body: `${caller?.name || "A student"} called you outside call hours${what}.`, url: pageFor(p.kind, m.code), tag: `ring-${m.code}` }),
      { urgent: false }
    );
  }
  await testLog(m, `${m.host_kind || "staff"}-${m.host_id}`, caller?.name, again ? "ring_again" : "ring", { rang: out.rang, busy: out.busy, quiet: out.quiet, skipped: out.skipped });
  return out;
}

// What a person's page shows: calls ringing now, and missed calls of the last day (not yet dismissed).
export async function ringsFor(kind, id) {
  await settleRings({ kind, id });
  const r = await pool.query(
    `SELECT i.ring_status, i.ring_at, m.*, COALESCE(s.full_name, st.full_name) AS host_name
       FROM meeting_invites i
       JOIN staff_meetings m ON m.id = i.meeting_id
       LEFT JOIN staff s ON m.host_kind = 'staff' AND s.id = m.host_id
       LEFT JOIN students st ON m.host_kind = 'student' AND st.id = m.host_id
      WHERE i.user_kind = $1 AND i.user_id = $2 AND i.status <> 'joined'
        AND (i.ring_status = 'ringing' OR (i.ring_status IN ('missed', 'busy', 'quiet') AND NOT i.ring_seen AND i.ring_at > now() - interval '24 hours'))
      ORDER BY i.ring_at DESC LIMIT 10`,
    [kind, id]
  );
  const rings = [];
  const missed = [];
  const labels = new Map();
  for (const m of r.rows) {
    if (!labels.has(m.institution_id)) labels.set(m.institution_id, await institutionLabel(m.institution_id).catch(() => null));
    m.inst = labels.get(m.institution_id);
    const item = {
      code: m.code,
      label: meetingLabel(m),
      title: m.title && !["Meeting", "Staff meeting"].includes(m.title) ? m.title : "",
      caller: m.host_name || "Someone",
      logoPath: m.inst?.logoPath || null,
      at: m.ring_at,
      live: !m.ended_at,
      why: m.ring_status === "quiet" ? "outside call hours" : m.ring_status === "busy" ? "while you were busy" : "",
    };
    if (m.ring_status === "ringing") rings.push({ ...item, secondsLeft: Math.max(1, RING_SECONDS - Math.floor((Date.now() - new Date(m.ring_at).getTime()) / 1000)) });
    else missed.push(item);
  }
  return { rings, missed };
}

export async function setBusy(kind, id, busy) {
  if (busy) {
    await pool.query(
      `INSERT INTO meeting_presence (user_kind, user_id, busy_until) VALUES ($1,$2, now() + interval '45 seconds')
       ON CONFLICT (user_kind, user_id) DO UPDATE SET busy_until = EXCLUDED.busy_until`,
      [kind, id]
    );
  } else {
    await pool.query("DELETE FROM meeting_presence WHERE user_kind = $1 AND user_id = $2", [kind, id]);
  }
}

// accept | decline | busy | seen (dismiss the missed-call note).
export async function answerRing(m, kind, id, answer, name = null) {
  const status = { accept: "accepted", decline: "declined", busy: "busy" }[answer];
  if (answer === "seen") {
    await pool.query("UPDATE meeting_invites SET ring_seen = true WHERE meeting_id = $1 AND user_kind = $2 AND user_id = $3", [m.id, kind, id]);
    return true;
  }
  if (!status) return false;
  const r = await pool.query(
    // Busy is only set while it is still ringing (a late "busy" from a second device must not undo an Accept).
    `UPDATE meeting_invites SET ring_status = $4, answered_at = now(), ring_seen = $5
      WHERE meeting_id = $1 AND user_kind = $2 AND user_id = $3 ${status === "busy" ? "AND ring_status = 'ringing'" : ""}`,
    [m.id, kind, id, status, status !== "busy"]
  );
  if (r.rowCount) await testLog(m, `${kind}-${id}`, name, `ring_${status}`, null);
  return r.rowCount > 0;
}

// ---------- once a minute: reminders, missed rings, old test-log rows ----------
let sweeping = false;
let lastPurge = 0;
export async function meetingSweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    await ensureMeetingV2Schema();
    await settleRings();
    // Reminders for planned meetings starting within 10 minutes (and not more than 10 minutes ago).
    const due = await pool.query(
      `SELECT i.meeting_id, i.user_kind, i.user_id, m.code, m.title, m.scheduled_at, m.audience, m.institution_id, m.host_kind, m.host_id
         FROM meeting_invites i JOIN staff_meetings m ON m.id = i.meeting_id
        WHERE i.reminded_at IS NULL AND m.ended_at IS NULL AND m.begun_at IS NULL AND m.scheduled_at IS NOT NULL
          AND m.scheduled_at <= now() + make_interval(mins => $1) AND m.scheduled_at > now() - interval '10 minutes'
        LIMIT 5000`,
      [REMIND_MINUTES]
    );
    const byMeeting = new Map();
    for (const x of due.rows) {
      if (!byMeeting.has(x.meeting_id)) byMeeting.set(x.meeting_id, { m: x, people: [] });
      byMeeting.get(x.meeting_id).people.push({ kind: x.user_kind, id: x.user_id });
    }
    for (const { m, people } of byMeeting.values()) {
      await pool.query("UPDATE meeting_invites SET reminded_at = now() WHERE meeting_id = $1 AND reminded_at IS NULL", [m.meeting_id]);
      if (!(await meetingSettings(m.institution_id)).features.ringing) continue;
      m.inst = await institutionLabel(m.institution_id).catch(() => null);
      const host = await personOf(m.host_kind === "student" ? "student" : "staff", m.host_id).catch(() => null);
      const what = m.title && !["Meeting", "Staff meeting"].includes(m.title) ? `${m.title}, ` : "";
      notifyMeetingPeople(
        people,
        (p) => ({ title: `Starting soon: ${meetingLabel(m)}`, body: `${what}with ${host?.name || "the host"}, at ${clockAt(m.scheduled_at)}. Your phone will ring when it starts.`, url: pageFor(p.kind, m.code), tag: `remind-${m.code}`, alarm: true }),
        { urgent: true }
      );
    }
    if (Date.now() - lastPurge > 3600000) {
      lastPurge = Date.now();
      await pool.query("DELETE FROM meeting_test_log WHERE at < now() - make_interval(days => $1)", [TEST_LOG_DAYS]);
      await pool.query("DELETE FROM meeting_presence WHERE busy_until < now() - interval '1 hour'");
    }
  } catch (e) {
    if (!/does not exist|ECONNREFUSED/.test(String(e.message))) console.error("Meeting sweep:", e.message);
  } finally {
    sweeping = false;
  }
}
let started = false;
export function startMeetingSweep() {
  if (started || process.env.NODE_ENV === "test") return;
  started = true;
  const t = setInterval(meetingSweep, 60000);
  t.unref?.();
}
