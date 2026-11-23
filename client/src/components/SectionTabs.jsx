// Section tabs (menu tidy-up, 2026-11-23). Pages that used to be separate menu items now share one menu item and
// show tabs under the top bar: Exams = Build · Monitor · Grade, Messages = Messages · Announcements.
// The exam chosen on any of the three exam pages is remembered, so switching tab keeps the same exam.
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

const EXAM_KEY = "varsitor_exam_ctx";
const EXAM_TAB_KEY = "varsitor_exam_tab";
const safe = (fn, d = null) => {
  try {
    return fn();
  } catch {
    return d;
  }
};
export const rememberExam = (id) => {
  if (!id) return;
  safe(() => localStorage.setItem(EXAM_KEY, id));
  window.dispatchEvent(new Event("varsitor-exam")); // the tabs pick up the new exam
};
export const lastExam = () => safe(() => localStorage.getItem(EXAM_KEY));
export const lastExamTab = () => safe(() => localStorage.getItem(EXAM_TAB_KEY)) || "/staff/builder";

export const SECTIONS = {
  exams: [
    { to: "/staff/builder", label: "Build", exam: true },
    { to: "/staff", label: "Monitor", exam: true },
    { to: "/staff/grading", label: "Grade", exam: true },
  ],
  messages: [
    { to: "/staff/messages", label: "Messages" },
    { to: "/staff/announcements", label: "Announcements" },
  ],
};
export function sectionOf(path) {
  for (const [k, tabs] of Object.entries(SECTIONS)) if (tabs.some((t) => t.to === path)) return k;
  return null;
}

export default function SectionTabs() {
  const loc = useLocation();
  const section = sectionOf(loc.pathname);
  const [ex, setEx] = useState(lastExam());
  useEffect(() => {
    const on = () => setEx(lastExam());
    window.addEventListener("varsitor-exam", on);
    return () => window.removeEventListener("varsitor-exam", on);
  }, []);
  const badges = useExamBadges(section === "exams" ? ex : null, loc.pathname);
  if (!section) return null;
  const tabs = SECTIONS[section];
  if (section === "exams") safe(() => localStorage.setItem(EXAM_TAB_KEY, loc.pathname));
  return (
    <nav className="vt-tabs" aria-label={section === "exams" ? "Exams" : "Messages"}>
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          end
          to={t.exam && ex ? `${t.to}?exam=${ex}` : t.to}
          className={() => "vt-tab" + (loc.pathname === t.to ? " on" : "")}
        >
          {t.label}
          {t.to === "/staff" && badges.live && <span className="vt-badge live">LIVE</span>}
          {t.to === "/staff/grading" && badges.toGrade > 0 && <span className="vt-badge">{badges.toGrade}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

// "LIVE" while anyone is writing the chosen exam; the number of students with answers still to mark.
// Checked when the page or exam changes, then every 30 seconds while the tab is visible.
function useExamBadges(examId, path) {
  const [b, setB] = useState({ live: false, toGrade: 0 });
  useEffect(() => {
    if (!examId) return setB({ live: false, toGrade: 0 });
    let stop = false;
    const load = () => {
      if (document.hidden) return;
      fetch(`${BASE}/staff/home/exam-badges/${examId}`, { headers: { Authorization: `Bearer ${getToken()}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && !stop && setB({ live: !!d.live, toGrade: d.toGrade || 0 }))
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 30000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [examId, path]);
  return b;
}
