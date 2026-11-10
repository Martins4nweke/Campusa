// Cost tracing (2026-11-01): what each institution costs the platform this month, against what it pays.
// LiveKit, Anthropic, OpenAI, Gemini and Supabase do not report per institution, so this is worked out from Varsitor's own
// records (lecture and meeting times, participant-minutes, AI token counts, stored-file sizes) multiplied by the rates below.
// THE RATES ARE ESTIMATES: set the real ones from your invoices with the COST_RATES environment variable on Render,
// for example COST_RATES={"livekitPerMin":0.0004,"claudeInPerM":1,"claudeOutPerM":5} (any key left out keeps its default).
// Your providers' own dashboards remain the source for the actual invoice.
import { pool } from "../db/pool.js";
import { PLANS } from "./plans.js";

export const DEFAULT_RATES = {
  livekitPerMin: 0.0005, // USD per participant-minute above the plan's included minutes (LiveKit Cloud Ship plan)
  livekitBaseUsd: 50, // LiveKit plan price per month
  livekitIncludedMin: 150000, // participant-minutes included in that plan
  geminiInPerM: 0.3, // USD per 1M input tokens (AI question generator and grading)
  geminiOutPerM: 2.5, // USD per 1M output tokens
  claudeInPerM: 1, // USD per 1M input tokens ("Make 3D-ready")
  claudeOutPerM: 5, // USD per 1M output tokens
  speechPerMin: 0.006, // USD per minute of speech-to-text (OpenAI transcription)
  speechSessionMin: 20, // average minutes one Voice session runs (the browser does not report it)
  intentInPerM: 0.15, // USD per 1M input tokens (voice interpreter)
  intentOutPerM: 0.6, // USD per 1M output tokens
  storagePerGbMonth: 0.021, // USD per GB-month (Supabase storage)
};

export function rates() {
  try {
    const o = JSON.parse(process.env.COST_RATES || "{}");
    const out = { ...DEFAULT_RATES };
    for (const k of Object.keys(DEFAULT_RATES)) if (typeof o[k] === "number" && o[k] >= 0) out[k] = o[k];
    return out;
  } catch {
    return { ...DEFAULT_RATES };
  }
}

const num = (v) => Number(v) || 0;
const round2 = (n) => Math.round(n * 100) / 100;
const tableExists = async (t) => (await pool.query("SELECT to_regclass($1) AS r", [t])).rows[0].r !== null;
const columnExists = async (t, c) => (await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2", [t, c])).rowCount > 0;

export async function monthCosts(monthStart) {
  const R = rates();
  const hasMode = (await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'lecture_attendance' AND column_name = 'attendance_mode'")).rowCount > 0;
  const hasMeetings = await columnExists("staff_meetings", "participant_minutes"); // the column appears with the first meeting after this update
  const hasStudyLive = await columnExists("study_lectures", "participant_minutes");
  const hasPayments = await tableExists("subscription_payments");
  const hasUsage = await tableExists("ai_usage");
  void hasMode;

  const [insts, att, host, meet, usage, pays] = await Promise.all([
    pool.query("SELECT id, name, short_name, plan, plan_billing, is_exempt, suite_addon FROM institutions ORDER BY name"),
    pool.query(
      `SELECT l.institution_id, COALESCE(SUM(a.attended_seconds), 0) AS s
         FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id WHERE a.joined_at >= $1 GROUP BY 1`,
      [monthStart]
    ),
    pool.query(
      `SELECT institution_id, COALESCE(SUM(LEAST(EXTRACT(EPOCH FROM (COALESCE(ended_at, now()) - started_at)), 21600)), 0) AS s
         FROM lectures WHERE kind = 'live' AND started_at >= $1 GROUP BY 1`,
      [monthStart]
    ),
    hasMeetings
      ? pool.query("SELECT institution_id, COALESCE(SUM(participant_minutes), 0) AS pm, count(*) AS n FROM staff_meetings WHERE created_at >= $1 GROUP BY 1", [monthStart])
      : { rows: [] },
    hasUsage
      ? pool.query(
          `SELECT institution_id, kind,
                  count(*) AS calls, COALESCE(SUM(input_tokens), 0) AS tin, COALESCE(SUM(output_tokens), 0) AS tout
             FROM ai_usage WHERE created_at >= $1 GROUP BY 1, 2`,
          [monthStart]
        )
      : { rows: [] },
    hasPayments
      ? pool.query("SELECT institution_id, COALESCE(SUM(usd_amount), 0) AS usd FROM subscription_payments WHERE status = 'paid' AND paid_at >= $1 GROUP BY 1", [monthStart])
      : { rows: [] },
  ]);
  let studyPm = 0;
  let studyLectures = 0;
  let studyLecturers = [];
  if (hasStudyLive) {
    const r = (await pool.query("SELECT COALESCE(SUM(participant_minutes), 0) AS pm, count(*) AS n FROM study_lectures WHERE created_at >= $1", [monthStart])).rows[0];
    studyPm = num(r.pm);
    studyLectures = num(r.n);
    // stage 87: who uses the most live time this month (the lecturers that could cost more than their plan)
    studyLecturers = (
      await pool
        .query(
          `SELECT l.host_id, COALESCE(u.full_name, '') AS name, COALESCE(u.email, '') AS email, count(*) AS lectures,
                  COALESCE(SUM(l.participant_minutes), 0) AS pm,
                  COALESCE(SUM(LEAST(EXTRACT(EPOCH FROM (COALESCE(l.ended_at, now()) - l.created_at)) / 60, COALESCE(l.max_minutes, 240))), 0) AS minutes
             FROM study_lectures l LEFT JOIN study_users u ON u.id = l.host_id
            WHERE l.created_at >= $1 GROUP BY l.host_id, u.full_name, u.email ORDER BY pm DESC LIMIT 10`,
          [monthStart]
        )
        .catch(() => ({ rows: [] }))
    ).rows;
  }

  // Storage per institution (needs read access to Supabase's storage tables; skipped quietly if not allowed).
  const storage = new Map();
  try {
    const st = await pool.query(
      `WITH o AS (SELECT split_part(name, '/', 1) AS top, COALESCE((metadata->>'size')::bigint, 0) AS size FROM storage.objects)
       SELECT COALESCE(i.id, e.institution_id) AS institution_id, SUM(o.size) AS bytes
         FROM o LEFT JOIN institutions i ON i.id::text = o.top
         LEFT JOIN exam_sessions es ON es.id::text = o.top LEFT JOIN exams e ON e.id = es.exam_id GROUP BY 1`
    );
    for (const r of st.rows) storage.set(r.institution_id, num(r.bytes));
  } catch {
    /* storage not shown */
  }

  const usageCost = (rows) => {
    let gemini = 0;
    let claude = 0;
    let voice = 0;
    let calls = 0;
    for (const r of rows) {
      const tin = num(r.tin) / 1e6;
      const tout = num(r.tout) / 1e6;
      calls += num(r.calls);
      if (r.kind === "make3d") claude += tin * R.claudeInPerM + tout * R.claudeOutPerM;
      else if (r.kind === "voice_session") voice += num(r.calls) * R.speechSessionMin * R.speechPerMin;
      else if (r.kind === "voice_intent") voice += tin * R.intentInPerM + tout * R.intentOutPerM;
      else gemini += tin * R.geminiInPerM + tout * R.geminiOutPerM;
    }
    return { gemini, claude, voice, calls };
  };
  const by = (rows) => new Map(rows.map((r) => [r.institution_id, r]));
  const attM = by(att.rows);
  const hostM = by(host.rows);
  const meetM = by(meet.rows);
  const payM = by(pays.rows);
  const usageBy = new Map();
  for (const r of usage.rows) usageBy.set(r.institution_id, [...(usageBy.get(r.institution_id) || []), r]);

  let totalPm = studyPm;
  const rows = insts.rows.map((i) => {
    const pm = Math.round((num(attM.get(i.id)?.s) + num(hostM.get(i.id)?.s)) / 60);
    const mpm = num(meetM.get(i.id)?.pm);
    totalPm += pm + mpm;
    const u = usageCost(usageBy.get(i.id) || []);
    const gb = num(storage.get(i.id)) / 1073741824;
    const plan = i.plan && PLANS[i.plan] ? PLANS[i.plan] : null;
    const monthly = i.is_exempt ? 0 : plan ? (i.plan_billing === "annual" && plan.annualUsd ? plan.annualUsd / 12 : plan.monthlyUsd || 0) : 0;
    const paid = num(payM.get(i.id)?.usd);
    const live = pm * R.livekitPerMin;
    const meetCost = mpm * R.livekitPerMin;
    const stor = gb * R.storagePerGbMonth;
    const cost = live + meetCost + u.gemini + u.claude + u.voice + stor;
    return {
      id: i.id, name: i.name, shortName: i.short_name, plan: plan ? plan.label : null, exempt: !!i.is_exempt,
      lectureMinutes: pm, meetingMinutes: mpm, meetings: num(meetM.get(i.id)?.n), aiCalls: u.calls, storageGb: Math.round(gb * 100) / 100,
      costLive: round2(live), costMeetings: round2(meetCost), costAi: round2(u.gemini + u.claude), costVoice: round2(u.voice), costStorage: round2(stor),
      cost: round2(cost), planMonthlyUsd: round2(monthly), cardPaidUsd: round2(paid), margin: round2(monthly + paid - cost),
    };
  });

  const un = usageCost(usageBy.get(null) || []);
  const studyLive = studyPm * R.livekitPerMin;
  const studyPaid = num(payM.get(null)?.usd);
  const study = {
    lecturers: studyLecturers.map((x) => ({ name: x.name, email: x.email, lectures: num(x.lectures), hours: round2(num(x.minutes) / 60), participantMinutes: num(x.pm), costLive: round2(num(x.pm) * R.livekitPerMin) })),
    liveLectures: studyLectures, liveMinutes: studyPm, costLive: round2(studyLive), costAi: round2(un.gemini + un.claude), costVoice: round2(un.voice),
    cost: round2(studyLive + un.gemini + un.claude + un.voice), cardPaidUsd: round2(studyPaid), margin: round2(studyPaid - studyLive - un.gemini - un.claude - un.voice),
  };
  const over = Math.max(0, totalPm - R.livekitIncludedMin);
  const livekitBill = R.livekitBaseUsd + over * R.livekitPerMin;
  return { rates: R, rows, study, livekit: { participantMinutes: totalPm, included: R.livekitIncludedMin, overageMinutes: over, estimatedBillUsd: round2(livekitBill) } };
}
