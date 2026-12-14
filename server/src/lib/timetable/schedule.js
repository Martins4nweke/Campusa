// Timetable (2026-11-25): the scheduling engine. Pure functions (no database), so every rule can be tested.
//  - settings: term start, teaching weeks, holidays, teaching days and hours, break, slot length, venues, time zone
//  - items: one per course on the timetable (code, title, level, lecturers, hours a week, session length, its slots)
//  - autoSchedule: places every session where nothing clashes (same level, a shared lecturer, the same venue),
//    spreading a course over different days; slots someone fixed by hand (locked) stay where they are
//  - clashes: what still clashes (for the report and the grid)
//  - lectureDates: the date of every session in every teaching week (holidays skipped), as UTC instants

export const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const DEFAULT_SETTINGS = {
  startDate: "",
  weeks: 13,
  holidays: [],
  surnames: {}, // lecturers whose surname is not the last word of their name: { staffId: "Ngwoke" }
  holidayNames: {}, // optional name for a holiday date: { "2027-03-26": "Good Friday" }
  days: [1, 2, 3, 4, 5],
  preferredDays: {}, // the weekday each lecturer likes to teach on: { staffId: 1..5 } (Monday = 1); placement tries it first, the coordinator's day before the others'
  secondDays: {}, // a second clinical day for lecturers who also teach on another day: { staffId: 1..5 }; tried after every lecturer's main day
  makeUp: true, // a lecture lost to a holiday is made up in the same week (another day, 09:00 first, else any free slot)
  practicalOnlySaturday: false, // Saturday is kept for practical sessions: automatic placement puts no lecture on it
  dayStart: "08:00",
  dayEnd: "18:00",
  breakStart: "13:00",
  breakEnd: "14:00",
  slotMinutes: 60,
  sessionHours: 2,
  venues: [],
  timezone: "Africa/Lagos",
  reminders: [1440, 60], // minutes before each lecture (existing course reminders: app, push, and email if chosen)
  reminderEmail: false,
};
// Names for the Nigerian public holidays of 2026/2027, used when the timetable's Settings gives a holiday no name of its own
// (the Islamic dates are estimates). A name typed in Settings always wins.
export const DEFAULT_HOLIDAY_NAMES = {
  "2026-12-25": "Christmas Day", "2026-12-28": "Boxing Day", "2027-01-01": "New Year's Day",
  "2027-03-09": "Eid al-Fitr (est.)", "2027-03-10": "Eid al-Fitr (est.)", "2027-03-11": "Eid al-Fitr holiday (est.)",
  "2027-03-26": "Good Friday (Easter)", "2027-03-29": "Easter Monday (Easter)", "2027-05-03": "Workers' Day",
  "2027-05-17": "Eid al-Adha (est.)", "2027-05-18": "Eid al-Adha holiday (est.)", "2027-06-14": "Democracy Day",
  "2027-08-16": "Id el-Maulud (est.)", "2027-10-01": "Independence Day", "2027-12-27": "Christmas Day", "2027-12-28": "Boxing Day",
};
export const holidayName = (settings, iso) => (settings?.holidayNames || {})[iso] || DEFAULT_HOLIDAY_NAMES[iso] || "Public holiday";
export const REMINDER_OFFSETS = [2880, 1440, 180, 60, 15, 0];
export const toMin = (hhmm) => {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
  return m ? Math.min(24 * 60, Number(m[1]) * 60 + Number(m[2])) : null;
};
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const str = (x, n) => String(x ?? "").trim().slice(0, n);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());

export function cleanSettings(b = {}) {
  const d = DEFAULT_SETTINGS;
  const t = (x, def) => (toMin(x) != null ? hhmm(toMin(x)) : def);
  const s = {
    startDate: isDate(b.startDate) ? b.startDate : "",
    weeks: Math.min(30, Math.max(1, Math.round(Number(b.weeks) || d.weeks))),
    holidays: [...new Set((Array.isArray(b.holidays) ? b.holidays : []).filter(isDate))].sort().slice(0, 60),
    surnames: Object.fromEntries(
      Object.entries(b.surnames && typeof b.surnames === "object" && !Array.isArray(b.surnames) ? b.surnames : {})
        .filter(([k, v]) => /^[0-9a-f-]{36}$/i.test(k) && str(v, 40))
        .map(([k, v]) => [k, str(v, 40)])
        .slice(0, 200)
    ),
    preferredDays: Object.fromEntries(
      Object.entries(b.preferredDays && typeof b.preferredDays === "object" && !Array.isArray(b.preferredDays) ? b.preferredDays : {})
        .filter(([k, v]) => /^[0-9a-f-]{36}$/i.test(k) && Number(v) >= 1 && Number(v) <= 6)
        .map(([k, v]) => [k, Math.round(Number(v))])
        .slice(0, 200)
    ),
    secondDays: Object.fromEntries(
      Object.entries(b.secondDays && typeof b.secondDays === "object" && !Array.isArray(b.secondDays) ? b.secondDays : {})
        .filter(([k, v]) => /^[0-9a-f-]{36}$/i.test(k) && Number(v) >= 1 && Number(v) <= 6)
        .map(([k, v]) => [k, Math.round(Number(v))])
        .slice(0, 200)
    ),
    makeUp: b.makeUp === undefined ? d.makeUp : !!b.makeUp,
    holidayNames: Object.fromEntries(
      Object.entries(b.holidayNames && typeof b.holidayNames === "object" && !Array.isArray(b.holidayNames) ? b.holidayNames : {})
        .filter(([k, v]) => isDate(k) && (Array.isArray(b.holidays) ? b.holidays : []).includes(k) && str(v, 60))
        .map(([k, v]) => [k, str(v, 60)])
        .slice(0, 60)
    ),
    days: [...new Set((Array.isArray(b.days) ? b.days : d.days).map(Number).filter((x) => x >= 1 && x <= 7))].sort(),
    practicalOnlySaturday: !!b.practicalOnlySaturday,
    dayStart: t(b.dayStart, d.dayStart),
    dayEnd: t(b.dayEnd, d.dayEnd),
    breakStart: b.breakStart === "" ? "" : t(b.breakStart, d.breakStart),
    breakEnd: b.breakEnd === "" ? "" : t(b.breakEnd, d.breakEnd),
    slotMinutes: [30, 60].includes(Number(b.slotMinutes)) ? Number(b.slotMinutes) : d.slotMinutes,
    sessionHours: [1, 2, 3].includes(Number(b.sessionHours)) ? Number(b.sessionHours) : d.sessionHours,
    venues: [...new Set((Array.isArray(b.venues) ? b.venues : []).map((v) => str(v, 60)).filter(Boolean))].slice(0, 80),
    timezone: str(b.timezone, 60) || d.timezone,
    reminders: Array.isArray(b.reminders) ? [...new Set(b.reminders.map(Number).filter((x) => REMINDER_OFFSETS.includes(x)))].sort((x, y) => y - x).slice(0, 3) : d.reminders,
    reminderEmail: b.reminderEmail === undefined ? d.reminderEmail : !!b.reminderEmail,
    // workload alert: the coordinator's "keep as it is" (a signature of the picture she accepted) and senior lecturers' weekly caps
    workloadKept: str(b.workloadKept, 600),
    // senior academics with other duties: the most lecture hours a week they can be given (they are not compared with the others)
    // the hours a week the coordinator wants a lecturer to carry (average over the teaching weeks): up or down from what the outlines give
    workloadTargets: Object.fromEntries(Object.entries(b.workloadTargets && typeof b.workloadTargets === "object" ? b.workloadTargets : {}).filter(([k, v]) => /^[0-9a-f-]{36}$/i.test(k) && Number(v) > 0).slice(0, 40).map(([k, v]) => [k, Math.min(30, Math.round(Number(v) * 10) / 10)])),
    workloadCaps: Object.fromEntries(Object.entries(b.workloadCaps && typeof b.workloadCaps === "object" ? b.workloadCaps : {}).filter(([k, v]) => /^[0-9a-f-]{36}$/i.test(k) && Number(v) >= 1).slice(0, 30).map(([k, v]) => [k, Math.min(20, Math.round(Number(v)))])),
  };
  if (!s.days.length) s.days = d.days;
  if (toMin(s.dayEnd) <= toMin(s.dayStart)) s.dayEnd = hhmm(Math.min(24 * 60, toMin(s.dayStart) + 60));
  if (!s.breakStart || !s.breakEnd || toMin(s.breakEnd) <= toMin(s.breakStart)) (s.breakStart = ""), (s.breakEnd = "");
  try {
    new Intl.DateTimeFormat("en", { timeZone: s.timezone });
  } catch {
    s.timezone = d.timezone;
  }
  return s;
}

export function cleanItems(list = []) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 300).map((x, k) => {
    let key = str(x?.key, 40).replace(/[^\w-]/g, "") || `i${k + 1}`;
    while (seen.has(key)) key += "_";
    seen.add(key);
    const hours = Math.min(12, Math.max(0, Number(x?.hoursPerWeek)));
    return {
      key,
      courseId: /^[0-9a-f-]{36}$/i.test(String(x?.courseId || "")) ? x.courseId : null,
      code: str(x?.code, 30),
      title: str(x?.title, 200),
      level: Number.isFinite(Number(x?.level)) && Number(x?.level) > 0 ? Math.round(Number(x.level)) : null,
      group: str(x?.group, 40), // e.g. a stream ("A") when a level is split
      lecturers: [...new Set((Array.isArray(x?.lecturers) ? x.lecturers : []).filter((id) => /^[0-9a-f-]{36}$/i.test(String(id))))].slice(0, 12),
      hoursPerWeek: Number.isFinite(hours) ? Math.round(hours * 2) / 2 : 2,
      sessionHours: [1, 2, 3].includes(Number(x?.sessionHours)) ? Number(x.sessionHours) : null,
      venue: str(x?.venue, 60),
      practical: !!x?.practical, // a practical session of a course (e.g. Saturday, with a clinical instructor): placed only on Saturday, not counted in lecturers' workload
      external: !!x?.external, // taught by another department and no outline here (e.g. General Studies): placed and printed with the department's name, no lectures made
      labelText: str(x?.labelText, 40), // optional words printed instead of the department's name (e.g. "Assigned supervisor")
      labelDept: !!x?.labelDept || !!x?.external, // show the course's department name in place of lecturer names (for courses another department teaches)
      slots: (Array.isArray(x?.slots) ? x.slots : []).slice(0, 12).map((s) => ({
        day: Math.min(7, Math.max(1, Math.round(Number(s?.day) || 1))),
        start: Math.min(24 * 60 - 30, Math.max(0, Math.round(Number(s?.start) || 0))),
        len: Math.min(6 * 60, Math.max(30, Math.round(Number(s?.len) || 60))),
        venue: str(s?.venue, 60),
        locked: !!s?.locked,
      })),
    };
  });
}

// The sessions a course needs each week: hours split into sessions of the chosen length (3 h at 2 h -> 2 h + 1 h).
export function sessionsFor(item, settings) {
  const per = (item.sessionHours || settings.sessionHours) * 60;
  let left = Math.round(item.hoursPerWeek * 60);
  const out = [];
  while (left > 0 && out.length < 12) {
    const len = Math.min(per, left);
    out.push(len);
    left -= len;
  }
  return out;
}

// Who takes a session in a given week (2026-11-26). Two lecturers on one course no longer both appear for the same lecture:
//  - the week's lecturer is the one named for that week in the course outline, else the lecturers take the weeks in turn
//    (week 1 the first lecturer, week 2 the second, and so on);
//  - a course with one session a week (2 units) is taken by one lecturer in a week, and by the others in the other weeks;
//  - a course with more sessions in a week (3 units and above) shares them: the longest session goes to the week's lecturer, the
//    next session to the next lecturer, so two lecturers never take the same session in the same week.
export function sessionLecturer(item, slot, week, outlineLecturerId) {
  // Revised 2026-11-26: one lecturer for each week's topic, the one the course outline names for that week (the sessions are not split
  // between lecturers); where the outline names nobody, the course's lecturers take the weeks in turn. This replaces the comment above.
  if (outlineLecturerId) return outlineLecturerId;
  const L = item.lecturers || [];
  return L.length ? L[(week - 1) % L.length] : null;
}

export const overlap = (a, b) => a.day === b.day && a.start < b.start + b.len && b.start < a.start + a.len;
const levelKey = (it) => (it.level ? `${it.level}${it.group ? "|" + it.group : ""}` : null);
// Why two sessions can't be at the same time.
export function clashWhy(ia, sa, ib, sb) {
  if (!overlap(sa, sb)) return null;
  const why = [];
  if (ia === ib) why.push("same course");
  else {
    const la = levelKey(ia), lb = levelKey(ib);
    // a level with streams: "300|A" clashes with "300|A" and with plain "300", not with "300|B"
    if (la && lb && (la === lb || (ia.level === ib.level && (!ia.group || !ib.group)))) why.push(`both ${ia.level} level`);
    const shared = ia.lecturers.filter((x) => ib.lecturers.includes(x));
    if (shared.length) why.push("same lecturer");
  }
  const va = sa.venue || ia.venue, vb = sb.venue || ib.venue;
  if (va && vb && va === vb) why.push(`same venue (${va})`);
  return why.length ? why : null;
}

export function clashes(items) {
  const flat = items.flatMap((it) => it.slots.map((s, k) => ({ it, s, k })));
  const out = [];
  for (let i = 0; i < flat.length; i++)
    for (let j = i + 1; j < flat.length; j++) {
      const w = clashWhy(flat[i].it, flat[i].s, flat[j].it, flat[j].s);
      if (w) out.push({ a: { key: flat[i].it.key, slot: flat[i].k }, b: { key: flat[j].it.key, slot: flat[j].k }, why: w, day: flat[i].s.day, start: Math.max(flat[i].s.start, flat[j].s.start) });
    }
  return out;
}

// Place every session that isn't fixed. Returns { items, unplaced: [{ key, len }] }.
// opts.relaxLecturers: a second try for what could not be placed, allowing a lecturer to be in two places (still never the same level or venue);
// those sessions then show as clashes for the coordinator to settle. Each unplaced entry says what stood in the way.
export function autoSchedule(items0, settings, opts = {}) {
  const st = cleanSettings(settings);
  const items = items0.map((it) => ({ ...it, slots: it.slots.filter((s) => s.locked) }));
  const dayStart = toMin(st.dayStart), dayEnd = toMin(st.dayEnd);
  const brk = st.breakStart ? [toMin(st.breakStart), toMin(st.breakEnd)] : null;
  const unplaced = [];
  // hardest first: more lecturers, more hours, a level with many courses
  const perLevel = new Map();
  for (const it of items) if (it.level) perLevel.set(it.level, (perLevel.get(it.level) || 0) + it.hoursPerWeek);
  const order = [...items].sort((a, b) => b.lecturers.length - a.lecturers.length || (perLevel.get(b.level) || 0) - (perLevel.get(a.level) || 0) || b.hoursPerWeek - a.hoursPerWeek || a.key.localeCompare(b.key));
  // what stands in the way of a slot: null when it is free, else the list of reasons; the lecturers and levels met are noted in `seen`
  const blocked = (it, slot, relax, seen) => {
    if (slot.start < dayStart || slot.start + slot.len > dayEnd) return ["hours"];
    if (brk && slot.start < brk[1] && brk[0] < slot.start + slot.len) return ["break"];
    for (const other of [...items, ...(opts.external || [])])
      for (const s of other.slots) {
        const w = clashWhy(it, slot, other, s);
        if (!w) continue;
        if (relax && w.every((x) => x === "same lecturer")) continue;
        if (seen) for (const x of w) seen[x.startsWith("both") ? "level" : x.startsWith("same venue") ? "venue" : x === "same lecturer" ? "lecturer" : "course"] = (seen[x.startsWith("both") ? "level" : x.startsWith("same venue") ? "venue" : x === "same lecturer" ? "lecturer" : "course"] || 0) + 1;
        if (seen && w.includes("same lecturer")) for (const id of it.lecturers.filter((x) => other.lecturers.includes(x))) seen.lecturerIds.add(id);
        return w;
      }
    return null;
  };
  const fits = (it, slot, relax) => !blocked(it, slot, relax, null);
  // practical sessions go to Saturday only; once there is one, the other courses stay on the weekdays (Saturday is kept for the practicals)
  const prefDays = (it) => {
    const pd = st.preferredDays || {};
    const co = opts.coordinators?.[it.courseId];
    const ids = [co, ...it.lecturers].filter(Boolean);
    const sd = st.secondDays || {};
    // every lecturer's main day first (the coordinator's before the others'), then their second days
    return [...new Set([...ids.map((id) => pd[id]), ...ids.map((id) => sd[id])].filter(Boolean))];
  };
  const moved = [];
  const hasPractical = items.some((x) => x.practical);
  const daysFor = (it) => (it.practical ? st.days.filter((d) => d === 6) : (hasPractical || st.practicalOnlySaturday) && st.days.some((d) => d <= 5) ? st.days.filter((d) => d <= 5) : st.days);
  for (const it of order) {
    const need = sessionsFor(it, st).slice(it.slots.length); // fixed slots count towards the hours
    for (const len of need) {
      // days this course doesn't use yet first, then days its level is lightest on
      const load = (d) => items.reduce((n, o) => n + o.slots.filter((s) => s.day === d && (o === it || (it.level && o.level === it.level))).length, 0);
      const usedDay = (d) => it.slots.some((s) => s.day === d);
      const byLoad = (a, b) => load(a) - load(b) || a - b;
      // the days the lecturers like: the coordinator's first, then the other lecturers' (a strong preference, not a rule)
      const want = prefDays(it).filter((d) => daysFor(it).includes(d));
      const others = daysFor(it).filter((d) => !want.includes(d));
      // a day this course doesn't use yet comes first; after the liked days, the other days are tried from the first hour of the morning
      const days = [...want.filter((d) => !usedDay(d)), ...others.filter((d) => !usedDay(d)).sort(byLoad), ...want.filter(usedDay), ...others.filter(usedDay).sort(byLoad)];
      let placed = null;
      for (const relax of opts.relaxLecturers ? [false, true] : [false]) {
        for (const day of days) {
          for (let start = dayStart; start + len <= dayEnd && !placed; start += st.slotMinutes) {
            const venues = it.venue ? [it.venue] : st.venues.length ? st.venues : [""];
            for (const venue of venues) {
              const slot = { day, start, len, venue, locked: false };
              if (fits(it, slot, relax)) {
                placed = slot;
                break;
              }
            }
          }
          if (placed) break;
        }
        if (placed) break;
      }
      const target = items.find((x) => x.key === it.key);
      if (placed) target.slots.push(placed);
      else {
        // why: count what blocked the slots tried
        const seen = { lecturerIds: new Set() };
        for (const day of daysFor(it)) for (let start = dayStart; start + len <= dayEnd; start += st.slotMinutes) blocked(it, { day, start, len, venue: it.venue || "", locked: false }, false, seen);
        unplaced.push({ key: it.key, len, lecturer: seen.lecturer || 0, level: seen.level || 0, venue: seen.venue || 0, lecturerIds: [...seen.lecturerIds] });
      }
    }
  }
  // a course that ended up with no session on any day its lecturers asked for (the day was full): reported so the coordinator knows
  for (const it of items) {
    const w = prefDays(it);
    if (w.length && !it.practical && it.slots.length && !it.slots.some((x) => w.includes(x.day))) moved.push({ key: it.key, days: [...new Set(it.slots.map((x) => x.day))], wanted: w });
  }
  return { items, unplaced, moved };
}

// Hours a week each lecturer is down for across the timetable, against the hours the week has (days x teaching hours, less the break).
export function lecturerLoad(items, settings) {
  const st = cleanSettings(settings);
  const free = st.days.length * ((toMin(st.dayEnd) - toMin(st.dayStart) - (st.breakStart ? toMin(st.breakEnd) - toMin(st.breakStart) : 0)) / 60);
  const by = new Map();
  for (const it of items) for (const id of it.lecturers) {
    const e = by.get(id) || { id, hours: 0, courses: [] };
    e.hours += it.hoursPerWeek;
    e.courses.push(it.code || it.title || it.key);
    by.set(id, e);
  }
  return { free, lecturers: [...by.values()].sort((a, b) => b.hours - a.hours) };
}

// ---------------- dates
const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (iso) => ((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1; // Monday = 1
// A local date and time in a time zone -> the UTC instant (handles any offset, including summer time).
export function zonedToUtc(iso, minutes, tz) {
  const guess = new Date(`${iso}T${hhmm(minutes)}:00Z`);
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const off = (d) => {
    const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - d.getTime();
  };
  let t = guess.getTime() - off(guess);
  t = guess.getTime() - off(new Date(t));
  return new Date(t);
}
// Every session of a slot over the term: [{ week, date, at }], holidays and days before the start skipped.
// The last teaching week a course's own outline reaches (2026-12-09): the outline's weeks override the timetable's Weeks setting, so a
// 12-week course gets 12 weeks of lectures and a 15-week one gets 15. A trailing final-exam row or blank row is not a lecture week.
// Returns null when there is no outline (then the Weeks setting applies).
export function outlineLastWeek(rows) {
  const list = (Array.isArray(rows) ? rows : [])
    .map((r) => ({ week: Math.round(Number(r?.week)), topic: String(r?.topic || "").trim(), who: r?.lecturerId }))
    .filter((r) => r.week >= 1)
    .sort((a, b) => a.week - b.week);
  while (list.length && (!list[list.length - 1].topic || /final\s+(written\s+)?(exam|examination)|examination\s+week|exam(ination)?s?\s+week/i.test(list[list.length - 1].topic))) list.pop();
  return list.length ? Math.min(30, list[list.length - 1].week) : null;
}
// maxWeek: the course's own last week (outlineLastWeek), else the Weeks setting
export function lectureDates(settings, slot, maxWeek) {
  const st = cleanSettings(settings);
  if (!st.startDate) return [];
  const monday = addDays(st.startDate, 1 - weekday(st.startDate));
  const out = [];
  for (let w = 1; w <= (maxWeek || st.weeks); w++) {
    const date = addDays(monday, 7 * (w - 1) + (slot.day - 1));
    if (date < st.startDate || st.holidays.includes(date)) continue;
    out.push({ week: w, date, at: zonedToUtc(date, slot.start, st.timezone) });
  }
  return out;
}

// ---------------- holiday make-ups (2026-12-13)
// A lecture lost to a holiday is made up in the same week. First choice: one of the lecturer's own days (main, second), the day after
// (then before) the lost one first, at the first hour of the morning, else any free hour; if the lecturer's own days have no room, any other
// weekday of that week, Monday last. "Free" means nobody in it is wanted
// elsewhere: not the level (or its stream), not the week's lecturer, not the venue, and not another timetable's session.
// Nothing found: the session is listed in `fix` for the lecturer and the students to agree on.
//   ctx.lastWeek(item) -> the course's last week (outline), else the Weeks setting
//   ctx.whoOf(item, slot, week) -> the lecturer ids taking that session that week (default: the item's lecturers)
//   ctx.external: sessions of the other timetables (they hold the same day and hour every week)
// Returns { made: [{ key, slotIndex, week, lostDate, date, day, start, len, venue, who }], fix: [{ key, slotIndex, week, lostDate, day, start, len, who, why }] }
export function computeMakeUps(items, settings, ctx = {}) {
  const st = cleanSettings(settings);
  const made = [];
  const fix = [];
  if (!st.startDate || !st.makeUp || !st.holidays.length) return { made, fix };
  const lastOf = (it) => (ctx.lastWeek ? ctx.lastWeek(it) : null) || st.weeks;
  const whoOf = ctx.whoOf || ((it) => it.lecturers);
  const dayStart = toMin(st.dayStart), dayEnd = toMin(st.dayEnd);
  const brk = st.breakStart ? [toMin(st.breakStart), toMin(st.breakEnd)] : null;
  const monday = addDays(st.startDate, 1 - weekday(st.startDate));
  const dateOf = (week, day) => addDays(monday, 7 * (week - 1) + (day - 1));
  const weekdays = st.days.some((d) => d <= 5) ? st.days.filter((d) => d <= 5) : st.days;
  // what is on, date by date (the regular sessions that really happen, and make-ups made so far)
  const occ = new Map();
  const put = (date, rec) => (occ.has(date) ? occ.get(date).push(rec) : occ.set(date, [rec]));
  const sorted = (it) => [...it.slots].sort((a, b) => a.day - b.day || a.start - b.start);
  for (const it of items) {
    const last = it.external ? st.weeks : lastOf(it);
    for (const [k, s] of sorted(it).entries())
      for (let w = 1; w <= last; w++) {
        const date = dateOf(w, s.day);
        if (date < st.startDate || st.holidays.includes(date)) continue;
        put(date, { it, s, who: it.external ? [] : whoOf(it, s, w, k) });
      }
  }
  for (const o of ctx.external || [])
    for (const s of o.slots || [])
      for (let w = 1; w <= st.weeks; w++) {
        const date = dateOf(w, s.day);
        if (date >= st.startDate && !st.holidays.includes(date)) put(date, { it: { ...o, level: null, group: null }, s, who: o.lecturers || [] });
      }
  // the days a lecturer teaches on (main and second day); null when it is not known for everyone taking the session
  const ownDaysOf = (who) => {
    const sets = (who || []).map((id) => new Set([st.preferredDays?.[id], st.secondDays?.[id]].filter(Boolean).map(Number)));
    if (!sets.length || sets.some((x) => !x.size)) return null;
    return new Set([...sets[0]].filter((d) => sets.every((x) => x.has(d))));
  };
  const free = (it, who, date, start, len, venue) => {
    if (start < dayStart || start + len > dayEnd) return false;
    if (brk && start < brk[1] && brk[0] < start + len) return false;
    const mine = { ...it, lecturers: who };
    const slot = { day: 1, start, len, venue };
    for (const o of occ.get(date) || []) {
      if (o.it === it) {
        if (o.s.start < start + len && start < o.s.start + o.s.len) return false; // the course's own other session
        continue;
      }
      if (clashWhy(mine, slot, { ...o.it, lecturers: o.who }, { ...o.s, day: 1 })) return false;
    }
    return true;
  };
  const lost = [];
  for (const it of items) {
    if (it.external) continue;
    for (const [k, s] of sorted(it).entries())
      for (let w = 1; w <= lastOf(it); w++) {
        const date = dateOf(w, s.day);
        if (date >= st.startDate && st.holidays.includes(date)) lost.push({ it, s, k, w, date });
      }
  }
  lost.sort((a, b) => a.date.localeCompare(b.date) || a.it.key.localeCompare(b.it.key) || a.k - b.k);
  for (const { it, s, k, w, date } of lost) {
    const who = whoOf(it, s, w, k);
    const base = { key: it.key, slotIndex: k, week: w, lostDate: date, day: s.day, start: s.start, len: s.len, who };
    if (it.practical) {
      fix.push({ ...base, why: "practical session: fix the day with the students" });
      continue;
    }
    const venue = s.venue || it.venue || "";
    // days after the lost one first, then the days before it
    const order = [...weekdays.filter((d) => d > s.day), ...weekdays.filter((d) => d < s.day)].filter((d) => {
      const dt = dateOf(w, d);
      return dt >= st.startDate && !st.holidays.includes(dt);
    });
    // Revised 2026-12-15: the lecturer's own days (Settings: main and second day) come first; if none of them has room that week, the
    // other weekdays, and Monday last (so Monday stays free). Inside each group: the morning hour first, then any free hour.
    const own = ownDaysOf(who);
    const groups = own ? [order.filter((d) => own.has(d)), order.filter((d) => !own.has(d) && d !== 1), order.filter((d) => !own.has(d) && d === 1)].filter((g) => g.length) : [order];
    let got = null;
    for (const g of groups) {
      for (const d of g) if (!got && free(it, who, dateOf(w, d), dayStart, s.len, venue)) got = { day: d, start: dayStart };
      for (const d of g)
        for (let start = dayStart; !got && start + s.len <= dayEnd; start += st.slotMinutes) if (free(it, who, dateOf(w, d), start, s.len, venue)) got = { day: d, start };
      if (got) break;
    }
    if (got) {
      const rec = { ...base, date: dateOf(w, got.day), day: got.day, start: got.start, venue, lostDay: s.day, lostStart: s.start };
      made.push(rec);
      put(rec.date, { it, s: { start: got.start, len: s.len, venue }, who });
    } else fix.push({ ...base, why: "no free hour that week for the level, the lecturer and the venue" });
  }
  return { made, fix };
}
