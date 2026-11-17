import { Navigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { returnPathFor } from "../lib/lastPage.js";
import "./AppStart.css";

// The page the installed app opens on (manifest start_url, 2026-10-05):
// straight to sign-in instead of the marketing home page. Someone who is
// still signed in goes directly to their own dashboard.
function has(key) {
  try {
    return !!localStorage.getItem(key);
  } catch {
    return false;
  }
}

export default function AppStart() {
  // Back to the page you were on, if the phone closed the app within the last 12 hours (2026-11-17).
  if (has("varsitor_staff_token")) return <Navigate to={returnPathFor("staff")} replace />;
  if (has("varsitor_student_token")) return <Navigate to={returnPathFor("student")} replace />;

  return (
    <div className="appstart">
      <main className="appstart-card">
        <Brand size={30} />
        <h1>Sign in</h1>
        <p>Choose how you use Varsitor.</p>
        <Link className="appstart-btn primary" to="/staff/login">
          Staff &amp; institution sign in
        </Link>
        <Link className="appstart-btn" to="/student/login">
          Student sign in
        </Link>
        <Link className="appstart-link" to="/join">
          Have an exam code? Join without an account
        </Link>
      </main>
    </div>
  );
}
