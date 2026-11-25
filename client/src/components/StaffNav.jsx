import { useEffect, useLayoutEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import AvatarMenu from "./AvatarMenu.jsx";
import SectionTabs, { sectionOf, lastExamTab } from "./SectionTabs.jsx";
import NotificationBell from "./NotificationBell.jsx";
import SurveyPrompt from "./SurveyPrompt.jsx";
import PlanBanner from "./PlanBanner.jsx";
import DepartmentBrandBar from "./DepartmentBrandBar.jsx";
import NavIcon from "./NavIcons.jsx";
import OsseviaMark from "./OsseviaMark.jsx";
import "./StaffNav.css";
import { refreshTheme } from "../lib/theme.js";

// Thin tab strip shared by every staff-facing page, so switching
// between them doesn't mean re-navigating from scratch each time.
//
// Partitioned by role (see DECISIONS.md "Nav partitioning") — Monitoring
// through Classroom are base staff capabilities, always shown.
//
// Institution admin / Registrar-VC / Accounts have a static role flag on
// the stored staff record (set at login/register — see lib/auth.js),
// so those are hidden outright for anyone without the matching flag.
//
// HOD (2026-10-04): shown to department heads, and to course
// coordinators in a department with no HOD yet (the self-serve "appoint
// the first HOD" path) - GET /staff/hod/nav-check. Hidden for everyone
// else, instead of an empty page.
//
// Dean is neither of those — there's no self-serve path (only the
// Institution Coordinator assigns it) and no static flag either, since
// "is Dean" lives on faculties.dean_staff_id, not on the staff's
// own row/token. So this fetches "my faculties" once on mount and only
// shows the tab if that comes back non-empty — the one nav item that
// needs a network round-trip to decide, because it's the one case
// where neither a token flag nor "everyone might qualify" applies.
// Role checks cached per staff account for a few minutes (sessionStorage,
// so it also clears when the tab closes). Without this, every staff page
// navigation re-ran two API calls just to decide whether to show the Dean
// and Exams & Records tabs — about 300 ms each on a remote database.
// Keyed by staff id so signing in as someone else never reuses it.
const CACHE_KEY = "varsitor_nav_roles";
const CACHE_MS = 5 * 60 * 1000;

function readRoleCache(staffId) {
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    if (c && c.staffId === staffId && "showHod" in c && Date.now() - c.at < CACHE_MS) return c;
  } catch {
    /* no cache */
  }
  return null;
}

function writeRoleCache(staffId, isDean, isExamsRecordsMember, showHod) {
  try {
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ staffId, isDean, isExamsRecordsMember, showHod, at: Date.now() })
    );
  } catch {
    /* storage unavailable — just skip caching */
  }
}

// A failed fetch() (server down, network drop) throws a TypeError. That is
// not an answer about the person's roles, so it must never be cached.
const isNetworkFailure = (err) => err instanceof TypeError;

// Sidebar show/hide. On a normal screen the choice is remembered per
// browser (so a proctor can hide it for a live exam and it stays hidden);
// on a phone-width screen it always starts closed and acts as a drawer.
const SIDEBAR_HIDDEN_KEY = "varsitor_sidebar_hidden";
const isNarrow = () => typeof window !== "undefined" && window.innerWidth <= 900;

function initialSidebarVisible() {
  if (isNarrow()) return false;
  try {
    return localStorage.getItem(SIDEBAR_HIDDEN_KEY) !== "1";
  } catch {
    return true;
  }
}

export default function StaffNav() {
  const staff = getStoredStaff() || {};
  useEffect(() => {
    refreshTheme(); // the institution's look may have changed
  }, []);
  const cached = readRoleCache(staff.id);
  const [isDean, setIsDean] = useState(cached ? cached.isDean : false);
  const [isExamsRecordsMember, setIsExamsRecordsMember] = useState(
    cached ? cached.isExamsRecordsMember : false
  );
  // HOD shows only to department heads, and to course coordinators in a
  // department with no HOD yet (they appoint the first one there).
  const [showHod, setShowHod] = useState(cached ? cached.showHod : false);

  useEffect(() => {
    // Fresh cache: no network calls at all.
    if (readRoleCache(staff.id)) return undefined;

    let cancelled = false;
    let transientFailure = false;

    // Both checks run in parallel and resolve to a boolean.
    const deanCheck = staffApi
      .deanMyFaculties()
      .then(({ faculties }) => (faculties || []).length > 0)
      .catch((err) => {
        if (isNetworkFailure(err)) transientFailure = true;
        return false;
      });

    // Exams and Records membership has no static flag (see DECISIONS.md
    // "Exams and Records office"): any successful response means member,
    // and the 403 the server sends to everyone else is the expected "no".
    const examsRecordsCheck = staffApi
      .examsRecordsResultsQueue()
      .then(() => true)
      .catch((err) => {
        if (isNetworkFailure(err)) transientFailure = true;
        return false;
      });

    const hodCheck = staffApi
      .hodNavCheck()
      .then(({ show }) => !!show)
      .catch((err) => {
        if (isNetworkFailure(err)) transientFailure = true;
        return false;
      });

    Promise.all([deanCheck, examsRecordsCheck, hodCheck]).then(([dean, examsRecords, hod]) => {
      if (cancelled) return;
      setIsDean(dean);
      setIsExamsRecordsMember(examsRecords);
      setShowHod(hod);
      if (!transientFailure) writeRoleCache(staff.id, dean, examsRecords, hod);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Left sidebar layout: the tab list is a fixed column under the page
  // header instead of a wrapping row of pills inside it. No page file
  // changes: this component measures the header it already lives in and
  // pads the page via body classes (see StaffNav.css).
  const [visible, setVisible] = useState(initialSidebarVisible);
  // "My account" holds Security, Subscription and Tutorials in one folded group, so the menu stays short.
  // It opens by itself on one of those pages, and the choice is remembered for the visit.
  const loc = useLocation();
  const onAccountPage = /^\/staff\/(security|subscription|tools|help)/.test(loc.pathname);
  const [accountOpen, setAccountOpen] = useState(() => {
    try {
      return sessionStorage.getItem("varsitor_nav_account") === "1";
    } catch {
      return false;
    }
  });
  const accountShown = accountOpen || onAccountPage;
  function toggleAccount() {
    const next = !accountShown;
    setAccountOpen(next);
    try {
      sessionStorage.setItem("varsitor_nav_account", next ? "1" : "0");
    } catch {
      /* the choice just won't be remembered */
    }
  }

  useLayoutEffect(() => {
    const header = document.querySelector(".dash-header");
    const setHeight = () => {
      const h = header ? header.offsetHeight : 64;
      document.documentElement.style.setProperty("--staff-header-h", h + "px");
    };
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

  function toggleSidebar() {
    const next = !visible;
    setVisible(next);
    if (!isNarrow()) {
      try {
        localStorage.setItem(SIDEBAR_HIDDEN_KEY, next ? "0" : "1");
      } catch {
        /* storage unavailable — the choice just won't be remembered */
      }
    }
  }

  const linkClass = ({ isActive }) => "staff-side-link" + (isActive ? " active" : "");
  const link = (to, icon, label, end = false) => (
    <NavLink to={to} end={end} className={linkClass} onClick={closeOnNarrow}>
      <NavIcon name={icon} />
      <span>{label}</span>
    </NavLink>
  );
  // The Ossevia entry carries the Ossevia logo, not a book icon.
  const osseviaLink = (to, label, end = false) => (
    <NavLink to={to} end={end} className={linkClass} onClick={closeOnNarrow}>
      <OsseviaMark size={20} className="staff-side-logo" style={{ flex: "none", borderRadius: 5 }} />
      <span>{label}</span>
    </NavLink>
  );  const hasOffice =
    showHod || isDean || isExamsRecordsMember || staff.isVc || staff.isRegistrar || staff.isAccounts || staff.isInstitutionCoordinator;
  // On a phone-width screen the sidebar is a drawer: close it after a tap.
  const closeOnNarrow = () => {
    if (isNarrow()) setVisible(false);
  };

  // Menu tidy-up (2026-11-23): groups fold (remembered), and the group holding the open page always shows.
  const section = sectionOf(loc.pathname);
  const groupOf = (p) =>
    /^\/staff\/(hod|dean|exams-records|registrar|accounts|institution-admin)/.test(p)
      ? "office"
      : /^\/staff\/(meetings|messages|announcements|department-documents)/.test(p)
        ? "comms"
        : "teaching";
  const [folded, setFolded] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("varsitor_nav_folded") || "{}");
    } catch {
      return {};
    }
  });
  const openGroup = (g) => !folded[g] || groupOf(loc.pathname) === g;
  function toggleGroup(g) {
    const next = { ...folded, [g]: openGroup(g) };
    setFolded(next);
    try {
      localStorage.setItem("varsitor_nav_folded", JSON.stringify(next));
    } catch {
      /* not remembered */
    }
  }
  const groupHead = (g, label, count) => (
    <button type="button" className="staff-side-group staff-side-fold" aria-expanded={openGroup(g)} onClick={() => toggleGroup(g)}>
      <span>
        {label}
        {!openGroup(g) && count ? ` · ${count}` : ""}
      </span>
      <span aria-hidden="true" className={"staff-side-chevron" + (openGroup(g) ? " open" : "")}>
        &#9662;
      </span>
    </button>
  );
  // one menu item for a section with tabs: active on any of its pages
  const sectionLink = (key, to, icon, label, sub) => (
    <NavLink to={to} className={() => "staff-side-link" + (section === key ? " active" : "")} onClick={closeOnNarrow}>
      <NavIcon name={icon} />
      <span>
        {label}
        {sub && <small className="staff-side-sub">{sub}</small>}
      </span>
    </NavLink>
  );
  const officeCount = [showHod, isDean, isExamsRecordsMember, staff.isVc || staff.isRegistrar, staff.isAccounts, staff.isInstitutionCoordinator].filter(Boolean).length;

  return (
    <>
      <button
        type="button"
        className="btn staff-menu-btn"
        aria-expanded={visible}
        aria-controls="staff-sidebar"
        aria-label={visible ? "Hide menu" : "Show menu"}
        title={visible ? "Hide menu" : "Show menu"}
        onClick={toggleSidebar}
      >
        ☰
      </button>
      <nav
        id="staff-sidebar"
        className={"staff-sidebar" + (visible ? "" : " is-hidden")}
        aria-label="Staff navigation"
      >
        {/* Grouped by what staff do (2026-10-04): teaching, then
            communication, then "My office" - only the roles this person
            holds. */}
        {groupHead("teaching", "Teaching", 5)}
        {openGroup("teaching") && (
          <>
            {link("/staff/overview", "home", "My dashboard")}
            {link("/staff/courses", "courses", "Courses")}
            {link("/staff/classroom", "classroom", "Classroom")}
            {osseviaLink("/staff/prepare", "Ossevia")}
            {sectionLink("exams", lastExamTab(), "exams", "Exams", "Build · Monitor · Grade")}
          </>
        )}

        {groupHead("comms", "Communication", 3)}
        {openGroup("comms") && (
          <>
            {link("/staff/meetings", "classroom", "Meetings")}
            {sectionLink("messages", "/staff/messages", "messages", "Messages", "Messages · Announcements")}
            {link("/staff/department-documents", "documents", "Documents")}
          </>
        )}

        {hasOffice && groupHead("office", "My office", officeCount)}
        {hasOffice && openGroup("office") && (
          <>
            {showHod && link("/staff/hod", "hod", "HOD")}
            {isDean && link("/staff/dean", "dean", "Dean")}
            {isExamsRecordsMember && link("/staff/exams-records", "records", "Exams & Records")}
            {(staff.isVc || staff.isRegistrar) && link("/staff/registrar", "registrar", "Registrar/VC")}
            {staff.isAccounts && link("/staff/accounts", "accounts", "Accounts")}
            {staff.isInstitutionCoordinator && link("/staff/institution-admin", "admin", "Institution admin")}
          </>
        )}
      </nav>
      <DepartmentBrandBar />
      <div style={{ marginLeft: "auto" }}>
        <SurveyPrompt kind="staff" />
        <NotificationBell />
      </div>
      <PlanBanner />
      <AvatarMenu
        name={staff.fullName || "My account"}
        roleLine={staff.institutionName}
        links={[
          { to: "/staff/security", label: "Security" },
          { to: "/staff/subscription", label: "Subscription" },
          { to: "/staff/tools", label: "Tools" },
          { to: "/staff/help", label: "Tutorials" },
        ]}
        onSignOut={clearSession}
        loginPath="/staff/login"
      />
      <SectionTabs />
    </>
  );
}
