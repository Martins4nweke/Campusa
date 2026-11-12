import { Link, Navigate } from "react-router-dom";
import "./StaffDashboard.css";
import OfflinePanel from "../components/OfflinePanel.jsx";
import { getStudentToken } from "../lib/studentApi.js";
import { getToken } from "../lib/staffApi.js";

// Ossevia without internet inside Varsitor (students and lecturers): the same download page as Ossevia Study, with the
// pass and the saved files kept per kind of sign-in (student or staff) on this device.
export default function VarsitorOffline({ mode }) {
  const student = mode === "student";
  if (student ? !getStudentToken() : !getToken()) return <Navigate to={student ? "/student/login" : "/staff/login"} replace />;
  const home = student ? "/student" : "/staff/classroom";
  return (
    <div style={{ minHeight: "100vh", background: "var(--sand, #f6f7f6)" }}>
      <main style={{ maxWidth: 760, margin: "0 auto", padding: "36px 20px 60px" }}>
        <p style={{ margin: 0 }}>
          <Link to={home} style={{ textDecoration: "none" }}>{student ? "Back to portal" : "Back to Classroom"}</Link>
        </p>
        <h1 style={{ fontFamily: "var(--serif)", fontSize: "clamp(26px, 4vw, 36px)", color: "var(--g-900, #14342b)" }}>Use Ossevia without internet</h1>
        <p style={{ color: "var(--text-soft, #566)", margin: "6px 0 20px", fontSize: 16 }}>
          Save the 3D lab on this device so you can study in places with no data. Do this once while you are connected. Your notes already stay on this device.
        </p>
        <OfflinePanel mode={mode} labTo={student ? "/student/lab" : "/staff/prepare"} />
      </main>
    </div>
  );
}
