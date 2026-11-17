import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx"; // student side menu (2026-11-17)
import TutorialsView from "../components/TutorialsView.jsx";
import { getStoredStaff, getToken, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, getStudentToken, clearStudentSession } from "../lib/studentApi.js";
import "./StaffDashboard.css";

// Tutorial videos. One page, three doors: staff (/staff/help), students (/student/help),
// and anyone (/help) - the last shows only the videos marked public.
export default function Help({ mode }) {
  const navigate = useNavigate();
  const staff = mode === "staff" ? getStoredStaff() : null;
  const student = mode === "student" ? getStoredStudent() : null;

  if (mode === "staff" && !staff) {
    navigate("/staff/login");
    return null;
  }
  if (mode === "student" && !student) {
    navigate("/app");
    return null;
  }

  const path = mode === "staff" ? "/staff/tutorials" : mode === "student" ? "/student/tutorials" : "/public/tutorials";
  const token = mode === "staff" ? getToken() : mode === "student" ? getStudentToken() : null;

  function signOut() {
    if (mode === "staff") {
      clearSession();
      navigate("/staff/login");
    } else {
      clearStudentSession();
      navigate("/app");
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff?.institutionName || student?.institutionName || "Varsitor"}</span>
        </div>
        {mode === "staff" && <StaffNav />}
        {mode === "student" && <StudentNav />}
        <div className="dash-header-right">
          {mode === "public" && <a className="btn" href="/">Home</a>}
          {mode !== "public" && <button className="btn" onClick={signOut}>Sign out</button>}
        </div>
      </header>
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "20px 16px 60px", display: "flex", flexDirection: "column", gap: 14 }}>
        <span className="eyebrow">Tutorial videos</span>
        <TutorialsView path={path} token={token} />
      </div>
    </div>
  );
}