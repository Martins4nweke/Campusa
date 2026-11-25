import { useEffect, useLayoutEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { studentMsgApi } from "../lib/studentMessagesApi.js";
import NavIcon from "./NavIcons.jsx";
import OsseviaMark from "./OsseviaMark.jsx";
import "./StaffNav.css";
import { refreshTheme } from "../lib/theme.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import AvatarMenu from "./AvatarMenu.jsx";
import { BUILD, builtLabel } from "../lib/appVersion";

// Student side menu (2026-11-17), the same look as the lecturers' menu: Learning (My courses, Check in, Ossevia),
// Communication (Meetings, Messages with the unread count) and My account (Account security, Subscription, Tutorials).
// Ossevia always shows; the lab page itself decides who gets in (pilot students, or everyone once opened), as for
// lecturers. Placed in the header of each student page; on a phone it is a drawer that closes after a tap.
const HIDDEN_KEY = "varsitor_student_sidebar_hidden";
const isNarrow = () => typeof window !== "undefined" && window.innerWidth <= 900;
function initialVisible() {
  if (isNarrow()) return false;
  try {
    return localStorage.getItem(HIDDEN_KEY) !== "1";
  } catch {
    return true;
  }
}

function useUnread() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let stopped = false;
    const tick = () => {
      if (document.hidden) return;
      studentMsgApi
        .unread()
        .then((r) => !stopped && setN((r.messages || 0) + (r.announcements || 0)))
        .catch(() => {});
    };
    tick();
    const id = setInterval(tick, 45000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);
  return n;
}

export default function StudentNav() {
  const me = getStoredStudent() || {};
  useEffect(() => {
    refreshTheme(); // the institution's look may have changed
  }, []);
  const [visible, setVisible] = useState(initialVisible);
  const loc = useLocation();
  const unread = useUnread();
  const onAccountPage = /^\/student\/(security|subscription|tools|help)/.test(loc.pathname);
  const [accountOpen, setAccountOpen] = useState(() => {
    try {
      return sessionStorage.getItem("varsitor_student_nav_account") === "1";
    } catch {
      return false;
    }
  });
  const accountShown = accountOpen || onAccountPage;

  useLayoutEffect(() => {
    const header = document.querySelector(".dash-header");
    const setHeight = () => document.documentElement.style.setProperty("--staff-header-h", (header ? header.offsetHeight : 64) + "px");
    setHeight();
    document.body.classList.add("has-staff-sidebar");
    let ro;
    if (header && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(setHeight);
      ro.observe(header);
    }
    return () => {
      if (ro) ro.disconnect();
      document.body.classList.remove("has-staff-sidebar");
    };
  }, []);
  useLayoutEffect(() => {
    document.body.classList.toggle("staff-sidebar-on", visible);
    return () => document.body.classList.remove("staff-sidebar-on");
  }, [visible]);

  function toggle() {
    const next = !visible;
    setVisible(next);
    if (!isNarrow()) {
      try {
        localStorage.setItem(HIDDEN_KEY, next ? "0" : "1");
      } catch {
        /* not remembered */
      }
    }
  }
  function toggleAccount() {
    const next = !accountShown;
    setAccountOpen(next);
    try {
      sessionStorage.setItem("varsitor_student_nav_account", next ? "1" : "0");
    } catch {
      /* not remembered */
    }
  }
  const closeOnNarrow = () => {
    if (isNarrow()) setVisible(false);
  };
  const cls = ({ isActive }) => "staff-side-link" + (isActive ? " active" : "");
  const link = (to, icon, label, extra = null, end = false) => (
    <NavLink to={to} end={end} className={cls} onClick={closeOnNarrow}>
      <NavIcon name={icon} />
      <span>{label}</span>
      {extra}
    </NavLink>
  );

  return (
    <>
      <button type="button" className="btn staff-menu-btn" aria-expanded={visible} aria-controls="student-sidebar" aria-label={visible ? "Hide menu" : "Show menu"} title={visible ? "Hide menu" : "Show menu"} onClick={toggle}>
        ☰
      </button>
      <nav id="student-sidebar" className={"staff-sidebar" + (visible ? "" : " is-hidden")} aria-label="Student navigation">
        <div className="staff-side-group">Learning</div>
        {link("/student/home", "home", "Home")}
        {link("/student", "courses", "My courses", null, true)}
        {link("/student/checkin", "records", "Check in")}
        <NavLink to="/student/lab" className={cls} onClick={closeOnNarrow}>
          <OsseviaMark size={20} className="staff-side-logo" style={{ flex: "none", borderRadius: 5 }} />
          <span>Ossevia</span>
        </NavLink>

        <div className="staff-side-group">Communication</div>
        {link("/student/meetings", "classroom", "Meetings")}
        {link(
          "/student/messages",
          "messages",
          "Messages",
          unread > 0 ? <span aria-label={`${unread} unread`} style={{ marginLeft: "auto", background: "var(--flag, #c0392b)", color: "#fff", borderRadius: 100, padding: "1px 7px", fontSize: 11 }}>{unread}</span> : null
        )}

        <p style={{ margin: "14px 12px 8px", fontSize: 11, opacity: 0.6 }} title={`Version ${BUILD}`}>
          Version {String(BUILD).split("-")[0]} · {builtLabel()}
        </p>
      </nav>
      <AvatarMenu
        name={me.fullName || "My account"}
        roleLine={me.institutionName}
        links={[
          { to: "/student/security", label: "Account security" },
          { to: "/student/subscription", label: "Subscription" },
          { to: "/student/tools", label: "Tools" },
          { to: "/student/help", label: "Tutorials" },
        ]}
        onSignOut={clearStudentSession}
        loginPath="/student/login"
      />
    </>
  );
}
