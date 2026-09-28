import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";
import NotificationBell from "./NotificationBell.jsx";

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
export default function StaffNav() {
  const staff = getStoredStaff() || {};
  const [isDean, setIsDean] = useState(false);
  const [isExamsRecordsMember, setIsExamsRecordsMember] = useState(false);

  useEffect(() => {
    staffApi
      .deanMyFaculties()
      .then(({ faculties }) => setIsDean((faculties || []).length > 0))
      .catch(() => setIsDean(false));
    // Exams and Records membership (see DECISIONS.md "Exams and Records
    // office") has no static flag on the stored staff record either —
    // same "office" shape as Dean, not a role flag — so this round-trips
    // the results-queue call and treats any non-403 response as
    // membership, same reasoning as the Dean check above.
    staffApi
      .examsRecordsResultsQueue()
      .then(() => setIsExamsRecordsMember(true))
      .catch(() => setIsExamsRecordsMember(false));
  }, []);

  const linkStyle = ({ isActive }) => ({
    padding: "6px 12px",
    borderRadius: 100,
    fontSize: 12.5,
    fontWeight: 600,
    textDecoration: "none",
    color: isActive ? "var(--paper)" : "var(--ink)",
    background: isActive ? "var(--ink)" : "transparent",
    border: "1px solid var(--border)",
  });

  return (
    <div style={{ display: "flex", alignItems: "center", flex: 1, gap: 12, minWidth: 0 }}>
      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <NavLink to="/staff" end style={linkStyle}>
        Monitoring
      </NavLink>
      <NavLink to="/staff/builder" style={linkStyle}>
        Question builder
      </NavLink>
      <NavLink to="/staff/grading" style={linkStyle}>
        Grading
      </NavLink>
      <NavLink to="/staff/courses" style={linkStyle}>
        Courses
      </NavLink>
      <NavLink to="/staff/classroom" style={linkStyle}>
        Classroom
      </NavLink>
      <NavLink to="/staff/hod" style={linkStyle}>
        HOD
      </NavLink>
      {/* Institution staff DMs (see DECISIONS.md "Staff chat channels:
          institution role DMs") — always visible, same "self-serve,
          empty state handles it" reasoning as HOD above: who actually
          shows up in the contact list is computed server-side from
          whatever roles/positions this staff currently holds. */}
      <NavLink to="/staff/messages" style={linkStyle}>
        Messages
      </NavLink>
      {isDean && (
        <NavLink to="/staff/dean" style={linkStyle}>
          Dean
        </NavLink>
      )}
      {isExamsRecordsMember && (
        <NavLink to="/staff/exams-records" style={linkStyle}>
          Exams & Records
        </NavLink>
      )}
      {(staff.isVc || staff.isRegistrar) && (
        <NavLink to="/staff/registrar" style={linkStyle}>
          Registrar/VC
        </NavLink>
      )}
      {staff.isAccounts && (
        <NavLink to="/staff/accounts" style={linkStyle}>
          Accounts
        </NavLink>
      )}
      {staff.isInstitutionCoordinator && (
        <NavLink to="/staff/institution-admin" style={linkStyle}>
          Institution admin
        </NavLink>
      )}
      </nav>
      <div style={{ marginLeft: "auto" }}>
        <NotificationBell />
      </div>
    </div>
  );
}
