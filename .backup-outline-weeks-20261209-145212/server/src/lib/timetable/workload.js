// The outlines assign the lecturers; this only reads them. Lecturer workload across the semester (2026-12): teaching hours per lecturer, taken from the lecturer each course outline names for each week (the outline is the assignment; suggestions are secondary),
// an alert when someone carries much more than the least-loaded lecturer, and a suggested way to even it out by handing weeks over to
// other lecturers on the same course. Nothing is changed here: the coordinator keeps the assignment or applies the suggestion.
import { cleanSettings, overlap, outlineLastWeek } from "./schedule.js";
import { weekLecturer } from "./resolve.js";

export const DEFAULT_RATIO = 1.5; // flagged when hours are at least this many times the least-loaded lecturer's ...
export const MIN_GAP = 10; // ... and at least this many hours more

const hoursOf = (it) => Number(it.hoursPerWeek) || 0;
const sameTime = (a, b) => a.slots.some((x) => b.slots.some((y) => overlap(x, y)));

function tally(items, settings, outlines, fixed) {
  const W = settings.weeks;
  const load = new Map();
  const get = (id) => load.get(id) || load.set(id, { id, hours: 0, weeks: 0, courses: new Set() }).get(id);
  const cell = []; // { i, w, who, h, can }
  items.forEach((it, i) => {
    if (!it.courseId || !(outlines.get(it.courseId) || []).length) return; // the outline is the assignment: a course with no outline yet is not counted
    const ow = new Map((outlines.get(it.courseId) || []).map((x) => [Number(x.week), x]));
    const last = outlineLastWeek(outlines.get(it.courseId)) || W; // the outline's own length overrides the Weeks setting
    for (let w = 1; w <= last; w++) {
      const row = ow.get(w);
      if (!row) continue; // no topic that week (e.g. exam weeks), so no lecture
      if (!row.lecturerId) continue; // an "All lecturers" week belongs to everyone: not counted, never moved
      const who = weekLecturer(it, row, w);
      if (!who) continue;
      const g = get(who);
      g.hours += hoursOf(it);
      g.weeks += 1;
      g.courses.add(it.code || it.courseId);
      cell.push({ i, w, who, h: hoursOf(it), can: !!row && !fixed.has(it.courseId) });
    }
  });
  const span = Math.max(1, ...items.map((it) => (it.courseId && (outlines.get(it.courseId) || []).length ? outlineLastWeek(outlines.get(it.courseId)) || W : 0)));
  return { load, cell, span };
}

// Average and busiest-week lecture hours for each lecturer (average over the teaching weeks of the timetable).
function pace(cell, span) {
  const wk = new Map();
  for (const c of cell) {
    const m = wk.get(c.who) || wk.set(c.who, new Map()).get(c.who);
    m.set(c.w, (m.get(c.w) || 0) + c.h);
  }
  return new Map([...wk].map(([id, m]) => [id, { perWeek: Math.round(([...m.values()].reduce((a, b) => a + b, 0) / span) * 10) / 10, peak: Math.max(...m.values()) }]));
}
const withPace = (list, p) => list.map((g) => ({ ...g, perWeek: p.get(g.id)?.perWeek || 0, peak: p.get(g.id)?.peak || 0 }));

const summary = (load, ratio, exempt = new Set()) => {
  const list = [...load.values()].map((g) => ({ id: g.id, hours: g.hours, weeks: g.weeks, courses: g.courses.size, exempt: exempt.has(g.id) }));
  list.sort((a, b) => b.hours - a.hours);
  const pool = list.filter((g) => !g.exempt);
  const least = pool.length ? Math.min(...pool.map((g) => g.hours)) : 0;
  const flagged = pool.filter((g) => pool.length > 1 && g.hours >= least * ratio && g.hours - least >= MIN_GAP).map((g) => g.id);
  return { list, least, flagged };
};

// opts: { ratio, caps:{staffId: most lecture hours a week}, fixedCourses:Set(courseId), skip:Set("courseId|week"), maxMoves }
export function workload(items0, settings0, outlines, opts = {}) {
  const settings = cleanSettings(settings0);
  const ratio = Math.max(1.1, Number(opts.ratio) || DEFAULT_RATIO);
  const fixed = opts.fixedCourses || new Set();
  const skip = opts.skip || new Set();
  const caps = opts.caps || {}; // senior academics: at most this many lecture hours in any week, and not compared with the others
  const exempt = new Set(Object.keys(caps));
  const items = items0;
  const { load, cell, span } = tally(items, settings, outlines, fixed);
  const before = summary(load, ratio, exempt);
  before.list = withPace(before.list, pace(cell, span));
  const moves = [];
  const hours = new Map([...load].map(([k, v]) => [k, v.hours]));
  const lecturerWeek = new Map(); // `${who}|${w}` -> item indexes teaching then, for clash checks
  for (const c of cell) {
    const k = `${c.who}|${c.w}`;
    (lecturerWeek.get(k) || lecturerWeek.set(k, []).get(k)).push(c.i);
  }
  const weekly = new Map(); // `${who}|${w}` -> lecture hours that week
  for (const c of cell) weekly.set(`${c.who}|${c.w}`, (weekly.get(`${c.who}|${c.w}`) || 0) + c.h);
  const room = (id, w, h) => !(id in caps) || (weekly.get(`${id}|${w}`) || 0) + h <= caps[id];
  const team = (it, outRows) => new Set([...it.lecturers, ...(outRows || []).map((x) => x.lecturerId).filter(Boolean)]);
  const maxMoves = opts.maxMoves || 80;
  const stuck = [];
  const doMove = (c, to, why) => {
    moves.push({ i: c.i, courseId: items[c.i].courseId, code: items[c.i].code, week: c.w, from: c.who, to, hours: c.h, why });
    hours.set(c.who, hours.get(c.who) - c.h);
    hours.set(to, (hours.get(to) || 0) + c.h);
    weekly.set(`${c.who}|${c.w}`, (weekly.get(`${c.who}|${c.w}`) || 0) - c.h);
    weekly.set(`${to}|${c.w}`, (weekly.get(`${to}|${c.w}`) || 0) + c.h);
    lecturerWeek.set(`${c.who}|${c.w}`, (lecturerWeek.get(`${c.who}|${c.w}`) || []).filter((j) => j !== c.i));
    (lecturerWeek.get(`${to}|${c.w}`) || lecturerWeek.set(`${to}|${c.w}`, []).get(`${to}|${c.w}`)).push(c.i);
    c.who = to;
  };
  const free = (to, c) => !(lecturerWeek.get(`${to}|${c.w}`) || []).some((j) => j === c.i || sameTime(items[j], items[c.i]));
  // 1) a senior lecturer given more than their weekly cap hands weeks over first
  for (const c of cell) {
    const cap = caps[c.who];
    if (!cap || (weekly.get(`${c.who}|${c.w}`) || 0) <= cap) continue;
    if (!c.can || skip.has(`${items[c.i].courseId}|${c.w}`)) { stuck.push({ code: items[c.i].code, courseId: items[c.i].courseId, week: c.w, who: c.who, cap }); continue; }
    let pick = null;
    for (const to of team(items[c.i], outlines.get(items[c.i].courseId))) {
      if (to === c.who || !room(to, c.w, c.h) || !free(to, c)) continue;
      if (!pick || (hours.get(to) || 0) < (hours.get(pick) || 0)) pick = to;
    }
    if (pick) doMove(c, pick, "cap");
    else stuck.push({ code: items[c.i].code, courseId: items[c.i].courseId, week: c.w, who: c.who, cap });
  }
  for (let guard = 0; guard < maxMoves; guard++) {
    const sums = summary(new Map([...hours].map(([id, h]) => [id, { id, hours: h, weeks: 0, courses: new Set() }])), ratio, exempt);
    if (!sums.flagged.length) break;
    let best = null;
    for (const c of cell) {
      if (!c.can || !sums.flagged.includes(c.who) || skip.has(`${items[c.i].courseId}|${c.w}`) || moves.some((m) => m.i === c.i && m.week === c.w)) continue;
      const it = items[c.i];
      for (const to of team(it, outlines.get(it.courseId))) {
        if (to === c.who || exempt.has(to)) continue;
        const gain = hours.get(c.who) - (hours.get(to) || 0) - 2 * c.h; // positive: the move narrows the gap without flipping it
        if (gain < 0) continue;
        if (!free(to, c) || !room(to, c.w, c.h)) continue;
        const score = hours.get(c.who) - (hours.get(to) || 0);
        if (!best || score > best.score) best = { c, to, score };
      }
    }
    if (!best) break;
    doMove(best.c, best.to, "balance");
  }
  const after = summary(new Map([...hours].map(([id, h]) => [id, { id, hours: h, weeks: 0, courses: new Set() }])), ratio, exempt);
  // weeks and course counts after the moves, for the table
  const wk = new Map();
  for (const c of cell) wk.set(c.who, (wk.get(c.who) || 0) + 1);
  after.list = after.list.map((g) => ({ ...g, weeks: wk.get(g.id) || 0, courses: before.list.find((b) => b.id === g.id)?.courses || 0 }));
  after.list = withPace(after.list, pace(cell, span));
  const noOutline = items.filter((it) => it.courseId && !(outlines.get(it.courseId) || []).length).map((it) => it.code);
  return { before, after, moves: moves.map(({ i, ...m }) => m), stuck, noOutline, ratio };
}

// A short signature of who is flagged, so the coordinator's "keep" is remembered until the picture changes.
export const signature = (s) => s.flagged.slice().sort().join(",") + "|" + s.list.map((g) => `${g.id}:${g.hours}`).sort().join(",");
