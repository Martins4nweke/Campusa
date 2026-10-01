import { useEffect, useLayoutEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";
import NotificationBell from "./NotificationBell.jsx";
import "./StaffNav.css";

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
// HOD stays always-visible: it's genuinely self-serve (any course
// coordinator in a department can promote its first HOD), so there's no
// single flag that rules it out for everyone who could plausibly use it,
// and the page itself handles "you don't head anything yet" as a plain
// empty state.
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
    if (c && c.staffId === staffId && Date.now() - c.at < CACHE_MS) return c;
  } catch {
    /* no cache */
  }
  return null;
}

function writeRoleCache(staffId, isDean, isExamsRecordsMember) {
  try {
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ staffId, isDean, isExamsRecordsMember, at: Date.now() })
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
  const cached = readRoleCache(staff.id);
  const [isDean, setIsDean] = useState(cached ? cached.isDean : false);
  const [isExamsRecordsMember, setIsExamsRecordsMember] = useState(
    cached ? cached.isExamsRecordsMember : false
  );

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

    Promise.all([deanCheck, examsRecordsCheck]).then(([dean, examsRecords]) => {
      if (cancelled) return;
      setIsDean(dean);
      setIsExamsRecordsMember(examsRecords);
      if (!transientFailure) writeRoleCache(staff.id, dean, examsRecords);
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
  // On a phone-width screen the sidebar is a drawer: close it after a tap.
  const closeOnNarrow = () => {
    if (isNarrow()) setVisible(false);
  };

  return (
    <>
      <button
        type="button"
        className="btn staff-menu-btn"
        aria-expanded={visible}
        aria-controls="staff-sidebar"
        onClick={toggleSidebar}
      >
        {visible ? "Hide menu" : "Show menu"}
      </button>
      <nav
        id="staff-sidebar"
        className={"staff-sidebar" + (visible ? "" : " is-hidden")}
        aria-label="Staff navigation"
      >
        <NavLink to="/staff" end className={linkClass} onClick={closeOnNarrow}>
          Monitoring
        </NavLink>
        <NavLink to="/staff/builder" className={linkClass} onClick={closeOnNarrow}>
          Question builder
        </NavLink>
        <NavLink to="/staff/grading" className={linkClass} onClick={closeOnNarrow}>
          Grading
        </NavLink>
        <NavLink to="/staff/courses" className={linkClass} onClick={closeOnNarrow}>
          Courses
        </NavLink>
        <NavLink to="/staff/classroom" className={linkClass} onClick={closeOnNarrow}>
          Classroom
        </NavLink>
        <NavLink to="/staff/hod" className={linkClass} onClick={closeOnNarrow}>
          HOD
        </NavLink>
        {/* Institution staff DMs (see DECISIONS.md "Staff chat channels:
            institution role DMs") — always visible, same "self-serve,
            empty state handles it" reasoning as HOD above: who actually
            shows up in the contact list is computed server-side from
            whatever roles/positions this staff currently holds. */}
        <NavLink to="/staff/messages" className={linkClass} onClick={closeOnNarrow}>
          Messages
        </NavLink>
        {/* Department documents (2026-09-29) — always visible, same
            self-serve shape as HOD/Messages above: any staff whose
            staff.department_id is set can use it, and the page itself
            handles "not assigned to a department yet" as an empty state. */}
        <NavLink to="/staff/department-documents" className={linkClass} onClick={closeOnNarrow}>
          Documents
        </NavLink>
        {isDean && (
          <NavLink to="/staff/dean" className={linkClass} onClick={closeOnNarrow}>
            Dean
          </NavLink>
        )}
        {isExamsRecordsMember && (
          <NavLink to="/staff/exams-records" className={linkClass} onClick={closeOnNarrow}>
            Exams & Records
          </NavLink>
        )}
        {(staff.isVc || staff.isRegistrar) && (
          <NavLink to="/staff/registrar" className={linkClass} onClick={closeOnNarrow}>
            Registrar/VC
          </NavLink>
        )}
        {staff.isAccounts && (
          <NavLink to="/staff/accounts" className={linkClass} onClick={closeOnNarrow}>
            Accounts
          </NavLink>
        )}
        {staff.isInstitutionCoordinator && (
          <NavLink to="/staff/institution-admin" className={linkClass} onClick={closeOnNarrow}>
            Institution admin
          </NavLink>
        )}
      </nav>
      <div style={{ marginLeft: "auto" }}>
        <NotificationBell />
      </div>
    </>
  );
}
