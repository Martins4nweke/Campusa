// What needs the coordinator's attention once the outlines are in (2026-12): each point says where, why, and what to do.
// level: "fix" (lectures can't be made or will be wrong), "check" (probably needs an adjustment), "info".
const hrs = (it) => (it.slots || []).reduce((a, s) => a + (s.len || 0), 0) / 60;

export function reviewTimetable({ items, settings, outlines, clashes = [], workload, names = {} }) {
  const out = [];
  const add = (level, area, course, why, how, extra = {}) => out.push({ level, area, course: course || "", why, how, ...extra });
  const nm = (id) => names[id] || "a lecturer";
  const maxWeek = Math.max(0, ...[...outlines.values()].flatMap((w) => w.map((x) => Number(x.week) || 0)));

  if (!settings.startDate) add("fix", "Settings", "", "No start date is set, so no lecture can be given a date.", "Settings: enter the date teaching starts (lectures start Tuesday 5 Jan 2027).", { id: "start" });
  else if (!(settings.holidays || []).length) add("check", "Settings", "", "No holidays are entered, so lectures would fall on public holidays.", "Settings: add the holidays that fall in the semester.", { id: "holidays" });
  if (maxWeek && settings.weeks < maxWeek) add("check", "Settings", "", `Some outlines run to week ${maxWeek} but Weeks is set to ${settings.weeks}, so the later weeks get no lecture.`, `Settings: set Weeks to ${maxWeek}, or leave it if the last weeks are exams.`, { id: "weeks", need: maxWeek });

  for (const it of items) {
    if (!it.courseId) continue;
    const ow = outlines.get(it.courseId) || [];
    const code = it.code || it.title;
    const cid = { courseId: it.courseId };
    if (it.external) {
      if (!(it.slots || []).length) add("fix", "Timetable", code, "Taught by another department: it needs a day and time on the grid so students see it.", "Timetable tab: place it, or use Place automatically.", cid);
      else add("info", "Timetable", code, "Taught by another department: shown on the timetable with that department's name. No outline, topics or lectures are made here.", "Nothing to do. Confirm the day and time with that department.", cid);
      continue;
    }
    if (!ow.length) {
      add("fix", "Outline", code, "No outline: no lectures, topics or lecturers will be created for this course, and it is left out of the printed timetable.", "Courses tab > Outline, or Upload many outlines.", cid);
      continue;
    }
    const named = ow.filter((w) => w.lecturerId).length;
    const open = ow.filter((w) => !w.lecturerId && Number(w.week) <= settings.weeks).length;
    if (!it.lecturers.length && !named) add("fix", "Lecturers", code, "The outline names nobody the system recognises, so every lecture falls to the course coordinator.", "Check the lecturer names in the outline against the staff list, or add lecturers to the course.", cid);
    else if (open > 3) add("check", "Lecturers", code, `${open} weeks name nobody (All lecturers, a department, or a name not in the staff list). Those lectures go to the course coordinator.`, "Normal for revision and exam weeks. Otherwise correct the names in the outline.", cid);
    if (!(it.slots || []).length) add("fix", "Timetable", code, "Not placed on the grid, so no lecture gets a day or time.", "Timetable tab: place it, or use Place automatically.", cid);
    else if (hrs(it) + 0.01 < it.hoursPerWeek) add("check", "Timetable", code, `Only ${hrs(it)} of ${it.hoursPerWeek} hours a week are placed.`, "Timetable tab: place the missing hour (a free slot, or take one from a course with spare time).", cid);
  }

  const real = clashes.filter((c) => c.weeks !== 0);
  for (const c of real.slice(0, 12)) add("fix", "Clash", `${c.a?.code || ""} and ${c.b?.code || ""}`, `They meet at the same time (${(c.why || []).join(", ")}${c.weeks ? `; the same lecturer in ${c.weeks} week${c.weeks === 1 ? "" : "s"}` : ""}).`, "Timetable tab: Resolve clashes, or move one of them.");
  if (real.length > 12) add("fix", "Clash", "", `${real.length - 12} more clashes.`, "Timetable tab: Resolve clashes.");

  if (workload?.flagged?.length && !workload.kept) {
    const who = workload.list.filter((g) => workload.flagged.includes(g.id)).slice(0, 4).map((g) => `${nm(g.id)} (${g.hours} h)`).join(", ");
    add("check", "Workload", "", `${who} carry much more than the least-loaded lecturer (${workload.least} h).`, "Review the suggestions: accept some, all or none, set a weekly cap for senior academics, or Keep as it is.");
  }
  const order = { fix: 0, check: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
