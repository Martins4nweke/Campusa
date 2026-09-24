import { NavLink } from "react-router-dom";

// Thin tab strip shared by the three examiner-facing pages (monitoring
// dashboard, question builder, grading) so switching between them
// doesn't mean re-navigating from scratch each time.
export default function ExaminerNav() {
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
    <nav style={{ display: "flex", gap: 8 }}>
      <NavLink to="/examiner" end style={linkStyle}>
        Monitoring
      </NavLink>
      <NavLink to="/examiner/builder" style={linkStyle}>
        Question builder
      </NavLink>
      <NavLink to="/examiner/grading" style={linkStyle}>
        Grading
      </NavLink>
      <NavLink to="/examiner/courses" style={linkStyle}>
        Courses
      </NavLink>
      <NavLink to="/examiner/classroom" style={linkStyle}>
        Classroom
      </NavLink>
    </nav>
  );
}
