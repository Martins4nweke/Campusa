import { Navigate, useLocation } from "react-router-dom";

// Student messages now live in the one staff Messages page
// (StaffMessages.jsx, 2026-10-04). Old links and bookmarks to
// /staff/student-messages (including ?student=<id>) land there.
export default function StaffStudentMessages() {
  const { search } = useLocation();
  return <Navigate to={`/staff/messages${search}`} replace />;
}
